import { createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  GetObjectCommand,
  HeadObjectCommand,
  NoSuchKey,
  NotFound,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Readable } from 'node:stream';
import type { Config } from '../config.js';

export interface StoredFile {
  sizeBytes: number;
  /** Enough of the start of the file to recognise its type. */
  head: Buffer;
}

/** Nothing in here has a public URL. Covers are read by the API and served from there. */
export interface Storage {
  uploadUrl(key: string, contentType: string, sizeBytes: number): Promise<string>;
  downloadUrl(key: string, filename: string, contentType: string): Promise<string>;
  /** null when nothing was uploaded. */
  inspect(key: string): Promise<StoredFile | null>;
  read(key: string): Promise<Readable | null>;
  write(key: string, body: Buffer, contentType: string): Promise<void>;
}

export const STORAGE = Symbol('STORAGE');
export const UPLOAD_SECONDS = 15 * 60;
export const DOWNLOAD_SECONDS = 5 * 60;
const HEAD_BYTES = 64;

const attachment = (filename: string) => `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`;

export class S3Storage implements Storage {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: Config) {
    this.bucket = config.S3_BUCKET!;
    this.client = new S3Client({
      region: config.S3_REGION,
      endpoint: config.S3_ENDPOINT,
      forcePathStyle: true,
      credentials: { accessKeyId: config.S3_ACCESS_KEY_ID!, secretAccessKey: config.S3_SECRET_ACCESS_KEY! },
      // Otherwise the signed upload URL demands a checksum the browser doesn't send.
      requestChecksumCalculation: 'WHEN_REQUIRED',
    });
  }

  uploadUrl(key: string, contentType: string, sizeBytes: number): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: sizeBytes,
    });
    return getSignedUrl(this.client, command, {
      expiresIn: UPLOAD_SECONDS,
      signableHeaders: new Set(['content-type', 'content-length']),
    });
  }

  downloadUrl(key: string, filename: string, contentType: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: attachment(filename),
      ResponseContentType: contentType,
    });
    return getSignedUrl(this.client, command, { expiresIn: DOWNLOAD_SECONDS });
  }

  async inspect(key: string): Promise<StoredFile | null> {
    try {
      const { ContentLength } = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      const start = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=0-${HEAD_BYTES - 1}` }),
      );
      return { sizeBytes: ContentLength ?? 0, head: Buffer.from(await start.Body!.transformToByteArray()) };
    } catch (error) {
      if (error instanceof NotFound || error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  async read(key: string): Promise<Readable | null> {
    try {
      const { Body } = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return (Body as Readable | undefined) ?? null;
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  async write(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }));
  }
}

export interface LocalGrant {
  action: 'put' | 'get';
  key: string;
  expires: number;
  /** For uploads: the exact size allowed. */
  size?: number;
  type: string;
  filename?: string;
}

/** Files on disk with the same signed, expiring links. For development and tests. */
export class LocalStorage implements Storage {
  private readonly root: string;

  constructor(private readonly config: Config) {
    this.root = resolve(config.STORAGE_DIR);
  }

  async uploadUrl(key: string, contentType: string, sizeBytes: number): Promise<string> {
    return this.link({ action: 'put', key, type: contentType, size: sizeBytes, expires: this.in(UPLOAD_SECONDS) });
  }

  async downloadUrl(key: string, filename: string, contentType: string): Promise<string> {
    return this.link({ action: 'get', key, type: contentType, filename, expires: this.in(DOWNLOAD_SECONDS) });
  }

  async inspect(key: string): Promise<StoredFile | null> {
    try {
      const file = await open(this.path(key));
      try {
        const { size } = await file.stat();
        const head = Buffer.alloc(Math.min(size, HEAD_BYTES));
        await file.read(head, 0, head.length, 0);
        return { sizeBytes: size, head };
      } finally {
        await file.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async read(key: string): Promise<Readable | null> {
    const exists = await stat(this.path(key)).catch(() => null);
    return exists ? createReadStream(this.path(key)) : null;
  }

  async write(key: string, body: Buffer): Promise<void> {
    await mkdir(dirname(this.path(key)), { recursive: true });
    await writeFile(this.path(key), body);
  }

  /** Streams an upload to disk and stops if it's longer than was promised. */
  async receive(grant: LocalGrant, body: AsyncIterable<Buffer>): Promise<boolean> {
    const target = this.path(grant.key);
    const partial = `${target}.partial`;
    await mkdir(dirname(target), { recursive: true });
    const file = await open(partial, 'w');
    let size = 0;
    try {
      for await (const chunk of body) {
        size += chunk.length;
        if (size > grant.size!) break;
        await file.write(chunk);
      }
    } finally {
      await file.close();
    }
    if (size !== grant.size) {
      await unlink(partial);
      return false;
    }
    await rename(partial, target);
    return true;
  }

  open(token: string, action: LocalGrant['action']): LocalGrant | null {
    const [body = '', signature = ''] = token.split('.');
    const expected = this.sign(body);
    const given = Buffer.from(signature, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const grant = JSON.parse(Buffer.from(body, 'base64url').toString()) as LocalGrant;
    return grant.action === action && grant.expires > Date.now() ? grant : null;
  }

  disposition(grant: LocalGrant): string {
    return attachment(grant.filename ?? 'download');
  }

  private link(grant: LocalGrant): string {
    const body = Buffer.from(JSON.stringify(grant)).toString('base64url');
    return `${this.config.API_URL}/api/storage/${body}.${this.sign(body).toString('base64url')}`;
  }

  private sign(body: string): Buffer {
    return createHmac('sha256', this.config.JWT_SECRET).update(`storage:${body}`).digest();
  }

  private in(seconds: number): number {
    return Date.now() + seconds * 1000;
  }

  private path(key: string): string {
    return join(this.root, key);
  }
}

export const createStorage = (config: Config): Storage =>
  config.S3_BUCKET ? new S3Storage(config) : new LocalStorage(config);

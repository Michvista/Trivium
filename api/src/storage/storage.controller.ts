import { Controller, Get, Inject, Param, Put, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { pipeline } from 'node:stream/promises';
import { ApiError } from '../common/api-error.js';
import { LocalStorage, STORAGE, type Storage } from './storage.js';

/** Stands in for S3 when files are on disk. With a bucket configured, every route here is a 404. */
@Controller('api/storage')
export class StorageController {
  constructor(@Inject(STORAGE) private readonly storage: Storage) {}

  @Put(':token')
  async upload(@Param('token') token: string, @Req() request: Request, @Res() response: Response) {
    const { local, grant } = this.check(token, 'put');
    if (!(await local.receive(grant, request))) {
      throw new ApiError(400, 'WRONG_SIZE', 'The file is not the size it was said to be.');
    }
    response.status(200).end();
  }

  @Get(':token')
  async download(@Param('token') token: string, @Res() response: Response) {
    const { local, grant } = this.check(token, 'get');
    const file = await local.read(grant.key);
    if (!file) throw new ApiError(404, 'FILE_MISSING', 'This file is missing.');
    response.setHeader('Content-Type', grant.type);
    response.setHeader('Content-Disposition', local.disposition(grant));
    response.setHeader('Cache-Control', 'private, no-store');
    await pipeline(file, response);
  }

  private check(token: string, action: 'put' | 'get') {
    const local = this.storage instanceof LocalStorage ? this.storage : null;
    const grant = local?.open(token, action);
    if (!local || !grant) throw new ApiError(404, 'LINK_EXPIRED', 'This link has expired.');
    return { local, grant };
  }
}

import { Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Auth, CurrentUser } from '../auth/guard.js';
import { ApiError } from '../common/api-error.js';
import { Clock } from '../common/clock.js';
import { Database } from '../common/database.js';
import type { User } from '../generated/client.js';
import { DOWNLOAD_SECONDS, STORAGE, type Storage } from '../storage/storage.js';

const HOUR = 60 * 60_000;
const DOWNLOADS_PER_HOUR = 10;
const newestFile = { where: { kind: 'file', readyAt: { not: null } }, orderBy: { readyAt: 'desc' }, take: 1 } as const;

@Controller('api/library')
export class LibraryController {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

  @Get()
  @Auth()
  async list(@CurrentUser() user: User) {
    const owned = await this.db.entitlement.findMany({
      where: { userId: user.id, revokedAt: null },
      orderBy: { grantedAt: 'desc' },
      distinct: ['productId'],
      include: { product: { include: { creator: true, files: newestFile } } },
    });
    return owned.map(({ product, grantedAt }) => ({
      productId: product.id,
      title: product.title,
      category: product.category,
      creator: product.creator.displayName,
      coverUrl: `/api/products/${product.id}/cover`,
      file: product.files[0] ? { filename: product.files[0].filename, sizeBytes: product.files[0].sizeBytes } : null,
      boughtAt: grantedAt,
    }));
  }

  /** Checks ownership on every click. The link it gives works for 5 minutes. */
  @Post(':productId/download')
  @HttpCode(200)
  @Auth()
  async download(@CurrentUser() user: User, @Param('productId', ParseUUIDPipe) productId: string) {
    const entitlement = await this.db.entitlement.findFirst({
      where: { userId: user.id, productId, revokedAt: null },
      include: { product: { include: { files: newestFile } } },
    });
    if (!entitlement) throw new ApiError(404, 'NOT_IN_LIBRARY', "This isn't in your library.");
    const file = entitlement.product.files[0];
    if (!file) throw new ApiError(409, 'NO_FILE', 'The creator is replacing this file. Try again soon.');

    const now = this.clock.now();
    const recent = await this.db.download.count({
      where: { userId: user.id, productId, at: { gt: new Date(now.getTime() - HOUR) } },
    });
    if (recent >= DOWNLOADS_PER_HOUR) {
      throw new ApiError(429, 'TOO_MANY_DOWNLOADS', "That's a lot of downloads in one hour. Try again later.");
    }
    await this.db.download.create({ data: { userId: user.id, productId, at: now } });
    return {
      url: await this.storage.downloadUrl(file.storageKey, file.filename, file.contentType),
      expiresInSeconds: DOWNLOAD_SECONDS,
    };
  }
}

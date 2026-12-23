import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { Auth, CurrentUser } from '../auth/guard.js';
import { ApiError } from '../common/api-error.js';
import { Clock } from '../common/clock.js';
import { Database } from '../common/database.js';
import { read } from '../common/validate.js';
import { Category, type Creator, type Prisma, type User } from '../generated/client.js';
import { Money } from '../money/money.js';
import { looksLike, MAX_BYTES, typesFor } from '../storage/file-types.js';
import { STORAGE, type Storage } from '../storage/storage.js';
import { drawCover } from './cover.js';
import { CUISINES, DIETS, MEALS, REGIONS } from './options.js';
import { plain } from './search-text.js';

const line = z.string().trim().min(1).max(300);
const Recipe = z.object({
  cuisine: z.enum(CUISINES),
  mealTypes: z.array(z.enum(MEALS)).min(1, 'Pick at least one meal.'),
  diets: z.array(z.enum(DIETS)).default([]),
  recipeCount: z.number().int().min(1).max(1000),
  sample: z.object({
    title: line,
    serves: z.number().int().min(1).max(100),
    minutes: z.number().int().min(1).max(2880),
    ingredients: z.array(line).min(1, 'Add the ingredients of the free recipe.').max(60),
    steps: z.array(line.max(1000)).min(1, 'Add the steps of the free recipe.').max(40),
  }),
});

const price = z.string().transform((text, ctx) => {
  try {
    const money = Money.parse(text, 'NGN');
    if (money.minor >= 10_000n && money.minor <= 50_000_000n) return money.minor;
  } catch {
    // falls through to the message below
  }
  ctx.addIssue({ code: 'custom', message: 'Use a price from ₦100 to ₦500,000, like 5000 or 5000.00.' });
  return z.NEVER;
});

const Fields = z.object({
  title: z.string().trim().min(3, 'Use at least 3 characters.').max(120),
  description: z.string().trim().min(20, 'Write at least 20 characters.').max(5000),
  price,
  priceStars: z.number().int().min(1).max(10_000),
  region: z.enum(REGIONS).nullable().default(null),
  tags: z.array(z.string().trim().min(1).max(30)).max(8).default([]),
});
const Create = Fields.extend({ category: z.enum(Category), recipe: Recipe.optional() }).refine(
  (input) => (input.category === 'RECIPE_PACK') === Boolean(input.recipe),
  { path: ['recipe'], message: 'A recipe pack needs its recipe details, and nothing else can have them.' },
);
// Without defaults: a field that isn't sent isn't touched.
const Update = Fields.extend({
  region: z.enum(REGIONS).nullable(),
  tags: Fields.shape.tags.unwrap(),
  recipe: Recipe.extend({ diets: z.array(z.enum(DIETS)) }),
}).partial();

const Upload = z
  .object({
    kind: z.enum(['file', 'cover']),
    filename: z.string().trim().min(1).max(200),
    contentType: z.string(),
    sizeBytes: z.number().int().positive(),
  })
  .superRefine((input, ctx) => {
    if (!typesFor(input.kind).includes(input.contentType)) {
      const message = input.kind === 'file' ? 'Upload a PDF, EPUB or ZIP.' : 'Upload a PNG, JPEG or WebP.';
      ctx.addIssue({ code: 'custom', path: ['contentType'], message });
    }
    if (input.sizeBytes > MAX_BYTES[input.kind]) {
      ctx.addIssue({ code: 'custom', path: ['sizeBytes'], message: `Keep it under ${MAX_BYTES[input.kind] / 2 ** 20} MB.` });
    }
  });

const full = {
  recipe: true,
  files: { where: { kind: 'file', readyAt: { not: null } }, orderBy: { readyAt: 'desc' }, take: 1 },
} satisfies Prisma.ProductInclude;
type FullProduct = Prisma.ProductGetPayload<{ include: typeof full }>;

/** What a creator sees of their own product. */
const view = (product: FullProduct) => ({
  id: product.id,
  category: product.category,
  title: product.title,
  description: product.description,
  price: Money.of(product.priceMinor, product.currency),
  priceStars: product.priceStars,
  region: product.region,
  tags: product.tags,
  status: product.status,
  hasCover: product.coverKey !== null,
  file: product.files[0] ? { filename: product.files[0].filename, sizeBytes: product.files[0].sizeBytes } : null,
  recipe: product.recipe && {
    cuisine: product.recipe.cuisine,
    mealTypes: product.recipe.mealTypes,
    diets: product.recipe.diets,
    recipeCount: product.recipe.recipeCount,
    sample: product.recipe.sample,
  },
});

const searchText = (product: { title: string; description: string; tags: string[]; cuisine?: string }) =>
  plain([product.title, product.tags.join(' '), product.cuisine ?? '', product.description].join(' '));

@Controller('api/products')
export class ProductsController {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

  @Post()
  @Auth('CREATOR')
  async create(@CurrentUser() user: User, @Body() body: unknown) {
    const { price, recipe, ...input } = read(Create, body);
    const creator = await this.creatorOf(user);
    const product = await this.db.product.create({
      data: {
        ...input,
        priceMinor: price,
        creatorId: creator.id,
        searchText: searchText({ ...input, cuisine: recipe?.cuisine }),
        ...(recipe ? { recipe: { create: recipe } } : {}),
      },
      include: full,
    });
    return view(product);
  }

  @Get('mine')
  @Auth('CREATOR')
  async mine(@CurrentUser() user: User) {
    const creator = await this.creatorOf(user);
    const products = await this.db.product.findMany({
      where: { creatorId: creator.id },
      orderBy: { createdAt: 'desc' },
      include: full,
    });
    return products.map(view);
  }

  @Get('mine/:id')
  @Auth('CREATOR')
  async one(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return view(await this.owned(user, id));
  }

  @Patch(':id')
  @Auth('CREATOR')
  async update(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { price, recipe, ...input } = read(Update, body);
    const product = await this.owned(user, id);
    if (recipe && !product.recipe) throw new ApiError(400, 'NOT_A_RECIPE_PACK', 'Only recipe packs have recipe details.');
    const updated = await this.db.product.update({
      where: { id },
      data: {
        ...input,
        ...(price === undefined ? {} : { priceMinor: price }),
        ...(recipe ? { recipe: { update: recipe } } : {}),
        searchText: searchText({
          title: input.title ?? product.title,
          description: input.description ?? product.description,
          tags: input.tags ?? product.tags,
          cuisine: recipe?.cuisine ?? product.recipe?.cuisine,
        }),
      },
      include: full,
    });
    return view(updated);
  }

  @Post(':id/publish')
  @HttpCode(200)
  @Auth('CREATOR')
  async publish(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    const product = await this.owned(user, id);
    if (!product.files[0]) throw new ApiError(409, 'NO_FILE', 'Upload the file people are paying for first.');
    return view(await this.db.product.update({ where: { id }, data: { status: 'PUBLISHED' }, include: full }));
  }

  /** Takes it off sale. Entitlements are untouched, so buyers keep it. */
  @Post(':id/archive')
  @HttpCode(200)
  @Auth('CREATOR')
  async archive(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    await this.owned(user, id);
    return view(await this.db.product.update({ where: { id }, data: { status: 'ARCHIVED' }, include: full }));
  }

  /** Step 1: a signed URL. The file goes straight to storage, not through here. */
  @Post(':id/uploads')
  @Auth('CREATOR')
  async startUpload(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const input = read(Upload, body);
    await this.owned(user, id);
    const file = await this.db.productFile.create({
      data: { ...input, productId: id, storageKey: `${input.kind}/${id}/${randomUUID()}` },
    });
    return {
      id: file.id,
      url: await this.storage.uploadUrl(file.storageKey, file.contentType, file.sizeBytes),
      headers: { 'Content-Type': file.contentType },
    };
  }

  /** Step 2: look at what really arrived. Until this passes, nobody gets the file. */
  @Post(':id/uploads/:uploadId/complete')
  @HttpCode(200)
  @Auth('CREATOR')
  async finishUpload(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('uploadId', ParseUUIDPipe) uploadId: string,
  ) {
    await this.owned(user, id);
    const file = await this.db.productFile.findFirst({ where: { id: uploadId, productId: id } });
    if (!file) throw new ApiError(404, 'UPLOAD_NOT_FOUND', "We don't know that upload.");
    const stored = await this.storage.inspect(file.storageKey);
    if (!stored) throw new ApiError(409, 'NOT_UPLOADED', "The file hasn't arrived yet.");
    if (stored.sizeBytes !== file.sizeBytes || !looksLike(file.contentType, stored.head)) {
      throw new ApiError(400, 'WRONG_FILE', "This file isn't the type it says it is.");
    }
    await this.db.$transaction(async (tx) => {
      await tx.productFile.update({ where: { id: file.id }, data: { readyAt: this.clock.now() } });
      if (file.kind === 'cover') await tx.product.update({ where: { id }, data: { coverKey: file.storageKey } });
    });
    return view(await this.owned(user, id));
  }

  /** Public. Products without a photo get a drawn cover. */
  @Get(':id/cover')
  async cover(@Param('id', ParseUUIDPipe) id: string, @Res() response: Response) {
    const product = await this.db.product.findUnique({ where: { id }, include: { recipe: true } });
    if (!product || product.status === 'DRAFT') throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'No such product.');
    response.setHeader('Cache-Control', 'public, max-age=300');
    // An SVG opened by itself must not be able to run anything.
    response.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    if (product.coverKey) {
      const file = await this.db.productFile.findUnique({ where: { storageKey: product.coverKey } });
      const body = await this.storage.read(product.coverKey);
      if (file && body) {
        response.setHeader('Content-Type', file.contentType);
        return pipeline(body, response);
      }
    }
    response.setHeader('Content-Type', 'image/svg+xml');
    response.send(drawCover(product));
  }

  private async creatorOf(user: User): Promise<Creator> {
    const creator = await this.db.creator.findUnique({ where: { userId: user.id } });
    if (!creator) throw new ApiError(403, 'NOT_A_CREATOR', 'Set up your creator profile first.');
    return creator;
  }

  /** Someone else's product gets the same 404 as one that doesn't exist. */
  private async owned(user: User, id: string): Promise<FullProduct> {
    const product = await this.db.product.findFirst({ where: { id, creator: { userId: user.id } }, include: full });
    if (!product) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'No such product.');
    return product;
  }
}

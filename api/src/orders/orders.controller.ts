import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { Auth, CurrentUser } from '../auth/guard.js';
import { ApiError } from '../common/api-error.js';
import { Database } from '../common/database.js';
import { RateLimit } from '../common/rate-limit.js';
import { read } from '../common/validate.js';
import type { Order, User } from '../generated/client.js';
import { Money } from '../money/money.js';
import { Orders } from './orders.js';

const Create = z.object({
  productId: z.uuid(),
  payWith: z.enum(['bachs', 'stars']).transform((value) => (value === 'stars' ? 'STARS' : 'BACHS') as 'STARS' | 'BACHS'),
});
const Key = z.string().regex(/^[\w-]{16,100}$/);

const view = (order: Order) => ({
  id: order.id,
  productId: order.productId,
  title: order.title,
  price: Money.of(order.priceMinor, order.currency),
  state: order.state,
  payUrl: order.state === 'PENDING' ? order.payUrl : null,
  createdAt: order.createdAt,
});

@Controller('api/orders')
export class OrdersController {
  constructor(
    private readonly orders: Orders,
    private readonly db: Database,
  ) {}

  @Post()
  @HttpCode(200)
  @Auth()
  @RateLimit(60)
  async create(@CurrentUser() user: User, @Headers('idempotency-key') header: unknown, @Body() body: unknown) {
    const key = Key.safeParse(header);
    if (!key.success) {
      throw new ApiError(400, 'KEY_REQUIRED', 'Send an Idempotency-Key of 16 to 100 letters, digits, - or _.');
    }
    const { productId, payWith } = read(Create, body);
    return view(await this.orders.create(user, { productId, provider: payWith }, key.data));
  }

  /** The page people come back to asks this. The redirect itself proves nothing. */
  @Get(':id')
  @Auth()
  async get(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    const order = await this.db.order.findFirst({ where: { id, buyerId: user.id } });
    if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'No such order.');
    return view(order);
  }
}

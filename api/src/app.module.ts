import { Controller, type DynamicModule, Get, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AdminController } from './admin/admin.controller.js';
import { AuthController } from './auth/auth.controller.js';
import { graphqlModule } from './catalogue/graphql.js';
import { Database } from './common/database.js';
import { ErrorFilter } from './common/errors.filter.js';
import { RateLimitGuard } from './common/rate-limit.js';
import type { Config } from './config.js';
import { CoreModule } from './core.module.js';
import { CreatorsController } from './creators/creators.controller.js';
import { Dashboard } from './creators/dashboard.js';
import { LibraryController } from './library/library.controller.js';
import { OrdersController } from './orders/orders.controller.js';
import { BachsWebhookController } from './payments/bachs-webhook.controller.js';
import { ProductsController } from './products/products.controller.js';
import { StorageController } from './storage/storage.controller.js';
import { TelegramWebhookController } from './telegram/telegram-webhook.controller.js';

@Controller('health')
class HealthController {
  constructor(private readonly db: Database) {}

  @Get()
  async check() {
    await this.db.$queryRaw`SELECT 1`;
    return { ok: true };
  }
}

@Module({})
export class AppModule {
  static with(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [CoreModule.with(config), graphqlModule()],
      controllers: [
        AdminController,
        AuthController,
        BachsWebhookController,
        CreatorsController,
        HealthController,
        LibraryController,
        OrdersController,
        ProductsController,
        StorageController,
        TelegramWebhookController,
      ],
      providers: [
        Dashboard,
        RateLimitGuard,
        { provide: APP_GUARD, useExisting: RateLimitGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
      ],
    };
  }
}

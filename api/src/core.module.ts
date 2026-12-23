import { type DynamicModule, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { Sessions } from './auth/sessions.js';
import { Clock } from './common/clock.js';
import { Database } from './common/database.js';
import { CONFIG, type Config } from './config.js';
import { Jobs } from './jobs/jobs.js';
import { Reconcile } from './jobs/reconcile.js';
import { Ledger } from './ledger/ledger.js';
import { Notifications } from './notifications/notifications.js';
import { Orders } from './orders/orders.js';
import { BachsPayments } from './payments/bachs-payments.js';
import { Inbox } from './payments/inbox.js';
import { PAYMENTS } from './payments/payments.js';
import { Payouts } from './payouts/payouts.js';
import { createStorage, STORAGE } from './storage/storage.js';
import { TelegramApi } from './telegram/telegram-api.js';

const SERVICES = [
  Clock, Database, Inbox, Jobs, Ledger, Notifications, Orders, Payouts, Reconcile, Sessions, TelegramApi,
];

/** Everything the API and the worker share. */
@Module({})
export class CoreModule {
  static with(config: Config): DynamicModule {
    return {
      global: true,
      module: CoreModule,
      imports: [JwtModule.register({})],
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: STORAGE, useFactory: () => createStorage(config) },
        { provide: PAYMENTS, useFactory: () => new BachsPayments(config) },
        ...SERVICES,
      ],
      exports: [CONFIG, STORAGE, PAYMENTS, ...SERVICES],
    };
  }
}

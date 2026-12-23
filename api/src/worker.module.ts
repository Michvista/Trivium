import { type DynamicModule, Module } from '@nestjs/common';
import type { Config } from './config.js';
import { CoreModule } from './core.module.js';
import { Queues } from './jobs/queues.js';

@Module({})
export class WorkerModule {
  static with(config: Config): DynamicModule {
    return { module: WorkerModule, imports: [CoreModule.with(config)], providers: [Queues] };
  }
}

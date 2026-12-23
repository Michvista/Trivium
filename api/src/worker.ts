import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { loadConfig } from './config.js';
import { Queues } from './jobs/queues.js';
import { WorkerModule } from './worker.module.js';

try {
  const app = await NestFactory.createApplicationContext(WorkerModule.with(loadConfig(process.env)), {
    logger: ['log', 'warn', 'error'],
  });
  app.enableShutdownHooks();
  app.get(Queues).start();
  new Logger('Trivium').log('Worker running');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

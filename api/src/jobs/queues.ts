import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { type Job, Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { CONFIG, type Config } from '../config.js';
import { Payouts } from '../payouts/payouts.js';
import { ATTEMPTS, Jobs } from './jobs.js';
import type { Topic } from './outbox.js';
import { Reconcile } from './reconcile.js';

const RELAY_MS = 1_000;
const DAY_SECONDS = 24 * 60 * 60;

/** The only file that talks to Redis. If Redis is down, work waits in the outbox. */
@Injectable()
export class Queues implements OnModuleDestroy {
  private readonly log = new Logger('Queues');
  /** Workers wait for Redis as long as it takes. */
  private readonly patient: Redis;
  /** Adding gives up at once. The outbox still has the row, so there's nothing to lose. */
  private readonly hasty: Redis;
  private readonly work: Queue;
  private readonly schedule: Queue;
  private workers: Worker[] = [];
  private stopped = false;
  private relaying: Promise<void> = Promise.resolve();
  private redisDown = false;

  constructor(
    @Inject(CONFIG) config: Config,
    private readonly jobs: Jobs,
    private readonly reconcile: Reconcile,
    private readonly payouts: Payouts,
  ) {
    this.patient = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
    this.hasty = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false });
    this.patient.on('error', (error) => this.redisProblem(error));
    this.hasty.on('error', (error) => this.redisProblem(error));
    this.work = new Queue('work', { connection: this.hasty });
    this.schedule = new Queue('schedule', { connection: this.patient });
  }

  start(): void {
    this.workers = [
      new Worker('work', (job) => this.jobs.run(job.name as Topic, job.data), {
        connection: this.patient,
        concurrency: 5,
      }),
      new Worker('schedule', (job) => (job.name === 'payouts' ? this.payouts.runDaily() : this.reconcile.run()), {
        connection: this.patient,
      }),
    ];
    this.workers[0]!.on('failed', (job, error) => void this.failed(job, error));
    this.workers[1]!.on('failed', (job, error) => this.log.error(`${job?.name} failed: ${error.stack}`));
    const onError = (error: Error) => this.redisProblem(error);
    for (const worker of this.workers) worker.on('error', onError);
    for (const queue of [this.work, this.schedule]) queue.on('error', onError);

    // Saved again on every reconnect, because a Redis without a disk comes back empty.
    this.patient.on('ready', () => void this.saveSchedules());
    if (this.patient.status === 'ready') void this.saveSchedules();
    this.relaying = this.relayForever();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    await this.relaying;
    await Promise.all(this.workers.map((worker) => worker.close()));
    await Promise.all([this.work.close(), this.schedule.close()]);
    this.patient.disconnect();
    this.hasty.disconnect();
  }

  /** They have fixed names, so doing this twice, or from two workers, doesn't double them. */
  private async saveSchedules(): Promise<void> {
    try {
      await this.schedule.upsertJobScheduler('reconcile', { pattern: '*/10 * * * *' }, { name: 'reconcile' });
      await this.schedule.upsertJobScheduler('payouts', { pattern: '0 9 * * *', tz: 'Africa/Lagos' }, { name: 'payouts' });
    } catch (error) {
      this.log.error(`Schedules not saved: ${error instanceof Error ? error.message : error}`);
    }
  }

  private async relayForever(): Promise<void> {
    while (!this.stopped) {
      try {
        const moved = await this.jobs.relay(async ({ id, topic, payload }) => {
          await this.work.add(topic, payload, {
            jobId: id,
            attempts: ATTEMPTS[topic],
            backoff: { type: 'exponential', delay: 2_000 },
            // Kept for a day so that a repeated ID is recognised.
            removeOnComplete: { age: DAY_SECONDS },
            removeOnFail: { age: DAY_SECONDS },
          });
        });
        this.redisDown = false;
        if (moved > 0) continue;
      } catch (error) {
        this.redisProblem(error as Error);
      }
      await new Promise((resolve) => setTimeout(resolve, RELAY_MS));
    }
  }

  private async failed(job: Job | undefined, error: Error): Promise<void> {
    if (!job) return;
    if (job.attemptsMade < (job.opts.attempts ?? 1)) {
      return this.log.warn(`${job.name} ${job.id} failed, will retry: ${error.message}`);
    }
    await this.jobs
      .gaveUp(job.name as Topic, job.data, error.message)
      .catch((problem: unknown) => this.log.error(`Could not record failed job ${job.id}: ${problem}`));
  }

  /** Once per outage, not once per second. */
  private redisProblem(error: Error): void {
    if (this.redisDown) return;
    this.redisDown = true;
    this.log.warn(`Queue problem, work is waiting in the outbox: ${error.message || error.name}`);
  }
}

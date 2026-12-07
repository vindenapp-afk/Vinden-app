import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUES } from './queues';
import { generateId } from '../db/id.helper';

@Injectable()
export class DelayedJobHelper {
  constructor(@InjectQueue(QUEUES.SCHEDULER) private queue: Queue) {}

  async scheduleAt(jobName: string, data: unknown, executeAt: Date, jobId?: string): Promise<void> {
    const delay = Math.max(0, executeAt.getTime() - Date.now());
    await this.queue.add(jobName, data, { delay, jobId: jobId ?? generateId() });
  }

  async cancel(jobId: string): Promise<void> {
    const job = await this.queue.getJob(jobId);
    if (job && (await job.isDelayed())) await job.remove();
  }
}

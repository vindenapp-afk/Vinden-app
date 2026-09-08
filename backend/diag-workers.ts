import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { EventDispatcher } from './src/lib/queue/event-dispatcher.service';
import { createDomainEvent } from './src/lib/domain';
import { PostCountersWorker } from './src/workers/post-counters.worker';
import { PrismaService } from './src/lib/db/prisma.service';
import { generateId } from './src/lib/db/id.helper';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  await app.init();

  const counters = app.get(PostCountersWorker);
  const w = (counters as any)._worker;
  console.log(
    '[diag] PostCountersWorker _worker?',
    !!w,
    w ? `running=${w.isRunning?.()} name=${w.name}` : '',
  );

  const prisma = app.get(PrismaService);
  const post = await prisma.post.findFirst({ select: { id: true, saveCount: true } });
  if (!post) {
    console.log('[diag] no post; seed first');
    await app.close();
    return;
  }
  console.log('[diag] target', post.id, 'saveCount', post.saveCount);

  const dispatcher = app.get(EventDispatcher);
  await dispatcher.emit(createDomainEvent('post.saved', 'post', post.id, generateId(), {}));

  const queue = (dispatcher as any).queue;
  const waiting = await queue.getWaitingCount();
  const active = await queue.getActiveCount();
  const failed = await queue.getFailedCount();
  const completed = await queue.getCompletedCount();
  console.log(
    `[diag] jobs in domain-events: waiting=${waiting} active=${active} failed=${failed} completed=${completed}`,
  );

  const failedJobs = await queue.getFailed();
  for (const j of failedJobs) {
    console.error(`[diag] Failed job ${j.id}: ${j.failedReason}`);
  }

  await new Promise((r) => setTimeout(r, 3000));
  const after = await prisma.post.findUnique({
    where: { id: post.id },
    select: { saveCount: true },
  });
  console.log('[diag] saveCount after:', after?.saveCount);
  await app.close();
}
main().catch((e) => {
  console.error('[diag] error', e);
  process.exit(1);
});

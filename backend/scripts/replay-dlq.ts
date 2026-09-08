/**
 * Stage 10 (WS1.3) — Replay dead-lettered BullMQ jobs.
 *
 * Reads un-replayed rows from `dead_letter_jobs`, re-enqueues each into its
 * original queue, and stamps `replayed_at`. Supports filtering by queue name
 * and a cap on how many to replay per run.
 *
 * Usage:
 *   npx ts-node scripts/replay-dlq.ts                        # replay all (max 100)
 *   npx ts-node scripts/replay-dlq.ts --queue notifications  # single queue
 *   npx ts-node scripts/replay-dlq.ts --limit 10             # cap per run
 *   npx ts-node scripts/replay-dlq.ts --list                 # inspect without replaying
 *   npx ts-node scripts/replay-dlq.ts --purge-days 30        # delete entries older than N days
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';

const prisma = new PrismaClient();

function parseArgs() {
  const args = process.argv.slice(2);
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--') && i + 1 < args.length && !args[i + 1].startsWith('--')) {
      flags[args[i].slice(2)] = args[i + 1];
      i++;
    } else if (args[i].startsWith('--')) {
      flags[args[i].slice(2)] = 'true';
    }
  }
  return flags;
}

function redisConnection() {
  const url = process.env.REDIS_QUEUE_URL;
  if (!url) throw new Error('REDIS_QUEUE_URL not set');
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    tls: parsed.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

async function main() {
  const flags = parseArgs();

  if (flags['purge-days']) {
    const days = parseInt(flags['purge-days'], 10);
    const cutoff = new Date(Date.now() - days * 86_400_000);
    const deleted = await prisma.deadLetterJob.deleteMany({
      where: { failedAt: { lt: cutoff } },
    });
    console.log(`Purged ${deleted.count} DLQ entries older than ${days} days`);
    return;
  }

  const limit = parseInt(flags.limit ?? '100', 10);
  const where: any = { replayedAt: null };
  if (flags.queue) where.queue = flags.queue;

  const rows = await prisma.deadLetterJob.findMany({
    where,
    orderBy: { failedAt: 'asc' },
    take: limit,
  });

  if (rows.length === 0) {
    console.log('No unreplayed DLQ entries found.');
    return;
  }

  if (flags.list === 'true') {
    console.log(`Found ${rows.length} unreplayed entries:\n`);
    for (const r of rows) {
      console.log(`  [${r.queue}] ${r.jobName} (${r.jobId ?? 'no-id'}) — failed ${r.failedAt.toISOString()}`);
      console.log(`    error: ${r.error.slice(0, 120)}`);
    }
    return;
  }

  console.log(`Replaying ${rows.length} DLQ entries…\n`);
  const connection = redisConnection();
  const queues = new Map<string, Queue>();

  let ok = 0;
  let fail = 0;
  for (const row of rows) {
    try {
      let queue = queues.get(row.queue);
      if (!queue) {
        queue = new Queue(row.queue, { connection });
        queues.set(row.queue, queue);
      }
      await queue.add(row.jobName, row.payload, {
        jobId: row.jobId ? `${row.jobId}-replay-${row.id.slice(0, 8)}` : undefined,
      });
      await prisma.deadLetterJob.update({
        where: { id: row.id },
        data: { replayedAt: new Date() },
      });
      console.log(`  ✓ ${row.queue}/${row.jobName} (${row.jobId ?? 'no-id'})`);
      ok++;
    } catch (err) {
      console.error(`  ✗ ${row.queue}/${row.jobName}: ${(err as Error).message}`);
      fail++;
    }
  }

  for (const q of queues.values()) await q.close();
  console.log(`\nDone: ${ok} replayed, ${fail} failed`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

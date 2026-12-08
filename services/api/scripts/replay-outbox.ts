/**
 * Re-deliver domain events after a queue-Redis loss.
 *
 *   npx ts-node scripts/replay-outbox.ts --since 2026-10-12T10:00:00Z            # dry run
 *   npx ts-node scripts/replay-outbox.ts --since 2026-10-12T10:00:00Z --apply    # do it
 *   options: --until <iso>  --limit <n>   (default limit 10 000)
 *
 * Dry run is the default. The running API/worker relays re-deliver the reset
 * rows within seconds; consumers are replay-safe (see src/infra/queue/outbox-replay.ts).
 * Choose `--since` as the failover/loss time minus a few minutes: a wider window
 * only costs relay time, a too-narrow one leaves lost work behind.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { replayDeliveredOutbox } from '../src/infra/queue/outbox-replay';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const sinceRaw = arg('since');
  if (!sinceRaw) {
    console.error('usage: replay-outbox.ts --since <iso> [--until <iso>] [--limit n] [--apply]');
    process.exit(2);
  }
  const since = new Date(sinceRaw);
  const until = arg('until') ? new Date(arg('until')!) : undefined;
  const limit = arg('limit') ? Number(arg('limit')) : undefined;
  const apply = process.argv.includes('--apply');

  const prisma = new PrismaClient();
  try {
    const result = await replayDeliveredOutbox(prisma as never, {
      since,
      until,
      limit,
      dryRun: !apply,
    });
    console.log(
      `${result.dryRun ? 'DRY RUN' : 'APPLIED'}: ${result.matched} delivered event(s) in window` +
        (result.dryRun
          ? ' (nothing changed; add --apply to re-queue)'
          : `, ${result.requeued} re-queued`),
    );
    for (const [type, n] of Object.entries(result.byType))
      console.log(`  ${String(n).padStart(6)}  ${type}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

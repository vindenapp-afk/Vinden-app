/**
 * Requeue verifications that failed because of an AI provider configuration
 * error (llm_auth_failed: key rejected, llm_model_unavailable: model missing),
 * after the configuration has been fixed. Operator-only: it needs the
 * database credentials and talks to the sidecar's /health directly.
 *
 *   npx ts-node --transpile-only scripts/requeue-provider-failures.ts                 # dry run: list candidates
 *   npx ts-node --transpile-only scripts/requeue-provider-failures.ts --apply         # requeue them
 *   options: --reason llm_auth_failed|llm_model_unavailable (comma list)
 *            --since <iso>   --post <id,id>   --limit <n> (default 500)
 *            --force          apply even if the sidecar does not report its models as usable
 *
 * Dry run is the default and changes nothing. With --apply the sidecar's
 * /health (AI_SERVICE_URL, default http://localhost:8000) must report
 * model_check ok (or skipped, for providers without a model list) first:
 * requeueing into a configuration that is still broken would only fail again.
 * The running API/worker outbox relay delivers the requeued runs within
 * seconds. Safety rules: src/domain/verification/provider-recovery.ts.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import {
  requeueProviderConfigFailures,
  RecoveryDb,
} from '../src/domain/verification/provider-recovery';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const list = (v?: string) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined);

async function sidecarModelCheck(): Promise<string> {
  const url = (process.env.AI_SERVICE_URL || 'http://localhost:8000') + '/health';
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    const body = (await res.json()) as { model_check?: { status?: string; reason?: string } };
    const mc = body.model_check;
    return mc?.status ? `${mc.status}${mc.reason ? ` (${mc.reason})` : ''}` : 'missing';
  } catch (err) {
    return `unreachable (${(err as Error).name})`;
  }
}

async function main() {
  const apply = process.argv.includes('--apply');
  const force = process.argv.includes('--force');
  const sinceRaw = arg('since');
  const since = sinceRaw ? new Date(sinceRaw) : undefined;
  if (since && Number.isNaN(since.getTime())) throw new Error(`--since is not a date: ${sinceRaw}`);
  const limit = arg('limit') ? Number(arg('limit')) : undefined;

  const health = await sidecarModelCheck();
  console.log(`sidecar model_check: ${health}`);
  const usable = health.startsWith('ok') || health.startsWith('skipped');
  if (apply && !usable && !force) {
    console.error('Refusing to requeue: the sidecar does not report usable models. Fix the configuration first, or pass --force.');
    process.exit(3);
  }

  const prisma = new PrismaClient();
  try {
    const result = await requeueProviderConfigFailures(prisma as unknown as RecoveryDb, {
      dryRun: !apply,
      reasons: list(arg('reason')),
      since,
      postIds: list(arg('post')),
      limit,
    });
    console.log(
      `${result.dryRun ? 'DRY RUN' : 'APPLIED'}: ${result.candidates.length} work(s) failed on provider configuration` +
        (result.dryRun
          ? ' (nothing changed; add --apply to requeue)'
          : `, ${result.requeued.length} requeued, ${result.skipped.length} skipped (changed meanwhile)`),
    );
    for (const c of result.candidates) {
      const mark = result.dryRun ? ' ' : result.requeued.includes(c.postId) ? '+' : '-';
      console.log(
        `  ${mark} ${c.postId}  ${c.reason.padEnd(22)} ${c.sourceType.padEnd(8)} ${c.postStatus.padEnd(21)} failed ${c.failedAt?.toISOString() ?? '?'}`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

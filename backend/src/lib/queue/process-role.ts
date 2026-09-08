/**
 * Stage 10 — the api/worker process split (PROCESS_ROLE env, config.schema).
 *
 * BullMQ `@Processor` classes start consuming the moment Nest instantiates
 * them, so the split is enforced by conditionally including the worker
 * providers in each module's provider array. This is read from `process.env`
 * directly (not the validated config service) because provider arrays are
 * evaluated at module-decoration time, before DI is available — the config
 * schema still validates the value at boot, so a typo fails fast.
 *
 * `api`  → no workers (RUNS_WORKERS = false)
 * `worker` / `all` (default) → workers run (RUNS_WORKERS = true)
 *
 * Default `all` keeps local dev, CI, and testcontainers identical to before
 * Stage 10 (one process does everything).
 */
export const RUNS_WORKERS = process.env.PROCESS_ROLE !== 'api';

/** Spread helper: `...workerProviders([WorkerA, WorkerB])` in a providers array. */
export function workerProviders<T>(providers: T[]): T[] {
  return RUNS_WORKERS ? providers : [];
}

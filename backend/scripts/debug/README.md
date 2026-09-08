# Debug scripts

One-off diagnostic scripts kept for reference. **Not wired into `package.json`** —
run them ad hoc with `ts-node` when investigating a specific issue.

| File | Purpose |
|------|---------|
| `diag-workers.ts` | Inspect BullMQ worker/queue state (counts, stalled jobs, DLQ). |

(`inspect_svix*.ts` were removed with Clerk — no more webhooks, see ADR 0008.)

Moved here from the repo root during the 2026-09 restructuring; previously they
sat loose next to `package.json`.

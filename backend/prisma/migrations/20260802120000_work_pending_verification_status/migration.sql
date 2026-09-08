-- Vinden V1 — verification-gated work publish.
--
-- A work post the author "published" now lands in `pending_verification` and
-- only becomes `published` (world-visible) once VerificationWorker's report
-- clears the confidence threshold. Existing published works are grandfathered:
-- this migration adds the enum value and touches no rows.
--
-- ALTER TYPE ... ADD VALUE is allowed inside a transaction on PG 12+ as long as
-- the new label is not USED in the same transaction — this migration only adds it.
ALTER TYPE "post_status" ADD VALUE IF NOT EXISTS 'pending_verification';

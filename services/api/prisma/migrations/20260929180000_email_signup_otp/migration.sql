-- Email/password signup with OTP email verification (EmailAuthService).
--
-- Until now local auth was a single hardcoded bootstrap admin (LocalAuthService)
-- plus Google sign-in — there was no general "create an account" path. This adds
-- one: a User row is created eagerly at `pending_verification`, holding a
-- password hash and a hashed OTP with an expiry; it only becomes a normal
-- `pending_onboarding` user (same as any other new signup) once the OTP is
-- verified. otpSentAt drives the resend cooldown.
--
-- ALTER TYPE ... ADD VALUE is allowed inside a transaction on PG 12+ so long as
-- the new label is not USED in the same transaction — it is not here.
ALTER TYPE "account_status" ADD VALUE IF NOT EXISTS 'pending_verification';

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "otp_code_hash" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "otp_expires_at" TIMESTAMPTZ;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "otp_sent_at" TIMESTAMPTZ;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified_at" TIMESTAMPTZ;

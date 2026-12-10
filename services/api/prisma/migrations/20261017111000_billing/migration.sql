CREATE TABLE "billing_accounts" (
  "user_id" UUID PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
  "stripe_customer_id" TEXT NOT NULL UNIQUE,
  "subscription_id" TEXT,
  "status" TEXT NOT NULL DEFAULT 'free',
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "billing_webhook_receipts" (
  "id" TEXT PRIMARY KEY,
  "processed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

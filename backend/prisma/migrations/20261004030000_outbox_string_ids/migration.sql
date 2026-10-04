-- Scheduled/analytics events also use stable non-UUID identifiers.
ALTER TABLE "domain_event_outbox" ALTER COLUMN "id" TYPE VARCHAR(300) USING "id"::text;

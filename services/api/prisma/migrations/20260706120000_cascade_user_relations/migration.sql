-- Align media_assets, notifications, and user_notification_settings with the
-- rest of the schema's convention: every other user-owned satellite table
-- cascades on user deletion. These three were left on ON DELETE RESTRICT,
-- which breaks the planned 30-day account-purge job (and any hard delete of
-- a user row) once the user has uploaded media, received a notification, or
-- touched notification settings.

-- AlterTable
ALTER TABLE "media_assets" DROP CONSTRAINT "media_assets_owner_user_id_fkey";
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_recipient_id_fkey";
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "user_notification_settings" DROP CONSTRAINT "user_notification_settings_user_id_fkey";
ALTER TABLE "user_notification_settings" ADD CONSTRAINT "user_notification_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

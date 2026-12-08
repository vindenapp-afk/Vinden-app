/**
 * Account data export: the Redis keys shared by SettingsService (request and
 * download) and ExportWorker (build). Only the S3 key is stored; a download
 * link is presigned fresh on each GET, so no URL sits in events or job data.
 */

/** Present while an export is being built (one at a time per user). */
export const exportInflightKey = (userId: string) => `export:inflight:${userId}`;

/** The latest finished export for a user: JSON `{ key, expiresAt }`. */
export const exportLatestKey = (userId: string) => `export:latest:${userId}`;

/** How long a finished export stays downloadable. */
export const EXPORT_AVAILABLE_SECONDS = 86_400; // 24h

/** Lifetime of each presigned download link handed to the browser. */
export const EXPORT_LINK_SECONDS = 300;

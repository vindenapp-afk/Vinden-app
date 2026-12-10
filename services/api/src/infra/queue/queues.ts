export const QUEUES = {
  DOMAIN_EVENTS: 'domain-events',
  NOTIFICATIONS: 'notifications',
  SEARCH_INDEXER: 'search-indexer',
  POST_COUNTERS: 'post-counters',
  ACTIVITY_LOG: 'activity-log',
  ANALYTICS: 'analytics',
  MEDIA_POSTPROC: 'media-postprocessing',
  ATS: 'ats',
  RESUME_PARSE: 'resume-parse',
  SCHEDULER: 'scheduler',
  // Stage 10: account data exports (GDPR-ish). Consumed by ExportWorker.
  EXPORTS: 'exports',
  // Vinden V1: proof-of-work verification pipeline. Consumed by VerificationWorker.
  VERIFICATION: 'verification',
  // Job matching: keeps job + seeker embeddings current. Consumed by MatchIndexWorker.
  MATCH_INDEX: 'match-index',
  // Sandbox verification prototype (SANDBOX_ENABLED). Consumed by SandboxWorker.
  SANDBOX: 'sandbox',
} as const;

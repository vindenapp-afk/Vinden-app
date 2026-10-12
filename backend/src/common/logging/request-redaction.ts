/** Shared by the HTTP logger and its credential-leak regression test. */
export const requestRedaction = {
  paths: [
    'req.headers.authorization',
    'req.headers.cookie',
    'req.headers["x-service-token"]',
    'res.headers["set-cookie"]',
    'res.headers["x-session-token"]',
  ],
  censor: '[REDACTED]',
};

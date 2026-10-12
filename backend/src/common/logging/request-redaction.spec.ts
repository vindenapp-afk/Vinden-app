import pino from 'pino';
import { requestRedaction } from './request-redaction';

describe('HTTP credential redaction', () => {
  it('removes request credentials and session cookies while preserving diagnostics', () => {
    let line = '';
    const logger = pino(
      { redact: requestRedaction },
      {
        write: (value: string) => {
          line += value;
        },
      },
    );
    logger.info({
      req: {
        method: 'GET',
        url: '/api/v1/profile',
        headers: {
          authorization: 'Bearer synthetic-secret',
          cookie: 'session=private-cookie',
          'x-service-token': 'private-service-token',
          'x-request-id': 'request-123',
        },
      },
      res: { statusCode: 200, headers: { 'set-cookie': ['session=private-response-cookie'] } },
    });
    for (const secret of [
      'synthetic-secret',
      'private-cookie',
      'private-service-token',
      'private-response-cookie',
    ]) {
      expect(line).not.toContain(secret);
    }
    const log = JSON.parse(line);
    expect(log.req.headers.authorization).toBe('[REDACTED]');
    expect(log.req.headers.cookie).toBe('[REDACTED]');
    expect(log.req.headers['x-service-token']).toBe('[REDACTED]');
    expect(log.res.headers['set-cookie']).toBe('[REDACTED]');
    expect(log.req.headers['x-request-id']).toBe('request-123');
    expect(log.res.statusCode).toBe(200);
  });
});

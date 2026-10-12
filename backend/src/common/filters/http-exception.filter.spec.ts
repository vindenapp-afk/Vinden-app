import { ArgumentsHost, Logger, NotFoundException } from '@nestjs/common';
import { ZodValidationException } from 'nestjs-zod';
import { z } from 'zod';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter public error contract', () => {
  function respond(error: unknown) {
    const response = { status: jest.fn(), json: jest.fn() };
    response.status.mockReturnValue(response);
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ url: '/api/v1/example' }),
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;
    new HttpExceptionFilter().catch(error, host);
    return { status: response.status.mock.calls[0][0], body: response.json.mock.calls[0][0] };
  }

  it('does not expose database errors, credentials, or stack traces', () => {
    const error = new Error(
      'SQL failure: connection password=private-test-marker at internal-host',
    );
    const result = respond(error);
    expect(result.status).toBe(500);
    expect(result.body.detail).toBe('An unexpected error occurred');
    expect(JSON.stringify(result.body)).not.toContain('private-test-marker');
    expect(JSON.stringify(result.body)).not.toContain('internal-host');
    expect(result.body).not.toHaveProperty('stack');
  });

  it('maps malformed-identifier database errors to 400, not 500', () => {
    const p2010 = Object.assign(new Error('Raw query failed. Code: `22P02`. Message: `invalid input syntax for type uuid: "x"`'), {
      code: 'P2010',
      meta: { code: '22P02', message: 'invalid input syntax for type uuid: "x"' },
    });
    const typed = Object.assign(new Error('Inconsistent column data'), { code: 'P2023' });
    const nulByte = Object.assign(
      new Error(
        'ConnectorError { kind: QueryError(PostgresError { code: "22021", message: "invalid byte sequence for encoding UTF8: 0x00" }) }',
      ),
      { name: 'PrismaClientUnknownRequestError' },
    );
    for (const error of [p2010, typed, nulByte]) {
      const result = respond(error);
      expect(result.status).toBe(400);
      expect(JSON.stringify(result.body)).not.toContain('22P02');
      expect(JSON.stringify(result.body)).not.toContain('uuid');
    }
  });

  it('keeps unrelated Prisma errors as 500s', () => {
    const result = respond(Object.assign(new Error('unique violation'), { code: 'P2002' }));
    expect(result.status).toBe(500);
    // A SQLSTATE in the message of a non-Prisma error must not be reclassified.
    expect(respond(new Error('driver said 22P02')).status).toBe(500);
  });

  it('passes body-parser client errors through instead of reporting 500', () => {
    const tooLarge = Object.assign(new Error('request entity too large'), {
      status: 413,
      statusCode: 413,
      expose: true,
      type: 'entity.too.large',
    });
    const badJson = Object.assign(new SyntaxError('Unexpected token } in JSON'), {
      status: 400,
      statusCode: 400,
      expose: true,
      type: 'entity.parse.failed',
    });
    expect(respond(tooLarge).status).toBe(413);
    const parsed = respond(badJson);
    expect(parsed.status).toBe(400);
    expect(JSON.stringify(parsed.body)).not.toContain('Unexpected token');
  });

  it('does not trust a 4xx status on an error that is not marked client-exposed', () => {
    const result = respond(Object.assign(new Error('boom'), { status: 418 }));
    expect(result.status).toBe(500);
  });

  it('logs the cause of a 500 server-side while keeping it out of the response', () => {
    const spy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const result = respond(new Error('relation "secret_table" does not exist'));
      expect(result.status).toBe(500);
      expect(JSON.stringify(result.body)).not.toContain('secret_table');
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('secret_table'),
        expect.any(String),
      );
    } finally {
      spy.mockRestore();
    }
  });

  it('does not log expected 4xx responses as errors', () => {
    const spy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      respond(new NotFoundException('Post not found'));
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('preserves public missing-resource responses', () => {
    const result = respond(new NotFoundException('Post not found'));
    expect(result.status).toBe(404);
    expect(result.body.detail).toBe('Post not found');
  });

  it('returns field issues from the installed Zod version without echoing input', () => {
    const parsed = z
      .object({ email: z.string().email() })
      .safeParse({ email: 'private-test-marker' });
    if (parsed.success) throw new Error('Invalid fixture unexpectedly validated');
    const result = respond(new ZodValidationException(parsed.error));
    expect(result.status).toBe(422);
    expect(result.body.errors).toEqual([
      expect.objectContaining({
        path: ['email'],
        message: expect.any(String),
        code: expect.any(String),
      }),
    ]);
    expect(JSON.stringify(result.body)).not.toContain('private-test-marker');
  });
});

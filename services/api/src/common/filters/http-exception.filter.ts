import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { requestContext } from '../middleware/request-id.middleware';
import { DomainException } from '../exceptions/domain.exception';
import { ZodValidationException } from 'nestjs-zod';

/**
 * Postgres/Prisma errors that mean "the client sent malformed input", not "the
 * server is broken": 22P02 invalid_text_representation (a non-UUID in a
 * `::uuid` cast), 22021 character_not_in_repertoire (a NUL byte in text), and
 * 22007/22008 invalid or out-of-range datetime (a bad timestamp in a cursor).
 * They surface as P2010/P2023 or as an unknown-request error whose message
 * carries the SQLSTATE.
 */
const MALFORMED_INPUT_SQLSTATE = /22P02|22021|22007|22008/;

function isMalformedInputDbError(exception: unknown): boolean {
  if (typeof exception !== 'object' || exception === null) return false;
  const e = exception as {
    code?: unknown;
    name?: unknown;
    message?: unknown;
    meta?: { code?: unknown };
  };
  if (e.code === 'P2023') return true;
  const fromPrisma =
    e.code === 'P2010' || (typeof e.name === 'string' && e.name.startsWith('PrismaClient'));
  if (!fromPrisma) return false;
  if (typeof e.meta?.code === 'string' && MALFORMED_INPUT_SQLSTATE.test(e.meta.code)) return true;
  return typeof e.message === 'string' && MALFORMED_INPUT_SQLSTATE.test(e.message);
}

/**
 * Errors raised by Express middleware (body-parser: 413 too large, 400 bad
 * JSON) carry a 4xx `status` and `expose: true` but are not HttpExceptions;
 * without this they were reported as 500.
 */
function clientErrorStatus(exception: unknown): number | null {
  if (typeof exception !== 'object' || exception === null) return null;
  const e = exception as { status?: unknown; statusCode?: unknown; expose?: unknown };
  const status = typeof e.status === 'number' ? e.status : e.statusCode;
  if (typeof status === 'number' && status >= 400 && status < 500 && e.expose === true) {
    return status;
  }
  return null;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const store = requestContext.getStore();
    const requestId = store?.requestId || 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let title = 'Internal Server Error';
    let detail = 'An unexpected error occurred';
    let type = 'https://api.hatch.app/errors/internal-error';
    let errors: unknown = undefined;

    if (exception instanceof ZodValidationException) {
      status = HttpStatus.UNPROCESSABLE_ENTITY;
      title = 'Validation Error';
      detail = 'The request parameters were invalid.';
      type = 'https://api.hatch.app/errors/validation-error';
      const zodError = exception.getZodError() as {
        issues: { path: PropertyKey[]; code: string; message: string }[];
      };
      errors = zodError.issues.map(({ path, code, message }) => ({ path, code, message }));
    } else if (exception instanceof DomainException) {
      status = exception.getStatus();
      title = exception.message;
      detail = typeof exception.details === 'string' ? exception.details : exception.message;
      type = exception.type;
      errors = exception.details;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      title = exception.name;
      detail = typeof res === 'string' ? res : (res as any).message || exception.message;
      type = `https://api.hatch.app/errors/http-${status}`;
    } else if (isMalformedInputDbError(exception)) {
      status = HttpStatus.BAD_REQUEST;
      title = 'Bad Request';
      detail = 'One of the identifiers in the request is malformed.';
      type = `https://api.hatch.app/errors/http-${status}`;
    } else if (clientErrorStatus(exception) !== null) {
      status = clientErrorStatus(exception) as number;
      title = status === 413 ? 'Payload Too Large' : 'Bad Request';
      detail =
        status === 413 ? 'The request body is too large.' : 'The request could not be parsed.';
      type = `https://api.hatch.app/errors/http-${status}`;
    }

    if (status >= 500) {
      // Never ship the cause to the client, but never swallow it either — an
      // unlogged 500 is undebuggable and invisible to alerting.
      const err = exception instanceof Error ? exception : new Error(String(exception));
      this.logger.error(
        `${request.method} ${request.path} -> ${status} [${requestId}]: ${err.message}`,
        err.stack,
      );
    }

    const errorResponse = {
      type,
      title,
      status,
      detail,
      instance: request.url,
      request_id: requestId,
      ...(errors != null ? { errors } : {}),
    };

    response.status(status).json(errorResponse);
  }
}

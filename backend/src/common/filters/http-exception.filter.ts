import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';
import { requestContext } from '../middleware/request-id.middleware';
import { DomainException } from '../exceptions/domain.exception';
import { ZodValidationException } from 'nestjs-zod';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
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
    let errors = undefined;

    if (exception instanceof ZodValidationException) {
      status = HttpStatus.UNPROCESSABLE_ENTITY;
      title = 'Validation Error';
      detail = 'The request parameters were invalid.';
      type = 'https://api.hatch.app/errors/validation-error';
      const zodError = exception.getZodError() as { errors?: any };
      errors = zodError?.errors;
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
    } else if (exception instanceof Error) {
      detail = exception.message; // Consider hiding in prod
    }

    const errorResponse = {
      type,
      title,
      status,
      detail,
      instance: request.url,
      request_id: requestId,
      ...(errors && { errors }),
    };

    response.status(status).json(errorResponse);
  }
}

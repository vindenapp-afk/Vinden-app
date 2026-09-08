import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { AsyncLocalStorage } from 'async_hooks';
import { uuidv7 } from 'uuidv7';

export const requestContext = new AsyncLocalStorage<{ requestId: string }>();

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const requestId = (req.headers['x-request-id'] as string) || uuidv7();
    res.setHeader('x-request-id', requestId);
    requestContext.run({ requestId }, () => {
      // Set the property on the request object so that Pino can read it
      req['id'] = requestId;
      next();
    });
  }
}

import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Principal } from '../guards/auth.guard';

export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): Principal => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);

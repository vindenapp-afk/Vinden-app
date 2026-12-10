import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ALLOW_PENDING_DELETION_KEY } from '../decorators/allow-pending-deletion.decorator';
import { SessionTokenService } from '../../infra/auth/session-token.service';
import { PrismaService } from '../../infra/db/prisma.service';
import { isInfrastructureError } from '../../infra/db/infrastructure-error';
import { Request, Response } from 'express';

export interface Principal {
  /** Our internal UUID (from users table) */
  userId: string;
  /** Auth subject the session token carries (`users.clerk_id`: `email_<addr>`, `google_<sub>`, `local_admin`) */
  authSubject: string;
  /** User's primary email */
  email: string;
  /** Account lifecycle status */
  accountStatus: string;
  /** Durable session id (`user_sessions`) */
  sessionId: string;
}

@Injectable()
export class SessionAuthGuard implements CanActivate {
  private readonly logger = new Logger(SessionAuthGuard.name);

  constructor(
    private reflector: Reflector,
    private sessionTokens: SessionTokenService,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Check @Public() decorator
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid authorization header');
    }

    const token = authHeader.substring(7);
    try {
      // 1. Verify the session token (local JWT — see infra/auth/session-token.service.ts).
      const {
        sub: authSubject,
        email,
        sessionId,
        renewedToken,
      } = await this.sessionTokens.verifySessionToken(token, { renew: true });

      // 2. Look up our internal user by clerk_id. The row is created up front by
      //    the auth path that mints the token (LocalAuthService.login now; the
      //    Google handler later), so a verified token with no row is a real error.
      const user = await this.prisma.user.findUnique({
        where: { authSubject: authSubject },
        select: {
          id: true,
          authSubject: true,
          primaryEmail: true,
          accountStatus: true,
        },
      });

      if (!user) {
        throw new UnauthorizedException('Account not found for this session');
      }

      // Match realtime authorization: a suspended account must not retain
      // access to HTTP writes through an otherwise valid session token.
      if (user.accountStatus === 'suspended' || user.accountStatus === 'deleted') {
        throw new UnauthorizedException('Account is unavailable');
      }

      // 3. Check account lifecycle — block login for pending_deletion, except
      // on the route whose entire purpose is to reverse that status.
      const allowPendingDeletion = this.reflector.getAllAndOverride<boolean>(
        ALLOW_PENDING_DELETION_KEY,
        [context.getHandler(), context.getClass()],
      );
      if (user.accountStatus === 'pending_deletion' && !allowPendingDeletion) {
        throw new UnauthorizedException('Account is scheduled for deletion. Login is blocked.');
      }

      // 4. Inject principal into request
      const principal: Principal = {
        userId: user.id,
        authSubject: user.authSubject,
        email: user.primaryEmail || email || '',
        accountStatus: user.accountStatus,
        sessionId,
      };
      (request as any).user = principal;
      if (renewedToken) {
        // Sliding session: the client swaps its stored token for this one.
        context.switchToHttp().getResponse<Response>().setHeader('X-Session-Token', renewedToken);
      }
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      // A dependency outage is not an authentication failure. Answering 401 here
      // makes every client discard a valid session (the SPA clears its token on
      // 401), so a database blip would sign everybody out. 503 is retryable.
      if (isInfrastructureError(error)) {
        this.logger.warn(`Auth dependency unavailable: ${(error as Error).name}`);
        throw new ServiceUnavailableException('Service temporarily unavailable');
      }
      // Rejection detail stays at debug: invalid tokens are attacker-controlled
      // input, so warn-level logging lets anyone flood the logs and the message
      // text can echo token fragments.
      this.logger.debug(`Token verification failed: ${(error as Error).name}`);
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}

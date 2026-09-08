import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ALLOW_PENDING_DELETION_KEY } from '../decorators/allow-pending-deletion.decorator';
import { ClerkService } from '../../lib/clerk/clerk.service';
import { PrismaService } from '../../lib/db/prisma.service';
import { Request } from 'express';

export interface Principal {
  /** Our internal UUID (from users table) */
  userId: string;
  /** Clerk's user ID (e.g., "user_2abc...") */
  clerkUserId: string;
  /** User's primary email */
  email: string;
  /** Account lifecycle status */
  accountStatus: string;
  /** Clerk session ID */
  sessionId: string;
}

@Injectable()
export class ClerkAuthGuard implements CanActivate {
  private readonly logger = new Logger(ClerkAuthGuard.name);

  constructor(
    private reflector: Reflector,
    private clerkService: ClerkService,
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
      // 1. Verify the session token (local JWT — see lib/clerk/clerk.service.ts).
      const {
        sub: clerkUserId,
        email,
        sessionId,
      } = await this.clerkService.verifySessionToken(token);

      // 2. Look up our internal user by clerk_id. The row is created up front by
      //    the auth path that mints the token (LocalAuthService.login now; the
      //    Google handler later), so a verified token with no row is a real error.
      const user = await this.prisma.user.findUnique({
        where: { clerkId: clerkUserId },
        select: {
          id: true,
          clerkId: true,
          primaryEmail: true,
          accountStatus: true,
        },
      });

      if (!user) {
        throw new UnauthorizedException('Account not found for this session');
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
        clerkUserId: user.clerkId,
        email: user.primaryEmail || email || '',
        accountStatus: user.accountStatus,
        sessionId,
      };
      (request as any).user = principal;
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      // TEMP diagnostic (warn so it prints at the default pino `info` level): surface
      // the real reason verifyToken rejected the token. Revert to .debug once resolved.
      this.logger.warn(
        `Token verification failed: ${(error as Error).name}: ${(error as Error).message}`,
      );
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}

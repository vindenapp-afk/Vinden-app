import { SetMetadata } from '@nestjs/common';

export const ALLOW_PENDING_DELETION_KEY = 'allowPendingDeletion';

/**
 * Marks a route as reachable by a `pending_deletion` account.
 * SessionAuthGuard blocks pending_deletion accounts by default (arch §4.1);
 * the single legitimate exception is the endpoint that reverses that status.
 */
export const AllowPendingDeletion = () => SetMetadata(ALLOW_PENDING_DELETION_KEY, true);

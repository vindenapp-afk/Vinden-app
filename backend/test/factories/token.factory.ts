import { generateId } from '../../src/lib/db/id.helper';

/**
 * Creates a mock Clerk user ID for testing.
 * In real tests, we mock ClerkService.verifySessionToken() rather than
 * creating actual JWT tokens, since Clerk manages token generation.
 */
export function createMockClerkUserId(): string {
  return `user_test_${generateId().replace(/-/g, '').substring(0, 16)}`;
}

/**
 * Creates a mock principal object for testing.
 * Use this with ClerkService mock to simulate authenticated requests.
 */
export function createMockPrincipal(overrides?: Partial<{
  userId: string;
  clerkUserId: string;
  email: string;
  accountStatus: string;
  sessionId: string;
}>) {
  return {
    userId: overrides?.userId ?? generateId(),
    clerkUserId: overrides?.clerkUserId ?? createMockClerkUserId(),
    email: overrides?.email ?? 'test@hatch.app',
    accountStatus: overrides?.accountStatus ?? 'active',
    sessionId: overrides?.sessionId ?? `sess_test_${Date.now()}`,
  };
}

/**
 * Provides a mock implementation for ClerkService.
 * Use with NestJS Test.createTestingModule():
 *
 * ```typescript
 * const module = await Test.createTestingModule({
 *   providers: [
 *     { provide: ClerkService, useValue: createMockClerkService(clerkUserId) },
 *   ],
 * }).compile();
 * ```
 */
export function createMockClerkService(clerkUserId: string, email = 'test@hatch.app') {
  return {
    verifySessionToken: jest.fn().mockResolvedValue({
      sub: clerkUserId,
      email,
      sessionId: `sess_test_${Date.now()}`,
    }),
    getUser: jest.fn().mockResolvedValue({
      id: clerkUserId,
      emailAddresses: [{ emailAddress: email }],
      firstName: 'Test',
      lastName: 'User',
    }),
    listUserSessions: jest.fn().mockResolvedValue({ data: [] }),
    revokeSession: jest.fn().mockResolvedValue({}),
  };
}

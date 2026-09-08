/**
 * Push driver seam (Stage 4). Keeps FCM/APNs credentials out of the critical
 * path: the `log` driver (default) makes the whole pipeline testable end-to-end
 * in dev/CI; the `fcm` driver lands only when procurement provides a Firebase
 * service account (see Hatch_Tech_Stack_and_Procurement.md).
 */
export const PUSH_DRIVER = 'PUSH_DRIVER';

export interface PushMessage {
  title: string;
  body: string;
  data: Record<string, string>;
}

export interface PushDriver {
  /**
   * Deliver a push to the given device tokens. Returns the tokens that were
   * rejected as invalid/unregistered so the caller can prune `user_devices`.
   */
  send(tokens: string[], message: PushMessage): Promise<{ invalidTokens: string[] }>;
}

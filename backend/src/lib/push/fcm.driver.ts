import { Logger } from '@nestjs/common';
import { PushDriver, PushMessage } from './push-driver';

/**
 * FCM driver (behind PUSH_DRIVER=fcm). APNs rides through FCM. The
 * `firebase-admin` dependency is loaded lazily so it is only required when this
 * driver is actually selected — the `log` driver keeps CI dependency-free.
 * Invalid-token responses are returned so the worker can prune `user_devices`.
 */
export class FcmPushDriver implements PushDriver {
  private readonly logger = new Logger(FcmPushDriver.name);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private messaging: any;

  constructor(serviceAccountJson: string) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const admin = require('firebase-admin');
    if (admin.apps.length === 0) {
      admin.initializeApp({
        credential: admin.credential.cert(JSON.parse(serviceAccountJson)),
      });
    }
    this.messaging = admin.messaging();
  }

  async send(tokens: string[], message: PushMessage): Promise<{ invalidTokens: string[] }> {
    if (tokens.length === 0) return { invalidTokens: [] };
    const res = await this.messaging.sendEachForMulticast({
      tokens,
      notification: { title: message.title, body: message.body },
      data: message.data,
    });

    const invalidTokens: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    res.responses.forEach((r: any, i: number) => {
      if (!r.success) {
        const code = r.error?.code ?? '';
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          invalidTokens.push(tokens[i]);
        } else {
          this.logger.warn(`FCM send error for token ${i}: ${code}`);
        }
      }
    });
    return { invalidTokens };
  }
}

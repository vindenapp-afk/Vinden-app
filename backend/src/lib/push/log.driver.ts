import { Logger } from '@nestjs/common';
import { PushDriver, PushMessage } from './push-driver';

/**
 * Default driver for dev/CI: structured-logs the payload instead of hitting a
 * push provider. CI asserts against these log lines. Never prunes tokens.
 */
export class LogPushDriver implements PushDriver {
  private readonly logger = new Logger(LogPushDriver.name);

  async send(tokens: string[], message: PushMessage): Promise<{ invalidTokens: string[] }> {
    this.logger.log(
      `[push:log] title="${message.title}" body="${message.body}" ` +
        `data=${JSON.stringify(message.data)} tokens=${tokens.length}`,
    );
    return { invalidTokens: [] };
  }
}

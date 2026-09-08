import { Provider, Logger } from '@nestjs/common';
import { HatchConfigService } from '../config/config.service';
import { PUSH_DRIVER, PushDriver } from './push-driver';
import { LogPushDriver } from './log.driver';
import { FcmPushDriver } from './fcm.driver';

/**
 * Chooses the push driver from config at boot. `fcm` requires
 * FCM_SERVICE_ACCOUNT_JSON; if it's missing we fall back to the log driver so a
 * misconfiguration degrades gracefully rather than crashing the app.
 */
export const pushDriverProvider: Provider = {
  provide: PUSH_DRIVER,
  useFactory: (config: HatchConfigService): PushDriver => {
    const logger = new Logger('PushDriverProvider');
    const driver = config.get('PUSH_DRIVER');
    if (driver === 'fcm') {
      const json = config.get('FCM_SERVICE_ACCOUNT_JSON');
      if (!json) {
        logger.warn('PUSH_DRIVER=fcm but FCM_SERVICE_ACCOUNT_JSON is unset — using log driver');
        return new LogPushDriver();
      }
      return new FcmPushDriver(json);
    }
    return new LogPushDriver();
  },
  inject: [HatchConfigService],
};

/**
 * Push registration — the client half of `PUT /devices`, which the notification
 * fan-out worker reads to find recipients. Without this the worker has no devices
 * to deliver to, so every push notification is a no-op.
 *
 * Flow: ask permission → get the Expo push token → PUT /devices. The token is
 * cached so sign-out can DELETE /devices/:pushToken for exactly this device.
 *
 * IMPORTANT — expo-notifications is loaded lazily, never at module scope.
 * Expo Go (SDK 53+) removed remote push and the module THROWS on import there,
 * which takes down every file in the import chain (the root layout included) with
 * a "missing the required default export" error that looks nothing like the cause.
 * So: skip it in Expo Go (`appOwnership === 'expo'` is true only there — a
 * dev-client build reports null and does get push), and wrap the require anyway.
 */
import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { useAuth } from '@clerk/clerk-expo';
import { useMessages } from './messages';

/** Type-only — erased at compile time, so it never triggers a runtime require. */
type NotificationsModule = typeof import('expo-notifications');

/** True only inside Expo Go; dev-client and standalone builds report null. */
const isExpoGo = Constants.appOwnership === 'expo';

let cachedToken: string | null = null;
let notifications: NotificationsModule | null | undefined;

/** Resolves expo-notifications once, or null where push isn't available. */
function loadNotifications(): NotificationsModule | null {
  if (notifications !== undefined) return notifications;
  if (isExpoGo) {
    notifications = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-notifications') as NotificationsModule;
    // Foreground behaviour: show the banner rather than swallowing it.
    mod.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: true,
      }),
    });
    notifications = mod;
  } catch {
    notifications = null;
  }
  return notifications;
}

/** The EAS project id the push service issues tokens against. */
function projectId(): string | undefined {
  return (
    Constants.expoConfig?.extra?.eas?.projectId ??
    (Constants as any)?.easConfig?.projectId ??
    undefined
  );
}

export async function getPushToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  const Notifications = loadNotifications();
  if (!Notifications) return null;
  try {
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const asked = await Notifications.requestPermissionsAsync();
      status = asked.status;
    }
    if (status !== 'granted') return null;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Default',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const id = projectId();
    const res = await Notifications.getExpoPushTokenAsync(id ? { projectId: id } : undefined);
    cachedToken = res.data;
    return cachedToken;
  } catch {
    // No push entitlement (simulator), or no EAS project configured yet.
    return null;
  }
}

/**
 * Registers this device once per signed-in session. Mount it high in the tree
 * (the root layout) so any authenticated screen keeps the registration fresh.
 * A no-op in Expo Go.
 */
export function usePushRegistration() {
  const { isSignedIn } = useAuth();
  const { registerDevice } = useMessages();
  const done = useRef(false);

  useEffect(() => {
    if (!isSignedIn || done.current || isExpoGo) return;
    let live = true;
    (async () => {
      const token = await getPushToken();
      if (!token || !live) return;
      try {
        await registerDevice(Platform.OS === 'ios' ? 'ios' : 'android', token);
        done.current = true;
      } catch {
        /* a failed registration just means no push until the next launch */
      }
    })();
    return () => {
      live = false;
    };
  }, [isSignedIn, registerDevice]);
}

/** Call before signing out so this device stops receiving the user's pushes. */
export function useUnregisterDevice() {
  const { unregisterDevice } = useMessages();
  return useCallback(async () => {
    if (!cachedToken) return;
    try {
      await unregisterDevice(cachedToken);
    } catch {
      /* best effort — signing out matters more than the cleanup */
    }
    cachedToken = null;
  }, [unregisterDevice]);
}

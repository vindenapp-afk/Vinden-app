import { useEffect } from 'react'
import { Platform } from 'react-native'
import Constants, { ExecutionEnvironment } from 'expo-constants'
import { useApi } from './ApiProvider'
import { useAuth } from './AuthProvider'

/**
 * Registers this device for push once the user is signed in
 * (`PUT /devices { platform, pushToken }`). Renders nothing.
 *
 * The backend sends through FCM (`PUSH_DRIVER=fcm`), so we register the raw
 * device token rather than an Expo push token. On Android that is the FCM
 * token; on iOS `getDevicePushTokenAsync` returns the APNs token, which FCM
 * only accepts once the app is configured with Firebase — until then iOS
 * registration is stored but won't deliver.
 *
 * Skipped entirely in Expo Go: since SDK 53 it no longer supports remote push,
 * and merely *importing* `expo-notifications` there throws on Android — which
 * would take down the whole app at startup. So the module is imported lazily,
 * and only in a development/production build.
 *
 * Best-effort: a denied permission or a failed call must never affect the
 * rest of the app, so every step is swallowed.
 */
export function PushRegistration() {
  const client = useApi()
  const { status } = useAuth()

  useEffect(() => {
    const isNative = Platform.OS === 'ios' || Platform.OS === 'android'
    const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient
    if (status !== 'authenticated' || !isNative || inExpoGo) return
    let cancelled = false

    ;(async () => {
      try {
        const Notifications = await import('expo-notifications')
        const existing = await Notifications.getPermissionsAsync()
        const granted = existing.granted || (await Notifications.requestPermissionsAsync()).granted
        if (!granted || cancelled) return

        const { data: pushToken } = await Notifications.getDevicePushTokenAsync()
        if (cancelled || typeof pushToken !== 'string' || !pushToken) return

        await client.put('/devices', { platform: Platform.OS, pushToken })
      } catch {
        // Push is an enhancement; ignore.
      }
    })()

    return () => {
      cancelled = true
    }
  }, [status, client])

  return null
}

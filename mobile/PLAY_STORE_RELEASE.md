# Google Play release

This project updates the existing Hatch Play application.

- Android package: `com.hatch.android.app`
- Local version baseline: `1.0.7` (`versionCode` 9); increase the code beyond the latest uploaded Play release before building. The separate Vinden EAS project manages version codes remotely.
- Required target API: 36

## One-time signing setup

1. Obtain the existing upload `.jks`/`.keystore`, alias, and passwords from the previous developer.
2. Verify its SHA-1 fingerprint with `keytool -list -v -keystore <path>` against the Upload key certificate in Play Console.
3. Copy `keystore.properties.example` to `android/keystore.properties`.
4. Enter the absolute keystore path and credentials in that ignored local file.

Never commit the keystore, `credentials.json` or `android/keystore.properties`. The local signing plugin leaves EAS cloud builds to use their remote credentials.

## Production configuration

Supply these values through the git-ignored `mobile/.env` file or the build environment:

- `EXPO_PUBLIC_API_URL` (HTTPS, including `/api/v1`)
- `EXPO_PUBLIC_WS_URL` (HTTPS backend origin)
- `EXPO_PUBLIC_GOOGLE_CLIENT_ID` when Google sign-in is enabled
- `EXPO_PUBLIC_PRIVACY_POLICY_URL`
- `EXPO_PUBLIC_TERMS_URL`
- `EXPO_PUBLIC_ACCOUNT_DELETION_URL`
- `EXPO_PUBLIC_SUPPORT_EMAIL`

`EXPO_PUBLIC_DEV_TOKEN` must be empty.

## Build

From `mobile/`:

```powershell
npm run typecheck
npm run release:check
npm run release:android
```

The release command preserves the generated Android directory so local signing properties survive prebuild. Do not run prebuild with `--clean` after placing credentials there.

The signed bundle is written to:

```text
mobile/android/app/build/outputs/bundle/release/app-release.aab
```

## Upload and test

1. In Play Console, open **Hatch**.
2. Go to **Test and release → Testing → Internal testing**.
3. Create a release and upload `app-release.aab`.
4. Add release notes, review, and start the internal rollout.
5. Install from the tester link and verify login, production API/WebSocket access, uploads, notifications, deep links, and account deletion.
6. Promote the validated release to **Production** and submit it for review.

Do not create a new Play application and do not delete the existing listing.

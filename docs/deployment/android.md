# Android (Google Play) release

The mobile app (`mobile/`, Expo) ships to Google Play as **Vinden**, package
`com.vindenapp.app` (same as the iOS bundle id). It is a **new Play listing**:
the older Hatch app `com.hatch.android.app` is not updated by these builds.
The package name is permanent once the first build is uploaded to Play; do not
change it afterwards.

## Build profiles (`mobile/eas.json`)

| Profile | Backend | Output | Play track |
|---|---|---|---|
| `staging` | staging (EAS environment `preview`) | `.aab` | internal testing |
| `production` | production (EAS environment `production`) | `.aab` | internal testing first; promote in Play Console |

Version codes are managed by EAS (`appVersionSource: remote`,
`autoIncrement`), so every build gets a new `versionCode`.

## Backend URL

The app reads `EXPO_PUBLIC_API_URL` (with the `/api/v1` prefix) and
`EXPO_PUBLIC_WS_URL` (host only) at **build** time; see `mobile/.env.example`.
They are not in `eas.json`: set them per EAS environment
(`preview` for staging, `production`) in the EAS project's environment
variables.

- Use **HTTPS**. Release builds of Android block plain HTTP.
- Staging: `https://app-staging.vindenapp.com/api/v1` for REST and
  `https://app-staging.vindenapp.com` for Socket.IO. Use this public origin;
  direct load-balancer requests are refused.
- Production: the production domain (`api.<domain>` / `app.<domain>`).

### Configure staging

From `mobile/`, authenticate to the linked EAS project and set the public
variables in its `preview` environment:

```sh
npx eas-cli@latest login
npx eas-cli@latest project:info
npx eas-cli@latest env:set --environment preview --name EXPO_PUBLIC_API_URL --value https://app-staging.vindenapp.com/api/v1 --visibility plaintext
npx eas-cli@latest env:set --environment preview --name EXPO_PUBLIC_WS_URL --value https://app-staging.vindenapp.com --visibility plaintext
npx eas-cli@latest env:list --environment preview
```

If `project:info` reports that this checkout is unlinked, run
`npx eas-cli@latest init` and select the existing Vinden project before setting
variables. Confirm its owner/project with the team; keep the Android package
`com.vindenapp.app`. EAS authentication and project access are required.

Some EAS CLI releases use `env:set` to create or update a variable (older releases
call creation `env:create`). See the [EAS environment documentation](https://docs.expo.dev/eas/environment-variables/manage/).
Remove any `EXPO_PUBLIC_DEV_TOKEN` and `EXPO_PUBLIC_GOOGLE_CLIENT_ID` values
from `preview`, including inherited account variables: staging has no Google
OAuth client. These public variables are embedded in the application bundle.

For local Expo Go or an export, copy `mobile/.env.staging.example` to
`mobile/.env.local`, or run `npx eas-cli@latest env:pull --environment preview`
from `mobile/`. Expo does not automatically select `.env.staging`.
Restart Metro with `npx expo start --go --clear` after changing variables.
The device needs internet access; API traffic goes to staging, while Expo Go
loads development code from the local Metro server. Sign up using an inbox
you control and enter the real six-digit email code.

### Check a production Android export

After loading the staging variables above, run from `mobile/`:

```sh
npx expo export --platform android --no-bytecode --clear --output-dir ../.local/staging-android-js
node ../scripts/mobile/check-release-bundle.mjs ../.local/staging-android-js --require https://app-staging.vindenapp.com/api/v1 --require https://app-staging.vindenapp.com
```

To verify token removal, temporarily set `EXPO_PUBLIC_DEV_TOKEN` in the shell
to a nonsecret sentinel before exporting and add `--forbid <sentinel>` to
the checker, then unset it. Never use a real token for this check.
The checker also rejects development API hosts. `--clear` prevents stale
inlined environment values from being reused; `--no-bytecode` makes the
release JavaScript inspectable. An export check does not verify native flows.

The web build uses `/api/v1` and same-origin Socket.IO by default: build
`frontend/` without `VITE_API_URL`, `VITE_WS_URL`, `VITE_DEV_TOKEN`, or
`VITE_GOOGLE_CLIENT_ID`. Media uploads PUT to presigned S3 URLs and then load
from `https://media-staging.vindenapp.com`. Browser uploads must run from the
allowed staging origin; a localhost page is not allowed by staging S3 CORS.

## Build and upload

```sh
cd mobile
npx eas-cli login
npx eas-cli build -p android --profile staging      # .aab, signed by EAS
```

This command starts a cloud build. Submit separately when release is authorized:
`npx eas-cli submit -p android --profile staging` (Play internal testing).
The staging profile produces an AAB for Play; use Expo Go for direct local
device testing, or install the AAB through the Play internal testing track.

The first upload to a new Play app must be done once by hand in Play Console;
`eas submit` needs a Google service-account key for later uploads (kept in
EAS, never in this repository).

## Play Console checklist

- Developer account. New personal accounts must run a closed test with at
  least 12 testers for 14 days before production access.
- Store listing, privacy policy URL, Data safety form, content rating.
- Account deletion available in the app and through a web link.
- Push notifications (optional): Firebase project, `google-services.json`,
  backend `PUSH_DRIVER=fcm` with the service-account JSON in Secrets Manager.

## Not changed yet

The deep-link scheme is still `hatch://` (`app.json` `scheme`). The backend
creates `hatch://` links for invites and event sharing, so renaming it means
changing the backend, the app and their tests together.

## Linked Vinden project (2026-10-17)

Expo owner: `piyush_soni123`; project: `vinden`; project ID:
`3ca9e8b9-d93d-422a-8a09-ee275db7fe3e`. The preview API and WebSocket
variables are configured remotely. Android builds use the package `com.vindenapp.app`
(decided 2026-10-18; previously planned as an update to the Hatch listing
`com.hatch.android.app`).

The first cloud AAB build is [build 7b4003c1](https://expo.dev/accounts/piyush_soni123/projects/vinden/builds/7b4003c1-5875-4dfa-b6ab-184ec7f94fb1),
version 1.0.7, remote version code 10, was built for the old package and must not
be submitted. Rebuild for `com.vindenapp.app`. As a new listing it has no existing
upload key: create the app in Play Console, enrol in Play App Signing and use the
EAS-managed keystore as the upload key. Build success and Play acceptance
are separate checks.

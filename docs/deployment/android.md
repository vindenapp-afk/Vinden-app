# Android (Google Play) release

The mobile app (`mobile/`, Expo) ships to Google Play as **Vinden**, package
`com.vindenapp.app`. The package name is permanent once the first build is
uploaded to Play; do not change it afterwards.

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
- Staging: the web CloudFront domain, e.g. `https://<id>.cloudfront.net/api/v1`
  and `https://<id>.cloudfront.net` (CloudFront forwards `/api/*` and
  `/socket.io/*` to the API). Not the ALB, which is HTTP-only in staging.
- Production: the production domain (`api.<domain>` / `app.<domain>`).

## Build and upload

```sh
cd mobile
npx eas-cli login
npx eas-cli build -p android --profile staging      # .aab, signed by EAS
npx eas-cli submit -p android --profile staging     # Play internal testing
```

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

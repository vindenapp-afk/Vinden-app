# Hatch — Android Build & Play Store Deployment Guide

This guide covers taking the Expo app in `frontend/` from local development to:

1. A signed **`.apk`** you can install on any Android phone (testing / sideloading).
2. A signed **`.aab`** published on the **Google Play Store**.

The app is an Expo SDK 57 **managed workflow** app (no `android/` folder checked in), so the
primary build path is **EAS Build** (Expo Application Services). A local Gradle alternative is
documented at the end.

---

## 0. Prerequisites — fix these BEFORE building anything

A release build bakes configuration in at build time. Three things in the repo today will
produce a broken or unpublishable app if not fixed first.

### 0.1 Set a real app identity in `frontend/app.json`

Currently the app is named `frontend`, the slug is `frontend`, and there is **no Android
package name**. The package name (application ID) is the permanent, globally-unique identity
of the app on the Play Store — **it can never be changed after the first upload**, so choose
carefully. Use a reverse-domain you control.

Edit `frontend/app.json`:

```jsonc
{
  "expo": {
    "name": "Hatch",                    // display name under the launcher icon
    "slug": "hatch",                    // Expo project slug (URL-safe, permanent-ish)
    "version": "1.0.0",                 // user-visible version (versionName)
    "android": {
      "package": "com.hatch.app",       // ← REQUIRED, PERMANENT. Reverse-domain form.
      "versionCode": 1,                 // integer Play Store version; see §4.4 (EAS can auto-increment)
      "adaptiveIcon": { /* keep existing */ },
      "predictiveBackGestureEnabled": false
    }
  }
}
```

Notes:
- `name` is what users see; `slug` is what Expo's infrastructure uses. Changing `slug` later
  detaches the project from its EAS history, so set it once now.
- If you own a domain (e.g. `hatchapp.in`), the package should be `in.hatchapp.app` or
  similar. `com.hatch.app` is fine only if you're confident no one else will claim it — the
  Play Store rejects duplicates globally.

### 0.2 Deploy the backend to a public HTTPS URL

`frontend/lib/api.ts` resolves the API base URL like this:

```ts
const apiUrl = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api/v1';
```

Two problems for a release build:

1. **`localhost` is the phone itself.** In dev you've been tunneling/using LAN IPs; a release
   APK on a real device has no route to your PC. The NestJS backend must be running on a
   public URL first — follow **`deployment_aws_beginner_guide.md`** (step-by-step) /
   **`deployment_aws.md`** (reference) to stand it up on AWS ECS Fargate in `ap-south-1`.
   When that guide's Phase 12 checkpoint passes, come back here; §0.5 below lists exactly
   which values that deployment hands you and where each one goes in this app.
2. **It must be HTTPS.** Android release builds block cleartext `http://` traffic by default
   (`usesCleartextTraffic=false`). Don't weaken that setting — put the API behind TLS
   (ALB/CloudFront or any reverse proxy with a certificate).

`EXPO_PUBLIC_*` variables are **inlined into the JS bundle at build time** — they are not
read at runtime and they are **not secret** (anyone can extract them from the APK). Set
`EXPO_PUBLIC_API_URL` per build profile in `eas.json` (§2.2). Never put private keys in
`EXPO_PUBLIC_*` vars.

### 0.3 Switch Clerk to a production instance

The app authenticates via `@clerk/clerk-expo` with a publishable key. Dev keys
(`pk_test_...`) work in development but:

- They show "development" branding and use Clerk's shared dev domain.
- Dev instances have strict usage limits and are not intended for real users.

For the Play Store release:

1. In the Clerk dashboard, create a **production instance** for the app. Clerk production
   instances require a **custom domain you own** (e.g. `clerk.hatchapp.in`) with DNS records
   verified.
2. Re-configure Google OAuth in the production instance (new OAuth client in Google Cloud
   Console with your production redirect URLs — dev-instance OAuth config does not carry
   over).
3. Use the production publishable key (`pk_live_...`) in the build via
   `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` in `eas.json`, and the production **secret key** in
   the backend's environment (`CLERK_SECRET_KEY` on the server — never in the app).

The backend and the app must point at the **same** Clerk instance, or every token will fail
verification in `src/common/guards/auth.guard.ts`.

### 0.4 Quick sanity pass

- App icon / splash: `assets/images/icon.png`, adaptive-icon layers, and
  `splash-icon.png` are what ship. Replace placeholders before the store release.
- `expo-image-picker` declares camera/photo permissions automatically — you'll need to
  justify these in the Play Console data-safety form (§4.3), so know what you collect.
- Run the app once against the deployed backend from Expo Go / dev build to confirm the
  full login → onboarding → feed path works over the public URL before paying for the
  Play Console account.
- Before involving the app at all, confirm the backend itself is healthy from your PC:

  ```powershell
  curl.exe https://api.hatch.co.in/api/v1/health   # → {"status":"ok","version":"<git sha>",...}
  curl.exe https://api.hatch.co.in/api/v1/ready    # → database, redis_cache, redis_queue all "up"
  ```

  If these fail, no amount of frontend configuration will help — go back to the AWS guide.

### 0.5 What the backend deployment hands you — and where each value goes

Finishing `deployment_aws_beginner_guide.md` produces a handful of URLs and keys. Only
**two** of them are ever typed into the frontend; the rest either flow through the API
automatically or must stay server-side. This table is the complete contract between the
two deployments:

| What the backend deploy produced | Example value | Where it goes in the app | Why / how it's used |
|---|---|---|---|
| **Public API URL** (ALB + Route 53, AWS guide Phase 12) | `https://api.hatch.co.in` | `EXPO_PUBLIC_API_URL` in `eas.json`, **with the `/api/v1` suffix**: `https://api.hatch.co.in/api/v1` | `frontend/lib/api.ts` does `` fetch(`${apiUrl}${endpoint}`) `` where endpoints are paths like `/profile` — so the base URL must already contain `/api/v1`. Forgetting the suffix 404s every call; a trailing slash (`…/api/v1/`) breaks paths too (`//profile`). |
| **Clerk production publishable key** (Clerk dashboard → production instance → API keys) | `pk_live_…` | `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` in `eas.json` | Initializes Clerk in `frontend/app/_layout.tsx`. Must be from the **same** Clerk instance whose `sk_live_…` the backend holds (AWS guide Phase 8) — a `pk_test_` key against the production API means every request returns 401, because the backend can't verify tokens minted by a different instance. |
| **CDN domain** (CloudFront, AWS guide Phase 7) | `https://cdn.hatch.co.in` | **Nowhere** — do not configure it | The API returns absolute URLs for all media (CloudFront URLs for public images, presigned S3 URLs for private files). The app just renders whatever URL it receives. If avatars are broken, fix `CLOUDFRONT_DOMAIN` on the *backend*, not here. |
| **Swagger docs** | `https://api.hatch.co.in/api/docs` | Nowhere — dev reference only | Handy while debugging: it documents every endpoint the app calls. |
| **WebSocket endpoint** (same ALB) | `https://api.hatch.co.in` | **Nowhere — it is already derived.** `frontend/lib/socket.ts` strips the `/api/v1` suffix off `EXPO_PUBLIC_API_URL` to get the WS origin, and connects with `transports: ['websocket']` (polling-upgrade misbehaves behind the ALB). Setting the API URL configures the socket too; there is no second variable. |
| **Firebase project** (service account stored as `hatch/fcm-sa` on the backend) | — | Nowhere **yet** — see push warning below | Push is backend-ready but the app has no push code (no `expo-notifications`). When added: `google-services.json` from the **same** Firebase project into `frontend/` + `app.json` `android.googleServicesFile`, and register the device token via `PUT /api/v1/devices`. |
| **Everything else** — `sk_live_…`, `whsec_…`, database/Redis URLs, Groq key, ai-service token | — | **Never in the app** | These live in AWS Secrets Manager and reach only the backend containers. Anything in `EXPO_PUBLIC_*` or `eas.json` is extractable from the APK by anyone — that's fine for the two public values above and catastrophic for these. |

**Where "in `eas.json`" means exactly:** the `env` block of each build profile (§2.2).
`EXPO_PUBLIC_*` values are inlined into the JS bundle when EAS builds — changing them
later always requires a rebuild (or an EAS Update), never just an app restart.

**Verify the pair before building:** the single most common integration failure is a
mismatched pair — production API + test Clerk key, or vice versa. Rule of thumb: `pk_live_`
in the app ⇔ `sk_live_` on the backend ⇔ both from the same Clerk production instance.

---

## 1. One-time EAS setup

EAS Build compiles the app on Expo's cloud servers — no Android Studio, SDK, or JDK needed
on your machine. Free tier includes a monthly build quota (builds queue behind paid users).

```bash
npm install -g eas-cli
eas login                        # create a free account at expo.dev if you don't have one
cd frontend
eas build:configure              # links the project (creates an EAS project ID) and writes eas.json
```

`eas build:configure` adds an `extra.eas.projectId` to `app.json` and creates a starter
`eas.json`. Commit both.

---

## 2. Build profiles (`frontend/eas.json`)

### 2.1 What the profiles mean

| Profile       | Output | Purpose |
|---------------|--------|---------|
| `development` | APK with dev client | Debug builds with hot reload; needs `expo-dev-client` |
| `preview`     | **APK**  | Installable release build for testers / sideloading |
| `production`  | **AAB**  | Play Store upload format (Google requires `.aab`) |

An **APK** is directly installable on a device. An **AAB** (Android App Bundle) is not — it's
what you upload to Google, and Google generates optimized per-device APKs from it.

### 2.2 Recommended `eas.json`

The two `env` values are the ones from §0.5 — the API URL produced by the AWS deployment
(with the `/api/v1` suffix) and the Clerk publishable key matching the backend's instance.
Replace `hatch.co.in` with your real domain (the same one used throughout
`deployment_aws_beginner_guide.md`).

```jsonc
{
  "cli": { "appVersionSource": "remote" },
  "build": {
    "preview": {
      "distribution": "internal",
      "android": { "buildType": "apk" },
      "env": {
        // Tester APKs may point at the production API with the pk_live key, or at a
        // staging backend with pk_test — but NEVER mix instances (§0.5): the pk_ key
        // must match the sk_ key of whichever backend this URL points to.
        "EXPO_PUBLIC_API_URL": "https://api.hatch.co.in/api/v1",
        "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY": "pk_live_..."
      }
    },
    "production": {
      "autoIncrement": true,               // EAS bumps versionCode automatically each build
      "env": {
        "EXPO_PUBLIC_API_URL": "https://api.hatch.co.in/api/v1",   // ← /api/v1 suffix required (§0.5)
        "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY": "pk_live_..."         // ← same Clerk instance as backend sk_live
      }
    }
  },
  "submit": {
    "production": {
      "android": {
        "serviceAccountKeyPath": "./google-service-account.json",
        "track": "internal"
      }
    }
  }
}
```

Publishable keys and public URLs are fine in `eas.json` (they ship in the bundle anyway).
For anything sensitive, use `eas env` (EAS environment variables / secrets) instead of
committing values.

---

## 3. Building an APK for testing

```bash
cd frontend
eas build -p android --profile preview
```

What happens:

1. Your project is uploaded to EAS, `expo prebuild` runs remotely to generate the native
   Android project, and Gradle builds a **signed release APK**.
2. **Signing:** on the first build EAS generates an Android keystore and stores it in your
   Expo account. **Let it.** This keystore signs every future build; the Play Store binds
   your app to it. Back it up with `eas credentials` (→ Android → download keystore) and
   keep the file + passwords somewhere safe. Losing an un-backed-up keystore outside of
   Play App Signing means you can never update the app again.
3. When the build finishes (~10–20 min on free tier) you get a URL and a QR code. Open it
   on the phone and download/install the `.apk` directly ("install unknown apps" prompt is
   normal), or download it on your PC and `adb install app.apk`.

Iterate on this profile until the app works end-to-end against the deployed backend.

### 3.1 The smoke loop to run on every preview build

One pass exercises the whole backend integration (Clerk auth, the user-creation webhook,
presigned S3 uploads, CloudFront delivery, and the database):

1. Sign in with Google.
2. Complete onboarding (interests, communities, avatar upload).
3. View your own profile — the avatar must render (that's CloudFront serving S3).
4. Create a post; open the feed; search for another user.
5. On a second account/device, send a connection request and accept it.

### 3.2 If the smoke loop fails — symptom → cause

| Symptom | Almost always means |
|---|---|
| Sign-in succeeds, but **every** API call errors / 401 | Clerk key mismatch: the `pk_` baked into this build doesn't belong to the instance whose `sk_` the backend holds (§0.5). Rebuild with the right key — a reinstall is not enough, the value is baked in. |
| API calls fail with a network error immediately | `EXPO_PUBLIC_API_URL` wrong or unset (build fell back to `localhost`), missing `/api/v1` suffix, or plain-`http://` URL (release builds block cleartext). Check what's in the profile you built with. |
| Sign-in works but the app says the user/profile doesn't exist | The Clerk → backend webhook isn't firing, so no DB row was created. Check the delivery log at dashboard.clerk.com → Webhooks (AWS guide Phase 13) and that `hatch/clerk-webhook-secret` holds the real `whsec_…`. |
| Avatar upload succeeds but the image never renders | Backend's `CLOUDFRONT_DOMAIN` misconfigured, or the CloudFront distribution/bucket policy from AWS guide Phase 7 is incomplete. Frontend config is not involved (§0.5). |
| Everything works in Expo Go but not in the built APK | Expo Go uses your local `.env`; the APK only sees what `eas.json` baked in. Compare the two. |

---

## 3.3 Testing an APK against your **local** backend (no AWS yet)

Everything above assumes a deployed HTTPS backend. You don't need one to put a real APK on a real phone — the backend can stay on your PC. Two ways, and the right choice depends on one question: **is the phone on your Wi-Fi?**

| | **A — LAN IP** | **B — ngrok tunnel** |
|---|---|---|
| Phone must be on your Wi-Fi | yes | **no** — works on mobile data, anywhere |
| Transport | `http://` — needs the cleartext opt-in below | `https://` — no opt-in needed |
| Rebuild APK when the address changes | when your DHCP lease moves | **never, if you use a static domain** |
| Extra moving parts | firewall rules | ngrok running while you test |

**One thing you do NOT need for either: the Clerk webhook.** The auth guard does just-in-time user provisioning (`provisionUserFromClerk` in `src/common/guards/auth.guard.ts`) — on the first authenticated request it fetches the verified user from Clerk and upserts the row itself. So sign-in works with no tunnel to `/webhooks/clerk`. (The webhook still matters in production for `user.updated`/`user.deleted`, which the fallback does not cover.)

> **There is a script for all of this: `scripts/dev-start-apk.ps1`.** It brings up infra, runs migrations, sets `S3_ENDPOINT` to whatever the phone will actually resolve, starts ngrok in tunnel mode, launches the API — and then compares the URL it is really serving against the one baked into your `eas.json` profile, so you find out you need a rebuild *before* testing rather than after. `-Check` answers "do I need to rebuild?" in seconds without starting anything.
>
> ```powershell
> ./scripts/dev-start-apk.ps1                 # LAN mode
> ./scripts/dev-start-apk.ps1 -Mode tunnel -ApiDomain my-api.ngrok-free.app -MinioDomain my-cdn.ngrok-free.app
> ./scripts/dev-start-apk.ps1 -Check          # diagnose only
> ```
>
> It is the APK sibling of `scripts/dev-start.ps1` — use that one instead when running through the Expo dev server, since it starts Metro and syncs `frontend/.env` (neither of which affects an installed APK). The steps below are what the script automates, kept here so you can do it by hand or debug it.

### Prerequisites for both paths

1. **`android.package` in `frontend/app.json`** — required for any Android build; there is none today. Add e.g.:
   ```jsonc
   "android": { "package": "in.co.hatch.app", /* …existing adaptiveIcon etc… */ }
   ```
   Pick carefully-ish: it's permanent *once published to Play*, but free to change until then.
2. **Clerk dev keys.** Use the `pk_test_…` from `frontend/.env` and make sure the backend's `.env` has the matching `sk_test_…`. A `pk_` from one instance against an `sk_` from another = every call 401s.
3. **Keep `NODE_ENV=development` on the backend.** The production boot guard *rejects* `S3_ENDPOINT` being set (it selects MinIO), so a local stack literally cannot run as `NODE_ENV=production`.
4. Backend + Docker up: `docker compose -f infra/docker/docker-compose.yml up -d` and `npm run dev`.

---

### Path A — same Wi-Fi, via your LAN IP

**A1. Find your IP** (it's the Wi-Fi adapter's, not WSL's or VirtualBox's):

```powershell
Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.InterfaceAlias -like "Wi-Fi*" } |
  Select-Object IPAddress
```

**A2. Point the backend's media at that IP** — `.env`:

```
S3_ENDPOINT=http://192.168.0.101:9000
CLOUDFRONT_DOMAIN=          # must stay empty in dev
```

This one is easy to forget and fails *silently*: the API returns image URLs built from `S3_ENDPOINT`, so if it still says `localhost`, every API call succeeds and **every image is blank on the phone** — `localhost` on the phone is the phone. Confirm the resolved origin in the backend's boot log:

```
[StorageService] Media origin: MinIO (dev) — http://192.168.0.101:9000/<key>
```

**A3. Open the Windows firewall** for the two ports the phone touches (the API, and MinIO for uploads/media):

```powershell
New-NetFirewallRule -DisplayName "Hatch API 3000"   -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
New-NetFirewallRule -DisplayName "Hatch MinIO 9000" -Direction Inbound -Protocol TCP -LocalPort 9000 -Action Allow -Profile Private
```

`-Profile Private` keeps this off public networks. Check your Wi-Fi is classified Private (`Get-NetConnectionProfile`), or the rule won't apply.

**A4. Allow cleartext HTTP in the build.** Android release builds set `usesCleartextTraffic=false`, so a plain-`http://` API is blocked outright — the app will look like it has no network at all. Install the config plugin and scope the exemption to your LAN IP only:

```bash
cd frontend && npx expo install expo-build-properties
```

```jsonc
// app.json → expo.plugins — ADD this entry
[
  "expo-build-properties",
  {
    "android": {
      "usesCleartextTraffic": true
    }
  }
]
```

> ⚠ **Take this back out before you build for Play.** It weakens the app's transport security globally. It exists for LAN testing only — Path B needs none of it, which is a real argument for preferring B.

**A5. Build with the `lan` profile** (already in `frontend/eas.json` — update the IP if yours differs):

```bash
cd frontend
eas build -p android --profile lan
```

**A6. Sanity-check from the phone's browser first**, before blaming the app: open `http://192.168.0.101:3000/api/v1/health`. If that doesn't return JSON, the APK never will — it's firewall, IP, or the backend not listening.

**The recurring annoyance:** your router hands out a new IP after a reboot or lease expiry, and the APK stops working — the URL is baked into the bundle. Give the PC a **static DHCP reservation** in your router, or expect to rebuild. (This repo has been bitten before: `S3_ENDPOINT` was `…0.103` and is now `…0.101`.)

---

### Path B — anywhere, via ngrok

HTTPS end-to-end, so no cleartext opt-in and no firewall rules, and the phone can be on mobile data on the other side of the country.

**B1. Get a static domain.** This is the whole game. `EXPO_PUBLIC_*` values are **inlined into the JS bundle at build time**, so a random `https://a1b2c3.ngrok-free.app` that changes on every restart means **rebuilding the APK every single time you restart ngrok**. ngrok's free tier includes one permanent static domain — claim it (dashboard → Domains) and you build once:

```bash
ngrok http 3000 --url=your-name.ngrok-free.app
```

**B2. Media needs a tunnel too.** Uploads go *straight from the phone to MinIO* (presigned PUT) and images are served from it, so port 9000 must also be reachable, and `S3_ENDPOINT` must be the public URL — a presigned URL is signed *for a specific host*, so signing for `localhost` and fetching from the phone fails signature validation, not just routing.

Two ways:

- **Two tunnels** (simplest if your plan allows more than one endpoint):
  ```bash
  ngrok http 3000 --url=your-api.ngrok-free.app
  ngrok http 9000 --url=your-minio.ngrok-free.app   # second agent/endpoint
  ```
  then `S3_ENDPOINT=https://your-minio.ngrok-free.app`
- **One tunnel + a local reverse proxy** if you only have one static domain: run something like Caddy on `:8080` routing `/api/*` → 3000 and everything else → 9000, and tunnel `8080` alone. More setup, one endpoint.

**B3. Set the backend `.env`** to the public MinIO URL, keep `CLOUDFRONT_DOMAIN` empty, and restart `npm run dev` so `StorageService` logs the new origin.

**B4. Build with the `tunnel` profile** after putting your domain in `frontend/eas.json`:

```bash
cd frontend
eas build -p android --profile tunnel
```

**B5. Things that will confuse you on ngrok specifically:**

- **The browser interstitial.** Free ngrok shows a warning page on the *first* request from a browser-like client. It's keyed off the `User-Agent`, so native `fetch` from the app is normally unaffected — but if you see HTML where JSON should be, that's what it is. Send `ngrok-skip-browser-warning: true` or use a paid plan.
- **WebSockets work** — `frontend/lib/socket.ts` derives the WS origin by stripping `/api/v1`, so it follows the tunnel automatically, and ngrok proxies WS fine.
- **Latency is real.** Every request round-trips through ngrok's region. Don't judge feed performance here; that's what §12 step 7's load profiles against staging are for.

---

### Which to use

Start with **A** if the phone is on your desk and your Wi-Fi — it's fewer moving parts and full LAN speed. Use **B** the moment you want to hand the APK to someone else, test on mobile data, or stop caring about your IP changing. B is also the closer rehearsal for production, since it's HTTPS with a stable hostname.

### Building it locally instead of on EAS

If you'd rather not use EAS cloud builds at all, §5 below is the fully-local Gradle path (`expo prebuild` + `gradlew assembleRelease`). Note `eas build --local` does **not** work on Windows, so local means Gradle directly. Both paths bake `EXPO_PUBLIC_*` the same way — with Gradle you set them as environment variables in the shell before `assembleRelease`, instead of in `eas.json`.

---

## 4. Publishing to the Google Play Store

### 4.1 Play Console account

- Register at https://play.google.com/console — **one-time $25 fee**, identity verification
  required (can take a few days).
- **Important for personal (non-organization) accounts created after Nov 2023:** Google
  requires you to run a **closed test with at least 12 testers opted-in continuously for
  14 days** before you can apply for production access. Budget ~3 weeks between "first
  upload" and "publicly listed". Organization accounts (with a D-U-N-S number) skip this.

### 4.2 Build the production AAB

```bash
cd frontend
eas build -p android --profile production
```

Download the `.aab` from the build page (or let `eas submit` push it, §4.5).

### 4.3 Create the app + store listing (one-time, manual)

In the Play Console:

1. **Create app** → name "Hatch", default language, App (not game), Free.
2. Complete every task in the **"Set up your app"** checklist — Google blocks release until
   all are done:
   - **Privacy policy URL** — mandatory (the app collects accounts, profile data, photos).
     Host a real page; a GitHub Pages URL is acceptable.
   - **App access** — since login is required, provide Google **review credentials**: a
     working test account (email + password or instructions) so reviewers can get past
     the Clerk login.
   - **Content rating questionnaire** — social/communication app questions (user-generated
     content, user interaction). Answer honestly; UGC answers trigger requirements for
     block/report features.
   - **Target audience** — 18+ or 13+ etc. Professional networking → typically 18+.
   - **Data safety form** — declare: account info (email, name), photos (avatar/post
     uploads via `expo-image-picker`), user content (posts/comments), and that data is
     encrypted in transit. This must match reality; mismatches cause rejections.
   - **Ads declaration** — "No ads" (if true).
3. **Store listing** — short description (80 chars), full description (4000 chars), icon
   512×512, feature graphic 1024×500, and at least 2 phone screenshots (grab them from the
   preview APK).

### 4.4 Versioning

- `version` in `app.json` = user-visible `versionName` (e.g. `1.0.0`). Bump it for releases.
- `versionCode` = internal integer Google uses; **every upload must be higher than the
  last**. With `"autoIncrement": true` + `"appVersionSource": "remote"` (§2.2), EAS manages
  this for you — you never touch it manually.

### 4.5 Upload & release

**First release (manual):**

1. Play Console → **Testing → Internal testing** → Create release → upload the `.aab`.
2. On first upload Google enrolls the app in **Play App Signing** (Google holds the final
   signing key; your EAS keystore becomes the "upload key"). Accept it — this is the safety
   net that makes a lost upload key recoverable.
3. Add tester emails, roll out, and install via the opt-in link on real devices.
4. Promote: Internal testing → **Closed testing** (run the 12-testers/14-days requirement
   here) → apply for production access → **Production** rollout (staged % rollout is
   recommended for the first public release).
5. First production review typically takes 1–7 days.

**Subsequent releases (automated):** create a Google Cloud **service account** with the
"Release manager" role on the Play Console, download its JSON key (do **not** commit it;
add `google-service-account.json` to `.gitignore`), then:

```bash
eas build -p android --profile production   # build new AAB (versionCode auto-bumps)
eas submit -p android --latest              # uploads the latest build to the configured track
```

### 4.6 OTA updates (optional but worth knowing)

For JS-only changes (no native module / SDK changes) you can push over-the-air updates with
**EAS Update** instead of a store release — users get the new bundle on next app launch.
Setup: `eas update:configure`, then `eas update --branch production --message "fix: ..."`.
Store releases are still required whenever native code or the Expo SDK version changes.

---

## 5. Alternative: building locally on Windows (no EAS)

`eas build --local` does **not** support Android builds on Windows. If you want fully local
builds anyway:

1. Install **Android Studio** (brings the Android SDK) and **JDK 17**; set `ANDROID_HOME`
   and `JAVA_HOME`.
2. Generate the native project — this creates `frontend/android/`:
   ```bash
   cd frontend
   npx expo prebuild -p android
   ```
3. Create your own upload keystore and wire it into `android/app/build.gradle`
   (`keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000`).
   Back it up; you own key management in this path.
4. Build:
   ```powershell
   cd frontend/android
   $env:EXPO_PUBLIC_API_URL = "https://api.hatchapp.example/api/v1"
   .\gradlew assembleRelease    # APK  → android/app/build/outputs/apk/release/
   .\gradlew bundleRelease      # AAB  → android/app/build/outputs/bundle/release/
   ```
5. Trade-offs: builds are faster after the first one and fully offline, but you now maintain
   the generated `android/` folder (or regenerate it with `prebuild` each time), manage
   signing yourself, and lose EAS's versionCode automation. For a solo project shipping to
   the store, EAS cloud builds are the lower-maintenance choice.

---

## 6. Checklist (condensed)

- [ ] Backend deployed on public **HTTPS** URL (`deployment_aws_beginner_guide.md` Phase 12 checkpoint green); `/health` + `/ready` verified with curl
- [ ] `app.json`: real `name`, `slug`, **`android.package`** set
- [ ] Clerk **production instance** + `pk_live_` key (custom domain, prod Google OAuth)
- [ ] `eas.json` profiles with `EXPO_PUBLIC_API_URL` (**with `/api/v1` suffix**) / Clerk key per profile — key and API from the **same** Clerk instance (§0.5)
- [ ] Realtime: nothing to do — `frontend/lib/socket.ts` derives the WS origin from `EXPO_PUBLIC_API_URL` (§0.5)
- [ ] Push: client code exists (`frontend/lib/push.ts` + `usePushRegistration()` in `app/_layout.tsx`). The one missing piece is `google-services.json` in `frontend/`, referenced from `app.json` as `android.googleServicesFile`, from the **same** Firebase project as the backend's `hatch/fcm-sa` secret. Push also never works in Expo Go — dev build or store build only
- [ ] `eas build -p android --profile preview` → APK tested on a real device
- [ ] Keystore backed up via `eas credentials`
- [ ] Play Console account ($25) + identity verified
- [ ] Store listing, privacy policy, data safety, content rating, review credentials done
- [ ] `.aab` uploaded to Internal testing; Play App Signing enrolled
- [ ] Closed test: 12+ testers, 14 continuous days (personal accounts)
- [ ] Production access granted → staged rollout
- [ ] (Later) `eas submit` service account for one-command releases

# Google sign-in: set-up runbook

The code is complete (backend verification and account linking, web button, mobile); Google sign-in
switches on as soon as client ids are configured. Nothing here needs a code change.

## How it works
- Web (Google Identity Services) and mobile obtain a Google **ID token** and post it to
  `POST /api/v1/auth/google`. The backend verifies it against Google's keys for any of the client
  ids in `GOOGLE_CLIENT_ID` (comma-separated), then issues the normal session token.
- The Google account is stored in `identities` (provider `google`). If a person already has an
  account whose **verified** email equals their Google email, Google is **linked** to that account
  instead of creating a second one. Unverified sign-ups are never linked, and a suspended account
  blocks Google sign-in for its address.
- Email/password sign-up refuses an address that a verified account (e.g. Google) already owns
  (`409 An account with this email already exists.`), so one person keeps one account.

## 1. Google Cloud project and consent screen (once)
1. https://console.cloud.google.com → create project **Vinden** (or use the existing one).
2. **APIs & Services → OAuth consent screen**: User type **External**; app name **Vinden**;
   support email; app logo optional; **Authorized domains**: `vindenapp.com`; developer contact.
   Scopes: `openid`, `email`, `profile` (the defaults; nothing sensitive, so no Google review).
3. Publishing status: **In production** (Testing limits sign-in to listed test users).

## 2. Web client (required: web and the backend use it)
**APIs & Services → Credentials → Create credentials → OAuth client ID → Web application**
- Name: `Vinden web`
- **Authorized JavaScript origins**:
  `https://app-staging.vindenapp.com`, `https://app.vindenapp.com`,
  `http://localhost:5173` (Vite dev), `http://localhost:8080` (local stack)
- Authorized redirect URIs: none needed (the button uses the popup credential flow).
- Copy the **Client ID** (`…apps.googleusercontent.com`). It is public, not a secret.

## 3. Android client (required for the Android app)
Create credentials → OAuth client ID → **Android**
- Package name: `com.vindenapp.app`
- SHA-1 certificate fingerprint: from `npx eas-cli credentials -p android` (the app-signing
  key EAS uses), **and** a second Android client with the SHA-1 of Google Play's app-signing key
  (Play Console → Test and release → App integrity) once the app is on Play.
- Copy its Client ID.

## 4. Configure the environments
Staging (production is the same with `app.vindenapp.com` and the production secret):
1. **Backend** (accepts tokens for web + Android), from `D:\Vinden-app\.local\wt-awsci`:
   ```powershell
   node scripts/aws/secret-set.mjs --dry-run "GOOGLE_CLIENT_ID=<web-id>,<android-id>"
   node scripts/aws/secret-set.mjs "GOOGLE_CLIENT_ID=<web-id>,<android-id>"
   ```
   The next release (or a service roll) picks it up.
2. **Web build**: Terraform variable `google_web_client_id = "<web-id>"` on the staging
   environment (plan + apply). The release pipeline's web build gets it as
   `VITE_GOOGLE_CLIENT_ID`; the next release shows the button.
3. **Mobile** (EAS `preview` environment, public value):
   ```sh
   npx eas-cli@latest env:set --environment preview --name EXPO_PUBLIC_GOOGLE_CLIENT_ID --value <web-id> --visibility plaintext
   ```
   Then rebuild (`eas build -p android --profile staging`).

## 5. Verify
- Web: `https://app-staging.vindenapp.com` shows **Continue with Google**; signing in lands on
  onboarding (new) or home (returning).
- Linking: sign up with email/password using a Gmail address, verify the code, sign out, then
  **Continue with Google** with the same Gmail: you land in the same account (same profile).
- Backend log line per sign-in: `Google sign-in (identity|legacy|linked|created): <email>`.

## Mobile note
Today's mobile flow uses Expo AuthSession with the web client id and the app's custom-scheme
redirect. Google does not accept custom-scheme redirects for web clients, so on a native build
this flow is expected to fail at Google's consent screen. The robust option is the native Google
Sign-In SDK (`@react-native-google-signin/google-signin`, Credential Manager) with
`webClientId = <web-id>`: tokens then carry the web client id as audience (accepted by the
backend), and the Android client from step 3 authorises the app. It needs an EAS development or
release build (not Expo Go). (The change plan, `docs/architecture/CLIENT-CLEANUP-PLAN.md`, was removed 24 Oct 2026; see git history.)

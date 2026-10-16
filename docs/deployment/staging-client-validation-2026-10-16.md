# Staging client validation — 16–17 October 2026

Target: `https://app-staging.vindenapp.com`, media:
`https://media-staging.vindenapp.com`. Base branch: `origin/development`
(`ed1398d`). Live API health reported version
`b4edb5fce7c8d4d0f6dda8f1a14fddd07e94e5cb`.

PASS means observed against staging unless explicitly marked as a local
check. BLOCKED means the journey is incomplete, rather than a claimed pass
or an observed application failure. No backend code, infrastructure configuration, CI scripts,
or deployment configuration outside the client/docs scope was changed.

## Journey results

| Journey | Web | Android | Evidence / limitation |
|---|---|---|---|
| Public entry / health | PASS | PASS (entry) | Chromium page and API health both HTTP 200; native login screen renders. |
| Google hidden without client ID | PASS | PASS | Verified in Expo Go and local regression tests; fixed mobile button and eager OAuth initialization. |
| Signup → email code → verified session | PARTIAL | NOT COMPLETED | Web registration returned 200 and displayed code entry; wrong signup code was rejected. No real verification code was provided. User then requested preverified database fixtures instead; this does not validate email delivery. |
| Login with existing account / seeded users | PASS | PASS | Both original and synthetic accounts log in; both seeded users were tested on web, seeded QA Mobile on Android. |
| Logout | PASS | PASS | Both return to login; web logout HTTP 200. |
| Resend email code | PASS (reset request/UI) | PASS (reset request/UI) | Web resend HTTP 200 and cooldown restored; native resend completes and clears/refocuses OTP inputs. Delivery and signup resend remain unverified. |
| Wrong-code error | PASS (signup and reset) | PASS (password reset) | HTTP 401; both show “Invalid OTP, please re-enter the OTP.” Native returns to code entry. |
| Expired-code error | BLOCKED | BLOCKED | Requires a known delivered code allowed to expire. |
| Forgot-password request | PASS | PASS | Both open the code-entry screen; web HTTP 200. Delivery and reset completion await code. |
| Forgot-password completion | BLOCKED | BLOCKED | Awaiting delivered code; existing password has not been changed. |
| Home feed | PASS | PASS | Same staging feed in both clients. |
| Profile | PASS | PASS | Profile renders in both clients. |
| Settings | PASS | PASS | Native settings verified through a deep link; Expo Go's developer launcher overlaps the header button. |
| Messages | PASS | PASS | Empty state renders in both clients. |
| Notifications | PASS | PASS | Existing staging notifications render in both clients. |
| Communities | PASS | PASS | Web route is `/community`; native discover empty state renders. |
| Jobs | PASS | PASS | Job-preferences prompt renders in both clients. |
| Events | PASS | PASS | Empty state renders in both clients. |
| Work | PASS | PASS | Empty state renders in both clients. |
| Image presign → PUT → complete | PASS | PASS (UI flow) | Web: presign 201, S3 PUT 200, complete 200. Native: selected logo, uploaded and saved an unpublished draft; composer closes only after upload and create-post resolve. Native HTTP statuses were not captured. |
| Uploaded image loads from media CDN | PASS | PASS | Image decoded in Chromium (CDN GET 200) and visibly rendered in the native post-detail screen for a temporary web-published image post. Native upload was separately verified with draft save. |
| Two-account message / notification without reload | PASS | PASS | Connection notification and message between seeded users appeared on web with zero receiver navigations. Web-to-Android message appeared in an already-open native thread; Android reply appeared on web with zero receiver navigations after fixing keyboard avoidance. |
| Console errors / request hosts across main routes | PASS | PARTIAL | Web: no console/page errors or HTTP failures; only app/media hosts. Native screens render without JS errors, but complete native host tracing was not captured. |
| Production build / export and dev-token removal | PASS (local) | PASS (local) | Web production build and Android release JS export with nonsecret token sentinels. |

The upload PUT necessarily uses the presigned S3 host
`hatch-staging-uploads.s3.ap-south-1.amazonaws.com`; this is expected for direct
uploads. The no-other-host check applies to ordinary route traffic, with S3
as the required upload exception. Local Expo Go also needs Metro for loading
development code.

A temporary image post was published through the web composer, opened in the
native post-detail screen, and visually confirmed to render its media CDN
image. The temporary published post was then removed; the separate native
unpublished draft remains. A web transport probe also observed an accepted
authenticated Socket.IO connection staying open. Cross-account delivery was
subsequently verified separately as described in the table.

## Synthetic users requested by the user

After the email-code check stalled, the user explicitly requested verified
dummy users inserted directly into staging, then approved a narrow exception
to the original AWS-write prohibition: one short-lived ECS seeding task.
The existing `hatch-migrate:2` definition and deployed API image were reused,
with only that task invocation's command/environment overridden. No migration,
deployment, service update, task-definition registration, or infrastructure
change was performed.

| Test user | Email | Username |
|---|---|---|
| QA Web | `qa-web-20261016@vinden.invalid` | `qa_web_20261016` |
| QA Mobile | `qa-mobile-20261016@vinden.invalid` | `qa_mobile_20261016` |

The transaction created exactly two active, verified, onboarded users. Both
use the user-supplied password, hashed with the backend's PBKDF2-SHA256 format;
neither plaintext passwords nor hashes are committed. These `.invalid`
addresses were used only for login and authenticated tests, never for
registration, OTP, reset, or other email-sending calls.
Task `2bddffd0659c43bea5a6ea7b8d0dedf9` exited with code **0** and logged only
the two created IDs/emails/usernames. Existing users were not overwritten.
The test users, accepted connection, conversation, and test messages remain
available for further QA. A separate plus-address registration attempt remains
unverified and is not one of these fixtures.

Native tests used Expo Go SDK 57 on the existing Android API 36 emulator,
with explicit public staging API/WS variables and empty dev-token/Google
variables. A repository logo was selected through Android's system photo
picker and saved as one unpublished test draft. Expo Go emitted a
`Response.blob()` performance warning during file loading; upload succeeded.
Metro initially needed a reachable host binding; `--lan` with
`REACT_NATIVE_PACKAGER_HOSTNAME=127.0.0.1`, `adb reverse tcp:8091 tcp:8091`,
and `exp://10.0.2.2:8091` allowed the emulator to load the app. No production
configuration was changed to work around local tooling.

## Changes and local verification

- `mobile/app/(auth)/welcome.tsx`: show Google only when configured, mounting
  the OAuth hook in that conditional child. Previously the button was always
  visible and initialized OAuth with an empty client ID.
- `frontend/src/features/auth/mobile-welcome.test.jsx`: regression coverage
  using the existing Vitest runner and mocked native UI modules. Proves the
  unconfigured build initializes no OAuth hook, while a configured build
  exchanges its credential.
- `mobile/src/features/messages/ConversationScreen.tsx`: enable height-based
  keyboard avoidance on Android. The keyboard previously hid the message
  composer and Send button. Verified the corrected layout in Expo Go with
  the keyboard open and successfully sent the reply to the web client.
  Native composer regression tests cover Android/iOS avoidance plus draft
  retention until success and preservation of a failed message for retry.
- `mobile/.env.staging.example` and `docs/deployment/android.md`: exact public
  staging URLs, EAS preview setup, Expo Go instructions, and release checks.
  Remote EAS variables have not been written in this session.
- Final full frontend suite: **155 tests / 37 files passed**; targeted
  conversation suites after the keyboard fix: **8 tests passed**. Mobile TypeScript
  `tsc --noEmit` passed. Used temporary Node 22.22.2 because the installed
  system Node 22.15.0 is below some lockfile dependencies' engine requirements.
- Web production build passed. Scanned emitted JS: `/api/v1` present;
  nonsecret dev-token sentinel absent. API/WS overrides and Google client ID
  were empty for the same-origin staging build.
- Android export: `expo export --platform android --no-bytecode --clear`
  with explicit staging environment variables. Existing
  `scripts/mobile/check-release-bundle.mjs` passed: API and WS staging strings
  present, token sentinel absent, no forbidden development API hosts.

## Remaining dependencies and observations

Successful email verification, expired-code validation, and reset completion
still need delivered codes from a controlled inbox. The user chose seeded
fixtures instead of continuing plus-address verification. No email delivery
is inferred from an HTTP success response. EAS preview variables still need
an authenticated Expo session and the existing project's identity; Expo CLI
reported “Not logged in.” No backend or
infrastructure change has been established as necessary by completed checks.

Backend source uses a ten-minute OTP lifetime and the same human-readable
error for wrong and expired codes; this is a read-only observation, not a live
expired-code test. The mobile Apple sign-in button remains an existing
unimplemented placeholder; this work fixes the requested Google availability.

PR: [#35](https://github.com/vindenapp-afk/Vinden-app/pull/35), targeting
`development`. AWS CodeBuild and GitGuardian passed earlier commits, including
`547c8fd`. The final keyboard-fix commit must also pass before merge. The
default AWS profile had no credentials; the existing `vinden-admin` profile
was later verified and used for the explicitly approved seed operation.
GitHub PR operations used Git's credential helper.

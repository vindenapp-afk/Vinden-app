# Vinden reference UI

The user supplied `hatch all` and `Vinden Brand Pitch.pdf` on 17 October 2026. The screen exports define the app's layouts and interactions; the pitch defines the replacement identity. The approved pairing is **Sunrise for the native app and onboarding, Horizon for the website**.

## Identity

| Token | Colour | Use |
| --- | --- | --- |
| Night Navy | `#07142F` | Text, desktop auth story, launcher background |
| Horizon Blue | `#1565D8` | Primary actions, selected navigation and filters |
| Dawn Orange | `#F7841E` | Sunrise and decorative dawn |
| Sun Gold | `#FFD23F` | Sunrise and small brand accents |
| Dusk Lavender | `#B7A4F2` | Horizon reflection |
| Morning Cream | `#FDFBF6` | Desktop canvas and splash background |

Native uses the Sunrise artwork exported directly from page 8 of the pitch into a 1024×1024 PNG. Web uses a scalable SVG rendition of the page 11 Horizon mark, paired with a lowercase heavy wordmark. The SVG is bundled and also used for the favicon; no external image service or font fetch is needed. The pitch's wordmark font was not supplied as an editable font, so the bundled Inter Bold is used for live wordmark text.

App-owned native branding lives in `mobile/src/brand`. It wraps the existing design-system theme without changing shared primitives, package identifiers, URL schemes, API payloads, stored tokens, or service keys such as `hatch` and `isHatchPro`. Status colours remain distinct from the brand palette. Visible product copy now says Vinden.

## Reference coverage

The reference inventory (408 distinct PNG exports with dimensions, SHA-256 hashes and implementation directories) was removed from the repo on 24 Oct 2026; it is in git history (`docs/design/vinden-reference-inventory.json`). The source folder contains 454 PNG files, including duplicates, as well as icons, photos and design tokens. Assets are used selectively in the bundled app rather than shipping the complete design export.

| Reference group | Distinct PNGs | Existing implementation and this update |
| --- | ---: | --- |
| Auth / onboarding / other | 44 | Email-first auth, OTP/reset states, role details, interests, username and community steps; branded auth, responsive desktop welcome, native Sunrise logo |
| Home | 55 | Feed, filters, add menu, posts, comments, reactions, blog composer and media; Vinden palette and actionable empty feed |
| Events / jobs | 19 | Discovery, detail, preferences, saved/applied, event hosting and filters; original reference empty-state illustrations |
| Profile / settings / company | 59 | Profile sections/editors, connections, account/privacy/security/notification/data settings, company creation and recruiting; visible brand replacement and desktop access |
| Messages / notifications | 20 | Inbox, conversation, replies, attachments, unread and notification filters; preserved live API/realtime integration |
| Communities | 40 | Joined/discover, detail/feed/about/events/work, members, creation, moderation and roles; consistent Vinden controls |
| Work | 44 | Discovery, source/details/intent/community/publish, detail/vouches and analytics; web now also exposes My Work, Saved, search and reference empty states through the existing library API |
| Design system | 41 | Existing reference icons, Inter typography, controls and sheets; app-level brand theme and accessible navigation |
| Assets / icons / images / tokens | 86 | Existing generated icon maps and bundled assets; new brand artwork and shared web illustrations |

Desktop screens now have persistent navigation for Home, Community, Events, Work, Jobs, Messages, Notifications, Search, Profile and Settings, plus real create-post/add-work links. Below 1024px the five-tab reference navigation remains. Auth gains the pitch's dawn story on desktop while keeping the compact phone form.

## Functional boundaries

The inventory maps reference areas to code; it does **not** certify pixel parity for every exported modal, state or role. Podcast/product publishing now has client composers and additive backend persistence. Web billing and profile integrations have real server adapters and honest unconfigured states; their provider activation is deferred. Apple sign-in, campus representative services, and published legal documents still require services or approved content. They are not enabled with simulated success. Advanced settings has no specified design in the source export. Existing email-code and EAS verification limitations were documented in the staging client-validation report (removed 24 Oct 2026; in git history as `docs/deployment/staging-client-validation-2026-10-16.md`).

## Validation

The local web preview uses a temporary, uncommitted proxy to the live staging API. Synthetic QA accounts are used for sign-in; credentials and session data are not included in this document or inventory. Route checks use in-app navigation so the audit does not repeatedly refresh `/auth/me` and trigger staging's rate limit. An initial reload-based attempt hit that limit; its unavailable screens are excluded from successful validation.

All 58 route checks passed: 29 authenticated routes at both 393×852 and 1440×1000, with no horizontal overflow, failed API responses or unhandled page errors. Work library switching and anonymous auth layouts were also checked. All 158 frontend tests across 38 files passed, including My Work/Saved separation, search and pagination. Mobile type checking, the Android JS export and staging release-bundle checks passed. Frontend lint completed with existing warnings and the production build passed. Native Sunrise artwork, the Vinden feed icon, main tabs, profile, settings and sign-out were inspected on the API 36 Android emulator. Startup required a cold boot after the emulator crash reporter failed; Metro also needed an IPv4-reachable listener for the adb reverse tunnel. These were local emulator/server issues, not backend changes.

The follow-up scope explicitly authorizes backend/schema changes: additive publication metadata, billing records and verified profile links. This document?s earlier route audit predates those follow-up changes and is not proof of their live deployment. Launcher/splash changes take effect in the next native build; Expo Go does not replace its own launcher icon.

## Follow-up validation (2026-10-17)

The existing Play package was `com.hatch.android.app`, per the owner (superseded 2026-10-18: Android now uses `com.vindenapp.app` as a new listing; see the [Android runbook](../deployment/android.md)). Expo login,
project creation/linking and preview endpoint configuration succeeded; see the
[Android runbook](../deployment/android.md). Play signing verification is deferred
by the owner. Billing activation/prices and legal publication are also deferred.
OAuth provider configuration is covered in [google-oauth](../deployment/google-oauth.md). The one-off Claude handoff prompt was removed 24 Oct 2026 (git history: `docs/deployment/claude-integrations-handoff.md`).

Backend publication/billing/integration unit tests: 16 passed. Web regression
suite: 158 passed; production web build and backend/mobile typechecks passed.
Podcast/product publish/detail/feed/delete integration tests previously passed;
the full additive migration set applied successfully against isolated PostgreSQL/Redis, with all 11 content lifecycle integration tests passing.

The reference inventory remains a coverage map, not a certification that every
screenshot/state matches visually. Real inbox OTP/password-reset completion and
final PR merge/deployment must be reported separately from local validation.

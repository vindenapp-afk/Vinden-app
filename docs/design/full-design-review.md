# App-wide design pass — 2026-10-03

Completed a consistency and browser review after the Community, Events, Work and Jobs passes. Sources are the supplied `C:/Users/ASUS/Downloads/hatch all` exports and the existing screen manifest. This is an app-wide pass across implemented screens, not a claim that all 282 exported frames and unsupported features are finished.

## Corrections

- Consistent exported active icons for Community and Jobs, centered headers, safe-area handling, 16px content margins, separators and compact actions. Empty notices now occupy no space. Header fallback routes can be specified per flow.
- Profile now includes Activities/About/Work/Posts, real profile work data with pagination, smaller section headings, skill chips, social links, initials fallbacks, and the same post cards/reactions as Home.
- Messages uses the reference inbox row structure, avatar size, unread badges, search and separators. Conversation backgrounds/bubbles, safe areas and options were polished. Failed sends retain drafts, mute failures are visible, and photo errors appear on web.
- Notifications uses a bounded tab strip, centered header, date filter sheet and mark-read options sheet. Existing pagination, category/date query parameters and realtime updates remain connected. Unsupported report actions were removed.
- Settings has the reference entry ordering and row spacing. API-backed pages now scroll on narrow screens and show mutation errors. Unsupported categories are reachable, clearly labelled sample previews in development only; production hides them. Legal-document links open an honest unavailable sheet rather than a web-inert alert.
- Company and profile-edit headers/margins were aligned. Search margins were tightened.
- Home options now work on web: report/delete sheets, copy/share feedback, and Host Event routing. Delete remains a separate explicit choice. Post detail now uses the Home card and a real options menu; opening it no longer deletes or mutes a post. Failed comments retain their draft.

## Verification

- Mobile typecheck, 86 frontend tests / 22 files, frontend production build, Expo web export and Android export pass. No emulator was used.
- Fixture browser review captured Home, Community, Events, Work, Jobs, Profile, Settings, Account, Privacy, Notification settings, Data & Legal, Messages, Notifications, Company, Edit Profile and Search at 360, 393 and 1280px; no horizontal page overflow or JavaScript page errors.
- Tested profile Work, notification date filtering/mark-read, message search, failed send/retry, mute, development settings previews, production preview exclusion and the legal-document sheet.
- Additional checks cover Home and detail deletion cancellation/confirmation, Host Event routing, failed comment retry, résumé upload/attachment retry, annual salary validation and retained markets. Fixture writes never reach the real backend.
- Live authenticated read-only smoke check covered all five tabs, Jobs preferences, Profile, all existing settings pages, Messages, Notifications and Search, plus reload. No failed API responses or JavaScript page errors.

Evidence: `.local/shots/full-design/checks.json`, `extended-checks.json`, `live-checks.json` and screenshots in that directory. Final exports: `.local/export-web-full-design` and `.local/export-android-full-design`. Existing detailed Community, Events, Work, Home and Jobs reviews describe their flow-specific evidence.

## Remaining scope and limits

Auth/onboarding retain their previously reviewed layouts. Unsupported settings, premium features, richer notification preview payloads, voice/file/reply message flows and absent blog/product/podcast flows are not silently treated as finished production features. Company recruiting/admin subflows retain their existing implementations; this pass does not certify every exported applicant/interview frame. The manifest retains conservative `restyle`/`new`/`preview` statuses where full frame-level verification is absent.

Inter substitutes for licensed Graphik. Actual logos, cover images and content differ from reference sample data. A physical Expo Go review of keyboard, picker permissions and native safe areas remains unperformed; Android bundling is verified. No ≤3pt visual-tolerance claim is made.

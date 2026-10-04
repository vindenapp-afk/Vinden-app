# Application hard test pass

Updated: 4 October 2026. Status: **IN PROGRESS — no whole-application PASS**.

## Verified in this pass

- Current Expo web build: two accounts completed signup, OTP verification, onboarding, profile editing and posting against disposable Docker-backed services. These are real API and SQL journeys; only email delivery is intercepted.
- Both browser accounts edited posts, tested blank-input validation, verified reload persistence, cancelled deletion, confirmed deletion, and verified SQL soft deletion plus disappearance after reload.
- Isolated reliability journey suite: 7 passed, 2 opt-in checks skipped. Frontend regression suite: 106 passed across 26 files. Mobile TypeScript checks passed.
- Web and Android exports succeeded. Android export is a bundle check, not physical-device acceptance.
- Expanded Home fixture-based browser checks passed at 320, 360, 393 and 430px: 14 interaction groups per width covering header controls, media, galleries, text expansion, reactions and failed-write rollback, filters, save, send, report, editing, articles, disconnect confirmation, image recovery, pagination recovery and loading/empty/error states. No browser runtime errors were recorded. These fixtures do not substitute for real persistence checks.

## Changes and regression coverage

- Send-post empty-state navigation now closes its modal before opening messages. This needs focused empty-inbox navigation verification.
- Post detail now provides an owner edit action. Browser edit and deletion persistence checks passed through the real editor and detail screen.
- Publishing posts invalidates profile queries; deleting from post detail invalidates related profile, community, blog and work queries. Cross-feature mounted-screen cache assertions remain pending.
- Home image loading previously threw on web when React Native's native image dimensions were absent. The web fallback was repaired and browser image checks passed.
- An initial unread-count concern was disproved by the shared hook's response mapping. The original inbox field was restored; no unread-count bug is claimed.

## Remaining acceptance work

Complete real-user interaction coverage for messaging, connections, communities and roles, events/RSVP, work/vouches, companies/jobs/applications, search, notifications, settings and account recovery. The static inventory of 69 routes and 550 controls identifies scope; it is not proof those controls passed.

Physical Android Expo Go interactions, native permission flows and device performance have not been observed. Only local Docker is available; staging or production restore/rollback and release acceptance cannot be claimed. Podcast and product creation are visibly unavailable, and existing unavailable legal/profile editing features require separate resolution.

Evidence: `.local/reliability/expanded-journeys.json`, `current-frontend-elevated.log`, `home-browser/report.json`, and web/Android export logs. Browser report is overwritten by the latest run; inspect its status before citing all widths as passed.

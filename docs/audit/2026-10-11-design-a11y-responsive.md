# Design, responsive and accessibility audit — browser client

Date: 11 October 2026. Tool: `frontend/e2e/audit-responsive.spec.js` (opt-in: `AUDIT=1`, optional `AUDIT_AXE=<axe.min.js>`), Playwright Chromium against the dev API and Vite. **Scope: 24 authenticated static routes × 8 viewports (320, 375, 390, 430, 768, 1024, 1280, 1440), axe-core 4.10.2 at 390 and 1280.** Detail routes (post, event, job, work, community by id), the unauthenticated/onboarding flow, empty/error/offline states and physical devices were **NOT VERIFIED** in this pass.

## Method notes (what the first run got wrong)
The first run navigated every route at every width and tripped the API limiter (100 req/min/user): 201 console 429s, many pages rendered in an error state, results contaminated. The spec now navigates once per route and resizes the same page, so the data stays loaded. Duplicate `GET /auth/me` / `unread-counts` calls seen in dev are React StrictMode double-effects: on a production build `/home` makes 4 API calls with no duplicates (measured).

## Results — before → after
| Check | Before | After |
|---|---|---|
| Horizontal document overflow, any route/width | 0 | 0 |
| Elements past the viewport edge outside scrollers | 0 | 0 |
| axe `color-contrast` (serious) | 60 nodes, 6 routes (bottom-nav labels: `#8b8d98` 3.30:1, `#2979ff` 3.98:1) | **0** |
| axe `page-has-heading-one` | 8 routes | **0** (every route has exactly one `<h1>`) |
| axe `button-name` (critical) | 1 control (`/profile/edit` platform select) | **0** |
| Console errors during route load (clean run) | 0 | 0 |

Axe totals after the changes: **0 violations** on all 24 routes at both widths.

## Changes
- `frontend/src/components/BottomNav.jsx` — label text uses `#1f6af0` (active, 4.80:1) and `#6b6e7a` (inactive, 5.08:1); icons keep the Figma colours (graphics need 3:1).
- Promoted the visible title to `<h1>` (same size) on New Community, Host Event, Add Work, Create a Company, New Post, Write a Blog.
- Added visually-hidden `<h1>` to Search and Events, which have no visible title.
- `EditProfileScreen.jsx` — `aria-label="Platform"` on the social-link platform select.
- `SocketProvider.jsx` — `useSocketEvent` no longer writes a ref during render (moved to a layout effect).

## Still open
- **Tap targets (informational):** at 390 px a number of controls measure under 44×44 — Radix Switch 35×20 (settings toggles, composer audience), Checkbox 16×16, 23×23 icon buttons, a few `.tap-target` text links 20–26 px high. Axe's `target-size` rule (WCAG 2.2 AA 2.5.8, which allows the spacing exception) reports nothing. Enlarging them would diverge from the Figma reference, so this is a design decision rather than a defect; if 44 px is the product bar, Switch/Checkbox `size="3"` is the measurable fix.
- **Not exercised:** keyboard-only traversal order, focus return after dialogs, screen-reader output, `prefers-reduced-motion`, large-text/zoom 200 %, and the loading/empty/error/offline state of every screen. Axe finds roughly a third of WCAG problems; this is not a certification.
- **Native app (`mobile/`):** not covered by this browser audit.
- **`/search` and `/events` hidden `<h1>`:** titles are for assistive tech only; visible hierarchy unchanged.

---

# Keyboard, focus, motion and reflow (follow-up)

Tool: `frontend/e2e/audit-keyboard.spec.js` (opt-in). 16 routes, real Chromium, Tab traversal up to 70 stops per route.

| Check | Result |
|---|---|
| Controls that look clickable but cannot take keyboard focus | **0** on all 16 routes (the `.tap-target` runtime retrofit covers them) |
| Keyboard traps | none (a "stuck" flag on `/notifications` was identical "More" labels; on `/host-event` it was the native 6-segment date-time control) |
| Visible focus indicator | present on switches, buttons, links (Radix draws the ring on a pseudo-element, confirmed by screenshot); text fields indicate focus on their wrapper |
| Escape closes the overflow menu and returns focus to its trigger | pass |
| `prefers-reduced-motion: reduce` | the only transitions left are the 150 ms switch-thumb move; nothing animates otherwise |
| Reflow at 640 px (200 % zoom of 1280) and 320 px (400 %) | no horizontal overflow on any of the 16 routes |

**Fixed:** repeated icon buttons shared one accessible name ("More" ×N on Notifications, feed and events). They now read "More options for …" with the post author, notification text or event title.

**Still not done:** screen-reader output (NVDA/VoiceOver) and a physical-device pass — both need a human with the device; the automated checks above are a floor, not a certification.

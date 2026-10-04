# Home visual alignment — first pass

Reviewed 2026-10-03 against the local Hatch_02_Home export.

## Changes

- Feed filters: 14pt artwork and text, 12pt horizontal padding, 8pt icon gap; narrower screens use 8pt padding and row gaps. The previous four-chip row overflowed even at 393pt.
- Filter divider spans the screen; the active underline extends to the left edge as in Figma.
- Search and Comment use the screen-specific exported SVGs. The generator now preserves each SVG viewBox, including the 16pt filter chevron.
- Bottom-tab buttons remove the navigation component's additional padding. Labels now occupy the full 16pt line box rather than being compressed to 3pt.
- Local screenshot helper keeps the app font by default; RAWFONT=0 explicitly requests the old Arial override.

## Verification

- Mobile typecheck passed.
- Android Expo export passed (.local/export-android-home); this verifies bundling, not a native APK build or device behavior.
- Browser preview at 393 and 360pt, using the loaded Inter fonts and isolated API fixtures: Home, Filter, Add New, and Post Options render without JavaScript errors.
- All eight filter chips remain within the viewport at both widths; changing the filter persists when reopening the sheet.
- Evidence: .local/shots/home-alignment/{home,filter,add,options}-{393,360}.png.
- Fixture API requests are intercepted inside Playwright; no sample posts or sessions are written to the backend.

## Remaining

This is a first pass, not a completed Home section or a claim of <=3pt alignment for every frame. Fixture authors use initials; browser safe areas differ from native. Device review is still required.

Next compare reaction and connection states, then post composition, comments/detail, blog composition, send/share, and search. The screen manifest stays at restyle/new until each corresponding flow has full visual evidence.

## Reaction, connection and composer pass

Reviewed 2026-10-03 against Reaction, Connection and + New Post exports.

- Six supported reactions use exported artwork, a 44pt picker, selected states and dismissal. Busy controls prevent repeated actions; failed mutations recover without retaining a false selection.
- Connection controls show request progress, pending checks and disappear for accepted connections. Shared connection mutations invalidate feed queries so every loaded card reflects the server state.
- Composer now follows the exported header, avatar/text row, image framing, location pill, audience pill and footer spacing. Added photo replacement/removal, audience/community selection, location entry and draft saving through existing APIs.
- Publishing errors retain the composition. Retrying reuses a completed image upload; synchronous submission locking prevents duplicate publishes.
- Fixed browser Blob construction for photo uploads and browser textarea borders. Modal sheets now avoid the native keyboard and cap their height.

Verification: mobile typecheck, Android Expo export and web production build passed. Web regression suite passed 71 tests, including two connection/feed invalidation tests. Browser fixtures passed at 393 and 360pt for all six reactions/removal, mutation failures, pending/accepted connections, image/location, audiences, single-community selection, publish retry and drafts, with no JavaScript page errors. Evidence: `.local/shots/home-flows/`, with request/assertion logs in `checks-393.json` and `checks-360.json`. These checks create no backend data.

Limits: this remains a visual implementation pass, not certification of <=3pt fidelity across Home. Inter substitutes for licensed Graphik. Browser captures omit native system keyboard/safe areas and may include the Expo development indicator. Native keyboard, gallery/camera permissions and safe areas require device review. The toolbar exposes only supported actions; GIF/poll/attachment controls and alternate mood frames are not implemented without corresponding API support. Community selection is single-choice because the API accepts one communityId. Comments/detail, blogs, send/share and search remain for later passes.

## Web review scope

User selected web / Expo Go review; no emulator is required. The web pass additionally verified 320pt and 768pt viewports using the same isolated reaction, connection and composer fixtures. A narrow-screen audience row crowded the right edge at 320pt; reduced its icon size, label size and gaps below 360pt. Typecheck and refreshed 320pt evidence validate this adjustment. Existing 360pt and 393pt behavior is unchanged. Preview: http://localhost:8082. Native-only behavior can be reviewed on a physical phone with Expo Go when available; it is not a prerequisite for this web pass.

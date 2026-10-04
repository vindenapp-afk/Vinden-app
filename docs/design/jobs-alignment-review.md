# Jobs design review — 2026-10-03

Reviewed all six Jobs PNG references in `Hatch_03_Events_Jobs/Jobs` from the supplied Downloads folder. The implemented flow covers setup, Discover, Saved, Applied, detail and preferences.

## Changes

- Matched the tab strip, company identity, industry tags, bordered role cards, hiring signals, save/view pills, empty-state illustration, preference sections and fixed detail actions.
- Added the exported active Jobs icon and a compact preferences edit button. Company logos and résumé status use real data; missing logos use initials.
- Kept existing save, apply, report, hide, résumé, preferences and hiring-contact APIs. Application errors retain the cover letter and offer résumé upload when the server returns `resume_required`.
- Fixed résumé Blob construction, optimistic save/apply viewer fields, résumé processing polling and preservation of markets/cleared preference arrays.
- Failed résumé attachment can be retried without uploading the file again. Validation checks annual salary ranges, required role/work modes/job types and skill/market limits.

## Verification

Mobile TypeScript passes. The complete frontend suite passes 86 tests in 22 files, including new save/apply rollback, preferences and hiring-signal checks. Frontend production build and Expo web/Android exports pass; no emulator was used.

Browser checks cover 360, 393 and 1280px widths, Discover/Saved/detail, save, résumé-required application response, cover-letter retry, preferences, résumé file selection/upload/attachment failure/retry, salary validation and markets preservation. All writes in these tests were intercepted fixtures. Live Jobs and preferences reads with persisted authentication passed without failed API responses.

Evidence: `.local/shots/jobs-alignment/`, `.local/shots/full-design/extended-checks.json`, `.local/shots/full-design/live-checks.json`.

## Reference differences

Inter remains the approved Graphik substitute. Browser captures have no native status bar or keyboard. Annual salary inputs use actual API units rather than pretending raw numbers are LPA. The résumé API does not return a filename after reload or employee-size data in job cards; the UI uses truthful fallbacks. Saved/Applied details remain reachable even when the exported Applied button looks disabled. No claim of ≤3pt fidelity or physical Expo Go device verification is made.

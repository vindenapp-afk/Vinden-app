# Profile design pass — 2026-10-03

Reviewed against the supplied Profile exports in `C:/Users/ASUS/Downloads/hatch all/Hatch_04_Profile_Settings_Company/Profile`. The backend remains unchanged. Inter is the previously approved substitute for Graphik.

## Updated screens

- Profile cover, overlapping avatar, name, account badges, headline, location and connections; exported tab icons for Activities, About, Work and Posts. School/company headline fallbacks use current records when there is no custom bio. Badges reflect actual account flags.
- About sections use compact record logos, job/school details, descriptions with Read more, skills, actual vouch counts and social links. Missing images use initials.
- Work cards use actual portfolio details and counts, optional covers, skills and intents, pagination and an illustrated empty state using the existing Work artwork. Others' profiles do not offer creation on their behalf.
- Posts uses the existing Home cards and actions. Highlights and Blogs inner pages share the filtered feed. Your Communities displays the authenticated user's memberships.
- Edit Profile uses rounded fields, counters, cover/avatar controls, record cards, skills and social links. Experience, Education and Skills use scrollable sheets matching the reference structure.
- Connection lists share the Profile header and margins; request failures are visible.

## Functional corrections

- Clearing Bio, Pronouns, Location or About sends empty strings rather than silently retaining server values. Failed saves retain inputs. Saving refreshes the authenticated user's identity and invalidates related caches.
- Experience and education validate real calendar dates and date ordering before mutation. Month dates normalize to the first day; current records omit the end date. Invalid dates no longer throw during ISO conversion.
- Skills containing slashes or spaces use encoded removal routes. Failed custom-skill creation retains the input.
- Uploaded photos retain attachment information when the profile update fails, allowing attachment retry without uploading again.
- Experience, education and social-link removal require confirmation. New social links validate HTTP/HTTPS URLs and remain entered on failure.

## Verification

- Mobile TypeScript check: passed.
- Frontend suite: 89 tests across 23 files passed, including new Profile date, empty-field and cache-invalidation regressions.
- Frontend production build and Expo web/Android exports: passed. No emulator was used. Android bundling is not an on-device Expo Go verification.
- Chromium fixture review: four tabs at 360, 393 and 1280px; eleven Profile/inner/edit/connection routes, plus phone-width edit sheets. No horizontal page overflow or JavaScript page errors.
- Browser interaction checks: failed save and retry, cleared fields, invalid-date guard, month-date creation, failed skill creation and retry, encoded skill removal, and record-removal cancellation/confirmation.
- Live backend browsing: Profile, Edit Profile, Experience, Education, Skills, Your Communities and Connections; no failed API responses, authorization errors or page errors. Profile data was not changed by the live review.
- Local evidence: `.local/shots/profile-alignment/`; browser scripts `.local/tools/profile-pass.cjs` and `profile-live.cjs`.

## Reference differences

The current API does not support name changes, editing existing experience/education records, company/school logo uploads, education location/program type, public contact details, mutual-connection avatar lists, or profile mute/report. Existing records are readable/removable; name is read-only. Unsupported controls are unavailable or explicitly labelled development previews. Connection management uses the existing Connections page because a public profile returns connection state without a connection ID.

The activity API supplies timeline metadata rather than the embedded rich preview cards shown in some exports, so activities show actual text, timestamps and entity links. Communities does not invent online-member faces. This pass aligns implemented layouts and flows; it does not claim pixel-identical completion of every exported variant.

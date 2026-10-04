# Community design alignment

Reviewed 2026-10-03 against `C:\Users\ASUS\Downloads\hatch all\Hatch_06_Communities\Communities`.

## Implemented

- Joined/discover/no-membership list, search, scrollable photo cards, join actions and empty states.
- Community header/cover, title/actions, Feed/Events/About tabs, search, member access and private-community states.
- Feed reuses the aligned Home cards, with working reactions, comments, reposts, connections, save/link/share and pagination.
- Create/edit community: name/count, category search/chips, profile upload, description/count, posting access, visibility, roles/member summaries, guidelines, event/discussion settings. Build/save use existing APIs. Community drafts are saved on the device, because the community API has no draft status; uploaded photos are not included in local drafts.
- Cover upload uses the existing community-cover media flow; uploaded covers override the reference fallback artwork.
- Invitations: searchable accepted connections, selection, send/retry/success and pagination. At most 20 people per request, matching the API.
- Manual role assignment: searchable members, role selector and Save Roles. Individual role API calls are saved sequentially; successful calls are removed from pending changes if a later call fails.
- Admin/Moderator/Analyst panels: editable settings, member summaries, join-request decisions, report categories with remove confirmation/dismissal, ranges, real statistics and charts. Ordinary members cannot access panel actions.
- Leave/report sheets match the reason menus, Other/details state, cancel, busy, error and retry behavior.
- Community event form: compact date/time field with entry sheet, title/venue/about/language/capacity/category/tags/speaker/guidelines/poster, publish and draft API calls. Draft events still require the valid dates/venue required by the backend schema.
- Community post composer retains the selected destination. Publishing refreshes its loaded community feed. Membership changes refresh community work feeds as well as Home.

## Authorization repair

The Expo web auth provider used SecureStore, which is unavailable on web, so its token did not persist across reloads. Web now uses localStorage; native retains SecureStore. Protected screens wait for auth initialization, unauthorized queries clear the session/cache, and sign-out clears cached account data. Real local login, refresh and Community navigation were verified with zero 401 responses and zero JavaScript page errors.

## Evidence and checks

Browser fixtures exercise 393pt, 360pt and 1280px desktop viewports; the desktop layout keeps a centered 393px app column and sheets; screenshots and request logs are in `.local/shots/community-alignment/`. The fixture intercepts all API writes, so it does not create communities, invite people, change roles or moderate real content. The live-backend check only signs in and reads screens; `.local/shots/community-live.png` records that check.

Checks cover list/discovery/search; feed/about; reason menus/Other; failed-report recovery; selected community in composer; members/roles/Save Roles; invitation payload; Admin/Moderator/Analyst; create conflict recovery; local draft; event validation/API draft; member panel denial. Mobile typecheck, Expo web production export, frontend production build and all 73 regression tests pass. Shared API regression tests cover community publishing and membership changes refreshing loaded feeds. Uploaded profile artwork over a fallback cover was also checked in the browser.

## Reference differences and preview-only frames

Inter remains the approved substitute for licensed Graphik. Browser frames omit native status/safe-area bars. This review does not certify <=3pt fidelity for every exported frame.

The list API has no online counts, social-proof people or list tags; these are omitted rather than invented. Creator name/date is absent from the detail API, so that row only renders when supplied. Report snapshots omit photos and reporter previews; cards use the supplied text and actual report count. Analytics has no active-member/churn/comparison/attendance-rate metrics; the panel renders the available metrics with the reference card/chart styling. The date sheet uses explicit local date/time entry instead of a platform calendar dependency. Speaker photos are absent from the event contract.

Manual roles are supported, but automatic AI assignments are not. Reputation/seniority and a single-community most-vouched work endpoint remain preview-only, in development at `/dev/community?frame=reputation` and `?frame=work`, clearly labeled sample data. Pro checkout is also preview-only at `?frame=pro`; it does not impose a false subscription gate on the current create API. Production builds redirect these development previews.

Expo Go device behavior is not claimed verified. No emulator was used. Backend source and contracts remain unchanged.


## Follow-up web review

On 2026-10-03, restarted Docker dependencies and the local API, recovered a stalled Expo bundler by clearing its cache, and reran the Community browser flows at 360px, 393px and 1280px. All three passed. Real local login, reload and Community navigation passed with zero HTTP 401 responses and zero JavaScript page errors. Refreshed screenshots remain in .local/shots/community-alignment/. No emulator was used.

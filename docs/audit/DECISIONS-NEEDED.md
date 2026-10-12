# Decisions needed from the owner

Each item says what is true today, what I recommend, what it costs, and exactly what I would change on a "yes". None of these were changed by the audit because each one alters product behaviour.

## 1. Session lifetime (S1-03) — **DONE 12 Oct (option A)**

> Implemented: `SESSION_TTL_DAYS` (default 7) with sliding renewal. A request in the last quarter of the lifetime returns `X-Session-Token`; the server session is extended and the same session id is re-signed, so logout/revocation/socket eviction still apply. Web and mobile clients store the new token in place. Verified live through the edge (7 d session; renewal at 1 d left → 7 d; renewed token works; logout revokes both). Existing 30-day sessions keep their expiry and renew in their last 1.75 days.

- **Today:** the local JWT lives 720 h (30 days). Sessions are server-side revocable (`user_sessions`, checked on every request and now enforced on live sockets), so a stolen token can be killed.
- **Recommend:** keep revocation as the control and **shorten to 7 days with sliding renewal** (a request in the last 25 % of the lifetime returns a fresh token in a response header; the SPA and Expo client store it).
- **Cost:** one small client change in `AuthProvider` (web) and `AuthProvider.tsx` (mobile); users stay signed in as long as they use the app weekly.
- **If "yes":** make `SESSION_TTL_DAYS` a config value (default 7), add renewal in `AuthTokenService`, add the header handling in `services/client.js` and `packages/api`.
- **If "no / later":** the exposure is bounded by revocation, which already works; document 30 d as accepted.

## 2. Privacy settings that are stored but not enforced (S1-10) — **DONE 12 Oct (option A)**

> Implemented in `lib/privacy/audience.ts`: `postsVisibility` gates a user's posts on their profile, the same posts in search, and their activity timeline (`everyone` / `communities` = connected **or** sharing an active community / `connections`); `communityVisibility` hides `community.*` activity (incl. `no_one`). Blocked viewers now 404 on the timeline too. Restricted viewers get an empty page, not an error. 6 integration tests against Postgres + unit tests. **Not changed (per option A):** home/community feeds and direct post reads follow each post's own visibility; extending the audience rule to them is a one-line change in `postVisibilityPredicate` (option B). `contactVisibility` has no surface today (email/phone are never returned to other users).

`PUT /settings/privacy` saves `postsVisibility`, `communityVisibility`, `contactVisibility`; nothing reads them. Proposed semantics (the conventional reading of the existing enum values and screen labels):

| Setting | Values | Proposed enforcement |
|---|---|---|
| `postsVisibility` | `everyone` / `communities` / `connections` | Who sees this user's posts **on their profile Posts tab and in search results**: everyone; viewers who share ≥ 1 community **or** are connected; connected viewers only. The owner always sees their own. Does **not** change feed delivery or per-post `visibility`, which already exist. |
| `communityVisibility` | `everyone` / `communities` / `connections` / `no_one` | Who sees the list of communities the user belongs to on their profile. |
| `contactVisibility` | `public` / `connections` / `no_one` | Who sees contact fields that `showOnProfile` already allows (email/phone). |

- **Cost:** one predicate in `ProfileService` + one in search; ~1 day including tests. Enforcement happens server-side, so clients need no change.
- **Risk if left:** the UI shows a saved restriction that the API does not apply — a trust and privacy problem, not a crash.
- **If "yes":** confirm the table above (especially "communities" = shared community **or** connection).

## 3. Private-community preview (S1-04)
- **Today:** any signed-in user can read a private community's name, description and member count (`limited: true` card) and finds it in search.
- **Reason it is probably intended:** the join-request flow needs something to show.
- **Recommend:** keep name + member count; **hide the description** and **exclude private communities from search unless the viewer is invited or already a member**. Discovery of private groups by search is the usual complaint.
- **If "yes":** two small changes (card projection, search filter).

## 4. Tap-target size
- **Today:** Switches 35×20, checkboxes 16×16, some icon buttons 23×23 and text links ~20 px high. Axe's WCAG 2.2 target-size rule (which allows the spacing exception) reports nothing.
- **Options:** (a) keep Figma sizes — compliant with 2.5.8 AA; (b) enlarge the hit area **without** changing visuals (pseudo-element padding on `.rt-SwitchRoot`, `.rt-BaseCheckboxRoot`, `.rt-IconButton`) — meets 44 px for touch, no design drift; (c) enlarge the visuals.
- **Recommend (b).** It is a few lines of CSS and is invisible to the design review.

## 5. Caches for expensive work
- **`/works/feed` (P-1):** 40 ms p50 / ~23 rps per core because every request scores a 500-row pool. Recommend caching the **ranked id list per (viewer, scope)** in Redis for 45 s; the cursor already pins the snapshot time, so pagination stays consistent. Trade-off: a work posted in the last 45 s may not appear in "Recommended" immediately (it still appears under "Newest").
- **Verification results (P-3):** key on `sha256(source bytes) + model + prompt version`; skip the three LLM calls when unchanged. Trade-off: needs the prompt version to be bumped deliberately.
- Neither is needed at today's traffic; both are cheap insurance before growth.

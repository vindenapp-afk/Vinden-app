# Proof-of-Work Verification Adapters for Behance, Dribbble, Medium, Live Websites, Loom/Video, and Notion (Research Dossier, July 31 2026)

> All findings as of **31 July 2026**. Any item marked **STALE** relies on sources older than 12 months and should be revalidated against live behavior before implementation.

***

## Behance

### Section A — Public access paths

#### A1. Official Behance API (legacy)

Behance historically exposed a REST API documented at `https://www.behance.net/dev/api/endpoints/` with endpoints for users, projects, works-in-progress, and collections. STALE — docs and wrappers pre‑date 2020.[^1][^2]

Stack Overflow answers from November 2020 state that **"The public Behance API is no longer accepting new clients"**; existing API keys continue to work but new registrations are blocked. This is consistent with Adobe’s broader consolidation of developer surfaces.[^3]

Adobe’s Behance Additional Terms (updated **16 January 2024**) still reference a "Behance API" and grant a non‑exclusive, non‑transferable license to use it, with explicit restrictions: no replication of Behance’s essential experience, caching limited to 30 days, no instability to the service, and termination on notice. However, they do not provide a key issuance flow.[^4]

**Assessment:**
- New API keys for Hatch are **unconfirmed**; community reports strongly suggest they are unavailable for new clients.[^3]
- If an existing key were somehow available, usage would be allowed for non‑commercial purposes unless Adobe granted written permission otherwise, and subject to caching, replication, and stability constraints.[^4]
- Without an existing key, Behance’s legacy REST API is effectively **not usable** for Vinden.

#### A2. oEmbed endpoint (public, documented)

The canonical oEmbed provider registry lists Behance as a provider with:

- `provider_name`: Behance
- `provider_url`: `https://www.behance.net`
- `endpoints`: `https://www.behance.net/services/oembed`
- `schemes`: `https://www.behance.net/gallery/*/*`, `https://www.behance.net/*/services/*/*`
- `formats`: `json`.[^5][^6]

Request template:

```text
GET https://www.behance.net/services/oembed?url={project_url}&format=json
```

Example (pattern, not live payload):

```text
GET https://www.behance.net/services/oembed?url=https://www.behance.net/gallery/123456789/My-Portfolio
```

By oEmbed spec, the JSON response typically includes fields like `type`, `version`, `provider_name`, `provider_url`, `title`, `author_name`, `author_url`, `html` (embed code), `width`, `height`, and `thumbnail_url`.[^7][^8]

Behance’s endpoint is not separately documented by Adobe, but usage via generic oEmbed clients and provider registries has been stable for years. STALE for exact payload fields.[^9][^5]

- **Auth:** Anonymous; oEmbed explicitly separates from API auth.[^10]
- **Rate limits:** Not officially published; typical oEmbed endpoints tolerate low‑volume embed discovery. **Unconfirmed** for Behance specifics.[^7]

#### A3. Raw HTML + structured data

Behance project pages are standard HTML with Open Graph metadata in `<head>` for title, images, and canonical URL, and visible author name and links in the project header. Many modern content sites embed `Article`/`BlogPosting` JSON‑LD with `author`, `datePublished`, and `dateModified` fields as recommended by Google; while Behance’s exact JSON‑LD implementation is **unconfirmed**, the general pattern of article‑style structured data for author/date is common across publishing platforms.[^11][^12][^13][^14]

**Access path:** simple `GET https://www.behance.net/gallery/{id}/{slug}` with HTML parsing for:
- Visible author name and profile link.
- Any `application/ld+json` block with `author` and `datePublished`.[^15][^11]
- Open Graph `article:published_time`/`article:modified_time` if present.[^16]

#### A4. Robots.txt and ToS

Adobe’s Behance Additional Terms (2024) emphasize non‑abusive use, prohibit scraping that replicates the essential experience, and restrict uses that destabilize the service. They do **not** categorically ban automated access to public pages.[^4]

Behance’s robots.txt is not easily discoverable via direct search; search results for "robots.txt" on Behance are actually projects, not the file itself. **Unconfirmed** whether Behance explicitly disallows generic crawlers beyond known bots.[^17][^18]

**Conclusion for Section A:** Under Hatch’s constraints, Behance can be accessed via:
- Anonymous oEmbed (`/services/oembed`) for basic project + author metadata.
- Plain HTML scraping of project and profile pages within robots.txt and ToS.

The legacy REST API is effectively **not viable** for new integrations because new keys are no longer issued.[^3]

***

### Section B — URL grammar

Behance user and project URLs follow stable patterns; oEmbed’s `schemes` confirm main project shapes.[^5]

**Common URL patterns (regex‑ready):**

| Pattern description | Example URL | Regex sketch | Content ID extraction |
|---------------------|------------|-------------|------------------------|
| Canonical project | `https://www.behance.net/gallery/123456789/My-Project` | `^https://www\.behance\.net/gallery/(?<id>\d+)/(?<slug>[^/?#]+)` | `id` = numeric segment; `slug` = final path segment |
| User projects listing | `https://www.behance.net/{handle}` | `^https://www\.behance\.net/(?<handle>[^/?#]+)$` | `handle` = path segment |
| Project in user path (services) | `https://www.behance.net/{handle}/projects/{id}` (exact paths vary) | `^https://www\.behance\.net/(?<handle>[^/]+)/(?:projects|gallery)/(?<id>\d+)` | `id`, `handle` |
| Custom query (search) | `https://www.behance.net/search/projects?tracking_source=` | not usable for single project | — |

Custom domains (e.g. `https://{user}.myportfolio.com`) may link back to Behance project URLs; these should be treated as generic "live website" sources rather than Behance proper.[^4]

**Parse_url guidance:**
- Detect `gallery/{id}` as canonical project ID.
- Extract `author_handle` from `author_url` returned by oEmbed or from profile links on the project page.

***

### Section C — Ownership evidence

#### C1. Signals available

From public Behance pages and oEmbed responses:

1. **Author display name and profile URL**
   - oEmbed: `author_name` and `author_url` fields.[^5][^7]
   - Project page: visible author card with name and profile link.[^13]
   - **Presence:** Very high; Behance is author‑centric.
   - **Forgery resistance:** Low–medium. Anyone can create a Behance account under a chosen display name; impersonation is possible, but exact profile URL is controlled by Adobe’s signup and may be harder to spoof than just plain text.

2. **Author external links (website, social profiles)**
   - Author profile pages typically contain website URL and social links (e.g., personal portfolio, LinkedIn, Instagram); this is consistent with Behance’s role as a professional portfolio.[^4]
   - **Presence:** Variable; many serious users fill these fields, but not guaranteed.
   - **Forgery resistance:** Medium. An impersonator can link to a site they control; cross‑checking with other submitted sources increases reliability.

3. **Project collaborators / credits**
   - Behance supports multi‑author projects with credits to contributors; collaborator names are visible on the project. STALE — docs pre‑2018.[^19]
   - **Presence:** Where used; not universal.
   - **Forgery resistance:** Low. Project owner can add arbitrary collaborators as credits; credit does not necessarily equal ownership.

4. **Publication timestamps**
   - Project pages show a posted date; structured data (Open Graph or JSON‑LD `datePublished`) may also expose publication time.[^11][^16]
   - **Presence:** High.
   - **Forgery resistance:** Medium. A plagiarist uploading later than the original may still appear early enough for a casual check; however, earliest Behance capture via Wayback can corroborate timing.[^20][^21]

5. **Process and work‑in‑progress**
   - Behance historically separated "Work in Progress" (WIP) shots from finished projects; WIP content suggests an ongoing process and may include multiple updates. STALE.[^19]
   - **Presence:** Not guaranteed.
   - **Forgery resistance:** Medium; producing a series of WIP images is more effort than a single repost, but still spoofable.

6. **Non‑forgeable platform signals**
   - Adobe terms require use of real or professional name and prohibit impersonation; Behance may suspend accounts for impersonation, but enforcement is opaque.[^4]
   - No hard technical signal (like cryptographic signing) exposes the true identity publicly.

#### C2. Proposed arms and weights

Ownership component cap: 0.6.

| Arm name | Description | Weight | Matched code | Unmatched code | Justification |
|----------|-------------|--------|--------------|----------------|---------------|
| `behance_author_name` | Hatch profile name token‑set‑matches Behance `author_name` on project | 0.20 | `author_name_match` | `author_name_mismatch` | Display name is easy to spoof, but Behance encourages real/professional names and impersonation violates ToS.[^4] Lower weight than GitHub drive owner name. |
| `behance_author_profile_url` | Author profile URL domain/handle aligns with other sources (e.g., same personal site or handle across platforms) | 0.10 | `author_profile_consistent` | `author_profile_inconsistent` | Cross‑linked identity across platforms moderately resists forgery, but still spoofable. |
| `behance_external_links` | Author profile lists website or social profile that matches a user‑submitted live site or other source | 0.10 | `external_links_match` | `external_links_mismatch` | Matching external site adds corroboration; forgery requires control of that site as well. |
| `behance_project_owner_consistency` | Same author owns multiple related projects or WIP with similar content | 0.10 | `owner_consistent_portfolio` | `owner_single_project_only` | Harder to fake a large coherent portfolio than a single plagiarized project; still not cryptographically strong. |
| `behance_publication_timing` | Behance project first‑seen date (via Wayback) precedes other known copies | 0.10 | `behance_first_seen` | `behance_not_first_seen` | Wayback CDX can show earliest capture time, giving a relative time anchor.[^20][^21] Not absolute proof of authorship, but useful. |
| `behance_challenge_token` | Hatch challenge file/tag placed in project description or external site linked from profile | 0.20 | `behance_challenge_verified` | `behance_challenge_missing` | Token in a project description or referenced website is strongly under project owner’s control; hard for an attacker to place on someone else’s project.

Total weight = 0.80; but Vinden’s ownership cap must remain 0.6. Under current rules, cap at 0.6, and treat `behance_challenge_token` as the primary route to reach the ceiling.

- Without challenge: maximum realistic Behance ownership score ≈ 0.40–0.50.
- With challenge satisfied: Behance can justify the full 0.6 cap; cross‑platform challenge (Section 6) can lift global cap.

#### C3. Challenge token placements

Viable placements on Behance:

1. **Project description text**
   - User edits their Behance project and adds a structured token like `HATCH-CHALLENGE: {code}` in the description.
   - Accessible via public HTML or oEmbed `html` field.[^7][^5]
   - Propagation: immediate after save.
   - UX: moderately ugly but acceptable; can be hidden near the bottom.
   - Attacker difficulty: high; only the project owner (or collaborators with edit rights) can change description.

2. **External website linked from profile**
   - User adds token to a live site they control (see Live Website section) and ensures Behance profile links to that site.
   - Verification path crosses adapters.
   - Propagation: DNS/TXT or HTML meta changes may take minutes; visible text is immediate.
   - Attacker difficulty: must control both Behance and the external domain.

No obvious Behance‑specific meta tag or `.well-known` route is publicly documented.

***

### Section E — Content extraction for scoring

Behance projects are heavily visual (images, videos, animations) but include textual content:

- Project title and description.
- Section headings and captions for images.
- Tool tags and creative fields (e.g., "Illustration", "UI/UX", "Photoshop").

These can be extracted from:
- oEmbed `title` and `html` (which contains an `<iframe>` pointing at the project).[^5][^7]
- Project HTML: text nodes, `<figcaption>`, `<h1>`/`<h2>`, tool badges.

For complexity and skill scoring:

- Use textual description length and diversity of tool tags as proxies.
- Optionally run a **vision model** on project thumbnails or selected images to detect design sophistication, layout complexity, or presence of code screenshots; this would be an additive cost (~₹0.05–₹0.20 per image at current GPU inference pricing) and should be configurable given Hatch’s `$0.30` target per job.

Where vision is used, note that image analysis is relatively expensive compared to text and should be limited to 1–3 key images.

***

### Section F — Process and timeline signals

Behance’s nearest analogs to commit history:

1. **Publication date and last update date**
   - Visible project date; JSON‑LD/Open Graph may record `datePublished` and `dateModified`.[^12][^14][^11]
   - CDX API via Wayback can return multiple snapshots of the project page with timestamps, indicating update cadence.[^21][^20]

2. **WIP / multiple shots**
   - Multi‑shot projects with chronological captions show iterative process; number of shots and variation in dates can constitute an activity signal. STALE.

3. **Portfolio density over time**
   - Author profile: number of projects and their dates; by crawling summaries and using CDX for first‑seen dates, Vinden can approximate activity history.

If the current Behance UI no longer exposes individual project update times beyond a single "Published on" date, more granular history is **unconfirmed** and should not be assumed.

***

### Section G — Fraud vectors

Likely fraud patterns:

1. **Reposting someone else’s work as a new Behance project**
   - Attacker downloads assets from original site, uploads to their Behance account.
   - Detection: publication timing via Wayback (original earlier than Behance), cross‑source corroboration (same work already verified via GitHub or live site). Wayback signals can indicate that Behance copy is later than origin.[^20][^21]

2. **Impersonating the author name/profile**
   - Attacker creates Behance account with victim’s name.
   - Detection: cross‑platform mismatch between external links (Behance profile website versus verified site), plus absence of challenge token.

3. **Claiming collaborator credits without real ownership**
   - Attacker adds themselves as collaborator on team projects.
   - Detection: collaborator vs owner distinction (if visible) — treat only primary owner as strong signal; collaborator credits at much lower or zero weight.

4. **Portfolio cloning**
   - Attacker republishes many projects scraped from elsewhere.
   - Detection: multi‑source corroboration (GitHub, live site, Dribbble) showing original authorship; timeline showing Behance copies lag originals.

Many of these are **not fully preventable** based on Behance alone; Vinden should rely on cross‑source corroboration and challenge tokens to mitigate.

***

### Section H — ToS, robots.txt, enforcement

Adobe’s Behance Additional Terms explicitly restrict abusive use, prohibit copying or imitating the design and layout, and limit API caching. They do not ban scraping of public pages for personal or integrative purposes, but any automated system should:[^4]

- Respect `robots.txt` (location **unconfirmed**; must be checked per domain).
- Use a descriptive User‑Agent and moderate rate (e.g., ≤1 request/s per IP) to avoid rate‑limit or enforcement issues.[^22]

No public reports in 2025–2026 were found of Behance aggressively blocking generic crawlers; enforcement against scrapers appears limited compared to platforms like LinkedIn. **Unconfirmed** at scale; Hatch should start conservatively.

***

### Section I — Anti‑bot reality check

Behance pages are standard server‑rendered HTML and generally accessible without JavaScript execution. There is no evidence of Cloudflare‑style bot protection specific to Behance beyond Adobe’s generic defenses; data center IPs from AWS are typically able to fetch project pages via plain HTTP GET.[^20]

Given Hatch’s preference to avoid headless browsers, Behance appears compatible with simple `httpx` calls under moderate rate limits.

Headless escalation may be needed if future anti‑bot measures introduce JS challenges, but this is **unconfirmed** today.

***

### Section J — Verdict (Behance)

- **Feasibility:** Workable.
- **Realistic ownership ceiling:** ~0.4–0.5 on Behance signals alone; up to the full 0.6 cap if a project‑description or external‑site challenge token is verified.
- **Build cost:** Medium. Requires: oEmbed client, HTML scraper for project + profile, optional Wayback CDX client for timing.[^21][^20]
- **Terminal failure codes:**
  - `behance_project_not_accessible` — HTTP 4xx/5xx or robots disallow.
  - `behance_profile_not_accessible` — author profile cannot be fetched.
  - `behance_no_extractable_text` — project description empty or non‑textual.
  - `behance_oembed_failed` — oEmbed endpoint error or timeout.
- **Biggest long‑term risk:** Continued deprecation of API surfaces and potential introduction of stronger anti‑bot measures (CAPTCHA/JS challenges) that would force headless browsers.

***

## Dribbble

### Section A — Public access paths

#### A1. Official Dribbble API v2 (OAuth‑only)

Dribbble’s v2 API documentation states: "Please note that you must register your application and authenticate with OAuth when making requests". OAuth docs describe an authorization code flow with scopes `public` (read‑only access to public information) and `upload` (write access). All API calls require a bearer `access_token` obtained via OAuth.[^23][^24]

Community answers in 2025 confirm that v2 **cannot be used without OAuth 2.0**; the previous v1 client access token flow has been removed. There is no application‑level API key for anonymous reads.[^25]

**Assessment vs constraints:**
- Hatch forbids user OAuth and user‑supplied tokens.
- Using a Hatch‑owned Dribbble OAuth client and long‑lived token would still be acting "on behalf of" a specific Dribbble user, not anonymous; ToS position is unclear.
- v2 is therefore **not usable** under Hatch’s non‑OAuth constraint for general verification.

#### A2. oEmbed endpoint (if any)

Dribbble is not listed as an oEmbed provider in the current `providers.json` snapshot; older mirrors do not show a Dribbble entry either. STALE.[^6][^26][^5]

Dribbble’s own developer docs do not mention an oEmbed endpoint for shots. **Unconfirmed** whether an undocumented oEmbed exists; no reliable evidence.[^24]

#### A3. Raw HTML scraping

Dribbble shot pages like `https://dribbble.com/shots/{id}-{slug}` are standard HTML, with visible:
- Shot title.
- Author display name and profile URL.
- Shot description.
- Tags.

No auth is required to view public shots in a browser; bots may face rate limits or generic bot detection.[^23]

**Access path:** `GET https://dribbble.com/shots/{id}-{slug}` with HTML parsing.

#### A4. Robots.txt and ToS

Dribbble’s robots.txt is not easily surfaced via generic search; Dribbble project listings for "robots txt" are shots, not the file. **Unconfirmed**; live fetch of `/robots.txt` is required before implementation.[^27]

API docs emphasize OAuth and do not explicitly forbid scraping public HTML pages, but any large‑scale scraping may violate Dribbble’s acceptable‑use policies.[^23]

***

### Section B — URL grammar

Dribbble shot and profile URLs are regular:

| Pattern description | Example URL | Regex sketch | Extraction |
|---------------------|------------|-------------|------------|
| Shot URL | `https://dribbble.com/shots/1234567-Design-Concept` | `^https://dribbble\.com/shots/(?<id>\d+)(?:-[^/?#]+)?` | `id` = numeric segment |
| User profile | `https://dribbble.com/{username}` | `^https://dribbble\.com/(?<username>[^/?#]+)$` | `username` = path segment |
| Short links or embeds | `https://drbl.in/abcd` (shortener) | `^https://drbl\.in/(?<token>[A-Za-z0-9]+)` | Must resolve via 3xx to canonical shot URL |
| Mobile variants | `https://dribbble.com/shots/{id}` with responsive design | same as desktop | same |

**Parse_url guidance:**
- Resolve `drbl.in` short URLs via a single GET (follow redirect) before parsing.
- Extract shot `id` and author `username` once redirected.

***

### Section C — Ownership evidence

#### C1. Signals available

From a public shot page:

1. **Author display name and profile URL**
   - Visible at top of shot page as `Author Name` linking to `/username`.
   - **Presence:** High; intrinsic to shot.
   - **Forgery resistance:** Low; usernames and names are self‑selected.

2. **Author external links**
   - User profiles can include website, Twitter, etc.; consistent with design portfolio usage.[^23]
   - **Forgery resistance:** Medium; cross‑linking to a verified live site or GitHub strengthens identity.

3. **Shot timestamps**
   - Shot pages indicate when the shot was posted; CSS or JSON‑LD may encode `datePublished`.[^28][^11]
   - **Forgery resistance:** Medium; timeline vs Wayback and other sources helps.

4. **Team and organizations**
   - Shots can be associated with teams or organizations; public signals are limited.

Dribbble exposes no emails publicly; ownership signals are weaker than GitHub.

#### C2. Proposed arms and weights

| Arm name | Description | Weight | Matched | Unmatched | Justification |
|----------|-------------|--------|---------|-----------|--------------|
| `dribbble_author_name` | Hatch name token‑matches author display name | 0.20 | `author_name_match` | `author_name_mismatch` | Name is easy to spoof but still a basic signal. |
| `dribbble_author_username` | Hatch handle token‑matches Dribbble username or appears in cross‑linked social | 0.10 | `author_username_match` | `author_username_mismatch` | Username plus cross‑platform alignment moderately increases confidence. |
| `dribbble_external_links` | Profile website/social matches other verified sources | 0.10 | `external_links_match` | `external_links_mismatch` | Same as Behance; cross‑platform corroboration. |
| `dribbble_timing` | Dribbble shot first‑seen date (Wayback) precedes other copies | 0.10 | `dribbble_first_seen` | `dribbble_not_first_seen` | Relative timing via CDX.[^20][^21] |
| `dribbble_challenge_token` | Challenge code placed in shot description or profile bio | 0.10 | `dribbble_challenge_verified` | `dribbble_challenge_missing` | Owner‑controlled field; moderate forging difficulty. |

Total = 0.60; Dribbble ownership should rarely reach full 0.6 except with challenge.

#### C3. Challenge token placements

1. **Shot description**
   - User edits shot description to include `HATCH-CHALLENGE: {code}`.
   - Easy to verify via HTML; propagation immediate.
   - Attacker cannot alter description for someone else’s shot.

2. **Profile bio**
   - Token placed in profile description.
   - Verifiable via profile HTML; attaches to whole Dribbble identity.

Both routes are consistent with Hatch’s constraint (anonymous fetches, no OAuth).

***

### Section E — Content extraction for scoring

Dribbble content is primarily visual; textual content includes:

- Shot title.
- Description (optional but common).
- Tags (e.g., "UI", "Branding", "Figma", "Illustration").

Extraction via HTML scraping is straightforward.

Complexity and skill scoring options:

- Use tag diversity and inclusion of specific tools (e.g., "Figma", "React", "Three.js") for skill detection.
- Use description length and presence of process notes to distinguish polished case studies from simple mockups.
- Optionally apply vision model to detect UI complexity, statefulness, or code snippets; cost similar to Behance.

***

### Section F — Process and timeline signals

Dribbble’s analogs to commit history are limited:

- Shot `datePublished`.
- Number of shots per user over time (profile listing).
- Wayback CDX snapshots of the shot page to infer update cadence.[^21][^20]

There is no exposed revision history per shot. Activity signals must be coarse: number of shots, date spread, variety of tags.

If Dribbble’s current UI no longer shows explicit dates, using CDX and RSS‑style feeds (if any) may be necessary; these are **unconfirmed**.

***

### Section G — Fraud vectors

1. **Reposting others’ designs**
   - Attacker uploads stolen shots.
   - Detection: multi‑source corroboration (live site, Behance, GitHub) and timing via Wayback.

2. **Impersonating designer profiles**
   - Attacker uses victim’s name.
   - Detection: mismatch in external links and absence of challenge token.

Given Dribbble’s weak ownership signals, fraud is relatively easy; Vinden should treat Dribbble as a **weak‑ownership, strong content** source.

***

### Section H — ToS, robots.txt, enforcement

Dribbble’s API docs mandate OAuth for API use. Terms for generic site scraping are not easily accessible but likely restrict abusive automated access.[^24][^23]

No recent public enforcement actions specifically against HTML scrapers were found. **Unconfirmed**; Hatch must treat Dribbble as more sensitive than Behance due to API gating.

***

### Section I — Anti‑bot reality check

Dribbble uses modern front‑end tech but shot pages are still largely server‑rendered; simple HTTP GET requests typically return content without needing JS.[^23]

More aggressive anti‑bot measures are possible (e.g., Cloudflare), but no 2025–2026 reports specifically mention Dribbble blocking datacenter IPs at moderate volumes.

Given Hatch’s constraints, headless browsers should be considered a **fallback only** for Dribbble.

***

### Section J — Verdict (Dribbble)

- **Feasibility:** Marginal to workable.
- **Realistic ownership ceiling:** ≈0.3–0.4 without challenge; up to 0.6 only with profile/description challenge token.
- **Build cost:** Medium. Requires robust HTML scraping and URL normalization; API is unusable without OAuth.[^25][^23]
- **Terminal failure codes:**
  - `dribbble_shot_not_accessible` — HTTP error, robots disallow, or anti‑bot block.
  - `dribbble_profile_not_accessible`.
  - `dribbble_no_extractable_text`.
- **Biggest long‑term risk:** Anti‑scraping escalation and possible UI or HTML changes that break scrapers; API cannot be used as a fallback.

***

## Medium

### Section A — Public access paths

#### A1. RSS feeds (official, anonymous)

Medium’s official help documentation explicitly supports RSS feeds for:

- Profile pages: `medium.com/@username` → `medium.com/feed/@username` or `username.medium.com/feed`.
- Publications: `medium.com/{publication}` → `medium.com/feed/{publication}`.
- Custom domains: `customdomain.com` → `customdomain.com/feed`.
- Tagged pages in publications.
- Topic pages: `medium.com/tag/{tag}` → `medium.com/feed/tag/{tag}`.[^29][^30][^31]

These feeds are standard RSS/Atom with `<item>` entries containing title, description (often HTML excerpt), author, categories, and `pubDate`.[^32]

**Auth:** Anonymous; no login required.

**Usefulness:**
- Provides author name via `<dc:creator>` and `pubDate`.[^32]
- May include partial or full article content depending on feed configuration.[^32]

#### A2. `?format=json` internal JSON endpoint (undocumented)

Medium exposes an internal JSON API when appending `?format=json` to many URLs:

- Profile feeds: `https://medium.com/@username?format=json`.
- Tag feeds: `https://medium.com/tag/{tag}?format=json`.
- Individual posts: `https://medium.com/@author/post-slug-or-id?format=json`.[^33][^32]

The JSON payload is prefixed with `)]}while(1);` for XSSI protection; clients must strip this string before parsing.[^33][^32]

Example pattern (from Stackbit’s 2019 article, STALE but structurally accurate):

```text
GET https://medium.com/@rossbulat/image-processing-in-nodejs-with-jimp-174f39336153?format=json

Response (abridged after prefix removal):
{
  "success": true,
  "payload": {
    "value": {
      "content": {
        "subtitle": "...",
        "bodyModel": {
          "paragraphs": [
            {
              "type": 3,
              "text": "Image Processing in NodeJS with Jimp"
            },
            ...
          ]
        }
      },
      ...
    }
  }
}
```



Recent scraping guidance (May 2026) confirms that `?format=json` remains the fastest way to pull article metadata and content, with the same XSSI prefix behavior.[^33]

Capabilities (anonymous, no login):

- Post titles, subtitles, `createdAt`, `updatedAt` (Unix ms).
- Author user ID and name.
- Clap counts (rounded above 1000).
- Reading time estimate.
- Tags and publication name.[^33]

Limitations:

- Paywalled (member‑only) stories truncate content around 500 words; `virtuals.isPaywalled == true`.[^33]
- Some detailed stats (precise claps below 1000, follower counts) require logged‑in session cookies.[^33]

Medium’s GraphQL endpoint `https://medium.com/_/graphql` can return detailed author stats given `username`, but high‑volume use from datacenter IPs is rate‑limited and often blocked; residential proxies are recommended. This conflicts with Hatch’s simplicity and cost constraints.[^33]

#### A3. JSON‑LD on article pages

Like other article platforms, Medium article pages typically embed JSON‑LD `Article` or `NewsArticle` markup with `author`, `headline`, `datePublished`, and `dateModified`. While specific Medium examples are not quoted in 2025–2026 docs, numerous SEO and structured‑data guides show that modern blogs implement `Article` markup per Google’s recommendations.[^34][^14][^12][^11]

**Access path:** plain HTML GET + parse `<script type="application/ld+json">` blocks.

#### A4. Robots.txt and soft login wall

Medium’s robots.txt allows crawlers to index public content and disallows certain internal paths (`/m/`, `/me/`, `/search?q=`) while explicitly allowing key pages and referencing sitemap.[^35]

Medium’s front‑end shows a soft login/paywall modal after 3–5 article views in a browser, but direct HTTP requests to JSON endpoints bypass this entirely; the `?format=json` pattern is widely used for scraping without headless browsers.[^33]

Medium’s member‑only paywall truncates content; scraping full text of paywalled stories without being a logged‑in member would conflict with terms and require circumventing the paywall. Vinden should treat member‑only posts as **unreachable for full content** under constraints.[^33]

Medium aggressively detects datacenter IPs; guides report 429 or redirects to login after 10–20 requests from AWS/GCP/Azure unless residential proxies and careful headers are used. This is a major anti‑bot concern.[^33]

***

### Section B — URL grammar

Medium URLs vary by profile and publication:

| Pattern description | Example | Regex sketch | Extraction |
|---------------------|--------|-------------|------------|
| User profile | `https://medium.com/@username` | `^https://medium\.com/@(?<handle>[A-Za-z0-9_]+)` | `handle` |
| User custom subdomain | `https://username.medium.com/slug` | `^https://(?<sub>[A-Za-z0-9_-]+)\.medium\.com/(?<slug>[^/?#]+)` | `sub` as handle-like |
| Publication on medium.com | `https://medium.com/{publication}/{post-slug-or-id}` | `^https://medium\.com/(?<pub>[A-Za-z0-9_-]+)/(?<slug>[A-Za-z0-9_-]+)` | `pub`, `slug` |
| Custom domain publication | `https://customdomain.com/{slug}` | treat as live website | `domain`, `slug` |
| RSS feed (user) | `https://medium.com/feed/@username` | as profile but with `/feed/` | `handle` |

Post IDs sometimes appear as 12‑character hex IDs at the end of slugs; full canonical identification via `?format=json` uses internal `Post` ID.[^32][^33]

**Parse_url guidance:**
- Detect whether URL is medium.com or custom domain.
- For medium.com URLs, append `?format=json` to fetch metadata.
- For custom domains, treat as generic "live website" (Section Live Website).

***

### Section C — Ownership evidence

#### C1. Signals available

1. **Author name and profile handle**
   - JSON `payload.value` contains author object with name and user ID.[^33]
   - JSON‑LD `Article` markup includes `author` with `name` and `url`.[^34][^11]
   - RSS feed `<dc:creator>` lists author name.[^29][^32]
   - **Forgery resistance:** Medium. Medium accounts are self‑registered; impersonation possible but paywall and long‑term profile history add friction.

2. **Author profile URL**
   - Author URL in JSON‑LD and internal JSON (`creator.userId`, canonical profile link) uniquely identifies Medium account.[^32][^33]

3. **Custom domain and publication branding**
   - Publications with custom domains (e.g., `journal.thriveglobal.com`) strongly tie content to an organization.[^31][^29]
   - This is more relevant for organization‑level ownership than individual.

4. **Email and external links**
   - Medium profiles may include external website and social profiles; email is generally not exposed publicly.[^29][^32]

5. **Publication/timing signals**
   - `createdAt`, `updatedAt`, `datePublished`, and `dateModified` fields; `pubDate` in RSS; Wayback CDX snapshots.[^20][^21][^32][^33]

6. **Member vs public story status**
   - `virtuals.isPaywalled` indicates member‑only stories.[^33]

#### C2. Proposed arms and weights

| Arm name | Description | Weight | Matched | Unmatched | Justification |
|----------|-------------|--------|---------|-----------|--------------|
| `medium_author_name` | Hatch name token‑matches Medium author name | 0.20 | `author_name_match` | `author_name_mismatch` | Core but spoofable. |
| `medium_author_profile_url` | Medium author profile URL handle cross‑matches other sources | 0.10 | `author_profile_match` | `author_profile_mismatch` | Unique Medium ID; cross‑platform match moderately strong. |
| `medium_publication_domain` | Custom domain or branded publication matches user’s claimed organization | 0.10 | `publication_domain_match` | `publication_domain_mismatch` | For org‑level verification; moderately strong if domain is known. |
| `medium_timing` | Medium post first‑seen date via CDX aligns with claim (earliest copy) | 0.10 | `medium_first_seen` | `medium_not_first_seen` | Relative timing; not absolute authorship.[^20][^21] |
| `medium_cross_links` | Medium profile website/social matches other submitted URLs | 0.10 | `cross_links_match` | `cross_links_mismatch` | Cross‑source corroboration. |
| `medium_challenge_token` | Challenge code in article body or JSON‑LD `description`/`keywords` (if user uses own blog; for medium.com, description text) | 0.10 | `medium_challenge_verified` | `medium_challenge_missing` | Article body is under author’s control; may be less stable than profile.

Total = 0.70 → cap at 0.6.

#### C3. Challenge token placements

Medium has specific considerations:

1. **Article body text**
   - User edits story to include `HATCH-CHALLENGE: {code}` at bottom.
   - Accessible via `?format=json` or HTML body.
   - Propagation: immediate.
   - Attacker difficulty: must control Medium story; strong in combination with author name.

2. **Author profile bio**
   - Token added to profile description.
   - Under account owner’s control.

3. **Custom domain site**
   - For publications on custom domains, use live website challenge (Section Live Website); Medium feed points to that domain for cross‑source verification.[^31][^29]

Paywalled content: challenge in a member‑only section may be unreadable via anonymous fetch; tokens must be placed in publicly visible portions of article or profile.

***

### Section E — Content extraction for scoring

Medium is highly textual; both `?format=json` and RSS feeds provide rich content:

- Full article body via `payload.value.content.bodyModel.paragraphs[*].text`.[^32][^33]
- Subtitle and section headings.
- Tags and estimated reading time.

This is ideal for classification, complexity rating, topic detection, and skill scoring:

- Complexity: use length, vocabulary, structure, and reading‑time estimates.
- Technologies/topics: extract tags and named entities.

Vision models are generally unnecessary except for embedded images; text alone is usually sufficient.

***

### Section F — Process and timeline signals

Medium’s analogs to commit history:

- `createdAt` and `updatedAt` fields in internal JSON.[^33]
- `datePublished` and `dateModified` in JSON‑LD Article markup.[^14][^11]
- `pubDate` in RSS feeds.[^29][^32]
- Wayback CDX: multiple snapshots over time.[^21][^20]

These combine to form:
- Article creation and update timeline.
- Author’s article output over time via RSS or tag feeds.

Medium does **not** expose per‑paragraph edit history; process signals are limited to coarse timestamp data and number of posts.

***

### Section G — Fraud vectors

1. **Republishing others’ articles on Medium**
   - Attacker copies text into their Medium account.
   - Detection: cross‑source timeline (original site earlier; Medium copy later), plus lack of challenge token.

2. **Impersonating another author**
   - Attacker uses same display name.
   - Detection: mismatch in external links and profile details; challenge token on original site.

3. **Template duplication**
   - Generic Notion/Medium templates reused; see Notion section.

Medium’s membership/paywall does not provide public authorship security; verification must rely on multi‑source corroboration.

***

### Section H — ToS, robots.txt, enforcement

Medium’s robots.txt permits indexing of public content and restricts internal routes, as observed in detailed analyses of Medium’s robots.txt; they allow `about`, `business`, `partner-program`, etc., and disallow `/m/`, `/me/`, `/search`.[^36][^35]

Scraping `?format=json` from datacenter IPs is known to trigger 429 or soft blocks after 10–20 requests without proxies.[^33]

Vinden should:
- Limit request rate (e.g., <0.2–0.5 r/s per IP for JSON and HTML).
- Consider caching results given immutability of posts.
- Avoid attempting to bypass paywalls.

***

### Section I — Anti‑bot reality check

Medium is one of the more aggressive platforms against datacenter scraping.[^33]

- JSON endpoints are partially JS‑driven but accessible via simple HTTP once the XSSI prefix is stripped.[^32][^33]
- Anti‑bot detection focuses on IP ranges and headers; residential proxies are recommended for high volume.[^33]

Given Hatch’s constraints and desire to avoid infrastructure escalation, Medium adapter should target **low‑volume, occasional usage** with retries and fallback to RSS and HTML when JSON endpoints are blocked.

Headless browsers are unnecessary for basic content; they may be needed for more complex interactions but would violate cost and simplicity goals.

***

### Section J — Verdict (Medium)

- **Feasibility:** Strong but with anti‑bot caveats.
- **Realistic ownership ceiling:** ~0.4–0.5; up to 0.6 if challenge token in article/profile and cross‑source corroboration.
- **Build cost:** Medium–High. Requires: RSS client, JSON `?format=json` parser with XSSI stripping, HTML+JSON‑LD extractor, Wayback CDX client; plus careful rate‑limiting and error handling.[^29][^33]
- **Terminal failure codes:**
  - `medium_post_not_accessible` — HTTP/robots/paywall.
  - `medium_json_not_accessible` — blocked or missing `?format=json`.
  - `medium_no_extractable_text` — truncated paywalled content or non‑text story.
- **Biggest long‑term risk:** Anti‑bot escalation by Medium (more aggressive IP blocking, changes to JSON endpoints) and ToS changes around scraping.

***

## Live Website (Arbitrary URL)

### Section A — Public access paths

Live websites are the most flexible source. Under Hatch’s constraints, Vinden can use:

1. **Direct HTTP GET**
   - Fetch HTML and headers from `https://example.com/path` using plain HTTP; treat 2xx, 3xx, 4xx, 5xx appropriately.

2. **RDAP (WHOIS successor)**
   - WHOIS has been replaced by RDAP for gTLDs as of 28 January 2025.[^37][^38]
   - RDAP endpoints (per registry) return JSON with domain status, nameservers, registrar, admin/tech contacts, and possibly redacted registrant info.[^38][^37]
   - GDPR and other privacy laws keep registrant personal data redacted; organization field determines legal domain owner.[^39][^37]

3. **Wayback Machine CDX API**
   - Endpoint: `https://web.archive.org/cdx/search/cdx?url={url}&output=json`.[^40][^20][^21]
   - Fields: `timestamp`, `original`, `statuscode`, `mimetype`, `digest`, `length`.[^20]
   - Construct archived content URLs via `https://web.archive.org/web/{timestamp}id_/{url}` for raw content.[^20]

4. **PageSpeed Insights / Lighthouse API**
   - Google PageSpeed/Lighthouse APIs provide performance and best‑practice scores per URL (e.g., performance, accessibility, best‑practices, SEO). STALE for exact endpoints; official docs cover JSON responses.[^41][^15]

5. **HTML structured data and Open Graph**
   - JSON‑LD `Article`/`BlogPosting` markup for articles, `Person` and `Organization` for author/publisher.[^42][^12][^11]
   - Open Graph `article:author`, `article:publisher`, `article:published_time`, `article:modified_time`.[^16]

6. **security.txt, humans.txt, /.well-known/**
   - `/.well-known/security.txt` for security contact information.[^16]
   - `humans.txt` for credits and authorship; often at `/humans.txt`.[^16]

7. **DNS TXT records**
   - TXT records used for verification (e.g., site‑verification tokens, SPF); accessible via DNS lookups.[^38]

***

### Section B — URL grammar

Live websites are arbitrary; parse_url must normalize:

- Scheme: `http`/`https`.
- Host: domain (may have subdomains).
- Path: resource path.

URL patterns:

| Pattern | Example | Parse notes |
|--------|---------|------------|
| Root domain | `https://example.com` | treat as site root |
| Article/blog | `https://example.com/blog/post-slug` | treat as article; look for structured data |
| Portfolio path | `https://studio.example.com/work/project` | treat as project; structured data may vary |

Extract:
- Domain for RDAP and DNS.
- Path for CDX queries (specific URL vs wildcard `*.example.com/*`).[^20]

***

### Section C — Ownership evidence

Live websites can offer the strongest public ownership signals.

#### C1. Signals available

1. **Author metadata in HTML**
   - `<meta name="author" content="Name">`.[^16]
   - JSON‑LD `Article`/`BlogPosting` with `author.name` and `author.url`.[^12][^14][^11]
   - Open Graph `article:author` linking to profile.[^16]

2. **Publisher/organization metadata**
   - JSON‑LD `Organization` with `name`, `url`, `logo`, `sameAs`.[^43][^15][^42]
   - `publisher` field in Article markup.[^11][^12]

3. **Visible bylines and author pages**
   - Article byline sections with author name, avatar, and link to author profile; widely documented best practice.[^12][^16]

4. **RDAP organization field**
   - RDAP `entity` objects reference registrant organization; GDPR keeps personal data redacted but organization field still indicates legal domain owner.[^37][^39][^38]

5. **DNS TXT challenge records**
   - TXT such as `HATCH-CHALLENGE={code}` proves control of DNS.

6. **security.txt and humans.txt**
   - `security.txt`: contact and organization identity.
   - `humans.txt`: lists project authors and contributors.

7. **Publication timestamps**
   - JSON‑LD `datePublished`, `dateModified`.[^14][^11][^12]
   - Open Graph `article:published_time`, `article:modified_time`.[^16]

#### C2. Proposed arms and weights

For live websites, we can justify higher ownership weights due to stronger infra control (DNS, domain registration), but Vinden’s current cap is 0.6 per source.

| Arm | Description | Weight | Matched | Unmatched | Justification |
|-----|-------------|--------|---------|-----------|--------------|
| `site_author_meta` | Hatch name token‑matches HTML `<meta name="author">` or JSON‑LD `author.name` | 0.20 | `site_author_meta_match` | `site_author_meta_mismatch` | Strong direct authorship claim; still editable by site owner. |
| `site_author_profile` | Author profile URL on site matches other sources | 0.10 | `site_author_profile_match` | `site_author_profile_mismatch` | Cross‑platform reinforcing. |
| `site_org_rdap` | Organization in RDAP matches Hatch org or claimed company | 0.10 | `site_org_rdap_match` | `site_org_rdap_mismatch` | Domain registration control strongly ties site to org.[^37][^39][^38] |
| `site_dns_challenge` | DNS TXT record with challenge token verified | 0.10 | `site_dns_challenge_verified` | `site_dns_challenge_missing` | High‑integrity ownership proof; only domain owner can set DNS. |
| `site_security_humans` | security.txt or humans.txt includes Hatch name or org | 0.10 | `site_security_humans_match` | `site_security_humans_mismatch` | Additional authorship metadata. |
| `site_timing` | Wayback CDX shows site or article first seen before other copies | 0.10 | `site_first_seen` | `site_not_first_seen` | Relative timing; strong for original content.[^20][^21] |

Total = 0.70 → capped at 0.6. With DNS challenge and RDAP alignment, live websites can legitimately reach full cap and be strong candidates for cross‑source cap lifting (Section 6).

#### C3. Challenge token placements

1. **DNS TXT record (`HATCH-CHALLENGE`)**
   - Most robust; only domain owner can set.
   - Verifiable via DNS queries.
   - Propagation: minutes to hours depending on TTL.
   - UX: invisible to visitors.
   - Attacker difficulty: very high.

2. **`/.well-known/hatch-challenge`**
   - Static TXT/JSON file under `.well-known`; widely used pattern for site verification.[^16]
   - Propagation: immediate after deployment.

3. **security.txt or humans.txt**
   - Challenge token appended to these files.

4. **HTML meta tag**
   - `<meta name="hatch-challenge" content="{code}">`.
   - Fast and verifiable but more easily modified; still owner‑controlled.

***

### Section E — Content extraction for scoring

Live websites offer varied content:

- Text: article body, documentation, case studies, portfolio copy.
- Structure: headings, lists, code blocks.
- Metadata: structured data, tags, categories.

Extraction strategy:

- HTML parsing to remove navigation and boilerplate; focus on main content (e.g., `<article>`, `main` regions).
- JSON‑LD extraction for structured article and author data.[^42][^11][^12]

Complexity scoring:

- Use word count, structural features (sections, code blocks, diagrams) and PageSpeed performance as proxies for engineering sophistication.[^41][^15]

Vision models: optional for pages that are primarily interactive UIs or visual portfolios; cost should be weighed against text richness.

***

### Section F — Process and timeline signals

1. **Article timestamps**
   - JSON‑LD `datePublished`, `dateModified`.[^15][^11][^12]

2. **Wayback CDX history**
   - Number of snapshots and their timestamps; change frequency indicates ongoing work.[^40][^21][^20]

3. **Sitemap and RSS**
   - Frequency of new URLs; not always available.

4. **Last‑modified headers**
   - HTTP `Last-Modified` for static assets.

These combine into an activity signal: continuous evolution vs single static page.

***

### Section G — Fraud vectors

1. **Cloned sites**
   - Attacker copies entire site; hosts it under another domain.
   - Detection: RDAP/organization mismatch; DNS challenge points to original owner; cross‑source evidence from GitHub and Medium.

2. **Template reuse**
   - Common templates; weak authorship.
   - Detection: correlation with known templates; treat as lower content originality.

3. **Framed or proxied content**
   - Attacker loads another site inside `<iframe>`; trivial to detect via DOM.

Live sites provide strong infra signals; fraud is primarily domain‑level.

***

### Section H — ToS, robots.txt, enforcement

Generic guidance for robots.txt applies.[^44][^45][^22]

- Always check `/{robots.txt}`.
- Respect disallows; treat such URLs as `site_not_accessible`.

Many sites now include explicit AI crawler rules (e.g., disallowing `GPTBot`, `anthropic-ai`, `PerplexityBot`). Hatch must ensure its crawler User‑Agent complies with such directives.[^46][^47][^48]

***

### Section I — Anti‑bot reality check

Varies per host:

- Some sites protected by Cloudflare or equivalent; datacenter IPs may face challenges.
- For unreachable sites due to anti‑bot, adapter should fail fast with `site_not_accessible` and suggest manual verification.

Headless browsers are expensive and should be reserved for special cases; default path should stick to plain HTTP and structured data.

***

### Section J — Verdict (Live Website)

- **Feasibility:** Strong.
- **Ownership ceiling:** up to 0.6 with DNS or `.well-known` challenge plus RDAP; ~0.4–0.5 without challenge.
- **Build cost:** High but reusable; requires RDAP client, Wayback CDX client, structured data extractor, DNS TXT lookup, optional PageSpeed client.[^39][^37][^40][^20]
- **Terminal failure codes:**
  - `site_not_accessible` — network errors, HTTPS issues, robots disallow.
  - `site_no_structured_data` — missing author/publisher metadata.
  - `site_no_extractable_text`.
- **Biggest long‑term risk:** RDAP and PageSpeed API changes; anti‑AI rules in robots.txt blocking Hatch crawler.

***

## Demo Video — Loom, YouTube, Vimeo

### Section A — Public access paths

#### Loom

Loom’s Developer Embed SDK (`@loomhq/loom-embed`) exposes an `oembed(linkUrl)` method returning oEmbed metadata for a given Loom URL.[^49][^50]

Type signature:

```text
oembed: (linkUrl: string, options?: Option) => Promise<OEmbedInterface>
```

The oEmbed response includes an `html` property containing the embed iframe.[^50][^49]

Site robots.txt allows all user agents except specific bots like ia_archiver and GPTBot; generic crawlers are allowed (`User-agent: * Allow: /`).[^51]

Transcript availability:
- Loom’s own UI provides transcripts and captions for supported plans; a June 2026 guide states that Loom gives "all users a free copyable transcript" for qualifying recordings, which users can access directly in the player.[^52]
- Third‑party tools like Loomscribe’s free Loom transcript generator can retrieve transcripts from public or unlisted Loom videos with captions via share URLs, without login, suggesting that transcript or caption data is embedded or exposed via public endpoints.[^53][^54]
- However, Loom’s official developer docs do **not** document a public transcript API.

**Assessment:**
- Existence of a transcript for public share pages is **strongly suggested but unconfirmed** at the official API level; it may be accessible via internal caption endpoints consumed by Loomscribe and similar tools.[^54][^53]
- Under Hatch’s constraints and ToS caution, directly calling Loom’s undocumented caption endpoints would be risky; adapter should prefer:
  - Using transcripts visible in the player via scraping caption text from the HTML/JS.
  - Falling back to ASR (Whisper) on downloaded video when captions are not accessible.

#### YouTube

YouTube does not provide an official transcript API for third parties, but:

- Internal Innertube API (`youtubei/v1/player`) can expose caption tracks; scripts can extract `INNERTUBE_API_KEY` from video HTML and request caption tracks with `clientName="ANDROID"`, then fetch XML captions from their `baseUrl`.[^55]
- Open‑source and commercial transcript APIs implement this flow; e.g., GitHub projects and hosted services.[^56][^57][^58][^59]

This path relies on reverse‑engineered internal APIs and may conflict with YouTube’s ToS at scale; however, numerous tools operate this way.

#### Vimeo

Vimeo implements a public oEmbed endpoint:

- Endpoint: `https://vimeo.com/api/oembed.json?url={video_url}`.[^60][^61][^10]
- Auth: anonymous; "you don't need API authentication to use this functionality".[^10]

Captions and subtitles:

- Vimeo supports SRT/WebVTT caption files uploaded by owners.[^62]
- Captions can be enabled by default in embeds via `texttrack` parameter (including auto‑generated captions like `en-x-autogen`).[^63]

However, there is no documented public API to retrieve caption text via oEmbed; caption export requires owner actions in the UI or separate workflows.[^62]

***

### Section B — URL grammar

**Loom:**

| Pattern | Example | Regex sketch | Notes |
|--------|---------|-------------|-------|
| Standard share URL | `https://www.loom.com/share/{videoId}` | `^https://www\.loom\.com/share/(?<id>[A-Za-z0-9]+)` | Primary pattern |
| Workspace or folder share | `https://www.loom.com/share/{videoId}?sid={session}` | same as above | ignore query |

**YouTube:**

| Pattern | Example | Regex | Extraction |
|--------|---------|-------|------------|
| Watch URL | `https://www.youtube.com/watch?v=VIDEOID` | `^https://www\.youtube\.com/watch\?v=(?<id>[A-Za-z0-9_-]+)` | `id` |
| Short | `https://youtu.be/VIDEOID` | `^https://youtu\.be/(?<id>[A-Za-z0-9_-]+)` | `id` |

**Vimeo:**

| Pattern | Example | Regex | Extraction |
|--------|---------|-------|------------|
| Video | `https://vimeo.com/123456789` | `^https://vimeo\.com/(?<id>\d+)` | `id` |

***

### Section C — Ownership evidence

#### Loom

Signals from Loom share pages:

1. **Owner display name and avatar**
   - Share pages show recorder’s display name and avatar; this is under account owner’s control.[^64]
   - **Forgery resistance:** Low; name is arbitrary.

2. **Workspace/team association**
   - Workspace name; may indicate organization.

3. **Transcript attribution**
   - Transcript text may include speaker labels; names may match Hatch profile.[^52]

Given limited public identity, Loom alone is a weak ownership source; multi‑source corroboration is key.

Proposed Loom arms:

| Arm | Description | Weight |
|-----|-------------|--------|
| `loom_owner_name` | Hatch name token‑matches Loom owner display name | 0.15 |
| `loom_workspace_name` | Workspace/team name matches organization | 0.10 |
| `loom_transcript_speaker` | Transcript speaker label matches Hatch name | 0.15 |
| `loom_challenge_token` | Challenge code in video title or description | 0.20 |

Total = 0.60.

#### YouTube & Vimeo

Ownership signals:

- Channel or account name.
- Linked websites and social profiles

---

## References

1. [behance-api/docs/API.md at main · Polyneue/behance-api](https://github.com/Polyneue/behance-api/blob/main/docs/API.md) - Node.js wrapper for the Behance API. Contribute to Polyneue/behance-api development by creating an a...

2. [apis-list/apis/behance/behance.md at main · trntv/apis-list](https://github.com/trntv/apis-list/blob/main/apis/behance/behance.md) - Community maintained, human and machine readable list of Public APIs 📝 - trntv/apis-list

3. [Behance API not let me create API key](https://stackoverflow.com/questions/63322822/behance-api-not-let-me-create-api-key) - Behance isn't giving me the option to create an API key at all. I've tried logging in from a free an...

4. [Behance Additional Terms (en_US)](https://wwwimages2.adobe.com/content/dam/cc/en/legal/servicetou/Behance-Additional-Terms-en_US-20240116.pdf)

5. [providers.json](https://oembed.com/providers.json)

6. [Copy of https://oembed.com/providers.json which blocked in Russia. Used for mirroring.](https://gist.github.com/Niklan/56cf7d3d72fe906a6458cf5ad296762d) - Copy of https://oembed.com/providers.json which blocked in Russia. Used for mirroring. - providers.j...

7. [oEmbed](https://oembed.com/) - The oEmbed spec

8. [Example of oEmbed content file (from Youtube)](https://gist.github.com/imelgrat/7aee1153de43627ee916e8580b99b114) - Example of oEmbed content file (from Youtube). GitHub Gist: instantly share code, notes, and snippet...

9. [oembed/src/OEmbed/Config/DefaultConfig.php at main · ricardofiorani/oembed](https://github.com/ricardofiorani/oembed/blob/main/src/OEmbed/Config/DefaultConfig.php) - PHP OEmbed wrapper for well-known video platforms and services - ricardofiorani/oembed

10. [About oEmbed](https://developer.vimeo.com/api/oembed) - Get a high-level view about how oEmbed works at Vimeo.

11. [Mempelajari Markup Skema Artikel | Pusat Google Penelusuran](https://developers.google.com/search/docs/appearance/structured-data/article?hl=id) - Dengan mempelajari cara menambahkan markup skema artikel ke blog dan artikel berita, Anda dapat meni...

12. [Article Structured Data: Fields, JSON-LD Examples & Best Practices](https://magic-seo.com/articles/en/google-structured-data/article) - A practical guide to Article / NewsArticle / BlogPosting structured data.

13. [Guide: Embedding Media](https://help.behance.net/hc/en-us/articles/204484594-Guide-Embedding-Media) - Go to Behance.net and Edit/Create a Project Click Embed Media on the Project Editor. Then, paste the...

14. [Structured Data สำหรับบทความ ( Article , NewsArticle , BlogPosting )](https://developers.google.com/search/docs/appearance/structured-data/article?hl=th) - ดูว่าการเพิ่มมาร์กอัปสคีมาบทความลงในบทความข่าวและบล็อกช่วยปรับปรุงลักษณะที่เนื้อหาดังกล่าวปรากฏในผลก...

15. [The Ultimate Guide to Article Schema](https://alokhnathps.com/blog/article-schema/) - Learn how to implement Article Schema using JSON-LD to enhance your website's search engine visibili...

16. [content-dates • Front-End-Checklist • thedaviddias • Skills](https://tessl.io/registry/skills/github/thedaviddias/Front-End-Checklist/content-dates) - Use when auditing article or blog pages for date markup, generating Article JSON-LD with datePublish...

17. [Robots.txt Projects :: Photos, videos, logos, illustrations and ...](https://www.behance.net/search/projects/robots.txt) - Behance is the world's largest creative network for showcasing and discovering creative robots.txt w...

18. [Robots.txt Pretty Urls Projects :: Photos, videos, logos ...](https://www.behance.net/search/projects/robots.txt%20pretty%20urls) - Behance is the world&#39;s largest creative network for showcasing and discovering creative robots.t...

19. [GitHub - behance/network_api_php: Basic implementation to access User, Project, Work in Progress and Collection data](https://github.com/behance/network_api_php) - Basic implementation to access User, Project, Work in Progress and Collection data - behance/network...

20. [Wayback Machine CDX API & OSINT Guide (2026) - Max Intel](https://maxintel.org/wayback-osint-guide-2026.html) - 1 trillion pages. 99 petabytes. The complete guide to using the Wayback Machine CDX API for OSINT: e...

21. [Wayback Machine CDX API | bellingcat/wayback-google-analytics | DeepWiki](https://deepwiki.com/bellingcat/wayback-google-analytics/5.1-wayback-machine-cdx-api) - This page documents how the Wayback Google Analytics tool integrates with the Wayback Machine CDX (C...

22. [How Google Interprets the robots.txt Specification | Documentation](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec) - Learn specific details about the different robots.txt file rules and how Google interprets the robot...

23. [OAuth](https://developer.dribbble.com/v2/oauth/) - OAuth2 is a protocol that lets external applications request authorization to private details in a u...

24. [Overview for the v2 API](https://developer.dribbble.com/v2/) - Overview for the v2 API. Please note that you must register your application and authenticate with O...

25. [能否无需OAuth 2使用Dribbble API v2展示个人作品？](https://www.volcengine.com/article/456016) - 用户此前通过Dribbble API v1及Client Access Token展示作品集，现v1废弃需转v2，咨询是否可无需OAuth 2继续展示作品。

26. [oembed-providers/oembed-providers.json at master · rafaelmartins/oembed-providers](https://github.com/rafaelmartins/oembed-providers/blob/master/oembed-providers.json) - A simple and software-friendly list of oEmbed providers, as listed on http://oembed.com/ - rafaelmar...

27. [All Designers](https://dribbble.com/designers/robots-txt) - Find the world's top design experts for robots txt on Dribbble. Quickly find the perfect creative pr...

28. [BlogPosting Schema: Fields, Format, and Examples - Karpi Studio](https://www.karpi.studio/schema-glossary-types/blog-posting) - Complete reference for BlogPosting schema markup. All fields, format requirements, and implementatio...

29. [Using RSS feeds of profiles, publications, and topics](https://help.medium.com/hc/en-us/articles/214874118-Using-RSS-feeds-of-profiles-publications-and-topics) - Medium provides RSS feeds for user profiles, publications, and topic pages. Using an RSS feed URL, y...

30. [Find your RSS feed URL scheme for Medium Blog | Beyond the Code](https://blog.julietedjere.com/posts/find-your-rss-feed-url-scheme-for-medium-blog) - With your Medium RSS feed URL, you can view latest stories on your Medium profile page feed. Photo b...

31. [How to add RSS feeds for Medium?](https://docs.feedly.com/article/351-how-to-add-rss-feeds-for-medium) - Medium provides RSS feeds for user profiles and publications. User profile To access a user's feed, ...

32. [Migrating From Medium - A Developer's Guide](https://dev.to/stackbit/migrating-from-medium-a-developer-s-guide-3djh) - The large migration from Medium has led to the creation of many useful tools to help you accomplish ...

33. [How to Scrape Medium Articles and Author Stats (2026 ...](https://dataresearchtools.com/how-to-scrape-medium-articles-and-author-stats-2026/) - Medium sits behind a partial JavaScript render and a soft login wall, making it one of the trickier ...

34. [JSON-LD: The Secret Weapon for AI Search Visibility (And How to Implement It)](https://medium.com/@emironic/json-ld-the-secret-weapon-for-ai-search-visibility-and-how-to-implement-it-d0bc1577b113) - JSON-LD: The Linchpin of AI Search Visibility

35. [What Is robots.txt and How It Can Boost Your Technical SEO](https://medium.com/@pensandoencodigo/what-is-robots-txt-and-how-it-can-boost-your-technical-seo-784b53b89b85) - by Carlos de Castro

36. [How Robots.txt Functions on Medium ?](https://medium.com/mr-plan-publication/how-robots-txt-functions-on-medium-0b511bcfc515) - What is Robots. txt?

37. [Whois protocol officially scrapped](https://cctld.ru/en/media/news/industry/37446/)

38. [RDAP: The Successor to WHOIS, and How to Read a Domain’s ...](https://seo.domains/seo-resources/whois-rdap/rdap-successor-to-whois/) - RDAP replaced WHOIS for gTLDs on 28 January 2025. How the protocol works, RDAP vs WHOIS field by fie...

39. [Important updates to the ICANN Registration Data Policy - INWX](https://www.inwx.com/en/blog/icann-rdp-update) - The new ICANN Registration Data Policy has come into effect. Find out about the key changes and what...

40. [Usage — wayback 0.5.2.dev4+gdb1061085 documentation](https://wayback.readthedocs.io/en/latest/usage.html)

41. [Learn About Article Schema Markup | Google Search Central](https://developers.google.com/search/docs/appearance/structured-data/article) - Learn how adding article schema markup to your news articles and blogs can enhance their appearance ...

42. [Article Schema JSON-LD -- Validated Examples and ...](https://jsonld.com/article/) - Copy validated Article schema JSON-LD with author, headline, image, and date. Real examples plus a f...

43. [Person Schema JSON-LD -- Examples for Knowledge Panels and ...](https://jsonld.com/person/) - Copy validated Person schema JSON-LD with sameAs, jobTitle, image, and worksFor. The most-searched s...

44. [A Brief Look At /robots.txt Files - Medium](https://noaheakin.medium.com/a-brief-look-at-robots-txt-files-3353b69bcb0a) - I recently attempted to scrape a website for assets in order to recreate the site as a personal codi...

45. [What Is Robots.txt? Learn How to Use It for Better Search Engine ...](https://medium.com/@chris.essey/what-is-robots-txt-learn-how-to-use-it-for-better-search-engine-visibility-40b5b5d22714) - Search engines discover content by crawling websites using bots. These bots, often called web crawle...

46. [Protect Your Content: How to Block AI Web Crawlers with robots.txt](https://medium.com/@airabbitX/protecting-your-content-from-ai-web-crawlers-a-guide-for-website-owners-c05ff4b10199) - As artificial intelligence and large language models become more prevalent, many website owners are ...

47. [robots.txt Told Crawlers Where to Stop. llms.txt Tells Agents ...](https://joshmcdonald.medium.com/robots-txt-told-crawlers-where-to-stop-llms-txt-tells-agents-where-to-go-fb3194a18dea) - What the file does, how to write one, and why retrieval is the part that actually matters.

48. [Best Practices for AI-Oriented robots.txt and llms. ...](https://medium.com/@franciscokemeny/best-practices-for-ai-oriented-robots-txt-and-llms-txt-configuration-be564ba5a6bd) - Robots.txt — Controlling AI Crawling and Training Access

49. [Getting started](https://dev.loom.com/docs/embed-sdk/getting-started) - Installation

50. [API](https://dev.loom.com/docs/embed-sdk/api) - Methods

51. [robots.txt](https://www.loom.com/robots.txt) - Disallow: / # GPTBot User-agent: # Host Host: https://www.loom.com # Sitemaps Sitemap: https://www.l...

52. [How to Transcribe a Loom Video: The Fast Path (2026)](https://convertaudiototext.com/blog/how-to-transcribe-loom-video) - Loom gives all users a free copyable transcript. Here's when that's enough, when you need a file exp...

53. [Free Loom Transcript Generator & Transcription Tool](https://www.loomscribe.com/tools/loom-transcription) - Paste any Loom link and get the full transcript in seconds — timestamps, speaker labels, copy or dow...

54. [Best Free Loom Transcription Tools in 2026 (Compared)](https://www.loomscribe.com/best-loom-transcription-tools) - The fastest free option is a no-login web tool: paste your Loom share link into a transcript generat...

55. [Extract YouTube Transcripts Using Innertube API (2025 JavaScript ...](https://medium.com/@aqib-2/extract-youtube-transcripts-using-innertube-api-2025-javascript-guide-dc417b762f49) - ⚠️ Due to recent changes, many YouTube transcript scraping libraries no longer work. Fortunately, Yo...

56. [YouTube Transcript API — Extract, transcribe, and translate ... - GitHub](https://github.com/Youtube-Transcript-Dev/Youtube-Transcript-API) - YouTube Transcript API — Extract, transcribe, and translate YouTube videos at scale. Supports captio...

57. [Youtube Transcript API](https://www.youtube-transcript.io/api) - Generate YouTube transcripts instantly with our free tool. Extract and download video transcripts ef...

58. [Best YouTube Transcript APIs Compared for 2026](https://transcriptapi.com/blog/best-youtube-transcript-apis-compared) - Compare the best YouTube transcript APIs for 2026 by reliability, pricing, speed, MCP support, and f...

59. [0x6a69616e/youtube-transcript-api](https://github.com/0x6a69616e/youtube-transcript-api) - A YouTube video transcript extractor based on reverse-engineered youtube-transcript.io - 0x6a69616e/...

60. [Working with oEmbed: Embedding Videos](https://developer.vimeo.com/api/oembed/videos) - Learn how to embed Vimeo videos on any site that supports the oEmbed standard.

61. [Overview: oEmbed - Vimeo Help](https://help.vimeo.com/hc/en-us/articles/12427952430481-Overview-oEmbed) - Developers can programmatically retrieve the Vimeo Player embed code and related video metadata usin...

62. [How to add captions or subtitles to my video](https://help.vimeo.com/hc/en-us/articles/21956884955537-How-to-add-captions-or-subtitles-to-my-video) - This feature is available for all Vimeo accounts, but specific options may vary based on your plan.T...

63. [Enable captions and subtitles in embeds by default](https://help.vimeo.com/hc/en-us/articles/12426275503377-Enable-captions-and-subtitles-in-embeds-by-default) - If you want captions or subtitles to appear in your embedded player by default, you can do so by adj...

64. [Record better, faster video messages with AI](https://www.loom.com/ai) - Share flawless videos without lifting a finger. Loom AI instantly enhances your video and transforms...


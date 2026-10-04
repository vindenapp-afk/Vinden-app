# Work design alignment

Reviewed 2026-10-03 against `C:\Users\ASUS\Downloads\hatch all\Hatch_07_Work`.

## Implemented

- Discover / My Work / Saved header, supplied icons, selected tabs, All / Following / My Communities scopes, Recommended / Newest / Most vouched sort sheet, search, paging, loading/error/retry states and empty screens. The rocket illustration is cropped from the supplied My Work reference.
- Feed cards with author/avatar, title, verified-only report/score, type/date, description, cover, intents, skills, vouches, comments and views. My Work uses the profile feed; Saved uses the saved-post endpoint and hydrates work details.
- Detail header, web link copying/native sharing, actual verification status, skills/intents/links, content blocks, save rollback/retry, vouch list/paging, removing personal vouches and inline comments/replies/likes/deletion. Failed comment submissions keep their text. Detail visits record a work view.
- Vouch sheet with multiple skills, optional 140-character note, pending/error/rate-limit/success states. Partial retries submit only unfinished skills.
- Five-step upload: source, details, intents with optional explanations, up to five joined communities, and review/publish. Title/summary/skill/date/URL validation; cover and image-block uploads; text, headings, lists, code, links, dividers and block reordering/removal; work type, dates, current/self project, visibility, optional new project/category, draft saving and preview.
- Owner editing through `/work/:id/edit`, preserving cover, media blocks, block metadata, project, contributors, dates and existing links. Published edit-window restrictions are shown; API errors preserve inputs.
- Community sharing for public, published owner work. Partial sharing retries only failed communities. New work pending verification remains on a created-work confirmation instead of creating a duplicate.
- Creator analytics using actual week/month views, recruiter views and trending skill. Per-work performance includes totals, daily bars and skill vouches.
- Development-only sample previews at `/dev/work`: match prompt, premium analytics/recruiter activity/benchmark, reputation/voucher modal and unsupported sources. Reachable from Creator Analytics and explicitly labeled “Design preview · sample data.”

## Verification

Mobile TypeScript check, 83 frontend regression tests (21 files), frontend production build, Expo web export and Android export pass. Android was compiled without an emulator; an Expo Go device run is not claimed.

Browser fixtures passed at 393px, 360px and 1280px. They cover Discover, sort query parameters, search, My Work/Saved empty states, detail, failed save rollback/retry, multi-skill vouch/note, partial success followed by 429 and retry, success sheet, analytics, all upload steps, intent details and exactly one portfolio creation. Additional owner checks cover comments with failed-submit retry, sharing partial retry, failed edit with preserved inputs, retained cover/media/dividers/project/contributors/date/link data, per-work analytics and preview screens. All fixture writes are intercepted.

Screenshots and request logs: `.local/shots/work-alignment/`. Browser scripts: `.local/tools/work-visual.cjs`, `work-owner.cjs`, `work-states.cjs`. Live read-only login/reload/Discover/My Work/Saved passed against the running local API with zero HTTP 401s and zero JavaScript page errors; `.local/shots/work-live.png` and `work-live-checks.json`.

The normal parallel regression run hit existing company/onboarding test timeouts. Running Vitest directly with one worker and a 15-second test timeout passes all 83 tests without changing those tests. Development page loading also required longer startup waits; all three fixture widths completed.

## Reference differences and API limits

Inter remains the approved Graphik substitute. Web screenshots omit native status/safe-area bars. This pass does not certify every element within 3pt; manifest rows remain “restyle” where exact visual acceptance is outstanding.

Work responses expose media IDs without a public URL lookup. Supplied URLs render, and successful uploads cache their CDN URLs for immediate cover/image display in the current session. After a fresh reload, media without a supplied URL uses a title cover or an attachment-unavailable state. No stock reference project artwork is presented as a real user's work.

The feed does not provide project-logo stacks, source URLs, community names, senior-voucher signals, match recommendations or all reference counts. Available author metadata and real counters are shown. Search filters loaded pages; additional pages are available through Load more. My Work inherits the profile feed's visibility/status rules, rather than promising a complete draft inventory.

Source choices use supported portfolio fields: GitHub, Figma, a written case study, document/article URL and YouTube. PDF/Loom/audio options, contributor search and unsupported embed tools are sample previews. The reference's legacy Get Started/Project/Editor/Publish screens are consolidated into the five-step wizard; current contributors and existing projects are retained on edit. Image upload is connected; attachment URLs cannot be resolved from a media ID alone.

Verification is the actual server report, with polling while pending/processing. Selecting communities does not queue an automatic future server share: when verification is pending, the UI explains the gate and links to the created work; the owner can use Share to communities after publication. Sharing also requires Everyone visibility. Published work can be edited within the backend's four-hour window.

The portfolio replace-set API rebuilds intents and resets closed intents to open. The editor warns when this affects an existing work. Premium recruiter identities, subscription/upgrade, peer benchmarks, weekly vouch-growth comparisons, skill matching and seniority metadata have no matching contracts and remain labeled development previews.

The exported `Work/Work/Read/Admin.png` contains job description and Save/Apply controls. It is recorded as an inconsistent reference, not implemented as a portfolio job-application flow.

Backend source is unchanged. Earlier Home, Community and Events edits are preserved.


The final loading/error/retry/cold-start browser check passed. A final render pass at all three widths verified image sizing and Saved → Discover navigation, and confirmed web Share copies the actual app URL. It also checks browser console errors; the media-cache observer warning was corrected and the final pass has no console or JavaScript errors. Latest screenshots replace the earlier feed/empty captures. Both Expo exports and mobile typecheck pass after that correction.

# Hatch — Frontend (Onboarding, Auth, Home, Profile, Company, Messages, Communities, Events, Work & Jobs)

React (JavaScript, no TypeScript) frontend for the "Hatch" mobile app design,
built with [Radix UI Themes](https://www.radix-ui.com/themes) — the same
design system the Figma file itself uses (confirmed via its Variables panel:
accent color = Indigo, gray scale = Slate, matching radius/scaling tokens).
No backend: every screen runs on local mock data and in-memory state.

## What's included

- **Authentication flow**: landing (email entry + Google/Apple buttons),
  email validation, OTP verification, create password (with live rule
  checklist), account-created confirmation, login with password, forgot/reset
  password (OTP + new password), and the error states for each (invalid
  email, wrong OTP, incorrect password, password mismatch).
- **Onboarding flow**: name entry, avatar picker (24 presets + upload from
  device), multi-select role picker (Student / Founder / Working
  Professional / Freelancer — you can pick more than one), a role-specific
  detail form for each role you picked, an interests picker (min. 3 topics),
  a "join communities" step, and the final welcome screen.
- **Home feed + real navigation**: the main feed screen (greeting header,
  search/notifications, an expandable "All ▾" category filter row, mock
  posts with follow toggle, expandable "Read more" text, image, and
  like/comment/repost counts) plus the bottom navigation bar wired up
  with `react-router-dom`.
- **Post-level interactions**: a "+ Add New" bottom sheet (New Post / Add
  Work / Write a Blog / Add Podcast / Host Event / Launch Product — only
  New Post is a real flow, the rest open a labeled placeholder) opens a
  full **New Post composer** — avatar + auto-growing text field, an image
  picker (a small set of stock swatches stand in for a real camera/file
  picker), an "Add location" toggle, and a "Choose Where to Post" sheet
  (Everyone/Connections + a searchable, multi-select "Post to
  Communities" list) — posting prepends the new post to the feed for the
  rest of the session. Tapping any post opens a **full single-post view**
  (untruncated text, full image, back + "..." menu); tapping the comment
  count opens a dedicated **Comments screen** (the original post pinned
  at top, a flat comment thread, a working composer that appends new
  comments and bumps the post's comment count everywhere it's shown).
  The like icon is a full **reaction picker**: a quick tap toggles a
  default 👍 Like, a press-and-hold reveals seven reaction emoji (Like,
  Happy, Excited, Funny, Sad, Shocked, Neutral) matching Figma's reaction
  flow. The post "..." menu (feed card and full view) shows Send/Share/
  Save/Copy Link plus Edit/Delete for your own posts, or Mute/See Less/
  Report/Disconnect for everyone else's — Delete actually removes the
  post from the feed; Edit opens a placeholder (no post-editing flow was
  found as its own frame in Figma).
- **Search** (from Home's search icon): a "Recent" state showing
  previously-viewed posts, and a live-filtering "While Searching" state
  with All/Posts/People/Communities tabs — posts, people, and
  communities all match against the same mock data the rest of the app
  uses, including the Communities screen's join state.
- **Notifications** (from Home's bell icon): a category filter row (All /
  Activities / Connections / Events / Mentions / Updates) and the four
  notification types found in Figma — a community-join card with an
  embedded community preview, a mention/like card with an embedded post
  preview, an event RSVP/reminder card with an embedded event preview,
  and a plain text notification — each with a working "..." menu (mark
  as read, mute, report, delete, etc. — visual actions, not persisted).
- **Communities**: Joined/Discover tabs (Joined tracks whatever you
  joined during onboarding, or later from here — it's shared state), an
  inline search that filters by name and shows a proper empty state, a
  featured badge on the top Discover result, and community cards (cover
  image, description, member/post counts, category tags, "joined by"
  social proof, and a Join/Joined toggle button). Tapping a card opens a
  full **community detail page** — cover, description, member avatar
  stack, and Feed/Events/About tabs. Feed and Events reuse the same post
  and event cards as Home and Events (Design Circle is seeded with real
  posts and events matching Figma's own worked example for this screen);
  About shows created date, visibility, posting access, the member list
  with role badges, and the shared community guidelines — plus a "You
  created this community" admin callout on the one community you're
  seeded as the creator of (Design Circle), demonstrating the Admin vs.
  Member view split Figma shows without building a full moderator
  dashboard. The header's "..." menu opens **Report an Issue** (anyone)
  and **Leave Community** (members, not the creator) — both a shared
  reason-picker bottom sheet (a fixed reason list, "Other" reveals a
  freeform textarea) with a colored submit button; leaving removes you
  and returns to the list, reporting shows a brief inline confirmation.
  The Communities screen's **"+ New"** button opens a full **New
  Community** form — name, up to two category tags, description,
  Public/Private visibility, Everyone/Approved Members/Only Admins
  posting access, and optional guidelines — creating it adds the
  community to the shared list, auto-joins and admin-badges you, and
  opens its (empty) detail page. Joining a community you weren't already
  in also surfaces the AI-layer **join toast** ("Welcome to {name}! Works
  shared here now appear in your feed."), and the detail page picked up
  a fourth **Shared Work** tab — the Work section's posts that reference
  this community, sortable by Most Vouched/Most Recent — alongside a
  **Members** screen (tap the member row) that blends each person's
  community role with their top peer-verified skill from Work ("Vouched
  by N peers", with a Senior badge for admins/moderators) and a
  follow toggle. For the community you created (Design Circle, seeded as
  yours), the header gains a blue quick-actions button and the "..."
  menu and About tab both gain a **Moderator Panel** entry — a full
  admin dashboard with a Moderator tab (reported posts you can actually
  remove from the feed, reported comments/flagged users you can dismiss
  from the queue, an Auto-Add Moderators toggle, a role-badged member
  preview, and an Invite sheet) and an Analyst tab (member/engagement/
  event stat cards, simple bar-style Member Growth and Weekly Engagement
  charts, Top Posts, and Top Contributors). The Moderator tab's "View
  All" on Roles opens a dedicated **Role Management** screen — search,
  a per-member role dropdown (Admin/Moderator/Analyst/Member), and a
  "Save Roles" button that writes the change back into the shared
  community data, so it's reflected everywhere else that member's role
  is shown. Only the community's actual creator can reach the Moderator
  Panel or Role Management screens — anyone else is turned back with a
  plain access message.
- **Events**: a Discover/My Events header, filter pills (All / Live /
  Upcoming / Past / Saved), horizontally-scrolling "Hatch Events" and
  "Community Events" rows of poster cards, a "View All" screen per section
  with full-width cards and an "Attending" state, and a full event detail
  page — hero poster, date/time/location, attendee count, host line,
  about text, a details table, a featured guest card, the event
  guidelines list, and an RSVP/Withdraw toggle. The header's new filter
  icon opens the dedicated **Filter** sheet from Figma — a searchable
  checklist of communities (simplified to this one dimension; the small
  "Filter by" category tabs in the mockup weren't legible enough to
  reproduce exactly) — applying it swaps Discover's two rows for a single
  "Results" list, or Figma's "No Filters" empty state (illustration,
  "No events found with the current filters", a Clear Filters button, and
  a Recommended Events fallback) when nothing matches.
- **Work**: the portfolio/case-study feed people use to "show their
  work" and collect peer vouches. A Discover/My Work/Saved header, source
  filter pills (All / Following / My Communities / Recommended — matching
  Figma's "Discover — AI Layer" frame) that now really filter the Discover
  list — Following checks who you've followed from a work detail page,
  My Communities checks the communities you've actually joined, and
  Recommended surfaces other people's work sharing a tag with work you've
  published yourself — plus a cold-start empty state ("Let's find work
  that matches your skills" for Recommended, and its own copy for
  Following/My Communities) whenever a filter has nothing to show yet,
  which for a fresh profile with nothing posted and no communities
  joined is the default experience for those three filters. Work post
  cards (verification score, category, tags, an "open to
  opportunities"-style status, vouch/comment/view/repost counts, and
  community affiliations) now have a working per-card **Vouch** button —
  tapping it opens the same Vouch Flow sheet used on the detail page,
  without leaving the feed. A full work detail page has a follow button
  (now shared, session-wide state — following someone from their work
  is what makes the Discover feed's Following filter show anything),
  skill-vouch progress bars, a threaded comments section with a
  (visual-only) comment composer, and cold-start empty states for the My
  Work and Saved tabs. The floating "+ Add Work" action (and the My Work
  tab's own button) open a real, full **5-step Add Work wizard**
  matching Figma's Upload Flow: **Source** (GitHub / Figma / PDF-File /
  URL / Loom-Video, each with its own verification blurb), **Details**
  (title, description, and AI-extracted skill chips seeded from the
  chosen source — add/remove freely — plus a date), **Intent**
  (multi-select "what do you want next" — Just showcasing / Need
  collaborators / Open to opportunities / Looking for feedback / beta
  testers / investors / to hire — picking "Need collaborators" reveals
  an inline "Who are you looking for?" detail field, matching Figma's
  detail-reveal frame), **Communities** (a "suggested for this work" list
  matched against the app's real communities by skill/tag overlap, plus
  a searchable full list, or "Just publish to my profile" to skip), and
  **Review & Publish** (a live preview card with a "Will verify after
  publish" badge, the chosen intent badge, skill tags, and community
  chips). Publishing adds the work to the shared feed immediately with
  that pending-verification badge, then — simulating Hatch's AI
  authorship/scoring pass — flips it to a real "Verified · score N"
  badge a couple of seconds later. Tapping "Vouch" on a work's detail
  page opens the real **Vouch Flow**: pick the skill(s) the work
  demonstrates (from its tags), an optional 140-character note, Submit →
  a brief "Submitting…" state → a success screen ("Thanks — your vouch
  helps recruiters find real talent") — the vouch count and skill-vouch
  bars update live, and a note you add surfaces as a real comment on the
  post (matching how the seeded mock data already showed named vouches
  as comments). Vouch three times in a session and Hatch nudges you with
  the soft "vouches from you carry more weight when they're intentional"
  rate-limit toast from Figma.
- The bottom tab bar has **five** tabs — Home, Community, Events, Work,
  and Jobs — confirmed by inspecting the nav bar rendered on the Work
  and Home frames in Figma. All five are now fully built.
- **Jobs**: a first-run empty state (role, work preference, and job type
  inputs, "Seek Jobs" to unlock the feed), then a Discover/Saved/Applied
  header with a preferences summary banner (edit via a pencil icon), job
  cards (company header with logo/tagline/size/tags, then a nested role
  card with location/work mode/salary, a live status line, posted date,
  and Save/View Job actions), a full Job Preferences form (resume row,
  role/location/salary range, and chip-multiselects for job type, work
  preference, skills — with its own inline search — markets, experience,
  company size, and investment stage, plus two culture checkboxes), and a
  full Job Detail page (company header, key-value details table, skills,
  a hiring-contact row with connect/more actions, "About The Job"
  sections, key responsibilities, requirements, what-we-offer, and a
  bottom Save/Apply bar that flips to an "Applied" badge once you apply).
  Saved and applied state persist in the shared profile object for the
  session, same pattern as Communities' join state.
- **Profile** (from Home's avatar): your own profile — cover photo, avatar,
  name with crown/campus-rep/verified badges, connections row, and
  Activities/About/Work/Posts tabs (Activities is a feed of "you joined /
  liked / commented on" entries with embedded post or community previews;
  About has expandable bio, experience, education, skills, and social
  links; Work and Posts reuse the Work and Home feed cards, with empty
  states and "+ Add Work"/"+ New Post" affordances). Tapping into someone
  else's profile (a search result, or "Message" from a chat) drops the
  Activities tab and the edit pencils, and swaps the header's gear icon
  for a "..." menu (Message / Connect-or-Disconnect / Share / Copy Link /
  Mute / Report) — Connect/Disconnect toggles local state so the menu
  updates live. On your own profile, the Work tab also shows the
  Analytics & Profile (AI Layer) **Reputation** view from Figma: a
  "Skills — peer verified" list aggregated live from your own work's
  skill-vouches (progress bar, vouch count, a "senior" badge when a
  senior peer vouched) — tapping a skill opens the **Vouchers modal**
  (who vouched, with their note and a senior badge) — plus a
  "Demonstrated skills" row for tags your work carries that haven't
  collected a vouch yet, and an **Analytics** button opening a full
  **Creator Analytics** dashboard: a loading skeleton, an empty state
  if you haven't published anything, or (once you have) a free-tier
  dashboard — portfolio views/vouches-gained stat cards with week-over-
  week deltas, a trending-skill callout, per-work performance, and the
  freemium paywall pattern from Figma: recruiter activity and the peer
  benchmark chart render blurred behind a "🔒 Upgrade"/"🔒 Unlock
  benchmarks" pill (tapping it just shows this is a preview — there's no
  real payment flow). A dedicated **Edit Profile** screen covers name, bio,
  location, and social links — all four now genuinely save (bio/location/
  socialLinks are read from and written back to the shared `profile`
  object, the same one `firstName` already used) and show up immediately
  on the profile's own About tab, including the social links themselves
  as tappable-looking text rather than just static icons — with
  Experience, Education, and Skills each reading from state lifted into
  `App.jsx` (`profileExperience`/`profileEducation`/`profileSkills`) so
  those edits show up immediately too. Its "+" and pencil icons open three dedicated
  screens matching Figma: **Edit Experience** and **Edit Education**
  (shared add/edit forms — an index in the route tells the screen which
  entry it's editing, or that it's adding a new one; each has a "remove
  entry" affordance beyond what Figma shows, since a working edit form
  needs a way to delete too) and **Edit Skills** (the shared read-only
  profile header plus a searchable toggle-chip grid, replacing the old
  free-text add/remove field). **Settings** (from the profile gear icon)
  now wires up eleven of its twelve destinations to real screens: **Profile**
  (First Name/Last Name/Pronounce as — a separate, simpler screen from the
  full Edit Profile form, matching Figma's own split), **Account** (email,
  phone, language, time zone, deactivate), **Privacy & Visibility**
  (profile/activity/contact-info visibility selects, blocked-accounts list
  with Unblock), **Notifications** (seven toggle sections, each with a
  master switch plus per-item switches), **Integrations** (Connect/
  Disconnect for LinkedIn/GitHub/Figma), **Communities & Feed** (journey
  point, interests, and a feed-algorithm toggle section), **Security &
  Access** (change password and 2FA with a transient "Sent Request"
  state, active-session list with Log Out), **Campus Representative**
  (an application form with a success confirmation), **Data & Legal**
  (Terms of Service/Privacy Policy/Community Guidelines rows, each opening
  its own labeled placeholder page since the actual legal copy isn't part
  of a frontend build, a data-export request, a two-step
  delete-account confirmation, and a "Reset Demo Data" action that clears
  this build's saved state — see "Run it" above), and **Billing & Payments** (payment method, Hatch Pro
  subscription with Downgrade/Upgrade, invoice list with Download). Only
  **Advanced** still opens the generic "coming soon" placeholder, since
  Figma itself shows that frame as "Not Decided yet." None of these screens
  call a real API — every toggle, select, and button updates local
  component state only.
- **Company** (from a job listing's company row): Overview/People/Jobs/
  Culture tabs — Overview stacks Highlights, Posts, Blogs, a Community
  preview, and an Events preview; People shows a "People You May Know"
  list; Jobs pulls that company's real open roles from the Jobs section;
  Culture has an about paragraph, a culture photo, website, social links,
  and locations. Netskope carries the full rich Overview content matching
  Figma's worked example; the four companies linked from Jobs (Lumina AI,
  GrowthHive, Instabase, Fictiv) get a lighter but fully real profile
  driven by their existing job-listing data.
- **Company — employer side** (Netskope only, via the header's dashboard
  icon — this account manages that one company): a **Job Panel** listing
  every posted role (All/Active/In Draft/Closed tabs, status badges,
  Save/View Job for live roles, Delete/Edit Job for drafts) with a `+` to
  post a new role; **Job View** for a single role (live-computed Shortlisted/
  In Review/Rejected counts, a status dropdown, and Review/Interviews
  actions); a searchable **Applicants** list; **Applicant Detail** (AI match
  score with a four-part breakdown, skills, portfolio, experience,
  education, and mutually-exclusive Shortlist/Reject actions) that can
  open **Schedule Interview** (a bottom-sheet date/time form, reusable for
  both a first request and a Reschedule); and an **Interviews** screen
  (Upcoming/Completed/Cancelled tabs with live counts). The **New Job**
  form (one comprehensive screen, matching Figma) covers role, employment
  type, work mode, location, salary range, visa sponsorship, skills,
  hiring contact, and description, and doubles as the Edit Job screen.
  Two new entry points surface this: the company profile's header gains a
  dashboard icon when `company.isOwner` is set (only Netskope has it), and
  the Jobs screen's Discover tab gets a small "Hiring? Post a job" link
  that leads into **Create a Company** — an intro screen ("Start Small,
  Dream Big") followed by a long form (name, description, industry,
  size, type, website, locations, admins, benefits, employee preview) that
  ends in a mocked success screen, since there's no company-list screen
  elsewhere in the app for a newly created company to actually appear in.
- **Messages** (from Home's envelope icon): an inbox list (unread-count
  badges, a read-receipt checkmark, and a muted community thread showing
  a member count instead of an unread badge) with an inline search that
  filters by name, and a conversation thread screen — chat bubbles
  (sent/received, grouped sender names for the one group thread), a
  working composer that appends new messages to the thread, and a header
  "..." menu (Mute/Report/Block, still visual-only). The mic and video
  icons now open a real (if simple) full-screen call overlay — avatar,
  name, "Calling…"/"Video calling…", and a red end-call button — rather
  than sitting there inert; the paperclip opens a bottom sheet of stock
  images (the same stand-in picker the Home composer uses) and sending
  one drops it into the thread as an image bubble; and every bubble now
  has a small reply icon that quotes that message above the composer —
  sending while a reply is active carries the quoted sender/text into the
  new bubble, standing in for Figma's swipe-to-reply gesture since a
  reliable swipe isn't practical to build without a real touch surface.

## Try it

There's a working mock account wired in for the login path:

- Email: `jizan@hatch.com`
- Password: `Password123!`

Any other email address goes through the sign-up path instead. OTP screens
accept `123456` (shown on-screen as a hint since there's no real backend to
send one).

## Run it

```bash
npm install
npm run dev
```

Open the printed local URL. The app is mobile-width by design — on a
desktop browser it renders inside a phone-shaped frame; on an actual phone
it fills the screen.

`npm run build` produces a static production build in `dist/`. Every
screen is code-split by route (`React.lazy` + `Suspense` in `App.jsx`), so
the initial bundle only ships what's needed to render the first screen —
the rest of the app downloads a chunk at a time as you navigate, which
took the main JS bundle from ~822KB down to ~304KB (gzipped: ~224KB down
to ~98KB).

## Scope & known limitations

This pass covered **Onboarding**, **Authentication**, the **Home feed +
navigation shell** (including **Search**, **Notifications**, and the
post composer/detail/comments/reactions flow), **Communities** (list,
join/search, community detail with Feed/Shared Work/Events/About,
leave/report, new-community creation, and the full moderator/analytics/
role-management admin layer), **Events** (Discover, View All, event
detail, and the dedicated Filter sheet), **Work** (Discover feed, work
detail, the Upload/Vouch flows, and Creator Analytics), **Jobs** (empty
state, Discover/Saved/Applied, preferences, and job detail), and
**Profile / Company / Messages** — all five bottom-nav tabs, plus the
three Home screens that sit behind them, are now built end to end.

A final QA pass closed the round out: every route in the app (63 in
total, including dynamic routes like a job detail page or an applicant's
profile, and the unknown-route fallback) was crawled end to end and
rendered with zero render crashes and zero console errors. That pass also
caught and fixed two genuine dead-end buttons left over from earlier
work — the work feed card's and Creator Analytics' "..." menus opened
nothing at all; both now open real (if simple and decorative) dropdown
menus, matching the pattern already used everywhere else in the app.
Settings > Billing's "Update" text next to the mocked card is left
intentionally inert rather than wired to a fake card-entry form, since
building a convincing fake-payment UI is out of scope for a design-only
frontend regardless of how the rest of the screen is mocked.

A follow-up pass then did two more things. First, performance: every
screen is now code-split by route (see "Run it" above), which took the
initial JS bundle from ~822KB down to ~304KB. Second, several more
dead-feeling spots got wired up to real (if still frontend-only)
behavior: the Jobs header's search icon now actually filters the job
list by title or company; a job's Hiring Contact "Connect" button
toggles a real connected state and its "..." menu opens with Message/
Report; the Job Preferences resume row opens a real file picker and
shows whatever file you pick (still no upload — nothing to send it to);
Notifications' "Mark as read" and "Delete" menu items now really mark
a notification read (dimming it) or remove it from the list; and a
conversation's header "..." menu can really mute (a small "Muted" label
appears next to the contact's name) or block (blocking swaps the
composer for an "Unblock to send messages" banner and hides the video-
call icon) for the session. Report actions across the app remain
visual-only, consistent with how Report already worked everywhere else.

A third pass added the one thing that made the "no backend" nature of
the build actually noticeable in daily use: every reload used to wipe
the app back to its seeded mock data. All of the app's shared state
(profile, posts, communities, work posts, messages, employer data, and
so on) now mirrors to `localStorage` via a small `usePersistedState`
hook (`src/hooks/usePersistedState.js`) — so a refresh, or closing and
reopening the tab, picks up right where you left off, including staying
logged in past onboarding. The one thing that intentionally does *not*
persist is Work's vouch rate-limit counter, since it's meant to model
"vouches in this sitting" the way a real session would. Since there's
no real account to delete data from, Settings > Data & Legal gained a
"Reset Demo Data" action that clears everything this build has saved
and reloads to a clean slate — a dev/demo affordance with no equivalent
Figma frame, added only because persistence made it genuinely useful to
have an escape hatch. The same pass also closed a few more documented
gaps: the post composer's Aa/link/document/AI-sparkle toolbar icons now
show a brief "isn't available in this preview" toast instead of doing
nothing, and "Post to Communities" now really cross-posts — a post
shared to a community shows up in that community's own Feed tab
alongside whatever Figma's worked example seeded there, by checking a
real `communityIds` list on the post rather than just labeling it.

A fourth pass covered accessibility, none of which changes how anything
looks or matches Figma — it's semantics, keyboard support, and focus
behavior underneath the same visuals. The biggest gap: the app uses a
shared `.tap-target` class on roughly 100 custom clickable rows/icons
across ~50 files (card titles, filter chips, sheet rows) instead of
real `<button>`/`<a>` elements, none of which a keyboard or
screen-reader user could previously reach at all. Rather than rewrite
every call site, `src/a11y/tapTargetSupport.js` retrofits the missing
behavior once, at runtime: any `.tap-target` element gets a tab stop
and an accessible role if it doesn't already have one, and Enter/Space
triggers the same click a mouse would — with a keyboard-only focus ring
added in `index.css` (invisible on mouse/touch, via `:focus-visible`).
Filter/selection chips (`Chip.jsx`, used everywhere from job type to
skills to industries) now expose their selected state via
`aria-pressed`. `BottomSheet` — the shared primitive behind the "+ Add
New" menu, Vouch, Invite, Filter, and every other sheet in the app — is
now a real dialog: `role="dialog"` + `aria-modal`, closes on Escape,
moves focus in when it opens, traps Tab within it, and restores focus
to whatever opened it on close. The Home feed's press-and-hold reaction
picker (a gesture with no keyboard equivalent) now falls back to the
same behavior a quick tap gives — toggling the default Like — for
Enter/Space activation, so a keyboard user isn't locked out of
reacting entirely; the full emoji picker itself stays pointer-only,
same as the underlying gesture. All of this was verified with real
keyboard-only interaction tests (tab to an element, press Enter/Space,
confirm the same state change a click produces — including confirming
a real mouse click still fires exactly once, not twice), not just
inspecting markup. Radix Themes' own components (buttons, switches,
checkboxes, dropdown menus, selects) already ship proper keyboard and
ARIA support out of the box and weren't touched. Not covered this pass:
a full color-contrast audit and an axe/Lighthouse-style automated
accessibility scan — both landed in the fifth pass below.

A fifth pass ran an automated scan (`@axe-core/playwright`) across every
route type in the app and fixed everything it found that could be fixed
without touching the visual design. Every screen now sits inside a real
`<main>` landmark (added once, in the shared `PhoneShell`), and the
decorative phone-frame chrome around it — the mock status bar and the
home-indicator bar — is marked `aria-hidden` instead of reading as
unlabeled content; the bottom tab bar is a real `navigation` landmark.
Screens with no visible on-page title (the Home feed, a conversation,
the post composer, Comments, Work, Community, and a couple of others)
picked up a level-one heading — visible where the screen already had a
title element, `VisuallyHidden` where it didn't — since screen readers
use that to orient a page and several had none at all. The tap-target
keyboard retrofit from the fourth pass had introduced its own violation:
giving every `.tap-target` a `role="button"` also caught the ones that
wrap other real interactive controls (a whole `PostCard` is one big
tap-target that also contains a Follow button, a "..." menu, and its own
reaction picker), and ARIA disallows nesting interactive roles.
`tapTargetSupport.js` now checks for exactly that and skips the role
(keeping the tab stop and Enter/Space behavior, since that part was
never the problem) wherever it finds one. A handful of icon-only tap
targets that opened something but announced no name — a work post's
cover image, a community's cover image, a couple of composer image
swatches — got `aria-label`s. And every form field the scan could reach
that had a visible label sitting next to it but no programmatic one (a
`<Text>` above a `TextField`, with nothing tying the two together) now
carries a matching `aria-label`, across profile editing, job
preferences, job posting, interview scheduling, new-community creation,
and the account/privacy settings selects and switches. Two categories
were flagged rather than fixed unilaterally, since both are only
fixable by changing an actual color, not a markup fix: contrast on the
colored avatar-initial circles (2.14–4.28:1 against white text,
depending on the color) and Radix's own default "soft" badge tokens
(3.98–4.28:1, just under the 4.5:1 line). Both were resolved in the
sixth pass below, once asked. One color did change straight away in
this pass: the inactive/unselected label on every tab row (Work's
Discover/My Work/Saved, Jobs' tabs, Community's Joined/Discover, and so
on) was `var(--gray-8)`, which is 1.9:1 against white — comfortably
failing. It's now `var(--gray-11)` (5.4:1), a shade that reads as "the
same muted inactive gray, just dark enough to actually read," not a
palette change.

A sixth pass closed out the two contrast gaps the fifth pass had
flagged rather than fixed, once asked which direction to take: the
colored avatar-initial circles (used for people without a profile
photo — recruiter activity, hiring contacts, admin/employee pickers,
and so on) got darkened rather than switching their initials to dark
text, and Radix's default "soft" badge/tag text got bumped one step
darker rather than left alone. The avatar palette was darkened
programmatically (by HSL lightness, preserving each color's hue and
saturation) to roughly 5:1 against white — a safety margin above the
4.5:1 minimum rather than the bare threshold, so it holds up across
font-weight and rendering differences — and applied everywhere an
avatar color shows up as mock data (`src/data/*.js`) plus the two
component-local candidate lists that duplicate a couple of those same
entries (`NewJobScreen.jsx`'s hiring contacts, `CreateCompanyFormScreen.jsx`'s
admin/employee previews). The badge fix is one small CSS override in
`index.css`: Radix's "soft" variant normally colors its text with
`--{color}-a11`, and switching to `--{color}-12` — the very step Radix
itself already uses when a "soft" component sets `highContrast` — is
the same color, one notch darker, applied for all 26 accent colors
Radix ships (not just the two or three currently visible in mock data,
since which colors actually render depends on that data). A full
re-scan after both changes came back with a single remaining
violation sitewide: the solid-variant green "Interviews" button's white
text sits at 3.15:1, which is a different Radix variant (`solid`, not
`soft`) that wasn't part of either decision above, so it was left as its
own separately-flaggable item rather than folded in.

A seventh pass closed that last item, once asked which way to take it:
rather than darkening the green itself, the two solid-green buttons in
the app (Job View's "Interviews" and the auth flow's "Let's Get
Started") now set their own text to `var(--gray-12)` instead of Radix's
default white, which measures 5.16:1 against Radix's `--green-9`
(#30a46c) — comfortably over the 4.5:1 line. `AccountCreatedStep`'s
button got the same fix alongside the one the scan actually flagged,
since it's the identical component/color/variant combination and would
carry the same defect; it just hadn't been reachable by the axe crawl,
which only walks routes inside the app's `BrowserRouter` and not the
auth wizard that renders before it.

The same pass added the project's first automated tests, so a change
elsewhere can't silently break auth, posting, reactions, job applying,
or the localStorage persistence layer without a test failing to say so.
The stack is Vitest + React Testing Library + jsdom (`vitest.config.js`,
`src/test/setup.js` for jsdom polyfills Radix's components lean on —
`matchMedia`, `ResizeObserver`, pointer capture — and `src/test/test-utils.jsx`
for a `renderWithProviders` helper that wraps a screen in the same
`<Theme>` + Router context it actually runs inside). `npm test` runs the
suite once; `npm run test:watch` reruns on change. `TESTING.md` covers
what's tested, what isn't, and why — read that first for the full
picture; this paragraph and the ninth-pass note below just summarize
what was added and when. The suite (82 tests across 16 files) covers:
`usePersistedState` itself (seeding, mirroring
writes, rehydrating a second hook instance from what a first one stored,
and failing gracefully when storage is corrupt, throws on read, or
throws on write); the full `AuthFlow` state machine for both the login
path against the mocked account and the sign-up path through OTP and
password creation, plus their wrong-password/wrong-code branches; the
full `OnboardingFlow` wizard end to end (name → avatar → role → role
details → interests → communities → done), including each step's own
gating rule (name needs both fields, avatar needs a pick, interests
needs 3+) and that role-detail and the communities step are never
gated; `ReactionPicker`, specifically the quirk its own code calls out —
a real pointer click and a keyboard-dispatched click both need to
toggle the reaction exactly once, never twice; the post composer,
including that blank/whitespace-only text can't be posted and that a
real submission prepends the right shape of post without disturbing the
existing feed; `CommunitiesScreen`'s join/leave flow and its Joined/
Discover tab filtering, including the search box narrowing the Discover
list by name; `ToggleSection` (the shared master-switch + per-item
pattern behind every Notifications group and the Feed Algorithm block),
covering both toggle directions and that the master switch re-derives
itself from the individual items rather than being tracked separately;
and applying to and saving a job from `JobDetailScreen`, including the
not-found state for a bad job id. Screens whose behavior depends on
route params (`JobDetailScreen`) needed a real matched `<Route>` in the
test rather than just a bare Router wrapper, since `useParams` returns
nothing without one.

A ninth pass widened that coverage into the two biggest surfaces still
untested: messaging and the employer side. `ConversationScreen` now
covers sending by button and by Enter, that a blank/whitespace draft
never sends, the reply-preview flow end to end (reply → banner appears
→ send → banner clears), and the header's Mute/Block menu — including
that blocking swaps the whole composer for an "Unblock to send
messages" banner rather than just disabling it. `JobDashboardScreen`
covers the four status-tab filters (including that "In Draft" correctly
folds in the "paused" job, since both share `status: 'draft'` even
though their label text differs), the empty-tab message, deleting a
draft job removing only that job, and that both "View Job" and the
header's "+" actually navigate — which needed real sibling `<Route>`s
stubbed with marker text, the same pattern `JobDetailScreen` established,
since navigation isn't observable through the screen's own props.

The same pass also ran a design-system consistency audit — a review of
the code itself for token/spacing/naming drift, distinct from the
earlier visual critique of the rendered screens. One finding was acted
on immediately since it was a pure, zero-visual-risk cleanup: `'#1C2024'`
was hardcoded as a "dark toast" background in five places
(`RateLimitToast.jsx`, `PostComposerScreen.jsx`, `WorkAnalyticsScreen.jsx`
×2, `CommunityDetailScreen.jsx`) and is, byte-for-byte, this app's
`grayColor="slate"` theme's `var(--gray-12)` (confirmed against
`--slate-12: #1c2024` in Radix's own stylesheet) — now all five just
reference the token. The rest of the audit's findings (a few repeated
"magic number" spacing/radius values worth a shared constant, `Chip`'s
`onClick` prop being the one card-like component that doesn't follow
the app's `onToggle<Noun>` naming convention its siblings use, and a
couple of components — `ToggleSection`, `NotificationCard` — with real
completeness gaps rather than just style drift) are left as documented
recommendations rather than changed unilaterally, since each involves a
judgment call or touches enough call sites to carry real regression
risk for a "lightweight, easy to extend" build.

An eighth pass followed up on a structured design critique of the built
app (first impression, hierarchy, consistency, usability — separate
from the earlier Figma-matching and accessibility passes). Most of it
came back clean; the one real finding was Community's Joined tab: with
only one or two communities joined, the list ends a few hundred pixels
down and leaves the rest of the screen blank, reading like the page
hasn't finished loading rather than "you're caught up." There's no
Figma frame for this state, so the fix is an original, minimal addition
in the app's own visual language rather than a build of something from
the design file: a "More to discover" strip appears beneath the joined
list whenever fewer than three communities are joined, showing up to
three not-yet-joined communities as compact rows (small cover swatch,
name, member count, a one-tap "Join" button) with a "See all" link into
Discover. It's deliberately not another full `CommunityCard` — a
smaller, visually distinct row reads as "here's more," not as a
continuation of what's already joined, mirroring the "People You May
Know" pattern Company profiles already use for the same kind of
lightweight suggestion. It disappears once three or more communities
are joined, since by then the list itself fills the space.

A tenth pass ran a security/correctness review and a broader tech-debt
audit over the whole codebase, then set up CI. The security review came
back clean on the categories that matter most for a build like this —
no XSS, no unsafe redirects, no hardcoded secrets, and the `getXById`-style
lookups all guard against a missing id rather than assuming one — with an
overall verdict of "solid for a demo/mock build." Two real bugs turned up
and were fixed. First, `PostComposerScreen`'s `handlePost` called
`setPosts([newPost, ...posts])` against the `posts` prop directly rather
than the functional-updater form (`setPosts((prev) => [newPost, ...prev])`)
every other screen that touches posts already uses — a stale-closure bug
that could silently drop a post if `posts` changed elsewhere between
renders. It's now consistent with the rest of the codebase, and the
`posts` prop (no longer read) was dropped from the component's signature.
Second, and more visible: `AvatarStep`'s photo upload called
`URL.createObjectURL(file)` and stored that `blob:` URL straight into the
persisted profile — but a `blob:` URL is revoked by the browser the moment
the tab that created it unloads, so a real uploaded avatar rendered fine
right up until the next reload, then silently went blank. It now reads the
file with `FileReader`/`readAsDataURL` and stores a `data:` URL instead,
which round-trips through `localStorage` correctly; a regression test
covers the upload path end to end through the onboarding wizard. (Worth
knowing if this pattern gets reused for other uploads: `data:` URLs are
plain text, so they cost real space in `localStorage`'s ~5MB-per-origin
budget — fine for a small profile photo, worth watching for anything
larger.) The tech-debt audit's most useful finding was a test-coverage gap
TESTING.md itself didn't call out: `ProfileScreen`, `WorkAnalyticsScreen`,
and `JobPreferencesScreen` aren't mentioned there at all, and
`CreateCompanyFormScreen` — the single most complex screen in the app at
17 `useState` calls — isn't flagged for that complexity either. It also
confirmed two dead exports (`CAREER_GOALS`, `PROJECT_PREFERENCES` in
`mockData.js`) and one dead function (`getCommunityById`), duplicated
filter/search logic across four screens that could collapse into one
`useTabAndSearch` hook, and — reassuringly — that prop-drilling and file
organization are both fine as-is. A follow-up full pass of the security
review (this time read start to finish rather than summarized) turned up
two narrower, low-probability robustness gaps, left as recommendations
rather than fixed outright since each needs a small design call:
`EditExperienceScreen`/`EditEducationScreen` trust a `:index` route param
as a live array index with no bounds check, so a stale deep link to an
already-deleted entry silently shows a blank form instead of erroring or
redirecting; and `JobDetailScreen`/`JobsScreen` build their next
`savedJobIds`/`appliedJobIds` array from a render-time variable rather
than from the updater's own previous state, which is only a real problem
if two toggles ever land in the same React batch (not reachable from a
single click, so more a "don't copy this pattern" note than a live bug).
None of these were changed unilaterally; they're left as recommendations,
the same call made with the design-system audit's remaining findings in
the ninth pass. Finally, a GitHub Actions workflow
(`.github/workflows/ci.yml`) now runs lint, the full test suite, and a
production build on every push to `main` and every pull request.

An eleventh pass acted on three of the tenth pass's own open items,
picked because they were now well enough understood to fix confidently
rather than needing a fresh judgment call. First, the two robustness gaps
flagged as recommendations: `EditExperienceScreen`/`EditEducationScreen`
now treat a stale `:index` (pointing at an already-deleted entry) the same
as no index at all, falling through to the existing "Add" flow instead of
showing a blank "Edit" form that silently no-ops on save; and
`JobDetailScreen`/`JobsScreen`'s save/apply toggles now derive their next
`savedJobIds`/`appliedJobIds` from the setter's own previous state rather
than a render-time variable, closing the same-batch edge case rather than
just documenting it. Second, the tech-debt cleanup: `CAREER_GOALS` and
`PROJECT_PREFERENCES` turned out not to be truly dead — `roleForms.js` had
copy-pasted the same option lists inline instead of importing them, so
those two exports are now referenced from there instead of duplicated;
`getCommunityById` (genuinely unused) was deleted; and the search-open/
query/close state duplicated nearly verbatim across `JobsScreen`,
`CommunitiesScreen`, and `MessagesScreen` is now one shared
`useSearchToggle` hook. Third, test coverage: `NewJobScreen`,
`ApplicantsListScreen`, and `ApplicantDetailScreen` close out the employer
flow (posting/editing a job, listing applicants, shortlisting/rejecting a
candidate); `DataLegalSettingsScreen`'s two destructive actions (Reset
Demo Data, Delete Account) are covered, including that both require a
second confirming tap; and `CreateCompanyFormScreen` — flagged by the
tech-debt audit as the app's most complex screen (17 `useState` calls) and
previously its most complex untested one — now has its own test file too.
One of the new tests (an upload through `AvatarStep`, since its `FileReader`
read completes asynchronously) turned out flaky under the full suite's
load until it was rewritten to poll for the resulting state with
`waitFor(...)` rather than assume `findByRole` alone would catch it — see
`TESTING.md`'s conventions section for that and two other patterns this
pass introduced (a route-*state* parameterized screen, and a screen with
its own `setTimeout`).

Within Profile specifically: Settings now has eleven of twelve
destinations wired to real screens — only **Advanced** still opens a
labeled placeholder, matching Figma's own "Not Decided yet" frame for
that section. Settings > **Company** deliberately keeps deep-linking to
the existing Netskope company profile rather than building Figma's
separate "companies you manage/follow" list screen — with only one
employer account in this build, that single deep link and the profile's
own dashboard icon cover the same ground. Edit Profile's Experience/Education forms carry a couple of
pragmatic additions beyond Figma: a "remove this entry" action (a working
editor needs a delete path), and — since the existing data model already
combined "degree type" and "field of study" into one `degree` string, and
"location" and "work mode" into one `location` string — the forms split
those into separate fields for editing and re-join them on save, so
every other screen that reads those fields keeps working unchanged.
Education's new Location and Program Type fields are captured on save but
not yet surfaced on the About tab, since that display was already shipped
and reworking it wasn't part of this round. Edit Profile's Bio field still
maps to Figma's separate, longer "About Me" field rather than the shorter
"Bio" field shown alongside it — a carry-over from the original Edit
Profile pass, left as-is to avoid disturbing already-shipped behavior.
The Work/Posts tabs' "Add Work"/"New Post" buttons are real, working
flows; only the "Advanced" settings screen and the items above remain
placeholders. Messages' reply-to-message, image attachments, and voice/
video calling are now real (see the Messages bullet above); the header
"..." menu's Mute and Block now really change session state too (see
above) — only Report stays visual-only.

Within Messages specifically: tapping a message's reply icon is the
stand-in for Figma's swipe-to-reply — a real swipe gesture isn't something
a mouse-driven build can exercise reliably, so a tap affordance on every
bubble does the same job. The mic/video icons open a simple, self-authored
full-screen "calling" overlay (avatar, name, an end-call button) rather
than a real call — Figma's own frames show the icons but no call screen
to match pixel-for-pixel, so this is an original, minimal stand-in rather
than an attempt to reproduce something that isn't there. The paperclip's
attachment picker reuses the Home composer's small set of stock-gradient
"photos" for the same reason the composer does: no real camera/file
access in a frontend-only build. None of this — messages, images, calls —
persists past a page reload, same as every other in-memory conversation
state in this build.

Within Company specifically: only Netskope has the full Overview content
(Highlights, Posts, Blogs, a Community preview, an Events preview) that
Figma's single worked example shows — the four companies reachable from
Jobs get a real but lighter profile (about text, culture, jobs, and a
generic "People You May Know" list) driven from their existing job data
rather than bespoke content. On the employer side, only Netskope is
flagged `isOwner` (there's no multi-company-management concept in this
build, matching how the app only has one signed-in account), so the
dashboard icon and its Job Panel/Job View/Applicants/Interviews screens
only ever operate on Netskope's jobs and the shared `APPLICANTS` mock
roster. The Job Panel's posted-time filter chips (7/30/90 Days/All Time)
are cosmetic — the mock jobs don't carry real timestamps to filter by.
Job Dashboard, New Job, and Create a Company reuse the same five mock
applicants (Arjun Verma, Priya Sharma, Kiran Kumar, Rohan Singh, Diya
Patel) across every screen that lists candidates, mirroring how Figma's
own frames reuse this same cast; New Job's Hiring Contact picker adds a
synthetic "(Me)" entry since the signed-in user isn't otherwise part of
that roster. Create a Company's "Create Company" button always succeeds
into a confirmation screen — there's no company-list screen elsewhere in
the app for the new company to actually appear in, so this is a
deliberately mocked happy path rather than a real create flow.

Within Jobs specifically: the resume upload, header search, and hiring-
contact Connect/"..." actions are now real within the app's own local-
state pattern (see above) — there's still no dedicated jobs-search
screen in Figma's Jobs folder, so search here is a pragmatic inline
filter rather than a built frame, and Message from the hiring-contact
menu doesn't deep-link to an actual conversation for contacts that
aren't otherwise seeded into Messages. Only one of the four mock jobs
(Lumina AI's
Senior Frontend Engineer) carries the full multi-section "About The Job"
depth seen in Figma's single worked example; the other three have
shorter but complete about/responsibilities/requirements/offer content
so every job in the feed is fully functional, just not equally verbose.

Within Events specifically: the admin/edit variant of the event detail
page (for an event's own organizer) exists as its own frame in Figma but
wasn't built this pass. The Filter sheet's "Filter by" tabs (beyond
community) were too small to read confidently in the exported frame, so
only the community dimension is real — the All/Live/Upcoming/Past/Saved
pills above it remain the same visual-only filter they were before.

Within Work specifically: the Upload Flow, Vouch Flow, Analytics &
Profile (AI Layer), and Discover's "AI Layer" personalized feed (real
Following/My Communities/Recommended filtering, a per-card Vouch button,
and cold-start empty states) are all now real (see above). Following is
tracked by author name rather than a stable author id, since the mock
work posts don't carry one — fine for this cast of authors, where names
are unique, but not a pattern that would scale to a real backend.
Recommended's "shares a tag with your own published work" heuristic is a
pragmatic stand-in for real ML-driven matching; it's deliberately simple
so the cold-start state (nothing posted yet → nothing to recommend from)
stays honest rather than papered over with fake personalization. The
Vouchers modal fills
in its voucher list from a small illustrative name pool (10 people), so
a skill vouched by more than 10 peers shows a "N more" count that's
slightly short of the header total — a deliberate simplification since
the app doesn't model per-voucher identity for every seeded post.
Recruiter identity/company details and the peer-benchmark numbers on the
Analytics dashboard are mock data (there's no other simulated user
"browsing" in this build to source them from); everything else on that
screen — views, vouches, and per-work stats — is rolled up from your
real posts. The Upload wizard's "Save" button in the header, like
Figma's own draft-save affordance, is decorative.

Within Communities specifically: the moderator dashboard, role
management, invite flow, community analytics, and the "Communities · AI
Layer" additions (Shared Work tab, Members/Reputation tab, join-toast)
are now real — see above. A few things inside that layer are simplified
rather than fully wired: "Remove Comment" and "Remove User" in the
Moderator tab hide the item from that queue for the session (there's no
existing global model for community-scoped comment reports or member
removal to mutate), unlike "Remove Post" which really does delete from
the shared feed; the Invite sheet's "Send Invite" simulates success
after a short delay rather than creating a pending-invite record someone
else could approve; and the Analyst tab's churn rate and average
attendance are illustrative filler blended with real member/post/event
counts, the same "derive from real data plus a little dressing" pattern
used for Work's Analytics dashboard. Auto-Add Moderators is a
non-persisting toggle (there's no activity-scoring model behind it to
act on). New Community creation itself still covers the core fields only
— profile icon upload wasn't part of the form. Separately, Figma also
has a "Hatch Pro" paywall screen gating community creation and the
moderator/analytics/events/guidelines/invite-via-DM features behind an
upgrade — it wasn't built here, deliberately: the app's "+ New Community"
flow and (as of this pass) its admin tools already shipped as free
features in earlier passes, and retrofitting a paywall in front of them
now would take away functionality rather than add it, which felt like
the wrong call to make unilaterally.

Within the new post-level interactions specifically: the composer's Aa
(text formatting), link, document, and AI-sparkle toolbar icons now
surface a brief "isn't available in this preview" toast rather than
doing nothing — only the image/camera icons do something further, via
the stock-swatch picker; "Post to Communities" really does cross-post
now (see above); comments only support one flat level (no threaded
replies, matching the "Reply" affordance being visual-only). Reactions,
comments, newly-created posts, and everything else in the app's shared
state now survive a page reload via the `localStorage`-backed
persistence described above — there's still no backend, so this is
still all client-side, but it no longer resets on every refresh.

Also out of scope, even within the earlier sections: the Search screen's
date-range "Filter Notifications"-style options and voice-search mic.
The Notifications "..." menu's Mark as read and Delete items are real
now (see above); the rest of that menu (the two "Turn off
notifications..." items and Mute/Report) stays visual-only.

The Figma MCP integration (which exports pixel-exact specs and image
assets straight from the file) kept hitting its daily rate limit on the
connected Starter plan (it resets to only one or two free calls at a time),
so a few purely decorative assets are close approximations rather than
exact exports:

- The brand mark (gradient logo) and the "Welcome to Your New Beginning"
  illustration are recreated in the same palette/composition, not pixel
  exports.
- Preset avatars and feed post avatars use a generic person-silhouette icon
  on solid colors rather than the exact illustrated avatar art.
- Community cover images and feed post images are color gradients standing
  in for the original photos.
- Member/post counts and "joined by" names on community cards are
  plausible placeholders, not exact figures from the file.
- Event posters and Work cover images are color gradients standing in for
  the original photography/illustration; avatars are flat color circles
  rather than the illustrated avatar art.
- Company logos on Jobs cards are color gradients standing in for real
  brand marks.
- Profile cover photos are gradients standing in for the illustrated
  cover art; profile and message avatars are flat color circles rather
  than the illustrated avatar art, same as elsewhere in the app.

Everything else — layout, spacing, copy, component states, validation
behavior, and the color/typography system — was inspected directly in the
Figma file and matched using the real Radix Themes component library, so it
tracks the design closely.

## Stack

- React 19 + Vite (JavaScript only, no TypeScript)
- `@radix-ui/themes` + `@radix-ui/react-icons` for the design system
- `lucide-react` for icons Radix doesn't ship (map pin, briefcase, thumbs
  up, repost, trophy, users, compass, send, share, bookmark, pencil,
  trash, image/camera, sparkles, the "+ Add New" sheet's icon set, flag,
  log-out, crown, shield, search-x, shield-check, bar-chart, lock,
  trending-up, and — for the Communities admin layer — arrow-up-down
  (the Shared Work sort toggle) and calendar (Event Analytics); Security &
  Access and Billing & Payments add smartphone and credit-card)
- `react-router-dom` for the Home/Community/Events/Work/Jobs tab
  navigation, plus Search, Notifications, Profile, Settings, Company,
  Messages, the post composer/detail/comments routes, the community
  detail/new-community routes, the Events/Jobs sub-routes (view-all,
  detail, preferences), and Work's sub-routes (detail, the Add Work
  wizard, Analytics) (Auth and Onboarding stay simple state-machine
  wizards — they're linear flows with no benefit from routing)
- Vitest + React Testing Library + jsdom for the automated test suite
  (`npm test`; see the sixth-pass note above)

## Project structure

```
src/
  a11y/              tapTargetSupport.js — retrofits keyboard access onto
                     the shared `.tap-target` pattern at runtime; started
                     once from main.jsx
  hooks/             usePersistedState.js — the localStorage-backed
                     useState replacement behind the app's persisted
                     session (see "Run it" and the follow-up-pass notes
                     below)
  test/              setup.js (jsdom polyfills, loaded by vitest.config.js)
                     and test-utils.jsx (the renderWithProviders helper) —
                     shared by every *.test.js/.test.jsx file, which sit
                     next to the code they test rather than in a separate
                     tree
  components/       shared chrome: phone frame, status bar, progress bar,
                     header, bottom tab nav, OTP input, password rules,
                     chips, post card, reaction picker, post options
                     menu, bottom sheet, reason sheet (leave/report),
                     person row, notification card, feed filter bar,
                     community card, event card, event filter sheet,
                     work post card, job card, vouch sheet, vouchers
                     modal, rate-limit toast, and the toggle-section
                     pattern (master switch + per-item switches) shared
                     by Notifications and Communities & Feed
  data/              mock data + the role-specific form field configs
                     (including comments + reaction options, community
                     guidelines/categories/cover options, event ->
                     community linkage for the Filter sheet, Work's
                     upload-flow source/intent options, skill/reputation
                     aggregation helpers and analytics mock data, the
                     Communities admin layer's reported-content/analytics/
                     role-option helpers cross-referencing Work's skill
                     vouches for member reputation, and the Settings /
                     Edit Experience/Education/Skills option lists +
                     mock blocked-accounts/sessions/invoices data)
  features/
    auth/            the auth wizard + its screens
    onboarding/      the onboarding wizard + its screens
    home/            the Home feed, Search, Notifications screens, and
                     the post composer / full post view / comments screens
    profile/         Profile (self/other), Edit Profile + its dedicated
                     Edit Experience/Edit Education/Edit Skills screens,
                     Settings (list) + eleven dedicated settings screens
                     (Profile, Account, Privacy & Visibility,
                     Notifications, Integrations, Communities & Feed,
                     Security & Access, Campus Representative, Data &
                     Legal, Billing & Payments) plus a generic sub-page
                     placeholder that still backs Advanced
    company/         the Company profile screen (Overview/People/Jobs/
                     Culture)
    messages/        the Messages inbox and conversation thread screens
    communities/     Communities: Joined/Discover list, community detail
                     (Feed/Shared Work/Events/About + leave/report +
                     join-toast), new-community creation form, Members ·
                     Reputation, Moderator Panel (Moderator + Analyst
                     tabs), Role Management
    events/          Events: Discover, View All, event detail, Filter
    work/            Work: Discover feed, work detail (real Vouch Flow),
                     the 5-step Add Work upload wizard, Creator Analytics
    jobs/            Jobs: empty state + Discover/Saved/Applied,
                     preferences, job detail
    app/             a reusable "coming soon" placeholder screen,
                     available for any future not-yet-built sub-flow
  App.jsx            top-level phase switch (auth -> onboarding -> app),
                     with react-router driving the post-onboarding tabs
```

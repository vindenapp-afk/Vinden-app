# Testing Hatch

This is a map of what's tested, what isn't, and why — meant for whoever picks
this codebase up next (including future-you) so extending it doesn't mean
re-discovering the coverage gaps the hard way. It assumes you've read the
"Run it" and "Stack" sections of `README.md` first.

## Philosophy

Hatch is a frontend-only, no-backend build: every "action" is a React state
update against seeded mock data, mirrored to `localStorage`. That shape
decides the testing approach more than anything else:

- **No E2E, no visual regression.** There's no server to hit and no design
  system of our own to protect pixel-for-pixel — Radix Themes owns that, and
  matching Figma was verified by hand during the build (see `README.md`'s
  pass-by-pass notes). What's worth automating here is *behavior*: does
  clicking Apply actually mark the job applied, does a blank post refuse to
  submit, does the reaction picker fire once and not twice.
- **Component/interaction tests, not unit tests of internals.** Almost
  everything in `src/` is a screen or a shared component, not a library
  function — so nearly every test renders a component and drives it the way
  a user would (`@testing-library/user-event`), then asserts on what's on
  screen or what a mock callback was called with. The one pure-logic test
  file is `usePersistedState.test.js`, because that hook's contract (read,
  write, survive a corrupt value) is worth checking in isolation.
- **Accessibility is out of scope here, on purpose.** Contrast, ARIA,
  keyboard navigation, and focus behavior already got dedicated passes
  (see `README.md`'s fourth/fifth/seventh-pass notes) verified with
  `@axe-core/playwright` crawls of every route. That tooling was
  intentionally *not* kept as a permanent dependency (see "What's not here
  and why" below) — this suite doesn't re-check contrast ratios or ARIA
  roles, it checks that features work.

## Running the suite

```bash
npm test          # runs once, exits with a status code (CI-friendly)
npm run test:watch  # reruns on file change
```

Config lives in `vitest.config.js` (jsdom environment, globals on) and
`src/test/setup.js` (jsdom polyfills a few things Radix's components touch
that jsdom doesn't implement: `matchMedia`, `ResizeObserver`, pointer
capture). `src/test/test-utils.jsx` exports `renderWithProviders`, a
`render()` wrapper that puts the component under test inside the same
`<Theme>` (Radix's CSS-variable provider) and `<MemoryRouter>` context every
real screen renders inside.

## Conventions, for adding more

- **Test files sit next to the code they test** (`Foo.jsx` →
  `Foo.test.jsx`), not in a parallel `__tests__` tree. Vitest picks them up
  automatically; nothing to configure per-file.
- **Use `renderWithProviders` from `src/test/test-utils.jsx`** unless the
  screen reads a route param (see next point) — plain `render` from RTL
  will render outside Radix's `<Theme>` and outside a Router, and most
  screens need both.
- **A screen that calls `useParams()` needs a real matched `<Route>`, not
  just a bare `<MemoryRouter>` wrapper** — `useParams()` returns `{}`
  without one, silently breaking the screen instead of erroring loudly.
  `JobDetailScreen.test.jsx`, `ConversationScreen.test.jsx`,
  `JobDashboardScreen.test.jsx`, `NewJobScreen.test.jsx`,
  `ApplicantsListScreen.test.jsx`, and `ApplicantDetailScreen.test.jsx` all
  set this up by hand (a local `MemoryRouter` + `Routes` +
  `Route path="/thing/:id"`) rather than using `renderWithProviders`, since
  that helper doesn't parameterize a route path. That's six copies of the
  same few lines now, past the "third or fourth" point where promoting it
  into `test-utils.jsx` as a second helper stops being premature — it just
  hasn't been worth the churn of touching six existing files for a
  same-behavior refactor. Worth doing the next time a seventh screen needs
  it, rather than copying it again.
- **A screen that reads data from router *state* rather than a route
  *param*** (`NewJobScreen`'s edit mode: `location.state?.jobId`, not
  `:jobId`) **still needs the real matched `<Route>` from the point above,
  but the extra value goes on the route object itself** —
  `initialEntries={[{ pathname: '...', state: { jobId } }]}` — not into
  the path string. Easy to reach for a route param out of habit here since
  every other parameterized screen in this app uses one.
- **`FileReader`-based state updates (`AvatarStep`'s photo upload) resolve
  asynchronously**, so a test can't assert on the result right after
  `user.upload(...)` the way it could a synchronous state update. `findBy*`
  alone doesn't help if the element you're checking already exists and
  merely changes an attribute (e.g. `disabled`) once the read finishes —
  `findBy*` only polls for the element appearing, not for a later `expect`
  against it to become true. Wrap that later assertion in `waitFor(...)`
  instead, the way `OnboardingFlow.test.jsx`'s avatar-upload test does.
- **Screens take their state as props, set by a parent that owns
  `useState`/`usePersistedState`** (mirroring how `App.jsx` wires every
  route). A test therefore mocks the setter (`vi.fn()`), and — because
  these are plain closures, not real reactive state — a test that needs to
  see the *result* of an update has to manually re-render with the new
  value, the same way `App.jsx`'s real re-render would. The pattern used
  throughout: have the mock setter write into a local variable the test
  controls, then call `rerender(...)` with that variable's latest value
  before asserting. See `JobDetailScreen.test.jsx`'s Apply/Save tests or
  `CommunitiesScreen.test.jsx`'s join/leave tests for the shape of it.
- **A screen that navigates (`useNavigate()`) is tested by asserting on
  what's now on screen, not by inspecting a mock.** Stub the destination
  route with a one-line marker component (`<div>New Job Screen</div>`) the
  same way `JobDashboardScreen.test.jsx` does, and assert the marker
  appears after the click. There's no cleaner way to check "did this
  navigate" than "did the thing you'd navigate to show up."
- **A screen with its own `setTimeout` (`DataLegalSettingsScreen`'s Request
  Data Export label reverting after 2.5s) needs `vi.useFakeTimers()` plus
  `vi.advanceTimersByTime(...)` to test without a real 2.5-second wait —
  but `userEvent`'s click doesn't mix cleanly with a faked clock, so use
  plain `fireEvent.click(...)` for the interaction, and wrap the timer
  advance in `act(...)` so React actually commits the resulting state
  change before the next assertion. See that test file's last case.
- **Prefer `getByRole`/`getByLabelText` over `getByText`** where a role or
  accessible name exists — it's what a real user or screen reader would key
  off, and it's usually more specific (several of these screens repeat the
  same visible text in more than one place — e.g. `JobDetailScreen` has
  both a header bookmark icon and a bottom "Save" button, both named
  "Save"). When two elements legitimately share a role and name,
  `getAllByRole(...)​[0]` and a one-line comment explaining why is the
  established pattern (see `JobDetailScreen.test.jsx`).

## What's tested

| Area | File | What it covers |
|---|---|---|
| Persistence | `src/hooks/usePersistedState.test.js` | Seeding, mirroring writes to `localStorage`, a second hook instance rehydrating from what a first one stored, and failing gracefully when storage is corrupt, throws on read, or throws on write. |
| Auth | `src/features/auth/AuthFlow.test.jsx` | Full login path against the mocked account, full sign-up path through OTP + password creation, and both the wrong-password and wrong-OTP branches. |
| Onboarding | `src/features/onboarding/OnboardingFlow.test.jsx` | The entire wizard end to end (name → avatar → role → role details → interests → communities → done), each step's own gating rule, that role-details/communities are never gated, and that uploading a photo on the avatar step stores a persistable `data:` URL rather than a `blob:` object URL that would go blank after a reload. |
| Reactions | `src/components/ReactionPicker.test.jsx` | The pointer-click-vs-keyboard-click double-fire guard the component's own code calls out as fragile. |
| Posting | `src/features/home/PostComposerScreen.test.jsx` | Blank/whitespace-only text can't post; a real submission prepends the right shape of post; audience switching. |
| Communities | `src/features/communities/CommunitiesScreen.test.jsx` | Empty state, Joined/Discover tab filtering, search, join/leave, and the "More to discover" suggestion strip (appears under 3 joined, hides at 3+). |
| Shared settings toggle | `src/components/ToggleSection.test.jsx` | Both toggle directions, and that the master switch re-derives itself from the individual items rather than being tracked separately. |
| Job seeking | `src/features/jobs/JobDetailScreen.test.jsx` | Applying, toggling save on/off, not-found state for a bad job id. |
| Messaging | `src/features/messages/ConversationScreen.test.jsx` | Sending (button + Enter), blank drafts refusing to send, the reply-preview flow end to end, Mute/Block from the header menu (including that Block swaps the whole composer for an Unblock banner), not-found state. |
| Employer dashboard | `src/features/company/JobDashboardScreen.test.jsx` | The four status-tab filters (including the "paused" job correctly folding into "In Draft" despite a different label), the empty-tab message, deleting a draft job, and that both "View Job" and "+" actually navigate. |
| Posting a job | `src/features/company/NewJobScreen.test.jsx` | Posting a new job prepends it with the right default status fields; an untitled role falls back to "Untitled Role"; editing an existing job (via router state, not a route param) pre-fills the form and updates that job in place rather than adding a new one; skill-chip toggling; the skills/hiring-contact search fields filtering their lists. |
| Applicants (list) | `src/features/company/ApplicantsListScreen.test.jsx` | Listing every applicant on a job, search filtering by name, the no-match message, and that clicking a row navigates to that candidate's detail screen. |
| Applicants (detail) | `src/features/company/ApplicantDetailScreen.test.jsx` | Shortlist/Reject starting labels (including "Shortlisted" for a candidate already on the list), that Shortlist adds to `shortlistedIds`, that Reject after Shortlist moves the candidate across rather than leaving them in both lists, and that "Schedule Interview" navigates. |
| Reset Demo Data / Delete Account | `src/features/profile/DataLegalSettingsScreen.test.jsx` | Both destructive actions require a second confirming tap before they take effect (and Cancel on either backs out cleanly first); Reset Demo Data actually calls `resetPersistedState()` only on that second tap (mocked here — see `usePersistedState.test.js` for what that function itself does); Request Data Export's temporary label swap. |
| Company creation | `src/features/company/CreateCompanyFormScreen.test.jsx` | Create Company disabled until a (non-whitespace) name is entered, then shows the success screen with that name; toggling a Locations chip and an admin checkbox; Benefits search filtering the chip list; Upload Photo swapping its own label. |
| Search-toggle behavior | `src/hooks/useSearchToggle.test.js` | The shared open/query/close state `JobsScreen`, `CommunitiesScreen`, and `MessagesScreen` all now use instead of hand-rolling it three times: starts closed, opens and tracks typed text, and clears the query however it's closed. |

82 tests across 16 files as of this writing (`npm test` prints the current
count — that number will drift as more get added, trust the test run over
this document).

## What's not tested, and why

Roughly two-thirds of the app's ~65 screens have no dedicated test. That's
not an oversight so much as a reflection of where this suite started
(the flows explicitly asked for first: auth, posting, reactions, job apply,
persistence) and grew (messaging, the employer dashboard, a shared
settings component) — not a claim that the rest is unimportant. In rough
priority order, if extending this suite:

1. **`WorkUploadFlow` and `WorkDetailScreen`'s vouch flow** — Work's own
   multi-step wizard (parallel to onboarding/auth in shape) and its
   rate-limited vouch counter (`vouchSessionCount`, deliberately
   *not* persisted — see `App.jsx`'s comment) are both nontrivial stateful
   logic with zero coverage. Now the clearest highest-value gap left, since
   the rest of the employer flow (`JobDashboardScreen`, `NewJobScreen`,
   `ApplicantsListScreen`, `ApplicantDetailScreen`) and the single
   highest-blast-radius settings action (`DataLegalSettingsScreen`'s Reset
   Demo Data / Delete Account) are covered now.
2. **`JobsScreen`, `HomeFeedScreen`, `SearchScreen`** — the three most-
   visited screens in the app have no tests at all yet; `JobsScreen`
   especially, since `JobDetailScreen` (one hop deeper) and its own
   `toggleSave` (shared via `useSearchToggle`, see above) are already
   covered but the list/search/save-from-list layer itself isn't.
3. **Settings screens beyond the two `ToggleSection` consumers and
   `DataLegalSettingsScreen`** — `AccountSettingsScreen`,
   `PrivacySettingsScreen`, `SecuritySettingsScreen`,
   `BillingSettingsScreen`, `IntegrationsSettingsScreen`.
4. **Profile editing** — `EditProfileScreen`, `EditExperienceScreen`,
   `EditEducationScreen`, `EditSkillsScreen` all mutate real app state
   (`profileExperience`, `profileEducation`, `profileSkills` in `App.jsx`)
   with add/edit/delete flows and no coverage. Worth calling out
   specifically: `EditExperienceScreen`/`EditEducationScreen` now guard
   against a stale `:index` route param (see README's tenth-pass note) —
   that guard itself has no regression test yet.
5. **`CommunityDetailScreen`, `NewCommunityScreen`, the community admin
   layer** (`CommunityMembersScreen`, `ModeratorPanelScreen`,
   `RoleManagementScreen`) — `CommunitiesScreen` (the list) is covered;
   the detail screen and everything under it isn't.
6. **`CompanyScreen`, `ScheduleInterviewScreen`, `InterviewsScreen`** — the
   rest of the employer/company surface not already covered by
   `JobDashboardScreen.test.jsx`, `NewJobScreen.test.jsx`,
   `ApplicantsListScreen.test.jsx`, and `ApplicantDetailScreen.test.jsx`.
7. **`EventsScreen`, `EventDetailScreen`, `EventsViewAllScreen`,
   `PostDetailScreen`, `CommentsScreen`, `NotificationsScreen`,
   `MessagesScreen`** (the conversation *list*, as opposed to
   `ConversationScreen`, which is covered) — lower-risk in that most of
   these are read-mostly, but still zero coverage.
8. **`ProfileScreen`, `WorkAnalyticsScreen`, `JobPreferencesScreen`** — a
   gap a tech-debt audit specifically flagged as not even mentioned here
   before this pass; still no dedicated coverage.

None of the onboarding/auth *step* components (`NameStep`, `AvatarStep`,
etc.) have their own test files — they're exercised thoroughly, but only
indirectly, through `AuthFlow.test.jsx` and `OnboardingFlow.test.jsx`
driving the whole wizard. That's a deliberate choice, not a gap: testing
the wizard end to end catches wiring bugs (a step passing the wrong prop
to the next one) that testing each step in isolation with hand-built props
would miss.

## What's not here and why: the accessibility scan tooling

An earlier pass used `@axe-core/playwright` (with a temporary Playwright
install) to crawl every route in the app for contrast/ARIA/landmark
violations — see `README.md`'s fifth-pass note. Both `playwright` and
`@axe-core/playwright` were **uninstalled again once that pass finished**,
and don't appear in `package.json`. That's intentional: they were a
one-time audit tool, not a permanent part of this suite. If accessibility
regressions become a real concern going forward (this app changing hands,
or growing past the point where manual verification during a PR is
realistic), re-adding `@axe-core/playwright` as a real devDependency and
wiring a route-crawl into `npm test` would be the natural next step — but
that's a deliberate decision to make, not something this document assumes.

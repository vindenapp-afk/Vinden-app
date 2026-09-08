# Hatch Design System — Handover

Everything a Hatch developer (or an AI agent) needs to build the app with `@hatch/ui`.

## 1. What this is
A token-first design system for **Expo / React Native + TypeScript**, built on **Shopify
Restyle**, ported from Hatch's real Figma library (a Radix Themes–based system). It ships
tokens, atoms, components, machine-readable specs, and a verification pipeline so UI stays
consistent with the system by construction.

## 2. Get running (5 minutes)
```bash
npm install
npm run verify        # proves the system is green end-to-end
npm start             # Expo — open the component gallery (App.tsx)
```
Preview configs are in `.claude/launch.json` (expo-web / expo / expo-ios / expo-android).
Web preview needs Watchman installed (`brew install watchman`) — without it Metro can hit
an `EMFILE: too many open files` crash on macOS.

## 3. Use it in an app
```tsx
import { HatchProvider, Button, PostCard, Box, Text } from '@hatch/ui';

export default function App() {
  return (
    <HatchProvider>          {/* once, at the root. Follows OS light/dark. */}
      <YourNavigator />
    </HatchProvider>
  );
}

// In any screen — intent, never raw values:
<Box padding={6} gap={4} backgroundColor="surface">
  <Text variant="heading">Feed</Text>
  <Button variant="solid" color="accent" onPress={post}>Post</Button>
</Box>
```
See `examples/FeedScreen.tsx` for a full screen (header + list + loading + empty states) to copy.

## 4. How it's organized
| Path | What |
|------|------|
| `tokens/tokens.json` | **Single source of truth** for every value (from Figma) |
| `src/theme/` | primitives (generated) → semantic + variant engine → `HatchProvider` |
| `src/theme/controlColors.ts` | the variant engine: color × variant → {bg, fg, border} |
| `src/theme/fonts.ts` | opt-in Graphik loader (see §7.3) — not auto-imported |
| `src/atoms/`, `src/components/` | the UI (21 atoms, 19 components), consuming tokens only |
| `assets/fonts/` | where the licensed Graphik font files go (see README there) |
| `specs/` | one `.md` spec per part (agent- and human-readable) |
| `INDEX.md` | generated registry — the map of what exists, incl. what's still placeholder |
| `CLAUDE.md` | generation protocol for AI-assisted building |
| `scripts/` | build-tokens, gen-index, lint-tokens, validate-specs, check-contrast, check-publishable |
| `evals/` | golden-screen visual-diff harness |

## 5. The rules (full version in CONTRIBUTING.md)
- Describe **what**, not **how**: `padding={6}`, `color="textMuted"` — never `24`, `#…`.
- Spec before code. Compose existing atoms; never re-implement.
- `npm run verify` must be green before merge (CI enforces it).

## 6. Quality gates
`npm run verify` chains: `build:tokens → gen:index → typecheck → lint:tokens → validate → check:contrast`.
Plus `npm run lint` (eslint), `npm run test:visual` (golden-screen diff), and
`npm run check:publishable` (dry-run npm pack in library mode — safe, reverts itself).
CI runs the core chain on every PR (`.github/workflows/verify.yml`) and fails if generated
files (`tokens.ts`, `INDEX.md`) drift.

## 7. Known gaps — read before shipping brand-critical UI
These are honestly documented, not silently missing. Each has a concrete reason and a path forward.

### 7.1 Real Figma tokens — mostly done, two things aren't
Colors, spacing, radius, the Graphik type scale, **and dark mode** are all **confirmed
from Figma** (not placeholder) — see `tokens/tokens.json`'s `$meta`. Dark mode was
extracted from the Color Primitives collection's Dark mode (20:1) via the Figma Plugin
API and visually verified. Remaining minor gap:
- A few radius steps (0/2/3/4) are interpolated between confirmed values (1=3, 5=12,
  6=16), not individually confirmed. Marked in `tokens.json`.

### 7.2 Icons — expanded, but not real exports
`src/atoms/Icon.tsx` has ~35 hand-authored placeholder icons (up from an initial 9),
each annotated with its **real confirmed Figma layer name** (found via
`search_design_system`) so swapping in a real export later is a name lookup. Getting the
actual SVG geometry was attempted and is **blocked**: the 593-icon library lives in a
separate Figma team library, and resolving its components to real node IDs requires
either a **Code Connect–capable seat (Org/Enterprise Figma plan)** or a **Figma personal
access token** hitting the REST API directly — neither is available through the current
MCP connection. Unblock with either of those, or export the icons manually from Figma
desktop (select → export as SVG → drop into an `assets/icons/` folder) and swap the
`ICONS` registry.

### 7.3 Graphik font — wired, but the licensed files aren't included
Every text token references the real family names (`Graphik-Regular`/`Graphik-Medium`).
Graphik is a **commercial, licensed font** — it cannot be downloaded or bundled by
tooling. Until Hatch supplies the licensed files, the app **still renders correctly**
(React Native silently falls back to the OS default font when a requested family isn't
loaded — this is standard behavior, not a bug). To activate real Graphik: see
`assets/fonts/README.md` — it's a two-file drop-in + one hook import, zero component
changes.

### 7.4 Package isn't published, and that's a deliberate scoping decision
`package.json`'s `main` points at Expo's app entry so `npm start` runs the demo gallery
locally. The textbook-correct long-term fix is a monorepo split (`packages/ui` +
`packages/example`) — but that touches every file path in the project (specs, scripts,
docs, and the already-published Notion documentation's described structure) for a
concern that isn't blocking today's handover. Instead: run `npm run check:publishable`
any time to verify the package would pack correctly as a library (it's a real
`npm pack --dry-run`, self-reverting, safe to run repeatedly). Do the monorepo split when
publishing is actually imminent, not preemptively.

### 7.5 Not yet built
Avatar exists but was never rebuilt against confirmed Figma tokens (still original
placeholder sizing — no real Avatar data was ever extracted). Everything else from the
original 43-frame Figma scan has been built.

### 7.6 Never run on a physical device or simulator
Verified extensively via `react-native-web` in a browser (including real bugs found and
fixed — a nested-Pressable bug in the overlay system, a Metro entry misconfiguration).
Native iOS/Android behavior (fonts, shadows, some gesture nuances) can diverge from web
and hasn't been checked. Run `npm run ios` / `npm run android` before shipping.

### 7.7 No golden-screen visual diff yet
The `evals/` harness is real and wired (`npm run test:visual`), but no fixtures have been
captured — "matches confirmed tokens" isn't the same as "measured ≤2% pixel deviation
from a real Figma screen design," which was the original accuracy bar. Needs real
Figma screen designs (not just component specs) to diff against.

## 8. Status snapshot
| Area | State |
|------|-------|
| Architecture, tokens pipeline, theming, variant engine | ✅ done, verified |
| Atoms (21) + components (19) | ✅ done, typechecked, visually verified in browser |
| Enforcement + verification pipeline + CI | ✅ done, green |
| Real Figma token values (color/spacing/radius/type) | ✅ confirmed |
| Dark mode values | ✅ extracted from Figma (Color Primitives Dark mode), visually verified |
| Graphik font | 🟡 wired to real names, licensed files not includable by tooling |
| Icon set | 🟡 expanded to ~35 named placeholders, real export blocked (seat/token needed) |
| Publishable package | 🟡 verifiable on demand (`check:publishable`), not restructured |
| Avatar | ⛔ still original placeholder, no real tokens ever extracted |
| On-device (iOS/Android) render | ⛔ not yet run — web-only verification so far |
| Golden-screen visual-diff fixtures | 🟡 harness ready, fixtures not captured |

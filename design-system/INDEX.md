# Hatch Design System — Registry

> Read this FIRST. It is the complete inventory. To build a screen, find the
> components you need here, then open only their specs (which map to atoms).
> Regenerate from spec frontmatter when specs change.

## Foundations
| Layer     | File                         | Purpose                                  |
|-----------|------------------------------|------------------------------------------|
| Values    | `tokens/tokens.json`         | Source of truth (from Figma variables)   |
| Values    | `tokens/tokens.md`           | Readable dictionary of semantic tokens   |
| Primitives| `src/theme/tokens.ts`        | Tier 1 — reference values (internal)     |
| Semantic  | `src/theme/theme.ts`         | Tier 2 + Tier 3 (light)                  |
| Semantic  | `src/theme/darkTheme.ts`     | Dark re-mapping                          |
| Provider  | `src/theme/HatchProvider.tsx`| App integration point                    |

> Atoms and Components tables below are AUTO-GENERATED from spec frontmatter by
> `npm run gen:index`. Do not edit between the markers by hand.

## Atoms
<!-- AUTOGEN:atoms:start -->
| Atom | Purpose | Variants / sizes | Spec | Code |
|------|---------|------------------|------|------|
| AspectRatio | Layout utility enforcing a fixed width/height ratio on its child (e.g | — | `specs/atoms/aspect-ratio.md` | `src/atoms/AspectRatio.tsx` |
| Avatar | Circular user image with initials fallback when `uri` is missing or fails to load | sm · md · lg | `specs/atoms/avatar.md` | `src/atoms/Avatar.tsx` |
| Badge | Small status/count pill | solid · soft · surface · outline · 1 · 2 | `specs/atoms/badge.md` | `src/atoms/Badge.tsx` |
| Blockquote | Indented, accent-bordered quote | — | `specs/atoms/blockquote.md` | `src/atoms/Blockquote.tsx` |
| Box | Layout primitive (Restyle `createBox`) | — | `specs/atoms/box.md` | `src/atoms/Box.tsx` |
| Button | Action control | solid · soft · surface · outline · ghost · 1 · 2 · 3 · 4 | `specs/atoms/button.md` | `src/atoms/Button.tsx` |
| Checkbox | Single check control | surface · soft · 1 · 2 · 3 | `specs/atoms/checkbox.md` | `src/atoms/Checkbox.tsx` |
| Code | Inline monospace code chip | solid · soft · outline · ghost | `specs/atoms/code.md` | `src/atoms/Code.tsx` |
| Icon | Glyph from a typed registry (`ICONS`) | sm · md · lg | `specs/atoms/icon.md` | `src/atoms/Icon.tsx` |
| IconButton | Square icon action | solid · soft · surface · outline · ghost · 1 · 2 · 3 · 4 | `specs/atoms/icon-button.md` | `src/atoms/IconButton.tsx` |
| MenuItem | A single row within a Dropdown/Context menu panel | 1 · 2 | `specs/atoms/menu-item.md` | `src/atoms/MenuItem.tsx` |
| Progress | Determinate/indeterminate bar | 1 · 2 · 3 | `specs/atoms/progress.md` | `src/atoms/Progress.tsx` |
| Radio | Single circular selection control | surface · soft · 1 · 2 · 3 | `specs/atoms/radio.md` | `src/atoms/Radio.tsx` |
| ScrollArea | A scrollable region | — | `specs/atoms/scroll-area.md` | `src/atoms/ScrollArea.tsx` |
| Spinner | Loading indicator | 1 · 2 · 3 | `specs/atoms/spinner.md` | `src/atoms/Spinner.tsx` |
| Switch | On/off toggle with an animated thumb | 1 · 2 · 3 | `specs/atoms/switch.md` | `src/atoms/Switch.tsx` |
| TableCell | A single cell within a `Table`/`TableRow` | 1 · 2 · 3 | `specs/atoms/table-cell.md` | `src/atoms/TableCell.tsx` |
| Tag | Filter/selection chip | sm · md · lg | `specs/atoms/tag.md` | `src/atoms/Tag.tsx` |
| Text | All typography | display · heading · title · body · bodyStrong · label · caption | `specs/atoms/text.md` | `src/atoms/Text.tsx` |
| TextArea | Multi-line input | surface · soft · 1 · 2 · 3 | `specs/atoms/text-area.md` | `src/atoms/TextArea.tsx` |
| TextField | Single-line input | surface · soft · 1 · 2 · 3 | `specs/atoms/text-field.md` | `src/atoms/TextField.tsx` |
<!-- AUTOGEN:atoms:end -->

## Components
<!-- AUTOGEN:components:start -->
| Component | Composed of | Variants / states | Spec | Code |
|-----------|-------------|-------------------|------|------|
| AlertDialog | box, text, button | — | `specs/components/alert-dialog.md` | `src/components/AlertDialog.tsx` |
| Callout | box, icon, text | — | `specs/components/callout.md` | `src/components/Callout.tsx` |
| Card | box | surface/classic/ghost | `specs/components/card.md` | `src/components/Card.tsx` |
| CheckboxCards | box, text, icon | surface/classic | `specs/components/checkbox-cards.md` | `src/components/CheckboxCards.tsx` |
| CheckboxGroup | checkbox, text | surface/soft | `specs/components/checkbox-group.md` | `src/components/CheckboxGroup.tsx` |
| ContextMenu | menu-item | — | `specs/components/context-menu.md` | `src/components/ContextMenu.tsx` |
| DataList | box, text | — | `specs/components/data-list.md` | `src/components/DataList.tsx` |
| Dialog | box | — | `specs/components/dialog.md` | `src/components/Dialog.tsx` |
| DropdownMenu | menu-item | — | `specs/components/dropdown-menu.md` | `src/components/DropdownMenu.tsx` |
| FeedHeader | text, avatar, icon-button | default | `specs/components/feed-header.md` | `src/components/FeedHeader.tsx` |
| HoverCard | box | — | `specs/components/hover-card.md` | `src/components/HoverCard.tsx` |
| Popover | box | — | `specs/components/popover.md` | `src/components/Popover.tsx` |
| PostCard | avatar, text, icon-button | default/loading/no-image/long-text | `specs/components/post-card.md` | `src/components/PostCard.tsx` |
| RadioCards | box, text | surface/classic | `specs/components/radio-cards.md` | `src/components/RadioCards.tsx` |
| RadioGroup | radio, text | surface/soft | `specs/components/radio-group.md` | `src/components/RadioGroup.tsx` |
| SegmentedControl | box, text | — | `specs/components/segmented-control.md` | `src/components/SegmentedControl.tsx` |
| Select | box, icon, menu-item | surface/soft | `specs/components/select.md` | `src/components/Select.tsx` |
| Table | box | — | `specs/components/table.md` | `src/components/Table.tsx` |
| Tabs | box, text | — | `specs/components/tabs.md` | `src/components/Tabs.tsx` |
<!-- AUTOGEN:components:end -->

## Real Figma inventory (Radix Themes port — Hatch tokens)
> Extracted 2026-07-12 from the Hatch library (43+ frames). Shared grammar:
> sizes 1–4 → 24/32/40/48 · variants classic/solid/soft/surface/outline/ghost ·
> colors accent/neutral/error · `highContrast` flag · Graphik ramp 1–9.
> PostCard/FeedHeader remain app-level (not Radix-derived) — kept for the example feed screen.

**Built (40 atoms + components):** Blockquote · Code · Button · IconButton · Checkbox ·
CheckboxGroup · CheckboxCards · Radio · RadioGroup · RadioCards · Switch ·
SegmentedControl · Select · TextField · TextArea · Badge · Callout · Card · Tag ·
Progress · Spinner · DataList · Table · ScrollArea · Dialog · AlertDialog · Popover ·
HoverCard · ContextMenu · DropdownMenu · Tabs · AspectRatio

**Not built:** none remaining from the original 43-frame scan, except Avatar (exists,
never rebuilt to real tokens — no confirmed Figma data was ever extracted for it).

**Icons:** expanded from ~9 to ~35 (`src/atoms/Icon.tsx`). Still hand-authored
placeholder geometry, not real Figma exports — confirmed blocked: the 593-icon
library lives in a separate Figma team library, and resolving its components to real
node IDs requires either a Code Connect–capable seat (Org/Enterprise plan) or a Figma
personal access token hitting the REST API directly, neither available through this
MCP connection. Each icon is annotated with its real confirmed Figma layer name where
found, so swapping in a real export later is a name lookup, not a re-discovery.

**Dark mode:** ✅ REAL values extracted from Figma. The Color Primitives collection
has Light (20:0) + Dark (20:1) modes; the Theme collection aliases into it. Pulled via
`use_figma` (Plugin API), verified by round-tripping known light values. Neutral +
semantic dark matched our values; Product (accent) light+dark and panel/text/border
dark were corrected to real values. Visually confirmed rendering in the gallery.

**Font:** Graphik family names (`Graphik-Regular`/`Graphik-Medium`) are wired into
every text token. The licensed font FILES are not obtainable by this tooling
(commercial font) — see `assets/fonts/README.md`. The current app explicitly uses
Inter fallback aliases; standalone library consumers configure their own loader.
Font aliases do not establish Graphik fidelity or whole-screen acceptance.

**Token re-fetch:** ✅ done — Card, Radio, Dialog, Radio Group (854:31508), and
Text Field (911:73249) all confirmed with real values; no longer pending.

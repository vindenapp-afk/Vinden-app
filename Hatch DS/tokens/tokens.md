# Hatch Tokens — the value dictionary

> Values come from `tokens/tokens.json` (source of truth) → mirrored into `src/theme/tokens.ts`.
> **In code you use SEMANTIC names, never primitives or raw values.**
> Confirmed from Figma so far: `spacing.6 = 24`, `spacing.7 = 32`, `Neutral/Translucent/12 = #fcfdffef`.
> Everything else is Radix-based placeholder — swap when the Figma foundations link arrives.

## Semantic colors — USE THESE NAMES
Each flips automatically in dark mode (see `darkTheme.ts`). Primitive column is FYI only.

| Semantic token     | Role                                   | Light     | Dark      | Primitive   |
|--------------------|----------------------------------------|-----------|-----------|-------------|
| `bg`               | App background                          | `#fcfcfd` | `#111113` | neutral 1   |
| `bgSubtle`         | Subtle background                       | `#f9f9fb` | `#18191b` | neutral 2   |
| `surface`          | Card / sheet surface                    | `#f9f9fb` | `#18191b` | neutral 2   |
| `surfaceHover`     | Surface hover                           | `#f0f0f3` | `#212225` | neutral 3   |
| `surfaceActive`    | Surface pressed / skeleton              | `#e8e8ec` | `#272a2d` | neutral 4   |
| `border`           | Default border / divider                | `#d9d9e0` | `#363a3f` | neutral 6   |
| `borderStrong`     | Emphasis border                         | `#b9bbc6` | `#5a6169` | neutral 8   |
| `text`             | Primary text                            | `#1c2024` | `#edeef0` | neutral 12  |
| `textMuted`        | Secondary text                          | `#60646c` | `#b0b4ba` | neutral 11  |
| `textSubtle`       | Placeholder / disabled text             | `#80838d` | `#777b84` | neutral 10  |
| `accent`           | Brand solid (buttons, links)            | `#30a46c` | `#30a46c` | green 9     |
| `accentHover`      | Brand solid hover                       | `#2b9a66` | `#33b074` | green 10    |
| `accentSubtle`     | Brand tint background                   | `#e6f6eb` | `#132d21` | green 3     |
| `accentText`       | Brand text on light bg                  | `#218358` | `#3dd68c` | green 11    |
| `onAccent`         | Text/icon on accent fill                | `#ffffff` | `#ffffff` | white       |
| `danger`           | Destructive solid                       | `#e5484d` | `#e5484d` | red 9       |
| `dangerText`       | Destructive text                        | `#ce2c31` | `#ff9592` | red 11      |
| `warning`          | Warning solid                           | `#ffc53d` | `#ffc53d` | amber 9     |
| `info`             | Info solid                              | `#3e63dd` | `#3e63dd` | blue 9      |
| `success`          | Success solid                           | `#30a46c` | `#30a46c` | green 9     |

## Spacing — props `padding`/`margin`/`gap`/... take a numeric scale key, e.g. `padding={6}`
`0`=0 · `1`=4 · `2`=8 · `3`=12 · `4`=16 · `5`=20 · **`6`=24** · **`7`=32** · `8`=40 · `9`=48 · `10`=64
(An off-scale key such as `padding={17}` is a compile error — that's the guardrail.)

## Radius (`borderRadius`)
`0`=0 · `1`=4 · `2`=8 · `3`=12 · `4`=16 · `5`=24 · `full`=9999

## Typography (`<Text variant="…">`)
| variant      | size / line | weight |
|--------------|-------------|--------|
| `display`    | 34 / 40     | 700    |
| `heading`    | 24 / 30     | 700    |
| `title`      | 20 / 26     | 600    |
| `body`       | 16 / 24     | 400    |
| `bodyStrong` | 16 / 24     | 600    |
| `label`      | 14 / 20     | 600    |
| `caption`    | 12 / 16     | 400    |

## Other scales
- **opacity**: `disabled`=0.4 · `pressed`=0.92 · `muted`=0.64 · `scrim`=0.5
- **motion.duration**: `fast`=120 · `base`=200 · `slow`=320 (ms)
- **elevation**: `sm` · `md` · `lg` (theme.shadows)
- **sizing**: touchTarget=44 · avatar sm/md/lg=32/40/56 · icon sm/md/lg=16/20/24 · controlHeight=48

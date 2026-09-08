Status: Under Review
Version: 0.2.0
Last Updated: 2026-07-14
Source: Manual
Reference Path(s): frontend/docs/design-system/, frontend/hatch-ds/, api_guide/
Authored By: Claude (AI engineering collaborator)
Verified By: (pending human review)

---

# Hatch Frontend — Design System Documentation

This folder is the **working record** for all frontend / Design-System (DS) work on Hatch.
It exists per `CLAUDE.md` §7.4 ("All frontend-related documentation lives inside
`frontend/docs/design-system/`").

## What lives here

| File                               | Purpose                                                                                          | Cadence                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| `README.md` (this file)            | Index + documentation conventions                                                                | Updated when the doc set or conventions change |
| `PROJECT-LOG.md`                   | **Living log** of everything done, decided, found, or flagged — one dated entry per work session | **Appended every session**                     |
| `SCREEN-VERIFICATION-CHECKLIST.md` | §11.2 pre-flight checklist of recurring per-screen pitfalls                                      | Consulted before / updated after every screen  |

More files (per-component verification reports, cross-check matrices, screen build
records) will be added as work proceeds. Each new file is proposed and approved first,
per `CLAUDE.md` §7.3, then indexed in the table above.

## Documentation conventions (from CLAUDE.md §7)

1. **Metadata block** — every markdown doc in this project starts with the block shown at
   the top of this file: `Status`, `Version`, `Last Updated`, `Source`, `Reference Path(s)`,
   `Authored By`, `Verified By`.
2. **Approval lock (§7.2)** — once a doc is explicitly _Approved_, it is locked. Changing it
   requires: explain why → describe every change → get explicit approval → then edit. Never
   silently overwrite an approved doc. `PROJECT-LOG.md` is append-only by design, so past
   entries are never rewritten — only new entries are added.
3. **Source of truth (CLAUDE.md §4)**
   - **What to BUILD** (tokens, specs, component structure, naming) → the DS package:
     Notion export (`frontend/Notion/`) + extracted DS repo (`frontend/Hatch DS/Hatch DS/`).
   - **Backend / API contracts** → the repository, primarily `api_guide/` + `src/`.
   - **VERIFYING a built screen** → the Figma link, per-screen, after the fact (§11).
   - On any conflict between these → **flag it, don't silently resolve it.**

## Key facts pinned (as of 2026-07-14)

- **DS package location:** `frontend/hatch-ds/` (flattened; re-extracted complete on 2026-07-14
  after an incomplete first extraction — see PROJECT-LOG Entry 002). Standalone `@hatch/ui` repo
  — Expo/RN + Shopify Restyle. 21 atoms + 19 components, real `src/` implementations, `specs/`,
  `tokens/tokens.json`, `src/theme/` engine. The DS's own `node_modules/` was intentionally not
  extracted (reinstallable via `npm install` inside `hatch-ds/`).
- **Notion docs:** `frontend/Notion/` — 13 PDF exports (index + 12 pages).
- **Frontend app:** still the default Expo Router starter template. DS is **not yet
  integrated** (no `@shopify/restyle`, no `@hatch/ui` dependency in `frontend/package.json`).
- **Open conflicts / gaps:** tracked in `PROJECT-LOG.md` — see the "Open items" section of the
  latest entry.

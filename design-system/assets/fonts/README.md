# Graphik font files

Hatch's Figma design system specifies **Graphik** as the brand typeface
(`Typography/Font family/Hatch`). Graphik is a **commercial, licensed font**
(Commercial Type) — it cannot be downloaded or bundled by tooling. It must be
supplied by whoever holds the Hatch/company license.

The token layer (`tokens/tokens.json` → `src/theme/tokens.ts`) already
references the real family names the app expects:

- `Graphik-Regular` (weight 400 — body, caption)
- `Graphik-Medium` (weight 500 — display, heading, title, bodyStrong, label)

The current app explicitly loads Inter under its font aliases; the browser also
bundles Inter. This is a fallback, not licensed Graphik or whole-screen fidelity
acceptance. Consumers of the standalone UI library must configure their own
font loading. See [the current client architecture](../../../docs/architecture/LLD.md#0-clients-shared-code-and-domain-modules).

## To activate real Graphik (once you have the licensed files)

1. Supply licensed files at `design-system/assets/fonts/Graphik-Regular.otf`
   and `design-system/assets/fonts/Graphik-Medium.otf`. The existing loader
   requires these exact OTF paths. If your licensed files are TTF, update the
   loader's two `require()` paths to the actual filenames; changing a file's
   extension is not font conversion.
2. The opt-in hook is [useHatchFonts](../../src/theme/fonts.ts). It is not
   exported as an `@hatch/ui/theme/fonts` package subpath. From
   `mobile/app/_layout.tsx`, its relative import is:

   ```tsx
   import { useHatchFonts } from '../../design-system/src/theme/fonts';
   ```

3. Integrate the hook into the existing root font-readiness and splash logic;
   do not replace the authentication/providers/router with a sample component.
   The current root already calls `useFonts(FONT_SOURCES)` from
   `mobile/src/utils/fonts.ts`. Replace the Inter-backed Graphik alias sources
   with the licensed sources, or use the opt-in hook while removing duplicate
   loading of those aliases. Keep other required font faces and recovery logic.
4. Retest font readiness/errors, large text, and reference layouts on web and
   the physical phone. Browser fonts are configured separately in
   `frontend/src/index.css`; adding native OTF files does not update the browser.

`src/theme/fonts.ts` is **not** imported by the library's default entry
(`src/index.ts`), specifically so its `require()` calls to these (currently
absent) files can never break a build that hasn't added them yet. It's
opt-in — import it explicitly once the files exist.

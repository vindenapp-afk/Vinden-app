# Graphik font files

Hatch's Figma design system specifies **Graphik** as the brand typeface
(`Typography/Font family/Hatch`). Graphik is a **commercial, licensed font**
(Commercial Type) — it cannot be downloaded or bundled by tooling. It must be
supplied by whoever holds the Hatch/company license.

The token layer (`tokens/tokens.json` → `src/theme/tokens.ts`) already
references the real family names the app expects:

- `Graphik-Regular` (weight 400 — body, caption)
- `Graphik-Medium` (weight 500 — display, heading, title, bodyStrong, label)

**Until these files are added, the app is not broken.** React Native falls
back to the OS default font (San Francisco / Roboto) whenever a requested
`fontFamily` isn't a loaded font — this is standard, silent, and safe. Every
screen renders correctly today; it's just not in Graphik yet.

## To activate real Graphik (once you have the licensed files)

1. Drop the two files here as:
   - `assets/fonts/Graphik-Regular.otf` (or `.ttf`)
   - `assets/fonts/Graphik-Medium.otf` (or `.ttf`)
2. In your app's root component, load them with `expo-font` before rendering
   the design system — see `src/theme/fonts.ts` for a ready-to-use hook:

   ```tsx
   import { useHatchFonts } from '@hatch/ui/theme/fonts';

   export default function App() {
     const fontsLoaded = useHatchFonts();
     if (!fontsLoaded) return null; // or a splash screen
     return (
       <HatchProvider>
         <RootNavigator />
       </HatchProvider>
     );
   }
   ```

3. That's it — every `<Text>` in the system already references
   `Graphik-Regular`/`Graphik-Medium` by name, so once those families are
   registered, they apply automatically. No component code changes needed.

`src/theme/fonts.ts` is **not** imported by the library's default entry
(`src/index.ts`), specifically so its `require()` calls to these (currently
absent) files can never break a build that hasn't added them yet. It's
opt-in — import it explicitly once the files exist.

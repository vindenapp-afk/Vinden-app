Status: Under Review
Version: 0.1.0
Last Updated: 2026-07-14
Source: Manual
Reference Path(s): frontend/hatch-ds/, frontend/app/, frontend/components/, Figma (Hatch, file tkIXSiIqY8RhtbSO2nhYg3)
Authored By: Claude (AI engineering collaborator)
Verified By: (pending human review)

---

# Screen Verification — Pre-flight Checklist (§11.2)

Self-maintaining checklist of concrete, recurring findings from per-screen verification
passes. **Consult this BEFORE building any screen** (pre-flight), and **append to it AFTER
every verification pass** with anything new. Keep entries specific and reusable — not vague
advice. Deduplicate as patterns generalize.

## Known pitfalls & rules (accumulated)

### Design System / token mapping

1. **TextField radius is 6px, not pill.** The DS `TextField` sets radius by size (size 3 → 6px);
   Figma inputs are frequently **pill** (radius `full`). Accepted deviation — do NOT hand-edit the
   DS atom. If pill inputs recur, propose a proper DS enhancement rather than stacking per-screen
   hacks. (First seen: onboarding screen 1.)
2. **TextField built-in label is 14px** (`Text variant="label"`). If the design's field label is
   16px (Figma Typography/3/Medium = DS `bodyStrong`), compose a separate `Text variant="bodyStrong"`
   above a **label-less** `TextField` (set `accessibilityLabel` manually) instead of using the
   `label` prop.
3. **Segmented / step progress is NOT a DS atom.** The DS `Progress` atom is a single continuous
   bar. Compose stepped indicators from `Box` — see `components/onboarding/StepProgress.tsx`.
4. **No `product/7` semantic token.** Figma sometimes uses `product/7` (#019aff) for active accents;
   the DS exposes only `accent` (= product/9 #2977ff). Use `accent` and accept the shade delta.
   Do NOT invent a token. (Approved deviation, onboarding.)
5. **Match alpha-blended neutrals to the right step.** Figma `neutral/translucent/3` ≈ DS
   `surfaceHover` (neutral 3, #f0f0f3), NOT `surfaceActive` (neutral 4, #e8e8ec). Blend the
   translucent value over white before picking the DS token.
6. **Page background:** Figma `page-background` = pure white (#ffffff); DS `bg` = #fcfcfd (neutral 1).
   Use `bg` — there is no pure-white semantic. Near-white delta is expected.
7. **Button has no `fullWidth` prop** — but in a default column `Box` (alignItems defaults to
   stretch) it fills width automatically with the label centered. No wrapper hack needed.
8. **Button doesn't switch color by state.** Set `color`/`variant` conditionally (e.g.
   disabled → `neutral`/`soft`, enabled → `accent`/`solid`) and pass `disabled`.
   8a. **No `product/2` or `product/4` semantics.** Figma's light-blue fills/rings (e.g. the
   pick-avatar circle: product/2 bg + product/4 border) have no DS token. Approximate with
   `accentSubtle` (bg) + `accent` (border) and note the ring is darker than Figma. (Screen 2.)
   8b. **Small UI text (13px) has no token; watch the font family.** DS type ramp jumps 12
   (`caption`) → 14 (`label`). Map 13px → `caption`. Also: some Figma text uses **Inter**, not
   Graphik (e.g. "Pick avatar") — the DS is Graphik-only; note the family deviation.
   8c. **Divider lines:** Figma `neutral/solid/4` = DS `surfaceActive` (exact).
   8d. **Category/role illustration icons** (grad cap, rocket, briefcase, …) aren't in the DS icon
   set → use emoji or a bundled asset pack; don't fake them with DS placeholder glyphs. (Screen 3.)
   8e. **DS `TextField` has no leading-icon slot** — search fields lose the search icon. Use `TextField`
   plain (flag) or compose Box+Icon+TextInput if the icon is essential. (Screen 4.)
   8f. **Ambiguous/empty Figma controls → reconstruct from the API.** A blank "bar" in the frame was
   the eduLevel control → implemented as DS `SegmentedControl` (Graduate/Undergraduate/High School)
   per the contract. `Select` + `SegmentedControl` render fine on web despite the `_FloatingPanel`
   type error. (Screen 4.)

### Assets / platform

9. **Icons are ~35 placeholder glyphs** (hand-authored, not real Figma exports). `arrowLeft`,
   `chevronLeft`, etc. exist but are approximations. Icon sizes are `sm`/`md`/`lg` = 16/20/24 ONLY —
   if Figma uses 28px there is no exact size; use `lg` (24) and note it.
10. **Device chrome is a Figma mock.** The iOS status bar (9:41 / notch) and home indicator in
    frames are NOT rebuilt — use `SafeAreaView` (`react-native-safe-area-context`) `edges` for insets.
11. **Fonts fall back to the OS font.** Graphik files aren't bundled; RN silently uses the system
    font. Type sizes/weights are correct; glyph shapes differ. Every screen inherits this until the
    licensed font is added.
    11a. **Avatars via the media flow.** Route both uploaded AND (eventually) preset avatars through
    `presign → S3 PUT → complete` to get a real `cdnUrl` for `avatarUrl`. `avatarMediaId` is a
    documented server-side no-op — only `avatarUrl` persists. Preset artwork should come as a
    bundled asset pack, not scraped from Figma (assets are ~200 vectors with expiring URLs).

### Fidelity / process

12. **Preserve copy verbatim, including quirks** (§3). e.g. "What should we call you ?" has a space
    before "?". Do not "correct" it.
13. **Live render currently blocked.** The app can't boot without `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`
    (`ClerkProvider` throws in `app/_layout.tsx`). Until a Clerk key/`.env` exists, Figma-accuracy
    checks are **structural** (measured values), not pixel-diff. Re-run the visual check once the app
    can boot. (A Clerk key was added 2026-07-14 — a live pass is now possible.)
14. **`typedRoutes: true` — regenerate route types after adding a route.** New route files aren't in
    `.expo/types/router.d.ts` until typegen runs; `router.push('/new/route')` fails typecheck until
    then. Run `expo start` once (Metro regenerates the types on startup) or the path errors.
15. **Two known environmental typecheck errors** (not from feature code): `components/ExternalLink.tsx`
    (starter template vs strict `Href`) and `hatch-ds/src/components/_FloatingPanel.tsx`
    (`React.cloneElement` under React 19 — the DS↔app version gap). The DS one is type-only /
    runtime-safe and must NOT be fixed by editing the DS (§3). Filter these out when reading a
    feature typecheck.

### Live-run findings (Expo web)

16. **Route folders need the ROOT Stack to hide the header.** A nested route folder (e.g.
    `app/onboarding/`) renders a redundant default nav header UNLESS the ROOT `app/_layout.tsx`
    Stack has `<Stack.Screen name="<folder>" options={{ headerShown:false }} />` — even when the
    nested `_layout` already sets `headerShown:false`. Caught live as a double header on screen 1.
17. **RN-Web `Pressable` + automation:** a synthesized single click does NOT trigger `onPress`.
    Dispatch a full `pointerdown → pointerup → click` sequence (the tool's `left_click` may not be
    enough). Not a code bug — the button works with a real gesture.
18. **RN-Web dev screenshots hang** (continuous rAF → no idle frame; ~30s timeout). For live
    verification use `read_page` (a11y tree) + `javascript_tool` (`elementFromPoint`, dispatched
    events, `location.pathname`) instead of pixel screenshots. Pixel-diff needs a workaround
    (e.g. a production/static web build, or reduced-motion).

/**
 * Opt-in Graphik font loader. NOT exported from `src/index.ts` — importing
 * this file requires the licensed font binaries to exist at
 * `assets/fonts/Graphik-{Regular,Medium}.otf` (see assets/fonts/README.md).
 * Metro only resolves `require()` calls for files actually reachable from
 * the bundle entry point, so as long as nothing imports this module, a repo
 * without the licensed files still builds and runs fine (Text just falls
 * back to the OS default font). Import this explicitly once the files exist.
 */
import { useFonts } from 'expo-font';

export function useHatchFonts(): boolean {
  const [loaded] = useFonts({
    'Graphik-Regular': require('../../assets/fonts/Graphik-Regular.otf'),
    'Graphik-Medium': require('../../assets/fonts/Graphik-Medium.otf'),
  });
  return loaded;
}

export default useHatchFonts;

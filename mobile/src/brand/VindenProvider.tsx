import type { ReactNode } from 'react'
import { useColorScheme } from 'react-native'
import { ThemeProvider } from '@shopify/restyle'
import { lightTheme, darkBrandTheme } from './brandTheme'

/** App-owned branding over the UI kit themes (see brandTheme.ts). */
export function VindenProvider({ children, mode }: { children: ReactNode; mode?: 'light' | 'dark' }) {
  const scheme = useColorScheme()
  return <ThemeProvider theme={(mode ?? scheme) === 'dark' ? darkBrandTheme : lightTheme}>{children}</ThemeProvider>
}

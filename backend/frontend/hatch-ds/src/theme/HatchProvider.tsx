/**
 * Single integration point for consuming apps. Wrap the app root once:
 *
 *   <HatchProvider>
 *     <RootNavigator />
 *   </HatchProvider>
 *
 * Follows the OS light/dark setting by default; override with `mode`.
 */
import React from 'react';
import { useColorScheme } from 'react-native';
import { ThemeProvider } from '@shopify/restyle';
import { theme } from './theme';
import { darkTheme } from './darkTheme';

export type HatchProviderProps = {
  children: React.ReactNode;
  /** Force a mode. Omit to follow the OS setting. */
  mode?: 'light' | 'dark';
};

export function HatchProvider({ children, mode }: HatchProviderProps) {
  const scheme = useColorScheme();
  const resolved = mode ?? (scheme === 'dark' ? 'dark' : 'light');
  return (
    <ThemeProvider theme={resolved === 'dark' ? darkTheme : theme}>
      {children}
    </ThemeProvider>
  );
}

export default HatchProvider;

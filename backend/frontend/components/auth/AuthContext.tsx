/**
 * AuthContext — carries the email across the auth flow screens (entry → login /
 * create-password → verify / reset). Clerk's own `useSignIn`/`useSignUp` hooks hold the
 * in-progress attempt across screens; this just holds the email for display/reuse.
 */
import React, { createContext, useContext, useMemo, useState } from 'react';

type AuthContextValue = {
  email: string;
  setEmail: (v: string) => void;
};

const Ctx = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [email, setEmail] = useState('');
  const value = useMemo(() => ({ email, setEmail }), [email]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuthFlow() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuthFlow must be used within an AuthProvider');
  return v;
}

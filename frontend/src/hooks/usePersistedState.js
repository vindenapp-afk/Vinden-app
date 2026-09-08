import { useEffect, useState } from 'react'

// Everything in this app lives in React state seeded from mock data — which
// means a page refresh used to wipe out anything you'd done (posts you
// wrote, jobs you saved, communities you joined, messages you sent). This
// hook is a drop-in replacement for useState that also mirrors the value to
// localStorage, so the mock "session" survives a reload the way a real
// backend would let it. It's still entirely client-side: nothing here talks
// to a server, it just remembers what the browser already had.
const STORAGE_PREFIX = 'hatch:'

function readStored(key, fallback) {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key)
    if (raw == null) return fallback
    return JSON.parse(raw)
  } catch {
    // Storage can be unavailable (private browsing, disabled, quota, a
    // non-browser environment) or hold corrupt JSON — fall back quietly
    // rather than breaking the app over a nice-to-have.
    return fallback
  }
}

export default function usePersistedState(key, initialValue) {
  const [state, setState] = useState(() => {
    const fallback = typeof initialValue === 'function' ? initialValue() : initialValue
    return readStored(key, fallback)
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(state))
    } catch {
      // Same graceful no-op as above — a failed write shouldn't crash the app.
    }
    // key is expected to be a stable, hardcoded string at each call site
    // (this hook mirrors useState's contract, not a keyed cache), so it's
    // intentionally left out of the dependency array here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  return [state, setState]
}

// Wipes every key this app has written, then reloads to the seeded mock
// data — the "start over" escape hatch for a build with no real backend to
// reset your account on. Exposed from Settings > Data & Legal.
export function resetPersistedState() {
  try {
    Object.keys(window.localStorage)
      .filter((k) => k.startsWith(STORAGE_PREFIX))
      .forEach((k) => window.localStorage.removeItem(k))
  } catch {
    // If storage isn't reachable there's nothing to clear.
  }
  window.location.href = '/'
}

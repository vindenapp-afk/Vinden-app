# Rendering audit: web and mobile (6 Nov 2026)

**Answer: the web app is client-side rendered.** No page is rendered on a server. Vite builds a static single-page app; nginx serves the same 892-byte `index.html` (an empty `<div id="root">`) for every URL, and React draws everything in the browser after the JavaScript loads and the user's session is checked. The mobile app is a React Native (Expo Router) app, so it renders natively on the device; there is no server rendering there either.

Measured on branch `redesign/dense-pro` against the local Docker stack (`http://localhost:8088`, which mirrors production topology), with Microsoft Edge driven by Playwright. Throttled runs use 150 ms latency, 1.6 Mbps down, 4x CPU slowdown (a mid-range phone on a slow mobile network).

## 1. How a page gets on screen today

```
browser ──GET /any/path──▶ edge nginx ──▶ web nginx: index.html (always the same, Cache-Control: no-store)
        ◀── 892 B shell: <div id="root"></div> + 4 scripts + 1 stylesheet
        ── download + run JS (react-dom, router, query, socket.io, Radix) ──
        ── GET /api/v1/auth/me (token from localStorage) ──
        ── lazy-load the route's code chunk (+ ~20 small shared chunks) ──
        ── GET the page's data (/feed/home, /profiles/:u, …) ──
        ▶ content painted
```

| Fact | Evidence |
|---|---|
| Build | `frontend/vite.config.js`, `infra/docker/Dockerfile.web` (Vite build → static files in nginx) |
| Server response | `/`, `/profile/ada`, `/jobs`, `/work/abc` all return the identical 892-byte shell, HTTP 200 |
| Routing | React Router in the browser (`frontend/src/App.jsx`), 51 routes, all `lazy()` except the shell |
| Data | TanStack Query with `useSuspenseQuery`, fetched from the browser after mount |
| Auth | Bearer token in `localStorage`, sent as `Authorization` header (`state/AuthProvider.jsx`, `packages/api/src/client.ts`); no cookie |
| Public API | None. Every read endpoint returns 401 without a token; only auth and health routes are `@Public()` |
| Signed-out experience | `App.jsx` renders only the login screen when `status === 'anonymous'`, for every URL |
| Mobile | Expo Router, native views; `app.json` has no web output setting (default single-page), web build is not deployed |

## 2. Measurements

Unthrottled (localhost):

| Page | First contentful paint | Largest contentful paint | Requests | Script files | API calls |
|---|---|---|---|---|---|
| `/` signed out | 208 ms | 544 ms | 15 | 8 | 0 |
| `/home` signed in | 88 ms | 508 ms | 38 | 25 | 6 |
| `/profile/ada` signed in | 92 ms | 460 ms | 32 | 21 | 4 |

Throttled (slow phone):

| Page | First paint (spinner only) | Largest contentful paint |
|---|---|---|
| `/` signed out | 6.5 s | 7.4 s |
| `/home` signed in | 6.6 s | **10.7 s** |
| `/profile/ada` signed in | 6.5 s | 9.5 s |

Throttled waterfall for `/home` (each step waits for the previous one):

| Step | Approx. time |
|---|---|
| Shell scripts download (largest `PhoneShell` chunk 4.0 s) | 0 → 4 s |
| Parse and run JS, then `GET /auth/me` | → 6.4 s |
| Route chunk `HomeFeedScreen` + ~20 shared chunks | → 9.4 s |
| `GET /feed/home`, `/profiles/admin`, `/jobs` | → 9.9 s |
| Feed painted | 10.7 s |

Bundle (production build):

| Item | Raw | Gzip |
|---|---|---|
| All JS (96 files) | 953 KB | 327 KB |
| Loaded before first paint (entry JS + CSS) | | **248 KB** |
| `PhoneShell` chunk (react-router 366K source, TanStack Query, Socket.IO, Radix menus) | 275 KB | 88 KB |
| `index` chunk (react-dom) | 228 KB | 71 KB |
| CSS (one file, mostly Radix Themes) | **686 KB** | 86 KB |
| Fonts: 4 Inter weights as `.woff` | 640 KB | (already compressed) |
| Empty-state PNGs `empty-work`, `empty-jobs` (shown at 140 px) | **911 KB** | |
| `public/onboarding-allset.png` | 411 KB | |

## 3. Findings

Severity: **High** = users feel it or it blocks a product goal; **Medium** = measurable cost; **Low** = hygiene.

### High

1. **Assets are served uncompressed through the edge.** `edge.nginx.conf` proxies `/` to the web container with nginx's default HTTP/1.0, and nginx only gzips HTTP/1.1 requests (`gzip_http_version 1.1`). Direct to the web container the entry JS is gzipped; through the edge it arrives as 205 KB instead of ~71 KB. All JS and CSS are affected (roughly 1.6 MB instead of ~410 KB). Production fronts this with CloudFront, which may compress on its own, but the stack is meant to mirror production. Fix: `proxy_http_version 1.1;` in the edge `location /` block (and/or `gzip_http_version 1.0;` in `web.nginx.conf`), plus precompressed `.br`/`.gz` files from the build.

2. **A four-step serial waterfall before content.** Shell JS → `/auth/me` → route chunk → page data. The route chunk is not requested until `/auth/me` returns, and data is not requested until the chunk runs. On a slow phone that is ~4 s of avoidable waiting. Fixes, in order of value: start loading the current route's chunk at the same time as `/auth/me` (call the `lazy()` import eagerly from the URL), start the page's main query in parallel too (TanStack `prefetchQuery` from a route-level loader), and merge the ~20 tiny shared chunks (icons, hooks, small components) into a few larger ones with `build.rollupOptions.output.manualChunks`, so each route costs one or two requests instead of twenty.

3. **Nothing is shareable or indexable.** Every URL is the same empty shell, there are no public API reads, and signed-out visitors only ever see the login screen. "Copy link" / "Share profile" sends people to a login page; link previews (Slack, LinkedIn, WhatsApp) show only "Vinden"; search engines index nothing. For a proof-of-work network whose value is showing work to people outside it, this is the most important product gap here. It needs a product decision on what is public (profiles? verified work?) before any rendering change.

### Medium

4. **First paint is a spinner.** Until JS runs and `/auth/me` returns, the user sees `RouteFallback`. A static app-shell skeleton in `index.html` (top bar and empty column drawn with plain HTML/CSS) would show structure in the first ~0.5 s on any network.

5. **Heavy static assets.** Empty-state PNGs total 911 KB for images displayed at 140 px; `onboarding-allset.png` is 411 KB. Convert to WebP/AVIF at 2x display size (~20–40 KB each). Fonts ship as `.woff` (640 KB); `.woff2` is ~30% smaller, and a single variable Inter file would replace all four.

6. **686 KB of CSS, render-blocking.** Radix Themes' full stylesheet is imported (`@radix-ui/themes/styles.css`). Radix publishes per-component CSS (`@radix-ui/themes/components.css`, `tokens/base.css`, `utilities.css`); importing only `tokens` + `components` and dropping unused utilities typically halves it.

7. **No page titles or meta per route.** `document.title` is always "Vinden"; browser tabs, history and bookmarks are indistinguishable. Set a title per screen (React 19 supports `<title>` inside components).

8. **No app-level error boundary.** `QueryBoundary` wraps data sections, but a render error outside one (shell, top bar, router) blanks the whole page. Wrap `<App />` in an error boundary with a reload action.

9. **Soft 404s.** The server returns 200 for any path, and the client catch-all redirects unknown paths to `/home`. Mistyped or dead links silently land on the feed.

10. **Socket.IO and the realtime client load before they are needed** (in the `PhoneShell` chunk, ~90 KB of source). It could be imported after first paint.

### Low

11. **No route-change announcement or focus move** for screen readers. After a client-side navigation, focus stays where it was and nothing is announced (WCAG 2.4.3 / 4.1.3 in an SPA). Move focus to the new page's `h1` on route change.

12. **No `<noscript>` message.** With JS off the page is blank.

13. **Token in `localStorage` with no Content-Security-Policy header.** Any XSS can read the token. This is also what blocks server rendering of signed-in pages (the server never sees the session). An `HttpOnly` cookie session plus a CSP would close both.

14. **Leftover mock state.** `App.jsx` still keeps a `usePersistedState('profile')` copy of the user in `localStorage` "until screens migrate off mock data"; the home screen reads it. Use the auth user directly.

## 4. Should it move to server-side rendering?

**Not for the signed-in app.** It is an authenticated, highly interactive tool (feeds, messaging, realtime). Server rendering it would need cookie sessions, a Node rendering tier and hydration work, and would mostly improve first paint, which findings 1, 2, 4 and 5 improve far more cheaply. Expected effect of those fixes on the throttled `/home`: roughly 10.7 s → 4–5 s.

**Yes for public pages, if the product wants them.** Public profiles and verified work pages are where server rendering (or static prerendering) pays off: real HTML for link previews and search, instant first paint for visitors without the app loaded. Options, lightest first:

| Option | What it is | Cost |
|---|---|---|
| A. Edge meta injection | nginx/edge function fills `<title>`/Open Graph tags into the shell for `/profile/:u` and `/work/:id` from a small public API | Small; fixes link previews only |
| B. Prerender public pages | A Node render of just the public routes (React `renderToString` or Vite SSR entry) behind the edge, client takes over after load | Medium; previews + SEO + fast first paint for visitors |
| C. Move the web app to a framework with SSR (Next.js / React Router framework mode) | Full server rendering with per-route loaders | Large; only worth it if public content becomes a major surface |

All three first need **public read endpoints** (and a privacy rule for what a signed-out visitor may see), because today every read requires a token.

## 5. Recommended order

| # | Change | Effort | Effect |
|---|---|---|---|
| 1 | Edge `proxy_http_version 1.1` (compression) | Minutes | ~1.2 MB less per cold load |
| 2 | Parallelise route chunk + data with `/auth/me`; fewer tiny chunks | Hours | ~3–4 s less on slow phones |
| 3 | Compress images, `.woff2` fonts, slimmer Radix CSS | Hours | ~1.5 MB less, faster first paint |
| 4 | HTML skeleton in `index.html`, per-route titles, root error boundary, focus on navigation | Hours | Perceived speed, resilience, accessibility |
| 5 | Decide what is public; add public read endpoints | Product decision + days | Unblocks sharing |
| 6 | Option A or B for public profiles/work | Days | Link previews, SEO |
| 7 | Cookie sessions + CSP | Days | Security; prerequisite for any signed-in SSR |

## Method

- Static review: `frontend/index.html`, `vite.config.js`, `App.jsx`, `main.jsx`, `state/AuthProvider.jsx`, `packages/api/src/client.ts`, `infra/docker/Dockerfile.web`, `infra/edge/*.conf`, backend `@Public()` routes, `mobile/app.json`.
- Live checks with `curl` against the stack for headers, body size and encoding (edge vs. direct to the web container).
- Production build sizes from `dist/assets` (raw and gzip level 5); chunk composition from a sourcemap build.
- Browser timings from `performance` paint/navigation entries and a `largest-contentful-paint` observer, with Chrome DevTools Protocol network and CPU throttling.
- Scripts: `.local/dev/pw/perf.mjs` and `shot.mjs` (local, not committed).

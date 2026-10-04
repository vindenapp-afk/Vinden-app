# Comments and post action icons

Updated 4 October 2026.

Post action icons now render from inline SVG paths in `ActionIcon.tsx`, removing asynchronous PNG loading from the options sheet. The circular blue/red action styling is retained. Browser checks deliberately blocked raster image requests and verified all seven visible action icons still had rendered SVG paths.

Comments use the supplied `Hatch_02_Home/Home/Comment` reference: white background, author avatars, readable text, author badges, indented replies, reply actions and heart counts. The composer is white with a rounded field, a visible inline send icon and safe-area padding. Replies send the selected parent comment ID; cancellation restores top-level composition. The composer enforces the server's 1,000-character limit, prevents duplicate submissions, preserves failed drafts and reports errors. Comment deletion requires confirmation. Pagination and refresh controls now expose the existing infinite-query functionality.

Verified at 320px and 393px: icons with image loading disabled, empty state, posting and reload, like/unlike, reply/cancel, failed-write recovery, and delete confirmation/cancel. No browser runtime errors. These browser tests use isolated API fixtures. Seven separate Docker-backed content integration tests passed, including real comment nesting. Backend unit regression: 887 passed. Mobile TypeScript and web export passed. Native interactions and keyboard behavior on the physical Android phone remain unobserved.

Evidence: `.local/reliability/comments-browser/report.json`, screenshots, `comments-content-integration.json`, and pre-main regression logs. Run `scripts/qa/comments-browser.cjs` after exporting Expo web to `.local/reliability/comments-web`.

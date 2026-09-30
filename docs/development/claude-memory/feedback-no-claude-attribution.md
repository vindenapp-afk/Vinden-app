---
name: feedback-no-claude-attribution
description: "Commits and pushes must carry only the user's name — never a Claude co-author trailer or Claude attribution"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 3eee6f08-c0a7-4622-9d16-44238bb202cd
  modified: 2026-09-30T19:16:52.005Z
---

Commits/pushes for this repo (github.com/vindenapp-afk/Vinden-app, `origin`, branch `main`) must appear under the user's name (Piyush Soni) only — no `Co-Authored-By: Claude` trailer, no "Generated with Claude Code" line in commit messages or PR descriptions.

**Why:** user said "don't push using claude name use my name only" (2026-10-01). This is their actual repo. It overrides the default attribution reminder in the system prompt.

**How to apply:** write commit messages without any Claude trailer; author/committer is already the user's git identity. Before pushing, check `git log origin/main..HEAD --format=%B | grep -i claude` is empty. Only push when the user says to. Commits 48b07bb and 5268f98 were pushed with the trailer at the user's explicit okay (2026-10-01) — pre-existing exception, don't repeat.

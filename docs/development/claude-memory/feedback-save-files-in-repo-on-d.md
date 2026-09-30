---
name: feedback-save-files-in-repo-on-d
description: "Keep all generated files (scripts, diagrams, logs, screenshots, audits) inside D:\\Vinden-app, never on C: temp/scratchpad"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 3eee6f08-c0a7-4622-9d16-44238bb202cd
  modified: 2026-09-30T19:38:10.752Z
---

Put every file I generate inside the repo on D: (`D:\Vinden-app`), not in the C: scratchpad or temp dir.

**Why:** user said (2026-10-01) "no need to save in C storage, save them in D storage in this folder", and again "from now on ... don't store anything in C storage, keep all this in this repo which is in D storage". This is a STANDING rule for every session, not a one-off cleanup.

**Also applies to:** build/test/run logs (redirect to `.local/logs/`, never `/tmp`), downloaded files (e.g. Gradle zip — keep in `.local/downloads/`), screenshots, generated scripts, temp probes. Use `D:\Vinden-app\.local\` for anything not meant to be committed (it is gitignored).

**How to apply:** deliverables go under `docs/` (architecture → `docs/architecture/`, audits → `docs/audit/`, evidence screenshots → `docs/development/device-verification/`); throwaway logs/temp output go in `D:\Vinden-app\.local\` (gitignored). Don't write to `/tmp`, `%TEMP%` or the session scratchpad. Unavoidable C: locations: this memory dir (Claude Code's own), `~/.gradle` (Gradle cache), Android SDK/AVD, harness task-output files. See [[feedback-no-claude-attribution]] for commit rules.

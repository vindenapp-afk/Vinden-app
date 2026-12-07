#!/usr/bin/env bash
# Release-bundle guard for the Android app (run from the repo root).
# EXPO_PUBLIC_* values are inlined at build time, so a dev token or a dev-only
# API host must never reach a production export. Plain JS (--no-bytecode)
# because strings are not greppable in Hermes .hbc; --clear because Metro's
# transform cache otherwise reuses values inlined by an earlier export.
set -euo pipefail

out=.local/ci-android-js
token=SENTINEL-ci-dev-token-not-a-secret
api=https://api.ci.example/api/v1

(
  cd apps/mobile
  EXPO_PUBLIC_API_URL="$api" \
  EXPO_PUBLIC_WS_URL=https://api.ci.example \
  EXPO_PUBLIC_DEV_TOKEN="$token" \
    node ../../node_modules/expo/bin/cli export --platform android --no-bytecode --clear --output-dir "../../$out"
)

node scripts/mobile/check-release-bundle.mjs "$out" --forbid "$token" --require "$api"

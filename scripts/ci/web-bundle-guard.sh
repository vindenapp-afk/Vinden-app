#!/usr/bin/env bash
# Release-bundle guard for the web client (run from apps/web/). VITE_* values
# are inlined at build time; a production build made with a dev token in its
# environment must not contain it. The API URL check proves the build saw the
# environment at all.
set -euo pipefail

out=../../.local/ci-web-guard
token=SENTINEL-ci-web-dev-token-not-a-secret
api=https://api.ci.example/api/v1

VITE_DEV_TOKEN="$token" VITE_API_URL="$api" \
  node ../../node_modules/vite/bin/vite.js build --outDir "$out" --emptyOutDir

grep -rqF "$api" "$out" || { echo 'expected API URL missing: build did not use the environment'; exit 1; }
if grep -rqF "$token" "$out"; then echo 'dev token reached the production web bundle'; exit 1; fi
echo 'web release bundle check: OK'

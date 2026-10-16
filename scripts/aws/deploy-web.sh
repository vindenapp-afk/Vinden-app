#!/usr/bin/env bash
# Release the web client (Vite SPA) to S3 + CloudFront. Runs in the
# hatch-<env>-deploy-web CodeBuild project, which sets WEB_BUCKET and
# CLOUDFRONT_DISTRIBUTION_ID.
#
# The SPA is same-origin with the API (CloudFront routes /api/* and
# /socket.io/* to the ALB), so no API URL is baked into the bundle and one
# build runs anywhere.
set -euo pipefail

: "${WEB_BUCKET:?}" "${CLOUDFRONT_DISTRIBUTION_ID:?}"

npm ci --workspace frontend --include-workspace-root --ignore-scripts
npm run build --workspace frontend

# Fingerprinted assets are immutable; the HTML shell must never be cached, so
# it is uploaded last and invalidated explicitly.
aws s3 sync frontend/dist "s3://$WEB_BUCKET" --delete \
  --exclude index.html --cache-control "public,max-age=31536000,immutable"
aws s3 cp frontend/dist/index.html "s3://$WEB_BUCKET/index.html" \
  --cache-control "no-store" --content-type "text/html; charset=utf-8"

aws cloudfront create-invalidation --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" \
  --paths "/index.html" "/" --query 'Invalidation.Id' --output text

#!/usr/bin/env bash
# Log Docker in to Docker Hub when the build has credentials (CodeBuild injects
# DOCKERHUB_USERNAME / DOCKERHUB_TOKEN from Secrets Manager when the cicd
# module's dockerhub_secret_arn is set). CodeBuild shares egress IPs, so
# anonymous pulls can hit Docker Hub's rate limit. Without credentials: no-op.
set -euo pipefail

if [ -n "${DOCKERHUB_TOKEN:-}" ] && [ -n "${DOCKERHUB_USERNAME:-}" ]; then
  printf '%s' "$DOCKERHUB_TOKEN" | docker login --username "$DOCKERHUB_USERNAME" --password-stdin
else
  echo 'docker-login: no Docker Hub credentials, pulling anonymously'
fi

#!/bin/bash
set -e
# Run from services/api/ — infra/ lives at the repo root, hence ../../infra.
docker compose -f ../../infra/docker/docker-compose.yml up -d
sleep 3
# npx prisma migrate dev -> this will be run manually first
# Create MinIO bucket
docker compose -f ../../infra/docker/docker-compose.yml exec minio \
  sh -c 'mc alias set local http://localhost:9000 minioadmin minioadmin 2>/dev/null || true'
echo "✅ Dev stack ready. Run: npm run dev"

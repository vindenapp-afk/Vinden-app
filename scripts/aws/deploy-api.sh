#!/usr/bin/env bash
# Release the API, worker, migrate and ai images to ECS. Runs in the
# hatch-<env>-deploy-api CodeBuild project (pipeline Deploy stage), which sets:
#   ECR_API_REPOSITORY_URL ECR_AI_REPOSITORY_URL ECS_CLUSTER ECS_SERVICE_API
#   ECS_SERVICE_WORKER ECS_SERVICE_AI MIGRATE_TASK_FAMILY PRIVATE_SUBNET_IDS
#   APP_SECURITY_GROUP_ID API_BASE_URL
# and CODEBUILD_RESOLVED_SOURCE_VERSION (the commit sha being released).
#
# Flow: build + push images tagged :<sha> (ECR tags are immutable, so a re-run
# of the same commit reuses the pushed image) → register task definition
# revisions pointing at it → run the one-off migration task → roll api +
# worker + ai (deployment circuit breaker rolls back failed health checks) →
# smoke-check that /health reports the new sha.
set -euo pipefail

SHA="${CODEBUILD_RESOLVED_SOURCE_VERSION:?commit sha}"
for v in ECR_API_REPOSITORY_URL ECR_AI_REPOSITORY_URL ECS_CLUSTER ECS_SERVICE_API \
         ECS_SERVICE_WORKER ECS_SERVICE_AI MIGRATE_TASK_FAMILY PRIVATE_SUBNET_IDS \
         APP_SECURITY_GROUP_ID API_BASE_URL; do
  [ -n "${!v:-}" ] || { echo "deploy-api: $v is not set" >&2; exit 1; }
done

API_IMAGE="$ECR_API_REPOSITORY_URL:$SHA"
AI_IMAGE="$ECR_AI_REPOSITORY_URL:$SHA"
echo "Releasing $SHA"

# ── Images ──────────────────────────────────────────────────────────────────
aws ecr get-login-password | docker login --username AWS --password-stdin "${ECR_API_REPOSITORY_URL%%/*}"

# Single-platform image manifests (no BuildKit provenance index): ECS and the
# ECR scanner both handle a plain amd64 manifest.
provenance=()
if docker buildx version >/dev/null 2>&1; then provenance=(--provenance=false); fi

build_and_push() { # <image> <docker build args...>
  local image="$1"; shift
  local repo="${image%:*}"; repo="${repo#*/}"
  if aws ecr describe-images --repository-name "$repo" --image-ids "imageTag=$SHA" >/dev/null 2>&1; then
    echo "$image already pushed; reusing it"
    return
  fi
  docker build "${provenance[@]}" -t "$image" "$@"
  docker push "$image"
}

build_and_push "$API_IMAGE" -f infra/docker/Dockerfile.api backend
build_and_push "$AI_IMAGE" backend/ai-service

# ── Task definitions ────────────────────────────────────────────────────────
# api, worker and migrate run the SAME Node image: deploying api without worker
# would leave workers on old code against a migrated schema, so they always
# roll together. IMAGE_TAG feeds the version /health reports.
register() { # <family> <image> <set IMAGE_TAG: true|false>
  aws ecs describe-task-definition --task-definition "$1" --query taskDefinition > td.json
  jq --arg IMAGE "$2" --arg TAG "$SHA" --argjson SET_TAG "$3" '
    .containerDefinitions[0].image = $IMAGE |
    (if $SET_TAG then
       .containerDefinitions[0].environment =
         ([.containerDefinitions[0].environment[]? | select(.name != "IMAGE_TAG")]
          + [{"name": "IMAGE_TAG", "value": $TAG}])
     else . end) |
    del(.taskDefinitionArn, .revision, .status, .requiresAttributes,
        .compatibilities, .registeredAt, .registeredBy)' td.json > td-new.json
  aws ecs register-task-definition --cli-input-json file://td-new.json \
    --query taskDefinition.taskDefinitionArn --output text
  rm -f td.json td-new.json
}

for family in "$ECS_SERVICE_API" "$ECS_SERVICE_WORKER" "$MIGRATE_TASK_FAMILY"; do
  register "$family" "$API_IMAGE" true
done
register "$ECS_SERVICE_AI" "$AI_IMAGE" false

# ── Migrations ──────────────────────────────────────────────────────────────
# FIRST, as a one-off Fargate task: forward-only + expand/contract, so the
# still-running old code keeps working against the new schema while rolling.
task_arn=$(aws ecs run-task \
  --cluster "$ECS_CLUSTER" \
  --task-definition "$MIGRATE_TASK_FAMILY" \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[$PRIVATE_SUBNET_IDS],securityGroups=[$APP_SECURITY_GROUP_ID],assignPublicIp=DISABLED}" \
  --overrides '{"containerOverrides":[{"name":"api","command":["node_modules/.bin/prisma","migrate","deploy"]}]}' \
  --query 'tasks[0].taskArn' --output text)
echo "migration task: $task_arn"
aws ecs wait tasks-stopped --cluster "$ECS_CLUSTER" --tasks "$task_arn"
exit_code=$(aws ecs describe-tasks --cluster "$ECS_CLUSTER" --tasks "$task_arn" \
  --query 'tasks[0].containers[0].exitCode' --output text)
echo "migration exit code: $exit_code"
[ "$exit_code" = "0" ] || { echo 'migration failed; services were not rolled' >&2; exit 1; }

# ── Roll services ───────────────────────────────────────────────────────────
for service in "$ECS_SERVICE_API" "$ECS_SERVICE_WORKER" "$ECS_SERVICE_AI"; do
  aws ecs update-service --cluster "$ECS_CLUSTER" --service "$service" \
    --task-definition "$service" --force-new-deployment \
    --query 'service.serviceName' --output text
done
# The waiter gives up after 10 minutes; a second round covers a slow roll.
aws ecs wait services-stable --cluster "$ECS_CLUSTER" \
  --services "$ECS_SERVICE_API" "$ECS_SERVICE_WORKER" "$ECS_SERVICE_AI" ||
aws ecs wait services-stable --cluster "$ECS_CLUSTER" \
  --services "$ECS_SERVICE_API" "$ECS_SERVICE_WORKER" "$ECS_SERVICE_AI"

# ── Smoke check ─────────────────────────────────────────────────────────────
# /health reports IMAGE_TAG as "version": proves the NEW build is serving, not
# just that something answers.
for _ in $(seq 1 10); do
  body=$(curl -fsS "$API_BASE_URL/api/v1/health" || true)
  echo "$body"
  if grep -q '"status":"ok"' <<<"$body" && grep -q "\"version\":\"$SHA\"" <<<"$body"; then
    echo "deploy-api: $SHA is live"
    exit 0
  fi
  sleep 10
done
echo 'deploy-api: smoke check failed' >&2
exit 1

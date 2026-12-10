#!/usr/bin/env bash
# Run the project's CI checks on this machine. There is no hosted CI workflow in the repo: this script is the
# CI, run by hand or as a pre-push hook (see --install-hook).
#
#   bash scripts/ci/local.sh                 only the areas changed against origin/development (default)
#   bash scripts/ci/local.sh all             everything below
#   bash scripts/ci/local.sh backend frontend    just those areas
#   bash scripts/ci/local.sh --install-hook  run the changed areas automatically before every `git push`
#
# Areas: tooling  secrets  backend  api  ai  frontend  mobile  sandbox
# Needs: Node 22, and Docker for secrets (pinned gitleaks image) and ai (builds the sidecar image, runs its pytest suite). `npm ci` runs once if node_modules is missing
# (several GB: delete the node_modules folders when you are done). Unit tests: services/api (node:test), packages/api-client
# (route contract + mappers), services/ai (pytest) and services/sandbox-runner (node:test, no Docker needed).
# The stack E2E is separate: node scripts/stack/e2e.mjs against a running stack.
set -uo pipefail
cd "$(dirname "$0")/../.."
export CI=true HUSKY=0 MSYS_NO_PATHCONV=1
BASE="${CI_BASE:-origin/development}"

if [ "${1:-}" = "--install-hook" ]; then
  hook=.git/hooks/pre-push
  printf '#!/usr/bin/env bash\nexec bash "$(git rev-parse --show-toplevel)/scripts/ci/local.sh"\n' > "$hook"
  chmod +x "$hook"; echo "installed $hook (remove it to stop). Skip once with: git push --no-verify"; exit 0
fi

want=("$@")
if [ ${#want[@]} -eq 0 ]; then
  git fetch -q origin 2>/dev/null || true
  files="$(git diff --name-only "$BASE"...HEAD 2>/dev/null; git diff --name-only; git ls-files --others --exclude-standard)"
  has() { echo "$files" | grep -Eq "$1"; }
  want=(tooling secrets)
  has '^(services/api/|packages/|package(-lock)?\.json|docs/api/|docs/architecture/generated/)' && want+=(backend)
  has '^services/ai/' && want+=(ai)
  has '^(packages/|services/api/src/modules/|apps/web/src/|apps/mobile/(src|app)/|package(-lock)?\.json)' && want+=(api)
  has '^(apps/web/|packages/|package(-lock)?\.json|scripts/ci/)' && want+=(frontend)
  has '^(apps/mobile/|packages/|package(-lock)?\.json|scripts/mobile/|scripts/ci/)' && want+=(mobile)
  has '^services/sandbox-runner/' && want+=(sandbox)
elif [ "${want[0]}" = all ]; then
  want=(tooling secrets backend api ai frontend mobile sandbox)
fi
echo "areas: ${want[*]}"

failed=(); passed=(); skipped=()
need_install() { [ -d node_modules ] || { echo "node_modules missing: npm ci"; npm ci || return 1; }; }
run() { # name, command...
  local name="$1"; shift
  echo; echo "=================== $name"
  if "$@"; then passed+=("$name"); else failed+=("$name"); fi
}

tooling()  { node scripts/docs/check-links.cjs && for f in scripts/ci/*.sh; do bash -n "$f" || return 1; done; }
ai()       { docker build -q -t hatch-ai:ci services/ai >/dev/null && docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD/services/ai:/app" -w /app hatch-ai:ci python -m pytest -q -p no:cacheprovider; }
secrets()  { docker run --rm -v "$PWD:/repo" -w /repo zricethezav/gitleaks:v8.21.2 detect --source . --config .gitleaks.toml --redact --no-banner; }
backend()  { need_install && (cd services/api && npx prisma generate && npm run typecheck && npm run lint && npm test); }
api()      { need_install && npm run typecheck -w packages/api-client && npm test -w packages/api-client; }
frontend() { need_install && (cd apps/web && npm run lint && npm run build && bash ../../scripts/ci/web-bundle-guard.sh); }
sandbox()  { node --test services/sandbox-runner/test/*.test.mjs; }
mobile()   { need_install && (cd apps/mobile && npm run typecheck && npm run check:contrast && node ../../node_modules/expo/bin/cli export --platform web --output-dir ../../.local/ci-web && node ../../node_modules/expo/bin/cli export --platform android --output-dir ../../.local/ci-android) && bash scripts/ci/android-bundle-guard.sh; }
for area in "${want[@]}"; do
  case "$area" in
    tooling|secrets|backend|api|ai|frontend|mobile|sandbox) run "$area" "$area" ;;
    *) echo "unknown area: $area"; skipped+=("$area") ;;
  esac
done

echo; echo "=================== SUMMARY"
[ ${#passed[@]}  -gt 0 ] && echo "passed : ${passed[*]}"
[ ${#skipped[@]} -gt 0 ] && echo "skipped: ${skipped[*]}"
[ ${#failed[@]}  -gt 0 ] && { echo "FAILED : ${failed[*]}"; exit 1; }
echo "all selected checks passed"

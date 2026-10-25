#!/usr/bin/env bash
# Run the pull-request CI checks on this machine. Same commands as .github/workflows/ci.yml, so it works with
# or without GitHub Actions (for example while Actions billing is blocked).
#
#   bash scripts/ci/local.sh                 only the areas changed against origin/development (default)
#   bash scripts/ci/local.sh all             everything below
#   bash scripts/ci/local.sh backend frontend    just those areas
#   bash scripts/ci/local.sh --install-hook  run the changed areas automatically before every `git push`
#
# Areas: tooling  secrets  backend  frontend  mobile  design  ai  terraform
# Needs: Node 22, and Docker for secrets and terraform (it pulls pinned images). `npm ci` runs once if node_modules is missing
# (several GB: delete the node_modules folders when you are done). ai needs `pip install -r backend/ai-service/requirements.txt`.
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
  has '^(backend/|packages/|package(-lock)?\.json|docs/api/|docs/architecture/generated/)' && want+=(backend)
  has '^(frontend/|packages/|package(-lock)?\.json|scripts/ci/)' && want+=(frontend)
  has '^(mobile/|packages/|design-system/|package(-lock)?\.json|scripts/mobile/|scripts/ci/)' && want+=(mobile)
  has '^(design-system/|package(-lock)?\.json)' && want+=(design)
  has '^backend/ai-service/' && want+=(ai)
  has '^(infra/terraform/|scripts/aws/)' && want+=(terraform)
elif [ "${want[0]}" = all ]; then
  want=(tooling secrets backend frontend mobile design ai terraform)
fi
echo "areas: ${want[*]}"

failed=(); passed=(); skipped=()
need_install() { [ -d node_modules ] || { echo "node_modules missing: npm ci"; npm ci || return 1; }; }
run() { # name, command...
  local name="$1"; shift
  echo; echo "=================== $name"
  if "$@"; then passed+=("$name"); else failed+=("$name"); fi
}

tooling()  { node scripts/docs/check-links.cjs && for f in scripts/ci/*.sh scripts/aws/deploy-*.sh; do bash -n "$f" || return 1; done; }
secrets()  { docker run --rm -v "$PWD:/repo" -w /repo zricethezav/gitleaks:v8.21.2 detect --source . --config .gitleaks.toml --redact --no-banner; }
backend()  { need_install && (cd backend && npx prisma generate && npm run typecheck && npm run lint && node ../node_modules/jest/bin/jest.js --runInBand); }
frontend() { need_install && (cd frontend && npm run lint && node ../node_modules/vitest/vitest.mjs run --maxWorkers=1 --testTimeout=15000 && npm run build && bash ../scripts/ci/web-bundle-guard.sh); }
mobile()   { need_install && (cd mobile && npm run typecheck && node ../node_modules/expo/bin/cli export --platform web --output-dir ../.local/ci-web && node ../node_modules/expo/bin/cli export --platform android --output-dir ../.local/ci-android) && node --test scripts/mobile/check-release-bundle.test.mjs && bash scripts/ci/android-bundle-guard.sh; }
design()   { need_install && (cd design-system && npm run typecheck && npm run verify && npm run lint && git diff --exit-code -- src/theme/tokens.ts INDEX.md); }
ai()       { (cd backend/ai-service && python -m pytest tests -q); }
terraform() {
  local img=hashicorp/terraform:1.9.8 cache="${HATCH_TF_PLUGIN_CACHE:-$HOME/.cache/hatch-terraform/plugin-cache}"
  mkdir -p "$cache"
  docker run --rm -v "$PWD/infra/terraform:/tf" -w /tf "$img" fmt -check -recursive || return 1
  for d in environments/production environments/staging bootstrap; do
    echo "--- validate $d"
    # a throw-away copy keeps this machine's real .terraform folders untouched
    rm -rf .local/tfv && mkdir -p ".local/tfv/$d"
    cp -r infra/terraform/modules .local/tfv/modules
    tar -C "infra/terraform/$d" --exclude=.terraform -cf - . | tar -C ".local/tfv/$d" -xf -
    docker run --rm -v "$PWD/.local/tfv:/w" -v "$cache:/plugin-cache" -e TF_PLUGIN_CACHE_DIR=/plugin-cache -w "/w/$d" --entrypoint sh "$img"       -c "terraform init -backend=false -input=false >/dev/null && terraform validate" || { rm -rf .local/tfv; return 1; }
  done
  rm -rf .local/tfv
  node --test scripts/aws/staging-admin.test.mjs scripts/aws/secret-set.test.mjs scripts/aws/tf.test.mjs
}

for area in "${want[@]}"; do
  case "$area" in
    tooling|secrets|backend|frontend|mobile|design|ai|terraform) run "$area" "$area" ;;
    *) echo "unknown area: $area"; skipped+=("$area") ;;
  esac
done

echo; echo "=================== SUMMARY"
[ ${#passed[@]}  -gt 0 ] && echo "passed : ${passed[*]}"
[ ${#skipped[@]} -gt 0 ] && echo "skipped: ${skipped[*]}"
[ ${#failed[@]}  -gt 0 ] && { echo "FAILED : ${failed[*]}"; exit 1; }
echo "all selected checks passed"

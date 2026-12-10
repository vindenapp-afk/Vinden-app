# services/sandbox-runner: sandbox prototype (off by default)

Runs a submitted project's own build and tests at its locked commit in throwaway containers (no network, read-only root, non-root, CPU/memory/pids/time limits). It holds the Docker socket, so it is a **local prototype only**: read [the threat model](../../docs/security/sandbox-threat-model.md) first.

```sh
SANDBOX_ALLOW_FIXTURES=true docker compose -f infra/docker/docker-compose.yml --profile sandbox up -d --build sandbox-runner
node services/sandbox-runner/selfcheck.mjs      # isolation checks on local fixtures
node --test services/sandbox-runner/test/*.test.mjs   # unit tests
```

| File | What it does |
|---|---|
| `server.mjs` | HTTP API (`POST /run`), job lifecycle, cleanup |
| `lib.mjs` | stack detection, commands, Docker arguments, test-count parsing |
| `fixtures/` | harmless local projects for the self-check |

The API calls it only when `SANDBOX_ENABLED=true` (refused in production).

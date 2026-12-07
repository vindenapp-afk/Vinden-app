# Sandbox verification: threat model and prototype status

Status: **local prototype, off by default** (`SANDBOX_ENABLED=false`; refused at boot when `NODE_ENV=production`). Not approved for production. Blueprint section 3.1 says isolation must be proven by security testing before running hostile code on shared infrastructure; this document records what exists and what is still missing.

## What it does

For a GitHub-submitted work, after verification completes, the API emits `work.sandbox.requested`. `SandboxWorker` sends the repository URL, the locked commit SHA and the author's GitHub token to `sandbox-runner` (compose profile `sandbox`). The runner:

1. downloads the tarball at that exact commit (the token is used only here, by the runner process);
2. detects the stack from top-level files (Node, Python, Go);
3. **deps phase**: a fresh container from a digest-pinned runtime image installs dependencies (`npm ci --ignore-scripts`, `pip install --target`, `go mod download`) with network access and a 5-minute limit;
4. **test phase**: the deps container is committed to a throwaway image, and a second fresh container runs the project's own test command with **no network**, a **read-only root filesystem**, a **non-root user** (65534) and a 5-minute limit;
5. returns build status, passed/failed counts and the last 4 KB of output; containers and the throwaway image are always removed.

Results land in `sandbox_runs` and feed the *functional correctness* dimension of the assessment report. Without a run that dimension is reported as "not assessed", never as zero.

Code: `services/sandbox-runner/` (runner, fixtures, self-check), `services/api/src/workers/sandbox.worker.ts`.

## Assets and trust boundaries

| Asset | Where | Exposure |
|---|---|---|
| Candidate code (untrusted) | job containers | runs as uid 65534, no capabilities |
| Author's GitHub token | API → runner process memory | never passed into a job container, never stored or logged |
| Docker daemon | runner via `/var/run/docker.sock` | **equivalent to root on the host** |
| Host kernel | shared by every runc container | single kernel boundary |
| Other services' data | Postgres, Redis, MinIO on the compose network | job containers are not on that network |

## Controls in the prototype

| Threat | Control | Verified by |
|---|---|---|
| Exfiltration / attacks from test code | test phase `--network none` | `hostile` fixture: fetch to 1.1.1.1 fails |
| Tampering with the image or code under test | `--read-only` root, writes only to `/tmp` tmpfs | `hostile`: writes to `/work` and `/etc` fail |
| Privilege escalation | `--cap-drop ALL`, `no-new-privileges`, uid 65534 | `hostile`: not root |
| Fork bomb | `--pids-limit 256` | `hostile`: spawning 400 processes is refused |
| Memory exhaustion | `--memory 512m` = swap | `hostile`: unbounded allocation is killed |
| CPU / hang | `--cpus 1`, wall-clock kill | `timeout` fixture: killed at the limit |
| Huge repositories | 50 MB tarball cap, 64 KB output cap | code review |
| Install-time scripts | npm `--ignore-scripts` | code review |
| Path tricks in fixture names | name allowlist | self-check |
| Unauthorised use of the runner | service token (constant-time compare), port bound to 127.0.0.1 | self-check |
| Token leakage | token only in the runner's HTTP call to GitHub; a cross-origin redirect drops the header | unit test (worker), code review |

Run the checks: `SANDBOX_ALLOW_FIXTURES=true docker compose -f infra/docker/docker-compose.yml --profile sandbox up -d --build sandbox-runner`, then `node services/sandbox-runner/selfcheck.mjs` (6 checks; all passed on 9 Dec 2026, Docker Desktop on WSL2, runc).

## Known gaps (why this is not production-ready)

1. **Shared kernel.** runc containers share the host kernel; a kernel exploit escapes. Production needs a stronger boundary: gVisor (`runsc`), Kata/Firecracker microVMs, or a separate disposable VM per job. Only `runc` is available on the development machine.
2. **Docker socket.** The runner can start any container with any mounts, so compromising the runner is root on the host. Production should run jobs through an isolated execution service (a dedicated host or VM pool, or a managed sandbox API) that the API reaches over the network, never a socket on shared infrastructure.
3. **Deps-phase network is open.** Installing dependencies needs the network; the prototype gives it unrestricted egress for 5 minutes. The blueprint asks for an allowlist (package registries only) via an egress proxy, and for caching immutable dependency artifacts.
4. **Disk.** The test phase writes only to a 256 MB tmpfs, but the deps phase can write to the container layer without a quota (overlay2 without project quotas).
5. **Malicious tests can lie.** The project's own tests decide pass/fail; platform-maintained and AI-generated tests (blueprint 3) are not built yet.
6. **Stack coverage.** Node, Python and Go only; anything else is `unsupported`.
7. **Single job at a time**, no queue fairness or per-user quota beyond the free project limit.
8. **Timing.** If the sandbox finishes after the interview, the assessment report (built once at interview end) does not include it.

Approval to enable this anywhere but a developer's machine needs gaps 1 to 3 closed and an external review of the isolation.

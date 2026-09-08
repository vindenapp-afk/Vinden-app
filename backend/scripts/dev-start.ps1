<#
.SYNOPSIS
  Launches the Hatch local dev stack across separate terminal windows. Portable: no paths,
  ports, or tool locations are hardcoded to one machine.

.DESCRIPTION
  Opens three terminal windows:
    1. Hatch API      - prisma migrate deploy -> prisma generate -> npm run dev  (http://localhost:<ApiPort>/api/v1)
    2. ngrok          - ngrok http <ApiPort>  (public tunnel for Clerk webhooks)
    3. Hatch Frontend - cd frontend; npm run start  (Expo)

  Portability:
    - Repo root is derived from the script's own location ($PSScriptRoot), so it works
      wherever the repo is cloned, under any user account.
    - Re-launches windows using the SAME PowerShell edition running this script
      (Windows PowerShell 5.1 `powershell.exe` OR PowerShell 7 `pwsh`), auto-detected.
    - Detects `docker compose` (v2) vs `docker-compose` (v1).
    - Resolves ngrok from PATH, else falls back to `npx ngrok`, else prints install help.
    - Detects the machine's current LAN IP and each service's actual port (API port
      allocated to the next free one if busy; MinIO port read from Docker), then
      rewrites EXPO_PUBLIC_API_URL (frontend/.env) and S3_ENDPOINT (.env) so a
      physical device can always reach the API and MinIO after a DHCP IP change.

  Docker infra (Postgres :5433, Redis :6379/:6380, MinIO :9000, Mailhog :8025) is brought
  up automatically: the script verifies the daemon, checks each service, and runs
  `docker compose up -d` if any are missing, then waits for Postgres to accept connections
  before launching the API (so migrations don't race container startup). Pass -SkipInfra
  to skip the compose up (verify-only).

  Migrations default to `prisma migrate deploy` (applies existing migrations only). Do NOT
  use `prisma migrate dev` for routine startup on this repo: the full-text-search `tsv`
  column and its indexes are managed via raw SQL and are invisible to Prisma, so
  `migrate dev` re-generates a destructive drift migration that DROPs them. Use -MigrateDev
  only when you deliberately intend to author a new migration.

.PARAMETER ApiPort
  Port the API listens on (and that ngrok tunnels). Default 3000.

.PARAMETER SkipInfra
  Do not run `docker compose up -d` even if infra services are missing (verify-only).

.PARAMETER MigrateDev
  Use `prisma migrate dev` instead of the safer `prisma migrate deploy`. See warning above.

.EXAMPLE
  ./scripts/dev-start.ps1
.EXAMPLE
  ./scripts/dev-start.ps1 -SkipInfra -ApiPort 3000
#>
[CmdletBinding()]
param(
  [int]$ApiPort = 3000,
  [switch]$SkipInfra,
  [switch]$MigrateDev
)

$ErrorActionPreference = 'Stop'

# Repo root = parent of this script's folder (portable; no hardcoded user path).
$RepoRoot = Split-Path -Parent $PSScriptRoot
$Compose  = Join-Path $RepoRoot 'infra/docker/docker-compose.yml'

# The PowerShell executable running THIS script, so spawned windows match the edition
# (pwsh.exe on PS7, powershell.exe on Windows PowerShell 5.1). Falls back by edition.
$PsExe = (Get-Process -Id $PID).Path
if ([string]::IsNullOrWhiteSpace($PsExe)) {
  $PsExe = if ($PSVersionTable.PSEdition -eq 'Core') { 'pwsh' } else { 'powershell' }
}

Write-Host "Hatch dev launcher" -ForegroundColor Cyan
Write-Host "  repo root : $RepoRoot" -ForegroundColor DarkGray
Write-Host "  shell     : $PsExe" -ForegroundColor DarkGray

function Assert-OnPath {
  param([string]$Name, [string]$InstallHint)
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    Write-Host "  ERROR: '$Name' not found on PATH. $InstallHint" -ForegroundColor Red
    return $false
  }
  return $true
}

# --- Required tooling ---------------------------------------------------------
$ok = $true
if (-not (Assert-OnPath 'docker' 'Install Docker Desktop: https://www.docker.com/products/docker-desktop')) { $ok = $false }
if (-not (Assert-OnPath 'node'   'Install Node.js LTS: https://nodejs.org')) { $ok = $false }
if (-not (Assert-OnPath 'npm'    'npm ships with Node.js: https://nodejs.org')) { $ok = $false }
if (-not $ok) { exit 1 }

# --- Verify Docker daemon is running ------------------------------------------
Write-Host "Checking Docker daemon..." -ForegroundColor Yellow
docker info *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Host "  Docker is installed but not running. Start Docker Desktop and retry." -ForegroundColor Red
  exit 1
}
Write-Host "  Docker is running." -ForegroundColor Green

# --- Detect docker compose flavor (v2 plugin vs v1 standalone) ----------------
$ComposePrefix = $null
docker compose version *> $null
if ($LASTEXITCODE -eq 0) {
  $ComposePrefix = 'docker compose'
} elseif (Get-Command 'docker-compose' -ErrorAction SilentlyContinue) {
  $ComposePrefix = 'docker-compose'
}

# --- Infra services: verify, auto-start if missing ----------------------------
# Check each critical infra service by its published host port. Checking the whole
# set (not just Postgres) means a partially-down stack — e.g. Postgres up but
# MinIO/Redis exited 8h ago — is caught too; compose up -d is idempotent, so
# already-running containers are untouched.
function Get-MissingInfra {
  $required = [ordered]@{
    'Postgres'    = 5433
    'Redis cache' = 6379
    'Redis queue' = 6380
    'MinIO'       = 9000
  }
  $missing = @()
  foreach ($svc in $required.Keys) {
    $port = $required[$svc]
    $hit  = docker ps --filter "publish=$port" --format "{{.Names}}"
    if ([string]::IsNullOrWhiteSpace($hit)) {
      $missing += ('{0} (:{1})' -f $svc, $port)
    } else {
      Write-Host ('  infra ok: {0,-11} :{1} -> {2}' -f $svc, $port, $hit) -ForegroundColor Green
    }
  }
  return ,$missing
}

$missing = Get-MissingInfra
if ($missing.Count -gt 0) {
  if ($SkipInfra) {
    Write-Host "  WARNING: not detected: $($missing -join ', ') (-SkipInfra: leaving as-is)." -ForegroundColor Yellow
  } elseif (-not $ComposePrefix) {
    Write-Host "  ERROR: infra missing ($($missing -join ', ')) and neither 'docker compose' nor 'docker-compose' is available." -ForegroundColor Red
    exit 1
  } else {
    Write-Host "Starting infra services ($ComposePrefix up -d)..." -ForegroundColor Yellow
    # docker compose writes its progress ("Container ... Started") to stderr, which at
    # $ErrorActionPreference='Stop' would promote to a terminating error and abort the
    # launcher even on a successful up. Run it in a child scope with a relaxed
    # preference (so progress still prints) and gate success on the exit code instead.
    & {
      $ErrorActionPreference = 'Continue'
      Invoke-Expression "$ComposePrefix -f `"$Compose`" up -d"
    }
    if ($LASTEXITCODE -ne 0) { Write-Host "  compose up failed." -ForegroundColor Red; exit 1 }
    Write-Host "  Infra services started." -ForegroundColor Green

    # Wait for Postgres to actually accept TCP connections before spawning the API
    # window — freshly started containers publish the port before the server is
    # ready, and `prisma migrate deploy` would fail with P1001 if it races that.
    Write-Host "  Waiting for Postgres (:5433) to accept connections..." -ForegroundColor Yellow
    $deadline = [DateTime]::UtcNow.AddSeconds(60)
    $pgReady = $false
    while ([DateTime]::UtcNow -lt $deadline) {
      $client = New-Object System.Net.Sockets.TcpClient
      try {
        if ($client.ConnectAsync('127.0.0.1', 5433).Wait(2000)) { $pgReady = $true; break }
      } catch {} finally { $client.Dispose() }
      Start-Sleep -Seconds 1
    }
    if ($pgReady) {
      Write-Host "  Postgres is ready." -ForegroundColor Green
    } else {
      Write-Host "  WARNING: Postgres did not become reachable within 60s; the API window may fail with P1001." -ForegroundColor Yellow
    }
  }
}

# --- Detect LAN IP + service ports, sync env URLs ------------------------------
# A physical device must reach the API and MinIO via this machine's LAN IP, and
# that IP changes with DHCP (the classic "worked yesterday" breakage). Detect the
# current IP, detect each service's actual port, and rewrite the URL lines in the
# env files so they never go stale. Both windows launched below start fresh, so
# they pick the new values up.

function Get-LanIPv4 {
  # Prefer the interface that owns the default route (the one the router/phone sees),
  # so VM/virtual adapters (192.168.56.x etc.) don't win.
  try {
    $route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction Stop |
      Sort-Object -Property RouteMetric, ifMetric | Select-Object -First 1
    $ip = (Get-NetIPAddress -InterfaceIndex $route.ifIndex -AddressFamily IPv4 -ErrorAction Stop |
      Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -ne '127.0.0.1' } |
      Select-Object -First 1).IPAddress
    if ($ip) { return $ip }
  } catch {}
  # Fallback: first private-range address (may pick a virtual adapter).
  (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -match '^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)' } |
    Select-Object -First 1).IPAddress
}

function Test-PortListening {
  param([int]$Port)
  [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Set-EnvLine {
  # Replaces (or appends) `KEY=VALUE` in an env file, only writing when it changed.
  param([string]$File, [string]$Key, [string]$Value)
  if (-not (Test-Path $File)) {
    Write-Host "  NOTE: $File not found; skipped $Key." -ForegroundColor Yellow
    return
  }
  $content = [System.IO.File]::ReadAllText($File)
  # [^\r\n]* (not .*$): with (?m), .* would swallow the \r of CRLF line endings,
  # breaking the changed/unchanged comparison below.
  $pattern = "(?m)^[ \t]*$([regex]::Escape($Key))[ \t]*=[^\r\n]*"
  $line    = "$Key=$Value"
  $match   = [regex]::Match($content, $pattern)
  if (-not $match.Success) {
    $content = $content.TrimEnd() + [Environment]::NewLine + $line + [Environment]::NewLine
  } elseif ($match.Value -cne $line) {
    $content = [regex]::Replace($content, $pattern, $line)
  } else {
    return  # already correct
  }
  [System.IO.File]::WriteAllText($File, $content)
  Write-Host "  env sync: $Key = $Value  ($(Split-Path $File -Leaf))" -ForegroundColor Green
}

$LanIp = Get-LanIPv4
if (-not $LanIp) {
  Write-Host "  WARNING: could not detect a LAN IPv4 address; env URLs left unchanged." -ForegroundColor Yellow
} else {
  Write-Host "  LAN IP    : $LanIp" -ForegroundColor DarkGray

  # API port: use -ApiPort if free; if something already listens there (e.g. an old
  # API window still running), allocate the next free port so both stacks can coexist.
  if (Test-PortListening $ApiPort) {
    $requested = $ApiPort
    while (Test-PortListening $ApiPort) { $ApiPort++ }
    Write-Host "  WARNING: port $requested is busy (old API still running?) - allocated $ApiPort instead." -ForegroundColor Yellow
    Write-Host "           Close the old API window and re-run if you wanted $requested." -ForegroundColor Yellow
  }

  # MinIO port: ask Docker for the actually-published host port instead of assuming
  # 9000. Isolated in a child scope with a relaxed ErrorActionPreference so a failure
  # here (minio down, compose hiccup) can NEVER halt the launcher — at the script-level
  # $ErrorActionPreference='Stop', the native command's stderr ("service minio is not
  # running") is otherwise promoted to a terminating error. Falls back to 9000.
  $MinioPort = 9000
  if ($ComposePrefix) {
    $portOut = & {
      $ErrorActionPreference = 'SilentlyContinue'
      Invoke-Expression "$ComposePrefix -f `"$Compose`" port minio 9000" 2>$null
    }
    if ($LASTEXITCODE -eq 0 -and $portOut -match ':(\d+)\s*$') { $MinioPort = [int]$Matches[1] }
  }

  Set-EnvLine -File (Join-Path $RepoRoot '.env')          -Key 'S3_ENDPOINT'         -Value "http://${LanIp}:${MinioPort}"
  Set-EnvLine -File (Join-Path $RepoRoot 'frontend/.env') -Key 'EXPO_PUBLIC_API_URL' -Value "http://${LanIp}:${ApiPort}/api/v1"
}

# --- Resolve ngrok command (PATH -> npx fallback -> install help) -------------
if (Get-Command ngrok -ErrorAction SilentlyContinue) {
  $NgrokCmd = "ngrok http $ApiPort"
} elseif (Get-Command npx -ErrorAction SilentlyContinue) {
  Write-Host "  NOTE: 'ngrok' not on PATH; using 'npx ngrok' (first run may download it)." -ForegroundColor Yellow
  $NgrokCmd = "npx --yes ngrok http $ApiPort"
} else {
  $NgrokCmd = "Write-Host 'ngrok not found. Install: npm i -g ngrok  (or https://ngrok.com/download)' -ForegroundColor Red"
}

# --- Clerk webhook secret sanity check ----------------------------------------
$envFile = Join-Path $RepoRoot '.env'
if (Test-Path $envFile) {
  if (-not (Select-String -Path $envFile -Pattern '^\s*CLERK_WEBHOOK_SECRET\s*=\s*whsec_.+' -Quiet)) {
    Write-Host "  NOTE: CLERK_WEBHOOK_SECRET is unset/placeholder in .env - webhooks will fail signature checks." -ForegroundColor Yellow
  }
} else {
  Write-Host "  NOTE: no .env found at repo root (copy .env.example to .env)." -ForegroundColor Yellow
}

# --- Helper: open a new terminal window running a command ---------------------
function Start-DevTerminal {
  param([string]$Title, [string]$Command)
  $script = "`$Host.UI.RawUI.WindowTitle = '$Title'; Set-Location '$RepoRoot'; $Command"
  Start-Process -FilePath $PsExe -ArgumentList @('-NoExit', '-NoProfile', '-Command', $script) | Out-Null
  Write-Host "  launched: $Title" -ForegroundColor Green
}

Write-Host "Opening terminals..." -ForegroundColor Yellow

# --- 1. Backend API window ----------------------------------------------------
if ($MigrateDev) {
  $backendCmd = 'npx prisma migrate dev; if ($?) { npm run dev }'
} else {
  $backendCmd = 'npx prisma migrate deploy; if ($?) { npx prisma generate; npm run dev }'
}
# Real env vars beat the .env file (config module merges process.env last), so the
# API listens on the detected/allocated port even if .env still says PORT=3000.
$backendCmd = ('$env:PORT=''{0}''; ' -f $ApiPort) + $backendCmd
Start-DevTerminal -Title 'Hatch API' -Command $backendCmd

# --- 2. ngrok tunnel window ---------------------------------------------------
Start-DevTerminal -Title 'ngrok' -Command $NgrokCmd

# --- 3. Expo frontend window --------------------------------------------------
Start-DevTerminal -Title 'Hatch Frontend' -Command "Set-Location 'frontend'; npm run start"

# --- Reminder -----------------------------------------------------------------
Write-Host ""
Write-Host "All terminals launched." -ForegroundColor Cyan
Write-Host "Next: copy the ngrok https URL and add it in Clerk -> Webhooks:" -ForegroundColor Cyan
Write-Host "  https://<your-ngrok>/api/v1/webhooks/clerk   (events: user.created, user.updated, user.deleted)" -ForegroundColor Cyan
Write-Host "Then set CLERK_WEBHOOK_SECRET=whsec_... in .env; the API window hot-reloads on save." -ForegroundColor Cyan
Write-Host "Frontend: press 'w' (web), 'i' (iOS sim), or 'a' (Android) in the Expo window." -ForegroundColor Cyan

# --- P.S. firewall note for MinIO uploads --------------------------------------
# Phones upload post images DIRECTLY to MinIO (:9000) via presigned URLs. Node
# gets a firewall exception for :3000 on first run, but :9000 is published by
# Docker Desktop's port proxy, which has none — so image uploads from a physical
# device silently time out while everything else works. Skip the note if the
# allow rule is already present (the lookup needs no elevation, but if it fails
# for any reason we still print the note rather than hide it).
$fwRule = try { Get-NetFirewallRule -DisplayName 'Hatch-dev-MinIO-9000' -ErrorAction Stop } catch { $null }
if (-not $fwRule) {
  Write-Host ""
  Write-Host "P.S. Image uploads from a phone need MinIO's port opened in Windows Firewall (one-time, admin PowerShell):" -ForegroundColor Yellow
  Write-Host "  New-NetFirewallRule -DisplayName Hatch-dev-MinIO-9000 -Direction Inbound -Protocol TCP -LocalPort 9000 -Action Allow -Profile Any" -ForegroundColor Yellow
}

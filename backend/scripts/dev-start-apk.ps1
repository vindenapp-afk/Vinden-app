<#
.SYNOPSIS
  Starts the backend for a COMPILED APK (installed on a physical phone) -- infra,
  migrations, the API, and optionally ngrok tunnels -- then verifies that what the
  APK was built with still matches what is actually being served.

.DESCRIPTION
  This is the sibling of dev-start.ps1, for a different workflow. Use:

    dev-start.ps1      when you run the app through the Expo dev server (Metro).
    dev-start-apk.ps1  (this) when you run an installed .apk built by EAS.

  Three things make the compiled-APK case genuinely different, and each one is a
  silent failure if you get it wrong:

  1. THE URL IS BAKED IN. EXPO_PUBLIC_* values are inlined into the JS bundle at
     build time. Editing frontend/.env does NOTHING to an installed APK -- so this
     script does not touch that file. Instead it reads frontend/eas.json, compares
     the profile's EXPO_PUBLIC_API_URL against the address it is really serving on,
     and tells you plainly whether the installed APK can still reach you or needs
     rebuilding. That check is the whole point of this script.

  2. MEDIA IS A SECOND ENDPOINT. Phones upload straight to MinIO via presigned PUT
     and load images from it, so :9000 must be reachable too, and S3_ENDPOINT must
     be the address the PHONE will use. Get it wrong and every API call succeeds
     while every image is blank -- presigned URLs are signed for a specific host, so
     a mismatch fails signature validation, not just routing.

  3. IN TUNNEL MODE BOTH PORTS NEED TO BE REACHABLE. dev-start.ps1 tunnels only
     :3000 (enough for Clerk webhooks); an APK on mobile data also needs MinIO.
     ngrok's free plan grants ONE static domain and no longer issues random URLs,
     so starting two tunnels binds both to the same hostname -- ngrok pools them
     and load-balances, and roughly half of every request reaches the wrong
     service (MinIO answers API calls with 403 AccessDenied XML, so the app says
     "Api request failed" while curl-ing /health returns perfect JSON). This
     script therefore tunnels a single path-routing proxy (scripts/dev-tunnel-mux.js)
     unless you pass -MinioDomain, which implies you have a second domain to use.

  Modes:
    -Mode lan     (default) phone on the same Wi-Fi; serves on this machine's LAN IP.
    -Mode tunnel  phone anywhere; starts ngrok for :ApiPort and :9000 over HTTPS.

  NOT required either way: a Clerk webhook tunnel. The auth guard does just-in-time
  user provisioning (provisionUserFromClerk in src/common/guards/auth.guard.ts), so
  first sign-in creates the row without the webhook. (The webhook still matters in
  production for user.updated / user.deleted.)

.PARAMETER Mode
  'lan' (default) or 'tunnel'.

.PARAMETER ApiPort
  Port the API listens on. Default 3000.

.PARAMETER ApiDomain
  ngrok reserved/static domain for the API, e.g. my-api.ngrok-free.app. STRONGLY
  recommended in tunnel mode: without it ngrok issues a random URL on every start,
  which means rebuilding the APK every single time. ngrok's free tier includes one
  static domain.

.PARAMETER MinioDomain
  ngrok reserved/static domain for MinIO (:9000). Only worth passing if your plan
  actually has a second domain; without it, API and MinIO share one domain via the
  local path-routing proxy, which needs no second endpoint.

.PARAMETER MuxPort
  Local port for that proxy. Default 4100. Only used when -MinioDomain is absent.

.PARAMETER EasProfile
  Which frontend/eas.json build profile this run should match. Defaults to the mode
  name ('lan' or 'tunnel').

.PARAMETER UpdateEasProfile
  Write the detected URL back into that eas.json profile. Useful in tunnel mode
  without static domains -- it still means rebuilding, but at least the profile is
  correct when you do.

.PARAMETER SkipInfra
  Do not run `docker compose up -d` even if infra is missing (verify only).

.PARAMETER Check
  Diagnose only: report what WOULD happen and, most usefully, whether the installed
  APK still points at this machine -- without starting containers, writing .env,
  starting ngrok, or launching the API. Answers "do I need to rebuild?" in seconds.

.EXAMPLE
  ./scripts/dev-start-apk.ps1
.EXAMPLE
  ./scripts/dev-start-apk.ps1 -Mode tunnel -ApiDomain hatch-api.ngrok-free.app -MinioDomain hatch-cdn.ngrok-free.app
#>
[CmdletBinding()]
param(
  [ValidateSet('lan', 'tunnel')][string]$Mode = 'lan',
  [int]$ApiPort = 3000,
  [string]$ApiDomain,
  [string]$MinioDomain,
  [int]$MuxPort = 4100,
  [string]$EasProfile,
  [switch]$UpdateEasProfile,
  [switch]$SkipInfra,
  [switch]$Check
)

if ($Check) { $SkipInfra = $true }

$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$Compose  = Join-Path $RepoRoot 'infra/docker/docker-compose.yml'
$EnvFile  = Join-Path $RepoRoot '.env'
$EasFile  = Join-Path $RepoRoot 'frontend/eas.json'
if (-not $EasProfile) { $EasProfile = $Mode }

$PsExe = (Get-Process -Id $PID).Path
if ([string]::IsNullOrWhiteSpace($PsExe)) {
  $PsExe = if ($PSVersionTable.PSEdition -eq 'Core') { 'pwsh' } else { 'powershell' }
}

function Write-Step { param([string]$Text) Write-Host $Text -ForegroundColor Yellow }
function Write-Ok   { param([string]$Text) Write-Host "  $Text" -ForegroundColor Green }
function Write-Warn { param([string]$Text) Write-Host "  $Text" -ForegroundColor Yellow }
function Write-Err  { param([string]$Text) Write-Host "  $Text" -ForegroundColor Red }
function Write-Dim  { param([string]$Text) Write-Host "  $Text" -ForegroundColor DarkGray }

Write-Host "Hatch -- backend for a compiled APK ($Mode mode)" -ForegroundColor Cyan
Write-Dim "repo root : $RepoRoot"
Write-Dim "profile   : $EasProfile (frontend/eas.json)"

# --- Required tooling ---------------------------------------------------------
function Assert-OnPath {
  param([string]$Name, [string]$Hint)
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    Write-Err "ERROR: '$Name' not found on PATH. $Hint"
    return $false
  }
  return $true
}

$ok = $true
if (-not (Assert-OnPath 'docker' 'Install Docker Desktop: https://www.docker.com/products/docker-desktop')) { $ok = $false }
if (-not (Assert-OnPath 'node'   'Install Node.js LTS: https://nodejs.org')) { $ok = $false }
if (-not (Assert-OnPath 'npm'    'npm ships with Node.js')) { $ok = $false }
if (-not $ok) { exit 1 }

# --- Docker daemon ------------------------------------------------------------
Write-Step "Checking Docker daemon..."
docker info *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Err "Docker is installed but not running. Start Docker Desktop and retry."
  exit 1
}
Write-Ok "Docker is running."

$ComposePrefix = $null
docker compose version *> $null
if ($LASTEXITCODE -eq 0) {
  $ComposePrefix = 'docker compose'
} elseif (Get-Command 'docker-compose' -ErrorAction SilentlyContinue) {
  $ComposePrefix = 'docker-compose'
}

# --- Infra --------------------------------------------------------------------
# ai-service is included here (dev-start.ps1 omits it): verification and resume
# parsing 500 without it, and the API's production boot guards do not apply in
# development, so a missing sidecar fails at request time rather than at boot.
function Get-MissingInfra {
  $required = [ordered]@{
    'Postgres'    = 5433
    'Redis cache' = 6379
    'Redis queue' = 6380
    'MinIO'       = 9000
    'ai-service'  = 8000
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
    Write-Warn "not detected: $($missing -join ', ') (-SkipInfra: leaving as-is)."
  } elseif (-not $ComposePrefix) {
    Write-Err "infra missing ($($missing -join ', ')) and no docker compose available."
    exit 1
  } else {
    Write-Step "Starting infra ($ComposePrefix up -d)..."
    & {
      $ErrorActionPreference = 'Continue'
      Invoke-Expression "$ComposePrefix -f `"$Compose`" up -d"
    }
    if ($LASTEXITCODE -ne 0) { Write-Err "compose up failed."; exit 1 }
    Write-Ok "Infra started."

    Write-Step "Waiting for Postgres (:5433)..."
    $deadline = [DateTime]::UtcNow.AddSeconds(60)
    $pgReady = $false
    while ([DateTime]::UtcNow -lt $deadline) {
      $client = New-Object System.Net.Sockets.TcpClient
      try {
        if ($client.ConnectAsync('127.0.0.1', 5433).Wait(2000)) { $pgReady = $true; break }
      } catch {} finally { $client.Dispose() }
      Start-Sleep -Seconds 1
    }
    if ($pgReady) { Write-Ok "Postgres ready." } else { Write-Warn "Postgres not reachable in 60s; migrations may fail with P1001." }
  }
}

# --- Helpers ------------------------------------------------------------------
function Get-LanIPv4 {
  # Prefer the interface owning the default route, so Hyper-V/VirtualBox adapters
  # (172.18.x, 192.168.56.x) never win over the real Wi-Fi address.
  try {
    $route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction Stop |
      Sort-Object -Property RouteMetric, ifMetric | Select-Object -First 1
    $ip = (Get-NetIPAddress -InterfaceIndex $route.ifIndex -AddressFamily IPv4 -ErrorAction Stop |
      Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -ne '127.0.0.1' } |
      Select-Object -First 1).IPAddress
    if ($ip) { return $ip }
  } catch {}
  (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -match '^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)' } |
    Select-Object -First 1).IPAddress
}

function Test-PortListening {
  param([int]$Port)
  [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Set-EnvLine {
  param([string]$File, [string]$Key, [string]$Value)
  if (-not (Test-Path $File)) { Write-Warn "NOTE: $File not found; skipped $Key."; return }
  $content = [System.IO.File]::ReadAllText($File)
  # [^\r\n]* rather than .* so CRLF endings survive the comparison intact.
  $pattern = "(?m)^[ \t]*$([regex]::Escape($Key))[ \t]*=[^\r\n]*"
  $line    = "$Key=$Value"
  $match   = [regex]::Match($content, $pattern)
  if (-not $match.Success) {
    $content = $content.TrimEnd() + [Environment]::NewLine + $line + [Environment]::NewLine
  } elseif ($match.Value -cne $line) {
    $content = [regex]::Replace($content, $pattern, $line)
  } else { return }
  [System.IO.File]::WriteAllText($File, $content)
  Write-Ok "env sync: $Key = $Value"
}

function Get-EnvValue {
  param([string]$File, [string]$Key)
  if (-not (Test-Path $File)) { return $null }
  $m = [regex]::Match([System.IO.File]::ReadAllText($File), "(?m)^[ \t]*$([regex]::Escape($Key))[ \t]*=[ \t]*([^\r\n]*)")
  if ($m.Success) { return $m.Groups[1].Value.Trim() }
  return $null
}

function Get-MinioHostPort {
  $port = 9000
  if ($ComposePrefix) {
    $out = & {
      $ErrorActionPreference = 'SilentlyContinue'
      Invoke-Expression "$ComposePrefix -f `"$Compose`" port minio 9000" 2>$null
    }
    if ($LASTEXITCODE -eq 0 -and $out -match ':(\d+)\s*$') { $port = [int]$Matches[1] }
  }
  return $port
}

# --- Resolve the origins the PHONE will use -----------------------------------
$MinioPort = Get-MinioHostPort

if (Test-PortListening $ApiPort) {
  Write-Warn "port $ApiPort is already listening -- an old API window is probably still running."
  Write-Warn "Close it first: this script does not reallocate the port, because the APK's URL is fixed."
}

$ApiOrigin   = $null
$MinioOrigin = $null
$NgrokJob    = $null

if ($Mode -eq 'lan') {
  $LanIp = Get-LanIPv4
  if (-not $LanIp) { Write-Err "Could not detect a LAN IPv4 address."; exit 1 }
  Write-Dim "LAN IP    : $LanIp"
  $ApiOrigin   = "http://${LanIp}:${ApiPort}"
  $MinioOrigin = "http://${LanIp}:${MinioPort}"
}
else {
  if (-not (Get-Command ngrok -ErrorAction SilentlyContinue)) {
    Write-Err "ngrok not found on PATH. Install it: https://ngrok.com/download  (then 'ngrok config add-authtoken <token>')"
    exit 1
  }

  # ONE DOMAIN, TWO SERVICES. Without a second reserved domain, every tunnel this
  # agent opens resolves to the same hostname and ngrok load-balances between them,
  # so requests reach whichever service wins the coin toss. Tunnel a single local
  # proxy instead and let it route by path -- unambiguous here, because the API
  # owns only /api/* and /socket.io/* while MinIO paths are all bucket-prefixed.
  $UseMux    = -not $MinioDomain
  $TunnelPort = if ($UseMux) { $MuxPort } else { $ApiPort }

  # Reuse an agent that is already up (its local API answers on 4040) rather than
  # starting a second one -- the free plan allows only one agent session, and a
  # second start fails with an error that reads like an auth problem.
  $existing = $null
  try { $existing = Invoke-RestMethod -Uri 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 2 } catch {}

  # A previously-started agent may be the broken two-tunnels-one-domain shape that
  # this script used to create. Reusing it would reproduce the exact bug, so refuse.
  if ($existing -and $existing.tunnels.Count -gt 1) {
    $urls = @($existing.tunnels | Where-Object { $_.proto -eq 'https' } | ForEach-Object { $_.public_url } | Sort-Object -Unique)
    if ($urls.Count -eq 1) {
      Write-Err "The running ngrok agent has multiple tunnels sharing ONE hostname ($($urls[0]))."
      Write-Err "ngrok load-balances across them, so about half of all requests hit the wrong"
      Write-Err "service -- MinIO answers API calls with 403 AccessDenied and the app reports"
      Write-Err "'Api request failed'. Close the ngrok window and re-run this script; it will"
      Write-Err "start a single tunnel in front of the path-routing proxy instead."
      exit 1
    }
  }

  if ($UseMux -and -not $Check) {
    # Start the proxy before ngrok, so the tunnel never points at a dead port.
    if (Test-PortListening $MuxPort) {
      Write-Ok "path-routing proxy already listening on :$MuxPort."
    } else {
      Write-Step "Starting path-routing proxy (:$MuxPort -> api :$ApiPort + minio :$MinioPort)..."
      $muxJs   = Join-Path $PSScriptRoot 'dev-tunnel-mux.js'
      $muxCmd  = ("`$env:MUX_PORT='{0}'; `$env:MUX_API_PORT='{1}'; `$env:MUX_MINIO_PORT='{2}'; node `"{3}`"" -f $MuxPort, $ApiPort, $MinioPort, $muxJs)
      $muxInit = "`$Host.UI.RawUI.WindowTitle = 'hatch tunnel mux'; $muxCmd"
      Start-Process -FilePath $PsExe -ArgumentList @('-NoExit', '-NoProfile', '-Command', $muxInit) | Out-Null

      $deadline = [DateTime]::UtcNow.AddSeconds(15)
      while ([DateTime]::UtcNow -lt $deadline -and -not (Test-PortListening $MuxPort)) { Start-Sleep -Milliseconds 500 }
      if (Test-PortListening $MuxPort) { Write-Ok "proxy up on :$MuxPort." }
      else { Write-Err "proxy did not start within 15s -- check the 'hatch tunnel mux' window."; exit 1 }
    }
  }

  if ($existing -and $existing.tunnels.Count -gt 0) {
    Write-Warn "an ngrok agent is already running -- reusing its tunnels."
  } elseif ($Check) {
    Write-Err "Check mode: no ngrok agent is running, so the public URL cannot be determined."
    Write-Err "Start the tunnels first (run without -Check), or use -Mode lan."
    exit 1
  } else {
    $cfg = Join-Path $env:TEMP 'hatch-ngrok.yml'
    $lines = @('version: "3"', 'tunnels:', '  api:', '    proto: http', "    addr: $TunnelPort")
    if ($ApiDomain)   { $lines += "    domain: $ApiDomain" }
    if (-not $UseMux) {
      $lines += @('  minio:', '    proto: http', "    addr: $MinioPort")
      $lines += "    domain: $MinioDomain"
    }
    [System.IO.File]::WriteAllLines($cfg, $lines)

    # Merge with the user's own config so the authtoken is picked up.
    $userCfg = Join-Path $env:LOCALAPPDATA 'ngrok\ngrok.yml'
    $cfgArgs = "--config `"$cfg`""
    if (Test-Path $userCfg) { $cfgArgs = "--config `"$userCfg`" --config `"$cfg`"" }

    if ($UseMux) { Write-Step "Starting ngrok (one tunnel -> proxy :$MuxPort)..." }
    else         { Write-Step "Starting ngrok (api :$ApiPort + minio :$MinioPort)..." }
    $script = "`$Host.UI.RawUI.WindowTitle = 'ngrok (hatch)'; ngrok start --all $cfgArgs"
    Start-Process -FilePath $PsExe -ArgumentList @('-NoExit', '-NoProfile', '-Command', $script) | Out-Null

    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    while ([DateTime]::UtcNow -lt $deadline) {
      Start-Sleep -Seconds 2
      try { $existing = Invoke-RestMethod -Uri 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 2 } catch { $existing = $null }
      if ($existing -and $existing.tunnels.Count -gt 0) { break }
    }
  }

  if (-not $existing -or $existing.tunnels.Count -eq 0) {
    Write-Err "ngrok did not report any tunnels within 30s. Check the ngrok window for the real error."
    Write-Err "Common causes: no authtoken configured, or the plan does not allow 2 simultaneous endpoints."
    Write-Err "Fallback: run this script with -Mode lan, or tunnel only the API and accept broken images."
    exit 1
  }

  foreach ($t in $existing.tunnels) {
    if ($t.proto -ne 'https') { continue }
    if ($UseMux) {
      # One tunnel serves both; the proxy behind it decides by path.
      if ($t.config.addr -match ":$TunnelPort$") { $ApiOrigin = $t.public_url; $MinioOrigin = $t.public_url }
    } else {
      if ($t.config.addr -match ":$ApiPort$")   { $ApiOrigin   = $t.public_url }
      if ($t.config.addr -match ":$MinioPort$") { $MinioOrigin = $t.public_url }
    }
  }

  if (-not $ApiOrigin) { Write-Err "No https tunnel found for :$TunnelPort."; exit 1 }
  if (-not $MinioOrigin) {
    Write-Warn "No tunnel for MinIO (:$MinioPort) -- API calls will work but EVERY IMAGE WILL BE BLANK,"
    Write-Warn "and uploads will fail. Add a second endpoint, or use -Mode lan."
  }

  # Two distinct services must never answer on one hostname without the proxy in
  # between -- that is the load-balanced coin toss this script exists to prevent.
  if (-not $UseMux -and $MinioOrigin -and $ApiOrigin -eq $MinioOrigin) {
    Write-Err "ngrok gave the API and MinIO tunnels the SAME hostname ($ApiOrigin)."
    Write-Err "It will load-balance between them, so about half of all requests reach the wrong"
    Write-Err "service and the app fails intermittently. -MinioDomain '$MinioDomain' was probably"
    Write-Err "not accepted by your plan. Drop -MinioDomain and re-run: one tunnel plus the"
    Write-Err "path-routing proxy serves both correctly on a single domain."
    exit 1
  }

  if ($UseMux) {
    Write-Ok "api   -> $ApiOrigin/api/v1  (via proxy :$MuxPort)"
    Write-Ok "minio -> $MinioOrigin/<bucket>/...  (same host, routed by path)"
  } else {
    Write-Ok "api   -> $ApiOrigin"
    if ($MinioOrigin) { Write-Ok "minio -> $MinioOrigin" }
  }

  if (-not $ApiDomain) {
    Write-Warn "No -ApiDomain given: this URL is random and dies with the agent, so the APK"
    Write-Warn "needs rebuilding on every restart. Claim ngrok's free static domain to stop that."
  }
}

# --- Backend env --------------------------------------------------------------
# S3_ENDPOINT must be what the PHONE resolves: presigned URLs are signed per-host,
# so a localhost value fails signature validation from the device, not just routing.
Write-Step "Syncing backend .env..."
if ($MinioOrigin) {
  if ($Check) {
    $current = Get-EnvValue -File $EnvFile -Key 'S3_ENDPOINT'
    if ($current -eq $MinioOrigin) { Write-Ok "S3_ENDPOINT already $MinioOrigin" }
    else { Write-Warn "would set S3_ENDPOINT = $MinioOrigin  (currently '$current')" }
  } else {
    Set-EnvLine -File $EnvFile -Key 'S3_ENDPOINT' -Value $MinioOrigin
  }
}

$nodeEnv = Get-EnvValue -File $EnvFile -Key 'NODE_ENV'
if ($nodeEnv -eq 'production') {
  Write-Err "NODE_ENV=production with a local stack cannot boot: the production guard rejects S3_ENDPOINT"
  Write-Err "(it selects MinIO). Set NODE_ENV=development in .env."
  exit 1
}
$cdn = Get-EnvValue -File $EnvFile -Key 'CLOUDFRONT_DOMAIN'
if (-not [string]::IsNullOrWhiteSpace($cdn)) {
  Write-Warn "CLOUDFRONT_DOMAIN is set ('$cdn') -- it overrides S3_ENDPOINT for image URLs,"
  Write-Warn "so the phone will fetch from that host instead of MinIO. Clear it for local runs."
}

# --- The check that matters: does the installed APK still point at us? ---------
Write-Step "Checking frontend/eas.json profile '$EasProfile'..."
$ExpectedApiUrl = "$ApiOrigin/api/v1"
$rebuildNeeded  = $false

if (-not (Test-Path $EasFile)) {
  Write-Warn "no frontend/eas.json -- skipped. (Build profiles live there; see DEPLOY_APP_GUIDE section 3.3.)"
} else {
  $eas = Get-Content $EasFile -Raw | ConvertFrom-Json
  $profileNode = $eas.build.$EasProfile
  if (-not $profileNode) {
    Write-Warn "profile '$EasProfile' not found in eas.json -- skipped."
  } else {
    $baked = $profileNode.env.EXPO_PUBLIC_API_URL
    if ($baked -eq $ExpectedApiUrl) {
      Write-Ok "match: the APK built from '$EasProfile' points at $baked"
    } else {
      $rebuildNeeded = $true
      Write-Host ""
      Write-Host "  ==> REBUILD REQUIRED <==" -ForegroundColor Red
      Write-Host "      eas.json '$EasProfile' has : $baked" -ForegroundColor Red
      Write-Host "      this run actually serves  : $ExpectedApiUrl" -ForegroundColor Red
      Write-Host "      An installed APK cannot pick this up -- the URL is compiled into the bundle." -ForegroundColor Red
      Write-Host ""
      if ($UpdateEasProfile) {
        $profileNode.env.EXPO_PUBLIC_API_URL = $ExpectedApiUrl
        ($eas | ConvertTo-Json -Depth 20) | Set-Content -Path $EasFile -Encoding utf8
        Write-Ok "eas.json updated. Rebuild with: cd frontend; eas build -p android --profile $EasProfile"
      } else {
        Write-Warn "Re-run with -UpdateEasProfile to write it, then rebuild:"
        Write-Warn "  cd frontend; eas build -p android --profile $EasProfile"
      }
    }
  }
}

# --- Firewall (LAN mode only) --------------------------------------------------
# Docker publishes :9000 through its own port proxy, which gets no automatic
# Windows Firewall exception -- so uploads from a phone time out while the API,
# which Node did get an exception for, works fine. Classic half-broken symptom.
if ($Mode -eq 'lan') {
  $rules = @(
    @{ Name = 'Hatch-dev-API-3000';   Port = $ApiPort   },
    @{ Name = 'Hatch-dev-MinIO-9000'; Port = $MinioPort }
  )
  $needed = @()
  foreach ($r in $rules) {
    $found = try { Get-NetFirewallRule -DisplayName $r.Name -ErrorAction Stop } catch { $null }
    if (-not $found) { $needed += $r }
  }
  if ($needed.Count -gt 0) {
    Write-Host ""
    Write-Warn "Firewall rules missing -- the phone may not reach these ports. In an ADMIN PowerShell:"
    foreach ($r in $needed) {
      Write-Host ("  New-NetFirewallRule -DisplayName {0} -Direction Inbound -Protocol TCP -LocalPort {1} -Action Allow -Profile Private" -f $r.Name, $r.Port) -ForegroundColor Yellow
    }
    Write-Warn "(-Profile Private also needs your Wi-Fi to be a Private network: Get-NetConnectionProfile)"
  }
}

# --- Migrations + API window ---------------------------------------------------
# migrate deploy, never migrate dev: the FTS tsv column and its indexes are raw SQL
# and invisible to Prisma, so `migrate dev` authors a destructive drift migration
# that DROPs them.
if ($Check) {
  Write-Step "Check mode: not launching the API."
} else {
  Write-Step "Launching API window (migrate deploy -> generate -> npm run dev)..."
  $backendCmd = ('$env:PORT=''{0}''; ' -f $ApiPort) +
                'npx prisma migrate deploy; if ($?) { npx prisma generate; npm run dev }'
  $script = "`$Host.UI.RawUI.WindowTitle = 'Hatch API (apk backend)'; Set-Location '$RepoRoot'; $backendCmd"
  Start-Process -FilePath $PsExe -ArgumentList @('-NoExit', '-NoProfile', '-Command', $script) | Out-Null
  Write-Ok "launched."
}

# --- Summary -------------------------------------------------------------------
Write-Host ""
Write-Host "Ready." -ForegroundColor Cyan
Write-Host "  API   : $ApiOrigin/api/v1" -ForegroundColor Cyan
if ($MinioOrigin) { Write-Host "  MinIO : $MinioOrigin" -ForegroundColor Cyan }
Write-Host ""
Write-Host "Verify from the PHONE'S BROWSER before blaming the app:" -ForegroundColor Cyan
Write-Host "  $ApiOrigin/api/v1/health" -ForegroundColor White
Write-Host "If that does not return JSON, the APK will not work either -- and you know it is" -ForegroundColor DarkGray
Write-Host "network (firewall / IP / tunnel), not the app." -ForegroundColor DarkGray
if ($rebuildNeeded) {
  Write-Host ""
  Write-Host "Reminder: the installed APK points somewhere else -- rebuild it before testing." -ForegroundColor Red
}

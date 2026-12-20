<#
.SYNOPSIS
    Starts every server in the repo from a single file: DynamoDB Local,
    DynamoDB Admin (Docker Compose), and the frontend Vite dev server.

.DESCRIPTION
    Run this one PowerShell file from the repository root. It installs
    dependencies, provisions local DynamoDB tables, and launches each
    server in its own window so all logs stay visible.

.PARAMETER SkipInstall
    Skip npm install / ci even if node_modules is missing.

.PARAMETER SkipDocker
    Skip starting Docker Compose services (assume DynamoDB is already up).

.PARAMETER SkipDbCreate
    Skip the dev:db:create step (assume tables already exist).

.PARAMETER OpenBrowser
    Open the frontend URL in the default browser after startup.
#>
[CmdletBinding()]
param(
    [switch]$SkipInstall,
    [switch]$SkipDocker,
    [switch]$SkipDbCreate,
    [switch]$OpenBrowser
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
Push-Location $root | Out-Null

$npm = 'npm.cmd'
$npx = 'npx.cmd'

function Require-Command {
    param([string]$Name, [string]$Hint)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        Write-Error "Required command not found: $Name. $Hint"
    }
}

Require-Command -Name node -Hint 'Install Node.js 22+ from https://nodejs.org/'
Require-Command -Name $npm -Hint 'npm ships with Node.js'

if (-not $SkipDocker) {
    Require-Command -Name docker -Hint 'Install Docker Desktop and ensure the Docker daemon is running.'
}

Write-Host "[start-all] Root: $root" -ForegroundColor Cyan

# ---------------------------------------------------------------------------
# 1. Install dependencies
# ---------------------------------------------------------------------------
if (-not $SkipInstall) {
    foreach ($prefix in @('backend', 'frontend')) {
        $modules = Join-Path $prefix 'node_modules'
        if (-not (Test-Path $modules)) {
            Write-Host "[start-all] Installing dependencies for $prefix ..." -ForegroundColor Yellow
            & $npm ci --prefix $prefix
            if ($LASTEXITCODE -ne 0) {
                Write-Error "npm ci failed for $prefix (exit $LASTEXITCODE)"
            }
        } else {
            Write-Host "[start-all] node_modules already present for $prefix, skipping install."
        }
    }
}

# ---------------------------------------------------------------------------
# 2. Environment files
# ---------------------------------------------------------------------------
foreach ($prefix in @('backend', 'frontend')) {
    $envFile = Join-Path $prefix '.env'
    $envExample = Join-Path $prefix '.env.example'
    if (-not (Test-Path $envFile)) {
        if (Test-Path $envExample) {
            Write-Host "[start-all] Copying $prefix/.env.example to $prefix/.env" -ForegroundColor Yellow
            Copy-Item $envExample $envFile
        } else {
            Write-Warning "No .env.example found for $prefix; skipping."
        }
    }
}

# ---------------------------------------------------------------------------
# 3. Docker Compose: DynamoDB Local + DynamoDB Admin
# ---------------------------------------------------------------------------
if (-not $SkipDocker) {
    Write-Host "[start-all] Starting Docker Compose services (dynamodb-local, dynamodb-admin) ..." -ForegroundColor Yellow
    docker compose up -d dynamodb-local dynamodb-admin
    if ($LASTEXITCODE -ne 0) {
        Write-Error "docker compose up failed (exit $LASTEXITCODE). Is the Docker daemon running?"
    }

    # Wait for DynamoDB Local to accept connections on port 8000.
    Write-Host "[start-all] Waiting for DynamoDB Local on 127.0.0.1:8000 ..." -ForegroundColor Yellow
    $endpoint = 'http://127.0.0.1:8000'
    $ready = $false
    for ($i = 0; $i -lt 60; $i++) {
        try {
            $response = Invoke-RestMethod -Uri "$endpoint/" -Method Get -TimeoutSec 2 -ErrorAction SilentlyContinue
            $ready = $true
            break
        } catch {
            Start-Sleep -Seconds 2
        }
    }
    if (-not $ready) {
        Write-Error "DynamoDB Local did not become reachable at $endpoint within 120 seconds."
    }
    Write-Host "[start-all] DynamoDB Local is reachable." -ForegroundColor Green
}

# ---------------------------------------------------------------------------
# 4. Create local DynamoDB tables
# ---------------------------------------------------------------------------
if (-not $SkipDbCreate) {
    Write-Host "[start-all] Creating local DynamoDB tables (backend/dev:db:create) ..." -ForegroundColor Yellow
    & $npm run dev:db:create --prefix backend
    if ($LASTEXITCODE -ne 0) {
        Write-Error "dev:db:create failed (exit $LASTEXITCODE)."
    }
    Write-Host "[start-all] Local tables created." -ForegroundColor Green
}

# ---------------------------------------------------------------------------
# 5. Launch servers in separate windows so all logs stay visible
# ---------------------------------------------------------------------------
Write-Host "[start-all] Launching frontend Vite dev server ..." -ForegroundColor Yellow
$frontendArgs = @(
    '-NoExit',
    '-Command',
    "Push-Location '$root\frontend'; & '$npm' run dev; Write-Host 'Frontend dev server exited.' -ForegroundColor Red; Read-Host 'Press Enter to close this window'"
)
$frontendProc = Start-Process -FilePath 'powershell.exe' -ArgumentList $frontendArgs -WorkingDirectory $root -PassThru

if ($OpenBrowser) {
    Start-Sleep -Seconds 5
    Start-Process 'http://localhost:5173'
}

Write-Host "`n[start-all] All servers launched." -ForegroundColor Green
Write-Host "[start-all] DynamoDB Local : http://127.0.0.1:8000" -ForegroundColor Gray
Write-Host "[start-all] DynamoDB Admin : http://127.0.0.1:8001" -ForegroundColor Gray
Write-Host "[start-all] Frontend (Vite) : http://localhost:5173  (window: $($frontendProc.Id))" -ForegroundColor Gray
Write-Host "[start-all] Close each server window to stop that server.`n" -ForegroundColor Gray

Pop-Location | Out-Null

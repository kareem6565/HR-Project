# One-command local setup for a fresh clone of the HERA platform.
#
#   tools\setup_local.ps1
#
# It creates the local .env files with generated secrets, installs the
# backend and frontend dependencies, applies the database migrations, seeds
# the sign-in data, and starts the whole stack (PostgreSQL, Nginx + PHP-FPM,
# FastAPI backend, and the Vite frontend).
#
# Requirements: Docker Desktop, Python 3.11+, Node.js/npm.
param([switch]$SkipStart)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $repo "backend"
$frontend = Join-Path $repo "frontend\frontend_last"

function New-Secret([int]$length = 48) {
    $bytes = New-Object byte[] $length
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return [Convert]::ToBase64String($bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=')
}

$jwtSecret = New-Secret
$previousAppEnv = $env:APP_ENV
$previousSeedPassword = $env:HR_SEED_PASSWORD

# ── Backend environment ────────────────────────────────────────────────────────
$backendEnv = Join-Path $backend ".env"
if (-not (Test-Path $backendEnv)) {
    Copy-Item (Join-Path $backend ".env.example") $backendEnv
    $content = Get-Content $backendEnv -Raw
    $content = $content -replace 'JWT_SECRET_KEY=.*', "JWT_SECRET_KEY=$jwtSecret"
    Set-Content -Path $backendEnv -Value $content -Encoding UTF8
    Write-Output "created backend/.env with generated secrets"
} else {
    Write-Output "backend/.env already exists (left untouched)"
}

# The seed script intentionally fails closed when APP_ENV is absent. Read the
# local backend setting if it was not explicitly provided to this process.
$seedAppEnv = $env:APP_ENV
if (-not $seedAppEnv) {
    $appEnvSetting = Get-Content $backendEnv | Where-Object { $_ -match '^\s*APP_ENV\s*=' } | Select-Object -Last 1
    if ($appEnvSetting) {
        $seedAppEnv = ($appEnvSetting -split '=', 2)[1].Trim().Trim('"').Trim("'")
    }
}
if (-not $seedAppEnv) { throw "APP_ENV must be set in backend/.env or the process environment before seeding." }
$seedPassword = $env:HR_SEED_PASSWORD
if (-not $seedPassword) {
    $seedPasswordSetting = Get-Content $backendEnv | Where-Object { $_ -match '^\s*HR_SEED_PASSWORD\s*=' } | Select-Object -Last 1
    if ($seedPasswordSetting) {
        $seedPassword = ($seedPasswordSetting -split '=', 2)[1].Trim().Trim('"').Trim("'")
    }
}

# ── Frontend environment ───────────────────────────────────────────────────────
$frontendEnv = Join-Path $frontend ".env"
if (-not (Test-Path $frontendEnv)) {
    Copy-Item (Join-Path $frontend ".env.example") $frontendEnv
    Add-Content -Path $frontendEnv -Encoding UTF8 -Value @(
    )
    Write-Output "created frontend/frontend_last/.env"
} else {
    Write-Output "frontend/.env already exists (left untouched)"
}

# ── Backend dependencies, migrations, and seed data ────────────────────────────
$python = Join-Path $backend ".venv\Scripts\python.exe"
if (-not (Test-Path $python)) {
    Write-Output "creating backend virtual environment"
    python -m venv (Join-Path $backend ".venv")
    & $python -m pip install --upgrade pip | Out-Null
    & $python -m pip install -e "${backend}[dev]" | Out-Null
}

Push-Location $backend
& $python -m alembic upgrade head
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "alembic upgrade head failed" }
& $python "..\tools\bootstrap_hera_org.py"
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "organization bootstrap failed" }
Pop-Location

# ── Frontend dependencies ──────────────────────────────────────────────────────
if (-not (Test-Path (Join-Path $frontend "node_modules"))) {
    Write-Output "installing frontend dependencies"
    Push-Location $frontend
    npm install
    Pop-Location
}

Write-Output ""
Write-Output "setup complete. Seeded account credentials follow the APP_ENV and HR_SEED_PASSWORD policy."

if (-not $SkipStart) {
    & (Join-Path $PSScriptRoot "start_hera.ps1")
}

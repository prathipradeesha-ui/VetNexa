# Starts VetNexa on any Windows computer with Docker Desktop, from wherever this folder was copied.
#   powershell -ExecutionPolicy Bypass -File scripts\first-run.ps1
# First time: creates .env, builds, starts and loads demo data (about 20-40 minutes).
# Later: just starts it again; the data is kept.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Show-Step($text) { Write-Host "`n$text" -ForegroundColor Cyan }
function Stop-WithMessage($text) { Write-Host $text -ForegroundColor Red; exit 1 }
function New-Random([int]$length) {
  $chars = [char[]]'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  $bytes = New-Object byte[] $length
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

Show-Step '1. Checking Docker'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Stop-WithMessage 'Docker Desktop is not installed. Install it from docker.com and run this again.' }
docker info *> $null
if ($LASTEXITCODE -ne 0) { Stop-WithMessage 'Docker Desktop is not running. Start it, wait until it says it is running, and run this again.' }

Show-Step '2. Checking the trained AI models'
if (-not (Test-Path 'services\ai\models\open-wound-check\open-wound-classifier.pt')) {
  Stop-WithMessage 'The AI models are missing from services\ai\models. Copy the complete submission folder, or run scripts\get-models.ps1.'
}

Show-Step '3. Settings (.env)'
$created = $false
if (Test-Path '.env') {
  Write-Host 'Using the existing .env.'
} else {
  $port = if ($env:WEB_PORT) { $env:WEB_PORT } else { '8080' }
  $values = @{
    'PUBLIC_URL' = "http://localhost:$port"; 'WEB_PORT' = $port
    'MYSQL_PASSWORD' = (New-Random 24); 'MYSQL_ROOT_PASSWORD' = (New-Random 24)
    'MINIO_ROOT_PASSWORD' = (New-Random 24); 'JWT_SECRET' = (New-Random 48)
    'AI_SERVICE_TOKEN' = (New-Random 32); 'SEED_DEMO_PASSWORD' = 'Demo' + (New-Random 10) + '7x'
  }
  $lines = Get-Content '.env.example' | ForEach-Object {
    if ($_ -match '^([A-Z_]+)=' -and $values.ContainsKey($Matches[1])) { "$($Matches[1])=$($values[$Matches[1]])" } else { $_ }
  }
  # Its own Docker project, so this copy never shares a database with another VetNexa copy.
  $projectName = if ($env:COMPOSE_PROJECT_NAME) { $env:COMPOSE_PROJECT_NAME } else { 'vetnexa-demo' }
  $lines = @($lines) + "COMPOSE_PROJECT_NAME=$projectName"
  # Other host ports, if given (for example when another copy already uses the defaults).
  foreach ($key in 'MYSQL_PORT', 'MINIO_PORT', 'MINIO_CONSOLE_PORT', 'MAILPIT_PORT') {
    $value = [Environment]::GetEnvironmentVariable($key)
    if ($value) { $lines = @($lines) + "$key=$value" }
  }
  $created = $true
  # UTF-8 without a byte-order mark, so Docker Compose reads the first line correctly.
  [IO.File]::WriteAllLines((Join-Path $root '.env'), [string[]]$lines, (New-Object Text.UTF8Encoding $false))
  Write-Host 'Created .env with new random passwords (this computer only).'
}
$port = ((Select-String -Path '.env' -Pattern '^WEB_PORT=(\d+)' | Select-Object -First 1).Matches[0].Groups[1].Value)
if (-not $port) { $port = '8080' }
$url = "http://localhost:$port"

Show-Step '4. Building and starting VetNexa (first time: 20-40 minutes)'
docker compose up -d --build 2>&1 | ForEach-Object { "$_" } | Out-Host
if ($LASTEXITCODE -ne 0) { Stop-WithMessage 'Docker could not start VetNexa. See the messages above.' }

Show-Step '5. Waiting for VetNexa to answer'
$ready = $false
for ($i = 0; $i -lt 90 -and -not $ready; $i++) {
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 "$url/api/health" | Out-Null; $ready = $true } catch { Start-Sleep -Seconds 5 }
}
if (-not $ready) { Stop-WithMessage 'VetNexa did not answer. See: docker compose logs api ai' }

# The demo seed replaces the database, so it runs only together with a brand-new .env.
if ($created -and -not (Test-Path '.demo-seeded')) {
  Show-Step '6. Loading the demo data (first time only)'
  docker compose run --rm migrate npm run db:seed 2>&1 | ForEach-Object { "$_" } | Out-Host
  if ($LASTEXITCODE -ne 0) { Stop-WithMessage 'Loading the demo data failed. See the messages above.' }
  New-Item -ItemType File '.demo-seeded' | Out-Null
  $pw = (Select-String -Path '.env' -Pattern '^SEED_DEMO_PASSWORD=(.+)$').Matches[0].Groups[1].Value
  @"
VetNexa demo accounts on this computer (fictional people; created by scripts\first-run.ps1)
Open: $url

Password for every demo account: $pw

Administrator  admin@vetnexa.lk
Pet owner      nimali.perera@example.com
Veterinarian   dr.anjali@example.com
Rescuer        rescue@helpingpaws.example.com

Test mailbox (all emails the app sends): http://localhost:$(if ($env:MAILPIT_PORT) { $env:MAILPIT_PORT } else { '8026' })
The emergency wound check needs no account: $url/emergency
"@ | Set-Content -Encoding utf8 'DEMO-LOGINS.txt'
  Write-Host 'Demo sign-ins written to DEMO-LOGINS.txt'
}

Show-Step "VetNexa is running: $url"
Start-Process $url

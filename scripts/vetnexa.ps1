# Starts, stops and checks VetNexa on this laptop. Run it from the project in WSL, for example:
#   powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\<you>\projects\VetNexa\scripts\vetnexa.ps1 start
#
# Commands:
#   start             Start Docker Desktop if needed, then every VetNexa service. Data is kept.
#   stop              Stop every service. The database, photos and settings are kept.
#   restart           Stop, then start again.
#   status            Show each service and whether VetNexa answers.
#   logs [service]    Show the last 100 log lines (all services, or one: web, api, ai, db, minio).
#   rebuild [service] Rebuild after a code change and start again. Data is kept.
#   check-data        Count the saved records and photos, to confirm data survived a restart.
#   phone             Open a secure (https) address for phones on the same Wi-Fi, and show it.
#   phone-off         Close the phone address again.
#
# It only ever runs Docker in the WSL copy of the project, so an older copy elsewhere (for example
# in C:\Users\...\Projects) can never be started or rebuilt by mistake. It never deletes data:
# there is no command here that removes Docker volumes.

param(
  [Parameter(Position = 0)]
  [ValidateSet('start', 'stop', 'restart', 'status', 'logs', 'rebuild', 'check-data', 'phone', 'phone-off')]
  [string]$Command = 'status',
  [Parameter(Position = 1)]
  [ValidateSet('', 'web', 'api', 'ai', 'db', 'minio', 'mailpit', 'migrate', 'phone-https')]
  [string]$Service = ''
)

# Docker writes progress to stderr, which Windows PowerShell 5.1 would treat as errors under
# 'Stop'; each step checks its own result instead.
$ErrorActionPreference = 'Continue'
$project = Split-Path -Parent $PSScriptRoot

function Show-Step($text) { Write-Host "`n$text" -ForegroundColor Cyan }
function Show-Problem($text) { Write-Host $text -ForegroundColor Red }

# ── 1. Only the WSL copy of the project may run ──
if ($project -notmatch '^\\\\wsl(?:\.localhost|\$)\\([^\\]+)(\\.*)$') {
  Show-Problem 'This is not the active copy of VetNexa.'
  Write-Host "This script is in: $project"
  Write-Host 'The active copy is in WSL. Run the script from there, for example:'
  Write-Host '  powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\student\projects\VetNexa\scripts\vetnexa.ps1 start' -ForegroundColor Yellow
  exit 1
}
$distro = $Matches[1]
$linuxPath = $Matches[2] -replace '\\', '/'

# The address people open: WEB_PORT from .env (only that line is read), or the default 8080.
$port = '8080'
$envFile = Join-Path $project '.env'
if (Test-Path $envFile) {
  $line = Select-String -Path $envFile -Pattern '^\s*WEB_PORT\s*=\s*(\d+)' | Select-Object -First 1
  if ($line) { $port = $line.Matches[0].Groups[1].Value }
}
$url = "http://localhost:$port"

# Runs "docker compose ..." inside WSL, in the project folder. Docker's messages are shown as
# plain text (not as PowerShell errors), and only the exit code is returned.
function Invoke-Compose {
  wsl.exe -d $distro --cd $linuxPath -e docker compose @args 2>&1 | ForEach-Object { "$_" } | Out-Host
  return $LASTEXITCODE
}

function Test-VetNexa {
  try { return (Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 "$url/healthz").StatusCode -eq 200 } catch { return $false }
}

function Wait-VetNexa {
  Write-Host 'Waiting for VetNexa to answer (the AI service can take a minute)...'
  for ($i = 0; $i -lt 60; $i++) {
    if (Test-VetNexa) { return $true }
    Start-Sleep -Seconds 3
  }
  return $false
}

# ── 2. Docker Desktop must be running, because VetNexa runs inside it ──
function Confirm-Docker {
  wsl.exe -d $distro -e docker info *> $null
  if ($LASTEXITCODE -eq 0) { return $true }
  $docker = 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
  if (-not (Test-Path $docker)) {
    Show-Problem 'Docker Desktop is not installed or not running. Install or open it, then try again.'
    return $false
  }
  Show-Step 'Starting Docker Desktop. This can take a minute...'
  Start-Process $docker
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 3
    wsl.exe -d $distro -e docker info *> $null
    if ($LASTEXITCODE -eq 0) { return $true }
  }
  Show-Problem 'Docker Desktop did not start. Open it from the Start menu, wait until it says it is running, and try again.'
  return $false
}

# The laptop's address on the current network (Wi-Fi or cable): the connected adapter with a
# gateway, ignoring the virtual adapters of WSL and Docker.
function Get-LanAddress {
  $config = Get-NetIPConfiguration | Where-Object {
    $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Docker'
  } | Select-Object -First 1
  if ($config) { return $config.IPv4Address[0].IPAddress }
  return $null
}

function Start-Phone {
  if (-not (Test-VetNexa)) { Start-VetNexa }
  $lan = Get-LanAddress
  if (-not $lan) { Show-Problem 'This laptop is not connected to a Wi-Fi or cable network.'; exit 1 }
  Show-Step "Opening the phone address on $lan..."
  # The address changes from network to network, so the door is recreated with the current one.
  wsl.exe -d $distro --cd $linuxPath -e env LAN_HOST=$lan docker compose --profile phone up -d --force-recreate --no-deps phone-https 2>&1 | ForEach-Object { "$_" } | Out-Host
  if ($LASTEXITCODE -ne 0) { Show-Problem 'The phone address could not be opened. Run: vetnexa.ps1 logs phone-https'; exit 1 }
  Start-Sleep -Seconds 3
  Write-Host ''
  Write-Host '============================================================' -ForegroundColor Green
  Write-Host ' On a phone connected to the SAME Wi-Fi as this laptop:' -ForegroundColor Green
  Write-Host ''
  Write-Host ' First time only - trust the VetNexa certificate:' -ForegroundColor Green
  Write-Host "   http://${lan}:8444" -ForegroundColor Yellow
  Write-Host '   (see the laptop guide, section 12, for the steps)' -ForegroundColor Green
  Write-Host ''
  Write-Host ' Then open VetNexa:' -ForegroundColor Green
  Write-Host "   https://${lan}:8443" -ForegroundColor Yellow
  Write-Host '============================================================' -ForegroundColor Green
}

function Show-Status {
  Show-Step 'VetNexa services:'
  $null = Invoke-Compose --profile phone ps --format 'table {{.Service}}\t{{.Status}}'
  if (Test-VetNexa) {
    Write-Host "`nVetNexa is running at $url" -ForegroundColor Green
  } else {
    Show-Problem "`nVetNexa is not answering at $url."
  }
}

function Start-VetNexa {
  if (-not (Confirm-Docker)) { exit 1 }
  Show-Step 'Starting VetNexa...'
  if ((Invoke-Compose up -d) -ne 0) {
    Show-Problem 'Docker could not start VetNexa. See the messages above, or run: vetnexa.ps1 logs'
    exit 1
  }
  if (Wait-VetNexa) {
    Write-Host "`nVetNexa is running. Open $url" -ForegroundColor Green
  } else {
    Show-Problem "VetNexa did not answer at $url yet. Check with: vetnexa.ps1 status, then vetnexa.ps1 logs"
    exit 1
  }
}

function Stop-VetNexa {
  Show-Step 'Stopping VetNexa (the database, photos and settings are kept)...'
  if ((Invoke-Compose --profile phone stop) -ne 0) { Show-Problem 'Docker could not stop every service.'; exit 1 }
  Write-Host 'VetNexa is stopped.' -ForegroundColor Green
}

switch ($Command) {
  'status' {
    if (-not (Confirm-Docker)) { exit 1 }
    Show-Status
  }
  'start' { Start-VetNexa }
  'stop' {
    if (-not (Confirm-Docker)) { exit 1 }
    Stop-VetNexa
  }
  'restart' {
    if (-not (Confirm-Docker)) { exit 1 }
    Stop-VetNexa
    Start-VetNexa
  }
  'logs' {
    if (-not (Confirm-Docker)) { exit 1 }
    if ($Service) { $null = Invoke-Compose --profile phone logs --tail 100 $Service } else { $null = Invoke-Compose --profile phone logs --tail 100 }
  }
  'rebuild' {
    if (-not (Confirm-Docker)) { exit 1 }
    if ($Service -eq 'phone-https') { Show-Problem 'The phone address has nothing to rebuild. Run: vetnexa.ps1 phone'; exit 1 }
    Show-Step 'Rebuilding from the code in WSL. The database and photos are kept...'
    if ($Service) { $code = Invoke-Compose up -d --build $Service } else { $code = Invoke-Compose up -d --build }
    if ($code -ne 0) { Show-Problem 'The rebuild failed. See the messages above.'; exit 1 }
    if (Wait-VetNexa) { Write-Host "`nVetNexa is running. Open $url" -ForegroundColor Green } else { Show-Problem 'VetNexa did not answer yet. Run: vetnexa.ps1 logs'; exit 1 }
  }
  'phone' {
    if (-not (Confirm-Docker)) { exit 1 }
    Start-Phone
  }
  'phone-off' {
    if (-not (Confirm-Docker)) { exit 1 }
    Show-Step 'Closing the phone address...'
    $null = Invoke-Compose --profile phone stop phone-https
    Write-Host 'Phones can no longer reach VetNexa. It still runs on this laptop.' -ForegroundColor Green
  }
  'check-data' {
    if (-not (Confirm-Docker)) { exit 1 }
    # Counts only; the database password never leaves the container.
    wsl.exe -d $distro --cd $linuxPath -e bash scripts/check-data.sh 2>&1 | ForEach-Object { "$_" } | Out-Host
    Write-Host "`nRun this before and after a restart: the numbers should be the same." -ForegroundColor Green
  }
}

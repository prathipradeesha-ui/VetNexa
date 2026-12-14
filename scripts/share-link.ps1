# Shares VetNexa from this computer with a public https link (free Cloudflare quick tunnel).
# Double-click the "VetNexa - share link" shortcut, or run (from the project in WSL):
#   powershell -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\<you>\projects\VetNexa\scripts\share-link.ps1
# The link works while this window stays open and the computer is on. Close the window to stop.

# Docker and cloudflared write progress to stderr, which Windows PowerShell 5.1 would treat as
# errors under 'Stop'; each step checks its own result instead.
$ErrorActionPreference = 'Continue'
$project = Split-Path -Parent $PSScriptRoot
$cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
$log = Join-Path $env:TEMP 'vetnexa-share-link.log'
$Host.UI.RawUI.WindowTitle = 'VetNexa - share link (close this window to stop sharing)'

function Show-Step($text) { Write-Host "`n$text" -ForegroundColor Cyan }

# 1. Docker must be running, because VetNexa runs inside it.
Show-Step 'Checking that Docker is running...'
docker info *> $null
if ($LASTEXITCODE -ne 0) {
  $docker = 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
  if (Test-Path $docker) { Start-Process $docker }
  Write-Host 'Starting Docker Desktop. This can take a minute...'
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 3
    docker info *> $null
    if ($LASTEXITCODE -eq 0) { break }
  }
  if ($LASTEXITCODE -ne 0) { Write-Host 'Docker did not start. Open Docker Desktop and try again.' -ForegroundColor Red; Read-Host 'Press Enter to close'; exit 1 }
}

# 2. Start VetNexa, unless it is already running (then Docker is left alone).
function Test-VetNexa {
  try { return (Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 'http://localhost:8088/healthz').StatusCode -eq 200 } catch { return $false }
}
if (Test-VetNexa) {
  Show-Step 'VetNexa is already running.'
} else {
  Show-Step 'Starting VetNexa...'
  # The project lives in WSL (\\wsl.localhost\<distro>\...): start it there, from its own folder,
  # so Docker always uses that copy of the code.
  if ($project -match '^\\\\wsl(?:\.localhost|\$)\\([^\\]+)(\\.*)$') {
    $distro = $Matches[1]
    $linuxPath = $Matches[2] -replace '\\', '/'
    wsl.exe -d $distro --cd $linuxPath docker compose up -d *> $null
  } else {
    Push-Location $project
    docker compose up -d *> $null
    Pop-Location
  }
}
for ($i = 0; $i -lt 40; $i++) {
  try { if ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 'http://localhost:8088/healthz').StatusCode -eq 200) { break } } catch { }
  Start-Sleep -Seconds 3
}

# 3. Open the public link.
if (-not (Test-Path $cloudflared)) { Write-Host "cloudflared is not installed at $cloudflared" -ForegroundColor Red; Read-Host 'Press Enter to close'; exit 1 }
Show-Step 'Opening the public link...'
Remove-Item $log -ErrorAction SilentlyContinue
$tunnel = Start-Process $cloudflared -ArgumentList 'tunnel', '--url', 'http://localhost:8088' -RedirectStandardError $log -WindowStyle Hidden -PassThru
$url = $null
for ($i = 0; $i -lt 60 -and -not $url; $i++) {
  Start-Sleep -Seconds 1
  if (Test-Path $log) { $url = (Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1).Matches.Value }
}
if (-not $url) { Write-Host 'The link could not be opened. Check the internet connection and try again.' -ForegroundColor Red; Stop-Process -Id $tunnel.Id -ErrorAction SilentlyContinue; Read-Host 'Press Enter to close'; exit 1 }

# New links can take up to a minute before they answer everywhere.
for ($i = 0; $i -lt 20; $i++) {
  try { if ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 8 "$url/healthz").StatusCode -eq 200) { break } } catch { }
  Start-Sleep -Seconds 4
}

Set-Clipboard -Value $url
Write-Host ''
Write-Host '============================================================' -ForegroundColor Green
Write-Host ' VetNexa is shared at:' -ForegroundColor Green
Write-Host ''
Write-Host "   $url" -ForegroundColor Yellow
Write-Host ''
Write-Host ' The link is copied: paste it in WhatsApp, email or a phone.' -ForegroundColor Green
Write-Host ' Keep this window open. Close it to stop sharing.' -ForegroundColor Green
Write-Host '============================================================' -ForegroundColor Green
Start-Process $url
try { Wait-Process -Id $tunnel.Id } finally { Stop-Process -Id $tunnel.Id -ErrorAction SilentlyContinue }

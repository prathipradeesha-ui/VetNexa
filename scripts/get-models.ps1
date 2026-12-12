# Downloads the trained models from the project's GitHub release, checks them and puts them
# where the AI container expects them. Run it once after cloning, before `docker compose up`.
#
#   .\scripts\get-models.ps1                    # latest release of this repository
#   .\scripts\get-models.ps1 -Url <archive-url> # a specific archive
param(
  [string]$Url = 'https://github.com/prathipradeesha-ui/VetNexa/releases/latest/download/vetnexa-models.tar.gz'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$models = Join-Path $root 'services\ai\models'
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("vetnexa-models-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  $archive = Join-Path $tmp 'vetnexa-models.tar.gz'
  Write-Host "Downloading $Url"
  Invoke-WebRequest -Uri $Url -OutFile $archive -UseBasicParsing
  tar -xzf $archive -C $tmp
  foreach ($line in Get-Content (Join-Path $tmp 'MODELS.sha256')) {
    $expected, $file = $line -split '\s+', 2
    $source = Join-Path $tmp $file
    $actual = (Get-FileHash -Algorithm SHA256 $source).Hash.ToLower()
    if ($actual -ne $expected) { throw "Checksum mismatch for $file" }
    $target = Join-Path $models $file
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
    Copy-Item -Force $source $target
  }
  Write-Host "Models are in $models. Start or restart the AI service: docker compose up -d ai"
}
finally {
  Remove-Item -Recurse -Force $tmp
}

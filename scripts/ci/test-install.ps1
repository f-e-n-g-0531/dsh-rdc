param([Parameter(Mandatory)][string]$PackagePath)
$ErrorActionPreference = 'Stop'
node (Join-Path $PSScriptRoot "test-install.mjs") $PackagePath
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

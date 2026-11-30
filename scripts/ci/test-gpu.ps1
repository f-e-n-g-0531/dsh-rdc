[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet("AMD", "NVIDIA")][string] $Vendor,
    [Parameter(Mandatory)][string] $PackagePath
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

if ([string]::IsNullOrWhiteSpace($env:DSH_RDC_GPU_FIXTURES)) {
    throw "Set DSH_RDC_GPU_FIXTURES to the runner-local AMD or NVIDIA fixture manifest JSON file (schema: scripts/ci/test-gpu.mjs). GPU verification cannot be skipped."
}
$manifest = Get-Item -LiteralPath $env:DSH_RDC_GPU_FIXTURES
if ($manifest -isnot [System.IO.FileInfo]) { throw "DSH_RDC_GPU_FIXTURES must point to a manifest JSON file." }
$package = Get-Item -LiteralPath $PackagePath
if ($package -isnot [System.IO.FileInfo] -or $package.Extension -ine ".tgz") {
    throw "-PackagePath must point to the exact candidate .tgz file."
}
$candidateHash = (Get-FileHash -LiteralPath $package.FullName -Algorithm SHA512).Hash
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
$npm = (Get-Command npm.cmd -CommandType Application | Select-Object -First 1).Source
$scratchPath = Join-Path ([System.IO.Path]::GetTempPath()) ("dsh-rdc-gpu-" + [guid]::NewGuid().ToString("N"))
$scratch = New-Item -ItemType Directory -Path $scratchPath

Push-Location -LiteralPath $scratch.FullName
try {
    Copy-Item -LiteralPath $package.FullName -Destination "candidate.tgz"
    if ((Get-FileHash -LiteralPath "candidate.tgz" -Algorithm SHA512).Hash -cne $candidateHash) {
        throw "Copied candidate does not match the supplied tarball."
    }
    Set-Content -LiteralPath "package.json" -Value '{"name":"dsh-rdc-gpu-fixture-check","version":"0.0.0","private":true}' -Encoding utf8NoBOM
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "test-gpu.mjs") -Destination "test-gpu.mjs"
    & $npm install ./candidate.tgz --global=false --ignore-scripts --no-audit --no-fund --package-lock=true --omit=dev
    if ($LASTEXITCODE -ne 0) { throw "Installing the candidate tarball failed (npm exit $LASTEXITCODE)." }
    & $node ./test-gpu.mjs $Vendor.ToUpperInvariant() $manifest.FullName $candidateHash
    if ($LASTEXITCODE -ne 0) { throw "GPU fixture verification failed (Node exit $LASTEXITCODE)." }
    if ((Get-FileHash -LiteralPath $package.FullName -Algorithm SHA512).Hash -cne $candidateHash) {
        throw "The supplied candidate tarball changed during verification."
    }
} finally {
    Pop-Location
    $cleanup = Get-Item -LiteralPath $scratchPath
    if ($cleanup.FullName -cne $scratch.FullName -or ($cleanup.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "The isolated GPU scratch directory changed; refusing to delete it: $scratchPath"
    }
    Remove-Item -LiteralPath $cleanup.FullName -Recurse -Force
}

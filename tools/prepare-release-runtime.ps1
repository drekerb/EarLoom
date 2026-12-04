[CmdletBinding()]
param([string]$CacheRoot = '')

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not $CacheRoot) { $CacheRoot = Join-Path $root '.cache\release-runtime' }
$CacheRoot = [IO.Path]::GetFullPath($CacheRoot)
if (-not $CacheRoot.StartsWith([IO.Path]::GetFullPath((Join-Path $root '.cache')), [StringComparison]::OrdinalIgnoreCase)) {
    throw 'CacheRoot must remain inside the project .cache directory.'
}
New-Item -ItemType Directory -Force -Path $CacheRoot | Out-Null

$electronInfo = Get-Content -LiteralPath (Join-Path $root 'desktop\unified.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$electronVersion = [string]$electronInfo.version
$nodeVersion = (Get-Content -LiteralPath (Join-Path $root '.node-version') -Raw -Encoding UTF8).Trim()
if (-not $electronVersion -or $electronVersion -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid Electron version.' }
if ($nodeVersion -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid Node.js version.' }

function Get-VerifiedZip {
    param([string]$BaseUrl,[string]$FileName,[string]$Destination)
    $archive = Join-Path $CacheRoot $FileName
    $sums = (Invoke-WebRequest -Uri ($BaseUrl + 'SHASUMS256.txt') -UseBasicParsing).Content
    $escaped = [regex]::Escape($FileName)
    $line = $sums -split "\r?\n" | Where-Object { $_ -match ('^([a-fA-F0-9]{64})\s+\*?' + $escaped + '\s*$') } | Select-Object -First 1
    if (-not $line) { throw "The official checksum list does not contain $FileName." }
    $expected = [regex]::Match($line, '^([a-fA-F0-9]{64})').Groups[1].Value.ToLowerInvariant()
    Invoke-WebRequest -Uri ($BaseUrl + $FileName) -OutFile $archive -UseBasicParsing
    $actual = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actual -ne $expected) { throw "SHA-256 verification failed for $FileName." }
    if (Test-Path -LiteralPath $Destination) { Remove-Item -LiteralPath $Destination -Recurse -Force }
    New-Item -ItemType Directory -Path $Destination | Out-Null
    Expand-Archive -LiteralPath $archive -DestinationPath $Destination -Force
    return $Destination
}

$electronBase = "https://github.com/electron/electron/releases/download/v$electronVersion/"
$electronFile = "electron-v$electronVersion-win32-x64.zip"
$electronDestination = Join-Path $CacheRoot "electron-$electronVersion-win32-x64"
Get-VerifiedZip -BaseUrl $electronBase -FileName $electronFile -Destination $electronDestination | Out-Null

$nodeBase = "https://nodejs.org/dist/v$nodeVersion/"
$nodeFile = "node-v$nodeVersion-win-x64.zip"
$nodeDestination = Join-Path $CacheRoot "node-$nodeVersion-win-x64"
Get-VerifiedZip -BaseUrl $nodeBase -FileName $nodeFile -Destination $nodeDestination | Out-Null
$nodeRoot = Join-Path $nodeDestination "node-v$nodeVersion-win-x64"
$nodeExe = Join-Path $nodeRoot 'node.exe'
$nodeLicense = Join-Path $nodeRoot 'LICENSE'
if (-not (Test-Path -LiteralPath $nodeExe) -or -not (Test-Path -LiteralPath $nodeLicense)) {
    throw 'The official Node.js archive is incomplete.'
}
$runtime = Join-Path $root 'runtime'
New-Item -ItemType Directory -Force -Path $runtime | Out-Null
Copy-Item -LiteralPath $nodeExe -Destination (Join-Path $runtime 'node.exe') -Force
Copy-Item -LiteralPath $nodeLicense -Destination (Join-Path $runtime 'LICENSE.txt') -Force

Write-Output ("Electron runtime prepared: " + $electronDestination)
Write-Output ("Node.js runtime prepared: " + (Join-Path $runtime 'node.exe'))

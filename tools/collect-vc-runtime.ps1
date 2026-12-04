[CmdletBinding()]
param([Parameter(Mandatory)][string]$Destination)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'VC++ runtime collection requires Windows.' }
$destination = [IO.Path]::GetFullPath($Destination)
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not $destination.StartsWith([IO.Path]::GetFullPath((Join-Path $repoRoot '.cache')), [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Destination must remain inside the project .cache directory.'
}

$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if (-not (Test-Path -LiteralPath $vswhere)) { throw 'Visual Studio Build Tools vswhere.exe was not found on this runner.' }
$installPath = (& $vswhere -latest -products '*' -property installationPath | Select-Object -First 1).Trim()
if (-not $installPath) { throw 'No Visual Studio Build Tools installation was found.' }

$redistRoot = Join-Path $installPath 'VC\Redist\MSVC'
$crtDirectory = Get-ChildItem -LiteralPath $redistRoot -Directory -ErrorAction Stop |
    Sort-Object Name -Descending |
    ForEach-Object { Join-Path $_.FullName 'x64\Microsoft.VC143.CRT' } |
    Where-Object { Test-Path -LiteralPath $_ } |
    Select-Object -First 1
if (-not $crtDirectory) { throw 'The x64 VC++ 14.x app-local runtime directory was not found.' }

New-Item -ItemType Directory -Force -Path $destination | Out-Null
$runtimeFiles = Get-ChildItem -LiteralPath $crtDirectory -File -Filter '*.dll'
if (-not ($runtimeFiles.Name -contains 'vcruntime140.dll') -or -not ($runtimeFiles.Name -contains 'msvcp140.dll')) {
    throw 'The selected VC++ runtime set is incomplete.'
}
$runtimeFiles | Copy-Item -Destination $destination -Force
Write-Output ("Collected " + $runtimeFiles.Count + " x64 VC++ runtime DLLs from Visual Studio redistributables.")

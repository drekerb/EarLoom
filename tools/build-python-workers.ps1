[CmdletBinding()]
param(
    [string]$PythonExe = 'python',
    [string]$OutputRoot = ''
)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not $OutputRoot) { $OutputRoot = Join-Path $root '.cache\python-build' }
$OutputRoot = [IO.Path]::GetFullPath($OutputRoot)
$cacheRoot = [IO.Path]::GetFullPath((Join-Path $root '.cache'))
if (-not $OutputRoot.StartsWith($cacheRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'OutputRoot must remain inside the project .cache directory.'
}

$musicTarget = Join-Path $root 'vendor\musicdl-runtime'
$appleTarget = Join-Path $root 'vendor\applemusic-runtime'
foreach ($target in @($musicTarget, $appleTarget)) {
    if (Test-Path -LiteralPath (Join-Path $target 'pyvenv.cfg')) {
        throw 'A legacy local Python virtual environment exists. Close MineLink and move it outside the project before building; it is never copied to a Release.'
    }
}

New-Item -ItemType Directory -Force -Path $OutputRoot | Out-Null
$specRoot = Join-Path $OutputRoot 'specs'
$distRoot = Join-Path $OutputRoot 'dist'
$workRoot = Join-Path $OutputRoot 'work'
New-Item -ItemType Directory -Force -Path $specRoot,$distRoot,$workRoot | Out-Null

function Invoke-WorkerBuild {
    param(
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][string]$Requirements,
        [Parameter(Mandatory)][string]$Script,
        [string[]]$Options = @()
    )

    $envRoot = Join-Path $OutputRoot ($Name + '-env')
    if (-not (Test-Path -LiteralPath (Join-Path $envRoot 'Scripts\python.exe'))) {
        & $PythonExe -m venv $envRoot
        if ($LASTEXITCODE -ne 0) { throw "Unable to create Python build environment for $Name." }
    }
    $python = Join-Path $envRoot 'Scripts\python.exe'
    & $python -m pip install --disable-pip-version-check -r (Join-Path $root $Requirements)
    if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed for $Name." }
    & $python -m pip install --disable-pip-version-check -r (Join-Path $root 'packaging\requirements-build.txt')
    if ($LASTEXITCODE -ne 0) { throw "PyInstaller installation failed for $Name." }

    $nameDist = Join-Path $distRoot $Name
    $nameWork = Join-Path $workRoot $Name
    # PyInstaller 6.19 still supports this flag; 6.20 removed the WinSxS option.
    & $python -m PyInstaller --clean --noconfirm --onedir --win-private-assemblies `
        --name $Name --distpath $distRoot --workpath $nameWork --specpath $specRoot `
        @Options $Script
    if ($LASTEXITCODE -ne 0) { throw "PyInstaller failed for $Name." }
    if (-not (Test-Path -LiteralPath (Join-Path $nameDist ($Name + '.exe')))) {
        throw "PyInstaller did not produce the expected onedir executable for $Name."
    }
}

$appleSource = Join-Path $root 'vendor\applemusic-upstream'
$appleData = Join-Path $appleSource 'amdl'
if (-not (Test-Path -LiteralPath $appleData)) { throw 'Apple Music source package is missing.' }

Invoke-WorkerBuild -Name 'musicdl-worker' -Requirements 'packaging\requirements-musicdl.txt' `
    -Script (Join-Path $root 'desktop\musicdl-worker.py') -Options @(
        '--collect-all','musicdl',
        '--collect-all','av',
        '--collect-all','curl_cffi',
        '--collect-all','ytmusicapi',
        '--collect-all','pywidevine',
        '--collect-all','nodejs_wheel',
        '--hidden-import','musicdl.modules.sources',
        '--hidden-import','musicdl.modules.utils',
        '--hidden-import','websocket'
    )

Invoke-WorkerBuild -Name 'apple-download-worker' -Requirements 'packaging\requirements-applemusic.txt' `
    -Script (Join-Path $root 'desktop\apple-download-worker.py') -Options @(
        '--paths',$appleSource,
        '--add-data',("$appleData;vendor\applemusic-upstream\amdl"),
        '--collect-all','amdl',
        '--collect-all','yt_dlp',
        '--collect-all','gamdl',
        '--collect-all','cryptography',
        '--hidden-import','amdl.core_downloader',
        '--hidden-import','amdl.enums',
        '--hidden-import','yt_dlp.extractor',
        '--hidden-import','cryptography.hazmat.bindings._rust'
    )

foreach ($pair in @(
    @{ Source = (Join-Path $distRoot 'musicdl-worker'); Target = $musicTarget },
    @{ Source = (Join-Path $distRoot 'apple-download-worker'); Target = $appleTarget }
)) {
    if (Test-Path -LiteralPath $pair.Target) {
        $resolved = [IO.Path]::GetFullPath($pair.Target)
        if (-not $resolved.StartsWith([IO.Path]::GetFullPath((Join-Path $root 'vendor')), [StringComparison]::OrdinalIgnoreCase)) {
            throw 'Refusing to replace an output outside vendor/.'
        }
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
    Copy-Item -LiteralPath $pair.Source -Destination $pair.Target -Recurse
}

Write-Output 'Built both Windows x64 Python helpers as PyInstaller onedir folders.'

$ErrorActionPreference = 'Stop'
if(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'desktop\unified.json')){
    $runtimeInfo = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'desktop\unified.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $desktopExe = Join-Path $PSScriptRoot ([string]$runtimeInfo.entry)
    if(-not (Test-Path -LiteralPath $desktopExe)){ throw '缺少 Electron 主程序；请先运行 tools\prepare-release-runtime.ps1。' }
    Start-Process -FilePath $desktopExe -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
    return
}
$appRoot = $PSScriptRoot
$serverScript = Join-Path $appRoot 'server.mjs'
$releaseVersion = (Get-Content -LiteralPath (Join-Path $appRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
$runtimeFile = Join-Path $appRoot 'runtime\node.exe'
if (-not (Test-Path -LiteralPath $runtimeFile)) {
    $runtimeCommand = Get-Command node -ErrorAction SilentlyContinue
    if (-not $runtimeCommand) { throw 'Node.js 24 or later is required.' }
    $runtimeFile = $runtimeCommand.Source
}
$appReady = $false
try {
    $healthState = Invoke-RestMethod -Uri 'http://127.0.0.1:4318/api/health' -TimeoutSec 2
    if ($healthState.version -ne $releaseVersion -or -not $healthState.native) {
        $managedPidFile = Join-Path $appRoot 'data\service.pid'
        if (-not (Test-Path -LiteralPath $managedPidFile)) { throw 'Another service is using the music port. No process was stopped.' }
        $managedServiceId = 0
        if (-not [int]::TryParse((Get-Content -LiteralPath $managedPidFile -Raw).Trim(), [ref]$managedServiceId)) { throw 'Invalid service record. No process was stopped.' }
        $managedService = Get-CimInstance Win32_Process -Filter "ProcessId = $managedServiceId"
        if (-not $managedService.CommandLine -or $managedService.CommandLine.IndexOf($serverScript, [StringComparison]::OrdinalIgnoreCase) -lt 0) { throw 'The music port is not owned by this app. No process was stopped.' }
        & (Join-Path $appRoot 'Stop.ps1')
        Start-Sleep -Milliseconds 400
    } else { $appReady = $true }
} catch [System.Net.WebException] {} catch { if ($healthState) { throw } }
if (-not $appReady) {
    $storageFolder = Join-Path $appRoot 'data'
    New-Item -ItemType Directory -Force -Path $storageFolder | Out-Null
    $env:PORT = '4318'
    $env:MINELINK_DATA = $storageFolder
    $env:MINELINK_NATIVE = '1'
    $env:MINELINK_START_UI = '0'
    $serviceProcess = Start-Process -FilePath $runtimeFile -ArgumentList @('--no-warnings', ('"' + $serverScript + '"')) -WorkingDirectory $appRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $storageFolder 'service.log') -RedirectStandardError (Join-Path $storageFolder 'service-error.log')
    Set-Content -LiteralPath (Join-Path $storageFolder 'service.pid') -Value $serviceProcess.Id -Encoding ascii
    for ($attemptNumber = 0; $attemptNumber -lt 40; $attemptNumber++) {
        try { $appReady = (Invoke-RestMethod -Uri 'http://127.0.0.1:4318/api/health' -TimeoutSec 1).version -eq $releaseVersion } catch {}
        if ($appReady) { break }
        if ($serviceProcess.HasExited) { throw 'Music service failed. Read data\service-error.log.' }
        Start-Sleep -Milliseconds 200
    }
    if (-not $appReady) { throw 'Music service did not become ready.' }
}
$windowSignal = $null
for ($signalAttempt = 0; $signalAttempt -lt 60; $signalAttempt++) {
    try { $windowSignal = [System.Threading.EventWaitHandle]::OpenExisting('Local\MineLink.ShowUI.4318'); break } catch {}
    Start-Sleep -Milliseconds 200
}
if (-not $windowSignal) { throw 'Native audio host did not start. Read data\service-error.log.' }
try { $windowSignal.Set() | Out-Null } finally { $windowSignal.Dispose() }


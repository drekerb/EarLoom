$ErrorActionPreference = 'Stop'
$desktopRecord=Join-Path $PSScriptRoot 'data\desktop.pid'
if(Test-Path -LiteralPath $desktopRecord){
    $desktopId=0
    if([int]::TryParse((Get-Content -LiteralPath $desktopRecord -Raw).Trim(),[ref]$desktopId)){
        $desktop=Get-Process -Id $desktopId -ErrorAction SilentlyContinue
        if($desktop -and $desktop.Path -in @((Join-Path $PSScriptRoot 'Earloom.exe'), (Join-Path $PSScriptRoot 'MineLink.exe'))){
            $pipe=[IO.Pipes.NamedPipeClientStream]::new('.','MineLink.Control.4318',[IO.Pipes.PipeDirection]::Out)
            try{$pipe.Connect(1500);$writer=[IO.StreamWriter]::new($pipe);$writer.AutoFlush=$true;$writer.WriteLine('quit');$desktop.WaitForExit(7000)|Out-Null}finally{$pipe.Dispose()}
            if(-not $desktop.HasExited){throw 'Earloom did not finish exiting. No unrelated process was stopped.'}
            Remove-Item -LiteralPath $desktopRecord
            Write-Host 'Earloom fully exited.'
            return
        }
    }
}
$pidFile = Join-Path $PSScriptRoot 'data\service.pid'
if (-not (Test-Path -LiteralPath $pidFile)) { Write-Host 'No launcher-managed music service found.'; exit 0 }
$serviceId = 0
if (-not [int]::TryParse((Get-Content -LiteralPath $pidFile -Raw).Trim(), [ref]$serviceId)) { throw 'Invalid service PID.' }
$serviceInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $serviceId"
$expectedScript = Join-Path $PSScriptRoot 'server.mjs'
if ($serviceInfo -and $serviceInfo.CommandLine -and $serviceInfo.CommandLine.IndexOf($expectedScript, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
    try {
        $quitSignal=[System.Threading.EventWaitHandle]::OpenExisting('Local\MineLink.Quit.4318')
        try {$quitSignal.Set() | Out-Null} finally {$quitSignal.Dispose()}
        $serviceProcess=Get-Process -Id $serviceId -ErrorAction SilentlyContinue
        if($serviceProcess){$serviceProcess.WaitForExit(5000) | Out-Null}
    } catch {}
    $remaining=Get-CimInstance Win32_Process -Filter "ProcessId = $serviceId"
    if($remaining -and $remaining.CommandLine.IndexOf($expectedScript,[StringComparison]::OrdinalIgnoreCase) -ge 0){Stop-Process -Id $serviceId}
    Remove-Item -LiteralPath $pidFile
    Write-Host 'Earloom service stopped. Playback and phone transfers are now unavailable.'
} elseif (-not $serviceInfo) {
    Remove-Item -LiteralPath $pidFile
    Write-Host 'The music service has already stopped.'
} else { throw 'PID belongs to a different process. Nothing was stopped.' }

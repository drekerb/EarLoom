$ErrorActionPreference='Stop'
$compiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /target:exe /optimize+ /r:System.Drawing.dll ('/out:'+(Join-Path $PSScriptRoot 'TrayIconBuilder.exe')) (Join-Path $PSScriptRoot 'TrayIconBuilder.cs')
if($LASTEXITCODE -ne 0){throw 'Tray icon build failed'}
& (Join-Path $PSScriptRoot 'TrayIconBuilder.exe') (Join-Path $PSScriptRoot '../desktop/tray-icons')

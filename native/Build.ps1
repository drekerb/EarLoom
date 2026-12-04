$ErrorActionPreference = 'Stop'
$frameworkPath = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$compilerFile = Join-Path $frameworkPath 'csc.exe'
if (-not (Test-Path -LiteralPath $compilerFile)) { throw '.NET Framework 4.8 (64-bit) is required.' }
& (Join-Path $PSScriptRoot 'BuildIcon.ps1')
$launcherOutput=Join-Path $PSScriptRoot '..\Earloom.exe'
if(Test-Path -LiteralPath (Join-Path $PSScriptRoot '..\desktop\unified.json')){$launcherOutput=Join-Path $PSScriptRoot 'MineLink.LegacyLauncher.exe'}
$iconArgument='/win32icon:'+(Join-Path $PSScriptRoot '..\Earloom.ico')
& $compilerFile $iconArgument /nologo /target:winexe /platform:x64 /optimize+ /utf8output /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll ('/out:' + $launcherOutput) (Join-Path $PSScriptRoot 'Launcher.cs') (Join-Path $PSScriptRoot 'SoftCorners.cs') (Join-Path $PSScriptRoot 'AppIdentity.cs')
if ($LASTEXITCODE -ne 0) { throw 'Launcher compilation failed.' }
& $compilerFile $iconArgument /nologo /target:winexe /platform:x64 /optimize+ /utf8output /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.Web.Extensions.dll ('/r:' + (Join-Path $frameworkPath 'WPF\WindowsBase.dll')) ('/r:' + (Join-Path $frameworkPath 'WPF\PresentationCore.dll')) ('/out:' + (Join-Path $PSScriptRoot 'MineLink.Host.exe')) (Join-Path $PSScriptRoot 'PlayerHost.cs') (Join-Path $PSScriptRoot 'SoftCorners.cs') (Join-Path $PSScriptRoot 'AppIdentity.cs')
if ($LASTEXITCODE -ne 0) { throw 'Native player compilation failed.' }
& $compilerFile $iconArgument /nologo /target:winexe /platform:x64 /optimize+ /utf8output /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.Web.Extensions.dll ('/r:' + (Join-Path $PSScriptRoot 'Microsoft.Web.WebView2.Core.dll')) ('/r:' + (Join-Path $PSScriptRoot 'Microsoft.Web.WebView2.WinForms.dll')) ('/out:' + (Join-Path $PSScriptRoot 'MineLink.UI.exe')) (Join-Path $PSScriptRoot 'PlayerWindow.cs') (Join-Path $PSScriptRoot 'SoftCorners.cs') (Join-Path $PSScriptRoot 'AppIdentity.cs')
if ($LASTEXITCODE -ne 0) { throw 'Native window compilation failed.' }


& $compilerFile /nologo /target:winexe /platform:x64 /optimize+ /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll ('/win32manifest:'+(Join-Path $PSScriptRoot 'TaskbarLyricsHost.manifest')) ('/out:'+(Join-Path $PSScriptRoot 'MineLink.Taskbar.exe')) (Join-Path $PSScriptRoot 'TaskbarLyricsHost.cs') (Join-Path $PSScriptRoot 'TaskbarPlaybackPanel.cs') (Join-Path $PSScriptRoot 'AppIdentity.cs')
if ($LASTEXITCODE -ne 0) { throw 'Taskbar lyrics compilation failed.' }

& $compilerFile /nologo /target:exe /platform:x64 /optimize+ /r:System.Drawing.dll /r:System.Core.dll /r:System.Web.Extensions.dll ('/out:' + (Join-Path $PSScriptRoot 'MineLink.Fonts.exe')) (Join-Path $PSScriptRoot 'FontFamilies.cs')
if ($LASTEXITCODE -ne 0) { throw 'Font enumeration compilation failed.' }

& $compilerFile /nologo /target:exe /platform:x64 /optimize+ ('/out:' + (Join-Path $PSScriptRoot 'MineLink.Window.exe')) (Join-Path $PSScriptRoot 'WindowPresentation.cs')
if ($LASTEXITCODE -ne 0) { throw 'Window presentation compilation failed.' }

$metadata = Join-Path $env:WINDIR 'System32\WinMetadata'
& $compilerFile $iconArgument /nologo /target:winexe /platform:x64 /optimize+ /utf8output /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.Runtime.dll /r:System.Runtime.WindowsRuntime.dll /r:System.Runtime.InteropServices.WindowsRuntime.dll ('/r:'+(Join-Path $metadata 'Windows.Media.winmd')) ('/r:'+(Join-Path $metadata 'Windows.Foundation.winmd')) ('/r:'+(Join-Path $metadata 'Windows.Storage.winmd')) ('/out:'+(Join-Path $PSScriptRoot 'SystemMediaHost.exe')) (Join-Path $PSScriptRoot 'SystemMediaHost.cs') (Join-Path $PSScriptRoot 'AppIdentity.cs')
if ($LASTEXITCODE -ne 0) { throw 'System media controls compilation failed.' }

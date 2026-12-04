$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
& (Join-Path $root 'runtime/node.exe') (Join-Path $root 'tools/build-earloom-icon.mjs')
if($LASTEXITCODE){throw 'Earloom icon generation failed'}

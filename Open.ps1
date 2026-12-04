try {
    & (Join-Path $PSScriptRoot 'Launch.ps1')
} catch {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show("播放器暂时无法打开。请关闭后重试。`r`n`r`n" + $_.Exception.Message, 'MineLink', 'OK', 'Error') | Out-Null
    exit 1
}


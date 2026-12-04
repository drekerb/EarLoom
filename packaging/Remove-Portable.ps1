param([switch]$Confirmed)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
$packageRoot=[IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\')
$marker=Join-Path $packageRoot '.minelink-portable.json'
if(-not (Test-Path -LiteralPath $marker)){throw 'Portable package marker missing. Nothing was deleted.'}
$identity=Get-Content -LiteralPath $marker -Raw | ConvertFrom-Json
if($identity.product -notin @('Earloom','MineLink') -or $identity.edition -ne 'portable-full' -or $packageRoot -eq [IO.Path]::GetPathRoot($packageRoot).TrimEnd('\')){throw 'Invalid portable package. Nothing was deleted.'}
if(-not $Confirmed){
 $message="将永久删除这份 Earloom 便携版和目录内的数据、缓存及下载文件：`r`n$packageRoot`r`n`r`n外部音乐、外部下载目录及其他副本不会删除。请先备份需要保留的文件。"
 if([Windows.Forms.MessageBox]::Show($message,'卸载并清理 Earloom','YesNo','Warning') -ne 'Yes'){exit}
}
$exe=Join-Path $packageRoot ($identity.product + '.exe')
$main=@(Get-CimInstance Win32_Process -Filter "name='$($identity.product).exe'" | Where-Object {$_.ExecutablePath -ieq $exe -and $_.CommandLine -notmatch '--type='})
if($main.Count){
 $pipe=[IO.Pipes.NamedPipeClientStream]::new('.','MineLink.Control.4318',[IO.Pipes.PipeDirection]::Out)
 try{$pipe.Connect(2000);$writer=[IO.StreamWriter]::new($pipe);$writer.AutoFlush=$true;$writer.WriteLine('quit')}finally{$pipe.Dispose()}
 for($i=0;$i -lt 40;$i++){if(-not(Get-Process -Id $main.ProcessId -ErrorAction SilentlyContinue)){break};Start-Sleep -Milliseconds 250}
 if(Get-Process -Id $main.ProcessId -ErrorAction SilentlyContinue){throw 'Earloom did not exit. Nothing was deleted.'}
}
# Remove startup only when the registered command belongs to this exact portable copy.
$startupName='MineLink.Desktop.Player'
$runKey='HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$startupCommand=(Get-ItemProperty -LiteralPath $runKey -Name $startupName -ErrorAction SilentlyContinue).$startupName
if($startupCommand -and ($startupCommand.StartsWith('"'+$exe+'"',[StringComparison]::OrdinalIgnoreCase) -or $startupCommand.StartsWith($exe+' ',[StringComparison]::OrdinalIgnoreCase))){
 Remove-ItemProperty -LiteralPath $runKey -Name $startupName -ErrorAction SilentlyContinue
 Remove-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' -Name $startupName -ErrorAction SilentlyContinue
}
# Win32 extended paths also handle dependency filenames longer than Windows PowerShell 5's limit.
# Reparse directories are removed as links; their external targets are never enumerated.
Add-Type @'
using System;using System.ComponentModel;using System.Runtime.InteropServices;
public static class MineLinkPortableRemoval {
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct Entry {
  public uint attrs;public System.Runtime.InteropServices.ComTypes.FILETIME created,accessed,written;
  public uint high,low,reserved1,reserved2;
  [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)]public string name;
  [MarshalAs(UnmanagedType.ByValTStr,SizeConst=14)]public string alternate;
 }
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern IntPtr FindFirstFileW(string p,out Entry e);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool FindNextFileW(IntPtr h,out Entry e);
 [DllImport("kernel32.dll")]static extern bool FindClose(IntPtr h);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool DeleteFileW(string p);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool RemoveDirectoryW(string p);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool SetFileAttributesW(string p,uint a);
 static void Check(bool ok,string p){if(!ok)throw new Win32Exception(Marshal.GetLastWin32Error(),p);}
 public static void Remove(string root){Walk(@"\\?\"+root);}
 static void Walk(string dir){
  Entry e;IntPtr h=FindFirstFileW(dir+@"\*",out e);
  if(h!=new IntPtr(-1))try{do{
   if(e.name=="."||e.name=="..")continue;
   string child=dir+@"\"+e.name;bool directory=(e.attrs&16)!=0,reparse=(e.attrs&1024)!=0;
   if(directory&&!reparse)Walk(child);
   else{SetFileAttributesW(child,e.attrs&~1u);Check(directory?RemoveDirectoryW(child):DeleteFileW(child),child);}
  }while(FindNextFileW(h,out e));int last=Marshal.GetLastWin32Error();if(last!=18)throw new Win32Exception(last,dir);
  }finally{FindClose(h);}else{int last=Marshal.GetLastWin32Error();if(last!=2)throw new Win32Exception(last,dir);}
  SetFileAttributesW(dir,16);Check(RemoveDirectoryW(dir),dir);
 }
}
'@
try{Set-Location -LiteralPath $env:TEMP;[MineLinkPortableRemoval]::Remove($packageRoot)}catch{if(-not $Confirmed){[Windows.Forms.MessageBox]::Show($_.Exception.Message,'清理未完成')|Out-Null};throw}

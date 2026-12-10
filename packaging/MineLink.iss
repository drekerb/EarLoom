#ifndef PackageSource
  #error PackageSource must point to the clean portable staging directory
#endif
[Setup]
AppId={{89C1F525-6A12-4326-A248-12007C21E960}
AppName=Earloom
AppVersion=1.1.0
AppPublisher=Earloom
DefaultDirName={localappdata}\Programs\EarLoom
DefaultGroupName=Earloom
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.19045
OutputDir=..\dist
OutputBaseFilename=Earloom-1.1.0-Windows-x64-Setup
SetupIconFile={#PackageSource}\Earloom.ico
UninstallDisplayIcon={app}\Earloom.exe
Compression=zip/1
SolidCompression=no
WizardStyle=modern
DisableProgramGroupPage=yes
DisableDirPage=no
CloseApplications=yes
RestartApplications=no
Uninstallable=yes
SetupLogging=yes

[Languages]
Name: "chinesesimp"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; Flags: checkedonce

[Files]
Source: "{#PackageSource}\*"; DestDir: "{app}"; Excludes: ".minelink-portable.json,Remove-Portable.ps1,卸载并清理.cmd,文件校验.json,使用说明.txt"; Flags: ignoreversion recursesubdirs createallsubdirs

Source: "{#SourcePath}\安装使用说明.txt"; DestDir: "{app}"; DestName: "使用说明.txt"; Flags: ignoreversion

[Icons]
Name: "{group}\Earloom"; Filename: "{app}\Earloom.exe"; WorkingDir: "{app}"; AppUserModelID: "MineLink.Desktop.Player"
Name: "{group}\卸载 Earloom"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Earloom"; Filename: "{app}\Earloom.exe"; WorkingDir: "{app}"; AppUserModelID: "MineLink.Desktop.Player"; Tasks: desktopicon

[Run]
Filename: "{app}\Earloom.exe"; Description: "启动 Earloom"; Flags: nowait postinstall skipifsilent

[Code]
function IsDotNet48: Boolean;
var Release: Cardinal;
begin
  Result := RegQueryDWordValue(HKLM, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Release', Release) and (Release >= 528040);
end;

function InitializeSetup: Boolean;
begin
  Result := True;
  if not IsDotNet48 then
    if MsgBox('本机没有检测到 .NET Framework 4.8。' + #13#10 +
      'EarLoom 的托盘、播放宿主等原生组件需要它。' + #13#10 +
      'Windows 10 22H2 和 Windows 11 通常已经自带；如果装完打不开，请先安装微软官方 .NET Framework 4.8 再启动。' + #13#10#13#10 +
      '仍要继续安装吗？', mbConfirmation, MB_YESNO) = IDNO then
      Result := False;
end;

var DeleteLocalData: Boolean;
function InitializeUninstall(): Boolean;
begin
  Result := True;
  DeleteLocalData := False;
end;
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var Command: String;
begin
  if CurUninstallStep = usUninstall then begin
    if UninstallSilent then
      DeleteLocalData := False
    else
      DeleteLocalData := MsgBox('同时删除此安装目录内的账号、设置、缓存和下载文件？' + #13#10 +
        '安装目录以外的音乐和下载文件不会删除。选择“否”可保留本机数据。', mbConfirmation, MB_YESNO) = IDYES;
    if RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'MineLink.Desktop.Player', Command) then
      if Pos('"' + ExpandConstant('{app}\Earloom.exe') + '"', Command) = 1 then begin
        RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'MineLink.Desktop.Player');
        RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run', 'MineLink.Desktop.Player');
      end;
  end;
  if (CurUninstallStep = usPostUninstall) and DeleteLocalData then
    DelTree(ExpandConstant('{app}\data'), True, True, True);
end;

[Messages]
SetupAppTitle=安装
SetupWindowTitle=安装 - %1
ButtonBack=< 上一步(&B)
ButtonNext=下一步(&N) >
ButtonInstall=安装(&I)
ButtonOK=确定
ButtonCancel=取消
ButtonFinish=完成(&F)
ButtonBrowse=浏览(&B)...
WizardSelectDir=选择安装位置
SelectDirDesc=您要将 [name] 安装到哪里？
SelectDirLabel3=安装程序将安装 [name] 到下列文件夹。
WizardSelectTasks=选择附加任务
SelectTasksDesc=您还需要执行哪些任务？
SelectTasksLabel2=选择需要创建的快捷方式，然后点击“下一步”。
WizardReady=准备安装
ReadyLabel1=现在可以开始安装 [name]。
ReadyLabel2b=点击“安装”继续，或点击“上一步”检查设置。
WizardInstalling=正在安装
InstallingLabel=请稍候，正在安装 [name]。
FinishedHeadingLabel=[name] 安装完成
FinishedLabelNoIcons=安装程序已在您的电脑上安装 [name]。
FinishedLabel=安装程序已在您的电脑上安装 [name]，可通过快捷方式启动。
UninstallAppFullTitle=卸载 %1
UninstallStatusLabel=正在从您的电脑移除 %1，请稍候。
ConfirmUninstall=您确定要卸载 %1 吗？
UninstalledAll=%1 已成功卸载。

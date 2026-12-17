; 小安派工作台 · AiPi Workbench — Inno Setup 6 安装包脚本
; 使用：先 node build-dist.cjs，再 ISCC.exe installer.iss（或 npm run build:installer）
; 说明：本机的 Electron 44.11.5 需要 --no-sandbox 才能启动；开始菜单/桌面快捷方式已带该参数。

#define AppName "小安派工作台"
#define AppNameEn "AiPi Workbench"
#define AppVersion "0.1.0"
#define AppPublisher "安信可 Ai-Thinker"
#define AppExeName "AiPi-Workbench.exe"
#define AppSourceDir "dist\AiPi-Workbench-win32-x64"
; TestMode: pass ISCC /DTestMode=1 to build a file-copy-only variant (no uninstaller/registry/icons) for sandboxed verification.

[Setup]
AppId={{0DF5738D-34FD-45E4-BE3B-CE65B7A4BF56}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL=https://aipi.ai-thinker.com
DefaultDirName={localappdata}\Programs\AiPi Workbench
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
#ifdef TestMode
Uninstallable=no
#endif
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=dist\installer
OutputBaseFilename=AiPi-Workbench-Setup-{#AppVersion}
SetupIconFile=renderer\app-icon.ico
UninstallDisplayIcon={app}\{#AppExeName}
UninstallDisplayName={#AppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
SetupLogging=yes
LicenseFile=..\LICENSE
VersionInfoVersion=0.1.0.0
VersionInfoCompany={#AppPublisher}
VersionInfoDescription={#AppName} Installer
VersionInfoProductName={#AppNameEn}
VersionInfoProductVersion={#AppVersion}

[Languages]
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

#ifndef TestMode
[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce

#endif

[Files]
Source: "{#AppSourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

#ifndef TestMode
[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\{#AppExeName}"; Parameters: "--no-sandbox"; WorkingDir: "{app}"; Comment: "{#AppName} {#AppVersion}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; Parameters: "--no-sandbox"; WorkingDir: "{app}"; Comment: "{#AppName} {#AppVersion}"; Tasks: desktopicon

#endif

#ifndef TestMode
[Run]
Filename: "{app}\{#AppExeName}"; Parameters: "--no-sandbox"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent
#endif

# 安装包补丁证据 · Inno Setup `installer.iss`（2026-12-16）

- 用户需求：把独立应用打包成安装包，使用 `installer.iss`（Inno Setup 6）。
- 脚本：[`standalone/installer.iss`](../../../standalone/installer.iss)；构建包装脚本 [`standalone/build-installer.cjs`](../../../standalone/build-installer.cjs)；npm 命令 `build:installer` / `build:all`。
- Inno Setup：6.7.3（本机 `D:\Users\Seahi\AppData\Local\Programs\Inno Setup 6\ISCC.exe`）。

## 1. 脚本要点

- `AppId={{0DF5738D-34FD-45E4-BE3B-CE65B7A4BF56}`；AppName 小安派工作台 / AiPi Workbench；AppVersion 0.1.0；AppPublisher 安信可 Ai-Thinker。
- **按当前用户安装**：`PrivilegesRequired=lowest`，`DefaultDirName={localappdata}\Programs\AiPi Workbench`（无需管理员，默认在用户目录）。
- `ArchitecturesAllowed=x64compatible` / `ArchitecturesInstallIn64BitMode=x64compatible`；`OutputDir=dist\installer`，`OutputBaseFilename=AiPi-Workbench-Setup-0.1.0`；`SetupIconFile=renderer\app-icon.ico`；`UninstallDisplayIcon={app}\AiPi-Workbench.exe`；`LicenseFile=..\LICENSE`；`WizardStyle=modern`、`Compression=lzma2/max`、`SolidCompression=yes`、`CloseApplications=yes`。
- `[Files]` 打包整个 `dist\AiPi-Workbench-win32-x64\*`（100 文件自包含 electron 运行时 + resources/app）。
- `[Icons]`：开始菜单快捷方式「小安派工作台」；可选桌面快捷方式任务 `desktopicon`（`checkedonce` 默认勾选）。两者 `Filename={app}\AiPi-Workbench.exe`，**`Parameters=--no-sandbox`**（本机必须；用户桌面双击运行时不弹黑框）。`[Run]` 完成页启动也带 `--no-sandbox`。
- `[Languages]`：ChineseSimplified（默认第一）+ English。自动生成卸载器，卸载时可保留用户数据。
- **TestMode**：`ISCC /DTestMode=1` 可编译“仅文件复制”的测试变体（`Uninstallable=no`，跳过 [Tasks]/[Icons]/[Run]），用于当前 agent 沙箱（禁止写 HKCU 注册表/桌面快捷方式）中验证文件安装。正常 `npm run build:installer` 不定义 TestMode，包含完整快捷方式与卸载器。
- 构建脚本在 `%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe`、Program Files 常见路径中找 ISCC，也支持环境变量 `ISCC`；要求先 `build:dist`。

## 2. 最终安装包

- `standalone/dist/installer/AiPi-Workbench-Setup-0.1.0.exe`（gitignored 的 `dist/` 下）
- 大小：**114,987,440 字节（约 109.7 MB）**；SHA-256：**`20A3B8F3EA108850437832CDB2D2419C9471E65D60D3258F1A02F9C695C581B5`**
- `node build-installer.cjs` → exit 0，Inno 编译日志 Successful compile，输出与大小确认；构建日志 `evidence/installer-build.out`。
- 输入 dist：100 文件 / 386,491,027 字节，exe SHA `3AAE4FD845C1E6F7EE189992A835FD9E9E3647F3310C7B442F98F113783903F6`（带品牌图标版本，见 S4-evidence §8）。

## 3. 验证与限制

- **测试模式安装成功**：`ISCC /DTestMode=1 /O... /FTest-AiPi-Setup installer.iss` exit0；用 `System.Diagnostics.Process` 直接 CreateProcess、`/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR=<workspace .installer-test\Installed AiPi>`，`TEMP/TMP` 指向工作区（本机 sandbox 子进程不能写系统 Temp）。结果 exit code 0；安装目录 **100 个文件**；`AiPi-Workbench.exe` 的 SHA-256 与 dist 源完全一致；随后启动安装后的 exe（`--no-sandbox --remote-debugging-port=9431` + 隔离 userData）→ CDP 返回 title「小安派工作台」、本地 host URL `http://127.0.0.1:49953/?token=…`，页面正常提供。日志保存 `evidence/installer-testmode-install.log`。
- **完整安装（含快捷方式/卸载器）在当前 agent 沙箱未成功验证**：release 安装器运行到创建桌面/开始菜单快捷方式（`IPersistFile::Save 失败 0x80070005 拒绝访问`）与写 `HKCU\...\Uninstall\{AppId}_is1`（RegCreateKeyEx 0x80070005）时失败，Inno 自动回滚（exit code 4，无残留安装目录）。文件复制/解压/临时目录等在失败前已完成，说明此限制来自 agent 环境对 HKCU 与桌面快捷方式写入的权限，不是脚本编译/文件复制错误。**真实桌面双击安装器后的快捷方式生成/卸载器/注册表项/实际安装 UI 需要用户在普通桌面确认。**
- 未做代码签名（安装器/卸载器/exe 均未签名；Windows 可能显示未知发布者/SmartScreen）。未做安装目录自定义 UI 之外的高级选项、静默更新、文件关联。
- 验证完成后已清理 `.installer-test` 测试目录；保留源码、dist、安装器和日志证据。

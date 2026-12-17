# 更新日志（CHANGELOG）

格式：每个版本写「日期 / 新增 / 变更 / 修复 / 已知限制」，与 git tag、GitHub Release 对应。版本号从 0.1.0 起。

## [0.1.0] - 2026-12-17（交接基线）

### 新增

- 独立 Electron 桌面应用（`standalone/`，S1–S4）：Electron 壳与核心工作台（9 个内置硬件插件、6 路 UART 主机画布、属性面板、规则、预览/代码视图）、`.aipi` 打开/保存/自动保存与恢复/最近文件/关闭确认/单实例、独立 AI 对话面板（DeepSeek 默认、任意 OpenAI 兼容 provider、历史与设置落本地）、本地 `127.0.0.1` 宿主与 token 鉴权、插件安装/移除/更新检查。
- Windows x64 打包脚本：`build:dist`（便携目录，Electron 44.11.5）、`build:installer`（Inno Setup 6）、品牌图标与启动器脚本。
- 自动验收脚本：`test:smoke`（28）、`test:s2`（80）、`test:s3`（57）、`test:s4`（29，打包产物）。
- 交接资料：`HANDOFF.md`、`REQUIREMENTS.md`、`BACKLOG.md`、`docs/DECISIONS.md`、`docs/GIT-BASELINE.md`、`docs/LEGACY-MIGRATION.md`、`docs/standalone-electron/ACCEPTANCE-CHECKLIST.md`；Windows CI（`.github/workflows/ci.yml`，静态检查 + 观察性界面冒烟）。

### 已知限制

- 未做代码签名；仅 Windows x64；无自动更新、多平台、账号与遥测。
- 普通 Windows 桌面的默认 `%APPDATA%`、原生对话框真人点击、开始菜单/桌面快捷方式、卸载器尚未真人走查（见 HANDOFF §5、验收清单）。
- 真实 DeepSeek / 第三方 provider 未验证（只测过本地 mock）。
- API Key 明文存本地 `userData/chat-settings.json`，`getSettings` 仍回传渲染层。
- 工具栏「连接设备 / 下发到设备」为演示，`/aipi-workbench/agent/poll` 恒空；不生成可执行逻辑文件。
- 已知缺陷清单与优先级：`BACKLOG.md`、`docs/DECISIONS.md`（Q-09）。

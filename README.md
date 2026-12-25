# 小安派工作台 · AiPi Workbench（独立 Electron 应用）

> 工程交接先读：[HANDOFF.md](HANDOFF.md)（产品规划入口、主要功能、架构地图、构建/测试、已知限制与后续建议）；需求见 [REQUIREMENTS.md](REQUIREMENTS.md)。

> 2026-12-15 方向变更：小安派工作台现在是**独立 Electron 桌面应用**，不再作为 DeepSeek Harness 的插件。
> 运行时不需要 DSH、不读取 DSH 账号/会话/profile；旧 DSH 插件代码仍留在仓库中作 legacy（见文末）。
> 当前状态：S1–S4 全部完成，每个里程碑都经独立 Tester + Reviewer 双 PASS（计划与记录：[docs/standalone-electron/PLAN.md](docs/standalone-electron/PLAN.md)）。

## 交接资料索引（先读这几份）

| 文档 | 用途 |
|---|---|
| [HANDOFF.md](HANDOFF.md) | 工程师交接指南：产品、架构、运行/构建/测试、已验证边界与已知限制 |
| [REQUIREMENTS.md](REQUIREMENTS.md) | 需求基线（回填版）：功能/非功能状态、非目标、待确认问题 |
| [BACKLOG.md](BACKLOG.md) | 交接后待办：按优先级拆好的任务、完成标准与依赖 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 已定决策与待拍板的 9 个问题（含建议默认） |
| [docs/standalone-electron/ACCEPTANCE-CHECKLIST.md](docs/standalone-electron/ACCEPTANCE-CHECKLIST.md) | 普通 Windows 桌面验收记录模板（补齐未验证项） |
| [docs/GIT-BASELINE.md](docs/GIT-BASELINE.md) | 当前 git 状态、提交分组、tag 与推送步骤 |
| [docs/LEGACY-MIGRATION.md](docs/LEGACY-MIGRATION.md) | 旧 DSH 插件（legacy）隔离 / 搬迁方案 |
| [CHANGELOG.md](CHANGELOG.md) | 版本记录（从 0.1.0 基线开始） |

## 快速开始（开发）

```powershell
cd standalone
pnpm install        # 或 npm install
# 若 node_modules/electron/dist/electron.exe 不存在：
node node_modules/electron/install.js
npm start
```

- **本机实测（2026-12-15）**：Electron 44.11.5 不加 `--no-sandbox` 启动会崩溃（exit -2147483645 / 0x80000003）；打包 exe 双击也是同样现象。因此在本机可用 `npm run dev`（等价 `npm start` 但自动给 Electron 加 `--no-sandbox`），或给 `npm start` 先设 `AIPI_NO_SANDBOX=1`；打包版请双击同目录的 `启动小安派工作台.cmd`（内部加 `--no-sandbox`）。其他 Windows 机器是否同样需要未验证。
- **本机 agent 的 Windows 沙箱里**（Electron 子进程还写不了 AppData/Temp）需要：

```powershell
$env:AIPI_NO_SANDBOX='1'
$env:AIPI_WORKBENCH_USER_DATA="$PWD\.userdata-dev"
npm start
```

  `launch.cjs` 只在显式 `AIPI_NO_SANDBOX=1` / `AIPI_WORKBENCH_DEV=1` 时加 `--no-sandbox`；产品默认不加。
- 用 Task Scheduler 交互令牌 + `--no-sandbox` + 工作区隔离 userData 的探针可以启动打包应用（页面可达）；但**同一探针下默认 `%APPDATA%` 仍被拒写**（当前 agent 环境的限制），所以默认 AppData 与普通桌面双击流程仍只能由你桌面试用验证。所有自动测试用隔离 userData。

## 打包（Windows x64 便携版）

```powershell
cd standalone
npm run build:dist
```

产物：`standalone/dist/AiPi-Workbench-win32-x64/AiPi-Workbench.exe`（Electron 44.11.5，99 个文件 / 386,043,202 字节，约 368.2 MiB 目录；自带 `resources/app`；
不需要 Node、不需要 DSH、不需要安装）。`standalone/dist/BUILD-INFO.json` 记录版本、可执行文件 SHA-256、文件数等。打包脚本是 `standalone/build-dist.cjs`（等价 electron-packager 的目录组装：复制 Electron 运行时 + 独立应用资源，不依赖额外打包器）。

> **本机双击 `AiPi-Workbench.exe` 没窗口？** 请双击同目录的 `启动小安派工作台.cmd`（内容：`AiPi-Workbench.exe --no-sandbox`，使用 `%~dp0`，中文路径可用）。也可命令行 `AiPi-Workbench.exe --no-sandbox`。

打包后验收（需要已构建）：

```powershell
cd standalone
npm run test:s4
```

`test:s4` 直接启动打包产物（不经过开发入口），核对：`resources/app` 资源完整、测试钩子在打包态禁用、用隔离 userData 经 session 回退载入工程、最近文件下拉打开工程、加插件并保存到授权路径、用本地 mock provider 在打包应用里完成聊天、无 console 错误。29 项 PASS；
截图 `docs/standalone-electron/screenshots/s4-packaged.png`。

## 安装包（Inno Setup 6）

```powershell
cd standalone
npm run build:installer   # 需要 Inno Setup 6；先 npm run build:dist；或 npm run build:all
```

产物：`standalone/dist/installer/AiPi-Workbench-Setup-0.1.0.exe`（114,987,440 字节，约 109.7 MB），脚本 [standalone/installer.iss](standalone/installer.iss)。
默认按当前用户安装到 `%LOCALAPPDATA%\Programs\AiPi Workbench`（不需要管理员），创建开始菜单快捷方式、可选桌面快捷方式（默认勾选）、卸载器；快捷方式与安装后启动项均带 `--no-sandbox`（本机必须）。
安装包和卸载器未做代码签名。`build-installer.cjs` 会在 `%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe` 等常见位置找 ISCC，可用环境变量 `ISCC` 指定。

## 日常测试

在 `standalone/` 下：

| 命令 | 覆盖 | 结果（本轮） |
|---|---|---|
| `npm run test:smoke` | S1 独立壳：页面/9 插件 + Hub 内置 RGB/默认画布/代码视图/弹窗/独立插件 API 等 | 28 PASS |
| `npm run test:s2` | S2 工程文件/自动恢复/窗口状态/单实例/安全/关闭确认/布局等（含 B-03 工具栏几何断言） | 86 PASS |
| `npm run test:s3` | S3 独立 AI 对话（本地 mock OpenAI 兼容 provider；错误/重试/会话/重启） | 57 PASS |
| `npm run test:s4` | S4 打包产物验收（需先 `build:dist`） | 30 PASS |
| `node rgb-rules-test.cjs` | 通用传感器/周期 → 内置 RGB 规则编译器：AND/OR/NOT、多规则按顺序执行（不同执行器同时生效）、arg1 字段、错误路径（JS mini-VM） | 20 PASS |
| `node generic-rules-test.cjs` | 通用规则编译：AXK-RUN v3 显式 channel、外接继电器 CALL 3.1、多通道同 plugin_id、多规则按顺序全部执行（同执行器后写覆盖）、三元 AND/OR、错误路径 | 28 PASS |
| `node relay-readback-ui-test.cjs` | 模拟设备 UI：CH2 aipi-relay 自动上画布 + 通用动作选择/保存/编辑 + 外接执行器写入；未回读确认时停在 pending | PASS |
| `node deploy-status-ui-test.cjs` | 模拟设备 UI：连接空设备不清待确认徽标、热加载+回读确认后才清徽标；下发对话框焦点陷阱/`Ctrl+Enter`/Esc；关闭的 AI 抽屉 inert | PASS |
| `node condition-editor-ui-test.cjs` | 规则编辑器：`op:and` 三条件 → 1 组 3 行；不改条件原样保留，改后按 DNF 全量保存 | PASS |
| `node sensor-rule-real-ui-test.cjs` | 真机 UI：AHT20 温度条件 → 内置 RGB，AXK-RUN v3 下发 + 热加载 + faults=0 | PASS（需固件 a44bd64+） |
| `node rgb-rules-ui-test.cjs` | 真机 UI：Hub 内置 RGB → 任意传感器条件编辑 → 热加载 → 改阈值再热加载 | PASS |
| `node radar-rgb-real-test.cjs` | 真机：雷达 有人+距离（arg1 经 LOAD+COMPUTE）+ AND/OR 多规则 | PASS |
| `node device-readback-ui-test.cjs` | 真机 UI：连接后自动上画布（雷达 UART2 / AHT20 UART3）+ 实时温度/距离回读 | PASS |
| `node temp-led-test.cjs` | 旧版 AHT20 温控 CMP 编译器回归（legacy fixture；新规则模型见 rgb-rules-test） | 20 PASS |

测试证据在 `docs/standalone-electron/milestones/`（每里程碑 `S*-evidence.md`、独立 `S*-test.md`、`S*-review.md`；B-03 修复见 `B03-toolbar-overlap.md`、`B03-test.md`、`B03-review.md`；PR #4 评审修复见 `PR4-review-fixes.md`；证据输出 `milestones/evidence/`）。
S1–S3 每个里程碑都经过独立 Tester + Reviewer 双 PASS；详见 PLAN §9。根 `node scripts/check.mjs`（旧 DSH 插件的静态检查）目前仍通过。

## 功能（S1–S3）

- **独立 Electron 壳 + 核心工作台**：保留原工作台界面（画布、9 个内置硬件插件 + Hub 内置板载 RGB、属性、规则、代码/预览等）；Electron 主进程起仅监听 `127.0.0.1` 随机端口的本地宿主服务，安全窗口（contextIsolation、禁 nodeIntegration、sandbox、CSP 最小化）；
  每启动会话 token（HttpOnly cookie）保护页面/API，校验 Host/Origin/Content-Type；独立插件注册表（清单白名单、Windows 保留名、内置 id 不可覆盖）。
- **工程文件与数据生命周期**：原生 Electron 主进程完成 `.aipi` 打开/保存（只允许覆盖经对话框/会话授权过的路径）、`userData/autosave.aipi` 自动保存草稿（跨随机端口/重启恢复）、`session.json` 文件绑定与规范指纹（dirty 按最近显式保存/打开比较，不含自动适应的 view）、最近文件下拉、保存路径显示、未保存关闭确认、窗口大小/位置记忆、单实例锁、权限默认拒绝。
- **独立 AI 对话面板**（替换 DSH 会话占位）：自有欢迎区、消息气泡、新对话/会话切换、Provider 设置（默认 DeepSeek `https://api.deepseek.com` / `deepseek-chat`，可填任意 OpenAI 兼容 baseURL/model/apiKey）、无 Key 引导、错误重试（401/429/网络/超时）、非流式主进程请求。对话历史与设置只落本机 userData。
- **官方固件真机链路（2026-12-22 起；2026-12-23 加免复位热加载）**：连接 COM17 后按正式 host-control 回读 `program.info` / `run.status`；`下发到设备` 可编译并安装。固件支持 `program.reload` 时下发后免重启立即生效（真机 309ms）；旧固件回 `UNSUPPORTED_OP` 时自动回退 `device.reboot` + 自动重连。
- **板载 RGB = Hub 默认内置能力（2026-12-23 起）**：不在左侧插件库、不占 UART/Type-C、无连线/不可删除；Hub 内固定显示「板载 RGB · 内置」。只作为规则目标参与交互，**工作台无手动灯控**。设备原 RGB 页/控制中心灯条开关禁用态 V2：整页/磁贴降对比并保留约 20% 原色 + 主题蓝居中横幅“逻辑控制中，此功能禁用”；CC 点按灯条磁贴显示横幅；后续作者模式开关切换工作台/本地轮盘。
  - **设备回读 / 实时值（2026-12-23）**：连接后按官方 `capability.report` 的 plugin.name + display 自动把实际插入的 CH 插件放上画布并对齐 UART（实测 CH2 雷达→UART2、CH3 AHT20→UART3），节点显示在线；`state.report` 显示实时温度/湿度/距离。
  - **任意传感器/周期 → 任意执行器（2026-12-24 解绑灯；2026-12-25 AXK-RUN v3）**：规则模型 `then` 支持内置 RGB（`target:'builtin:onboard-rgb'`, `led.set`）或画布上的执行器节点（`uart` + 插件能力动作）；编辑器执行器下拉列出内置 RGB 与画布执行器（当前已绑定编译：`axk-light` → aipi-relay 3.1 写 0/1），触发源/条件（AND/OR/NOT）保持通用。多条规则按列表顺序逐条评估：所有命中的动作都会依次执行，同一执行器后写覆盖先写（不同执行器同时生效）。编译器 `rules/4` 输出 AXK-RUN v3 显式 `channel`（1..6=CH1..CH6，0=本地），支持 AHT20/雷达 `READ/COMPUTE` 与继电器 `CALL` 真机运行；需要固件 aipi-os beta-v0.0.43 / 主线 a44bd64 及以上。未登记动作能力绑定的执行器可保存规则但编译时明确报错。
  - 演示：`aht20-rgb.aipi`（温度两条阈值规则）、`radar-rgb.aipi`（有人+距离 AND/OR）、`onboard-rgb.aipi`（内置 tick）。
  - W1 温度阈值旧样例（AHT20→Power CH1）仍只用于离线编译展示，未纳入本次 AXK-RUN v3 真机验收；v3 已支持的是 AHT20/雷达读取与 `aipi-relay` 的 CH 开/关 CALL。
  - DDCP 插件画布在线/实时值目前覆盖 AHT20 温湿度、RD03 雷达与 aipi-relay；Power 板 cap.invoke 与其他插件还没接 UI 操作。
- 非目标：不做 AI 自动改画布/工具编排/RAG；不改 AiPi-OS。

## 数据位置与隐私

默认应用数据目录：`%APPDATA%\aipi-workbench`（可用 `AIPI_WORKBENCH_USER_DATA` 覆盖，测试用）：

- `autosave.aipi` 草稿；`session.json` 上次文件绑定/基线；`recent-files.json` 最近文件；`window-state.json` 窗口状态。
- `plugins/` 已安装的自定义插件清单；`chat-settings.json` Provider 设置（**API Key 明文存本地 userData**，未用 OS 密钥链；不写日志）；`chat-state.json` 对话历史。
- 不读写 `%DSH_HOME%`、不加载 DSH 账号/会话。旧 DSH 插件若仍被安装则是另一套 legacy，不会参与独立应用运行。

## 已知限制 / 未验证

- **普通桌面默认启动、默认 AppData 路径、真实 OS 原生保存/打开对话框与关闭确认框的真人点击**未在本 agent 沙箱验证（自动测试用未打包测试钩子/运行期 dialog 桩/固定路径或会话授权路径；打包后测试钩子禁用）。本机实测必须加 `--no-sandbox` 才启动（打包版用 `启动小安派工作台.cmd`）。
- **真实 DeepSeek/第三方 provider 未验证**：本机没有 API Key，只用本地 mock OpenAI 兼容服务测了请求/错误/重试/历史。真实 HTTPS 连通性与模型名/配额未验证。
- API Key 明文存本地 userData；非流式；无停止生成/删除会话入口；`getSettings` 会把 apiKey 回传渲染层用于设置表单；响应体无严格上限；>10 万字符回复会截断；损坏 state 静默重置；200 会话上限通过全局错误提示且无删除入口。
- 打包态验收用种子化的 session/recent 工程绕过原生文件对话框；未测多显示器边缘、最大化恢复、长路径等系统级边界。
- 已知非阻塞 UI/数据残余：`writeDraft` 与 `saveSession` 两个 IPC 非原子；窗口状态上限/退出时 server close await 未做；tipLinked 文案仍写「自动保存到该文件」；`view` 不参与 dirty；部分测试有恒真截图断言/固定桩。
- 独立版界面当前固定中文（`lang="zh-CN"`）；英文 locale 与 legacy DSH 视图的共享工具栏布局仍有重叠风险（见 B-24），不在 B-03 验收范围；1024 窄窗口下恢复/缩窄后的 `leftWidth` 约束另见 B-23。
- 更完整未验证清单见各里程碑证据与测试/评审报告。

## 目录

```
AiPi-Workbench/
├─ standalone/                 独立 Electron 应用（主交付）
│  ├─ main.cjs / preload.cjs   主进程（窗口/文件 IPC/会话授权/关闭确认/单实例）与最小 preload
│  ├─ server.cjs               127.0.0.1 随机端口本地宿主（静态/插件 API/agent 空轮询）
│  ├─ chat-host.cjs            S3 对话宿主（设置/历史/主进程 HTTP）
│  ├─ renderer/                index.html、boot.js、start.js、chat.js、theme.css、vendor(React 18 UMD)
│  ├─ build-dist.cjs           S4 便携打包脚本
│  ├─ smoke-test.cjs / s2-test.cjs / s3-test.cjs / s4-test.cjs
│  └─ README.md                独立应用开发/测试说明
├─ lib/client.js               工作台界面（DSH 插件时代共享；独立版由 renderer/start.js 以最小适配启动）
├─ assets/ plugins 清单等      工作台插件库资源
├─ docs/standalone-electron/   新方向计划与 S1–S4 证据、测试、评审报告
├─ docs/legacy-dsh-plugin.md   旧 DSH 插件版 README 存档
├─ index.js / package.json / cordis.patch.yml / locale/   旧 DSH 插件（legacy）
└─ docs/PUBLISH.md             旧 DSH 插件发布说明（历史，已标注）
```

## 旧 DSH 插件（legacy）

2026-12-15 16:31 前的工作台以 DSH 插件形态交付；该路线已归档。根 `index.js`、`package.json`、`cordis.patch.yml`、`locale/` 与相关文档仍保留，供旧 profile 回退/参考；独立应用不引用它们。旧文档见 [docs/legacy-dsh-plugin.md](docs/legacy-dsh-plugin.md) 与 [docs/desktop-adaptation/PLAN.md](docs/desktop-adaptation/PLAN.md)（历史归档）；旧 DSH 插件发布说明见 [docs/PUBLISH.md](docs/PUBLISH.md)（已标历史，不再是当前发布路径）。
- **旧固件兼容**：AXK-RUN v3 的传感器 `READ` / 外接执行器 `CALL` 需要固件 aipi-os beta-v0.0.43（主线 a44bd64）及以上；旧固件（如 0.2.6）会让这类规则每周期 `faults`，工作台会在设备返回 `BAD_RUNFILE/BAD_REQUEST` 时提示升级固件。
- 满足上述版本要求时，真机可用路径包括板载 RGB 规则、AHT20/雷达条件 → 内置 RGB，以及 AHT20/雷达条件 → `aipi-relay` 开/关。其他执行器（四路继电器、舵机、电机、屏幕、语音）可保存规则但尚未绑定 CALL 能力，编译器会明确报错。

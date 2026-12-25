# 小安派工作台（AiPi Workbench）· 工程师交接指南

> 最后更新：2026-12-17。面向接手继续开发的工程师，先读这一页，再按链接深入。
> 一句话：**小安派工作台已经从 DSH 插件改为独立 Electron 桌面应用**（2026-12-15 用户改变方向）。当前主交付在 `standalone/`；根目录的 DSH 插件代码是 legacy。
> **2026-12-17 补充交接包**：待办清单 → [BACKLOG.md](BACKLOG.md)；已定决策与待拍板的 9 个问题 → [docs/DECISIONS.md](docs/DECISIONS.md)；普通 Windows 验收记录模板 → [docs/standalone-electron/ACCEPTANCE-CHECKLIST.md](docs/standalone-electron/ACCEPTANCE-CHECKLIST.md)；git 现状与提交分组 → [docs/GIT-BASELINE.md](docs/GIT-BASELINE.md)；legacy 搬迁方案 → [docs/LEGACY-MIGRATION.md](docs/LEGACY-MIGRATION.md)；版本记录 → [CHANGELOG.md](CHANGELOG.md)。

## 1. 先读什么（按顺序）

| 文档 | 内容 |
|---|---|
| [REQUIREMENTS.md](REQUIREMENTS.md) | **需求基线（回填版）**：需求来源、目标、功能/非功能需求与状态、非目标、待确认问题 |
| [README.md](README.md) | 独立应用优先的总说明：怎么运行、打包、测试、数据位置、已知限制 |
| [standalone/README.md](standalone/README.md) | 开发启动/测试/打包的具体命令与独立版现状 |
| [docs/standalone-electron/PLAN.md](docs/standalone-electron/PLAN.md) | **正式产品规划**：目标/非目标、架构方向、S1–S4 里程碑与验收、统一通关流程、§9 执行进度（含所有补丁记录） |
| [docs/standalone-electron/milestones/S1-evidence.md](docs/standalone-electron/milestones/S1-evidence.md) → S2/S3/S4-evidence | 每个里程碑的实施者证据 |
| [docs/standalone-electron/milestones/](docs/standalone-electron/milestones) 下 `S*-test.md` / `S*-review.md` | 独立 Tester / Reviewer 的报告（多轮修订的完整过程；最终均 PASS） |
| [docs/standalone-electron/milestones/installer-evidence.md](docs/standalone-electron/milestones/installer-evidence.md) | Inno Setup 安装包脚本、验证与限制 |
| [docs/report/原型设计报告.pdf](docs/report/原型设计报告.pdf)（同目录有 `.html` 与 `img/`） | **更早的产品原型设计报告**：界面/交互/插件形态的初衷与设计语言，适合了解产品为什么长这样 |

旧 DSH 插件时代的资料（不要当作当前架构依据）：[docs/legacy-dsh-plugin.md](docs/legacy-dsh-plugin.md)、[docs/desktop-adaptation/PLAN.md](docs/desktop-adaptation/PLAN.md)、[docs/PUBLISH.md](docs/PUBLISH.md)（顶部已标历史）。

## 2. 产品是什么、主要功能

**小安派工作台**是一个面向安信可（Ai-Thinker）硬件/模组的可视化工作台：用户在画布上选硬件插件，围绕 `AiPi-NodeMCU-Hub` 主机分配到 6 路 UART，再编排事件-动作规则，最后生成工程（`.aipi`）和代码视图。

当前独立应用已实现（S1–S4）：

1. **核心工作台画布**
- 左栏 9 个内置硬件插件（主机/雷达/温湿度/灯继电器/四路继电器/1.3" 屏幕/舵机/直流电机/AI 语音）；板载 RGB 已改为 **Hub 默认内置能力**（不占 UART/Type-C、不在插件库、无手动灯控）。分类筛选、点卡片看属性、拖拽或「放到画布」加入。
   - 主机 6 路 UART 的可视化占用/连线；`已接 N / 6`、逻辑面板自动推断的规则。
   - 属性面板（作者、能力、可上报事件/参数、价格/购买链接、移除）。
   - 「预览 / 代码」切换；代码视图是工程 JSON（`version, host, channels, rules` 等）。
- **真机链路（2026-12-22 起；2026-12-23 加免复位热加载 + 设备回读；2026-12-25 AXK-RUN v3 通用规则）**：官方固件 COM17 → `host-control` 回读 `program.info/run.status`；板载 RGB 为 Hub 内置能力，规则 `任意传感器/tick → 内置 RGB 或外接执行器`（条件 AND/OR/NOT，多规则按顺序执行、同执行器后写覆盖、不同执行器同时生效）编译 AXK-RUN v3 `.run` → 一键下发。新固件支持 `program.reload`（真机 309ms 免重启生效）；旧固件自动回退 `device.reboot` + 自动重连；下发成功以槽位 VALID + seq 匹配且 `run.status.running` 的回读为准。连接后按 `capability.report` 的 plugin.name/display 自动把雷达/温湿度/继电器放上画布并显示在线，`state.report` 显示实时值。**设备 RGB 页/控制中心灯条开关为 V2 禁用态：快照降对比（保留 20% 原色）+ 主题蓝横幅“逻辑控制中，此功能禁用”；CC 灯条磁贴带锁，点按弹横幅 2s**；后续作者模式开关切换工作台/本地模式（`axk_led_cap_workbench_authority` 预留）。演示工程：`demo-projects/aht20-rgb.aipi`（两条温度阈值规则）、`radar-rgb.aipi`（有人+距离 AND/OR）、`onboard-rgb.aipi`（内置 tick）。W1 温度阈值旧样例（AHT20→Power CH1）仍仅离线编译，未纳入本次 v3 真机验收。
   - 「固化为规则」把自动推断的规则变成可编辑规则卡；规则支持条件/动作、复制/删除等（详见 `lib/client.js` 原始实现与 `docs/report`）。

2. **工程文件与桌面数据生命周期（S2）**
   - Electron 原生 `.aipi` 打开/保存（主进程 dialog + fs；只允许覆盖经对话框/会话授权过的路径）；首次保存后 `meta.name` 跟文件名同步；「另存为」`Ctrl+Shift+S`。
   - 独立 `userData/autosave.aipi` 草稿跨随机端口/跨重启恢复；`session.json` 记住上次文件 + 内容指纹 + 授权；`recent-files.json` 最近文件下拉；工具栏显示保存路径。
   - dirty 只按工程内容指纹（排除 `savedAt`、节点 `uid`、`view` 布局）比较；关闭有未保存原生机确认（取消/放弃更改并关闭），放弃时丢草稿。
   - 窗口大小/位置记忆；单实例锁；权限请求默认拒绝；`server` 是仅 `127.0.0.1` 随机端口的本地宿主，会话 token HttpOnly cookie + Host/Origin/Content-Type 校验。

3. **独立 AI 对话面板（S3）**
   - 自有聊天面板（`renderer/chat.js`），不依赖 DSH 会话/账号；欢迎区、消息气泡、新对话、会话下拉切换、设置、错误重试。
   - Provider 设置：默认 DeepSeek（`https://api.deepseek.com` / `deepseek-chat`），也支持任意 OpenAI 兼容 `baseURL` + 模型 + API Key；非流式；错误 401/429/网络/超时映射；无 Key 有引导。
   - 历史/设置存 `userData/chat-state.json` / `chat-settings.json`；每会话最多 200 条、最多 200 个会话；单次最多 50 条消息、单条 100k、总 300k 字符。
   - 已知：API Key **明文**存本地 userData，不写日志；无流式/工具调用/自动改画布；`getSettings` 会把 key 回传渲染层用于设置表单。

4. **插件注册表 / 安装**
   - 内置清单在 `assets/plugins/builtin.json`（9 个；`server.cjs` 读成 catalog entry）。
   - 自装插件在 `userData/plugins/<id>/aipi-plugin.json`；支持 `POST /aipi-workbench/plugins/install`（manifest 或 source：本地目录/raw/GitHub/unpkg/jsdelivr 等）、remove；清单规范化白名单、Windows 保留名拒绝、内置 id 不可覆盖。
   - `/aipi-workbench/plugins/updates` 查 npm latest；`/aipi-workbench/agent/poll` 目前**永远返回 `[]`**（没有 Agent/设备下发后端）。

5. **打包与安装（S4 + 补丁）**
   - `npm run build:dist`：便携目录 `standalone/dist/AiPi-Workbench-win32-x64/`（Electron 44.11.5；B-03 后为 99 文件 / 386,043,202 字节；exe SHA-256 `3AAE4FD845C1E6F7EE189992A835FD9E9E3647F3310C7B442F98F113783903F6`；内置 `resources/app` 自包含；带 `启动小安派工作台.cmd` 本机免 sandbox 崩溃启动）。
   - `npm run build:installer`：Inno Setup 6 脚本 [standalone/installer.iss](standalone/installer.iss)，产物 `standalone/dist/installer/AiPi-Workbench-Setup-0.1.0.exe`（当前 114,987,440 字节；未签名）。默认按用户安装 `%LOCALAPPDATA%\Programs\AiPi Workbench`，开始菜单/可选桌面快捷方式（带 `--no-sandbox`）、卸载器、中文/英文向导。
   - 品牌 logo：用户提供 SVG 原文在 `standalone/renderer/brand-logo.svg`；生成 `app-icon.png`（512）、`app-icon.ico`；窗口图标、favicon、聊天头部/欢迎区、exe 图标（rcedit）均已使用。
   - 打包后的 exe 不需要 Node/DSH；`resources/app` 内 `standalone/main.cjs` 启动，`ROOT_DIR=resources/app`，内含 `lib/client.js`、`assets`、`icon.svg`。

## 3. 架构地图（当前代码）

```
独立应用（standalone/package.json，无 dsh 字段）
├─ main.cjs              Electron 主进程：窗口/单实例/窗口状态、userData、所有 IPC（文件授权、草稿、session、recent、关闭确认、chat）
├─ preload.cjs           contextBridge 暴露 window.aipiDesktop（最小权限，不暴露 Node/ipcRenderer）
├─ server.cjs            127.0.0.1 随机端口本地宿主：token cookie 鉴权/CSP/静态资源/插件 API/空 agent poll
├─ chat-host.cjs         S3 对话宿主：chat-settings/chat-state 读写、主进程 fetch OpenAI 兼容 /chat/completions
├─ renderer/
│   ├─ index.html        页面骨架 + CSP + 脚本加载顺序（vendor react → boot → lib/client.js → chat.js → start.js）
│   ├─ boot.js           window.__ModuleLoader__ / 错误收集
│   ├─ start.js          最小 slots/uiWorkspace 适配；加载 lib/client.js 模块工厂并渲染 main 座位；
│   │                    renderFactorySlot('conversation.content') 返回自有 StandaloneChat
│   ├─ chat.js           独立聊天面板组件（window.__AIPI_STANDALONE_CHAT__）
│   ├─ theme.css         深色主题 token + standalone/chat 样式
│   ├─ brand-logo.svg / app-icon.png / app-icon.ico
│   └─ vendor/react*.js  React 18.3.1 UMD 生产版
├─ launch.cjs            npm start 的 Electron 启动器（仅 AIPI_NO_SANDBOX=1/AIPI_WORKBENCH_DEV=1 时加 --no-sandbox）
├─ dev-launch.cjs        npm run dev：直接设 AIPI_NO_SANDBOX=1 后 require launch.cjs
├─ build-dist.cjs        组装便携目录（复制 Electron 运行时 + resources/app）
├─ patch-exe-icon.cjs    rcedit（devDependency）写 exe 图标/版本
├─ build-installer.cjs   找 ISCC.exe 并调 installer.iss
├─ installer.iss         Inno Setup 6 安装包脚本（含 TestMode 测试分支）
├─ smoke-test.cjs        S1 自动验收（28 项）
├─ s2-test.cjs           S2 自动验收（86 项）
├─ s3-test.cjs           S3 自动验收（57 项，本地 mock provider）
└─ s4-test.cjs           S4 打包产物验收（29 项，直接启动 dist exe）
```

共享/复用：
- `lib/client.js`（约 3000 行，手写 React bundle，无构建）是工作台界面的单一来源；独立版通过 `window.aipiDesktop.isStandalone` 分支复用它。里面有旧 DSH 分支/注释（`renderFactorySlot`、`uiWorkspace`），**独立版不会调用 DSH** 但改这个文件要同时考虑旧分支不被破坏（根 `node scripts/check.mjs` 仍检查旧插件）。
- `assets/plugins/builtin.json` 内置插件数据；`icon.svg` 新的方形品牌 icon（旧 DSH manifest 也用它）。

关键运行流程：`main.whenReady` → `createStandaloneServer` → 创建 BrowserWindow 载入 `http://127.0.0.1:<随机>/?token=…` → server 设 HttpOnly cookie → HTML 载入 vendor/react → boot → `/lib/client.js` → `chat.js` → `start.js` 渲染。所有 API 经 `/aipi-workbench/*`（校验 Host、cookie；写方法校验 Origin/Content-Type）。渲染层不直接联网（CSP `connect-src 'self'`）；AI 请求主进程 fetch。

### Electron IPC（preload 的 `window.aipiDesktop`）

`isStandalone`、`platform`、`getInfo()`、`readDraft()` / `writeDraft(text)` / `clearDraft()`（同步草稿）、`saveProjectText(payload)` / `openProjectFile()`、
`loadSession()` / `saveSession(session)`、`getRecentFiles()` / `openRecentFile(path)`、`setDirty(bool)`、`closeWindow()`（仅未打包测试用）、
`chat.getSettings()/saveSettings()/loadState()/saveState()/send(messages)`。

### userData 数据文件（默认 `%APPDATA%\aipi-workbench`；测试用 `AIPI_WORKBENCH_USER_DATA` 覆盖）

| 文件 | 用途 |
|---|---|
| `autosave.aipi` | 自动保存草稿 |
| `session.json` | 上次保存/打开的路径、名称、内容指纹（重启恢复文件绑定/授权） |
| `recent-files.json` | 最近文件下拉（最多 8） |
| `window-state.json` | 窗口 x/y/w/h/maximized |
| `plugins/<id>/aipi-plugin.json` | 自装插件清单 |
| `chat-settings.json` | Provider baseUrl/model/apiKey（**key 明文**） |
| `chat-state.json` | 对话会话与历史 |
| `Cache/`, `GPUCache/` 等 | Chromium 缓存（可删） |

## 4. 运行 / 构建 / 测试

前置：Windows x64、Node 22+（本机 v22.22.3）；packaging 需 Inno Setup 6（本机 `ISCC.exe` 在 `%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe`）；首次 `cd standalone; pnpm install`（或 `npm install`；若 Electron 二进制缺失运行 `node node_modules/electron/install.js`）。

```powershell
cd standalone
npm run dev            # 开发预览：= npm start + 自动 --no-sandbox（本机必须；不设 userData 时默认 %APPDATA%\aipi-workbench）
npm run test:smoke     # 28 PASS
npm run test:s2        # 86 PASS
npm run test:s3        # 57 PASS（本地 mock provider，无需外网/API key）
npm run build:dist     # 生成 dist/AiPi-Workbench-win32-x64（约 368.2 MiB / 99 文件）
npm run test:s4        # 29 PASS（直接测打包 exe，需先 build:dist）
npm run build:installer # 生成 dist/installer/AiPi-Workbench-Setup-0.1.0.exe（需先 build:dist + Inno Setup 6）
npm run build:all      # build:dist + build:installer
node ..\scripts\check.mjs   # 旧 DSH 插件静态检查（目前仍通过）
```

**本机 agent 沙箱限制（不是产品设计）**：
- Electron 44.11.5 在本机不加 `--no-sandbox` 启动崩溃（exit -2147483645 / 0x80000003）；`npm run dev` 已自动加；`npm start` 需 `$env:AIPI_NO_SANDBOX='1'`；打包版用同目录 `启动小安派工作台.cmd`（内部 `--no-sandbox`），开始菜单/桌面快捷方式也带 `--no-sandbox`。
- 当前 agent 环境的子进程写不了默认 `%APPDATA%` 和系统 Temp（会 EPERM/拒绝访问），所以自动测试都把 `AIPI_WORKBENCH_USER_DATA` 指向 `standalone/.smoke-*`（结束删除）并把 TEMP/TMP 指到工作区。普通桌面用户环境不应当有该问题，但**尚未在本机用普通桌面 token 完整验证**。
- 测试专用环境变量/钩子（仅未打包 `!app.isPackaged` 可用）：`AIPI_WORKBENCH_TEST_SAVE_PATH`、`AIPI_WORKBENCH_TEST_OPEN_PATH`、`AIPI_WORKBENCH_TEST_CLOSE_CHOICE`、`closeWindow` IPC。打包产物里这些被禁用（s4-test 有断言）。**不要把这些当成产品功能或对用户承诺**。
- 安装器完整（快捷方式/注册表/卸载）在 agent 沙箱因拒绝写桌面快捷方式与 HKCU 未跑通；验证用 `ISCC /DTestMode=1` 的纯文件复制变体。普通桌面双击安装/卸载仍未实测。

## 5. 已验证到什么程度 / 主要限制（接手优先知道）

**已通过**：S1–S4 每个里程碑经独立 Tester + Reviewer 双 PASS（多轮修复后）；接手后 B-03 修复后的最新自动测试 28/86/57/29 PASS；根 `scripts/check.mjs` 通过。独立评审确认过无 DSH 运行时依赖、token/Host/Origin/Content-Type 防护、授权路径限制、清单校验、打包自包含等。

**未验证 / 不能宣称已好**：
- **普通桌面真实流程未完整走查**：默认 `%APPDATA%`、原生 `.aipi` 保存/打开对话框、关闭确认框的真人点击、开始菜单/桌面快捷方式、卸载器；本机仅在隔离 userData + 运行期 dialog 桩/会话授权路径下验过。
- **真实 DeepSeek/第三方 provider 未验证**（本机无 API Key，只测了本地 mock HTTP：请求格式/错误 401/429/网络/超时/重试/历史）。API Key 明文存本地 userData、无 OS 密钥链；`getSettings()` 会把 Key 返回渲染层填表单。
- 安装包/exe 未做代码签名（SmartScreen 会提示）；仅便携目录+Inno 安装器，无自动更新/多架构（只 Windows x64）。
- **工具栏「连接设备 / 下发到设备」已接真实官方固件链路，新固件支持 `program.reload` 免复位热加载（旧固件自动回退 reboot）；真机一键编译下发覆盖任意传感器/周期 → 内置 RGB（AND/OR/NOT、多规则）**；连接后可回读 CH2 雷达/CH3 AHT20 并在画布显示在线与实时值；W1 阈值样例（AHT20→Power CH1）仍不能真机运行；DDCP 执行器/其他插件控制未接（Issue #4）；`/aipi-workbench/agent/poll` 仍恒空，没有 Agent 执行通道。设备 RGB 页/CC 灯开关已置灰，未来由作者模式开关切换工作台/本地轮盘。
- 旧 DSH 插件源码/文档只保留 legacy；不要把 `docs/PUBLISH.md` 的旧 DSH 发布流程当独立应用发布路径。

**已知非阻塞缺陷/技术债（来自 S2/S3/S4 评审，生产前建议处理）**：
- `writeDraft` 与 `saveSession` 是两个独立 IPC，非原子（崩溃在中间可能 draft 与 session 不一致）；`will-quit` 关 server 未 await；window-state 无上限；`tipLinked` 文案仍写“自动保存到该文件”。
- `getSettings` 回传 apiKey；响应体无硬上限；>10 万字符模型回复截断边界；200 会话上限提示用全局 `fatal` 且**无删除会话入口**；损坏 state 被静默重置无备份；空会话保存 Key 的 hint 已修。
- 一些测试含弱断言/截图恒真项；S4-test 的 `AIPI_WORKBENCH_TEST_SAVE_PATH` 检查没有走到 hook 分支（由 `closeWindow`/静态核对弥补）。详见各 `S*-review.md` 的 “残余/非阻塞”章节。
- 当前基线已提交并推送：2026-12-17 完成 4 个提交（`e15c785` 独立应用 → `86c1814` legacy 归档 → `8ac1186` 交接文档 → `2a24f57` CI），已打 tag `v0.1.0`（指向 `2a24f57`）并推送 `origin/main`；工作树 clean。后续提交请按 `docs/GIT-BASELINE.md` 的规范继续。

## 6. 建议的后续规划（非已排期里程碑，供交接讨论）

1. **P0 真实桌面收尾**：在一台干净 Windows 上走普通 token 全流程（安装器→开始菜单/桌面快捷方式→默认 AppData→原生对话框/关闭确认→卸载），把未验证项变实测；代码签名。
2. **P0 稳定性/安全债**：合并 draft+session 为单次原子写入并检查返回值；state 损坏备份；给响应体大小上限/取消生成；敏感 Key 不回传渲染层或改用安全存储；补删除会话；补 installer 回归。
3. **P1 产品闭环**：DDCP 插件清单/状态与运行时路由（作者仓库 Issue #4）；任意传感器→内置 RGB 通用规则已完成（2026-12-23）；待作者模式开关接入（工作台/本地轮盘）；多实例同型号传感器按通道绑定（runfile cap_ref 目前不带通道）；Agent/MCP 通道；更多插件。
4. **P1 AI 增强**：在独立对话基础上接入受控画布工具（AI 生成/修改工程需要结构化 diff 和确认）；流式输出；上下文/历史管理；可能加 RAG。非目标里明确没有要求自动改画布，需要产品先定义。
5. **P2 工程化**：把 3000 行的 `lib/client.js` 拆成可维护模块（或至少加测试/类型）；补端到端 UI 回归；考虑 electron-builder + 自动更新/多语言/多平台；清理 legacy DSH 路径或明确生命周期。
6. **发布**：npm registry 无当前独立应用发布；README 为当前独立应用总说明，旧 DSH 发布说明是历史。

## 7. 接手第一小时检查清单

- [ ] 读第 1 节列出的 PLAN、README、S4/installer 证据；确认最新状态与残余。
- [ ] `cd standalone; pnpm install; npm run test:smoke; npm run test:s2; npm run test:s3`（若在受限环境，先看第 4 节 sandbox 说明）。
- [ ] `npm run build:dist; npm run test:s4; npm run build:installer`（确认能复现 99 文件 / 29 PASS / 安装包；B-03 后尚未重打安装包）。
- [ ] 查看 `git status`、`git diff --stat`，把当前基线 commit/tag 固定（目前未提交）。
- [ ] 在一台普通 Windows 用户桌面按真实路径试 `installer` → 开始菜单/桌面 → 保存/打开/对话；记录未通过项。
- [ ] 不要直接改 `lib/client.js` 后只跑 standalone：同时跑 `node scripts/check.mjs`，并注意 DSH legacy 分支。
- [ ] 不要把测试用环境变量/`closeWindow` 钩子带入打包产品行为；不要依赖本机 `--no-sandbox` 之外的新默认安全例外。
- [ ] 修改文档时同步 PLAN §9 / 证据，不要只改 README 数字不跑测试。

## 8. 关键文件快速定位

- 启动源：`standalone/main.cjs`（约 18KB）；窗口/授权/所有 IPC 在这里。
- 本地宿主/安全：`standalone/server.cjs`（token/Host/Origin/CSP/插件）。
- AI：`standalone/chat-host.cjs`（设置/历史/请求）。
- UI 适配/自有聊天：`standalone/renderer/start.js`、`chat.js`、`boot.js`。
- 主界面：`lib/client.js`（大文件；搜索 `standaloneDesktop`、`draftRead`、`saveProjectText`、`openProjectFile`、`savedFingerprint`、`applyProject`、`serialize` 可定位 S2 独立分支）。
- 插件数据：`assets/plugins/builtin.json`。
- 窗口/品牌：`standalone/renderer/app-icon.png/.ico`、根 `icon.svg`（由 `brand-logo.svg` 生成）。
- 打包：`standalone/build-dist.cjs`、`patch-exe-icon.cjs`、`installer.iss`、`build-installer.cjs`。
- 测试：`standalone/smoke-test.cjs`、`s2-test.cjs`、`s3-test.cjs`、`s4-test.cjs`。
- 证据/报告：`docs/standalone-electron/milestones/`（含 `evidence/` 与 `screenshots/`）。
- 旧 DSH 插件 legacy：根 `index.js`、`package.json`（dsh 字段）、`cordis.patch.yml`、`locale/`、`docs/legacy-dsh-plugin.md`。

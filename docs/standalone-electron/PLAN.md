# AiPi Workbench · 独立 Electron 应用开发计划（取代 DSH 插件适配计划）

- 版本：1.0（2026-12-15 16:31 需求变更）
- 责任：Workbench Coder
- 仓库：`AiPi-Workbench`
- 需求原文（用户）：“计划改变，为了增加客户粘性，需要吧工作台独立未应用端，用 Electron 进行封装运行，不作为dsh 的插件。”
- 旧计划 [../desktop-adaptation/PLAN.md](../desktop-adaptation/PLAN.md) 的 M1–M3 已完成并归档；**从本文件起新目标为独立 Electron 应用**，旧计划不再代表后续方向。

## 1. 目标与非目标

**目标**：做出一个能独立启动的 Windows Electron 桌面应用“小安派工作台”。用户不需要安装或启动 DeepSeek Harness，不依赖 DSH profile、DSH 插件管理、DSH 账号/会话/配置。应用打开后保留现有工作台的核心体验：硬件插件库、六路 UART 主机画布、属性面板、事件→动作规则、预览/代码视图、`.aipi` 工程读写、插件清单安装。右侧原本依赖 DSH 的原生会话改为**独立应用自己的对话面板**（分阶段实现）。最终交付可打包/分发的应用、测试与评审证据。

**非目标（本轮不做）**：
- 不改 `AiPi-OS`、不做逻辑执行文件/编译器/真实硬件下发协议；
- 不自建大模型服务；独立对话只做“用户自带 provider/key”的轻客户端；
- 不发 npm、不上架插件市场、不删除旧 DSH 插件源码（保留为 legacy，但独立应用不依赖它）；
- 不做自动更新、遥测或账号体系。

## 2. 架构方向（实施时可调整，但须经测试/评审）

- **独立包**：新建 `standalone/`（自己的 `package.json`，**没有** `dsh.bundle` / `dsh.client` / `cordis.patch.yml`），依赖 Electron；`npm start` 可唤起窗口。旧的根 `package.json` / `index.js` / `cordis.patch.yml` 作为 legacy DSH 插件保留，不进入新应用的启动路径。
- **主进程**：Electron main 创建安全 BrowserWindow（`contextIsolation: true`、`nodeIntegration: false`、不加载远程内容），启动仅监听 `127.0.0.1` 随机端口的本地 HTTP 服务；该服务既提供界面静态文件，也提供独立的工作台 API。
- **独立宿主**：原 `index.js` 是 DSH Cordis 插件，不能直接运行。为独立应用实现一个不依赖 Cordis/DSH 的本地宿主模块：插件注册表（内置目录来自 `assets/plugins/builtin.json`；安装清单存到应用 userData 下的 `plugins/`）、清单来源解析（本地目录 / GitHub / npm / URL；纯数据，不执行插件代码；不依赖 `%DSH_HOME%`）。
- **渲染层**：加载现有 `lib/client.js`（不复制、不重写界面）；用适配脚本补齐它原本从 DSH 得到的最小契约：`window.__ModuleLoader__.load`、`require('react')`、`ctx.slots.inject/register`、主题变量。`conversation.content` 工厂槽在独立版替换为自有面板：S1 先放明确标注的独立占位，S3 换成真正独立对话。界面里不能再出现已丢失的 DSH 会话/workspace 依赖。
- **本地数据**：设置/已装插件/自动保存走 Electron `app.getPath('userData')`，不写 DSH 目录。`.aipi` 打开/保存优先用 Electron 原生对话框与 IPC（不能只靠浏览器 File System Access API）。
- **可验证**：测试用独立 Electron 进程 + 本地 CDP（`--remote-debugging-port`）取页面 DOM/截图/console；不以 CUA 为必需。不得让应用读取真实 DSH profile。

## 3. 里程碑总表

| 里程碑 | 名称 | 核心交付 | 通关要点 |
|---|---|---|---|
| **S1** | 独立 Electron 壳与核心工作台 | `standalone/` 包、主/预加载、本地宿主 API、渲染适配、React 资产、启动脚本、独立聊天占位 | 不装/不启动 DSH 也能开窗；画布/插件库/属性/规则/预览·代码可用；无 console 错误；插件 API 可用 |
| **S2** | 工程文件与桌面数据生命周期 | userData 路径、原生 `.aipi` 打开/保存、自动保存恢复、窗口/单实例、已装插件落盘 | 新建/保存/重开 `.aipi` 往返、重启后数据在；不触碰 DSH 目录；窗口体验稳定 |
| **S3** | 独立 AI 对话面板 | 替换 DSH `conversation.content` 占位：自有聊天 UI、provider 设置(key/baseURL/model)、消息收发与历史、错误态 | 用户自带 DeepSeek/OpenAI 兼容接口可对话；用本地 mock provider 自动测试，无 key 有清晰引导；不依赖 DSH 账号 |
| **S4** | 打包分发、文档与最终验收 | Windows 打包产物（可执行/绿色版，安装包视构建条件）、README 独立应用化、旧插件标注、最终回归 | 打包产物脱离仓库/开发环境也能启动并完成核心操作；文档与残余项诚实 |

## 4. 统一通关流程（强约束）

1. 实施者在仓库内完成该里程碑，跑自测并留证据。
2. 由未参与实现的 **子智能体 Tester** 独立验证（允许只读检查、运行 Electron/CDP 测试脚本、查看产物），写 `docs/standalone-electron/milestones/Sx-test.md`（判定 PASS/FAIL、逐条验收、命令/输出、阻塞）。
3. 由另一个未参与实现的 **子智能体 Reviewer** 审代码/规格/风险，写 `Sx-review.md`（PASS/CHANGES-REQUESTED、阻塞/建议、证据与残余）。
4. **Tester 与 Reviewer 都 PASS 才能登记通关。** 任何阻塞 → 修复 → 重走两关。未被需求方书面同意的未验证项必须写清，不得冒充通过。
5. 每关完成后更新本文件 §8 “执行进度”。未通关前不得开始下一个里程碑。

## 5. S1 · 独立 Electron 壳与核心工作台

**范围**
- 新建 `standalone/`：`package.json`（独立名称、`main`、`scripts.start`、devDependencies electron；无 DSH 字段）、`main.mjs`（单实例最小化/窗口创建/启动本地服务/加载界面）、`preload.cjs`（最小暴露，contextIsolation）、`server.mjs`（本地静态与插件 API）、`renderer/`（HTML + 适配脚本 + 主题），React 18 UMD 资产（从 npm react@18/react-dom@18 拷入/固定）。
- 适配现有 `lib/client.js`：注册 `main` 座位并渲染；`sidebar.panellist` 不要求真实侧栏；`conversation.content` 用独立占位面板（文案明确“独立版 AI 对话将在后续接入，不依赖 DSH”）。
- 独立插件 API：`GET /aipi-workbench/plugins` 返回 9 个内置插件（从 `assets/plugins/builtin.json` 读取）；`POST /aipi-workbench/plugins/install` 支持 local manifest/source（存到应用 userData 下的插件目录，不写 `%DSH_HOME%`）；`GET .../updates` 可复用 npm 查询逻辑；客户端轮询的 `/aipi-workbench/agent/poll` 需返回空列表或可工作；不得加载任何 DSH 模块。
- 界面不出现运行时报错：主题变量齐全、`uiWorkspace` 缺失时不崩。

**验收清单（Tester 逐条）**
- S1-1：在隔离环境（清掉/指向无效 `DSH_HOME`、不启动 DSH）下执行 `npm start`（或 `electron .`）能启动独立窗口；进程/代码无 `@deepseek-ai/*` 或 DSH profile 读取；`standalone/package.json` 不含 `dsh.bundle/dsh.client`。
- S1-2：通过 CDP 取 DOM：`.aipi-wb` 存在且唯一，默认画布含 4 节点（主机+雷达+灯+语音，已接 3/6）、插件库有 9 个内置插件、底部 4 条自动推断规则；截图归档；console error/pageerror 为空（真实采集）。
- S1-3：界面交互基本可用：点插件卡片显示属性；切「预览/代码」；「添加插件」弹窗可打开/关闭（不要求真的远端安装成功）；无 React 卸载/挂载异常。
- S1-4：独立宿主 API：`GET /aipi-workbench/plugins` 200 且 count=9；`POST /install` 可用本地清单安装一个临时自定义插件到临时 userData 并可在列表查到（不得写真实 `%DSH_HOME%`）；`GET /updates` 网络不可用也不崩；安装后不执行插件代码。
- S1-5：应用不依赖 DSH：无 DSH 进程、无 `DSH_HOME` 读写、启动日志/代码检查可证；旧根插件资产不参与启动。
- S1-6：`node --check` 所有改动 JS；自测脚本可重复；Tester 独立复跑结果一致。
- S1-7：Reviewer 审 diff：范围、可维护性、安全（contextIsolation、仅 loopback、不把用户数据写到 DSH、不执行远端代码）。

**不在 S1**：原生文件对话框/完整持久化（S2）、真实独立 AI 对话（S3）、打包（S4）。S1 允许用 localStorage 自动保存；不可把“打开/保存工程对话框已通过”写进 S1。

## 6. S2 · 工程文件与桌面数据生命周期

- 原生 Electron 打开/保存 `.aipi` 对话框与 IPC（主进程做文件 IO，渲染层经由 preload 的安全 API；不要求用户手动授权文件句柄）；打开/保存/另存为后重新打开内容一致；保存路径展示/最近文件/未保存关闭提示。
- 自动保存与崩溃恢复：写入 userData（至少保存一个可恢复草稿；重开应用后恢复）；不要写 DSH 目录。
- 应用数据路径：`app.getPath('userData')/plugins`、草稿/设置；旧 DSH `%DSH_HOME%` 不读写；窗口大小/位置记忆、单实例、关闭行为。
- 验收：保存→关闭→重启→打开往返通过；中断/重启自动恢复；读写只落在应用 userData/用户选的路径；真实 Electron 窗口与 CDP 证据；无 console 错误。

## 7. S3 · 独立 AI 对话面板

- 用自有聊天组件替换 `conversation.content` 占位：进入面板可见欢迎/输入框；可新建/切换会话、显示消息历史（持久化到 userData）；不依赖 DSH 会话/账号。
- Provider 设置：默认 DeepSeek API（OpenAI 兼容 `/chat/completions`）或用户填 baseURL/model/apiKey（key 只存本地 userData，不写日志）；无 key 时给出清楚设置引导；错误（401/网络/429）可读、可重试。
- 收发通过主进程受控 HTTP/HTTPS（不在渲染层暴露 Node）；支持非流式响应；用本地 mock provider 自动测试消息往返、错误分支与历史持久化；真实 provider 有 key 时手动或 CDP 测试一次（如无 key 如实列为未验证）。
- 非目标：S3 只做独立对话，不要求自动改画布；AI 工具编排/复杂 RAG 留后续。

## 8. S4 · 打包分发、文档与最终验收

- 选择能落盘的 Windows 打包方式（electron-builder / electron-packager 或等价），产出可执行目录或安装包；验证产物脱离仓库、无需 DSH 也能启动并完成核心工作台操作（面板、规则、保存/打开、对话占位/已实现对话）。
- README 改为独立应用优先：启动/打包/数据位置/已知限制/旧 DSH 插件 legacy 说明；docs/PUBLISH 旧 DSH 部分标注历史或移除；更新 `.gitignore` 使构建产物不被误提交。
- 最终整体回归：S1–S3 全部能力；证据与残余清单；Tester + Reviewer 双 PASS；更新本计划 §9 进度。

## 9. 执行进度

### S1 · 2026-12-15 通关

- Tester `PASS`（28 项 smoke 独立复跑 + 额外 CDP 探针）→ `milestones/S1-test.md`
- Reviewer `PASS` → `milestones/S1-review.md`；实施者证据 → `milestones/S1-evidence.md`
- 交付：`standalone/` 独立 Electron 壳（Electron 44.11.5）+ 本地宿主 + 适配 `lib/client.js` 的核心工作台 UI + 独立对话占位；截图 `screenshots/s1-standalone.png`；测试 `npm run test:smoke`（28 PASS）。
- **环境限制（已记录，非产品已验证）**：本 agent 的 Windows 沙箱里 Electron 需显式 `--no-sandbox` 才启动；Electron 子进程写不了 AppData/Temp，所以测试把 userData 指向工作区临时目录并清空 DSH 环境；产品默认 userData 仍是 `%APPDATA%\aipi-workbench`，普通桌面默认启动/默认路径未验证（S2/S4 继续）。单实例/窗口状态未做（S2）。
- **S1 非阻塞发现，S2 必须处理**：
  1. `POST /plugins/install` 允许用内置 id 安装覆盖内置且之后 remove 被 400 挡住（用 axk-temp 复现）；Windows 保留名/CON/a.. 等 id 也接受。
  2. 本地 HTTP 写接口无 Host/Origin/Content-Type/token 校验（测试文本/`Origin: https://evil.example` 的 POST 仍成功；Host: evil.example GET 200）。
  3. 清单只校验 id/name/capability.cap；io.out 元素可为对象→React 渲染抛错风险。
  4. smoke 有恒真项/弱断言；普通桌面启动的 README 语气过头；`.userdata-dev` 未忽略。
  5. **自动保存 localStorage 绑在随机端口 origin**：同 userData 换端口后 autosave keys 为空 → 重启不恢复（已实测）。这是独立 Electron 版的必须修项。
  6. before-quit 用私有 `_server.close()`；无权限处理器；serveFile 缺 stream error 监听。

### S2 · 2026-12-15 通关

- Tester `PASS`（经 5 轮独立复验；最终 `test:s2` **80 PASS**、`test:smoke` **28 PASS**、根 check exit0）→ `milestones/S2-test.md`
- Reviewer `PASS`（经 5 轮独立复验；最终无剩余阻塞）→ `milestones/S2-review.md`；实施者证据 → `milestones/S2-evidence.md`
- 交付：主进程原生 `.aipi` 保存/打开 IPC（仅授权路径可覆盖；`meta.name` 同步文件名）、`userData/autosave.aipi` 草稿跨随机端口/重启恢复、`session.json` 文件绑定/规范指纹（去 savedAt/uid/view）、`recent-files.json` 最近文件下拉、保存路径展示、原生未保存关闭确认（will-prevent-unload 放行 + 放弃时丢草稿）、窗口状态/单实例/权限拒绝、会话 token cookie + Host/Origin/Content-Type 校验、清单白名单/保留名/内置 id 保护、坏 rule 过滤；测试 `npm run test:s2` 80 项；S1 全部发现已处理。
- **S2 未验证 / 非阻塞（留 S4 前处理，不影响通关）**：原生 OS 对话框/关闭确认框未被真人点击（自动化用未打包测试钩子/固定路径/关闭选择 env，打包后钩子失效）；普通桌面默认启动与默认 `%APPDATA%` 未验证；未命名草稿重开以自身为基线（无 savedPath，不代表已存 .aipi）；`view` 排除出 dirty；`.aipi-saved-path` 与居中工程名在 1180 宽窗口有约 68px 重叠（R3 未全修，S4 前要修）；writeDraft/saveSession 两个 IPC 非原子且未 await；原子写/window-state 上限/will-quit close await；tipLinked 文案仍称自动保存到文件；80 项测试含恒真截图项、无真人点弹窗。
- **S3 开工前注意**：沿用主进程受控 HTTP（不暴露 Node）、设置/历史只落 userData、key 不写日志；补 mock provider 自动测试。

### S3 · 2026-12-15 通关

- Tester `PASS`（第 2 轮复验；`test:s3` **57 PASS**，smoke 28、S2 80、root check exit0；独立 host/UI/超时探针全过）→ `milestones/S3-test.md`
- Reviewer `PASS`（第 2 轮复验；首轮 B1/B2 均闭环，无剩余阻塞）→ `milestones/S3-review.md`；实施者证据 → `milestones/S3-evidence.md`
- 交付：`standalone/chat-host.cjs`（设置/历史落 userData；主进程 OpenAI 兼容非流式 fetch，60s 超时，错误映射，key 不写日志）、preload `aipiDesktop.chat`、`renderer/chat.js` 独立面板（新对话/会话切换/设置/错误重试/欢迎/无 Key 引导）、`test:s3`（本地 mock provider，57 项）、`screenshots/s3-chat.png`；真实 provider 无 key 未验证，key 明文存本地 userData。
- S3 首轮 gate 修复：per-session `requests` 隔离错误/重试/busy（A 错误不串到 B、切回 A 可重试）、`slice(-200)` 保留最近 200 会话（21 会话持久化/重启）、长回复上限 10 万字符且完整落盘、非 loopback http 拒绝、redirect manual、endpointFor 保 query、settingsReady 防提示闪烁。
- **S3 残余非阻塞（如实）**：>10 万字符回复边界仍会截断；200 会话上限提示用全局 fatal 且无删除入口；getSettings 回传 apiKey 回填 password；无响应体硬上限；损坏 state 静默重置；真实 provider 未验证；s3-chat.png 被长回复占据观感差；截图断言恒真等测试质量遗留。

### S4 · 2026-12-15 通关（最终里程碑）

- Tester `PASS`（第 2 轮修复轮；`test:s4` **28 PASS**、重建 96 文件/386,482,934 B、exe SHA 376AD076…44DD6；S1/S2/S3 回归 28/80/57 PASS、root check exit0；独立副本探针 21/21 PASS）→ `milestones/S4-test.md`
- Reviewer `PASS`（第 2 轮；唯一阻塞 B1 计数口径已闭环，无剩余阻塞）→ `milestones/S4-review.md`；实施者证据 → `milestones/S4-evidence.md`
- 交付：`standalone/build-dist.cjs`（`npm run build:dist`）生成便携产物 `standalone/dist/AiPi-Workbench-win32-x64/AiPi-Workbench.exe`（Electron 44.11.5，96 文件 / 386,482,934 B，resources/app 自包含，项目 LICENSE 带入）；`npm run test:s4` 28 项；根 README 独立应用优先重写、旧 DSH README 存档 `docs/legacy-dsh-plugin.md`、docs/PUBLISH 标历史；standalone README S1–S4；.gitignore 忽略 dist；BUILD-INFO 计数在写元数据后迭代稳定并断言。
- 未验证/残余（如实，S4 evidence/评审记录）：普通桌面默认启动与默认 %APPDATA%、原生对话框/关闭确认真人点击、真实 provider、干净新机、代码签名/安装器/自动更新未做（仅便携目录）；非阻塞残余：saved-path 重叠、writeDraft/saveSession 非原子、window-state 上限、will-quit close 未 await、tipLinked 文案、>10 万字符边界、200 会话上限 fatal/无删除入口、getSettings 回传 apiKey、坏 state 静默重置、部分测试弱断言/恒真截图等。

**S1–S4 全部经独立 Tester + Reviewer 双 PASS；当前交付为独立 Electron 应用（不是 DSH 插件），额外保留旧 DSH 插件 legacy。**

**交付后补丁（2026-12-15 18:07）**：用户反馈双击未打开。实测本机 Electron 44.11.5 不加 `--no-sandbox` 即 APPCRASH 0x80000003；`build-dist.cjs` 现随产物生成 `启动小安派工作台.cmd`（`%~dp0AiPi-Workbench.exe --no-sandbox %*`），README/README-portable 说明本机双击它；s4-test 加启动器断言并升至 29 PASS；最终产物 97 文件 / 386,483,544 B（exe SHA 不变），buildDist builtAt 2026-12-15T10:07:33.643Z。普通桌面双击 + 默认 %APPDATA% 仍未能由本 agent 证实（Task Scheduler 探针下默认 AppData 仍被拒写）。详见 S4-evidence §7。

**品牌 logo 补丁（2026-12-16）**：用户提供 `D:\Users\Seahi\Desktop\SVG\资源 3.svg` → `renderer/brand-logo.svg` 原文保留；生成 `app-icon.png`(512)/`app-icon.ico` 与方形根 `icon.svg`；BrowserWindow/favicon/聊天头部与欢迎区使用；`build-dist.cjs` 用 rcedit 写 exe 图标与版本信息。最终产物 100 files / 386,491,027 B，exe SHA `3AAE4FD845C1E6F7EE189992A835FD9E9E3647F3310C7B442F98F113783903F6`；s4-test 29 PASS、S2 80、S3 57、smoke 28、根 check exit0。详见 S4-evidence §8。

**安装包补丁（2026-12-16）**：按用户要求新增 Inno Setup 6 脚本 `standalone/installer.iss` + `build-installer.cjs`（npm `build:installer` / `build:all`）。产物 `standalone/dist/installer/AiPi-Workbench-Setup-0.1.0.exe`（114,987,440 B，SHA-256 20A3B8F3…C581B5）；默认按用户安装到 `%LOCALAPPDATA%\Programs\AiPi Workbench`，开始菜单/桌面快捷方式带 `--no-sandbox`，含卸载器；未签名。当前 agent 沙箱因 HKCU/桌面快捷方式权限无法完成完整安装（exit4，已回滚）；用 TestMode 变体验证了文件复制 100 文件、exe hash 一致、安装后启动可服务 UI（详情 `milestones/installer-evidence.md`）。

**接手后补丁 B-03（2026-12-17）**：修复 1024 / 1180 宽工具栏中工程名与保存路径/右侧控件重叠。工具栏改为三段式 Grid，工程名按工具栏实际宽度收缩省略；恢复工程与缩窄窗口时按当前窗口约束 `view.chatWidth`，拖宽对话栏的边界也纳入几何断言。`test:s2` 80 → 86 PASS（新增 6 项 CDP `getBoundingClientRect` 断言），其余回归 smoke 28 / s3 57 / s4 29 PASS，根 check 通过；构建 99 files / 386,043,202 B，exe SHA 不变。证据见 `milestones/B03-toolbar-overlap.md`。B-01 真实桌面人工验收仍未进行。

**B-03 独立复核（2026-12-18）**：独立测试工程师 `qa-b03` 黑盒验收 AC-B03-01 **PASS**（21 场景、17 截图，重叠 0、console error 0）；独立评审 `reviewer-b03` **PASS WITH NOTES**（standalone 中文主线无阻塞；legacy/英文、leftWidth、测试辨别力、原始证据、旧构建文档数字等非阻塞项见 `milestones/B03-review.md`）。测试断言已补强并复跑 `test:s2` 86 PASS（`evidence/b03-s2-smoke.out`），原始验收证据归档 `milestones/evidence/b03-qa/`。新待办 B-23（leftWidth 窄窗溢出）、B-24（legacy/英文/664px 耦合）已登记。

# AiPi Workbench · DSH 桌面端适配开发计划

> **2026-12-15 16:31 需求变更（已归档）**：工作台改为独立 Electron 应用，不再作为 DSH 的插件。本 DSH 适配计划的 M1–M3 已完成通关并保留为历史；后续方向见 [../standalone-electron/PLAN.md](../standalone-electron/PLAN.md)。

- 版本：1.0（2026-12-15）
- 责任：Workbench Coder
- 适用仓库：`AiPi-Workbench`（本文件所在仓库）
- 目标宿主：本机 DSH 桌面端 **0.3.0-rc.2**（profile `desktop`；`%DSH_HOME%` = `D:\Users\Seahi\.dsh`）

## 1. 背景与基线

| 项 | 现状 |
|---|---|
| 工作台 | v0.0.1，最后提交 `1e1438c`（2026-11-05），只在旧 `web` profile 中软链安装 |
| 原验证宿主 | DSH CLI `0.1.7-rc.2`（`D:\Users\Seahi\.dsh\profiles\web`） |
| 目标宿主 | DSH 桌面端 `0.3.0-rc.2`；Electron 承载同一套 Web 界面与 client 模块系统 |
| 桌面端插件机制 | `plugin_manager` 已启用；`desktop` profile 已有第三方 bundle（dsh-wsl-tool / dsh-useful-tools / dsh-blender-plugin） |
| 已做的可行性验证 | 用打包桌面端同一份 0.3.0-rc.2 运行时起隔离 Web 实例：bundle 能加载、`/aipi-workbench/plugins` 返回 200（9 个内置插件）、client bundle 进 `__DSH_BOOT__` 并能渲染；点击导轨后 `.aipi-wb` 出现，`conversation.content` 能出 hero/输入框，控制台零报错 |

结论：**架构兼容，无需 fork DSH 或重写插件；需要补契约、元数据和打包项，并在真实桌面窗口里实装验证。**

## 2. 目标与非目标

**目标（DoD）**：在 `desktop` profile 中通过桌面端自己的插件机制装上并启用工作台；真实桌面窗口里能打开面板、显示画布与插件、内嵌会话可发消息、Agent 能调 `workbench_*` 工具、`.aipi` 能保存/打开；打包成可分发产物后仍可安装且内置插件清单不丢；安装说明与版本基线同步更新。

**非目标（本计划不动）**：
- 不实现“逻辑执行文件 / 编译器 / 运行文件”——那是后续独立项目，不在本轮适配范围；
- 不改 DSH 本体或 Electron 安装包；不发布 npm / 插件市场；
- 不改工作台的功能设计（画布、规则模型、UI 布局保持不变，只做兼容性修补）。

## 3. 里程碑总表

| 里程碑 | 名称 | 核心交付 | 通关判据（摘要） |
|---|---|---|---|
| **M1** | 契约与可安装元数据修复 | 内嵌会话契约修补；`engines.dsh` 收紧；插件清单/图标/详情；`files` 补资产；版本号；自动化回归 | 隔离 0.3.0-rc.2 冒烟：路由 200、client 进 boot、面板可开、无 console 异常；打包文件清单检查通过；旧 `npm run check` 通过 |
| **M2** | 桌面端实装与端到端验收 | 用桌面端插件管理装进 `desktop` profile；真实桌面窗口回归 | 真实 Electron 窗口：导轨入口、面板、内嵌会话发消息、`workbench_*` 工具可用、`.aipi` 保存/打开；串口/文件 API 行为有记录 |
| **M3** | 分发产物与文档收口 | 打包 tarball 并做干净环境安装；README / 版本基线 / 验收记录 | 从打好的包安装到干净 profile：内置 9 插件、面板、会话正常；README 不再有“必须 fork”的过期说法；最终回归通过 |

### 每个里程碑的统一通关流程（强约束）

1. **实现**：按该里程碑的范围改代码/文档，跑自测并留下命令与原始输出。
2. **独立测试**：由未参与实现的 **子智能体 Tester** 执行（可按里程碑的验收清单复现），输出 `milestones/Mx-test.md`：逐条 PASS/FAIL、证据路径、遗留问题。
3. **独立评审**：由另一个未参与实现的 **子智能体 Reviewer** 审代码/规格/风险，输出 `milestones/Mx-review.md`：结论 `PASS` 或 `CHANGES-REQUESTED`，问题按阻塞等级列出。
4. **判定**：**Tester 与 Reviewer 都 PASS，才把该里程碑标为通关。** 任何阻塞问题 → 修复 → 重新走 Tester + Reviewer；不允许“带病通关”。
5. 每个里程碑的记录放在 `docs/desktop-adaptation/milestones/Mx-*.md`，计划表同步勾选。

## 4. M1 · 契约与可安装元数据修复

**范围（P0，来自可行性评估）**

1. **内嵌会话 `conversation.content` 契约**
   - 0.3.0-rc.2 的 `ConversationContentInputProps` 中 `onWorkspaceSelected` 已为必填；工作台 `ChatPane` 调用缺失 → 用户点 hero 的工作区选择会调到 `undefined`。必须传入真实可用的处理函数，不允许空实现冒充。
   - 官方嵌入方（client-ui-subagent）会传第三参数 `{ slots: { views: <仅 chat 的视图> } }`；工作台应对齐，避免嵌入变体显示成 main 的默认视图。
   - hero ↔ active 的判定（现为 DOM MutationObserver 观察 `[data-slot="conversation.session"] > *`）要在 0.3.0-rc.2 上回归；若继续用 DOM 启发式，需说明并验证。
2. **打包资产**：`package.json.files` 目前漏了 `assets/`（`index.js` 运行时读 `assets/plugins/builtin.json`）。本地目录链接安装不走 `files` 过滤，所以以前没暴露；打包/插件管理安装会丢内置插件目录。补上必要的 `assets/plugins/builtin.json`（及确实要发货的模板/预览资源按需）。
3. **`engines.dsh`**：从 `>=0.1.7-rc.2` 收紧到经实测的 `^0.3.0-rc.2`（0.3.0-rc.2 的 DSH 用 `includePrerelease` 的 semver 评估，已验证旧范围当前能匹配；收紧是为了不承诺未验证的未来版本）。
4. **插件元数据**：补 `exports["./locale/*.json"]`、`exports["./icon"]`；写 `locale/en.json`、`locale/zh.json` 的 `meta.title / meta.description / meta.detail`；加 `icon.svg` 与 `docs/DETAIL.md`；`files` 覆盖这些。
5. **版本**：`0.0.1` → `0.0.2`。
6. 自检脚本/回归：`node scripts/check.mjs` 继续通过；补一条静态检查（例如断言 package 清单/引擎字段/元数据）或由测试脚本覆盖——以真正能失败的断言为准，不能恒真。

**验收清单（Tester 要逐条判定）**

- A1：隔离 0.3.0-rc.2 实例上 `GET /aipi-workbench/plugins` 返回 `ok=true, plugins=9`；`__DSH_BOOT__` 含 `aipi-workbench` client entry 且脚本 200。
- A2：无头 Chrome 点导轨后 `.aipi-wb` 出现，画布/插件列表/“4 条规则”等原有内容仍在；console/exception 为空。
- A3：嵌入的 `conversation.content` 仍渲染 hero/输入区；代码中 `onWorkspaceSelected` 已传入且在 hero 工作区交互路径可调用；嵌入视图已锁定 chat；无旧契约缺失。
- A4：`npm pack --dry-run`（或等价清单）包含 `assets/plugins/builtin.json`、locale、icon、docs/DETAIL.md；缺一项即 FAIL。
- A5：用 DSH 0.3.0-rc.2 自己的兼容性评估器判定工作台 manifest 的 `engines.dsh` 通过；范围不再是 `>=0.1.7-rc.2`。
- A6：`node scripts/check.mjs` 通过；`node --check` 对改动 JS 通过。
- A7：Reviewer 逐文件审 diff：无越权改动、无“空实现”、无残留旧契约。

**风险**：`onWorkspaceSelected` 的来源要查清（main 座位的标准 props 是否带 `openWorkspace`）；若拿不到，需要从宿主可用面（布局/面板切换）给出真实可用实现或明确降级并记录，不接受 `() => {}` 糊弄。

## 5. M2 · 桌面端实装与端到端验收

**范围**

1. 用桌面端**官方插件机制**（当前桌面 profile 的 `plugin_manager`，本地绝对路径安装）把工作台装进 `desktop` profile 并启用；记录安装返回（applied/nextStep）。
2. 在**真实 Electron 桌面窗口**（不是隔离 Web）验证：
   - 左侧导轨出现“小安派工作台”，点开后 `.aipi-wb` 完整渲染；
   - 内嵌会话在真实账号下能发一条消息、能看到回复（若受额度/网络影响，如实记录为未验证，不冒充）；
   - Agent 能发现并调用 `workbench_state` 等工具（至少 `workbench_state` 成功返回画布）；
   - `.aipi` 新建/保存/打开在桌面窗口里可完成（File System Access API / 文件对话框实测）；
   - `workbench_serial_ports` 或等价调用在桌面端的行为（`serialport` optional 依赖；不可用时要如实显示“驱动不可用”而不拖垮面板）。
3. 发现的问题回到工作台仓库修复并重走本里程碑 Tester + Reviewer。
4. 记录桌面端专属风险：页面 origin/端口变化与 IndexedDB 自动保存恢复的关系（若不能改宿主，就在文档里写明）。

**验收清单（Tester）**

- B1：桌面 profile 的 bundle 列表含 `aipi-workbench`，插件行 enabled/active；
- B2：真实桌面窗口截图或 DOM 证据显示导轨入口 + 面板完整渲染；
- B3：`workbench_state` 在桌面会话中调用成功（有真实返回）；
- B4：会话发送、`.aipi` 保存/打开、串口状态检查各有 PASS 或“如实记录的未验证项”；
- B5：无 console 未捕获异常；
- B6：Reviewer 认可改动范围与证据链。

> **B5 验收变更记录（2026-12-15，第二轮之后）**：CUA 访问被拒，真实 Electron 的 DevTools Console 无法采集。需求方在看到完整整窗截图后明确同意“**把 B5 记为未验证、不阻塞 M2 通关**”（选项原文）。因此 B5 此后按“**未验证但非阻塞**”处理：**不得写成 PASS / console 干净 / 无异常**，只能写“未采集，经需求方明确同意列为残余风险”。B2 由用户 15:44 直接补发的完整整窗截图满足（左导轨「小安派工作台」选中态 + 工作台完整渲染 + 右侧内嵌会话 active，见 evidence/m2/manual-user-window-full-20261215-1544.png）。

## 6. M3 · 可分发产物与文档收口

**范围**

1. `npm pack`/等价打包出 tarball，检查包内清单；把它装进干净的隔离 0.3.0-rc.2 profile（不复用源码目录软链），验证能加载、9 个内置插件在、面板能开、会话能渲染。
2. 更新 `README.md`：
   - 删除/修正“desktop 归 Electron 管、必须 fork”的过期说法，写清 0.3.0-rc.2 桌面端通过插件管理安装的路径与已验证基线；
   - 写明 `engines.dsh` 支持范围、版本号；
   - 写明已知限制（串口可选依赖、是否已在桌面验证项）。
3. `docs/PUBLISH.md` 如涉及桌面端说明同步校正；本计划勾选完成状态；归档每个里程碑的测试/评审记录。
4. 最终回归：真实桌面 profile 仍正常；打包安装路径也正常。

**验收清单（Tester）**

- C1：从 tarball 装进干净 profile → 内置插件 9 个、boot 含 client、面板可开；
- C2：README 不再包含“desktop 不能插件管理/必须自有 fork”的错误表述；包含已验证版本与安装路径；
- C3：最终在桌面 profile 的回归通过；
- C4：Reviewer 审阅 docs/版本/清单一致。

## 7. 证据与回滚

- 每个里程碑的证据：`docs/desktop-adaptation/milestones/M{1,2,3}-*.md`（含命令、原始输出摘要、截图路径）。
- 回滚：代码改动均为本仓库内可回退的 diff；桌面 profile 安装出问题可用桌面端插件管理卸载/停用 `aipi-workbench`，不触碰用户其他插件。
- 不改 `AiPi-OS` 仓库；不把临时测试目录（`%TEMP%\aipi-dsh-compat` 等）当交付物。

## 8. 执行进度

### M1 · 2026-12-15 通关

- Tester `VERDICT: PASS`（A1–A6 实测通过）→ [milestones/M1-test.md](milestones/M1-test.md)
- Reviewer `VERDICT: PASS`（无阻塞项）→ [milestones/M1-review.md](milestones/M1-review.md)
- 状态：`version 0.0.2`，仓库内改动完成并自检通过；**尚未装进 desktop profile**。

带入 M2/M3 的非阻塞项（不返工 M1，但不得遗忘）：

1. **已知行为**：在工作台内嵌 hero 选工作区 → `uiWorkspace.openWorkspace` 会 reveal 主会话并卸载工作台（Tester 实测）。M2 要确认 900ms 自动保存在卸载时不会丢刚做的改动，并把行为写进已知限制。
2. `hasTurns` 仍以 DOM `[data-slot="conversation.session"] > *` 判 hero/active；空白会话通过，但需在 M2 用真实有消息/历史会话补回归。
3. 详情预览图现为隔离 Web 无头截图（含登录引导、中文界面），alt 却写“桌面端”；M2 后用**真实桌面**干净截图替换并校对中英文 alt。
4. `scripts/check.mjs` 的小问题：`engines` 字段整体缺失时提示不清晰；`src.includes(...)` 字符串断言偏脆（注释也能假绿），后续可改结构/行为断言。
5. 包内 README 链接到的 `docs/PLUGIN-AUTHORING.md` 没随 `files` 发出（模板却进包）；M3 决定补进包或改文档引用。

### M2 · 第一轮未通关（2026-12-15；历史记录，最终以本节末尾“第三轮通关”为准）

- Tester `VERDICT: FAIL` → [milestones/M2-test.md](milestones/M2-test.md)；Reviewer `VERDICT: CHANGES-REQUESTED` → [milestones/M2-review.md](milestones/M2-review.md)
- 实现者证据 → [milestones/M2-evidence.md](milestones/M2-evidence.md)；原始产物 → `milestones/evidence/m2/`
- 已达成：插件经 `plugin_manager` 装进真实 `desktop` profile（`application: applied`，v0.0.2）；真实 desktop 宿主注册了 13 个 `workbench_*` 工具；`workbench_serial_ports` 当前可直接调通；真实 Electron 渲染进程执行过 state/add_plugin/set_rules/validate/compile/simulate/save_project 一段（Electron Local Storage 快照旁证）。desktop profile 组合的隔离 Web 副本能开面板、渲染会话、无捕获异常。
- **阻塞项（未关闭，未通关）**：
  1. **B2/B5**：没有真实 Electron 窗口截图/DOM/console。`cua.getApp` 返回 `APP_ACCESS_DENIED`（用户拒绝访问 DeepSeek Harness）；按 CUA 约束未再重试/绕过。隔离 Web 副本不能替代该硬门槛。需用户重新授权窗口取证，或用户手动提供真实窗口截图/DOM+console，或由用户明确同意修改验收条款。
  2. **B3**：在 `save_project` 成功后调用 `workbench_open_project` 起，`workbench_state` / `workbench_open_project` 一律“工作台没有响应：面板可能没打开、或页面已刷新”；根因未证实。需定位并让真实 desktop 会话重新可复现 `workbench_state` 成功。
  3. 真实画布**已确认**遗留 5 节点（含测试用 `axk-temp` `n101`/UART4）+ r1 规则；需重新打开面板后恢复 `evidence/m2/desktop-baseline.aipi` 或手动移除。
  4. 补充记录：本次是本地 `link:` 安装（serialport 来自源目录 node_modules），不是 tarball 安装；`warnings[]` 是工具层空数组但 pnpm 日志有 peer WARN；`workbench_serial_ports` 在测试时返回 2 个口（COM1+COM9），与实现者早先的 1 个不同，属环境差异。
- Reviewer 额外确认：Electron 渲染进程 origin 为 `dsh-app://app`，localStorage/IndexedDB 位于 `dsh-app_app_0`；自动保存在 07:18:57Z/07:19:10Z/07:19:19Z 各有快照；故端口变化不影响桌面布局下的 autosave。M2-evidence 已按此更正（此前“可能”改为“已确认”）。
- M2 的未验证/已知限制（不得写成通过）：真实窗口 rail 点击、内嵌会话发消息与 hero↔active/历史会话切换、真实窗口 `.aipi` 保存/打开对话框、重启后持久化；hero 选工作区会 reveal 主面板并卸载工作台（M1 已知行为）；900ms 自动保存卸载丢失风险未复现。**M3 不得开始，直到 M2 通关。**

#### M2 第二轮 → 第三轮：通关

- 用户选择“手动提供窗口证据”，并直接补发 **真实 Electron 完整整窗截图**（原图 `%TEMP%\DingtalkPic\43955FD3-1CB7-454d-BE70-C79C570927DA.png`，2560×1438、353,265B、SHA-256 `5E38F53B…43BD`；归档 `milestones/evidence/m2/manual-user-window-full-20261215-1544.png`）。图中：完整 DeepSeek Harness 窗口、左导轨「小安派工作台」高亮选中、工作台完整渲染（插件库/画布已接 3/6/属性/逻辑 4 条自动推断规则）、右侧内嵌会话 active 且含本会话真实消息；画布为 baseline 4 节点/0 用户规则。**B2 由用户直接提供的整窗截图满足。**
- B5：真实 Electron DevTools Console 无法采集（CUA 被拒）。需求方看到整窗截图后被明确询问并选择“**同意把 B5 记为未验证、不阻塞 M2 通关**”；已写入上面 §5 的验收变更记录。**B5 按未验证、非阻塞处理，不得写 PASS / console 干净。**
- 画布恢复：真实 desktop 工具调用 `workbench_open_project(desktop-baseline.aipi)` + `workbench_state` 成功返回 4 节点、0 条规则；Tester/Reviewer 对 Electron Local Storage `aipi-workbench:autosave` 只读复制旁证最新快照 07:40:22.070Z 为 4/0 baseline → 遗留测试状态已关闭。
- B3：按“面板可见时才轮询（README 明示）/隐藏时不轮询”的设计前提关闭，不算缺陷、未改代码；Tester/Reviewer 接受。“无响应”字样仅表示当时面板未打开。隔离 desktop-profile 副本连续 4 轮 open+state 均成功（`evidence/m2/debug-open-sequence.out`）。
- **第三轮关卡：Tester `PASS`（附未验证清单）→ `milestones/M2-test.md`；Reviewer `PASS` → `milestones/M2-review.md`。** 2026-12-15 登记 **M2 通关**。
- **必须公开的残余（不得写成已验证/通过）**：B5 真实 Electron console 未采集（未验证、非阻塞）；从内嵌会话实际发新消息并看回复；hero↔active 发送后切换/历史会话 hasTurns；900ms 自动保存卸载行为；真实窗口原生 `.aipi` 保存/打开对话框（FSA）与重启后持久化；串口缺驱动回退；仅本地 `link:` 安装，tarball/干净 profile 安装留 M3。截图含其他工作区/会话名和聊天片段，公开前需脱敏或移除。
- **M3 现在可以开始。**

### M3 · 2026-12-15 通关（修订复审）

- **首轮**：Tester `FAIL`（归档 tarball 里 README 是旧版、仍夸大 13 个工具已调用）/ Reviewer `CHANGES-REQUESTED`（tarball 过期、README/PLUGIN-AUTHORING 多处过时、C3 缺 M3 后回归证据）。
- **返工**：全部文档定稿后重打 tarball（**208,421B，SHA-256 `CC66700B…A00818`，16 文件**，新增 `scripts/check.mjs`、README 最终版；归档已替换旧包）。从空重建干净非 link profile 用 `file:` 安装：pnpm 首次 `[ERR_PNPM_IGNORED_BUILDS] @serialport/bindings-cpp@13.0.0` → exit 1（文件已落盘）；把 `allowBuilds['@serialport/bindings-cpp']=true` 后重跑 exit 0、`node-gyp-build` Done。安装目录真实、0.0.2、README 哈希与仓库一致（`0D83CF8F…7226C`）、包内 check.mjs 可跑。
- README 修正：真的能用不再无条件含“内嵌真实会话”；删旧“等宿主接上…”段；工具列表精确为注册 13 / 实际成功 9；插件添加界面按真实单输入「＋ 添加插件」→「安装」（界面无检查更新/删除自装按钮）；PUBLISH 旧 0.0.1 例子与规范同步；PLUGIN-AUTHORING 按钮与更新/删除说明同步；写明桌面 plugin_manager 仅实测绝对路径、tgz 仅干净 Web profile pnpm 验，及 pnpm 构建审批取舍。
- **C3 证据**：需求方选择“我现在补一张 M3 后的整窗截图”并于 **16:10:16** 在会话直接发图（原图 `%TEMP%\DingtalkPic\B8813EB5-E7DC-445e-9184-ED17887FFE5B.png`，2560×1438、295,851B、SHA-256 `27BE09A6…9AEC`；归档 `milestones/evidence/m3/manual-user-window-after-m3-20261215-1610.png` + OCR）。可见完整 DSH 整窗、左导轨「小安派工作台」选中、工作台完整渲染（canvas 已接 3/6、逻辑 4 条=baseline 自动推断只读规则）、右侧内嵌会话 active 有本会话消息、标题 desktop-baseline；图中“底板已连接”是演示按钮，不是真机。M2 整窗图不再被借用为最终回归证据。
- **修订复审关卡：Tester `PASS`（附残余）→ `milestones/M3-test.md`；Reviewer `PASS`（C1–C4 PASS）→ `milestones/M3-review.md`。** 2026-12-15 登记 **M3 通关**；M1–M3 全部通关。
- 非阻塞待办（发版前可做；不为它重开已通过的包）：`docs/PUBLISH.md:65` 仍把桌面插件管理装“绝对路径或 .tgz”并列（应强调只有绝对路径实测 applied，tgz 未在桌面插件管理测）；`PUBLISH.md:23` files 清单漏 `scripts/check.mjs`；全仓改动未提交、`docs/preview.html` 的既有删除仍在工作树；M1–M3 未打 git tag。
- 统一残余（不得写成已验证）：B5 真实 Electron Console 未采集（需求方同意未验证非阻塞，非 PASS）；内嵌会话新发消息/收回复、hero↔active 切换/历史 hasTurns、900ms autosave 卸载、真实窗口原生 `.aipi` 对话框、重启持久化、串口缺驱动回退未验证；桌面只成功调用 9/13 工具；工具栏连接/下发仍演示；不生成可执行逻辑文件；tgz 仅干净 web profile pnpm（win32-x64/allowBuilds）验证，桌面 plugin_manager 装 tgz、registry 安装、其它平台未验证。截图含他人会话名/本会话聊天，公开前需脱敏或移除。

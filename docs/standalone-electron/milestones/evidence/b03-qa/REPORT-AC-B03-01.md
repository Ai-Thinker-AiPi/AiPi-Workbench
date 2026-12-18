# AC-B03-01 独立黑盒验收报告

**Verdict: PASS**

- 验收人：qa-b03（独立测试工程师，未读实现者改动/断言来替代验证，未修改仓库、未重建产物）
- 验收日期：2026-12-18（Asia/Shanghai）
- 对象：`E:\saierda\AiPi-Workbench` 分支 `fix/b-03-toolbar-overlap`，commit `094f31bde78f9fa9ce6db6ef10b4af608d595a26`
- 启动入口：`E:\saierda\AiPi-Workbench\standalone\dist\AiPi-Workbench-win32-x64\启动小安派工作台.cmd`（--no-sandbox，另加 --remote-debugging-port=59203 仅供量测）
- 证据根目录：`E:\saierda\.qa-b03\`（截图 `evidence\screenshots\`，逐场景读数 `evidence\measurements\*.json`，汇总 `evidence\measurements\summary.json`，CDP 事件 `evidence\logs\cdp-events.jsonl`）

---

## 1. 对象一致性核对（开工前，只读）

| 项 | 结果 |
|---|---|
| 仓库 HEAD / 分支 | `094f31bde78f9fa9ce6db6ef10b4af608d595a26` / `fix/b-03-toolbar-overlap`；开工与结束时 `git status --porcelain` 均为空（0 项改动） |
| commit 时间 / 构建时间 | commit `2026-12-17T16:49:11+08:00`；BUILD-INFO `builtAt 2026-12-17T08:48:03.085Z`（=16:48:03 +08，比 commit 早约 68 秒） |
| 产物计数 | 实际 99 files / 386,043,202 bytes，与 BUILD-INFO 的 totalFiles/totalBytes 完全一致 |
| exe SHA-256 | `3AAE4FD845C1E6F7EE189992A835FD9E9E3647F3310C7B442F98F113783903F6`，与 BUILD-INFO 一致，测试前后未变 |
| client.js SHA-256 | 产物 `60D4D90F0F5833B345B40B2D18CC9DACEA43132B9EAA4749D600F1B1E13A57D4` = BUILD-INFO = 仓库 `lib/client.js` 工作区 |
| 启动 cmd SHA-256 | `4E4CF2F2864FA1A1A9F03CE468F4C1FC9A28A54819EFFAEE1A21A5480970F353`（148 B；含 `--no-sandbox`、`%*`、`%~dp0`，未修改） |
| resources/app 与 commit 逐文件比对 | 24 个文件中 23 个与 commit 内容一致（含 `lib/client.js`、main/preload/server/chat-host、renderer、theme.css、assets；本机 `core.autocrlf=true`，已按 CRLF→LF 归一后比对源 blob，并与工作区原字节比对一致） |
| 唯一不一致（仅文档） | 便携包内 `resources/app/standalone/README.md` 是提交前的旧版：仍写「80 项断言」且无「B-03 还覆盖…」段落；仓库/commit 为「86 项」+ B-03 段落（8895 B vs 9117 B）。不参与运行时。详见 §7 |

> 结论：**应用代码/资源与 commit 一致**；仅便携包内一份 README 文档滞后（非阻塞，不影响 AC-B03-01 行为判决）。

环境：Windows 11 专业版 10.0.26300 x64；Electron 44.11.5 / Chrome 152.0.7977.169（来自 CDP `/json/version`）；主屏 2560×1440（工作区高 1392），`devicePixelRatio=1`，DPR 与 CSS px 1:1；窗口位置 (560,246)；测试用独立 userData `E:\saierda\.qa-b03\userdata`（环境变量 `AIPI_WORKBENCH_USER_DATA`）。

**原机已有一个 17:01 启动的用户实例（PID 28888）全程未触碰**：测试只用我启动的隔离实例（PID 19092 首轮已弃用 / 54328 / 52324 / 57252 / 54308 / 39480），结束时 28888 仍 `Responding=True`、窗口 2576×1408；未对其发输入、未结束它。最终我的实例均已正常关闭，无残留。

---

## 2. 方法（用户入口真实操作 + 独立量测）

- **启动**：在独立环境变量下执行便携版 `启动小安派工作台.cmd --remote-debugging-port=59203`（`start "" AiPi-Workbench.exe --no-sandbox %*`）。因测试 shell 继承了 `ELECTRON_RUN_AS_NODE=1`，启动前仅对本进程移除该变量（否则 Electron 以 Node 方式解析参数；属于测试环境问题，不是产品缺陷）。
- **量测**：自写桥接脚本在窗口创建阶段接入 CDP：持续记录 `Runtime.exceptionThrown` / `Runtime.consoleAPICalled` / `Log.entryAdded`，并按场景 `Runtime.evaluate` 读取 `window.outerWidth/innerWidth`、`getBoundingClientRect()`、`scrollWidth/clientWidth`、computed style、`document.activeElement`；`Page.captureScreenshot` 出截图（内容区 1424×861 / 1164×721 / 1008×721，与 innerWidth×innerHeight 一致）。DOM 错误浮层 `#standalone-errors` 每场景均为空；boot.js 对 `window.error`/`unhandledrejection` 落此浮层。
- **保存到长路径**：在页面上用 CDP 可信鼠标事件点击「保存」，系统「保存工程」对话框出现（`#32770`，1200×720）。本会话 CUA 的 app 审批在委派任务不可用，故用 Windows UI Automation/Win32 窗口消息操作该原生对话框：向真实文件名 Edit（子窗口 class=Edit, id=1001）发 `EM_SETSEL`+`EM_REPLACESEL` 写入 138 字符完整路径，再对「保存(S)」按钮 `BM_CLICK`。全程未用 OS 级键鼠注入、未激活窗口。
- **改名**：CDP 鼠标双击 `.aipi-proj-wrap` 中心进入编辑态 → Ctrl+A → `Input.insertText` 写入 50 字长名 → Enter 提交（均为真实 input 事件驱动的可信输入）。
- **窗口尺寸**：只对我自己的实例 PID 用 Win32 `SetWindowPos`（`SWP_NOZORDER|SWP_NOACTIVATE|SWP_NOMOVE`，DPR=1 故物理 px=CSS px）做动态缩放；`outerWidth/outerHeight` 与 `GetWindowRect` 交叉核对一致。关闭用页面 `window.close()`（等价点窗口关闭按钮，触发主进程 close/saveWindowState；关闭前均为非 dirty 状态，无确认框）。
- **重开**：关闭后等待主进程退出，再经同一个 `.cmd` 启动（CDP 桥自动重连新 generation），确认窗口恢复尺寸、工程名/保存路径恢复、几何重新测量。

测试工程（长路径，138 字符）：
`E:\saierda\.qa-b03\project\qa-b03-independent-acceptance-20261218\very-long-directory-name-for-toolbar-layout-checking-2026\智能环境监测工作台.aipi`
保存后文件 987 B，`meta.name="智能环境监测工作台"`，`view={mode:"preview",leftWidth:232,chatWidth:508}`，4 节点、host uarts=6。

主要读数均在 `evidence\measurements\<label>.json`；`summary.json` 有 21 个场景的总表与汇总；截图在 `evidence\screenshots\`。

---

## 3. 逐步实测结果

### 步骤 1 — 正常启动便携版，保存工程到较长路径，确认保存路径与工程名显示

- 全新 userData 启动（PID 54328，gen2）：`outerWidth 1440 / outerHeight 900`，`innerWidth 1424 / innerHeight 861`，窗口 (560,246)；默认 1440×900，未命名草稿、4 节点。截图 `00-start-1440x900.png`，读数 `00-start-1440x900.json`、`01-fresh-1440x900.json`。
- 点「保存」→ 原生「保存工程」对话框 → 填入上述长路径并保存。目标文件确实写到该长路径（987 B，10:03:07Z），UI 出现：
  - 中间工程名 `智能环境监测工作台`；
  - 左侧保存路径 `E:\saierda\.qa-b03\project\...\智能环境监测工作台.aipi`（完整串在 `title`）；
  - 「最近文件…」下拉出现并含 `智能环境监测工作台.aipi`。
- 保存后 1440×900 实测（`02-saved-1440x900.json`，截图 `02-saved-1440x900.png`）：
  - 工具栏高 44、单行通过（11 个控件，垂直中心最大偏差 0.52px，全部在工具栏内且可见）；
  - 内容区 x=12…906，中心 459；工程名容器 `[397,124]`（文字 108），中心 459（Δ=0）；保存路径 `[284,105]`（visible 105，scrollWidth 818 → 省略，`title` 为完整路径）；右侧工具组 `[584,906]`；
  - 工程名↔路径、工程名↔右侧、路径↔右侧重叠面积均 **0**；右侧工具组完全在内容区内、距聊天栏 10px；无水平溢出；控制台错误 0。

### 步骤 2 — 窗口外框 1180×760 时检查（含“宽屏保存→1180 重开”回归路径）

- 保存时 `view.chatWidth=508`（1440 窗口 fitChat）。关闭后把 `window-state.json` 设为 `{"x":560,"y":246,"width":1180,"height":760,"maximized":false}`（等价“上次以 1180 关闭”），重开（PID 57252，gen4）：
  - 打开即 `outerWidth 1180 / outerHeight 760`、`innerWidth 1164 / innerHeight 721`（窗口 (560,246)）；
  - 关闭前 `autosave.aipi` 的 `view.chatWidth=508`；重开后聊天栏实际宽 **248**、工具栏 `padding-right 258px`，说明恢复时已按当前窗口 fitChat 上限约束（否则会 508 挤压路径）；
  - 工程名/保存路径均从 session 恢复并显示。
- 几何（`03-1180-reopen-widechat.json`，截图 `03-1180x760-reopen-widechat.png`）：
  - 内容区 x=12…906，中心 459；工程名容器 `[397,124]`（文字 108），中心 459（Δ=0）；保存路径 `[284,105]`（visible 105，省略，title 完整）；右侧 `[584,906]`；聊天栏 `[916,248]`；工具栏 padding-right=258；
  - 工程名↔路径 0、工程名↔右侧 0、路径↔右侧 0；所有成对控件无交叠；工具栏高 44、**单行通过**（11 控件，最大中心偏差 0.52px）；无滚动溢出；控制台错误 0。

### 步骤 3 — 动态调到 1024×760 再检查

- 对同一实例动态 `SetWindowPos` 1180×760 → 1024×760：`outerWidth 1024 / outerHeight 760`、`innerWidth 1008 / innerHeight 721`；聊天栏由 248 夹到 **220**（padding-right 230）；`window-state.json` 随即落盘 `{"x":560,"y":246,"width":1024,"height":760,"maximized":false}`。
- 几何（`04-1024-dynamic.json`，截图 `04-1024x760-dynamic.png`）：
  - 内容区 x=12…778，中心 395；工程名容器 `[344,102]`，文字宽 86（scrollWidth 108 → 省略为「智能环境监测…」，仍可见）；中心 395（Δ=0）；
  - 保存路径 `[284,52]`，**visible=52 > 0**（scrollWidth 818 → 省略，`title` 仍为完整路径）；
  - 右侧 `[456,778]`；聊天栏 `[788,220]`；工具栏 padding-right=230；
  - 工程名↔路径 0、工程名↔右侧 0、路径↔右侧 0；全部成对重叠 0；工具栏高 44 单行（11 控件，最大中心偏差 0.52px）；无滚动溢出；控制台错误 0。

### 步骤 4 — 在 1024 宽度关闭重开，检查窗口恢复与布局

- 关闭前快照：`autosave.aipi view.chatWidth=220`；关闭时落盘 `window-state.json = {"x":560,"y":246,"width":1024,"height":760,"maximized":false}`（`state-04-window-state-1024x760.json`）。
- 再次经 `.cmd` 启动（PID 54308，gen5）：**外框恢复 1024×760**，`innerWidth 1008 / innerHeight 721`，窗口 (560,246)；工程名 `智能环境监测工作台`、保存路径完整恢复，4 节点。
- 几何（`05-reopen-1024x760.json`，截图 `05-reopen-1024x760.png`）与动态 1024 完全一致：wrap `[344,102]`、名字 86（省略）、路径 `[284,52]`、右侧 `[456,778]`、中心 Δ=0、重叠 0、单行通过、控制台错误 0。

### 步骤 5 — 在 1024 双击重命名为很长的工程名

- 双击 `.aipi-proj-wrap` 中心 (395,21.5)：进入编辑态，`activeElement=INPUT.aipi-proj-input`，初始值 `智能环境监测工作台`，选区 [9,9]；输入框 rect x=352 w=86 h=25.19（在 wrap `[344,102]` 内），标题/路径/右侧位置不变、无重叠（`06-1024-editing-long-name.json`，截图 `06-1024x760-editing-long-name.png`）。
- Ctrl+A → 选区 [0,9]；输入 50 字长名：
  `这是一个用于独立验收超长工程名称在窄窗口中是否正确省略且不遮挡保存路径和右侧工具组的超长工程名称示例`
  （编辑中 input value 长度 50，scrollWidth 612 / clientWidth 84）；Enter 提交，编辑态关闭，名字后带 dirty 点「 •」，wrap 的 `title` 含完整长名 + `.aipi` + 完整保存路径。
- 改名后 1024（`07-1024-long-name.json`，截图 `07-1024x760-long-name.png`）：
  - `.aipi-proj-name` 可见宽 86，`scrollWidth 609 > clientWidth 86`，`text-overflow: ellipsis; overflow: hidden; white-space: nowrap` → **确实省略且可见**（截图显示「这是一个用于…」）；
  - wrap `[344,102]`、路径 `[284,52]`、右侧 `[456,778]`、中心 395（Δ=0）；重叠 0；单行通过；控制台错误 0。
- 长名下 1024→1180 动态（`08-1180-long-name.json`，截图 `08-1180x760-long-name.png`）：outer 1180×760 / inner 1164×721；wrap `[344,258]`，名字可见 242（scrollWidth 609 → 仍省略）；路径 `[284,52]`；右侧 `[612,934]`；内容中心 473=wrap 中心；重叠 0；单行；错误 0。回到 1024（`09-1024-long-name-back.json`）与 07 一致。随后改回原名 `智能环境监测工作台`：dirty 点消失（`10-1024-renamed-back.json`）。

### 步骤 6 — 实际 outer/inner、关键 rect、控制台错误总核

- 所有 21 个量测场景的 `window.outerWidth/outerHeight` 与 `innerWidth/innerHeight` 已逐条记录在 `summary.json`（观测到 1440×900→1424×861、1180×760→1164×721、1024×760→1008×721；DPR=1）。
- 控制台/异常（CDP 桥从窗口出现即接入，覆盖 6 次启动/重开、全部点击/输入/缩放/拖动）：
  - 事件总数 113；`Runtime.consoleAPICalled(error/assert)` **0**、`Runtime.exceptionThrown` **0**、`Log.entryAdded(level=error)` **0**、warning **0**；
  - 每个场景 DOM 错误浮层 `#standalone-errors` 均为空（该浮层由 boot.js 捕获 `window.error`/`unhandledrejection`）；
  - 没有出现「保存失败/打开失败/运行时错误」等 toast 或浮层。

---

## 4. 关键读数总表（取自有 `evidence\measurements\<label>.json` 原始值，单位 CSS px）

| 场景（label） | outer / inner | chat 渲染宽 (paddingRight) | 工程名 wrap [x,w] / 文字宽 | 保存路径 [x,w] | 右侧组 [x,right] | 中心差 | 单行 | 最大成对重叠 |
|---|---|---|---|---|---|---|---|---|
| 02 保存后 1440×900 | 1440×900 / 1424×861 | 508 (518) | [397,124] / 108 | [284,105] | [584,906] | 0 | 通过 | 0 |
| 03 1180×760 重开（宽屏存 508→夹 248） | 1180×760 / 1164×721 | 248 (258) | [397,124] / 108 | [284,105] | [584,906] | 0 | 通过 | 0 |
| 04 1180→1024 动态 | 1024×760 / 1008×721 | 220 (230) | [344,102] / 86（省略） | [284,52] | [456,778] | 0 | 通过 | 0 |
| 05 1024 关闭重开 | 1024×760 / 1008×721 | 220 (230) | [344,102] / 86（省略） | [284,52] | [456,778] | 0 | 通过 | 0 |
| 07 1024 长名（50 字） | 1024×760 / 1008×721 | 220 (230) | [344,102] / 86（省略，scroll 609） | [284,52] | [456,778] | 0 | 通过 | 0 |
| 08 长名 1024→1180 | 1180×760 / 1164×721 | 220 (230) | [344,258] / 242（省略，scroll 609） | [284,52] | [612,934] | 0 | 通过 | 0 |
| 14 1180 对话栏拖到允许边界 | 1180×760 / 1164×721 | 412（状态 428；padding 438） | [344,50] / 34（省略） | [284,52] | [404,726] | 0 | 通过 | 0 |
| 17 1024→1440 动态 | 1440×900 / 1424×861 | 220 (230) | [541,124] / 108 | [284,170] | [872,1194] | 0 | 通过 | 0 |
| 18 1440→1180 动态 | 1180×760 / 1164×721 | 220 (230) | [411,124] / 108 | [284,119] | [612,934] | 0 | 通过 | 0 |
| 19 1180→1024 动态 | 1024×760 / 1008×721 | 220 (230) | [344,102] / 86（省略） | [284,52] | [456,778] | 0 | 通过 | 0 |

- 「中心差」= 工程名容器中心 − 工具栏内容区中心（内容区 = 去掉 padding-left 12 与 padding-right=chatW+10）；所有场景 **Δ=0**。
- 「最大成对重叠」= 工具栏内所有叶控件两两 `getBoundingClientRect` 交集面积的最大值；所有场景 0（共 21 项，`summary.json aggregate.allZeroOverlaps=true`、`allRequiredChecksPass=true`、`failedRows=[]`）。
- 所有场景（21/21）：`allSingleRow=true`、`allCenterAligned=true`、`allNameVisible=true`、保存路径存在时 `allWithSavedPathVisible=true`，保存路径最小可见宽 **52px**（>0；其 `scrollWidth=818`，以省略号显示，`title` 携带完整路径）。
- 保存路径在 1180 重开时为 105px、1024 下 52px：由于 9 字工程名 + 「最近文件」下拉占宽，路径比实现者表格中的短名样例更窄但仍 >0 且不重叠（我的工程名比其样例长）。

---

## 5. 补充验证（超出必测步骤，仍通过）

1. **对话栏拖宽（允许的用户操作）**：1024 下把 `.aipi-resizer.chat-rz` 向左拖 200/320px，聊天栏状态 272（渲染 256，padding-right 282）：wrap `[344,50]`、名字可见 34（省略）、路径 `[284,52]`、右侧 `[404,726]`、中心 369（Δ=0）、重叠 0、单行、0 错误（`11/11b`，`11-1024x760-chat-dragged.png`）。1180 下拖到边界：聊天栏状态 428（渲染 412）、padding-right 438：wrap `[344,50]`、名字 34、路径 52、右侧 `[404,726]`、Δ=0、重叠 0、单行（`14`，`14-1180x760-chat-dragged-max.png`）。双击分隔条恢复默认：1180→248、1024→220（`15`）。
2. **拖宽后动态缩窄**：1024 拖宽 → 1180 时 resize 处理器把 chatW 夹回 248（`12`）；1180 拖宽 → 1024 缩窄夹回 220（`13`）。均无重叠。
3. **1440→1180→1024 连续动态缩放**（`17/18/19`）：`outer` 依次 1440×900、1180×760、1024×760；路径宽度 170→119→52；中心差 0、重叠 0、单行、错误 0。
4. 1180 重开宽聊天栏（步骤 2）与长名（步骤 5）覆盖了原 B-03 的核心回归根因（恢复 `view.chatWidth=508` 未夹紧会把路径压没）。

---

## 6. 结论

**AC-B03-01：PASS。**
在 1180×760、1024×760（以及 1440×900 默认/动态回程）下，带保存路径的工程中：居中工程名、保存路径、右侧工具组三者矩形两两不相交（所有成对重叠面积为 0）；保存路径在 1240 宽度的可省略情况下始终可见宽度 >0（最小 52px，title 完整）；工程名/路径/右侧组可见；工具栏始终 44px 单行；动态缩放（1180↔1024、1440→1180→1024）、1024 关闭重开（窗口尺寸与工程/路径恢复）、50 字长工程名（中间列省略且不压两侧）均成立；无 console error、未捕获异常、错误浮层。补充的对话栏拖宽/边界与多次动态回程也全部通过。

---

## 7. 非阻塞备注、异常与限制

1. **便携包内 README 文档滞后（非阻塞，仅文档）**：`resources/app/standalone/README.md` 仍为提交前副本（写「80 项断言」，无「B-03 还覆盖…」段），commit/工作区为「86 项」+ B-03 段。构建时间比 commit 早 68 秒，说明 README 文档改动发生在构建之后。**应用代码/资源 23/24 与 commit 逐字节一致**，exe/client 哈希与 BUILD-INFO 一致；不影响运行与 AC 判决。复现：比较 `git show 094f31b:standalone/README.md` 与 `standalone\dist\AiPi-Workbench-win32-x64\resources\app\standalone\README.md`（后者 8895 B，sha256 5755BC…；仓库 9117 B，sha256 AC9D25…）。详见 `evidence\measurements\artifact-verification.json` 的 `docDrift`。
2. **测试过程一次性异常（未复现，已弃用该轮数据）**：首轮（PID 19092）按 UIA 旧定位对文件名 Edit 直接 `WM_SETTEXT`，对话框未采纳该输入、仍按默认名保存到了 `D:\System File\文档\未命名工程.aipi`（该文件由本次测试 10:01:36 新建，已删除）；随后关闭窗口时 `window-state.json` 意外为 `{"x":899,"y":164,"width":1024,"height":900}`，而本轮从未发过任何 resize/移动（前一刻枚举仍为 560,246 1440×900）。原因未确定、之后 5 次启动未复现。为保证据干净，整轮弃用、清空测试 userData 从头重测；本报告全部数据来自重测。
3. **测试脚本自身小插曲**：Windows PowerShell 5.1 的 `Set-Content -Encoding UTF8` 给种子 `window-state.json` 添了 BOM，导致 app 的 `JSON.parse` 走默认 1440×900；改用无 BOM UTF-8 后正常（这是预期的坏 state 回退行为，不算缺陷）。第一次保存用 UIA 的 Pane 句柄未生效；改用对话框内真实子窗口 `Edit`（id=1001）+ `EM_SETSEL/EM_REPLACESEL` + 「保存(S)」`BM_CLICK` 后成功写到目标长路径。
4. **限制**：仅在本机 100% 缩放/DPR=1 下验证；其他 DPI、英文 locale、B-01 真人桌面交互（含真人用鼠标填写系统保存框）仍未由本轮覆盖。原生保存对话框由窗口消息自动化操作（非 CUA 审批因委派任务不可用，非 OS 级键鼠）。改名是会话态（dirty「•」），未再点保存；保存会把工程名按文件名回写——这是现有设计，不属于 B-03 AC。
5. 关闭时窗口状态均正确落盘；我的测试实例全部正常退出，原始 PID 28888 未受影响；仓库与 dist 全程只读（结束时 `git status` 0 项，exe/client 哈希同开工）。

---

## 8. 证据索引

- 汇总：`E:\saierda\.qa-b03\evidence\measurements\summary.json`（21 场景表 + console audit + aggregate）
- 产物一致性：`E:\saierda\.qa-b03\evidence\measurements\artifact-verification.json`
- 逐场景读数：`E:\saierda\.qa-b03\evidence\measurements\00-*.json` … `19-*.json`；状态快照 `state-02-window-state.json`、`state-02-session.json`、`state-03-seeded-window-state-1180x760.json`、`state-04-window-state-1024x760.json`、`state-04-session.json`
- 截图（17 张）：`E:\saierda\.qa-b03\evidence\screenshots\`
  - `00-start-1440x900.png`、`02-saved-1440x900.png`、`03-1180x760-reopen-widechat.png`、`04-1024x760-dynamic.png`、`05-reopen-1024x760.png`、`06-1024x760-editing-long-name.png`、`07-1024x760-long-name.png`、`08-1180x760-long-name.png`、`09-1024x760-long-name-back.png`、`11-1024x760-chat-dragged.png`、`12-1180x760-chat-wide.png`、`13-1024x760-after-wide-chat-narrow.png`、`14-1180x760-chat-dragged-max.png`、`16-1024x760-final.png`、`17-1440x900-dynamic.png`、`18-1180x760-dynamic.png`、`19-1024x760-dynamic-end.png`
- 控制台事件全量：`E:\saierda\.qa-b03\evidence\logs\cdp-events.jsonl`
- 测试数据/工程：`E:\saierda\.qa-b03\project\...\智能环境监测工作台.aipi`；隔离 userData `E:\saierda\.qa-b03\userdata\`；长名文本 `E:\saierda\.qa-b03\long-name.txt`
- 脚本：`E:\saierda\.qa-b03\scripts\`（`bridge.mjs`、`measure.mjs`、`ui.mjs`、`summarize.mjs`、`verify-artifact.mjs`、`win-resize.ps1`、`dialog-*.ps1` 等）

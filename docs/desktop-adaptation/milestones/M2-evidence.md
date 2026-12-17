# M2 实施者证据（不是 Tester / Reviewer 报告）

- 时间：2026-12-15 约 15:16–15:42（Asia/Shanghai；§1–§6 为第一轮所见，§7 为第二轮补充，**冲突处以 §7 与测试/评审报告为准**）
- 宿主：打包桌面端同一份 DSH **0.3.0-rc.2** 运行时；`DSH_PROFILE=desktop`、`DSH_HOME=D:\Users\Seahi\.dsh`
- 结论口径：**真实 desktop profile 已装入；真实桌面宿主上的工具回环在面板可见时反复成功；用户 15:44 直接补发完整整窗截图，补上 B2；B3 按“面板可见时才轮询”的设计前提被 Tester/Reviewer 接受关闭，画布已恢复 baseline。**
- **关卡记录：前两轮 Tester `FAIL` / Reviewer `CHANGES-REQUESTED`；第三轮 Tester `PASS`（附未验证清单）与 Reviewer `PASS` → M2 通关（2026-12-15）。** B5 真实 Electron Console 按需求方明确同意记为“未验证、非阻塞”，**不是 PASS**。以 [M2-test.md](M2-test.md) / [M2-review.md](M2-review.md) 最终版为准；本文件只记实施者做过什么。§3 等处保留第一轮当时观察（当时 B2 未关闭）。

## 1. 安装（桌面端自己的插件机制）

在桌面会话里调用 `plugin_manager(install_bundle)`，目标为工作台仓库绝对路径。返回要点：

- `stage: "enable"`，`enabled: true`，`changed: true`，**`application: "applied"`**
- `version: "0.0.2"`，顶层 `warnings: []`；但 `packageResult.output` 里有 pnpm 的 `[WARN] Issues with peer dependencies found`（不代表工具层 warnings 为空）
- `packageResult.exitCode: 0`，输出含 `+ aipi-workbench 0.0.2 <- ..\..\..\Desktop\项目文档\下一代开源硬件\AiPi-Workbench`；`Already up to date`、pnpm v11.28.5
- 安装后 `D:\Users\Seahi\.dsh\profiles\desktop\package.json` 的 `dsh.profile.bundles` 末项为 `aipi-workbench`，`dependencies["aipi-workbench"]` 为 `link:D:/Users/Seahi/Desktop/项目文档/下一代开源硬件/AiPi-Workbench`
- `desktop\node_modules\aipi-workbench` 是指向仓库的符号链接；本次是本地链接安装，所以它的 `serialport` 来自源目录 `node_modules`（打包安装场景留 M3）

## 2. 真实桌面宿主上的工具往返

安装返回 `applied` 之后，本会话收到了 13 个 `workbench_*` 工具（schema 在本会话更新）。连续调用结果：

| 调用 | 观察 |
|---|---|
| `workbench_state` | 立即返回：**“工作台：4 个节点、0 条规则”**，含 host/radar/light/voice 与 8 条 validation |
| `workbench_serial_ports` | **“串口：1 个”**，`COM1`（标准端口/ACPI）；说明 `serialport` 在桌面 Electron 宿主里能加载 |
| `workbench_save_project` → `%TEMP%\aipi-dsh-m2\desktop-baseline.aipi` | 成功；归档于 [evidence/m2/desktop-baseline.aipi](evidence/m2/desktop-baseline.aipi)，4 节点、无 `logic.rules` |
| `workbench_add_plugin { pluginId: "axk-temp" }` | 成功：`uid: "n101"`、`uart: 4` |
| `workbench_set_rules`（UART1 `person_enter` → UART2 `light.set {on:true}`） | **“已写入 1 条规则”** |
| `workbench_validate` | **“校验通过（0 条问题）”**，`passed: true, issues: []` |
| `workbench_compile` | **“已编译：5 节点 / 1 规则”**；`dsl.channels` 4 条（UART1–4）、`dsl.rules` 1 条 |
| `workbench_simulate` | **“仿真：1 步”**：`雷达模组 有人靠近 → 开灯（灯 / 继电器）` |
| `workbench_save_project` → `%TEMP%\aipi-dsh-m2\desktop-rule-test.aipi` | 成功；归档于 [evidence/m2/desktop-rule-test.aipi](evidence/m2/desktop-rule-test.aipi)，5 节点；`logic.rules[0]` 就是上面的规则（注意规则在 JSON 的 `logic.rules`，不是顶层 `rules`） |
| `workbench_open_project`（载入刚保存的 rule-test） | **失败：工作台没有响应：面板可能没打开、或页面已刷新** |
| 其后再次 `workbench_state`（多次，含约 6 分钟后） | 同样“没有响应” |

这说明至少有一次完整的宿主 ↔ 桌面浏览器面板往返成功（state、增删/规则、校验/编译/仿真/保存）。随后轮询停止：第一轮时原因未证实；**第二轮（§7）已按“面板可见时才轮询”的设计前提解释，Tester/Reviewer 接受并关闭 B3。** 下面“面板无响应”的表述是第一轮的观察记录。

**第一轮对真实桌面现场的影响（已确认）**：测试用的 `axk-temp` 与那条规则是在真实工作台画布上做的。Reviewer 独立读取 Electron user-data 的 `Local Storage\leveldb\000212.log`（origin `dsh-app://app`）确认第一轮有三条 `aipi-workbench:autosave`：07:18:57.173Z、07:19:10.539Z 为 4 节点 0 规则；07:19:19.870Z 为 5 节点（含 axk-temp n101 / UART4）+ r1 规则。**第二轮（§7）已通过真实桌面 `workbench_open_project(baseline)` + state 成功恢复为 4 节点 0 规则，Tester/Reviewer 的 autosave 只读复制旁证最新快照为 07:40:22.070Z 的 4 节点 0 规则 → 遗留已关闭。**

## 3. CUA 窗口访问被拒（未绕过）

- `cua.getCapabilities()` 正常；`cua.listApps()` 能看到 DeepSeek Harness。
- `cua.getApp(...)` 的调用超时后，重试直接返回 **`APP_ACCESS_DENIED: User denied access to "DeepSeek Harness"`**。
- 按工具约束没有继续尝试 CUA 或改用别的方式模拟窗口输入。因此主智能体自己**无法实测**真实 Electron 窗口的点击/截图、内嵌会话发消息与 hero↔active/历史会话切换、`.aipi` 原生文件对话框、重启后的持久化。**用户后来选择“手动提供窗口证据”并给了截图候选（§7），但它是工作台主区裁剪，B2 仍不通过。** M2 Tester 不能把这些记成 PASS。

## 4. 桌面 profile 组合的隔离副本（无头 DOM 复核）

为了在不能触碰真实窗口的情况下复核“桌面 profile 这套组装能否渲染”，做了一份隔离副本（临时 DSH_HOME，不写真实 profile）：

- 复制 `desktop` profile 的 `package.json`/`cordis*.yml`/lockfile 到 `%TEMP%\aipi-dsh-m2\deskh\profiles\web`（CLI 明确拒绝直接启动名为 desktop 的 profile），复制其 `node_modules` 并把 `aipi-workbench` 指回仓库源码。用同一份打包 0.3.0-rc.2 的 `lib/bin.js web --host 127.0.0.1 --port 3198 --no-open`（ELECTRON_RUN_AS_NODE）启动。
- 启动成功；仅见 FreeCAD MCP 的 INFO 日志，无 profile bundle 被跳过、无错误；它加载了桌面 profile 的完整 bundle 列表（含 desktop-host、dsh-wsl-tool、dsh-useful-tools、dsh-blender-plugin、aipi-workbench）。
- 无头 Chrome（1600×900）打开该实例：`继续` 关闭预览提示，Escape 关闭“开始使用”登录提示后，点左侧“小安派工作台”：`.aipi-wb` 出现，列表/画布/“4 条规则”存在；内嵌 `conversation.content` 渲染 hero + 输入框。我们的脚本**只捕获 `Runtime` 的 error/warning/关键字 console 与 exception**，没有捕获到；这**不等于**证明整个 console 为空或真实窗口无异常（Tester 已指出，措辞以此为准）。
- 原始输出：[evidence/m2/smoke-desktop-profile-copy.out](evidence/m2/smoke-desktop-profile-copy.out)；截图：[evidence/m2/desktop-profile-copy.png](evidence/m2/desktop-profile-copy.png)（1600×900，137,206 B）。截图前测试脚本在页面里把仍残留的 1 个 overlay 节点 `display:none` 隐藏（`preview-clean.mjs` 输出 `hidden overlays: 1`）；这是隔离副本的插图，不是真实 Electron 窗口。
- **这是 desktop profile 的隔离 Web 副本，不是 Electron 窗口截图**；只能证明同一套 bundle 组装能渲染，不替代第 3 节缺失的窗口级验证。

## 4.1 评审补充核实的两点（来自 M2-review.md）

- **渲染进程 origin**：reviewer 从 Electron user-data 看到 `Local Storage`、`IndexedDB` 都在 `dsh-app_app_0` / origin `dsh-app://app` 下，不是 `127.0.0.1:<端口>`。因此桌面布局下“端口变化导致 localStorage 失效”的担心不成立；自动保存也已被上述三条快照证实确实写入。`.aipi` 文件句柄持久化（IndexedDB）是否跨桌面重启仍**未验证**。
- **`workbench_state` 无响应**：第一轮时根因未定位。第二轮（§7）由“面板可见时才轮询”的设计前提解释，Tester/Reviewer 接受关闭 B3（不是代码修复）；reviewer 读到的 host `pending.splice` 取走不重投 / 客户端 ownerToken 归属只是未证实可疑点。不要把它写成已修复。

## 5. 同时做的两项文档/检查修正

- [docs/desktop-preview.png](../../../docs/desktop-preview.png) 换成上面这张干净图；[docs/DETAIL.md](../../../docs/DETAIL.md) / [docs/DETAIL.zh.md](../../../docs/DETAIL.zh.md) 的 alt 改为“**DSH 0.3.0-rc.2 隔离测试实例**”，不再写“桌面端打开”。中英文 locale 描述不变。
- `scripts/check.mjs`：`engines` 整个字段缺失时的条件由 `pkg.engines && ...` 改为 `!pkg.engines || ...`，失败信息明确；直接 `src.includes(...)` 的行为断言未改（记入 M3 待办）。

## 6. 留给 Tester / Reviewer 判定的问题

1. 真实 desktop profile 已 `applied`、真实桌面宿主上至少一段工具链往返成功——按 PLAN.md 的 B1/B3 算不算通过？B2（真实 Electron 窗口截图/DOM）因 CUA 被拒未取到；是否接受“隔离桌面 profile 副本 DOM + 真实宿主工具往返”为替代证据，并把窗口级项列为“未验证”而不是 PASS？
2. “连续调用之后面板不再响应”应记为未解决缺陷还是已解释的已知行为？没有根因证据，建议如实记为未关闭问题。
3. 测试画布状态未恢复 baseline——是否视为阻塞交付项（由用户再次打开面板后恢复）。

## 7. 第二轮取证（评审后 / 用户选择“手动提供窗口证据”）

用户同意“手动提供窗口证据”，并在桌面端重新打开了工作台面板。随后真实桌面会话中的工具调用如下：

- 再次 `workbench_state` → **成功**：5 节点（含 axk-temp n1004/UART4）、1 条规则，`name` 为 `desktop-rule-test`（只说明当时画布是 rule-test 状态；**不能证明**这是哪一次超时的 open_project 落地所致，host 超时也会删 pending）
- 再次 `workbench_open_project(desktop-baseline.aipi)` → **成功**；随后 `workbench_state` → **成功**：4 节点、0 条规则
- `workbench_open_project(desktop-rule-test.aipi)` → **成功**；随后 `workbench_state` → **成功**：5 节点、1 条规则
- `workbench_open_project(desktop-baseline.aipi)` → 这次超时；紧接着 `workbench_state` 也超时
- 约 15:38 再 `workbench_state` → **成功**：5 节点、1 条规则；`workbench_open_project(desktop-baseline.aipi)` → **成功**；`workbench_state` → **成功：4 节点、0 条规则（画布已恢复 baseline）**

**对“没有响应”的解释（基于新证据）**：超时恰好发生在面板不在前台/被切走的时段；面板可见时上述 state/open_project 的往返反复成功（每次即回），包括连续多轮。README 本来就写明“面板没打开时命令没人执行”。为排除代码路径，另在隔离 desktop-profile 副本上走真实 host 的 `/aipi-workbench/agent/dev` 调 `tool:workbench_open_project` / `tool:workbench_state`，连续 4 轮 open（rule-test → baseline → rule-test → baseline）+ state 全部成功，每次 141–354ms，DOM `.aipi-wb` 一直在、`Runtime` 无 exception、无捕获 console；输出归档 [evidence/m2/debug-open-sequence.out](evidence/m2/debug-open-sequence.out)。另在无头副本用 localStorage 重放 rule-test 的 autosave → 挂载恢复；脚本四次读数标签是 `t+1200/t+2500/t+2500/t+3000`（**是各段睡眠，累计约 1.2 / 3.7 / 6.2 / 9.2 秒**，不是 1.2/2.5/5/8 秒），每次都 `wb:true`、1 条规则；`LOGS: []` 只是**过滤型**采集（error/warn/关键字/exception），非全量 console（[evidence/m2/test-autosave-render.out](evidence/m2/test-autosave-render.out)）。Tester/Reviewer 第二轮已据此接受 B3 关闭：**面板未显示时按设计不轮询，不是已证实的代码缺陷**；没有为此改代码。（仍不能证明用户当时每一秒的窗口状态，只能是证据一致的结论。）

**用户手动窗口截图**：在 `%TEMP%\DingtalkPic\` 找到与本次请求同时段（2026-12-15 15:35:21）新增的截图，1680×1262、98,558 B、SHA-256 `A1922FB6…E8CD`。OCR 读出工作台工具栏（新建/打开/保存/代码）、画布（AiPi-NodeMCU-Hub、灯/继电器、Ai-WV01-32S、13 寸屏等）、主机/传感器/电机类/语音分类与 `下发到设备`。已归档为 [evidence/m2/manual-user-window-20261215-1535.png](evidence/m2/manual-user-window-20261215-1535.png) 与 OCR 文本 [evidence/m2/manual-user-window-ocr.txt](evidence/m2/manual-user-window-ocr.txt)。这是**用户手动提供的真实窗口证据**的候选（由用户选择“手动提供窗口证据”后的时段落在该文件夹推断；未经用户逐字确认截图为本人所拍，请 Tester/Reviewer 按可接受程度判定）。

**用户直接补发的完整窗口截图（2026-12-15 15:44，解决 B2 的关键）**：用户选择“我现在补一张完整窗口截图”后，在会话中直接贴了一张完整截图；原图 `%TEMP%\DingtalkPic\43955FD3-1CB7-454d-BE70-C79C570927DA.png`，2560×1438、353,265 B、SHA-256 `5E38F53B…43BD`（会话显示附件的规范化副本 SHA-256 `9D1FC82B…8D6A`）。归档为 [evidence/m2/manual-user-window-full-20261215-1544.png](evidence/m2/manual-user-window-full-20261215-1544.png)，OCR 为 [evidence/m2/manual-user-window-full-ocr.txt](evidence/m2/manual-user-window-full-ocr.txt)。画面可直接看到：DeepSeek Harness 的整窗（标题栏/菜单/任务栏）、左侧导轨中的「小安派工作台」为选中态、工作台完整渲染（硬件插件库、AiPi-NodeMCU-Hub 画布与已接 3/6、三色连线、属性面板、底部“逻辑 4 条规则”），以及**右侧内嵌会话处于 active 且显示本会话的消息**（说明 `conversation.content` 在真实窗口的有消息会话里能渲染；`hasTurns` 的 active 分支不再是只测过 hero）。这是 baseline 已恢复后的状态（4 节点、0 条用户规则，逻辑区显示的是自动推断的 4 条只读规则）。**该整窗截图为用户本人在会话里直接提供，足以补上 B2 的整窗截图要求。** 仍未做的是：从内嵌会话发送新消息、原生 `.aipi` 对话框、真实 Electron DevTools console。

**仍未验证**：真实 Electron 的 DevTools console（没有 CUA，未取得）；真实窗口里在嵌入会话发消息与 hero↔active、`.aipi` 原生保存/打开对话框；重启后持久化。`workbench_serial_ports` 在桌面宿主仍可直接调用（Tester 与 Reviewer 都实测成功，返回 COM1+COM9）。

# M2 独立评审报告 · 桌面端实装与端到端验收

- 评审日期：2026-12-15（首轮 15:24–15:31；第二轮复审 15:39–15:43；第三轮最终复审 15:45–15:49，Asia/Shanghai）
- 评审角色：M2 Reviewer（独立评审，未参与实现；本报告是本轮唯一由 Reviewer 写入仓库的文件）
- 审查对象：`aipi-workbench` 0.0.2，工作树 `1e1438c` + 未提交改动；宿主 DSH 桌面端 0.3.0-rc.2，`DSH_PROFILE=desktop`、`DSH_HOME=D:\Users\Seahi\.dsh`
- 对照规格：[PLAN.md](../PLAN.md)（§3 统一流程、§5 M2 范围与 B1–B6、§7 证据，以及 §5 中 2026-12-15 的 **B5 验收变更记录**）、[M1-review.md](M1-review.md) 带入项、[M2-test.md](M2-test.md)（15:46:30 已更新：**第三轮 Tester 也 PASS**，见 §9，附未验证清单）
- 核心证据：[M2-evidence.md](M2-evidence.md) 与 [evidence/m2/](evidence/m2/)

> **最终 VERDICT（第三轮复审）：PASS。** 下面先给出第三轮最终复审，之后保留第二轮与第一轮记录作历史追溯；旧的 `CHANGES-REQUESTED`、B2/B5 阻塞结论均已被第三轮复审取代。

## 第三轮复审（最终判定，2026-12-15 15:45–15:49）

**VERDICT: PASS（Reviewer）。**

**B2 已由用户 15:44 亲自在会话里补发的完整整窗截图满足；B5 为按需求方决定不阻塞 M2 的未验证项（绝不能写成 PASS 或“console 干净/无异常”）；B4 的未验证清单（发消息 / 原生文件对话框 / 重启持久化）仍需保留。本轮确认没有其他必须返工项。** 这是 Reviewer 的最终结论；Tester 第三轮也已于 15:46:30 给出 PASS。按 PLAN §3，Tester 与 Reviewer 双方均已 PASS，lead 可据此把 M2 正式登记通关并更新计划表。

### R3.1 B2 关闭：用户直接补发的完整整窗截图

- **文件与出处核对**：我打开了归档 [manual-user-window-full-20261215-1544.png](evidence/m2/manual-user-window-full-20261215-1544.png)。它是 2560×1438、24bpp、96dpi、353,265 B；SHA-256 = `5E38F53B7C71CFA94175A9CF00D615F19E7E49C75DB23571E75CA388DE4843BD`，与 `%TEMP%\DingtalkPic\43955FD3-1CB7-454d-BE70-C79C570927DA.png`（mtime 15:44:33，353,265 B）逐字节相同；会话附件的规范化副本 `%USERPROFILE%\.dsh\attachments\v1\objects\9d\9d1fc82b…` SHA-256 = `9D1FC82B011E781BDE83F0EBBD363E4A1BF67FF70A027EEA3861FECA2F119D6A`，与 lead 记录一致。与上一轮 15:35:21 的裁剪图不同，这张是用户在本轮明确选择“我现在补一张完整窗口截图”后直接贴入会话的原件。
- **画面核对（我直接目视，不以有噪声的 OCR 为依据）**：图中是完整的 DeepSeek Harness 桌面窗口：顶部应用菜单/窗口控制、底部 Windows 任务栏、左侧完整导航与工作区列表都在；左侧导轨的 **“小安派工作台”处于选中态**。工作台主区完整渲染：硬件插件库与分类、`AiPi-NodeMCU-Hub` 画布（已接 3/6、三条连线、雷达/灯/语音节点）、右侧主机属性面板、底部“逻辑 4 条规则”（自动推断的只读视图；`.aipi` baseline 的用户规则为 0）。顶部/文件名显示 `…\aipi-dsh-m2\desktop-baseline`，是已恢复的 4 节点 baseline 状态。**右侧内嵌会话是 active 且有非空消息**（能看到本会话的“M2 第二轮缺口…”问题、用户的“我现在补一张完整窗口截图”、助手“正在运行命令…”状态与底部输入区）——这补充了真实窗口的有消息会话中 `conversation.content` / `hasTurns` active 分支的正面图证，此前只有 hero 或合成 DOM 证据。
- **为什么关闭 B2**：它同时补上了上轮缺的三件事——真实 Electron 完整窗口（窗口壳/导轨/任务栏可辨）、导轨入口及选中态、完整 `.aipi-wb`（含内嵌会话 active，不再只是主区裁剪）；出处不再是从文件夹推断，而是用户直接贴入会话并出现在同屏消息中。原先 15:35 的裁剪图保留为补充旁证即可，不再阻塞。

### R3.2 需求方对 B5 的验收变更：接受，但 B5 仍是“未验证”

- 我读了 [PLAN.md](../PLAN.md) §5 B5 条目下方新增的 **B5 验收变更记录（2026-12-15，第二轮之后）**：CUA 被拒、真实 Electron 的 DevTools Console 无法采集；需求方在看到完整整窗截图后明确同意「**把 B5 记为未验证、不阻塞 M2 通关**」。这是对验收门槛的明确变更，本轮按此判定：**B5 记为“未验证但非阻塞”，不判 PASS，也不得对外表述为“console 干净 / 无异常 / 已验证”。** 我没有取得、也未尝试用 CUA 取得真实窗口 console 数据。
- 上轮指出的证据问题已按意见修正：M2-evidence 的 §7 已把重放时间改为“各段睡眠、累计约 1.2/3.7/6.2/9.2s”，注明 `LOGS: []` 是过滤型采集，不再把“上次超时 open_project 已应用”写成结论；顶部也声明冲突处以 §7/测试/评审报告为准。B3 仍按第二轮已接受的“面板可见才成功”设计前提关闭，本轮无新反证。

### R3.3 第三轮最终 B1–B6 判定

| 项 | 最终判定 | 依据与边界 |
|---|---|---|
| **B1** | **PASS** | 真实 desktop profile bundle enabled/installed、fiber active、13 个工具可调用（首轮核实，未变）；本地 link 安装。 |
| **B2** | **PASS** | 用户 15:44 直接补发的完整整窗截图：真实 DSH 完整窗口、左侧导轨入口选中、工作台完整渲染（含右侧内嵌会话 active 且有消息），文件/哈希/尺寸/原件核对一致（见 R3.1）。 |
| **B3** | **PASS** | 第二轮已关闭：面板可见时真实 desktop 的 state/open_project 多次成功并恢复 baseline（Electron autosave 07:38:13Z/07:40:22Z 仍为 4/0）；超时与面板隐藏/切走时不轮询的已知前提一致。**B3 的边界保留：面板可见是工具可用前提，不是后台可用性修复。** |
| **B4** | **PASS（仅按 PLAN 明文的“如实记录的未验证项”口径）** | 串口宿主枚举成功（COM1+COM9）；`.aipi` 工具级 save/open 有真实成功与归档/自动保存旁证；但以下**未验证清单必须原样保留**：① 从内嵌会话实际发一条新消息并看到回复（截图只证明有消息的 active 会话可渲染，不是从嵌聊发送新消息并收到回复）；② 真实窗口原生 `.aipi` 保存/打开对话框 / File System Access；③ 重启后持久化（工程、文件句柄、会话/文件的选择）。**这些不得写成 PASS。** |
| **B5** | **未验证、非阻塞（需求方决定），不是 PASS** | 无真实 Electron DevTools console/exceptions 数据；隔离副本的过滤型 `logs: []`/`CONSOLE: []` 不能替代。按 [PLAN.md](../PLAN.md) §5 B5 验收变更记录记为“未验证但非阻塞”。不得写成 PASS / console 干净 / 无异常。 |
| **B6** | **PASS（Reviewer，本轮）** | 改动仅限约定范围（M2 未改产品代码、无 DSH 本体改动、`docs/preview.html` 删除不计本次；证据链在修订后的验收口径下充分）；本轮无其他必须返工项。 |

**最终结论：PASS（Reviewer）。** Tester 第三轮已于 15:46:30 给出 PASS（[M2-test.md](M2-test.md) §9）；Tester 与 Reviewer 均已 PASS，按 PLAN §3 里程碑可以标为通关（由 lead 更新 PLAN §8/进度表）。本 Reviewer PASS 不覆盖任何未验证项。

### R3.4 仍须保留的未验证项 / 残余风险（不得宣传为通过）

- **B5 相关**：真实 Electron 窗口的 console/未捕获异常未采集；按需求方明确决定不阻塞 M2，仍属未验证的残余风险，后续若可得应补（用户手动开 DevTools/日志或未来自动化手段）。
- **内嵌会话**：从 workbench 的嵌入会话真正发送新消息并看到回复未做；发送后的 hero→active 的真实切换、有历史的非空会话 `hasTurns`/切会话/chat 锁定等运行态行为未有完整实测（本次仅新增“真实窗口 active 有消息会话可渲染”的截图证据）。真实账号/额度的限制仍在。
- **文件与持久化**：真实窗口的 `.aipi` 原生文件对话框/FSA 保存、打开未验证；真实重启后工程/文件句柄/会话恢复未验证；浏览器调试实例换 `http://127.0.0.1:<port>` origin 的持久化影响与桌面固定 origin `dsh-app://app` 的差异，只记录了 origin/自动保存落点，未做重启/跨端口实验。
- **M1 带入项仍在**：hero 选工作区 reveal 主面板并卸载工作台的已知行为；900ms 防抖在卸载时是否丢未落盘改动仍未复现；历史会话/聊天锁定等运行态仍未全面验证。
- **串口**：宿主枚举成功只证明本机当前可用；驱动缺失/optional 依赖不可用时的“驱动不可用”回退 UI 未验证；M3 真实 tarball/干净 profile 下 `serialport` 原生依赖是否安装仍必须实测。
- **M3 范围（不在本轮 PASS 内）**：本地 `link:` 安装不等于分发产物；tarball 打包清单、干净 profile 安装、9 个内置插件、README 过期“必须 fork”等文档收口、`PLUGIN-AUTHORING.md` 断链、`engines`/`src.includes` 检查质量等仍留 M3。
- **非阻塞编务**：M2-evidence 顶部/第 44 行仍保留第二轮“B2/B5 阻塞”的摘要（其第 3 行已注明冲突以 §7/测试/评审报告为准；新增完整截图在 §7 末段）；建议同步为第三轮状态并在 §3 引用 §7。另：完整截图含其他工作区/会话名和聊天文字，如果仓库将公开或向外分发，建议先评估隐私脱敏；这不影响本轮验收。通关后由 lead 更新 PLAN §8 的 M2 状态；M3 另行开展。

---

## 第二轮复审（历史记录，已被第三轮 PASS 取代；2026-12-15 15:39–15:43）

**VERDICT: CHANGES-REQUESTED。** 第二轮证据把第一轮的主要结论实质推进了：**B3 可以关闭**（多次真实 desktop 往返成功，最后 baseline 恢复，且被 Electron 自动保存独立确认）、“无响应”与“面板不在可见状态时按设计不轮询”的已知前提相符；**B1** 仍 PASS。**仍未关闭的阻塞有两项：B2 的窗口证据不完整、B5 的真实窗口 console 未取得。** B2：用户手动截图是可信的桌面工作台面板旁证，但没有显示 DSH 左侧导轨入口，也没有显示完整的 `.aipi-wb`（内嵌会话区与规则卡片不在图内），不足以按 B2 字面“显示导轨入口 + 面板完整渲染”关闭。B5：PLAN 没有给 B5 类似 B4 的“如实记录未验证即可”的豁免，真实 Electron console/exceptions 一条也没采集。会话发送、窗口级文件对话框等 B4 允许未验证项仍不得写成 PASS。

### R2.1 本轮读到的材料与独立复核

- 读更新后的 [M2-evidence.md](M2-evidence.md) §4.1、§7 与新增四文件：[manual-user-window-20261215-1535.png](evidence/m2/manual-user-window-20261215-1535.png)、[manual-user-window-ocr.txt](evidence/m2/manual-user-window-ocr.txt)、[debug-open-sequence.out](evidence/m2/debug-open-sequence.out)、[test-autosave-render.out](evidence/m2/test-autosave-render.out)。未使用 CUA、未改 profile/实现；源码 mtime 未变（`lib/client.js` 14:55:54、`package.json` 14:55:47、`scripts/check.mjs` 15:22:47、`index.js` 11:27:38），第二轮没有改功能代码。
- **真实 Electron 自动保存新增 5 个快照（Reviewer 复查）**：从正在使用的 `Local Storage\leveldb\000212.log`（origin `dsh-app://app`，以读写共享方式只读复制；首次副本 52,806 B，15:42:19 复查实时文件已为 54,796 B）解析到 8 个 autosave 值。除首轮已记的 3 个（4/0、4/0、5/1）外，新增：

  | savedAt (UTC) | 节点/规则 | `meta.name` | 关键内容 |
  |---|---|---|---|
  | 07:35:22.011Z | 4 / 0 | `…\Temp\aipi-dsh-m2\desktop-baseline` | uid 变为 n1000–n1003 |
  | 07:35:27.372Z | 5 / 1 | `…\Temp\aipi-dsh-m2\desktop-rule-test` | 含 `axk-temp` n1004 / UART4 |
  | 07:36:51.373Z | 5 / 1 | `…\desktop-rule-test` | 同上 |
  | 07:38:13.759Z | 4 / 0 | `…\desktop-baseline` | baseline 已恢复 |
  | 07:40:22.070Z | 4 / 0 | `…\desktop-baseline` | **复查时新增的最后一条，仍为 baseline** |

  这组数据与 §7 的“baseline→rule-test→baseline”真实 desktop 操作顺序独立吻合，补上了第一轮只有叙述、没有成功现场的限制；也确认了最终画布是 4 节点 0 规则，不再是首轮的测试遗留。注意 uid 从首轮 n101 变为 n1000–n1004，说明这是重新载入文件产生的新状态，不是旧快照被重复读取。
- **我本轮自己调用 `workbench_state`（约 15:39，用户已回到聊天窗口之后）仍得到“工作台没有响应：面板可能没打开、或页面已刷新”**。这与“面板隐藏时不轮询”的说明一致，不构成对第二轮成功序列的反证；同样，我不能凭自己的调用独立复现那几次成功，它们的独立旁证就是上表自动保存与用户提供的手动截图。第二轮真实 desktop 调用的原始返回没有另存为文件（见 R2.4），这是证据链的薄弱点而不是功能失败。
- **隔离副本的新输出只作辅助**：[debug-open-sequence.out](evidence/m2/debug-open-sequence.out) 是 `127.0.0.1:3198`、经 host `/aipi-workbench/agent/dev` 的 `tool:` 入口连续 4 轮 open/state；输出显示每次 141–354 ms 成功、`.aipi-wb` 一直在、`logs: []`。它证明“宿主队列 + 浏览器执行器这条代码路径在可见面板下稳定”，不证明真实窗口每次都能成功，也不是根因对照实验。真实桌面重复成功仍主要由 §7 + 自动保存旁证支持。

### R2.2 用户手动窗口截图能补 B2 到什么程度

- 文件与 `%TEMP%\DingtalkPic\83B59109-….png` 的 SHA-256 完全相同（`A1922FB6…E8CD`），mtime 同为 15:35:21；1680×1262、98,558 B。图中直接可见：工作台自身工具栏（新建/打开/保存、预览/代码、连接设备、支持、下发到设备）、左侧硬件插件库与分类、5 节点画布（主机 + 雷达/灯/Ai-WV01-32S，以及 UART4 的温湿度模组即 `axk-temp`）、右侧属性栏、底部“逻辑 1 条规则”标题。它显示的是真实 desktop 测试阶段的 5 节点/1 规则状态（与 Electron 自动保存 15:35:22Z 之前的 rule-test 状态一致），**不是** 3198 副本的 4 节点/4 规则默认图。OCR 文本质量差，我直接看了 PNG；它是有分量的真实窗口旁证。
- **但按 B2 字面仍不够**：(a) 图里**完全没有 DSH 左侧导轨**，看不到“小安派工作台”入口或其高亮态；(b) 不是完整窗口/完整 `.aipi-wb`：内嵌会话 hero/输入区、规则卡片都在图外，底部只有“逻辑 1 条规则”的标题；(c) 出处仍由“DingTalk 同时段新增 + 用户选了手动提供 + 状态吻合”推断，未获用户逐字确认。截图没有可见的 OS 窗口框也不能单独证明它是 Electron 窗口而非某个浏览器区域截图（虽然状态与时间使它高度可信）。
- **结论：这张图可以作为“真实窗口工作台面板已渲染”的有力辅助证据归档，但不能单独关闭 B2。** 需用户明确确认归属，并补一张**真实 Electron 窗口的完整截图**（或等效 DOM 证据）：左侧导轨里“小安派工作台”入口可见/高亮，主区 `.aipi-wb` 完整渲染（插件库、画布、规则、嵌聊 hero/输入区；当前状态已恢复 4 节点 0 规则，如届时状态不同请注明）。若用户无法或不欲再截，必须由用户/计划所有者**明确同意修订 B2 的验收表述**（例如“用户确认的桌面工作台面板截图 + 用户手动重开导轨”即视为满足），不能由实施者/Reviewer 默默降格。

### R2.3 第二轮 B1–B6 判定

| 项 | 第二轮判定 | 依据 |
|---|---|---|
| **B1** | **PASS**（同首轮） | bundle enabled/installed、fiber active、13 个工具可调用；仍为本地 link 安装。 |
| **B2** | **FAIL / 未满足（阻塞）** | 手动截图只显示面板主体，缺 DSH 导轨入口/完整面板；出处未获用户逐字确认。只凭它不能记为 B2 PASS。 |
| **B3** | **PASS（关闭）** | 用户重开面板后真实 desktop 的 state/open_project 多次成功，`open_project` 恢复工作；最后 state 4/0 + Electron autosave 07:38:13.759Z / 07:40:22.070Z 确认 baseline 已恢复。超时都发生在面板被切走/不可见时，与客户端只对可见实例轮询及 README“面板没打开时命令没人执行”的设计前提一致。**没有改代码、没有“修复”；应按“面板可见是用工具的前提”记为已知运行条件/限制，不写成代码缺陷已排除或已修复。** 若想断言机制，还需真实调用原始时序；不能从现有证据推算到每一秒。 |
| **B4** | **满足字面口径（仅记账）** | 串口宿主枚举仍成功（COM1+COM9）；`workbench_open_project` 作为宿主工具现已证实可用（多次成功、文件已载入），但这不等于原生文件对话框/FSA。会话发送、窗口级 `.aipi` 对话框仍未验证，PLAN 允许如实记为未验证项；其本身不算 PASS。 |
| **B5** | **FAIL / 未验证（阻塞）** | 真实 Electron 窗口的 console/exceptions 仍无采集。隔离 3198 的 `logs: []`/过滤型 `CONSOLE: []` 不能外推。PLAN 的 B5 没有“如实记录未验证即可”的豁免（见 R2.5），因此仍未满足。 |
| **B6** | **不认可通关** | 范围干净，但 B2 未闭合、B5 未验证；本轮结论 CHANGES-REQUESTED。 |

### R2.4 证据内部一致性问题（须在定稿前修，暂不单独判阻塞）

1. **M2-evidence 的旧摘要没随 §7 更新，文件内出现两套结论**（我读到的版本 mtime 15:38:28）：第 5 行仍写“之后……原因未证实……Electron 窗口级 UI 与文件对话框未验证”，第 44 行仍写“无法实测：真实 Electron 窗口的导轨点击/截图……M2 Tester 不能把这些记成 PASS”，§4.1 第 59 行仍写“根因仍未定位”；而 §7 已给出成功序列、截图候选与“面板未显示时按设计不轮询”。请把头部、§3、§4.1 同步为第二轮实际状态（保留首轮史实时注明年份/轮次），否则未来阅读会误判。
2. **重放输出的时间标注错误**：[test-autosave-render.out](evidence/m2/test-autosave-render.out) 实际打印的是 `t+ 1200`、`t+ 2500`、`t+ 2500`、`t+ 3000`，共四行；脚本的循环是对 **每次睡眠时长** `[1200,2500,2500,3000]` 打印，累计约 1.2/3.7/6.2/9.2 秒。M2-evidence §7 写“t+1200/2500/5000/8000ms 都 wb:true”没有对应原始输出（累计也不是 5000/8000）。应改为“四次检查、累计约 9.2 s、均 wb:true、未捕获异常”；同时注明 `LOGS: []` 只是过滤后的 error/warn/关键字/异常集合为空，不是全量 console。这样“约 8 秒无异常”的结论才真实可核。
3. **“上次超时的 open_project 其实已应用”只是推断**：仅凭 `state.name` / 后来看到 5/1 不能证明是哪次调用生效；宿主 `enqueue` 超时会删除 pending（[index.js:284–296](../../../index.js#L284-L296)），而客户端取走命令后未及时回执也可出现“超时但已生效”。这不影响 B3 关闭（最终恢复有独立自动保存证据），但不要把这句当已证实的机制写进结论。
4. 第二轮真实 desktop 工具的逐次原始返回/耗时没有归档，§7 是回顾性叙述。建议把关键 state/open_project 输出（可删路径、保留节点/规则数/成功标记）与自动保存核对结果补进 `evidence/m2/`；Tester 第二轮同样应独立重测，不能只看这份叙述。

### R2.5 为什么 B5 仍是未关闭的阻塞项

PLAN 的 B4 明写“各有 PASS **或**如实记录的未验证项”，所以会话发送/窗口文件对话框等可以按未验证记账；B5 的“无 console 未捕获异常”没有这一豁免，且 Tester 第二轮也把它判为 FAIL（[M2-test.md](M2-test.md) §8）。真实 Electron window 的 console/exceptions 一条也没采集。隔离副本的 4 轮 open/state 与 autosave 重放均为**过滤型** `logs: []`（只覆盖 Runtime exception 与部分 error/warn console），真实宿主工具往返以成功返回为正面证据、但没有 console 数据；它们都不能证明真实窗口无未捕获异常。**因此 B5 仍阻塞，不得改写为 PASS，也不能对外说“无异常”。** 关闭条件：由用户手动在真实 Electron 窗口打开 DevTools（或提供等价日志/截图），给出面板可见时 state/open 往返期间的 Console 错误/未捕获异常证据；若计划所有者决定放宽，须在 PLAN 明确把 B5 降为可如实记录的未验证项，不能由实施者或 Reviewer 默认放过。**任何情况下，真实账号发消息与回复、原生文件对话框、重启持久化均仍未验证，不得写成 PASS。**

### R2.6 第二轮最终状态与关闭条件

- **仍未关闭的阻塞 1：B2 的证据完整性/出处确认**。关闭条件（任一）：(a) 用户明确确认现有 15:35:21 截图是自己从真实 Electron 窗口所截，并提供/补充一张显示左侧 DSH 导轨入口高亮 + 完整 `.aipi-wb` 渲染的真实窗口截图或等效 DOM；或 (b) 若用户不能再提供，由用户/计划所有者明确书面修订 B2 的验收文字，接受“用户手动重开导轨 + 用户确认的桌面面板截图”为满足（修订应记录在 PLAN，不得由实施者/Reviewer 自行决定）。
- **仍未关闭的阻塞 2：B5 的真实 Electron console 证据**（见 R2.5）。需要用户手动提供真实窗口 DevTools/日志的控制台读数（或由计划所有者正式将 B5 放宽为可如实记录的未验证项）。
- **流程条件**：按 PLAN §3，Tester 与 Reviewer 都 PASS 才可通关。Tester 第二轮已判 **FAIL**（[M2-test.md](M2-test.md) §8，与我本轮结论一致）。两边都 PASS 前，[PLAN.md](../PLAN.md) §8 不能写 M2 通关；这需要 Tester 在本轮阻塞关闭后重新复审/签字。
- **其他未验证项/残余风险（必须保留在 M2 记录，不得吹成通过）**：内嵌会话真实发送/回复与 hero↔active、历史 `hasTurns`、chat 锁定运行态；真实窗口 `.aipi` 新建/保存/打开对话框（FSA）；重启后 `.aipi`/会话/文件句柄持久化；浏览器调试图 origin 与端口变化；900 ms 卸载自动保存可能丢改动；M1 的 hero 选工作区 reveal 并卸载工作台；串口驱动缺失时的“驱动不可用”回退 UI；tarball/干净 profile 下的 optional `serialport` 原生依赖（M3）。
- **B3 的边界写清**：`workbench_state` / `workbench_open_project` 等工具依赖工作台面板处于可见/打开状态；面板隐藏时命令不会被执行，等待约 12 秒后报“工作台没有响应”。这是当前设计/README 的已知条件，不是可在面板关闭时后台调用成功的功能。若以后希望后台/无窗口也工作，那是独立的新需求，不在本轮 PASS 的承诺范围。

---

## 第一轮结论（历史记录，已被第三轮复审更新）

**VERDICT: CHANGES-REQUESTED**

M2 本轮**没有达到可通关标准**；我不认可把这一轮记作 PASS。这不是因为“做得不够多”，而是 PLAN 有一条无替代写法的硬门槛（B2 真实 Electron 窗口证据）没有满足，且本轮结束时真实 desktop 会话里的 `workbench_state` **仍然不可用**（B3 当前无法复现），同时测试改动留在了用户真实画布上。Tester 的 FAIL 与本 Reviewer 的判定一致；按 [PLAN.md:42](../PLAN.md#L42)“任何阻塞问题 → 修复 → 重新走 Tester + Reviewer”，返工后必须重新测试、重新评审。

必须区分两种“未验证”：

- **B2（真实窗口截图/DOM）是硬性验收项**；PLAN 的 M2 范围第 2 条明说“**真实 Electron 桌面窗口（不是隔离 Web）**”，B2 没有“如实记录即可”的豁免。隔离 profile 副本的无头 DOM/截图只能证明同一组 bundle 能渲染，**不能替代**。
- **B4 的会话发送与 `.aipi` 文件对话框**按条文“各有 PASS **或**如实记录的未验证项”是**可以如实记为未验证**的，不单独构成阻塞；但它意味着端到端 DoD 仍未证明，后续汇报不得把这些改写成“桌面端全部验证通过”。

## 1. 我实际做了什么核查

除阅读材料与 `git diff` 外，Reviewer 自己做的是**只读**检查：重新调用桌面会话的只读工具、读真实 profile 的安装状态与 Electron 本地存储、查文件哈希、跑仓库静态检查/打包清单/负控对照。没有使用 CUA、没有修改 profile、没有改任何实现文件。

### 1.1 仓库状态、改动边界

- `HEAD` 仍是 `1e1438c`；`git status --short` 为 ` D docs/preview.html`（既有删除，不计本次）、`M lib/client.js`、`M package.json`、`M scripts/check.mjs`，以及未跟踪的 `docs/DETAIL*.md`、`docs/desktop-adaptation/`、`docs/desktop-preview.png`、`icon.svg`、`locale/`。没有看到本轮越界的新文件。
- 文件 mtime 与派单描述吻合：[scripts/check.mjs](../../../scripts/check.mjs)（15:22:47）、[docs/DETAIL.md](../../../docs/DETAIL.md) / [docs/DETAIL.zh.md](../../../docs/DETAIL.zh.md)（15:22:40）与 [docs/desktop-preview.png](../../../docs/desktop-preview.png)（15:22:35）是 M2 改动；[lib/client.js](../../../lib/client.js)（14:55:54）与 [package.json](../../../package.json)（14:55:47）停在 M1，M2 没有改代码。
- 宿主安装包 `E:\Soft\deepseek-harness\resources\app.asar` 的 mtime 是 2026-12-14 15:46:56，早于本次全部工作；没有宿主本体被改的迹象。真实 profile 的改动只有通过官方 `plugin_manager` 的这次安装（见下）。
- `docs/preview.html` 的删除仍未提交、也不在本次 M2 evidence 引用里；维持“不属于本次改动”的口径，但它和 M1/M2 改动混在同一工作树，提交时应拆开。

### 1.2 B1：安装状态复核（结论 PASS）

- 真实 desktop profile 的 `D:\Users\Seahi\.dsh\profiles\desktop\package.json` 的 `dsh.profile.bundles` 末项是 `aipi-workbench`；`dependencies["aipi-workbench"]` 是 `link:D:/Users/Seahi/Desktop/项目文档/下一代开源硬件/AiPi-Workbench`。
- `desktop\node_modules\aipi-workbench` 是符号链接，指向仓库 `..\..\..\..\Desktop\项目文档\下一代开源硬件\AiPi-Workbench`；真实 profile 的 `node_modules` 里**没有** `serialport`，仓库 `node_modules\serialport` 存在。
- 我在 desktop 会话直接调用 `plugin_manager(action="list_bundles")`：返回 `name:"aipi-workbench", version:"0.0.2", enabled:true, installed:true, availability:"profile", source:"link:…AiPi-Workbench"`，`rows` 含 `include:aipi-workbench`；同批 `dsh-wsl-tool` / `dsh-useful-tools` / `dsh-blender-plugin` 仍在且 enabled。
- Tester 的实时会话日志中 `plugin_manager(list_plugins, offset=200)` 行是 `entryId:"include:aipi-workbench", enabled:true, fiberPhase:"active", patchId:"aipi-workbench"`。我的会话工具面里也确实有全部 13 个 `workbench_*` 并能实际调用（见 1.3）。
- `profiles\desktop\.plugin-manager\logs\operation-K254Y9\pnpm.log`（15:16:31）有 `+ aipi-workbench 0.0.2 <- ..\..\..\Desktop\项目文档\下一代开源硬件\AiPi-Workbench`、`Already up to date`、0 download。**这是一次本地路径 link 安装，不是 tarball 安装**；M2-evidence 第 1 节已经写明这一点，也写明 `serialport` 来自源目录、打包场景留 M3——这个边界是诚实的，M3 不得忘。
- 小处：这份 pnpm 日志仍有 `[WARN] Issues with peer dependencies found`；它与 `plugin_manager` 回执里的 `warnings: []` 属于不同层，不一定矛盾，但证据里最好写清“plugin_manager 层 warnings 为空，pnpm 日志有 peer 警告”。

### 1.3 真实 desktop 会话的当前读数（Reviewer 新取）

- Reviewer 本会话调用 `workbench_state` → **`读取失败：工作台没有响应：面板可能没打开、或页面已刷新`**，结构化 `{"error":"工作台没有响应：面板可能没打开、或页面已刷新"}`。与 Tester 在 15:23:54 的读数一致。
- `workbench_serial_ports` → **成功，`串口：2 个`**：`COM1`（通信端口）与 `COM9`（USB 串行设备，`USB\VID_FFFF&PID_0002`）。工具能实时枚举，说明 desktop 宿主进程里的 optional `serialport` 确实能加载，且宿主工具面活着；但与实现者早期记录的“1 个（仅 COM1）”相比多的 COM9 可能是环境里出现的 USB 串口，不判为产品缺陷；证据应如实写“当时读到 2 个”。
- 没有调用任何会写画布/串口的工具（`add_plugin`/`set_rules`/`push`/`serial_read` 等均未调用）；只做只读复核。

### 1.4 独立旁证：真实 Electron 渲染进程确实写过测试画布

这条是 Reviewer 自己找到的，可补强“真实桌面宿主确有一段工具往返”的事实，也确认了遗留状态：

- 文件：`D:\Users\Seahi\AppData\Roaming\@deepseek-ai\dsh-desktop\Local Storage\leveldb\000212.log`（Electron 的 user-data-dir，origin 为 `dsh-app://app`，**不是** 3198 无头 Chrome 的临时目录）。只读解析其中 `aipi-workbench:autosave` 的值，共有 3 个快照：

| savedAt (UTC) | 节点 | 规则 | 内容 |
|---|---:|---:|---|
| 07:18:57.173Z | 4 | 0 | aipi-hub、axk-radar、axk-light、axk-wv01-32s |
| 07:19:10.539Z | 4 | 0 | 同上 |
| 07:19:19.870Z | 5 | 1 | 增加 `axk-temp`（uid n101、UART4）；规则 `r1`：UART1 person_enter → UART2 light.set{on:true} |

- 这与归档文件完全对得上：[desktop-baseline.aipi](evidence/m2/desktop-baseline.aipi) 的 `savedAt` 为 07:19:13.989Z（4 节点 0 规则），[desktop-rule-test.aipi](evidence/m2/desktop-rule-test.aipi) 为 07:19:22.993Z（5 节点 1 规则 `logic.rules[0]`），且都在 Electron 自动保存时间线之间。**由此可以认定：真实 Electron 桌面端的工作台确实加载过并处理了 state/add_plugin/set_rules/save_project 这段操作，测试改动也已被写进桌面端本地自动保存。**
- 旁证也补上了 M2-evidence 的缺口/表述不准：证据只说“**可能**保留 5 个节点和 1 条测试规则”；现在应改为**确认**（如上）。同时，最后一次自动保存停在 07:19:19.870Z，此后没有再出现新快照——与“save_project 之后 open_project/state 开始无响应”的时序相符，但**不证明**原因（可能面板被卸载/隐藏/刷新，也可能客户端轮询链停止；无法从这段数据判断）。
- 这仍然**不是** B2 的窗口截图/DOM：它证明的是渲染进程的本地存储写入，不是此刻窗口里可见的导轨/面板，也不证明 console 干净、会话能发、文件对话框可用。

### 1.5 我重跑的命令与结果

| 检查 | 结果 |
|---|---|
| `node scripts/check.mjs` | exit 0；`inject ["slots","uiWorkspace"]`、13 个宿主工具、`桌面端适配 engine=^0.3.0-rc.2 · files 8 项 · locale/icon/DETAIL 齐` |
| `node --check scripts/check.mjs` / `lib/client.js` / `index.js` | 全 exit 0 |
| `npm pack --dry-run --json` | `aipi-workbench@0.0.2`，14 个文件，201,750 B packed / 383,968 B unpacked；含 assets/plugins/builtin.json、locale 两个、icon、docs/DETAIL*.md、desktop-preview.png、README、LICENSE 等，与 `files` 一致；未留下实际 tgz |
| engines 修复的负控 | 把仓库复制到 `%TEMP%\m2rev-checkcopy` 后删除副本 `package.json.engines` → `node scripts/check.mjs` 退出 1，输出 `✗ engines.dsh 缺失或不是已验证的 ^0.3.0-rc.2：undefined`；未改仓库。基线副本 exit 0 |
| 图片哈希 | `docs/desktop-preview.png` 与 `evidence/m2/desktop-profile-copy.png` 相同：`4EE34B5A19CB8C261A1A79E5949A825CC2F7DB9447DB1AFC366B2A093769574E`，137,206 B；原图我看过是 1600×900 的深色工作台+hero 界面，无登录弹窗 |

## 2. B1–B6 逐项判定

| 项 | 判定 | 依据与边界 |
|---|---|---|
| **B1** bundle 含 `aipi-workbench`、插件行 enabled/active | **PASS** | 见 1.2：真实 profile package/软链、`plugin_manager` 的 `enabled:true, installed:true, availability:"profile"`、Tester 读到的 `fiberPhase:"active"`；13 个工具在本会话与 Reviewer 会话均可调用。仅本地 link 安装。 |
| **B2** 真实桌面窗口截图或 DOM 证明导轨入口 + 面板完整渲染 | **FAIL** | 无任何真实 Electron 窗口截图/DOM。唯一图 `desktop-profile-copy.png`、其 DOM 输出来自 `127.0.0.1:3198` 的隔离 Web 副本（无头 Chrome、脚本 `.click()`、曾关闭/隐藏遮罩），PLAN 明说“不是隔离 Web”，`M2-evidence` 自己也标了“不替代窗口级验证”。不能把 3198 的结果记成真实桌面窗口 PASS。 |
| **B3** `workbench_state` 在桌面会话中成功（有真实返回） | **FAIL（当前阻断）** | 早期确有成功：`M2-evidence` 记 4 节点 0 规则，且 1.4 的真实 Electron 自动保存与两个归档 `.aipi` 佐证它确实发生过。但**本轮结束时** Tester 与 Reviewer 的新调用均返回“工作台没有响应”；当前不能从 desktop 会话读到画布。没有修复，也没有已证实的根因/恢复路径。 |
| **B4** 会话发送、`.aipi` 保存/打开、串口各有 PASS 或如实记录的未验证项 | **满足其字面口径（仅记账，不代表功能通过）** | 会话发送：未验证（确实写了；无真实账号/窗口）。`.aipi`：工具级 `workbench_save_project` 归档到两个有效文件为 PASS 证据；真实窗口的 File System Access/文件对话框未验证，且 `workbench_open_project` 实测失败（属 B3 的未关闭问题）。串口：`workbench_serial_ports` 本轮实测成功（COM1+COM9）；驱动缺失时的“驱动不可用”回退 UI 未验证。PLAN 的 B4 允许这些未验证项“如实记录”，所以它们不单独令 B4 失败，**但绝不能据此说发送/文件对话框通过**。 |
| **B5** 无 console 未捕获异常 | **未满足（证据不足，未验证）** | 只有隔离副本的采集：`CONSOLE: []`、`EXCEPTIONS: []`。真实 Electron 窗口的 console 没有采集。另据 Tester 读 `smoke-deskh.mjs`，`CONSOLE` 只收 error/warning 或关键字命中的输出，不是全部 console；因此 `M2-evidence` 写“Runtime console 0、Log 0、exception 0”过强，应改为“采集期内未收到 error/warning/关键字日志，Runtime.exceptionThrown 0”。 |
| **B6** Reviewer 认可改动范围与证据链 | **不通过（本轮 Reviewer 结论 CHANGES-REQUESTED）** | 改动范围本身干净（见 1.1、3 节），但没有闭合真实窗口证据、B3 当前失败、B5 未采集；不能认可为可通关的证据链。 |

## 3. 第一轮阻塞问题（历史记录，第二轮已更新）

### 阻塞 1 · B2/B5：真实 Electron 窗口级证据缺失（硬门槛）

- PLAN [§5 范围第 2 条](../PLAN.md#L76) 与 [B2](../PLAN.md#L88) 明确要求**真实 Electron 窗口**的截图或 DOM；B5 同样要求真实窗口无未捕获 console 异常。
- 现在只有隔离副本：`smoke-desktop-profile-copy.out` 的 `AFTER RAIL: {"wb":true,"wbCount":1}`、`conversation.content`、`hasComposer:true`、`CONSOLE: []`/`EXCEPTIONS: []`，以及同源 PNG。它证明了“desktop profile 的整套 bundle 在一个 Web 运行时副本里能让面板出现”，是有价值的**回归辅助**，但按规格不能替代；并且该脚本是程序化 DOM `.click()`、未登录、`preview-clean.out` 还显示 `hidden overlays: 1`，不是用户真实点击、也不是无干预窗口截图。
- CUA 被用户拒绝是事实（`APP_ACCESS_DENIED`），我尊重、且**没有尝试 CUA 或其他绕过窗口控制的办法**；不能因工具不可用把门槛改写成 PASS。

### 阻塞 2 · B3：目标 desktop 会话当前 `workbench_state` 不可用，原因未定位

- 事实链：bundle enabled + `fiberPhase:active`；宿主工具可被 Schema 发现；`workbench_serial_ports` 成功；但 `workbench_state`（以及 `workbench_open_project`）在实现者操作后报“工作台没有响应：面板可能没打开、或页面已刷新”。
- 这已不是“完全没测过”的未验证项，而是**当前交付状态下实测的功能失败**；根因未证实，不能写成“已知行为”结案。早期成功的旁证（1.4）说明它曾经工作，但不能代替当前可复现的成功。
- Reviewer 只读代码后留下的排查线索（**假设，未经实验证实，不是结论**）：宿主 [index.js:284–296](../../../index.js#L284-L296) 的 `enqueue` 12 s 超时；`/aipi-workbench/agent/poll` 在 [index.js:347–350](../../../index.js#L347-L350) 直接 `pending.splice(0, pending.length)` 一次取走全部命令（被取走但未 POST 回执的命令不会再重投）；客户端 [lib/client.js:2004–2044](../../../lib/client.js#L2004-L2044) 的轮询只在实例 `isConnected && offsetWidth>0` 时执行，且用 `window.__aipiAgentOwner` 做可见实例归属。可能的情形包括面板被切走/隐藏、页面刷新/卸载、所有权令牌或轮询链中断、命令被取走但回执未到等。**证据不足以选哪一种，必须用真实桌面现场定位。**

### 阻塞 3 · 真实画布遗留测试改动未恢复（已确认，不是“可能”）

- Reviewer 从 Electron `dsh-app://app` 的 localStorage 自动保存确认：当前（最后一次）自动保存是 **5 节点 + 1 条规则**。测试用的 `axk-temp`（n101、UART4）与 `r1` 规则来自本次 M2 测试，不是用户原有内容。
- 原计划的恢复调用 `workbench_open_project(desktop-baseline.aipi)` 失败，之后 state 也失败；用户真实画布处于“测试改动遗留”的状态。M2-evidence 已披露，但用“可能保留”弱化；应改为确认，并恢复或取得用户明确同意保留。作为交付卫生和证据诚实性的阻塞项，关闭前要有恢复后的读数。

### 必须补齐的 M2 范围内文档项（不是单独的主阻塞）

- PLAN [§5 范围第 4 条](../PLAN.md#L83) 要求记录“桌面端页面 origin/端口变化与持久化恢复的关系”。[M2-evidence.md](M2-evidence.md) 里没有任何 `origin`/`IndexedDB`/`localStorage` 相关记录，M2 范围内这项未交付。应在 M2-evidence 或新增的说明文档写明：真实 Electron 的 origin 是 `dsh-app://app`（本次观察到自动保存落在这里）；Web 调试实例的 origin 是 `http://127.0.0.1:<port>`，换端口即不同 origin；按代码，工程自动保存在 `localStorage`（约 900 ms 防抖，`aipi-workbench:autosave`），文件句柄在 IndexedDB（[lib/client.js:46–48](../../../lib/client.js#L46-L48)、[lib/client.js:1137–1161](../../../lib/client.js#L1137-L1161)）。哪些能跨重启/跨端口保留没有实测，不要写成已验证。

## 4. 第一轮必须返工项（历史记录，第二轮已更新）

按优先级；建议都在实现者/lead 侧完成，**Reviewer 不该也不能代替实施者改这些**。修复后按 PLAN 重走 Tester + Reviewer。

1. **真实窗口取证，先解决权限前提**：CUA 被拒后不要绕过。请用户明确提供下列之一：(a) 重新授权窗口观察/测试；或 (b) 由用户自己操作并交付真实 Electron 窗口的截图/DOM 证据。需要的窗口级证据至少包括：左侧导轨里“小安派工作台”入口（高亮/选中态）→ 点击后的 `.aipi-wb` 完整渲染（硬件插件库、画布、规则、内嵌会话），以及真实窗口的 console/exceptions 采集结果。若用户拒绝或无法提供，则当前 PLAN 下只能保持“M2 未完成/待用户协助”，由用户/计划所有者**明确修改验收条款**（例如正式降级为“真实桌面宿主进程验证 + 窗口级未验证”）；实施者或 Reviewer 不能自行把隔离 Web 副本记成 B2 PASS。
2. **定位并修复/说明 `workbench_state` 无响应**：在真实 desktop 会话（不是 3198）重开/刷新后，复现 `state` 成功，再按 `save_project`、`open_project`、连续 `state` 的顺序找出首次停止响应的步骤；结合真实渲染进程的 console/异常与宿主日志定位。若是轮询/可见性/命令队列的生命周期缺陷，回到本仓库修复（例如让取走的命令有租约/确认/失效重投，或让可见实例稳定接管）；若只是测试时把面板切走、或页面刷新导致，也要把触发条件和恢复动作说清楚并重新取到可复现的桌面 `state` 成功。**重审要求**：真实 desktop 会话里 `workbench_state` 返回实际当前画布（节点/规则），重复调用仍可用，`workbench_open_project` 若修复则成功、若明确不做则如实记录；不能只凭“以前成功过一次”。
3. **恢复真实画布测试现场**：用 [desktop-baseline.aipi](evidence/m2/desktop-baseline.aipi)（与首次 Electron 自动保存的 4 节点 0 规则一致）恢复，或恢复到用户确认的其他快照；恢复后以桌面 `workbench_state` 读数或 Electron 自动保存新快照作证，并请用户确认。若用户愿意保留测试规则，需在证据中写明并取得其同意。把 M2-evidence 第 2 节的“可能保留 5 个节点和 1 条测试规则”改成已确认事实。
4. **补 M2 范围第 4 条记录**：在 M2-evidence（或附单独的风险说明）写明 origin/端口与 `localStorage`/IndexedDB 持久化的关系、桌面端固定 origin 的意义、浏览器调试换端口会丢失哪些本地状态，以及未验证的跨重启/跨端口项。同时把 M1 带入项明确登记为仍未验证/已知限制：hero 选工作区会 reveal 主会话并卸载工作台（900 ms 自动保存可能丢未落盘改动，仍缺真实窗口实测）；`hasTurns` 依赖内部 `[data-slot="conversation.session"] > *`，有消息/历史/切会话的真实回归未做；`view:'chat'` 锁定未在非空白实际视图验证。
5. **整理证据链（重审前）**：把原始工具返回/关键日志归档到 `evidence/m2/`，而不是只有回顾性叙述。至少包括：`plugin_manager install_bundle` 的 `application/version/warnings/nextStep` 原样片段；早期成功的 `workbench_state`（含节点详细）、`add_plugin`、`set_rules`、`validate`、`compile`、`simulate`、两次 `save_project` 与失败 `open_project` 的原始返回（可脱敏路径，不要脱敏成败/关键数值）；我上面 1.4 的 Electron 自动保存三快照可复现核对；以及安装日志里 peer 警告与 `warnings: []` 的层级说明。把“Runtime console 0”改成“采集期内无 error/warning/关键字输出，Runtime.exceptionThrown=0”；把预览图脚本 Escape/隐藏遮罩的步骤说清。重审时 Tester 仍应独立重调，不能只看实施者汇总。
6. **重审**：以上解决后，由新的 M2 Tester 复测并产出新的 `M2-test.md`；Reviewer 重新评审后再判断是否 PASS。只有两边都 PASS，才在 [PLAN.md](../PLAN.md) §8 写 M2 通关。当前 §8 只有 M1 条目（且“尚未装进 desktop profile”已是过时表述），**不要**在仍未过关时补 M2 通关。

## 5. 非阻塞问题与改动质量

### 5.1 `scripts/check.mjs` 的 engines 修复：合适

- [scripts/check.mjs:175](../../../scripts/check.mjs#L175) 由 `pkg.engines && …` 改为 `!pkg.engines || pkg.engines.dsh !== '^0.3.0-rc.2'` 是正确修复：缺少整个 `engines` 时现在会以清晰的中文错误退出 1（我用副本负控复现，见 1.5），不会到第 206 行才抛未捕获 TypeError；字段存在且正确时照常 exit 0。该改动在正确范围。
- 仍留着（M2-evidence 已承认记入 M3）：[scripts/check.mjs:204–205](../../../scripts/check.mjs#L204-L205) 的 `src.includes('onWorkspaceSelected: selectWorkspace')` 与 `src.includes('slots: { views: EmbeddedChatView }')` 仍是可被注释/字符串哄绿、重排即报红的字面断言；只对英文 `DETAIL.md` 做了单行图片断言，未同样检查 `DETAIL.zh.md`；`mustShip` 是静态 `files.includes` 白名单，没有以 `npm pack --dry-run` 结果为准。都不阻塞本轮，属 M3 应升级的测试质量项。
- 这些新增检查在本轮 M2 未再引入别的问题；`git diff` 中 `lib/client.js`、`package.json` 的修改仍属 M1 既定内容，M2 没有新增功能代码，这与“本轮范围应为实装与验收”相符。

### 5.2 详情图与 alt：方向正确，仍有小瑕疵

- [docs/DETAIL.md:1](../../../docs/DETAIL.md#L1) 改为 “in a DSH 0.3.0-rc.2 test instance”、[docs/DETAIL.zh.md:1](../../../docs/DETAIL.zh.md#L1) 为“DSH 0.3.0-rc.2 隔离测试实例”，去掉了 M1 的 “desktop surface / 桌面端打开” 过强说法，事实正确；新图无登录弹窗、内容清楚，哈希与 evidence 图一致，替换合适。它们作为**插件详情展示图**可以，**不是** B2 的窗口验收证据。
- 英文 alt 少了中文的“隔离”，建议统一为 “isolated test instance” 之类的明确措辞；中英文仍共用同一张中文界面截图（M1 已提过的本地化小问题，未变，不阻塞）；`preview-clean.out` 显示截图时用脚本隐藏了 1 个遮罩，图是测试实例的干净展示图，不是“用户真实窗口无干预截图”，后续使用时不要混称。
- 仍然没有真实桌面干净截图——这是 B2 的一部分，不因替换为隔离图而闭环。

### 5.3 未完成的收口债务（M3 处理，不得遗忘）

- README 仍有“desktop 归 Electron 管、走自有 fork 构建期打包”等过期说法（[README.md:52](../../../README.md#L52) 一带）、旧版本与旧引擎基线；[docs/PUBLISH.md](../../../docs/PUBLISH.md) 可能同源未收口。M3 必须改成真实的 `plugin_manager` 本地路径/分发安装方式与已验证基线，并写明“未验证项/已知限制”。
- 包内 README 指向的 `docs/PLUGIN-AUTHORING.md` 仍不在 `files`/tarball；模板已进包（从 M1 沿用）。M3 二选一：补进包并核对引用，或从包内 README 删除引用与模板条目。
- [package.json:4](../../../package.json#L4) 的顶层 description 仍写“生成逻辑并下发到底板”，与 locale 里的“连接/下发仍是演示、可执行逻辑文件尚未实现”不一致；README/发布卡片可能读顶层文案，M3 对齐，避免夸大。
- 安装日志有 peer dependency WARN 并非安装失败；但 M3 用真实 tarball + 干净 profile 时应观察并记录它是否影响 `serialport`/宿主加载，不能只看 `warnings: []`。

## 6. 未验证项与残余风险（重审/M3 不得写成已通过）

- **真实 Electron 窗口**：导轨入口可见、真实点击后 `.aipi-wb` 完整渲染；当前桌面窗口的 console/未捕获异常（B2/B5）。
- **内嵌会话**：真实登录账号下发送一条消息并看到回复；hero↔active 的真实 state（发送首条后、有消息/历史会话切换、首帧闪烁/settling）；`hasTurns` DOM 观察器在真实消息会话；非 chat 视图是否仍锁 chat；未登录/额度不足时的降级。
- **真实窗口内的 `.aipi`**：新建/保存/打开（File System Access API / 原生文件对话框）、重启后能恢复；`.aipi` 文件句柄权限；`workbench_open_project` 在桌面窗口是否可用（当前实测失败）。工具级 `save_project` 到 `%TEMP%` 成功 ≠ 窗口级文件交互通过。
- **持久化**：真实 desktop 的 origin 固定（`dsh-app://app`）时自动保存跨重启是否保留；浏览器调试实例换端口（origin 变化）后 `localStorage` 工程与 IndexedDB 文件句柄是否丢失；卸载/重新打开工作台时 900 ms 防抖 flush 是否丢刚改内容。真实 desktop 的自动保存落点在本次只读检查中被看到，但“重启后仍恢复”未实际重启验证。
- **串口**：`serialport` 只在本地 link 安装、源目录有 `node_modules/serialport` 的情况下被证明能在宿主进程加载并枚举 COM1/COM9；**tarball/干净 profile 下 optional 依赖能否装上、native 模块是否可加载**未验证；驱动缺失时面板是否显示“驱动不可用”而不是崩掉未验证；未实际打开/写串口。
- **隔离副本的边界**：3198 副本用无头 Chrome、DOM `.click()`、未登录；它的 console 采集只过滤 error/warning/关键字；`preview-clean` 隐藏遮罩；这些都不能当成真实桌面通过。
- **M1 带入项**：hero 选工作区 reveal 主面板并卸载工作台（用户可感知）仍在；900 ms 自动保存卸载丢改动未复现；chat 视图运行态锁定未实测；真实历史会话空白→活动切换未实测。
- **M3 范围**：tarball 打包/干净 profile 安装、9 个内置插件保留与 boot/client 脚本、真实 UI 元数据渲染（双语详情/图标/390px/浅色）、旧 `0.1.7-rc.2` 兼容（引擎已刻意不承诺）等仍未验证；本次 `npm pack --dry-run` 只证明清单 14 项，不是安装产物验证。
- **证据缺口**：`M2-evidence` 的多数宿主工具回执是回顾性摘要而非原始返回；`application:"applied"`、`warnings:[]`、13 个工具、早期 `workbench_state` 的详细返回、validate/compile/simulate 的具体输出，除 Reviewer 1.4 的自动保存旁证外只能依赖实施者陈述。建议按第 4 节第 5 条补档。

## 7. 对 M3 的前置建议

1. **先修完 M2 再谈 M3 通关**：M3 的 tarball/干净环境安装与 `serialport` 验证应在同一份最终代码/文档上做；如果 M2 的面板失联是运行期可靠性缺陷，它会直接影响 M3 的 C1（面板、会话正常）。
2. **tarball + 干净 profile 实测（禁止 link）**：实际 `npm pack` 后在独立 `DSH_HOME`/干净 profile 走用户安装路径，核对内置 9 插件、boot client、面板渲染、会话 hero、至少 `workbench_serial_ports` 的宿主回执与 `workbench_state`。尤其测试 `optionalDependencies.serialport` 的 native 模块：装上有/被跳过两种情形下，宿主与面板都要能加载；缺失时应呈现明确的“驱动不可用”而非整个插件崩。链接安装下的成功不能替这一项。
3. **README/PUBLISH/元数据一次收口**：删除“必须 fork”与旧 CLI/旧 `engines` 说法，写清 0.3.0-rc.2 的安装/验证基线与 known limits（含未验证项）；处理 `PLUGIN-AUTHORING.md` 断链；统一 package description 与 locale 的演示声明；在 M2 失败修复后再决定 locale 里 “projects can be saved and reopened / AI can use workbench tools” 的对外文案是否与真实验收一致。中英文详情图至少把“isolated”说清；若资源允许，英文版配英文界面图。
4. **测试质量升级**：把 `src.includes` 字面断言换为行为/结构断言（例如抽出 chat props 装配 helper 在 stub 下验证回调与 `views` 真的是函数/官方同形），或真实运行态 smoke；用实际 `npm pack --dry-run --json` 校验清单并断言两份 DETAIL 的单行图片与 PNG 引用；给轮询/命令生命周期加回归测试（例如命令被 poll 取走后客户端未回执的恢复），防止 B3 类故障复发。
5. **保留干净证据**：所有声称 PASS 的项附原始输出/文件哈希/取证时间；区分“真实 Electron 窗口”“真实 desktop 宿主工具”“隔离 Web 副本”“静态检查”四种口径。不要用真实画布做测试后不恢复；如必须做，先归档 baseline 并在结束前用 state 读数证明。

## 8. 第一轮判定记录（历史记录，第二轮已更新）

| 关卡 | 结果 |
|---|---|
| M2 Tester（已有 [M2-test.md](M2-test.md)） | **FAIL** |
| M2 Reviewer（本报告） | **CHANGES-REQUESTED** |
| B1 安装/启用 | PASS（本地 link；bundle enabled、fiber active、工具可调用） |
| B2 真实窗口证据 | **FAIL**（只有隔离 Web 副本；不能替代） |
| B3 桌面 `workbench_state` | **FAIL（当前阻断）**（早期成功有旁证，当前 Tester + Reviewer 新读数均无响应） |
| B4 发送/`.aipi`/串口记账口径 | 满足其字面（未验证项已如实记录；发送与窗口文件交互不算 PASS）；串口宿主枚举实测成功 |
| B5 真实窗口 console | **未满足/未验证**（隔离副本过滤采集不能外推） |
| B6 Reviewer 认可 | 本轮不认可；范围干净，但证据链和 B2/B3 未闭环 |
| 是否可通关 / 下一步 | **否**。先按第 4 节返工（真实窗口取证前提、修复/解释 B3、恢复画布、补 M2 范围文档与原始证据），再重新走 Tester + Reviewer |

**一句话：本轮可以确认“官方插件管理已把 0.0.2 link 装进真实 desktop profile，真实 Electron 渲染进程确实加载并改过工作台画布”；但不能确认“真实桌面窗口里的工作台可用”，因为 B2 没有真实窗口证据，B3 当前无响应，B5 未采集，且测试改动留在用户画布上。故 CHANGES-REQUESTED。**

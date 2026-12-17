# M2 · 独立测试报告

- **最终 VERDICT：PASS（第三轮复审后，Tester；附未验证/残余清单；最新判定见 §9）**
- 第一轮记录（§1–§7）与第二轮记录（§8）保留作历史；第三轮的新证据、验收条款变更与最终 B1–B6 判定以 §9 为准。**Tester 第三轮 PASS；Reviewer 也已于 15:46 更新为第三轮 PASS**，按 PLAN §3 双方 PASS 的门槛已满足，可由 lead 登记通关。
- 测试者：`m2-tester`（被 lead 委托的独立子智能体，未参与实现）
- 测试时间：2026-12-15 15:23–15:25（Asia/Shanghai）
- 目标宿主：DSH 桌面端 0.3.0-rc.2；本会话环境 `DSH_PROFILE=desktop`、`DSH_HOME=D:\Users\Seahi\.dsh`
- 依据：[PLAN.md](../PLAN.md) §3（统一通关流程）、§5（M2 范围与 B1–B6）；`M2-evidence.md` 是实施者证据，不是 Tester 结论。
- 限制：按委托要求**没有尝试 CUA**。本次独立取证只用了桌面会话的工具、只读文件/进程/端口检查、以及无头 Chrome 对隔离 Web 副本的复核。

## 1. 结论

**M2 本轮的验收门槛没有满足，判 FAIL。**

1. **B2 未满足**：PLAN 的 M2 范围和 B2 明确要求**真实 Electron 桌面窗口**的截图或 DOM 证据。CUA 访问被拒后没有取得任何真实窗口的 DOM/截图。隔离 Web 副本能够渲染是有效补充，但计划文字没有把它列为可替代真实窗口的证据；不能据此判 PASS。
2. **B3 当前不可复现**：实施者记录过早先 `workbench_state` 一次成功，但本次在目标 desktop 宿主只调用一次，返回“工作台没有响应”。宿主半边仍然 `active`，`workbench_serial_ports` 也能成功返回；因此不是“整个宿主没装好”，但**当前无法从桌面会话读到画布**，是未关闭的功能/状态问题。
3. 真实窗口里的会话发送、文件保存/打开对话框仍未有证据；B4 只是**按条文允许如实记为未验证**，不等于这些功能通过。
4. B6 由另一位独立 Reviewer 判定；当时 `milestones/` 只有 `M2-evidence.md`，没有 `M2-review.md`，Tester 不代判。

B1 有充分的独立证据；静态检查、证据归档完整性和隔离副本的无头渲染也通过。它们不足以抵消 B2/B3 的缺口。

## 2. B1–B6 逐条判定

| 项 | 判定 | 依据与边界 |
|---|---|---|
| **B1** 桌面 profile 的 bundle 列表含 `aipi-workbench`，插件行 enabled/active | **PASS** | `D:\Users\Seahi\.dsh\profiles\desktop\package.json` 的 `dsh.profile.bundles` 末项为 `aipi-workbench`；`dependencies["aipi-workbench"]` 是 `link:D:/.../AiPi-Workbench`。`node_modules\aipi-workbench` 是符号链接，解析后关键文件与仓库 SHA-256 一致。当前宿主 `plugin_manager(list_bundles)` 返回 `name:"aipi-workbench", version:"0.0.2", enabled:true, installed:true, availability:"profile", source:"link:..."`；`plugin_manager(list_plugins, offset=200)` 返回 `entryId:"include:aipi-workbench", moduleName:"aipi-workbench", enabled:true, fiberPhase:"active", patchId:"aipi-workbench"`。其他原有 bundle/依赖仍在。 |
| **B2** 真实桌面窗口截图或 DOM 证据显示导轨入口 + 面板完整渲染 | **FAIL** | **没有真实 Electron 窗口的 DOM 或截图**。仅有：① `evidence/m2/desktop-profile-copy.png`，一张来自**隔离 Web 副本**的无头 Chrome 截图（我看过原图）；② 实施者自述的窗口外限制；③ 我重跑的隔离副本 smoke。导轨/面板在隔离副本 DOM 和无头截图中出现，不能写成“真实桌面窗口已验证”。 |
| **B3** `workbench_state` 在桌面会话中调用成功（有真实返回） | **FAIL（当前阻断）** | 本次在目标会话**只调用一次**，返回 `读取失败：工作台没有响应：面板可能没打开、或页面已刷新`，结构化内容为 `{"error":"工作台没有响应：面板可能没打开、或页面已刷新"}`。未拿到画布。早期成功只见于实施者汇总，当前不可复现；工具返回未给耗时，未独立量得具体秒数。`workbench_serial_ports` 同期成功、插件行仍 active，说明宿主工具面仍在。 |
| **B4** 会话发送、`.aipi` 保存/打开、串口状态检查各有 PASS 或如实记录的未验证项 | **PASS（仅文档/举证口径，附未验证项）** | ① 会话发送：**未验证**，无真实账号、无真实窗口、未发消息；隔离副本只显示未登录的 hero 与输入框。② `.aipi`：归档的两个文件可由实施者的工具保存记录支持，我核对结构与副本一致；但真实窗口 File System Access/文件对话框未验证，实施者记录的 `workbench_open_project` 失败，我也无法重新载入验证。③ 串口：**PASS**（宿主工具 `workbench_serial_ports` 本次成功，返回 2 个端口，见下）。条文允许“如实记录的未验证项”，所以该项按流程记账判 PASS；**不代表会话发送或窗口文件操作已通过**。 |
| **B5** 无 console 未捕获异常 | **FAIL（证据不足，未验证）** | 真实 Electron 的 console 没有采集。隔离 Web 副本本次重跑 `CONSOLE: []`、`EXCEPTIONS: []`，是正面但有限的补充：`smoke-deskh.mjs` 只把 error/warning 或匹配 `aipi|workbench|...` 的 console 输出收进 `CONSOLE`，并非所有 console 消息；只能判“采集期未见未捕获异常/错误告警”，不能推及真实桌面窗口。 |
| **B6** Reviewer 认可改动范围与证据链 | **未判定（待 Reviewer；不能记 PASS）** | 当时没有 `M2-review.md`。甚至无论 reviewer 怎么判，当前真实窗口证据链不完整；本 Tester 不代替独立评审。 |

## 3. 实际执行与关键输出

### 3.1 桌面 profile 与安装状态（只读）

读取 `D:\Users\Seahi\.dsh\profiles\desktop\package.json`。关键内容：

```json
"bundles": [
  "@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@deepseek-ai/dsh-desktop-host",
  "@deepseek-ai/dsh-experimental-plugin-market-bundle", "dsh-wsl-tool",
  "dsh-useful-tools", "@deepseek-ai/dsh-experimental-session-titles-bundle",
  "dsh-blender-plugin", "aipi-workbench"
],
"dependencies": {
  "aipi-workbench": "link:D:/Users/Seahi/Desktop/项目文档/下一代开源硬件/AiPi-Workbench",
  "dsh-blender-plugin": "3.1.0-alpha.1", "dsh-useful-tools": "0.2.0", "dsh-wsl-tool": "1.12.8"
}
```

PowerShell（`Get-Item`、`Resolve-Path`、`Get-FileHash`）关键输出：

```text
FullName : D:\Users\Seahi\.dsh\profiles\desktop\node_modules\aipi-workbench
LinkType : SymbolicLink
Target   : ..\..\..\..\Desktop\项目文档\下一代开源硬件\AiPi-Workbench
link package version: 0.0.2
package.json | linkExists=True | same=True
index.js | linkExists=True | same=True
lib\client.js | linkExists=True | same=True
cordis.patch.yml | linkExists=True | same=True
assets\plugins\builtin.json | linkExists=True | same=True
locale\zh.json / locale\en.json / icon.svg / docs\DETAIL.md / docs\DETAIL.zh.md / docs\desktop-preview.png | same=True
```

当前宿主工具 `plugin_manager(action="list_bundles", limit=100)` 的相关条目（删去无关字段）：

```json
{"name":"aipi-workbench","official":false,"availability":"profile","version":"0.0.2",
 "source":"link:D:\\Users\\Seahi\\Desktop\\项目文档\\下一代开源硬件\\AiPi-Workbench",
 "enabled":true,"installed":true,"optional":false,"removable":true,
 "rows":[{"rowId":"aipi-workbench","moduleName":"aipi-workbench","entryId":"include:aipi-workbench"}]}
```

`plugin_manager(action="list_plugins", offset=200, limit=100)` 的尾段：

```json
{"entryId":"include:aipi-workbench","moduleName":"aipi-workbench","enabled":true,
 "fiberPhase":"active","patchId":"aipi-workbench"}
```

`plugin_manager(list_bundles)` 还列出了仍存在的 `dsh-wsl-tool`、`dsh-useful-tools`、`dsh-blender-plugin`，各自的 enabled/installed 正常；未发现安装工作台挤掉已有 bundle 的迹象。安装日志旁证：`profiles\desktop\.plugin-manager\logs\operation-K254Y9\pnpm.log`（15:16:31）含 `+ aipi-workbench 0.0.2 <- ..\..\..\Desktop\项目文档\下一代开源硬件\AiPi-Workbench`。

本次只读检查前后，真实 `desktop\package.json` 的 `LastWriteTime` 均为 `2026-12-15T15:16:31.9421277+08:00`，测试没有改真实 profile。

### 3.2 本次在真实 desktop 会话中的工具调用（各一次；随后未重试 state）

| 工具 | 实际返回摘要 |
|---|---|
| `workbench_state` | `读取失败：工作台没有响应：面板可能没打开、或页面已刷新`；`{"error":"工作台没有响应：面板可能没打开、或页面已刷新"}`。**未拿到 4/5 节点或规则数。** |
| `workbench_serial_ports` | **成功**：`串口：2 个`。`COM1`：`通信端口 (COM1)`，`manufacturer:"(标准端口类型)"`，`pnpId:"ACPI\\PNP0501\\0"`。另有 `COM9`：`USB 串行设备 (COM9)`，`manufacturer:"Microsoft"`，`vendorId:"FFFF", productId:"0002"`。 |

说明：

- 委托背景预期是“串口：1 个 COM1”，实际为 **2 个**（多了 USB 设备 COM9）。这不判为工作台缺陷：环境可能插入了 USB 串口；更重要的是它证明目标 Electron 宿主实际加载了工作台宿主半边且 native serialport 能枚举，与 `fiberPhase:"active"` 互相印证。
- **没有打开串口、没有写串口数据。**
- `workbench_state` 的错误原文与该工具以前的“没有响应”一致，但本次调用未提供耗时字段，无法独立确认恰好是 12 秒。按“只调用一次、不要连续重试”执行，之后没有再次调用 `workbench_state`、`workbench_open_project` 或任何写测试画布的工具。

### 3.3 静态检查（仓库根目录；Node v22.22.3）

```text
> node scripts/check.mjs
✓ 装配检查通过：
  bundle id      aipi-workbench
  导轨名         小安派工作台
  宿主工具       workbench_state / workbench_add_plugin / ...（13 个）
  串口帧         129 字节，magic=AIPI，往返一致
  桌面端适配     engine=^0.3.0-rc.2 · files 8 项 · locale/icon/DETAIL 齐
CHECK_EXIT=0

> node --check lib\client.js      EXIT=0
> node --check scripts\check.mjs  EXIT=0
> node --check index.js           EXIT=0
```

`git status --short` 显示当时仓库有改动未提交：`M lib/client.js`、`M package.json`、`M scripts/check.mjs`、`D docs/preview.html`，以及未跟踪的 `docs/DETAIL.md`、`docs/DETAIL.zh.md`、`docs/desktop-adaptation/`、`docs/desktop-preview.png`、`icon.svg`、`locale/`。本 Tester 不在本轮审 diff；静态检查通过不等于 reviewer 通过。

### 3.4 隔离的 desktop profile 副本（补充证据，不是 Electron）

- 进程列表显示 PID 17212 的命令行是同一打包运行时的 `...\@deepseek-ai\dsh\lib\bin.js web --host 127.0.0.1 --port 3198 --no-open`；`127.0.0.1:3198` LISTEN。隔离 `profiles\web\package.json` 的 bundles/dependencies 与真实 desktop profile 相同（CLI 强制改名 web）。真实 `desktop` profile 未被指向或改动。
- 读 `%TEMP%\aipi-dsh-m2\smoke-deskh.mjs` 后确认它只用临时 Chrome `--user-data-dir`、1600×900 无头 Chrome、通过 CDP 程序化 `el.click()`，自己关闭 Chrome。独立重跑：

```text
> node "%TEMP%\aipi-dsh-m2\smoke-deskh.mjs"
...（登录/预览提示状态与上次不同：继续 => none）
rail click => {"cls":"wtg9ga_panelRow","x":11,"y":190,"w":258,"h":32}
AFTER RAIL: {"wb":true,"wbCount":1}
CHAT INSPECT: ... "factories":["conversation.content","directory.browser","directory.browser.native"], ...
  "chatWrap":true,... "hasComposer":true, ... "wbLen":725, ...
  "逻辑\n4 条规则 ..."
CONSOLE: []
EXCEPTIONS: []
SMOKE_EXIT=0 ELAPSED_MS=12021
```

  复跑初次未点中“继续”（实际返回 none），BODY 仍是“开始使用/登录或添加 API Key”的未登录提示；DOM 的 rail `.click()` 仍能让 `.aipi-wb` 出现，说明面板 DOM 渲染，**不证明登录、点击被用户真实输入触发或能发消息**。`CONSOLE` 收集是过滤后的 error/warning/关键字输出，不是全部 console 消息；`EXCEPTIONS` 是 `Runtime.exceptionThrown`。
- 另用 Node `fetch`（不打印 token）独立查隔离实例：`GET /?token=<redacted>` 为 303 且种下 cookie；带 cookie `GET /` 为 200（52477 B），HTML 的 `__DSH_BOOT__` 客户端模块清单含 `aipi-workbench/client.js`；带 cookie `GET /aipi-workbench/plugins` 为 **200**、`{"ok":true,"plugins":9,...}`，9 个 ID 为 `aipi-hub, axk-radar, axk-temp, axk-light, axk-relay4, axk-screen, axk-servo, axk-motor, axk-wv01-32s`。这对应隔离副本，不用于声称真实窗口的渲染或 console 状态。
- 未重跑 `preview-clean.mjs`；我读了它的现有输出 `%TEMP%\aipi-dsh-m2\preview-clean.out`：Escape 后 `dialogs after esc: []`，导轨后 `wb:{"wb":true,...}`、`overlays after wb: []`、`hidden overlays: 1`、`logs: []`。因此“干净截图”是**测试页中隐藏了登录提示/残留大遮挡后**拍的，不是无干预的真实桌面窗口。没有使用 CUA，也没有向真实窗口发任何模拟输入。

## 4. 证据文件核对

归档目录 `docs/desktop-adaptation/milestones/evidence/m2/` 与 `%TEMP%\aipi-dsh-m2` 的独立核对：

| 文件 | 大小 / 特征 | SHA-256 | 内容/一致性核对 |
|---|---|---|---|
| `desktop-baseline.aipi` | 961 B | `DE8C5E0DBE1002F5872481A84709741C835BCF1D58B7DCEE14501C1954604D18` | `format:"aipi-workbench-project", version:1`；`nodes` **4**：`aipi-hub, axk-radar, axk-light, axk-wv01-32s`；`logic.rules` 为 **0** 项。与 `%TEMP%` 下同名文件哈希相同。 |
| `desktop-rule-test.aipi` | 1381 B | `FC14FA9835BD4FF3FF4F398B4DDB8D4814A421EAFFAF5775F17B655720787054` | `nodes` **5**：上面 4 个 + `axk-temp`（`uid:"n101"`, `uart:4`）。`logic.rules[0]` 完整：`{"id":"r1","uart":1,"event":"person_enter","then":[{"uart":2,"action":"light.set","args":{"on":true}}]}`。与 `%TEMP%` 下同名文件哈希相同。 |
| `desktop-profile-copy.png` | 137,206 B；**1600×900**，24bpp RGB | `4EE34B5A19CB8C261A1A79E5949A825CC2F7DB9447DB1AFC366B2A093769574E` | 我打开原图看过：DSH 深色界面、左侧“小安派工作台”高亮入口，硬件插件库、主机+雷达/灯/语音画布、逻辑“4 条规则”、右侧“探索未至之境”hero+输入区可见。与 `%TEMP%\...\desktop-profile-clean.png`、`docs/desktop-preview.png` 哈希相同。**这是隔离 Web 副本的无头截图，不是 Electron 窗口截图**；图内是默认 4 规则基线，不是真实桌面测试后的 5 节点状态。 |
| `smoke-desktop-profile-copy.out` | 4,089 B | `AF6040BA0006A392C90939BA45DB54062642A58AE4D068D2CB226F1DF3511900` | 与重跑前的 `%TEMP%\...\smoke-deskh.out` 哈希相同（重跑我只把输出打到终端，未写回归档文件）。归档输出有 `AFTER RAIL: {"wb":true,"wbCount":1}`、`conversation.content`、`hasComposer:true`、`CONSOLE: []`、`EXCEPTIONS: []`。 |

文件之间是自洽的：两个 `.aipi` 的 `savedAt` 分别是 07:19:13Z / 07:19:22Z（15:19 +08），节点/规则内容与 `M2-evidence.md` 的表格一致；截图尺寸和字节数也与证据文档一致。**这些文件证明的是“工具曾在真实 desktop 宿主保存出这两个项目文件”以及“隔离副本可渲染”**；它们本身不包含产生它们的原始工具调用返回，也不证明真实窗口里的保存/打开对话框。`M2-evidence.md` 自称 13 个工具往返，其原始返回文本未另存为独立文件；其中早期 `workbench_state` 成功只有实施者汇总可依，与本次独立调用失败形成对照。

## 5. 阻塞问题（交付/通关前必须处理）

1. **B2 的真实 Electron 窗口证据缺失（硬门槛）**：不把隔离 Web 副本算作真实窗口。需要用户允许窗口观察/操作，或由能操作桌面的人提供真实 Electron 窗口中的：左侧导轨入口截图（或可归属真实窗口的 DOM）、“小安派工作台”被真实点击后 `.aipi-wb` 完整渲染（画布、插件库、规则、内嵌会话）的截图/DOM。当前拒绝是用户权限选择，已尊重；不能绕过，也不能记 PASS。
2. **`workbench_state` 当前无响应（B3 未复现）**：目标宿主仍 active、serial 工具正常，但调用返回“工作台没有响应”。需要先复核真实窗口是否仍打开着工作台；若重新打开后仍失败，就查明是面板/客户端传输不再注册、页面刷新/卸载，还是宿主轮询超时等，修复后重走 Tester + Reviewer。不能把原因未证实的失联写成“已知行为”。
3. **真实 desktop 测试画布可能残留测试状态**：实施者在真实画布上加了 `axk-temp`（n101/UART4）和 1 条规则，原计划用 `workbench_open_project(desktop-baseline.aipi)` 恢复但失败；此后 `state` 也失败，所以当前真实画布状态未知。需要重新打开面板后确认并恢复 baseline（或用户确认保留），不能把测试改动留给用户而不作说明。Tester 本轮只写了本报告，没有改 profile、画布或归档证据来“清理”现场。

## 6. 非阻塞问题 / 证据局限

- **串口数量读数偏差**：本次 2 个（COM1+COM9）而非主智能体早先记录的 1 个。属环境枚举差异；不阻塞，且正面证明 native 模块可用。真实窗口失效/驱动缺失时面板是否显示“驱动不可用”的回退 UI，仍未验证。
- **隔离副本证据的边界**：脚本用 DOM `.click()` 而非真实鼠标/键盘；未登录；页面早期还有“开始使用”弹窗；“干净截图”是隐藏 overlay 后拍的。只能作为回归辅助，不能替代 B2/B4 的真实窗口实测。
- **console 采样边界**：`smoke-deskh.mjs` 的 `CONSOLE` 是过滤后的 error/warning/关键字集合，不是所有 console 日志；观测窗口约 12 秒。因此只能陈述“本次隔离 smoke 的 Runtime 异常与已采集错误/警告为空”，不能推断全程/真实窗口 B5。
- **M2 计划 §5 范围第 4 项的文档缺口**：桌面端 page origin/端口变化与 IndexedDB 自动保存恢复的关系，在 `docs/desktop-adaptation/` 的实施文档中检索不到记录（只 PLAN 第 83 行要求、M1 提过 900ms 自动保存风险）。应补写；不是 B1–B6 的直接功能失败，但属于 M2 范围未收口。
- **M1 带入项仍未有真实窗口证据**：hero 选择工作区触发卸载时 900ms 防抖自动保存是否会丢刚做改动、`hasTurns` 对真实历史会话的 hero↔active 判定，都需要真实窗口实测，本轮未验证。
- B6 的独立评审还没产出；任何后续 PASS 都需要新的 Tester 实测与独立 Reviewer 报告，不能用本报告代替。

## 7. 未验证 / 残余项清单（不得当作 PASS 宣传）

- [ ] 真实 Electron 窗口的导轨入口可见、真实点击后 `.aipi-wb`/画布/插件/属性面板完整渲染（B2）。
- [ ] 真实登录账号下内嵌会话发一条消息并看到回复；hero↔active/历史会话切换、空闲/未登录降级。
- [ ] 真实窗口 `.aipi` 新建/保存/打开（FSA / 原生文件对话框）、重启后持久化、origin/端口变化时 IndexedDB/自动保存恢复；`workbench_open_project` 当前无响应。
- [ ] 真实 Electron 全程 console/exceptions（B5）；以及 900ms 卸载自动保存、历史会话 hasTurns 行为。
- [ ] `workbench_state` 当前持续可用的画布（本次只返回“没有响应”）；真实测试画布恢复 baseline。
- [ ] 串口失败/驱动缺失时的面板回退；真实窗口触发的 serial 状态显示（宿主工具枚举本身已成功）。
- [ ] M2 独立 Reviewer 的结论及对改动范围/证据链的认可（B6）。

**第一轮结论：VERDICT FAIL。** 已通过的静态/安装/隔离渲染结果保留；待 B2 真实窗口证据取得、B3 无响应问题定位并修复、现场恢复后，应重新执行 M2 Tester 与 Reviewer，不得带病通关。（第二轮复审见 §8；其中已关闭的项以 §8 为准。）

---

## 8. 第二轮复审（2026-12-15 15:38–15:42，最终判定）

**第二轮最终 VERDICT：FAIL（Tester）。** 第一轮的 B3“当前无响应”和“真实画布测试改动未恢复”已获得新的正面证据，**不再列为阻塞**；但 B2 的候选截图为工作台主区裁剪图，缺少计划要求的导轨入口和完整窗口归属，仍不能记 PASS；B5 仍没有真实 Electron console 证据。B6 仍待 Reviewer 基于新证据复审。以下结论替代 §1–§7 中相应的第一轮状态；第一轮记录保留作时间线。

本轮没有尝试 CUA、没有改实现或真实 profile、没有打开串口或写画布。新增动作只有：读更新的 `M2-evidence.md` §7、新归档文件、`M2-review.md`；只读解析 Electron user-data 中已经在使用的 autosave 值；只读核对文件、图片和脚本；以及在真实 desktop 会话调用只读的 `workbench_state`。

### 8.1 本轮独立看到的证据

#### 8.1.1 真实 Electron 的自动保存：新快照确实写入，最后停在 baseline

为核对“工具再次成功、已恢复 baseline”而不仅是复核实施者叙述，我用 Node 只读解析 Chromium LevelDB 日志 `D:\Users\Seahi\AppData\Roaming\@deepseek-ai\dsh-desktop\Local Storage\leveldb\000212.log`（该文件在 Electron 进程占用中，首次以共享读方式取快照 52,806 B / mtime 15:38:19；稍后再读为 54,098 B / mtime 15:40:36）。从日志中提取 `aipi-workbench-project` JSON，本轮新增的 `aipi-workbench:autosave` 快照是：

| Electron 快照 savedAt（UTC） | 对应本地时间 | `meta.name` | 节点 | 规则 |
|---|---|---|---:|---:|
| 07:35:22.011Z（日志中两份相同快照） | 15:35:22 | `...\Temp\aipi-dsh-m2\desktop-baseline` | 4（hub、radar、light、voice） | 0 |
| 07:35:27.372Z | 15:35:27 | `...\Temp\aipi-dsh-m2\desktop-rule-test` | 5（另含 `axk-temp`） | 1 |
| 07:36:51.373Z | 15:36:51 | `...\Temp\aipi-dsh-m2\desktop-rule-test` | 5 | 1 |
| 07:38:13.759Z | 15:38:13 | `...\Temp\aipi-dsh-m2\desktop-baseline` | 4（hub、radar、light、voice） | 0 |
| 07:40:22.070Z（复查时新增的最后一条） | 15:40:22 | `...\Temp\aipi-dsh-m2\desktop-baseline` | 4（hub、radar、light、voice） | 0 |

这是**真实 Electron 渲染进程 user-data** 中的新写入（不是 3198 隔离副本的临时 Chrome user-data）；最早的 3 条快照仍是第一轮的 4/0、4/0、5/1（07:18–07:19Z）。新快照的时间、载入文件名和节点/规则变化，与 lead 描述的本轮 `open_project` 往返相合：打开 baseline 后自动保存 4/0，打开 rule-test 后 5/1，最后又回到 baseline 4/0；时间线上没有再次出现 `axk-temp` 的最终快照。**据此我确认真实画布的最后自动保存已恢复为 4 节点 / 0 规则 baseline，第一轮的现场遗留阻塞关闭。** 但这仍不是真实窗口截图/DOM 或 console 证据。

#### 8.1.2 真实 desktop 会话里的 `workbench_state`

第二轮我在真实 desktop 会话调用 `workbench_state` 共两次（相隔数分钟；第二次前观察到 Electron autosave 文件在 15:40:36 又有更新），两次均返回同一个错误：

```text
读取失败：工作台没有响应：面板可能没打开、或页面已刷新
{"error":"工作台没有响应：面板可能没打开、或页面已刷新"}
```

因此，**我本人本轮没有当场拿到成功的画布返回**。CUA 被拒，我不能看真实窗口当时是否显示工作台。lead 本轮明确报告：用户重新打开面板后，`workbench_state`、`workbench_open_project` 多次成功并有真实返回（含 baseline 4/0、rule-test 5/1），超时发生在面板被切走/不显示的时段；README 本来就限定“面板没打开时命令没人执行”。上节独立读到的 real Electron autosave 新快照又证明这些打开操作确实被真实渲染进程执行。基于“面板可见时的真实成功返回（lead 本轮记录）+ 独立 Electron 自动保存旁证”，我接受 **B3 按该设计前提 PASS**，不再把面板隐藏/切走时的无响应单独记为阻塞缺陷。**这不是说问题已修复或后台可用**：代码没有改，工具仍依赖面板可见；若面板可见时仍无响应，阻塞重新成立。首轮实施者的早期成功也已有 reviewer 找到的真实 Electron 存储旁证，不再是孤证。

#### 8.1.3 用户手动截图的独立检查与 B2 判定

我打开了归档原图 `evidence/m2/manual-user-window-20261215-1535.png` 并直接目视（不只依赖 OCR）。核对结果：

- 归档与 `%TEMP%\DingtalkPic\83B59109-1463-42bf-8378-4BF051687D5F.png` 字节相同：98,558 B、mtime 15:35:21.638、SHA-256 `A1922FB608FAD468C18B62CAE3114326336150EFD663DB1C354925B2ACB3E8CD`；PNG 为 **1680×1262**、24bpp RGB（完整哈希与 `M2-evidence` 的缩写一致）。这些只能证明文件夹/时间/内容相符，不能单独证明照片一定来自真实 Electron 窗口。OCR 文本噪声较大，我只把它作辅助，实际图像是主要依据。
- **图里能看到**：工作台自己的顶栏“新建 / 打开 / 保存”、“预览 / 代码 / 连接设备 / 下发到设备”、左侧“硬件插件”及分类、主机 `AiPi-NodeMCU-Hub`（已接 4/6）与 5 个节点——语音、温湿度（UART4）、雷达（UART1）、灯/继电器（UART2）和主机；右侧主机属性面板；底部“逻辑 1 条规则”。图像标题区显示“未命名工程”。这确实像真实测试中的 5 节点/1 规则初始状态，而不是默认 4 规则基线；其 15:35:21 也与 15:35:22 的首个新 baseline autosave 相邻，**作为补充旁证可信度较高**。
- **图里看不到**：DSH 最左侧导航栏/“小安派工作台”入口及其选中态、DSH 顶栏/标识、内嵌会话的 hero/输入区，也没有可见的 Electron 窗口边框或标题栏。它是工作台主区（硬件插件 + 画布 + 属性 + 底部逻辑）的裁剪画面，不能从图中确认是不是运行在真实 Electron 渲染进程，还是 Web/预览页面；也无法确认用户本人拍摄（`M2-evidence` §7 自己写的是“候选”“未经用户逐字确认”）。
- **判 FAIL**：PLAN B2 的文字是“真实桌面窗口截图或 DOM 证据显示**导轨入口 + 面板完整渲染**”。这张图最多满足“工作台主区有内容”的部分，既没有显示导轨入口，也没有显示内嵌会话那一部分的完整面板；来源又没有用户明确确认。由文件夹和时段推断+Electron autosave 旁证很强，但仍不能替代计划规定的证据形式。**我不把它记作 B2 PASS；可作为补充证据保留。**

#### 8.1.4 隔离副本的新序列与 autosave 重放（仅补充）

- 读了 `%TEMP%\aipi-dsh-m2\debug-open-sequence.mjs` 和归档 `evidence/m2/debug-open-sequence.out`（2650 B，SHA-256 `B69E0C152ABDFF527D8326392651F5C82428BAA897439FAFA4F3AFC4022CD58A`，与临时目录输出哈希相同）。脚本实际是连 `http://127.0.0.1:3198/aipi-workbench/agent/dev`、用无头 Chrome＋临时 profile、通过 `POST {op:"tool:..."}` 调隔离 host 的工具。输出：初始 state 4/0（141 ms）；rule-test open 354 ms→state 5/1（158 ms）；baseline open 284 ms→state 4/0（145 ms）；rule-test 264 ms→5/1（159 ms）；baseline 294 ms→4/0（156 ms）；各次 `wb:true`、`hasErr:false`，`logs: []`。**这证明隔离 Web host 的 dev 通道下连续 open/state 代码路径可用，不证明真实 Electron 的调用本来会超时或已修复。**脚本的 `logs` 仍只收 Runtime exception 与匹配 error/warn/aipi/TypeError/maximum 的 console，不是所有 console，更不是 Electron console。
- 读了 `test-autosave-render.mjs` 和归档 `test-autosave-render.out`（1814 B，SHA-256 `FBDF17FF556EBDC577649849F73963551241EF748798C574889104C8CAC61776`，与临时副本相同）。它在隔离 URL 的临时 Chrome localStorage 写入 rule-test、reload、程序化点导轨，4 次读数均 `wb:true`，尾部可见“1 条规则”，`LOGS: []`。**时间标注需校正**：脚本循环是 `for (const ms of [1200,2500,2500,3000]) await sleep(ms)`，输出标签逐项为 `t+1200/t+2500/t+2500/t+3000`（是每段间隔，不是累计时刻）；实际采样约在累计 1.2 s、3.7 s、6.2 s、9.2 s，不是证据文字写的 `t+1200/2500/5000/8000ms`。四个点均在，结论“挂载后持续 9 秒左右面板存在、未见采集异常”仍成立；这仍是**无头 Web 合成 localStorage 重放**，不是真实 Electron 重启/隐私模式/端口变化下的验证。
- 代码与第一轮相同（`lib/client.js`、`scripts/check.mjs`、`package.json` 的 mtime 与 `git diff --stat` 仍对应首轮；M2 没有为“无响应”改代码）。首轮 `node scripts/check.mjs` 与全部 `node --check` 的结果仍适用；本轮未重复改码验证。
- `M2-review.md` 仍只有 15:30:16 的首轮 `CHANGES-REQUESTED`，早于本轮新证据。没有第二轮 Reviewer 结论。

### 8.2 第二轮修订后的 B1–B6

| 项 | 第二轮判定 | 依据与边界 |
|---|---|---|
| **B1** 安装/active | **PASS（沿用首轮）** | 真实 desktop profile package、link 软链、当前宿主 bundle enabled/installed 与 `fiberPhase:"active"` 首轮已核实；本轮证据没有显示卸载或替换，其他 bundle 仍在。 |
| **B2** 真实窗口截图/DOM：导轨入口 + 面板完整渲染 | **FAIL（仍未关闭）** | 有用户手动截图候选，图内工作台主区与 5 节点/1 规则清楚；但缺 DSH 导轨入口、缺内嵌会话、来源是文件夹/时段推断且未有用户逐字确认，也没有真实窗口 DOM。满足部分内容，不满足计划的证据形式。见 §8.1.3。 |
| **B3** desktop `workbench_state` 成功返回 | **PASS（限面板可见前提；本轮未能本人当场复现）** | lead 报告重新打开真实面板后 state/open 反复成功（4/0↔5/1），超时只在面板不显示时；真实 Electron user-data 新增 15:35–15:40 的 autosave 序列独立旁证打开操作真的执行。我的两次调用仍是“没有响应”，无 CUA 不能确认当时面板状态，不能把它当作面板可见的反例；但也不能把工具写成后台/隐藏时可用。 |
| **B4** 会话发送、`.aipi` 保存/打开、串口各有 PASS 或如实未验证 | **PASS（仅文档允许口径，未验证项依旧）** | 工具级 `.aipi` 保存/打开现有真实 Electron autosave 与 lead 成功返回旁证；**真实窗口原生文件对话框未验证**。会话发送仍完全未验证；`workbench_serial_ports` 宿主工具仍成功（我首轮独立测得 COM1+COM9，未重新开串口或写数据）。这些按 B4 的“或如实记录”不单独构成阻塞，但不得汇报为功能通过。 |
| **B5** 无 console 未捕获异常 | **FAIL（未验证，阻塞）** | 本轮仍没有真实 Electron DevTools/console 捕获。隔离序列的 `logs: []`、autosave 重放 `LOGS: []` 只覆盖过滤后的 Runtime exception 和部分 console 类型，不能证明真实窗口无未捕获异常；不写成“真实窗口 console 已验证”。 |
| **B6** Reviewer 认可 | **未通过/待第二轮评审** | 现有评审是首轮 `CHANGES-REQUESTED`，针对首轮证据；新证据可能改变其判断，但必须由 Reviewer 另出结论。Tester 不能代判 PASS。 |

### 8.3 已关闭的第一轮阻塞项

1. **B3“当前 `workbench_state` 不可用、原因未证实”**：本轮按“面板可见才轮询”的 README 设计和面板可见时的成功返回+真实 Electron autosave 旁证，不再阻塞 B3 验收。措辞只到“按设计有前提、可见时成功”，**不说代码已修复**。我本轮现场两次调用仍失败这一事实保留在 §8.1.2；若面板可见时重现则重新阻塞。
2. **真实画布遗留 5 节点/1 规则**：已恢复 baseline。独立读到的最后 Electron autosave 是 07:40:22.070Z / 15:40:22 的 4 节点 0 规则、`meta.name=...desktop-baseline`，另有 07:38:13.759Z 的同状态快照；关闭该项。
3. **M2 范围第 4 项文档记录**：`M2-evidence.md` §4.1 已记录真实 Electron origin 为 `dsh-app://app`、localStorage/IndexedDB 在该 origin 下、Web 端口即 origin、自动保存已写入；跨重启文件句柄持久化仍标未验证。按“记录风险”的要求可算收口，不再作为文档阻塞（是否准确由 Reviewer 继续核）。

### 8.4 真正未关闭的阻塞项，以及“什么算解决”

1. **B2：缺可归属真实 Electron 完整窗口的截图/DOM（硬门槛）**
   - **什么算解决**：用户明确确认某张图是本次真实 DSH 桌面窗口所拍；该图（或等价 DOM）应能看到 DSH 左侧导轨里的“小安派工作台”入口及选中/点击后状态，以及工作台面板的完整渲染（至少硬件库、画布、规则和右侧内嵌会话区；如为隐私裁剪，至少用明确说明补足归属，但 B2 字面仍要“导轨入口 + 完整面板”都可核对）。可由用户手动再提供一张**不裁掉 DSH 外壳的整窗/全屏截图**，或重新授权只读窗口观察；不需 Tester 亲自抓取，但需要可核验的归属与画面。若用户不能提供或拒绝，计划所有者须正式修改 B2 的证据要求，实施者/Tester 不能自行把当前裁剪候选改写成满足。
2. **B5：缺真实 Electron console/未捕获异常证据**
   - **什么算解决**：从真实 Electron 窗口（用户可手动开 DevTools）取得本轮面板可见、open/state 往返期间的 Console 错误/未捕获异常读数或截图/日志，证明没有未捕获异常（若有，要如实记并评估）；或者计划所有者正式把 B5 降为可记录的未验证项。隔离 Web 的 `logs: []`/`CONSOLE: []` 不能替代真实窗口。
3. **B6：评审流程尚未第二轮通过**
   - 现有 `M2-review.md` 只是首轮 `CHANGES-REQUESTED`，不是对新证据的否定；但也不是认可。需在 B2/B5 证据补齐后由独立 Reviewer 复审并给出 PASS（或其仍要求修改的结论）。Tester 给出 FAIL 时不代签。

### 8.5 仍未验证/残余项（即使上述阻塞关闭也不得省略）

- [ ] 真实窗口里在嵌入会话实际发消息并看到回复；hero↔active、历史会话 `hasTurns`、`view:'chat'` 锁定、900ms 防抖在真实卸载时是否丢改动。
- [ ] 真实桌面的 File System Access/原生 `.aipi` 保存/打开对话框、重启后的文件句柄/工程持久化（工具级保存/打开与应用 autosave 已见；原生对话框尚未见）。
- [ ] 真实 Electron 全程 console 未捕获异常（B5；目前只有过滤后的隔离数据）。
- [ ] 串口驱动缺失/面板可见时“驱动不可用”的降级 UI；宿主枚举 COM1+COM9 成功只证明当前机器可用。
- [ ] 候选手动截图未显示内嵌会话，真实 Electron 中 `conversation.content`/composer 的窗口级渲染尚无图/DOM；`M2-evidence` 的“面板完整渲染”不能据此全部算已验证。
- [ ] 隔离 debug 序列与 localStorage 重放是补充回归，不是真实 Electron 后台可用性或跨端口/重启恢复的证明；其日志只覆盖部分事件。
- [ ] 仅本地链接安装，打包 tarball/干净 profile 安装仍留 M3；不以 M2 结果替代 M3。

### 8.6 第二轮最终结论

**Tester 最终 VERDICT：FAIL。** 相比第一轮，B3 的正常前提行为、baseline 恢复、桌面端 origin 记录有了新的正面旁证，予以采纳并关闭对应阻塞；但 B2 仍缺“真实 Electron 完整窗口（含导轨入口）”的可归属证据——现有手动候选是裁剪的工作台主区，不能按计划文字记 PASS；B5 真实 console 仍无证据；B6 仍需 Reviewer 复审。不得把本轮写成 M2 通关，也不得对外宣称“真实窗口 console 已验证”或“会话发送/原生文件对话框已通过”。

---

## 9. 第三轮复审（2026-12-15 15:45–15:48，最终判定）

**第三轮 Tester 最终 VERDICT：PASS（附未验证/残余清单）。** 第一、二轮仍保留作历史；第二轮的两个阻塞（B2 窗口证据、B5 console）在本轮按新证据和需求方明示的验收变更处理：**B2 由用户 15:44 直接补发的完整整窗截图满足；B5 按 PLAN 新增的验收变更记录列为“未采集/未验证、经需求方明确同意不阻塞 M2 通关”，不是 PASS。** B1、B3（面板可见前提）与 B4（仅字面允许的未验证记账口径）维持上一轮结论。**独立 Reviewer 的文件在 15:46 更新为第三轮 `VERDICT: PASS`；现在 Tester 与 Reviewer 均已 PASS，按 PLAN §3 的双方 PASS 条件成立，lead 可以正式登记 M2 通关并更新计划表。** 本 Tester 只更新了本报告，没有改 PLAN 或 Reviewer 文件。

本轮仅阅读了更新的 `PLAN.md`、`M2-evidence.md`、新截图/OCR 和相关文件，并用 `read_image` 目视原始归档截图核对；没有尝试 CUA，没有改实现、profile、画布或串口，只更新本报告。

### 9.1 新整窗截图的独立核对

- **文件与来源核对**：归档 `docs/desktop-adaptation/milestones/evidence/m2/manual-user-window-full-20261215-1544.png` 与用户原件 `%TEMP%\DingtalkPic\43955FD3-1CB7-454d-BE70-C79C570927DA.png` 字节相同：**353,265 B、mtime 15:44:33.0236690、PNG 2560×1438、24bpp RGB**，SHA-256 均为 `5E38F53B7C71CFA94175A9CF00D615F19E7E49C75DB23571E75CA388DE4843BD`（与 `M2-evidence` 的缩写一致）。`manual-user-window-full-ocr.txt` 为 3594 B、mtime 15:44:57；OCR 有识别噪声，**我的判定以直接打开图像为准**。lead 明确说该图是用户选择“我现在补一张完整窗口截图”后在会话中直接贴出的；时间、目录、图像内容与本轮请求相合。这是一张**用户手动提供的**证据，不是我方亲自取窗；在用户已同意手动提供的前提下可接受，不能写成 CUA 已可用或 Tester 亲自截屏。
- **我直接看到的画面**：
  - 这是一张**完整桌面窗口**：顶部有“应用/编辑”菜单和 DeepSeek HARNESS 标识，底部有 Windows 任务栏（时钟 15:44）。不是前一张只有工作台主区的裁剪图。
  - 左侧是 DSH 完整导航：新会话、插件、自动化任务、**“小安派工作台”条目可见且为选中高亮态**、WSL、更多及工作区/会话列表。导轨入口不再只靠推断，图内直接可核对。
  - 工作台面板完整显示：顶部“新建/打开/保存”、工程路径为 `...\Temp\aipi-dsh-m2\desktop-baseline`；左侧“硬件插件”及分类、AiPi-NodeMCU-Hub 等插件卡片；中间画布显示 hub“已接 3 / 6”及雷达 UART1、灯/继电器 UART2、语音 UART3 三色连线；右侧为 AiPi-NodeMCU-Hub 属性；底部“逻辑 **4 条规则**”（baseline 的 `logic.rules` 是 0，这 4 条是界面自动推断的只读规则；截图中的工程路径和 4 个节点与此一致）。
  - 最右侧是**内嵌会话 active 的真实窗口画面**，不是空白 hero：可见本会话关于第二轮差距、整窗截图与验收的长消息、工具执行状态、用户回复“我现在补一张完整窗口截图”（15:44）及输入区/模型区。这说明真实窗口中有消息会话的 `conversation.content`/会话区能渲染，补强了此前只在隔离副本验证过的事实；它也补充了 M1 带入的 `hasTurns` active 分支在真实窗口已有画面。
- **B2 判定改为 PASS**：这张用户直接提供的完整整窗截图同时显示“真实桌面完整窗口 + 左侧导轨入口选中态 + 工作台面板完整渲染 + 右侧内嵌会话”，满足 PLAN 第二轮后仍要求、而上一轮裁剪候选不满足的 B2。这里接受的是**用户主动提供整窗证据**这一计划允许的替代路径，不是把隔离 Web 副本改判为有效。上一轮对 15:35 裁剪图的判断保留：那张仅为主区补充证据；15:44 这张独立地补上了缺口。
- 该截图显示 baseline 恢复后的 4 节点/0 条用户规则状态，与我在第二轮独立读到的真实 Electron 自动保存最后快照一致；不据此重写历史或推断未显示的操作。

### 9.2 B5 的验收条款变更（不是 PASS）

我读了更新后的 `PLAN.md` §5（第 94 行）变更记录，原文要点：

> **B5 验收变更记录（2026-12-15，第二轮之后）**：……需求方在看到完整整窗截图后明确同意“**把 B5 记为未验证、不阻塞 M2 通关**”……因此 B5 此后按“**未验证但非阻塞**”处理：**不得写成 PASS / console 干净 / 无异常**，只能写“未采集，经需求方明确同意列为残余风险”。

另有 lead 本轮转述同一决定。**按需求方对验收条款的明示变更**，B5 不再是我的阻塞项；但必须坚持准确措辞：

- **B5：未采集/未验证，经需求方明确同意列为不阻塞的残余风险。B5 不是 PASS，也不能写“console 干净/无异常/已验证”。**
- 没有任何新的真实 Electron DevTools/console 数据；PLAN 的豁免只免去通关阻塞，不产生正面读数。隔离 smoke/debug 的 `CONSOLE: []`、`logs: []` 仍是过滤型采集，不能替代真实 Electron console，也不能判断真实窗口没有未捕获异常。
- 该变更记录在本轮归档文件中可见；Tester 接受的是这一明确条款，不把它写成“B5 已通过”。

### 9.3 第三轮 B1–B6 最终判定

| 项 | Tester 第三轮判定 | 依据与边界 |
|---|---|---|
| **B1** bundle 含 `aipi-workbench`、enabled/active | **PASS**（维持） | 真实 desktop profile 的 bundle/link/插件行 active 已由 Tester 首轮独立核实；本轮证据未显示卸载或替换，其他 bundle 仍在。 |
| **B2** 真实窗口截图/DOM：导轨入口 + 面板完整渲染 | **PASS（本轮新证据）** | 用户 15:44 直接补发的 2560×1438 完整整窗截图，独立看件确认 DSH 导轨“小安派工作台”选中态、工作台完整渲染、右侧有消息的 active 内嵌会话；原件与归档 SHA-256 一致，用户手动提供已被授权。见 §9.1。 |
| **B3** desktop `workbench_state` 成功返回 | **PASS（限面板可见前提）**（维持） | lead 记录的真实 desktop 面板可见时 state/open 成功往返（4/0 ↔ 5/1）与真实 Electron 自动保存新快照相互印证；我第二轮两次调用仍因面板不显示时不轮询而报无响应，不是反证。本轮没有新调用，不写成“已修复/后台可用”；若面板可见时仍未响应应复开阻塞。 |
| **B4** 会话发送、`.aipi` 保存/打开、串口各有 PASS 或如实未验证 | **PASS（仅 PLAN 字面允许的记账口径）**（维持） | 工具级 `.aipi` 打开/保存有成功返回与 Electron 自动保存旁证；串口宿主工具 Tester 实测成功（COM1+COM9）。**真实窗口内嵌会话新发消息并看回复未验证**（截图只证明已有会话消息能 active 渲染）；**真实窗口原生 `.aipi` 保存/打开对话框未验证**。按 B4 的“或如实记录未验证项”不阻塞，绝不代表这些功能通过。 |
| **B5** console 未捕获异常 | **未验证（未采集）；经需求方明确同意不阻塞，不判 PASS** | PLAN §5 新增条款按需求方原话只允许写“未采集，经需求方明确同意列为残余风险”；没有真实 Electron DevTools console 数据，隔离过滤型日志不算。见 §9.2。 |
| **B6** Reviewer 认可改动范围与证据链 | **PASS（Reviewer 第三轮；已核对）** | `M2-review.md` 已在 15:46 更新为第三轮复审（mtime 晚于 15:44 新截图/PLAN 变更）：`最终 VERDICT（第三轮复审）：PASS`、`VERDICT: PASS（Reviewer）`；它确认 B2 由完整整窗截图满足、B5 按需求方决定为未验证非阻塞、B1/B3/B4 维持限定口径，没有其他返工项。Tester 不代判，此处只是读到 Reviewer 已给出的 PASS。与 Tester 本轮 PASS 合并，按 PLAN §3 双方 PASS 条件已满足。 |

### 9.4 其他核对与遗留的文档/证据卫生

- `M2-evidence.md` 已按上轮意见更正 autosave 重放的累计时间（1.2/3.7/6.2/9.2s）、隔离 Web 日志的过滤型采集说明以及不把超时后的画布状态归因为某次调用已应用；我在第二轮报告的相应更正保留。本轮没有新代码改动，现有 `node scripts/check.mjs` / `node --check` 的既定结果仍适用；Reviewer 的第三轮报告已认可改动范围/证据链。
- **非阻塞文档不一致（应顺手改，不影响本轮 Tester PASS）**：本轮最后核对时，Reviewer 也已在其第三轮报告里指出：`M2-evidence.md` 头部（约第 5–6 行）仍写“B2（完整整窗证据）与 B5……仍阻塞，M2 未通关”“第二轮两者仍 FAIL”；但同一文件 §7 已记录 15:44 整窗证据，PLAN 又记录了 B5 豁免，本报告和 Reviewer 第三轮报告均已 PASS。该处是更新历史时的过期抬头，不是新证据或新冲突；建议实施者收口文档时同步抬头，以免读者误判。Reviewer 的第三轮 PASS 已核对（见 §9.3 B6），不再是第二轮旧结论。
- 前一轮建议归档真实 desktop 工具原始返回文本仍未全部成文件，属证据链薄弱点；不改变本轮 Tester 对已有多侧面证据的判定，Reviewer 可能继续列为文档建议。

### 9.5 未验证 / 残余清单（PASS 必须附）

- [ ] **真实 Electron DevTools console/未捕获异常：未采集、未验证；经需求方明确同意列为不阻塞的残余风险。不得写成 PASS、console 干净或无异常。**
- [ ] 在真实窗口的内嵌会话里**新发一条消息并看到回复**未做。截图只证明本会话已有消息在 active 的内嵌会话区能渲染；不能据此声称“从内嵌会话发送成功”。
- [ ] hero↔active 的真实切换过程、历史会话稳定性与 `hasTurns` 完整回归、真实窗口里 900ms 防抖自动保存在卸载时是否丢未落盘改动，仍未验证；本轮截图只正面看到有消息会话的 active 态和 baseline。
- [ ] 真实窗口的 File System Access/原生 `.aipi` 保存/打开对话框、重启后工程/文件句柄持久化未验证；工具级保存/打开及 Electron 自动保存不等于原生对话框实测。
- [ ] `workbench_state` / `workbench_open_project` 只在面板可见时有成功证据；面板隐藏/切走时无响应是已记录的设计前提，未改代码，不保证后台可用。
- [ ] 串口驱动缺失时的面板“驱动不可用”降级未验证；宿主工具本次枚举 COM1+COM9 仅证明该机 native serialport 可用，未打开/写串口。
- [ ] 仅源码目录本地链接安装，打包 tarball 与干净 profile 属 M3，未由本轮替代。

### 9.6 第三轮最终结论

**Tester 最终 VERDICT：PASS（第三轮；附 §9.5 未验证/残余清单）。** 第二轮两个 Tester 阻塞的处置：B2 因用户直接补发完整整窗截图已满足；B5 因需求方在 PLAN 中明确将“未验证但非阻塞”写入验收变更而不再阻塞（仍为未验证，不是 PASS）。B1、B3、B4 维持既定有限口径；B6 已核对到 Reviewer 15:46 的第三轮 PASS。**Tester 与 Reviewer 第三轮均已 PASS，按 PLAN §3 的双方 PASS 门槛已经满足，lead 可据此把 M2 正式登记通关并更新计划表。** 不得把本轮写成“所有功能已通过”或“真实窗口 console 已验证”；B5 未采集、会话新发消息、原生文件对话框等残余项必须随 PASS 一并公开。

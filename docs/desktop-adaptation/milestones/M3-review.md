# M3 独立评审报告（Reviewer）

- **最终 VERDICT: PASS（修订复审后，2026-12-15 16:14）** — 见文末「6. 修订复审（最终）」。§1–§5 是 15:53 首轮 **CHANGES-REQUESTED** 的历史记录，最终判定以 §6 为准。
- 首轮时间：2026-12-15 15:53（Asia/Shanghai）；复审时间：16:14
- 角色：独立评审者，未参与 M1–M3 实现；未使用 CUA；未改真实 desktop profile、DSH/Electron、运行时代码或实现者证据；仓库内只写本报告。解包 tarball、复跑 smoke 均写在 `%TEMP%`，不属交付物。
- 审查依据：[PLAN.md](../PLAN.md)（§6 C1–C4、§5 B5 需求方验收变更）、[M3-evidence.md](M3-evidence.md)、`evidence/m3/`、当前工作树与 `git diff`、保留的 `%TEMP%\aipi-dsh-m3` 干净安装。

## 0. 首轮结论摘要（历史，最终以 §6 为准）

| 项 | 判定 | 摘要 |
|---|---|---|
| C1 从 tarball 装进干净 profile | **PASS（就 C1 的功能判据）** | tarball 哈希/尺寸/15 文件属实；干净 profile 是 `file:…tgz` 解出的真实目录；独立复测 9 个内置插件、boot 含 client、面板可开、hero/composer 可渲染。**但包内 README 不是最终版（见 B1）**。 |
| C2 README 清掉“必须 fork”并准确 | **FAIL** | 过期门槛本身已清掉；但 README 仍有与现状相反的段落（B2），且发出去的 tarball 里的 README 仍写“13 个都可调用”。 |
| C3 最终真实 desktop profile 回归 | **证据不足，不能单独判通过** | M2 整窗图早于 M3 改动；M3 后真实 desktop 只有“serial_ports 成功、state 超时”的口头记录，未归档原始回执，也没有 M3 后窗口级观察。见 B3 与 §3.5。 |
| C4 docs / 版本 / 清单一致 | **FAIL** | tarball 内 README 与仓库最终 README 不同（B1）；PUBLISH 仍有 0.0.1 等旧例子（非阻塞）；共创指南的 UI 路径与现有客户端不符（B2）。 |

**总体：CHANGES-REQUESTED。** 不是架构/运行时代码问题；主要卡在“可分发产物不是最终文档状态”和“文档收口仍有事实错误 / 过时段落”，外加 C3 缺 M3 后的原始证据。

---

## 1. 阻塞项（必须修复并重新评审）

### B1 [阻塞 · C4/C2] 归档 tarball 与最终工作树不一致；包内 README 仍是被修正前的“13 个可调用”夸大表述

- 归档 [evidence/m3/aipi-workbench-0.0.2.tgz](evidence/m3/aipi-workbench-0.0.2.tgz) 存在且与证据一致：**204,537 B**，SHA-256 `248046A991A9BBC4C3904741B11125943D8CC8234F698D8567F4769C946B8B2B`（我重算一致）；`tar -tzf` 共 15 个文件，与 `npm-pack-list.txt` 一致。
- 我把 tarball 解到 `%TEMP%\aipi-m3-review-extract` 后逐文件对 SHA-256：**14/15 与当前工作树一致；只有 `package/README.md` 不一致**。
  - tarball 内 README：16,664 B，SHA-256 `5C171868…A76EB`，归档 tgz mtime **15:48:07**。
  - 当前工作树 `README.md`：16,971 B，SHA-256 `64DDD349…B2020`，mtime **15:50:04**（在打包之后被改）。
  - 干净 profile 里 `node_modules\aipi-workbench\README.md` 也是 tarball 那份旧 README（哈希相同），即**实际装上的包带着旧文案**。
- 差异就是 README 第 87 行（工作树行号）：旧版写“真实宿主注册**并可调用 13 个** `workbench_*` 工具（含 `workbench_serial_ports` 能返回系统串口）”；最终版才改成“注册 13 个，实际调用成功 9 个，其余 4 个未在桌面实测”。**M3 要收口的那条工具清单夸大，正留在要分发的 tarball 里。**
- 现在对工作树重新跑 `npm pack --dry-run --json`：`entryCount 15`，`size 204599`，shasum `f19cde9f…`（与原归档不同；说明工作树已改、证据里的包已过期）。
- **返工条件**：冻结最终 README/文档后重新 `npm pack` → 用新 tarball 替换 `evidence/m3/` 里的归档 → 更新 M3-evidence 的尺寸/SHA-256/清单 → 用新 tgz 重装到干净 profile 再验（至少逐文件校验安装后的 15 文件与新 tgz 解包结果一致，尤其 README）→ 重跑 smoke 与 HTTP 检查 → 把“安装后 README 与新 tgz / 工作树哈希一致”的读数写进证据。

### B2 [阻塞 · C2/C4] README 与共创指南仍有与当前实现相反的过时表述（文档收口未完成）

以下都在当前工作树里（`npm pack` 会把 README 发布到 npm；`docs/PLUGIN-AUTHORING.md` 正是 M3 新增进 `files` 的文件）：

1. **自相矛盾/夸大**：`README.md:141` 的“**真的能用**：…**内嵌真实会话**”没有收口，而同一份 `README.md:88` 明说“从内嵌会话**新发**一条消息并看到回复未验证（只验证了已有消息的 active 渲染）”。对于只在桌面验证到“渲染”、没验证发消息的会话，列在“真的能用”里是超出证据的。
2. **与 M2 已验证的宿主能力直接矛盾**：`README.md:149` 写“这些都要等宿主半边**接上串口、注册表、校验与仿真**之后才有意义——不要在演示里说成已完成”。但宿主半边已提供 `workbench_serial_ports / workbench_push / workbench_serial_read / workbench_serial_close / workbench_validate / workbench_simulate` 等 13 个工具（`node scripts/check.mjs` 的通过输出逐条列出；M2 evidence 里真实 desktop 的 validate/compile/simulate/serial_ports 都成功过）。这句会让人误以为宿主侧串口/注册表/校验/仿真尚未实现，必须删改。
3. **README 的插件注册 UI 描述已过期**：`README.md:274` 写“**界面**：插件库标题栏的「＋」→ 填名称 / id / 版本 / 分类 / 能力 / 事件 / 参数 / 描述 / 图标 / npm 包名 → **注册**；面板里还能看到「已注册 + 版本」列表、检查更新、删除自装插件”。现有 `lib/client.js:2154-2160` 的“＋ / 添加插件”打开的是**输入来源**的弹窗（`lib/client.js:2694-2747`：输入 npm 包名或 GitHub 地址或本地目录/链接，点「安装」）；没有逐字段注册表单。`checkUpdates`（1797）、`installPlugin`（1839）、`removePlugin`（1857）在 client 里只有定义、无引用；全文也搜不到“检查更新”的界面文案。宿主三条路由（README:279-281）确实存在，但“界面能看到/点这些”的说法不成立，应改成实际交互或明确“仅 API 可用”。
4. **`docs/PLUGIN-AUTHORING.md`（M3 才随包发出）也用了不存在的 UI 路径**：第 56 行“插件库 → ＋ → **从外部来源安装**”里没有这个按钮，实际按钮/弹窗标题是「添加插件」（`lib/client.js:2160`、2697），确认按钮是「安装」（2746）；第 70 行“点「检查更新」”、第 77 行“自装的可随时删除”同样没有当前客户端入口。指南正文是随包交付的文档，按 C4 必须和客户端一致。

**返工条件**：逐句改掉上述过时表述；二选一并写明——按当前 UI 如实描述，或恢复对应 UI（若恢复，属于改运行时代码，需重跑回归与评审）。改完后重新全文检索（“检查更新”“已注册 + 版本”“等宿主半边接上”“真的能用”等）并让 Reviewer 复核。

### B3 [阻塞 · C3] “最终 desktop profile 回归通过”只有 M2 的窗口图与口述的 M3 后调用，没有 M3 后的原始证据/窗口证据

- 用户提供的真实 Electron 整窗图 `evidence/m2/manual-user-window-full-20261215-1544.png` 时间是 **15:44:33**；M3 的文档/元数据改动在 **15:47:44（package.json）–15:50:04（README）** 之后，图不能代表 M3 后的窗口状态（它只是 M2 基线）。
- `M3-evidence.md` §5 说 M3 后 `workbench_serial_ports` 仍成功（1 COM1）、`workbench_state` 因面板不在前台超时；但 `evidence/m3/` 只有 tgz、pack 清单、HTTP 检查、smoke、截图 5 个文件，**没有这两次真实 desktop 调用的原始回执/时间戳**。
- 我在当前真实 desktop 会话独立只读调用：
  - `workbench_serial_ports` → **“串口：2 个”**，`COM1` + `COM9`（说明 M3 后宿主半边仍加载、工具仍能执行串口枚举；端口数与本机测试轮次有关，不是失败）；
  - `workbench_state` → **“读取失败：工作台没有响应：面板可能没打开、或页面已刷新”**（与“面板不可见时不轮询”的设计一致，不是已证实缺陷）。
  - 这只能证明**宿主侧工具存活**；我未用 CUA，也没有 M3 后真实窗口里面板/内嵌会话渲染的观察。
- 有利事实：tarball 的 `index.js`、`lib/client.js` 与当前工作树哈希一致，mtime 分别为 11/5、**14:55:54**（都早于 M2 第三轮 15:44 与 M3 改动），M3 确实未改运行时；desktop profile 是本地 link 安装。因此**回归风险低**，但“低风险”不等于“M3 后已在窗口里验证通过”；PLAN §6 的 C3 原文是“最终在 desktop profile 的回归通过”，不能把 M2 图直接改名成 M3 的回归证据。
- **返工条件（满足其一）**：
  1. 由用户补发 **M3 之后**的真实 Electron 整窗截图（打开工作台、面板完整 + 内嵌会话 active 可见；CUA 仍被拒时沿用 M2 的用户直接提供方式）；或
  2. 需求方**明确接受**替代判据“M2 整窗截图 + M3 未改运行时代码（哈希/mtime 证据）+ M3 后真实 desktop 宿主工具调用成功”，并像 B5 一样在 PLAN 里记为验收口径变更（不由实现者/评审者自行放宽）。
  - 两种情况下都应把 M3 后真实 desktop 的原始调用回执归档到 `evidence/m3/`（`workbench_serial_ports` 的端口清单；`workbench_state` 的超时原文与时间；我这次的结果可作为旁证，但不能替实现者归档）。

---

## 2. 非阻塞项 / 建议一并修

1. **PUBLISH 仍有旧版本例子**：`docs/PUBLISH.md:9-10`、`:81` 的 `aipi-workbench@0.0.1` / `aipi-workbench-0.0.1.tgz`；`:51-53` 的版本表写 `0.4.x` / `0.5.0` / `1.0.0`（与当前 `0.0.2` 脱节）；`:111` “包里只有 `lib/client.js`”措辞已过时（包内还有 assets/docs/locale/icon）；`:29` 说 tarball 验收“见下节”，但下一节写的是 `dsh plugin --profile pkgsmoke add`，未写本次 `pnpm install file:<tgz>` 路径。属复制粘贴误导，不是功能错误。
2. **“桌面插件管理装 .tgz”口径不够精确**：`README.md:65` 给出“本目录绝对路径（或…tgz）”，真实 desktop 实测的只有 `plugin_manager install_bundle` 装**绝对路径**（`application: applied`）；`.tgz` 是在干净 `web` profile 用 pnpm 安装、用同版本隔离 Web 验证。建议补一句“桌面端插件管理装 tgz 未实测；tgz 路径只在干净 web profile 验过”，避免把两种安装方式混为一种已验证。两套证据都要留在正文里。
3. **serialport 的观测警告没写进 README 的已知限制**：`README.md:204` 只说 optionalDependencies、“装不上插件照常启动”。M3 证据里的 `[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: @serialport/bindings-cpp@13.0.0` 是真的，但确实枚举成功；我核对到 `@serialport/bindings-cpp/prebuilds/win32-x64/@serialport+bindings-cpp.node` 存在，是预编译二进制在起作用。M3-evidence 的“即使跳过 build script 仍能枚举，至少本机如此”措辞准确；README 建议补这半句、且不要从“能枚举”推导到“serial 打开/读取/push 已验证”（后三者未在桌面测）。PUBLISH §五.1 的 optionalDependency 风险提示可保留。
4. **`package.json` 的 `scripts.check` 指向未入包的 `scripts/check.mjs`**：`files` 里没有 `scripts/`，安装后的包 `npm run check` 会找不到文件（运行时不依赖它，仓库里 `node scripts/check.mjs` 正常通过）。可从发布包的 scripts 去掉，或把脚本（及依赖）纳入包并说明，或至少写明它只在仓库有用。
5. **无 git 提交可引用**：`git log` 最后一条仍是 `1e1438c`；M1–M3 全在未提交工作树（`git status` 有 README/PUBLISH/package.json/lib/client.js/scripts/check.mjs 修改、`docs/preview.html` 删除及新增目录）。建议最终发版前提交并打 `v0.0.2`（PUBLISH 的 tag 指示目前对应的 tag 尚不存在）。这是流程建议，不阻塞。
6. **没有 `M3-test.md`**：评审时 `milestones/` 只有 M1/M2 的 test/review 与 M3-evidence，尚未见独立 Tester 的 M3 报告；按 PLAN“Tester 与 Reviewer 都 PASS 才通关”，即使本报告修完也还需 Tester 复跑。

---

## 3. 独立核对记录

### 3.1 tarball 属实性、自包含与隐私

- `Get-Item` 204,537 B；`Get-FileHash -Algorithm SHA256` = `248046A991A9BBC4C3904741B11125943D8CC8234F698D8567F4769C946B8B2B`（与证据一致）。
- `tar -tzf` 15 项：LICENSE、lib/client.js、index.js、assets/templates/aipi-plugin/aipi-plugin.json、assets/plugins/builtin.json、locale/en.json、package.json、locale/zh.json、docs/DETAIL.md、docs/DETAIL.zh.md、docs/PLUGIN-AUTHORING.md、README.md、docs/desktop-preview.png、icon.svg、cordis.patch.yml。
- 解包后逐文件 SHA-256 对工作树：除 README 外 14 项全等。即 tarball 的 package.json 已是 0.0.2、description 已诚实、files 已含 PLUGIN-AUTHORING、exports/engines 与 M1 一致。
- 运行时文件没问题：`index.js:126,163` 读 `assets/plugins/builtin.json`（在包内）；顶层只 import `node:fs / node:path / node:os / node:url`，`serialport` 是 `await import('serialport')` 懒加载（`index.js:206-217`），clean 安装里由 optionalDependencies 从 registry 装到。安装后的模块文件里搜不到源码绝对路径（`Seahi` / `项目文档` / `AiPi-Workbench\`），不依赖源目录。
- 隐私：包内**没有** `docs/desktop-adaptation/`，没有带他人工作区/会话名的 M2 窗口截图。唯一图片 `docs/desktop-preview.png`（1600×900、137,206 B）是通用隔离测试界面（默认工作区/未命名工程，无个人会话内容）；`DETAIL.md`/`DETAIL.zh.md` 的 alt 已如实写“隔离测试实例”。此点通过。

### 3.2 干净 profile 是真 tarball 安装、不是 link

- `%TEMP%\aipi-dsh-m3\home\profiles\web\package.json`：dependencies 只有 `"aipi-workbench": "file:D:/Users/Seahi/AppData/Local/Temp/aipi-dsh-m3/aipi-workbench-0.0.2.tgz"`，bundles 为 dsh-base / dsh-web-app / aipi-workbench。
- `pnpm-lock.yaml`：`specifier: file:D:/Users/Seahi/AppData/Local/Temp/aipi-dsh-m3/aipi-workbench-0.0.2.tgz`，`version: file:../../../aipi-workbench-0.0.2.tgz`。
- `node_modules\aipi-workbench`：`LinkType` 空、`Target` 空、Attributes Directory（真实目录）；15 个文件与 tarball 解包内容一致（README 是上述旧版），version 0.0.2，assets/locale/icon/docs 齐。
- 我没有重新从零 `pnpm install`（沿用实现者保留的 `%TEMP%` 目录做只读核对）；C1 的安装成功由保留目录事实支持，不是我新做的二次安装。

### 3.3 干净实例的实时只读复测（端口 3199，仍在监听）

- 从 `%TEMP%\aipi-dsh-m3\cleanweb-stdout.log` 取 token（只读、仅本机）：带 token GET `/` → **200**，len 50,552，**boot 含 `aipi-workbench`**；`GET /aipi-workbench/plugins` → **200**，`ok=True`，**plugins 9**。
- `POST /aipi-workbench/agent/dev {"op":"tool:workbench_serial_ports"}` → **200**，`ok:true`，`summary "串口：2 个"`，端口 `COM1`、`COM9`；与 M3 evidence 的 2 个一致。只枚举，未开串口/未写。
- 复跑 `%TEMP%\aipi-dsh-m3\smoke-cleanweb.mjs`：点左侧「小安派工作台」后 `{wb:true, wbCount:1}`；`chatWrap:true`、`hasComposer:true`、`.aipi-chat-note` 无；`CONSOLE: []`、`EXCEPTIONS: []`。该干净 Web 实例未登录（仍有登录引导层），所以这只证明**面板/hero/composer 能渲染**，不等于发消息已验证。复跑输出写在 `%TEMP%`，未改归档证据。

### 3.4 console 口径核对

- `M3-evidence.md:52` 明确写“采集器只记录 error/warning/关键字 console 和 exception → 均 []；**不等于全量 console 为空**”。smoke 脚本的 `consoleLines` 也确实是带关键字/error/warning 过滤的收集（`smoke-cleanweb.mjs:32-37`），不是全量。README 第 88 行写真实 Electron DevTools Console **未采集、未验证**。**没有发现把过滤型无捕获写成“全量 console 干净”的表述**；这一点合格。复跑时 `CONSOLE: []`/`EXCEPTIONS: []` 同样只应理解为过滤型采集结果。

### 3.5 真实 desktop 侧（见 B3）

- 我独立调用真实 desktop 的 `workbench_serial_ports`（成功，2 口：COM1+COM9）与 `workbench_state`（超时原文）。前者与 M3-evidence 的“仍成功”一致（它写 1 个 COM1，本次 2 个，属测试环境/时段差异，不影响“工具可用”）；后者是面板不可见时的设计返回，不能当成 UI 正常的证据。M3 后没有真实窗口截图，也没有归档的 desktop 调用日志。

### 3.6 脚本与打包复核

- `node scripts/check.mjs` → exit 0：bundle id、导轨名、inject `["slots","uiWorkspace"]`、座位 main/sidebar.panellist、disposer 2、13 个宿主工具、6 条路由、串口帧 129 字节往返、`engine=^0.3.0-rc.2`。通过。
- 当前工作树 `npm pack --dry-run --json`：entryCount 15、size 204,599、unpackedSize 391,446、shasum `f19cde9f4ef6e2ced4078f878ab0deb0d78a2bce`。与归档 tarball 的 204,537 B / sha256 不同 → 再次佐证 B1。
- `docs/PUBLISH.md` diff：engines/files/exports 与 package.json 一致；版本/tag 到 v0.0.2 的主线改了，但 0.0.1 例子的残留见 §2.1。

---

## 4. 残余风险 / 不得写成已验证的项（沿用并确认实现者口径）

- **B5 真实 Electron DevTools Console 未采集**：经需求方明确同意按“未验证、非阻塞”处理，**不是 PASS**；本报告的过滤型 `CONSOLE: []` 只针对隔离 Web smoke，不能替代。
- 从内嵌会话**新发**消息并看到回复未验证；只验证了已有消息的 active 渲染（用户整窗图）与 hero/composer 渲染（隔离 Web）。
- hero↔active 发送后切换、历史会话 `hasTurns`；900ms 自动保存卸载行为；真实窗口原生 `.aipi` 保存/打开对话框（FSA）与**重启后持久化**；串口缺驱动回退——均未验证。
- 真实 desktop 的 `workbench_remove_plugin`、`workbench_push`、`workbench_serial_read`、`workbench_serial_close` 未实测；README 已把“成功调用 9 个”列出（最终版工作树里），是真的，但要确保发出去的包也是这版（B1）。
- 安装证据只有两种：真实 desktop 的本地 `link:`（M2 通过）；干净 `web` profile 的 pnpm `file:tgz`（M3/C1，隔离 Web）。**未验证**：桌面 `plugin_manager` 直接装 `.tgz`、npm registry 安装、其他系统/Node ABI、缺驱动环境。
- `serialport`：本机因预编译 `win32-x64` 二进制在跳过 build script 时仍可枚举；不能说成所有平台都如此。仅“枚举”被验证。
- 工具成功清单（state/add_plugin/set_rules/validate/compile/simulate/save_project/open_project/serial_ports）来自 M2 真实 desktop 证据；M3 未重跑这些工具，我仅复测了 serial_ports；不能把 M2 的真实 desktop 调用引申为“M3 重新全套验证”。

---

## 5. 复审条件（逐条满足后可申请复审）

1. **B1**：最终 README 等冻结 → 重新打包 → 更新归档、尺寸、SHA-256、清单、M3-evidence → 新 tgz 重装干净 profile → 提供“安装后 15 文件与新 tgz 一致（README 哈希同最终版）”的读数 → 重跑 smoke + HTTP 并把输出写入证据。
2. **B2**：改掉 README 的“真的能用/等宿主接上”矛盾与过时的插件 UI 描述；`docs/PLUGIN-AUTHORING.md` 的入口文案改为现有「添加插件」流程，或明确那些功能仅宿主 API 可用；全库 grep 复核。
3. **B3**：二选一——用户补发 M3 后的真实 Electron 整窗截图；或需求方书面接受替代判据并记录在 PLAN；同时把 M3 后真实 desktop 的原始调用回执归档。
4. §2 的非阻塞项能一并清则更好（PUBLISH 版本例子、tgz/桌面口径、serialport 警告、包内 scripts.check、提交/tag）。
5. 修完后重新独立 Tester 复跑并出 `M3-test.md`，Reviewer 再复审；两边 PASS 才可登记 M3 通关。

---

## 6. 修订复审（最终，2026-12-15 16:14）

**最终 VERDICT: PASS。** 实现者针对首轮 B1–B3 的返工我已独立核对；同轮 Tester 的最终报告 [M3-test.md](M3-test.md) §8 也是 PASS。本节是最终判定；上方 §1–§5 保留为首轮历史。本轮只更新本报告；未用 CUA、未改真实 desktop profile、运行时文件或实现者证据。

### 6.1 B1 已关闭：新 tarball 是定稿状态，干净安装与包一致

- `evidence/m3/aipi-workbench-0.0.2.tgz` 已替换：**208,421 B**，SHA-256 `CC66700B332B879581FF3D381A827D2DA31FC8D7CC9303811EA4A93426A00818`（我重算一致），mtime 15:55:25；`tar -tzf` **16 文件**（新增 `scripts/check.mjs`），与更新后的 `npm-pack-list.txt` 一致。
- 解包到 `%TEMP%\aipi-m3-review-extract-v2` 逐文件比对：**16/16 与当前工作树 SHA-256 一致**。README 为 18,404 B、SHA-256 `0D83CF8F55FA8BDA25C8BF814AAD1A71E61D58AA21A30E1F98EE8382BD87226C`，tgz 内 / 工作树 / 已安装三处相同；首轮旧包（204,537 B / `248046A9…`）与旧 README 的“可调用 13 个”已不在归档包内。
- 我用工作树跑 `npm pack --dry-run --json`：size **208421**、entryCount **16**、shasum `35b71ab5a30974dd2e06d3d5ed2e87f98b60d02b` = 归档 tgz 的 SHA-1 → 归档确实对应当前工作树。
- 干净 profile（从空重建后，`node_modules\aipi-workbench` mtime 15:55:30）的 `LinkType`/`Target` 空、真实目录、version 0.0.2；我逐个比较安装目录 **16/16 与归档 tgz 解包一致**，README 哈希为 `0D83…7226C`。包内 `scripts/check.mjs` 存在：`node …\scripts\check.mjs` exit 0，安装目录里 `npm run check` 也通过（13 工具 / 6 路由 / 串口帧 129 字节 / engine `^0.3.0-rc.2`）。
- pnpm 日志与修复相符：先 `[ERR_PNPM_IGNORED_BUILDS] …@serialport/bindings-cpp@13.0.0`，随后在 `pnpm-workspace.yaml` 设 `allowBuilds: '@serialport/bindings-cpp': true` 后重跑 exit 0、`node-gyp-build … Done`（该配置我已在重建的 profile 中核对）。我未重新从空跑一次 pnpm（沿用重建后的目录核对）；日志本身没有 exit-code 字段，exit 码按实现者/Tester 记录采信。
- 新服务 3199 = PID **33140**（15:55:36 启动，不是旧 25604）。我从 `%TEMP%\aipi-dsh-m3\cleanweb-stdout.log` 取 token 实时只读复测：root **200**（len 50552）、boot 含 aipi；`/aipi-workbench/plugins` **200 ok=True count=9**；dev serial_ports **200 ok:true「串口：1 个」(COM1)**。归档 `cleanweb-http-checks.txt` 当时是 2 个（COM1+COM9）——枚举随设备插拔/时段变化，都是 ≥1 成功，不矛盾；只枚举，未开串口/未写。
- 定稿 `smoke-cleanweb.out` 关键行：`rail click …`、`AFTER RAIL: {"wb":true,"wbCount":1}`、`.aipi-chat-note` notes `[]`、`chatWrap:true`、`hasComposer:true`、`CONSOLE: []`、`EXCEPTIONS: []`。**仅过滤型采集**，不等于全量 console 干净。
  - 工具限制说明：本轮我试图再跑 `smoke-cleanweb.mjs` 时，脚本在本机走到 `11-after-continue.png` 后 CDP 调用未返回；我中止了任务并清理了本次启动的浏览器（9404 已释放）。不将此记为产品失败；定稿 smoke 归档内容 + 我首轮对同一脚本的成功复跑 + 本轮实时 HTTP 结果一致。本轮没有拿到我自己的新 smoke 输出。

### 6.2 B2 已关闭：过期段落与虚构 UI 描述已按现有实现改写

- 最终 `README.md:143` 不再把“内嵌真实会话”无条件列入真的能用，改为“内嵌 DSH 会话能渲染（真实窗口整窗截图确认了已有消息的 active 会话能显示；从里面新发消息并收到回复未验证）”。`:151` 已删旧句，改为“宿主半边现在已接上 Agent 工具面（画布/规则读写、工程读写、校验/编译/仿真、串口枚举）；但真机下发协议、可执行运行文件、真实插件行为模型的仿真都还没有做”。
- `README.md:276`、`:263` 按现有单输入「＋ 添加插件」→「安装」描述，明说当前界面没有可用的“检查更新”“删除自装插件”按钮，只后端路由；我复核 `lib/client.js:2154-2160`、`2694-2747` 与 `checkUpdates`/`removePlugin` 仅定义无引用，与文档一致。`docs/PLUGIN-AUTHORING.md:56,70,77` 已同步为「＋ 添加插件」→「安装」，更新/删除只指后端路由。
- `docs/PUBLISH.md`：0.0.1 例子改 0.0.2、版本规范表改从 `0.0.x` / `0.1.0` 起、files 风险条目更新、serialport 构建提示补充；README 写明桌面只实测 `plugin_manager` 装绝对路径，`.tgz` 仅在干净 Web profile 用 pnpm 验证；pnpm 警告 / approve-builds 处理写好（其它平台未验证）。
- 全文检索旧表述：无肯定语气的旧“调用 13”“等宿主接上串口/校验/仿真”“从外部来源安装”“已注册 + 版本”残留；出现的“自有 fork”“检查更新”等都在否定/纠正语境里。13 注册 / 9 成功名单与 M2 证据一致，未扩大。
- 仍余两处**非阻塞**小不一致（与 Tester §8.1(4) / §8.4 独立结论一致，建议发版前顺手修，不挡 C2/C4）：`docs/PUBLISH.md:65` 仍写“直接在桌面端自己的插件管理里安装本目录绝对路径或 `.tgz` 即可（本机 v0.0.2 返回 `application: applied`）”——applied 只实测于绝对路径，而 README 已明说 tgz 未在桌面插件管理单独实测（该文件是内部发布文档，不在 npm 包内，README / 包内文档准确）；`docs/PUBLISH.md:23` 的 files 清单漏列新增 `scripts/check.mjs`。

### 6.3 B3 已关闭 / C3 依据：用户补发了 M3 后的真实整窗截图

- 原件 `%TEMP%\DingtalkPic\B8813EB5-E7DC-445e-9184-ED17887FFE5B.png` 存在：**295,851 B**、mtime **16:10:16**、SHA-256 `27BE09A6C84D62191D81A5463AB94F1FDDD8778E7C8283FAB54F6B51AAE59AEC`；归档 `evidence/m3/manual-user-window-after-m3-20261215-1610.png` 与原件**字节相同**（同尺寸 / 同哈希，我重算一致），2560×1438。归档 OCR 存在。
- 我直接查看归档图（不靠 OCR）：完整 DeepSeek Harness 深色整窗（顶部菜单、完整左导轨）；「小安派工作台」高亮选中；工作台完整渲染——插件库、画布 `AiPi-NodeMCU-Hub` **已接 3/6**、雷达/UART1、灯·继电器/UART2、Ai-WV01-32S 语音/UART3（host + 三插件共 4 节点）、底部 **逻辑 4 条规则** = baseline 的自动推断只读视图；顶部工程路径末尾 **desktop-baseline**（`…\Temp\aipi-dsh-m2\desktop-baseline`）；右侧内嵌会话 **active**，可见本会话消息（含 15:44 / 15:45 / 16:10 及“我现在补一张 M3 后的整窗截图”）与输入区。消息内容与时间证明这是 M3 修订/重打包后的窗口，而非 15:44 的 M2 旧图。
- 图里绿色「底板已连接」是**演示按钮被点过**的状态：`lib/client.js:2106-2118` 的 onClick 只是 setTimeout 后 `setConnected(true)`，不接真机。它不是连接/下发已实现的证据；README 与 M3-evidence 已注明。
- 运行时代码未变：新 tarball 内 `index.js` / `lib/client.js` 与工作树哈希一致，mtime 分别 11/5、14:55:54（早于 M3 修改）；desktop profile 是本地 link 到同一仓库。加上我首轮复审时真实 desktop 调用 `workbench_serial_ports` 成功（2 口 COM1+COM9）、`workbench_state` 超时（面板不可见的设计），宿主侧存活有旁证。**C3 由这张用户提供的 M3 后真实整窗图满足**（不再需要替代口径豁免）。它证明窗口 / 画布 / 已有消息会话渲染；不证明从内嵌会话新发消息成功，也不证明 console 已采集。

### 6.4 修订后 C1–C4 最终判定

| 项 | 判定 | 依据 |
|---|---|---|
| C1 tarball 干净安装 | **PASS** | 208,421 B / `CC6670…0818` / 16 文件；归档 = 工作树 = 重打；干净非 link profile 16/16 一致；新 PID 33140 服务 200 / boot aipi / 9 plugins / serial ok；包内 check 脚本可跑 |
| C2 README 等收口 | **PASS** | 旧 fork 门槛已清、保留 CLI 拒绝事实；`^0.3.0-rc.2`；验证 / 未验证清单与实现一致；工具 13/9；桌面绝对路径 vs tgz 口径写清；PLUGIN-AUTHORING 按真实 UI 修；PUBLISH 主体同步（两处小 nit 非阻塞） |
| C3 最终 desktop profile 回归 | **PASS** | 用户 16:10:16 补发 M3 后真实整窗图（原件 / 归档哈希一致，已看图）；运行时代码未变 + 宿主工具存活旁证 |
| C4 docs / 版本 / 清单一致 | **PASS** | tarball 的 README / 文档 / 源码与工作树一致，version / engines / files / exports / 工具数一致；剩余 PUBLISH 小 nit 见 §6.2，不影响分发物 |

**最终：VERDICT PASS。** 同轮独立 Tester 已 PASS（[M3-test.md](M3-test.md) §8，16:12）；Reviewer（本报告 §6）PASS → 依 PLAN 规则可登记 M3 通关。建议 lead 随后把 M3 记录写进 PLAN §8、提交并打 `v0.0.2` tag（目前 `git log` 仍停在 `1e1438c`，M1–M3 改动未提交；不改变本次内容判定）。

### 6.5 最终残余清单（不得写成已验证 / 通过）

1. **B5：真实 Electron DevTools Console 未采集**——需求方明确同意“未验证、非阻塞”，**不是 PASS**；隔离 Web 的过滤型 smoke `CONSOLE: []` 不能代替。
2. 内嵌会话**新发**消息并看回复未验证（仅整窗图证明已有消息 active 渲染、隔离 Web 证明 hero + composer 渲染）；hero↔active 发送后切换、历史会话 `hasTurns`、900ms 自动保存卸载、真实窗口原生 `.aipi` 保存/打开对话框、重启后持久化、串口缺驱动回退均未验证。
3. 真实 desktop 仍只成功调用过 9 个工具（state / add_plugin / set_rules / validate / compile / simulate / save_project / open_project / serial_ports）；`remove_plugin`、`push`、`serial_read`、`serial_close` 未在桌面实测。M3 未重跑全套 13 个工具；不能写“全套复测”。
4. 工具栏「连接设备 / 下发到设备」仍是演示；截图里的「底板已连接」只是演示按钮状态，非真机连接；不生成可执行逻辑文件。
5. 安装证据：真实 desktop 只有本地 `link:` + `plugin_manager` 装绝对路径（M2）；tarball 只在干净 `web` profile 用 pnpm（win32-x64、pnpm 11、已 allowBuilds）安装验证。**未验证**：桌面 `plugin_manager` 直接装 `.tgz`（含构建审批）、npm registry / 市场安装、其它平台/架构的 serialport prebuild / 编译、缺驱动环境。
6. 非阻塞文档 nit：`docs/PUBLISH.md:65` 的 `.tgz` / applied 并列措辞、`:23` files 清单漏 `scripts/check.mjs`（建议发版前改）；PLAN §8 的 M3 通关记录、git 提交与 tag 尚待 lead 收尾。

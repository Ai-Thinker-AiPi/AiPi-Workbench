# M3 · 独立测试报告（可分发产物与文档收口）

- **最终 VERDICT: PASS（修订复审后；见 §8。§1–§7 是 15:50–15:55 首轮 FAIL 的历史记录，最终判定以 §8 为准）**
- 测试者：`m3-tester`（未参与实现的独立 Tester；本报告是本次唯一写入仓库的文件）
- 首轮测试时间：2026-12-15 15:50–15:55；修订复审：2026-12-15 16:10–16:13（Asia/Shanghai）
- 仓库：`D:\Users\Seahi\Desktop\项目文档\下一代开源硬件\AiPi-Workbench`（工作树 `1e1438c` + 未提交改动）
- 依据：`docs/desktop-adaptation/PLAN.md` §3、§6（C1–C4）；`milestones/M3-evidence.md`；`evidence/m3/`
- 限制：按要求**没有使用 CUA**，没有改 `desktop` profile、没有改实现者生成的 `%TEMP%\aipi-dsh-m3` 或其中的干净 profile、没有重跑 `pnpm install`、没有打开串口或写数据。独立重跑的脚本、截图和新打的 tarball 只写在我自己的临时目录 `%TEMP%\aipi-dsh-m3-tester`。

## 1. 结论与 C1–C4

| 项 | 判定 | 摘要 |
|---|---|---|
| **C1** 从 tarball 干净安装并运行 | **PASS（安装/运行功能面）** | 归档 tarball 大小/哈希与声明一致，15 个文件齐全；干净 profile 的 `node_modules\aipi-workbench` 是真实目录、非 symlink，version 0.0.2，含 `docs/PLUGIN-AUTHORING.md`；当前活着的 3199 实例 boot 含 `aipi-workbench/client.js` 且脚本 200，`/aipi-workbench/plugins` 为 `ok:true, 9`，dev `workbench_serial_ports` 成功返回 1 个口 `COM1`；重跑无头 smoke，`.aipi-wb` 唯一、内嵌 `conversation.content` 有 hero/composer，过滤型 console/exception 采集均为 `[]`。**注意：归档包内 README 是旧版，见 C2 的阻塞项。** |
| **C2** README 等文档收口 | **FAIL（发布物）；当前工作树文本 PASS** | 当前工作树 README 已删除“必须自有 fork”的过期门槛，保留 CLI 拒管事实，写清 `^0.3.0-rc.2`/安装路径/已验证与未验证；**9 个实际成功工具的名单与 M2 证据/真实桌面会话日志一致，未扩大**。`package.json.description` 已改为演示/不生成可执行逻辑文件，工作树 README 的未验证清单也诚实。**但是用户实际拿到的归档 tarball（及干净 profile 内）仍是打包前的旧 README，声称“可调用 13 个 workbench_* 工具”，与“只成功 9 个、其余 4 个未实测”的证据矛盾；当前仓库重新打出的包也不是归档的那个包。** 另有 `docs/PUBLISH.md` 残留 `0.0.1` 示例的非阻塞版本文案。 |
| **C3** 最终在 desktop profile 回归通过 | **PASS（限定：沿用 M2 第三轮真实整窗证据，不是 M3 新拍窗口）** | M2 第三轮 Tester/Reviewer PASS；15:44 真实 Electron 整窗图归档在、mtime 15:44:33、2560×1438、353265B、SHA-256 与记录一致。`index.js`（mtime 2026-11-05）与 `lib/client.js`（mtime 14:55:54）都早于该图，M3 未改运行时代码。我另外**只读解码真实 desktop 会话日志**：M3 之后的 15:49:59 `workbench_serial_ports` 实际成功返回“串口：1 个”+`COM1`；15:49:08→15:49:20 与 15:49:43→15:49:55 的两次 `workbench_state` 返回“没有响应”，按 M2 已接受的“面板可见才轮询、隐藏不轮询”设计前提处理。没有新截图/新 console 取证。 |
| **C4** Reviewer 审阅 docs/版本/清单一致 | **未判定（属于 Reviewer，不是 Tester）** | 截至本报告完成时 `M3-review.md` 仍未出现，不代签。本报告把发现的规格出入列在 §3.3、§5，供 Reviewer 使用。 |

**总判定：FAIL。** C1 的安装与运行面通过、C3 在限定的证据链下通过、当前工作树文档主体也合格；但 M3 的交付物是分发的 tarball，归档 tarball 内 README 的验证声明比证据更大，且归档包不是由最终文档状态打出的。按 PLAN“诚实、不得扩大已验证范围”的要求，这一项在修复并重新打包复测前阻塞通关。C4 仍待 Reviewer，双方都 PASS 才可通关。

---

## 2. C1 · tarball、干净 profile 与独立运行

### 2.1 归档一致性、清单、与当前工作树的差异

实测（`docs/desktop-adaptation/milestones/evidence/m3/` 下的归档与 `%TEMP%\aipi-dsh-m3` 下产物）：

```text
归档 tgz ：204,537 B；SHA-256 248046A991A9BBC4C3904741B11125943D8CC8234F698D8567F4769C946B8B2B
临时 tgz ：204,537 B；同一 SHA-256（字节相同）
tar -tzf ：15 个 package/… 文件
解包到自己的临时目录后：15 个文件
```

15 个文件：`LICENSE`、`README.md`、`package.json`、`index.js`、`lib/client.js`、`cordis.patch.yml`、`icon.svg`、`locale/en.json`、`locale/zh.json`、`assets/plugins/builtin.json`、`assets/templates/aipi-plugin/aipi-plugin.json`、`docs/DETAIL.md`、`docs/DETAIL.zh.md`、`docs/desktop-preview.png`、`docs/PLUGIN-AUTHORING.md`。与 `evidence/m3/npm-pack-list.txt` 的 15 项一致；无 `docs/desktop-adaptation/` 内部证据或窗口截图。

逐文件 SHA-256 对比（**归档解包内容 vs 当前工作树**）：14/15 相同（`package.json`、`index.js`、`lib/client.js`、locale/icon、详情、模板、预览图、README 以外的文档等都一致）；**唯一不同是 `README.md`**：

```text
当前工作树 README.md：16,971 B  mtime 15:50:04  SHA-256 64DDD349E1197784BF1E4F2E2A93381281EE908D0598432B582935EE1FCB2020
归档/已安装 README.md：16,664 B  mtime 15:48:16  SHA-256 5C1718684259D3F7F51CA5B81BA8AF368E73F91627738E17715D81AF773A76EB
```

归档内容与干净 profile 的已安装文件 15 个逐个哈希全部相同——安装的是归档那份，不是工作树最终那份。详见 §6 的阻塞项。

### 2.2 干净 profile 不是 link

只读检查 `%TEMP%\aipi-dsh-m3\home\profiles\web`（没有执行 pnpm install，以免改它）：

```text
package.json dependency:
  "aipi-workbench": "file:D:/Users/Seahi/AppData/Local/Temp/aipi-dsh-m3/aipi-workbench-0.0.2.tgz"
dsh.profile.bundles: ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "aipi-workbench"]
pnpm-lock.yaml importer aipi-workbench:
  specifier: file:D:/Users/Seahi/AppData/Local/Temp/aipi-dsh-m3/aipi-workbench-0.0.2.tgz
  version: file:../../../aipi-workbench-0.0.2.tgz
node_modules\aipi-workbench:
  LinkType=''  Target=''  ReparsePoint=False  Attributes=Directory
  package.json.version = 0.0.2
  node_modules\aipi-workbench\docs\PLUGIN-AUTHORING.md 存在（3,655 B）
  递归共 15 个文件，均有 assets/docs/lib/locale 等
```

pnpm 元数据独立印证了安装脚本警告：`.modules.yaml` 的 `ignoredBuilds` 含 `"@serialport/bindings-cpp@13.0.0"`。实现者称 `pnpm install` 输出 `Packages: +22`、exit 0；我未重跑该安装，不把它冒充我的实测。`.package-map.json` 的 `packages` 键有 23 个（含根 `.`），与约 22 个依赖包的量级相容；具体 +22 数字引用实现者记录。`node_modules\aipi-workbench` 的 `LinkType/Target` 为空已足以确认非 link。

### 2.3 3199 实例仍在；我独立请求（不打印 token）

进程：PID 25604，`DeepSeek Harness.exe`，创建于 15:48:36，命令行是同一份 0.3.0-rc.2 的 `resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\lib\bin.js web --host 127.0.0.1 --port 3199 --no-open`；`127.0.0.1:3199` 在听。**我没有停它。** 不带 token 的 `/` 是 401；从实现者的 `cleanweb-stdout.log` 取 token，只在我自己的 Node 进程中用它换取会话 cookie，不把 token 写进任何输出或本报告。

独立请求结果：

```text
TOKEN_GET status 303 location ./
ROOT status 200 bytes 50552 boot_has_aipi true boot_has_client_js true
boot.release.version = 0.3.0-rc.2  commit = 7196f87  entries = 95
AIPI_ENTRY = {"id":"aipi-workbench","url":"plugins/??aipi-workbench/client.js&rev=5af67dd0d472","rev":"5af67dd0d472","immediately":true}
CLIENT status 200 content-type text/javascript; charset=utf-8 bytes 184478
containsModuleLoader true containsId true
PLUGINS status 200 ct application/json; charset=utf-8 ok true count 9
ids = aipi-hub, axk-radar, axk-temp, axk-light, axk-relay4, axk-screen, axk-servo, axk-motor, axk-wv01-32s
SERIAL_DEV status 200 body {"ok":true,"data":{"summary":"串口：1 个","json":"{\"ports\":[{\"path\":\"COM1\",...
```

`workbench_serial_ports` 的 dev 路由返回 `ok:true`、summary “串口：1 个”、端口 `COM1`（friendlyName 通信端口 (COM1)），不是错误。归档的 `evidence/m3/cleanweb-http-checks.txt` 当时记的是“串口：2 个”（`COM1+COM9`）；同一台机短时内端口枚举数量会变，实现者与 Tester 之前都见过 1/2 个，这是环境动态，不判缺陷，也不影响 `ok:true/error为空` 的结论。我没有打开或写串口。

### 2.4 无头 smoke：我自己重跑

没有改实现者的 `%TEMP%\aipi-dsh-m3\smoke-cleanweb.mjs` 或其输出；把脚本复制到 `%TEMP%\aipi-dsh-m3-tester\smoke-tester.mjs`，仅把输出目录常量指向我的临时目录（并复制一份日志用来取 token），用独立的 headless Chrome + CDP 端口 9404 跑，exit 0。摘要（完整输出 `%TEMP%\aipi-dsh-m3-tester\smoke-tester.out`、截图 `...\12-after-rail.png`）：

```text
URL: http://127.0.0.1:3199/
click 继续 => none
click Continue => none
rail click => {"cls":"wtg9ga_panelRow","x":11,"y":190,"w":258,"h":32}
AFTER RAIL: {"wb":true,"wbCount":1}
CHAT INSPECT: {"notes":[],"factories":["conversation.content","directory.browser","directory.browser.native"], ...,
  "chatWrap":true,"hasComposer":true,"wbLen":719, ...,
  tail 含 "逻辑\n4 条规则" 以及节点 "AiPi-NodeMCU-Hub / 雷达模组 / 灯 / 继电器 / Ai-WV01-32S 语音"}
MAIN anchors: []
CONSOLE: []
EXCEPTIONS: []
```

我的首屏截图里没有出现实现者当时的“继续”按钮，而是隔离 Web 新会话的“开始使用 / 登录 DeepSeek 账号，或添加 API Key”提示（这是未登录的隔离实例，不是真实 Electron，也不是功能报错）；`.aipi-wb` 与右侧嵌入会话 DOM 在提示层下仍可读，截图能见左导轨「小安派工作台」选中、硬件库/画布/属性/逻辑区、右侧 hero/composer。此重跑**不能**证明真实 Electron 窗口的登录、发送消息或 console；它只重复验证隔离 Web 的包加载/渲染。

归档自己的 `evidence/m3/smoke-cleanweb.out` 记录 `.aipi-wb` 唯一、`conversation.content` factory、`chatWrap:true`、`hasComposer:true`、`notes:[]`、4 条规则尾部、`CONSOLE: []`、`EXCEPTIONS: []`，与实现者说明一致。

**console 口径（必须保持）**：脚本只记录匹配 `/aipi|workbench|error|warn|Cannot|undefined|Slot|slot/i` 的 `Runtime.consoleAPICalled`（或 type 为 error/warning）、`Log.entryAdded` 的 error/warning，以及 `Runtime.exceptionThrown`。所以只能说“**过滤型采集到的 error/warning/关键字 console 与 exception 为空**”，**绝不能说全量 console 干净或真实 Electron console 已验证**。真实 Electron 的 B5 仍是未采集/未验证、按既有需求方变更非阻塞。

`node scripts/check.mjs` exit 0（输出含 `engine=^0.3.0-rc.2` 等；其 “files 8 项” 是脚本 `mustShip` 的检查项数，不是 tarball 文件数）。

---

## 3. C2 · 工作树文档核对

### 3.1 当前工作树 README / description（PASS）

- `README.md` §怎么装进 DSH / 桌面端：写明桌面端 0.3.0-rc.2 通过桌面端自己的插件管理（`plugin_manager`）装本目录绝对路径或 `.tgz`；明确“不要再按旧做法做自有 fork 打包”；同时保留事实“命令行 `dsh plugin --profile desktop` 仍被拒，profile 由 Electron 独占”——这是限制说明，不是过期门槛。当前文本里 `fork` 只出现在被否定的旧做法中。
- 支持范围 `/engines.dsh = "^0.3.0-rc.2"` 写在安装段落与 package manifest。
- 适配状态有“已验证（真实 desktop profile）”与“未验证、不要当成已通过”两段；明确工具栏「连接设备 / 下发到设备」是交互演示动画、**尚不生成可执行逻辑文件**（`.aipi` 是工程文件，`workbench_compile` 的 JSON DSL 不是执行器运行文件）。
- `package.json` 第 4 行 description 改为“……连接设备/下发目前是交互演示，尚不生成可执行逻辑文件”，不再宣称生成逻辑并下发。
- 当前工作树 README 第 87 行把桌面实测范围收紧为：“真实宿主注册了 13 个 `workbench_*` 工具，实际调用成功的是 `workbench_state`、`workbench_add_plugin`、`workbench_set_rules`、`workbench_validate`、`workbench_compile`、`workbench_simulate`、`workbench_save_project`、`workbench_open_project`、`workbench_serial_ports`（其余 `workbench_remove_plugin`、`workbench_push`、`workbench_serial_read`、`workbench_serial_close` 未在桌面实测）”。

**名单与证据核对：没有扩大。** `M2-evidence.md` 第 24–33 行及 §7 记录这 9 个都有真实桌面成功返回（其中 `open_project` 第一轮失败、第二轮恢复 baseline 的往返成功），四个未列的工具没有真实桌面成功记录。我另只读解码了本机真实 desktop 会话 `session-69e6df15-7297-49a2-8365-b351caa16cba` 的 `tool/call` / `tool/result`：实际出现的 `workbench_*` 具名调用与成功结果也只覆盖这 9 种，`workbench_remove_plugin` / `workbench_push` / `workbench_serial_read` / `workbench_serial_close` 未出现成功调用。故“注册 13、实际成功 9、另 4 个未实测”的**当前工作树**口径与证据一致。

### 3.2 docs/PUBLISH.md（主体同步，但有非阻塞版本残留）

- 已同步 `engines.dsh ^0.3.0-rc.2`（第 22 行）、`files` 清单含 `docs/PLUGIN-AUTHORING.md` 等（第 23–24 行）、打包说明与 v0.0.2 记录、桌面端用桌面端自己插件管理装绝对路径或 `.tgz` 且 CLI desktop 会拒（第 65 行）。桌面注意项与主 README 基本一致。
- **非阻塞版本文案残留**：第 9 行 `aipi-workbench@0.0.1`、第 10 行 `…-0.0.1.tgz`、第 81 行 `dsh plugin … add …aipi-workbench-0.0.1.tgz` 仍是旧版本（当前 0.0.2）。不影响本次 C2 的核心门槛，但作为 M3 发布文档收口应顺手统一。

### 3.3 但实际 tarball 里的 README 仍是旧版（阻塞）

`evidence/m3/aipi-workbench-0.0.2.tgz` 内 `package/README.md`（16,664 B）第 87 行仍是：

> 已验证（真实 desktop profile）：插件管理装入并启用（`applied`）；真实宿主注册**并可调用 13 个** `workbench_*` 工具（含 `workbench_serial_ports` 能返回系统串口）；……

这句话把 13 个都放进“已验证/可调用”的肯定范围内，而工作树 README 已改成“注册 13、实际成功 9、另 4 个未在桌面实测”。按 §3.1 的 M2 证据与真实桌面会话日志，另有 4 个没有在桌面实测；归档包内的说法**扩大了验证范围，与证据不一致**。

时间线/原因旁证（只读 stat）：

```text
package.json mtime  15:47:44
归档 tgz mtime      15:48:07（tmp 产物）
已安装 README mtime 15:48:16（来自该 tgz）
当前 README mtime   15:50:04  ← 最终纠正“9 个成功”的编辑发生在打包之后
M3-evidence.md mtime 15:49:37
```

即实现者在 15:48 打 tarball 后，15:50 又改了 README 的验证声明，但没有重打 tarball/重装/重验。归档的哈希/尺寸 204,537B/248046…8B2B 是真实且自洽的，但那只证明“旧包和记录一致”，不证明“最终文档状态的包被验证”。

**我实际从当前工作树重打了一份到我自己的临时目录（未覆盖任何归档）：**

```text
npm pack --pack-destination %TEMP%\aipi-dsh-m3-tester\pack-current --json
exit 0
新 tgz：204,599 B（204599）
SHA-256：444ACA0702C1B296F5181F0E24486496AEC55F3555BA4F7681415718B064A999
npm pack --dry-run --json：同样 size 204599、shasum f19cde9f4ef6e2ced4078f878ab0deb0d78a2bce
新 tgz 内 README 已是“实际调用成功的是 …”的纠正版（16,971 B）
```

新包大小/SHA 与归档不同（只差 README 这一个文件，压缩后 62 B 差）；这也直接说明**归档 tgz 无法从当前最终仓库状态重现**。C1 的干净 profile 装的是旧包；是否只是 README 不同、运行时文件是否相同，见 §2.1（运行时文件哈希确实相同），但分发物本身和最终文档不一致。

---

## 4. C3 · 真实 desktop profile 回归判断

### 4.1 采纳的证据

1. **M2 第三轮 PASS 仍有效**：`M2-test.md` §9 第三轮 Tester PASS、`M2-review.md` 第三轮 Reviewer PASS。归档图 `milestones/evidence/m2/manual-user-window-full-20261215-1544.png` 存在；我打开查看并独立算哈希：2560×1438、353,265 B、mtime 15:44:33、SHA-256 `5E38F53B7C71CFA94175A9CF00D615F19E7E49C75DB23571E75CA388DE4843BD`。画面是完整 Electron 窗口，左导轨「小安派工作台」高亮，工作台基线画布/插件库/属性/逻辑 4 条只读推断规则与右侧内嵌会话 active 可见。它是用户手动提供的窗口证据，不是 M3 Tester 取的。
2. **M3 没改运行时代码**：`index.js` mtime 2026-11-05 11:27:38、`lib/client.js` mtime 2026-12-15 14:55:54，二者都早于 15:44 的整窗图；打包/安装的 `index.js`（38,636 B）与 `lib/client.js`（184,407 B）哈希与仓库一致。`package.json` 在 15:47:44 改的是 `description`/`files` 元数据（版本、engines、exports、dsh 配置仍沿用 M1）；不是运行时逻辑，也不影响已 link 安装的模块加载。注意工作树未提交、没有已提交的 M2 快照可直接 `git diff` 出“M2→M3”边界；此判断依据 mtime、变更记录和文件哈希一致，不能冒充独立快照 diff。
3. **M3 后真实桌面工具确实仍被路由（我从已有会话日志只读复核，未自行调用）**：解压/解码本机会话日志 `%DSH_HOME%\sessions\--D-Users-Seahi-Desktop-…\session-69e6df15-7297-49a2-8365-b351caa16cba\session.v4.jsonl.zstd`（多帧 zstd 只读解码，未写回），提取 `tool/call` 与配对的 `tool/result`：

```text
2026-12-15 15:49:08 seq1877 workbench_state → 15:49:20 seq1878 isError=false
  “读取失败：工作台没有响应：面板可能没打开、或页面已刷新”
2026-12-15 15:49:43 seq1906 workbench_state → 15:49:55 seq1907 isError=false
  “读取失败：工作台没有响应：面板可能没打开、或页面已刷新”
2026-12-15 15:49:59 seq1911 workbench_serial_ports → 15:49:59 seq1912 isError=false
  “串口：1 个”  {"ports":[{"path":"COM1", … "friendlyName":"通信端口 (COM1)"}]}
```

这与委托消息里 lead 的转述一致：M3 后的真实 desktop 会话里 `workbench_serial_ports` 是成功返回一个 `COM1`，`workbench_state` 两次是“没有响应”。这是对已有会话记录的旁证，不等同于我当场调用真实 desktop 工具，也不等同于新窗口截图。

另外只读看真实 desktop profile（没有改）：`D:\Users\Seahi\.dsh\profiles\desktop\package.json` 的 bundles 仍包含 `aipi-workbench`，dependencies 是 `link:D:/Users/Seahi/Desktop/项目文档/下一代开源硬件/AiPi-Workbench`；`profiles\desktop\node_modules\aipi-workbench` 仍是指向仓库的 SymbolicLink（这是 desktop 的既有 M2 link 安装，不是 M3 干净验证的安装）。

### 4.2 判断

**C3 在限定口径下算通过**：

- M2 的第三轮真实窗口 PASS 已覆盖面板、内嵌会话 active、画布/规则 baseline 等真实 Electron 行为；M3 自那之后只改文档/包元数据，运行时代码文件没有变化，整窗截图与 M2 PASS 的效力不被 M3 的文档变更推翻。
- M3 后真实 desktop 宿主仍收到并执行了 `workbench_serial_ports`，返回 `COM1`，说明宿主半边/工具注册没有被包描述/文档改动破坏。
- `workbench_state` 的两次“没有响应”不是本次新缺陷：M2 第三轮明确接受“面板可见才轮询、面板隐藏/切走不轮询”，并已把“面板可见时成功、隐藏时不轮询”写进 PLAN 和 README。实现者说当时面板不在前台；仅靠工具返回不能独立证明窗口每一秒的状态，但结合 M2 已接受的设计前提和同期 `serial_ports` 成功，不足以反证 C3。
- **没有 M3 新拍的真实窗口图，也没有 M3 新采集的真实 Electron console**；我不把它们写成已经做过。若要按更严的“M3 必须重新做整窗回归”解释，则额外需要新的用户/授权窗口证据（CUA 仍被拒，不能自己取）；但按 PLAN C3 原文和本次变更范围，我认为不需要因此把 C3 判 FAIL，也不把 M3 说成“重新验证了所有桌面功能”。

---

## 5. 阻塞与非阻塞问题

### 5.1 阻塞（1 项）

**B-M3-1 · 归档 tarball/干净 profile 内的 README 过期，并把桌面已验证工具说成 13 个。**

- 相关坐标：`evidence/m3/aipi-workbench-0.0.2.tgz` → `package/README.md` 第 87 行；干净 profile `%TEMP%\aipi-dsh-m3\home\profiles\web\node_modules\aipi-workbench\README.md`（与归档逐字节相同）。
- 事实：包内 README 16,664 B/SHA-256 `5C1718…` 仍写“注册并可调用 13 个”；最终工作树 README 16,971 B/SHA-256 `64DDD3…` 已纠正为“注册 13，实际成功 9，其余 4 未实测”；归档 tgz SHA-256 `248046…` 是 15:48:07 的旧产物，15:50:04 的最终 README 未进包。当前重打得到 204,599 B/SHA-256 `444ACA07…`，不是归档。
- 为什么阻塞：M3 的交付物就是可分发 tarball + 收口文档。分发物内的 README 对用户宣称的验证范围大于证据，正是本轮明确要求核对且不得扩大的声明；同时它使“归档包经过干净安装验证”的证据不再对应最终文档状态。M3 的 DoD 要求诚实说明已验证/未验证，不能带旧声明通关。
- 需要的最小修复路径：
  1. 保留当前工作树 README 的准确 9/4 声明（PUBLISH 顺带修旧版本示例），在 README 最终定稿后重新 `npm pack`；确认新包的 README 是 16,971B/纠正版，更新 `evidence/m3/` 的 tarball、`npm-pack-list.txt`、字节数、SHA-256 和 M3-evidence 里的声明。
  2. 用新 tarball 在**新的/可验证更新的**干净非 link profile 重新安装（不要动 `desktop`；不要让旧 lockfile 继续指向旧内容）。重新核对 npm 包的 boot/plugins 9/面板与嵌入会话 smoke，并把新输出归档；如果运行时代码哈希与旧包相同，可以说明无需重做 M2 真实窗口，但“最终包”的干净安装 smoke 和哈希必须对应新包。
  3. 复测确认后由 Reviewer 重新看 C4。

### 5.2 非阻塞（记录但不单独挡通关）

1. `docs/PUBLISH.md` 第 9、10、81 行仍有 `0.0.1` 示例，和 v0.0.2 不同步；建议随本次重打包一起修。
2. `README.md` 第 86 行“适配共三轮测试/评审，最终 Tester PASS、Reviewer PASS”容易读成整个适配（含 M3）已 PASS；实际上那是 M2 第三轮的历史结果，M3 仍待 Tester/Reviewer。建议写明“M2 第三轮”或移出验证声明，避免在 M3 未通过时显得抢跑。
3. `M3-evidence.md` 头部写“约 15:50–16:00”，而该文件 mtime 是 15:49:37、M3 后真实串口记录在 15:49:59；只是时间区间提前/粗糙，不影响实质证据。建议改为实际区间。
4. 串口枚举数量在不同时点/实例是 1 或 2（归档 clean 实例 2：COM1+COM9；我独立 dev 探针 1：COM1；实现者真实 desktop 15:49 也是 1）。这是环境端口动态，按任务说明不判缺陷；但报告/文档引用时应带时点，不要写成固定值。
5. pnpm 忽略 `@serialport/bindings-cpp@13.0.0` 构建脚本的警告仍在 `.modules.yaml` 中（已独立确认）。本次该机器上 `serialport` 仍能枚举串口，所以不阻塞；但这是平台/ABI 相关的可选依赖风险，其他机器缺驱动/构建失败时的回退仍未验证，不能宣称所有环境都能枚举。由于我没重跑 pnpm install，+22 packages/exit 0 以及“首次安装全过程”依赖实现者记录和已有目录，不是我的全新安装复现。

---

## 6. 未验证清单（不得在汇报里写成通过）

- 真实 Electron DevTools Console 未采集（B5，按需求方在 PLAN 中的明确变更：未验证、非阻塞；不是 PASS/不是“console 干净”）。只有隔离 Web headless 的过滤型采集为空。
- M3 没有新的真实整窗截图；C3 沿用 M2 第三轮 15:44 用户手动提供的图，不能写成“M3 重新拍了窗口/重新全量实装了 desktop”。
- M3 后真实 desktop 桌面会话的 `workbench_state` 两次均“没有响应”，未取得画布状态；仅按既有设计前提解释为面板不在前台，未在 M3 时点重新打开面板并确认可见时成功。
- 从内嵌会话新发消息并看回复、hero↔active 发送后切换/历史会话 `hasTurns`、900ms 自动保存卸载行为、真实窗口原生 `.aipi` 保存/打开文件对话框、重启后持久化——仍是 M2 留下的未验证项，本轮没有新增证据。
- 真实 desktop 上 `workbench_remove_plugin`、`workbench_push`、`workbench_serial_read`、`workbench_serial_close` 未实测（13 注册里只成功 9 的其余 4 个）；未打开串口/写数据；未验证真实下发展示之外的逻辑执行文件——本来就没有可执行逻辑文件，工具栏连接/下发仍是演示动画。
- 串口缺驱动/ABI 不匹配时的降级回退未验证；我们未重跑 pnpm install，未验证所有机器干净安装都会如本机绕过 ignored build 警告。
- 没有进行 npm registry 发布/真实市场安装验证（M3 范围是本地 tarball 干净 profile；PUBLISH 里 registry 路径不等于本次实测）。
- C4 的独立 Reviewer 结论尚未产出；本 Tester 不代判代码/规格 review，不给 C4 PASS。

---

## 7. 复现命令/证据索引（摘要）

- 归档复核：`Get-FileHash …\evidence\m3\aipi-workbench-0.0.2.tgz -Algorithm SHA256`；`tar -tzf` → 15 项；`tar -xzf` 到自己的临时目录，逐文件 SHA-256 对工作树和已安装目录。
- 干净 profile 只读：`Get-Item …\node_modules\aipi-workbench`（LinkType/Target/ReparsePoint）；`Get-Content …\package.json`、`pnpm-lock.yaml`、`.modules.yaml`、`.package-map.json`。
- 活实例：Node v22.22.3 的 `fetch`，GET `/?token=` 换 cookie；GET `/` 解析 `globalThis["__DSH_BOOT__"]` 找 `aipi-workbench` entry 并 fetch 其 `plugins/??…client.js&rev=…`；GET `/aipi-workbench/plugins`；POST `/aipi-workbench/agent/dev` body `{"op":"tool:workbench_serial_ports"}`（不带 token 输出）。
- 我自己的 smoke：`%TEMP%\aipi-dsh-m3-tester\smoke-tester.out`、`12-after-rail.png`（同目录还有我复制/改 OUT 常量的 `smoke-tester.mjs`、复制出的只读日志）。原件：`evidence/m3/smoke-cleanweb.out`、`evidence/m3/cleanweb-http-checks.txt`、`evidence/m3/cleanweb-panel.png`。
- 我的重打（仅临时）：`%TEMP%\aipi-dsh-m3-tester\pack-current\aipi-workbench-0.0.2.tgz`（204,599B，SHA-256 `444ACA07…`），`pack.out`；**没有覆盖归档**。
- C3：`evidence/m2/manual-user-window-full-20261215-1544.png`（mtime 15:44:33，353,265B，SHA-256 `5E38F53B…43BD`）；`M2-test.md` §9、`M2-review.md` 第三轮；`index.js`/`lib/client.js` mtime；只读解码的 desktop 会话 `session-69e6df15-7297-49a2-8365-b351caa16cba` 的 15:49:59 seq1911/1912 等（只读，不写回）。
- 我已写的文件只有本报告：`docs/desktop-adaptation/milestones/M3-test.md`。

---

## 8. 修订复审（2026-12-15 16:10–16:13，最终判定）

**Tester 最终 VERDICT：PASS（附残余清单）。** 首轮唯一阻塞 **B-M3-1**（归档 tarball 内的 README 是旧版、把实际成功 9 个工具说成 13 个可调用，且归档包不是最终文档状态）**已关闭**：定稿之后重打的包、归档、当前工作树、干净 profile 安装副本逐文件一致，且我现在重打可复现同一 SHA-256。C1、C2 的验收门槛、C3 均成立；C4 仍待 Reviewer 独立结论。§1–§7 保留首轮 FAIL 的原始记录，作为历史，任何冲突处以本节为准。

### 8.1 首轮阻塞的关闭证据

#### (1) 新 tarball 是定稿状态，且可重现

```text
evidence/m3/aipi-workbench-0.0.2.tgz   208,421 B  mtime 15:55:25
SHA-256 CC66700B332B879581FF3D381A827D2DA31FC8D7CC9303811EA4A93426A00818
%TEMP%\aipi-dsh-m3 下同名包：208,421 B，同一 SHA-256
tar -tzf / npm-pack-list.txt：16 个文件（旧档 15 个加 scripts/check.mjs）
```

我把新归档解到自己的新临时目录 `%TEMP%\aipi-dsh-m3-r2-extract`，对当前工作树逐文件 SHA-256：**16/16 全部相同，无差异**。旧档的 README 差异已消除；最终工作树 README 现为 18,404 B、SHA-256 `0D83CF8F55FA8BDA25C8BF814AAD1A71E61D58AA21A30E1F98EE8382BD87226C`，新 tarball 内 README 就是这一版。grep 包内 README 为“实际调用成功的是 …workbench_serial_ports…其余…未在桌面实测”的准确文本；旧的“可调用 13 个”不在最终包内。

我又从当前工作树重打一份到自己的 `%TEMP%\aipi-dsh-m3-tester-r2\pack-current`（未覆盖归档）：

```text
npm pack --pack-destination … --json → exit 0
208,421 B；SHA-256 CC66700B332B879581FF3D381A827D2DA31FC8D7CC9303811EA4A93426A00818
与归档 SHA-256 相同：True
```

**归档可重现、等于当前仓库状态；首轮 tarball 过期阻塞关闭。** 首轮 204,537 B / `248046…8B2B` 的旧包只留在本报告历史里，不应再用于分发。

#### (2) 重新构建的干净 profile 为非 link，且与归档逐文件一致

只读核对 `%TEMP%\aipi-dsh-m3\home\profiles\web`（我没有重跑 `pnpm install`，避免改这个 profile）：

```text
package.json dependency:
  "aipi-workbench": "file:D:/Users/Seahi/AppData/Local/Temp/aipi-dsh-m3/aipi-workbench-0.0.2.tgz"
pnpm-lock.yaml importer:
  specifier: file:...aipi-workbench-0.0.2.tgz
  version: file:../../../aipi-workbench-0.0.2.tgz
node_modules\aipi-workbench:
  LinkType=''  Target=''  ReparsePoint=False  Attributes=Directory  CreationTime=15:55:30
  package.json.version = 0.0.2；递归 16 个文件
  README SHA-256 = 0D83CF8F…7226C（与当前仓库、新归档一致）
  与归档解包逐文件 SHA-256 对比：0 个缺失/0 个差异
  含 docs\PLUGIN-AUTHORING.md 与 scripts\check.mjs（10,905 B）
```

安装过程记录（归档 `evidence/m3/pnpm-install-ignored-build.out` / `pnpm-install-approved.out`，均为实现者原始输出；我未重新执行安装）：默认 `pnpm install` 输出 `Packages: +22` 和 `[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: @serialport/bindings-cpp@13.0.0`，实现者记 exit=1、文件已落盘；profile 的 `pnpm-workspace.yaml` 现有 `allowBuilds: '@serialport/bindings-cpp': true`，重跑输出 `node-gyp-build` → `Done`、`Done in 691ms using pnpm v11.24.0`，实现者记 exit=0。`@serialport/bindings-cpp\prebuilds\win32-x64\@serialport+bindings-cpp.node` 存在；`.modules.yaml` 不再列 `ignoredBuilds`。退出码是引用实现者记录，安装目录时间/内容与日志相容，但我没有从零复做一次安装。

包内 `scripts/check.mjs` 现在存在。我在仓库根 `node scripts/check.mjs`、以及在干净 profile 的 `node_modules\aipi-workbench` 目录 `node scripts/check.mjs` 都跑过：均输出装配检查通过、exit 0。首轮“包里有 `check` 脚本但没有脚本文件”的问题也关闭。

#### (3) 新服务与我的独立复测

`127.0.0.1:3199` 现监听进程 PID **33140**，同一份 0.3.0-rc.2 的 `…\@deepseek-ai\dsh\lib\bin.js web --host 127.0.0.1 --port 3199 --no-open`，创建于 15:55:36；旧 PID 25604 已被替换。`cleanweb-stdout.log` 已刷新 token，`cleanweb-stderr.log` 0 B。**我没有停/改服务。** 从该日志取 token 换 cookie 后独立请求：

```text
ROOT_NO_TOKEN 401；TOKEN_GET 303 → ROOT 200 bytes 50552
boot.release.version = 0.3.0-rc.2  commit=7196f87  entries=95
AIPI_ENTRY = {"id":"aipi-workbench","url":"plugins/??aipi-workbench/client.js&rev=08aa3bf8803e",...}
CLIENT 200 text/javascript; charset=utf-8 bytes 184478，含 __ModuleLoader__.load 与 id:'aipi-workbench'
PLUGINS 200 ok true count 9
  aipi-hub, axk-radar, axk-temp, axk-light, axk-relay4, axk-screen, axk-servo, axk-motor, axk-wv01-32s
SERIAL_DEV 200 {"ok":true,"data":{"summary":"串口：1 个", ... "path":"COM1" ...}}
```

归档的 `evidence/m3/cleanweb-http-checks.txt`（15:55:51 刷新）是 `root_status=200`、`boot_has_aipi=True`、`plugins_ok=True plugins_count=9`、`serial_dev_ok=True summary=串口：2 个 error=`。我复测时是 **1 个 COM1**，与归档 2 个的差异仍是本机端口枚举的时点变化（`COM1` 都成功，`ok:true`、无 error），**非缺陷**。我没有打开或写串口。

**我重跑无头 smoke**：复制实现者最新的 `%TEMP%\aipi-dsh-m3\smoke-cleanweb.mjs` 到我的 `%TEMP%\aipi-dsh-m3-tester-r2\smoke-tester.mjs`，仅改输出目录常量，独立 headless Chrome/CDP 9404，exit 0。我的输出 `%TEMP%\aipi-dsh-m3-tester-r2\smoke-tester.out`（3,468B）与截图可见：

```text
click 继续 => none；click Continue => none        （隔离实例出现“开始使用”登录提示，未登录）
rail click 成功；AFTER RAIL: {"wb":true,"wbCount":1}
CHAT INSPECT: notes=[]，factories 含 conversation.content，chatWrap=true，hasComposer=true，
  wbLen=719，tail 含“逻辑\n4 条规则”与 AiPi-NodeMCU-Hub / 雷达模组 / 灯 / 继电器 / Ai-WV01-32S 语音
CONSOLE: []；EXCEPTIONS: []
```

这是隔离 Web（新服务 boot/客户端 200、只读），加载的是新包，不是 Electron。归档最新 `evidence/m3/smoke-cleanweb.out` 也是同一组结果（`.aipi-wb` 唯一、hero/composer 有、notes 空、过滤型采集 `[]`）；脚本的 console 采集仍是**过滤型**（只收 error/warning/关键字与 exception），不等于全量 console 为空。我的复跑页面上有隔离实例的登录提示层，不登录，也不声称发送消息或真实 Electron console 已验证。

#### (4) 文档修订复核

- 当前 README 已把桌面端安装的实测范围写清：**只实测了桌面端插件管理用本目录绝对路径**（`applied`）；`.tgz` **没在桌面端插件管理单独实测**，只在干净非 link 的 Web profile 用 pnpm `file:` 安装验证。桌面端 CLI `dsh plugin --profile desktop` 仍被拒的事实保留、旧的“必须自有 fork”门槛仍是被否定的旧做法。`engines.dsh` 仍为 `^0.3.0-rc.2`。
- 首轮 Reviewer B2 指出的旧表述已按当前客户端纠正：①“真的能用”不再无条件列“内嵌真实会话”，改为真实窗口只确认**已有消息的 active 会话**能显示，新发消息/收回复未验证；②删除“这些都要等宿主半边接上串口、注册表、校验与仿真之后才有意义”的过时段落，改成宿主工具面已接上、真机下发协议/可执行运行文件/真实插件行为模型仿真未做；③README 与 `docs/PLUGIN-AUTHORING.md` 的插件界面改为现有「＋ 添加插件」单一来源输入框 →「安装」，并明说当前界面**没有**“检查更新”“删除自装插件”按钮（更新/删除仅宿主路由）。我对照 `lib/client.js` 中 `添加插件` 文案/弹窗和 grep 旧短语，旧的“检查更新/删除自装/从外部来源安装/已注册 + 版本/这些都要等宿主半边接上”等不在肯定句里；旧夸大“可调用 13”在最终 README/包内为 0 命中。
- 当前工作树与 tarball 的 README 工具清单仍是 **注册 13、实际成功 9**：`workbench_state`、`workbench_add_plugin`、`workbench_set_rules`、`workbench_validate`、`workbench_compile`、`workbench_simulate`、`workbench_save_project`、`workbench_open_project`、`workbench_serial_ports`；其余 `remove_plugin`、`push`、`serial_read`、`serial_close` 未在桌面实测。与 §3.1 复核过的 M2 证据及真实 desktop 会话日志一致，没有扩大。
- `docs/PUBLISH.md` 的 `0.0.1` 示例已清（现为 `0.0.2` / tag `v0.0.2`），版本规范表改为从 `0.0.x` / `0.1.0` 起，`files` 风险条目已说明资产；README 写清 pnpm 默认 `ERR_PNPM_IGNORED_BUILDS`（exit 1、文件落盘、本机预编译仍能枚举串口）与把 `allowBuilds` 设为 true 后重跑 exit 0 / `node-gyp-build` Done，并明确其它平台/架构与桌面插件管理 `.tgz` 构建审批未验证。`package.json.description` 仍是不生成可执行逻辑文件的诚实描述。
- **仍有一处非阻塞文档措辞不一致（留给 Reviewer/发版前顺手修）**：`docs/PUBLISH.md:65` 仍写“直接在桌面端自己的插件管理里安装本目录绝对路径或 `.tgz` 即可（本机 v0.0.2 返回 `application: applied`）”，而修正后的 README 明说桌面端只实测绝对路径、tgz 只在干净 Web profile pnpm 验过。PUBLISH 是内部发布文档、不在分发包内，README/包内文档是准确的，故我不把它单列为阻塞；但它把“本机 applied”与 `.tgz` 并列，建议改为“绝对路径已实测 applied；`.tgz` 未在桌面插件管理单独实测”。同段第 23 行的 `files` 清单也漏了新增的 `scripts/check.mjs`（非阻塞的清单不全）。

### 8.2 修订后的最终 C1–C4

| 项 | 最终判定 | 依据摘要 |
|---|---|---|
| **C1** 从新 tarball 装进干净 profile 并运行 | **PASS** | 归档/工作树/重打同 SHA-256 `CC6670…0818`、208,421B、16 文件；干净 profile 是非 link 真实目录，16 文件与归档逐字节一致，README `0D83…7226C` 同最终版，scripts/check.mjs 在包内且跑通；新 PID 33140 服务 boot 含 aipi client 且 200、plugins `ok:true,9`、dev serial `ok:true`（我复测 COM1 1 个，归档当时 2 个）；我的过滤型 smoke `.aipi-wb` 唯一、hero/composer 有、console/exception `[]`。 |
| **C2** README/文档收口 | **PASS（验收门槛）** | 当前 README 与最终包内 README 相同；无旧 fork 门槛，CLI 拒绝事实保留，`^0.3.0-rc.2`、绝对路径已实测/tgz 仅干净 Web pnpm、未验证清单、不生成可执行逻辑文件均写清；9/4 工具清单与证据一致；PUBLISH 版本示例已清。PUBLISH:65 的 `.tgz`/applied 并列措辞见 §8.1(4)，Tester 列非阻塞。 |
| **C3** 最终在 desktop profile 回归通过 | **PASS（本次有 M3 后的真实整窗图）** | 用户 16:10:16 补发的真实 Electron 整窗图已归档；原件与归档字节相同、295,851 B、2560×1438、SHA-256 `27BE…9AEC`；我已看图核对，详见 §8.3。此前真实 desktop 的串口枚举成功、state 超时按既有设计，见 §4。 |
| **C4** docs/版本/清单一致（Reviewer） | **未判定（待 Reviewer 复审）** | 首轮 `M3-review.md` 是 15:53 的 CHANGES-REQUESTED；截至本复审写就未读到最终复审结论，不代签。本 Tester 的最终 PASS 不代表 C4 已 PASS，也不改变“双方 PASS 才通关”。 |

### 8.3 C3：M3 后真实整窗截图的核对

- **文件与哈希**：`%TEMP%\DingtalkPic\B8813EB5-E7DC-445e-9184-ED17887FFE5B.png` 存在，mtime **16:10:16**、295,851 B、SHA-256 **27BE09A6C84D62191D81A5463AB94F1FDDD8778E7C8283FAB54F6B51AAE59AEC**。归档 `evidence/m3/manual-user-window-after-m3-20261215-1610.png` 同尺寸/hash、逐字节相同（我算出与实现者缩写的 `27BE09A6…9AEC` 一致），PNG 2560×1438、24bpp RGB。另找到会话附件规范化副本 `%DSH_HOME%\attachments\v1\objects\58\58cd336e…a0d65d`（379,561 B，SHA-256 `58CD336E3791BF5B76CE843A04CE0E5FAA95CE440BE943D9E610697992A0D65D`），与实现者 `58CD336E…D65D` 缩写吻合。该图由需求方在 16:10:16 会话直接补发，不是 Tester/CUA 取的；我未用 CUA。
- **我打开原图直接看到**（不依赖噪声 OCR）：完整的 DeepSeek Harness 深色整窗（顶部菜单、任务栏、完整左侧 DSH 导轨）；左侧导轨「小安派工作台」为选中高亮；中间工作台完整渲染——硬件插件库、画布上 AiPi-NodeMCU-Hub「已接 3 / 6」、雷达模组/UART1、灯·继电器/UART2、Ai-WV01-32S 语音/UART3 相连（Host+三插件共 4 节点），底部「逻辑 4 条规则」为 baseline 自动推断只读卡片（含 2 组雷达事件→开灯/语音播报），工程标题是 temp 的 `desktop-baseline`；右侧内嵌会话 active，可见本会话消息（含 15:44/15:45 及 16:10 关于补 M3 后整窗图的对话）与底部 composer。这是 M3 修订/重打包后的真实窗口，满足 C3“最终在 desktop profile 的回归”，不再只靠 M2 的 15:44 图。我这张图里未见展开的属性栏/选中属性列（未选中节点时收起符合 README 已知行为）——不把它写成已见“属性面板”，但属性交互此前由 M2 覆盖，不是本次 C3 的必需点。
- **边界**：图里工具栏的「底板已连接」是演示按钮被点过的状态（README 明说连接/下发是模拟），不是真机连接证据；工作台未显示生成可执行逻辑文件。截图能证明窗口/画布/会话已渲染，不证明从内嵌会话新发消息成功；真实 Electron console 仍未采集。没有新的状态工具全套重跑：M3 后真实 desktop 的 `workbench_serial_ports` 成功记录（及两次 state 超时按设计）仍可作宿主存活的旁证（§4），不能写成全套 13 工具已复测。

### 8.4 最终残余（非阻塞，不得写成已验证）

1. **PUBLISH:65 的措辞**（`.tgz` 与桌面端 applied 并列）以及第 23 行 files 清单漏 `scripts/check.mjs`：文档小不一致，建议发版前修；不改变 README/最终包内文档准确、不阻挡本 Tester 判 C1/C2。
2. 真实 Electron DevTools Console 仍未采集（需求方在 PLAN 里明确按“未验证、非阻塞”处理，不是 PASS）；我的 `CONSOLE: []` 只是隔离 Web 的过滤型采集。
3. M3 后的真实 Electron 图确认为整窗、面板完整、已有会话 active，但**从内嵌会话新发一条消息并看回复**仍未验证；hero↔active 发送后切换/历史 `hasTurns`、900ms 自动保存卸载、真实窗口原生 `.aipi` 保存/打开对话框与重启后持久化、串口缺驱动回退仍未验证（沿 M2 清单）。
4. 真实 desktop 上 `workbench_remove_plugin`、`workbench_push`、`workbench_serial_read`、`workbench_serial_close` 仍未见成功调用（注册 13 / 成功 9 的其余 4 个）；本次 M3 我没有自行调用真实 desktop 工具，`serial_ports` 只复验隔离实例。工具栏连接/下发仍是演示；不生成可执行逻辑文件。
5. **未验证**：桌面端 `plugin_manager` 直接装 `.tgz`（含构建审批）、npm registry 发布/市场安装、其它平台/架构的 `serialport` prebuild/编译及缺驱动降级；我只读了本次非 link 干净 Web profile（win32-x64、pnpm 11、已 `allowBuilds`），未重跑安装。
6. C4 的 Reviewer 最终结论未出；本报告只代表 Tester 最终 PASS。

### 8.5 复审结论

**Tester 最终结论：PASS（修订后；附 §8.4 残余清单）。** 首轮唯一阻塞（旧 tarball/旧 README）已由定稿后重打包、新 hash 可重现、干净非 link profile 逐文件一致、新服务复测与新版文档纠正解决；C3 另有 M3 后用户真实整窗图（295,851 B、hash 与归档一致、已看内容）支撑。交付条件仍待 Reviewer 复审给出独立结论；在此之前不写成双方都已 PASS。

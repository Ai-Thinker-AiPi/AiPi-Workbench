# S4 独立评审报告（第二轮复验 · 最终）· 打包分发、独立应用文档与最终验收

- 评审角色：`s4-reviewer`（未参与实现；只读审查、复跑与独立探针；只写本报告，未改实现/证据）。
- 复验时间：2026-12-15 17:56–18:01（Asia/Shanghai）。
- 本文件取代 17:56 的首轮报告（首轮 VERDICT：**CHANGES-REQUESTED**，唯一阻塞 B1：BUILD-INFO 计数错误）。本轮审查的是修复后的代码/产物与文档。
- 基线：[PLAN.md](../PLAN.md) §8/§9、[S4-evidence.md](S4-evidence.md)（17:59:46 最终修订）、根 [README.md](../../../README.md)、[standalone/README.md](../../../standalone/README.md)、[standalone/build-dist.cjs](../../../standalone/build-dist.cjs)、[standalone/s4-test.cjs](../../../standalone/s4-test.cjs)、`standalone/dist/BUILD-INFO.json`、[evidence/s4-build.out](evidence/s4-build.out)、[evidence/s4-smoke.out](evidence/s4-smoke.out)、[docs/legacy-dsh-plugin.md](../../legacy-dsh-plugin.md)。

## VERDICT

**PASS（第二轮复验；无剩余阻塞，可进入 S4 登记流程——仍须与独立 Tester 的 PASS 双关）**

- **B1 已闭环**：修复后的构建在最终冻结源码上独立重建 exit 0，**实测产物 96 文件 / 386,482,934 B**，与根、产物内两份 `BUILD-INFO.json` 的 `totalFiles/totalBytes` 完全一致；计数是「整个产物目录，含 BUILD-INFO/README-portable」。`build-dist.cjs` 先写全部元数据、再迭代计数到稳定并断言，否则 `fail()`。exe SHA-256 不变。
- **更新后的 `s4-test.cjs` 独立实跑 28 PASS / 0 FAIL**（原 26 + 独立重数断言 + DSH 哨兵有效设置；另两项原本是已有断言被加强）。没有再发现会阻塞 S4 的运行时、打包、安全或文档事实错误。
- 仍保留一些**非阻塞**测试质量/验证范围问题（本轮新见的「save-path 测试未实际走到钩子分支」等，见第三节），以及已披露的未验证项（见第四节）。它们不改变本轮 PASS。

---

## 一、B1 闭环复验（独立读数）

| 项目 | 本轮复验结果 |
|---|---|
| 独立重建（最终冻结状态） | `node build-dist.cjs` → **exit 0**；`files=96 bytes=386482934 (368.6 MB)`；exe hash 仍为 `376AD076899379C865FBCD28F45087F03B46A823CE1F66376DF776E1F0244DD6` |
| 独立重数整个产物目录 | `Get-ChildItem dist\AiPi-Workbench-win32-x64 -Recurse -File -Force` → **96 files，386,482,934 bytes** |
| BUILD-INFO 字段 | `totalFiles=96, totalBytes=386482934`；`standalone/dist/BUILD-INFO.json` 与产物内 `AiPi-Workbench-win32-x64/BUILD-INFO.json` 字节一致（同 SHA-256） |
| client hash | `430C589B1B80B684A47256A84283A4B7F974E1EEDEA53EE8CCE591267E3F8AC4`（未变；与 `BUILD-INFO.clientSha256` 一致） |
| 计数口径 | `build-dist.cjs:98-124`：先写 README-portable、初始 BUILD-INFO，然后最多 12 次 `countTree(OUT)` → 更新 info → 重写 BUILD-INFO → 再数一次直到文件数/字节数不变；最后再独立数一次并核对 `stable && finalCount==info`，否则 `fail('BUILD-INFO 计数未收敛…')`。这直接覆盖了首轮「先计数、后写入两个元数据」的根因 |
| 产物构成 | 首轮 95 个文件 + 新增 `resources/app/LICENSE` = 96；两份根元数据 BUILD-INFO/README-portable 已计入 total；`resources/app/LICENSE` 是 Ai-Thinker MIT（与根 LICENSE 同 hash），产物根 `LICENSE` 仍是 Electron LICENSE，两份互不覆盖 |
| 文档一致性 | 根 README:36「96 个文件」、:46/:58「28 项/PASS」、:5「S1–S3 已双 PASS；S4 …正在做最终复验」；standalone README:72「28 PASS」；S4-evidence:15/:33 均为 **96 / 386,482,934**；`evidence/s4-build.out` 与 `s4-smoke.out` 均为 934。我扫描了根/standalone README、PLAN、S4-evidence、两个输出与 dist 文本（排除本评审报告中的首轮历史引用），未再发现 93 / 386,480,590 / 26 PASS / 932 等旧值 |

补充说明：

- 修复过程中曾出现过中间值 932/934：`standalone/README.md` 改稿后有 2 bytes 变化，早先一次构建的计数因此作废。我以 lead 声明的**冻结源码**（standalone/README.md 7951 B、build-dist.cjs/s4-test.cjs 均不再变化）独立重建，得到 934；这与最终 evidence/输出一致。此前 evidence:33 一度残留的 `…932` 在我复验期间已由实施者改为 `…934`，最终读取已无旧值。
- 评审重建后，**当前**被 gitignore 的 `dist/BUILD-INFO.json` 的 `builtAt` 是 `2026-12-15T09:59:28.237Z`（我这次构建的时间）；evidence 记录的是实施者冻结时那次构建的 `09:58:49.515Z`。`builtAt` 每次构建必然变化，不是可复现性指标；文件数、字节数与 exe/client SHA 跨重建一致。评审重建是允许的复验副作用，不要求 evidence 跟着变。
- 构建过程中一次并发占用 exe 导致的清理 EPERM 不是脚本缺陷；待并发进程退出后独立重建一次通过。

## 二、更新后的 S4 验收（独立实跑）

命令：在 `standalone/` 下 `node s4-test.cjs`（针对我独立重建的 dist）。

**结果：exit 0，28 PASS / 0 FAIL**。本轮新增/加强项均 PASS：

1. **`BUILD-INFO totalFiles/totalBytes 等于产物实际总数（含元数据）`**：`s4-test.cjs:26-34` 有独立的 `countTree(OUT)`，`:111-112` 重数整个 OUT（此时 BUILD-INFO 已最终写成）并断言等于 BUILD-INFO 的两个字段；我的读数 96 / 386,482,934，见上表。该断言有辨别力（若仍是首轮的旧口径会失败），直接覆盖 B1。
2. **DSH 哨兵不再是恒真项**：`:136,139` 创建 `dshSentinel = userData/dsh-sentinel` 路径，`:139` 经 `extraEnv` 明确传给打包子进程 `DSH_HOME`；`:147` 在启动后检查未创建。它只证明「没有创建该目录」，不能证明所有只读访问都不存在；但 E2E 的结论还有我首轮与静态核对支撑——打包运行时代码 `require` 仅 Electron、Node 内置和本地模块，无 `@deepseek-ai/*`、无第三方包。首轮「哨兵路径从未被传给任何进程」的明确缺陷已修。
3. **截图断言不再是恒真**：`:195-198` 抓图→写文件→`fs.existsSync(SHOT) && size > 1000`；我实跑 PASS。
4. 原有的 26 项也全部复现：产物 hash 与入口、`resources/app` 结构、9 插件、页面/console、`closeWindow` 返回 `{ok:false,error:'only available in unpackaged test builds'}`、未授权路径拒绝且不写文件、种子 session 回退载入 2 节点、加灯到 3 节点、最近文件切回 2 节点、再次加灯并点「保存」写盘为 3 节点、mock provider 聊天显示并写 `chat-state.json` 2 消息。

**未改运行时代码的旁证**：`standalone/main.cjs`（17:29）、`preload.cjs`（17:29）、`server.cjs`（17:11）、`chat-host.cjs`（17:43）、`renderer/chat.js`（17:43）、`lib/client.js`（17:25）的 mtime 都早于首轮评审（17:52），本轮只改了构建/测试/README/LICENSE/evidence。我核对了这些打包运行时与源文件 hash 全部一一相等，并检查 `resources/app/standalone/README.md` 与源 README 相等、LICENSE 相等。上一轮我已独立复跑 S1 smoke **28 PASS**、S2 **80 PASS**、S3 **57 PASS**、根 `check.mjs` exit 0；本轮重新跑了 `node --check build-dist.cjs`、`node --check s4-test.cjs`、`node scripts/check.mjs` 均 exit 0，并在新产物上重跑 S4 28 PASS。运行逻辑未动，不重复声称本轮又跑了 S1–S3。

## 三、非阻塞 / 建议修项（不影响本轮 PASS）

### R1（新见，测试语义）`AIPI_WORKBENCH_TEST_SAVE_PATH` 的打包忽略检查没有走到钩子分支

- `s4-test.cjs:137,139` 设了 `AIPI_WORKBENCH_TEST_SAVE_PATH=userData/should-not-use-test-save.aipi`，`:193` 在流程末尾断言该文件未生成，并命名为「打包态忽略 …（测试钩子未生效）」。
- 但这次运行中的「保存」用的是**已有 `savedPath` 的普通保存**：`lib/client.js:1095-1101` 传 `saveAs:false, path:prevPath`；`main.cjs:256` 的 `needDialog = !!p.saveAs || !given` 为 false，只有 `needDialog` 为 true 的分支（`:261-263`）才会读 `AIPI_WORKBENCH_TEST_SAVE_PATH`。因此无论打包与否（即使 TEST_HOOKS 为 true）普通保存都不会用该环境变量，文件未生成恒真，**不能单独证明该测试钩子在打包态被忽略**。
- 这不推翻「钩子关闭」的结论：`closeWindow()` 在打包 exe 实测返回 `only available in unpackaged test builds`，直接证明运行期 `TEST_HOOKS=!app.isPackaged` 为 false；而 `main.cjs:147-148,210,262,300` 的四个测试入口全部由同一个 `TEST_HOOKS` 门控（我静态核对了所有 `AIPI_WORKBENCH_TEST_*` 引用）。建议删除/改写该 PASS 名与 S4-evidence:33 的因果表述，或另设真正触发 `saveAs` 分支又能从原生对话框退出的探针；若保留，不应把它列作测试钩子关闭的独立证据。

### R2（先前就知道、仍未修的弱断言）

- `s4-test.cjs:156` 的断言名仍写「载入后工程名 recent、无 dirty 且显示保存路径」，实际只查工程名与路径，没有查 dirty。改断言名或补真实读数。
- `s4-test.cjs:146` 仍只匹配 child **stdout**（未查 stderr）来支持「启动日志无 DSH 路径」；`:192` 的 console/exception 仍是在 `Runtime.enable`（`:91`）且页面已就绪后才采集，只能证明 attach 后没有 error，不能证明启动全程零 error。这两点已在 S4-evidence 的未验证/限制口径中保留，本轮不接受为「已全面证明」。
- 打包验收仍未在产物上单独走规则编辑、预览/代码切换等；这些只在 S1–S3 开发态回归覆盖（运行时源码/打包副本 hash 一致）。属可接受的覆盖边界。

### R3（首轮文档/包卫生项核对）

- **已修**：旧 README 存档链接已从 `docs/PLUGIN-AUTHORING.md` 改为 `[PLUGIN-AUTHORING.md](PLUGIN-AUTHORING.md)`（从 docs/ 解析到 `docs/PLUGIN-AUTHORING.md`，文件存在）；README-portable 已指向 `resources/app/standalone/README.md`，且「不需要联网」改为「除 AI 对话访问你配置的模型服务外，不需要联网」；项目根 LICENSE 已进 `resources/app/LICENSE`，不覆盖 Electron LICENSE；evidence 时间改为 17:45–17:58，根 README 状态不再宣称已完成、:42 明确「S4 待 Tester/Reviewer 双 PASS 后再登记」。
- **仍为可选/非阻塞**：`build-dist.cjs:48` 只清理固定的 `OUT` 目录，不清理 `dist/` 旧同级目录；`:69` 仍整目录 copy `assets`，若本地存在 gitignore 的 `assets/preview.html` 等残留会被带入（本次产物无此文件）；`standalone/NVIDIA Corporation/umdlogs` 空目录仍在工作区（不入产物）。E2E 的 console 采集窗口、种子 session/recent 绕过原生对话框、默认桌面/AppData 未测、真实 provider 未测等均在 evidence 保留为未验证，不是本轮新问题。

## 四、未验证 / 残余风险（维持首轮口径）

1. 普通 Windows 桌面无 `--no-sandbox` 的默认启动、默认 `%APPDATA%\aipi-workbench` 真实持久化仍未验证；全部自动验收是隔离 userData + `--no-sandbox` + CDP 端口。
2. 真实 OS 原生保存/打开/未保存关闭确认框未真人点击；打包态用种子化的 `session.json`/`recent-files.json` 授权路径（无 TEST_HOOKS）完成打开/保存，不证明原生对话框交互。种子授权只认 userData 里已存在的 session/recent 项，不能任意指定 IPC 路径写入；但拥有同用户写权限者可预置授权，仍是本机信任边界。
3. 真实 DeepSeek/第三方 provider 未验证（仅本地 mock OpenAI 兼容服务）；API Key 明文存 userData、无 OS 密钥链；非流式、无工具调用/RAG。
4. 仅 Windows x64 当前机器；未在干净 Win10/11 新机测试。便携目录、无安装器、无代码签名、Electron 默认图标/版本资源，符合 S4 对便携目录允许范围但非成品级分发。
5. 前序 S2/S3 已知非阻塞残余仍在（README/evidence 已列）：1180 宽窗口 saved-path 与工程名重叠、draft/session IPC 非原子、window-state 无上限、will-quit close 未 await、tipLinked 文案、>10 万字符截断、200 会话上限提示、getSettings 回传 apiKey、响应体上限等。本轮回归 PASS 不代表它们已修。
6. 测试用 `AIPI_WORKBENCH_USER_DATA` 覆盖数据目录、`--no-sandbox`、CDP 调试端口，不能代表正式用户的默认安全设置；R1 的 save-path 断言只是「没有证明」，不是「钩子实际开着」。

## 五、结论与给 lead

**第二轮复验 VERDICT：PASS（无剩余阻塞；须与 Tester PASS 双关后登记）。**

- 首轮阻塞 **B1 已闭环**：最终冻结源码独立重建得 **96 files / 386,482,934 B**，BUILD-INFO 整个产物的计数经收敛断言且与实际、文档、evidence 输出一致；exe/client SHA 不变，s4-test **28 PASS / 0 FAIL**；新增独立计数断言有辨别力，DSH 哨兵已真实设置，截图断言已加强。
- 剩余仅非阻塞：R1 的 save-path 测试名不副实（未走到 `saveDialog` 分支；钩子关闭由 closeWindow 与统一门控证明），R2 的 dirty 漏断言/仅 stdout/console attach 后才采集等；请顺手修正 S4-evidence:33 对 R1 的表述，避免把恒真检查当独立证据。它们不影响 S4 PASS。
- S4 登记仍是双关：请等 Tester PASS 后由 lead 更新 PLAN §9，并把根 README:5 的「S4 最终复验中」改为完成状态。

### 给 lead 的一句话

**S4 第二轮独立评审 VERDICT = PASS，无剩余阻塞。B1 闭环：冻结源码独立重建 96 文件 / 386,482,934 B，BUILD-INFO/README/evidence 一致，exe SHA 不变；更新后的 s4-test 28 PASS（含独立重数断言）。非阻塞仅 save-path 忽略测试未真正触发对话框分支、dirty 断言名实不符、console 仅 attach 后采集等；请 Tester PASS 后登记 §9。报告：[S4-review.md](S4-review.md)。**

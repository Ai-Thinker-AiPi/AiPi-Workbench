# S4 独立测试报告 · 打包分发、独立应用文档与最终验收

- 测试角色：`s4-tester`（独立 Tester，未参与实现；未改实现源码、测试或证据文件）。
- 测试时间：2026-12-15 约 17:52–18:02（Asia/Shanghai）。
- 基线：[PLAN.md](../PLAN.md) §8/§9、[S4-evidence.md](S4-evidence.md)、[S4-review.md](S4-review.md)、根 [README.md](../../../README.md)、[standalone/README.md](../../../standalone/README.md)、[docs/PUBLISH.md](../../PUBLISH.md)、[docs/legacy-dsh-plugin.md](../../legacy-dsh-plugin.md)、[standalone/build-dist.cjs](../../../standalone/build-dist.cjs)、[standalone/s4-test.cjs](../../../standalone/s4-test.cjs)、[BUILD-INFO.json](../../../standalone/dist/BUILD-INFO.json)。
- 环境：Windows x64 当前机器；Node v22.22.3；npm 12.2.3；Electron 44.11.5。
- 最终复验所用产物：`standalone/dist/AiPi-Workbench-win32-x64/`，`builtAt=2026-12-15T09:59:28.237Z`，**96 文件 / 386,482,934 B**。实施者 [S4-evidence.md](S4-evidence.md) 记录的是更早一次同内容构建 `builtAt=2026-12-15T09:58:49.515Z`，同为 96 / 386,482,934、同一 exe SHA；`builtAt` 本就每次重建变化。

## VERDICT

**PASS（修复轮终验；无剩余阻塞）。**

首轮我独立复现了阻塞 **B1**：产物实际是 95 文件 / 386,481,834 B，而 BUILD-INFO 写 93 / 386,480,590 B，根 README 又把 93 当作整个目录的文件数；按当时状态不能判 PASS。实施者修复后，本席**独立重建并复跑**：BUILD-INFO 的 `totalFiles/totalBytes`（96 / 386,482,934）等于最终产物实际总数，exe/client SHA 与清单一致，`npm run test:s4` **28 PASS / 0 FAIL / exit 0**，S1–S3 回归 **28 / 80 / 57 PASS**，旧插件根检查 exit 0。另做仓库外、祖先无 `node_modules` 的副本探针 **21/21 PASS**。B1 已闭环，其余仅为非阻塞的测试质量/范围/已披露残余。

这是 **Tester PASS**。独立 Reviewer 已在 2026-12-15 18:00–18:01 的第二轮复验中给出 **PASS（无剩余阻塞，可进入 S4 登记）**，[S4-review.md](S4-review.md) 已取代其首轮报告。截至本报告完成，PLAN §9 尚未登记 S4（root README 仍写“S1–S3 已双 PASS；S4 正在最终复验”）；S4 的登记与状态更新由 lead 在 Tester + Reviewer 双 PASS 后完成，不由本报告代签。

---

## 一、逐条验收与证据

### 1. `npm run build:dist` 可重复重建、清单与实际一致 — PASS

- 本席在 `standalone/` 独立执行 `npm run build:dist`：**exit 0**，约 1.0 s。
  ```
  [build-dist] 完成：...\standalone\dist\AiPi-Workbench-win32-x64\AiPi-Workbench.exe
  [build-dist] files=96 bytes=386482934 (368.6 MB)
  [build-dist] exe sha256=376AD076899379C865FBCD28F45087F03B46A823CE1F66376DF776E1F0244DD6
  EXIT=0
  ```
  这次独立重建的 `builtAt` 是 `2026-12-15T09:58:23.300Z`。随后实施者冻结 README 并重建，最终产物见下；两者文件和字节数、exe/client 哈希一致。
- **实际重数**（独立于 build 脚本的遍历）：96 个文件、386,482,934 字节；`BUILD-INFO.json` 的 `totalFiles/totalBytes` 与之一致。`standalone/dist/BUILD-INFO.json` 与产物根的 `AiPi-Workbench-win32-x64/BUILD-INFO.json` 逐字节相同。`build-dist.cjs` 现在先写 README-portable，再迭代写 BUILD-INFO 直到计数稳定并断言一致；本次重建与最终再读取均观测到 `match=true`。
  ```
  PASS BUILD-INFO totalFiles/totalBytes 等于产物实际总数（含元数据） :: {"files":96,"bytes":386482934}
  PASS 可执行文件 SHA-256 与 BUILD-INFO 一致 :: 376AD076899379C865FBCD28F45087F03B46A823CE1F66376DF776E1F0244DD6
  ```
- exe SHA：`376AD076899379C865FBCD28F45087F03B46A823CE1F66376DF776E1F0244DD6`（修复前后重建均不变）；`clientSha256`：`430C589B1B80B684A47256A84283A4B7F974E1EEDEA53EE8CCE591267E3F8AC4`（重算一致）；Electron 44.11.5。
- **中间插曲（已闭环）**：修复后本席重建得到 386,482,934 B，而实施者先报的 386,482,932 B；差 2 B 源于其记录构建之后 `standalone/README.md` 又改了 2 B。实施者冻结 README 并重建，[S4-evidence.md](S4-evidence.md):15/:33 已统一为 96 / 386,482,934；本席再读最终产物同值。未留文档矛盾。

### 2. 产物内容与自包含 — PASS

- `resources\app\package.json` 的 `main=standalone/main.cjs`；包含 `standalone/{main,server,chat-host,preload,launch}.cjs`、`standalone/renderer/{index.html,boot.js,start.js,chat.js,theme.css,vendor/}`、`lib/client.js`、`assets/plugins/builtin.json` 等 assets、`icon.svg`，以及项目根 `LICENSE` 复制到 `resources/app/LICENSE`（与根 LICENSE 的 SHA-256 一致）。
- 整棵产物 **无任何 `node_modules` 目录**（独立遍历 `node_modulesDirs=0`）、无 `resources/default_app.asar`、无 `resources/app.asar`；无 `.env`、测试脚本、会话/设置/草稿数据文件。最终副本核对输出：
  ```
  {"copyFiles":96,"copyBytes":386482934,"info":"96/386482934","exeMatch":true,"clientMatch":true,"projectLicenseHashMatch":true,"hasElectronLicense":true,"hasDefaultAppAsar":false,"hasNodeModules":false,"nodeModulesDirs":0}
  ```
- 修复轮新增的 `resources/app/LICENSE` 是项目自己的 MIT 文本，不覆盖 Electron 运行时根 `LICENSE`；两项均在。README-portable.txt 现指向实际存在的 `resources/app/standalone/README.md`，并把离线措辞限定为“除 AI 对话访问你配置的模型服务外”（之前的两处文档瑕疵已修）。

### 3. `npm run test:s4` 真正验收打包 exe — PASS（28/28）

- [s4-test.cjs](../../../standalone/s4-test.cjs) 用绝对路径 `spawn(EXE, ['--no-sandbox','--remote-debugging-port=…'])`，cwd 为 `dist/AiPi-Workbench-win32-x64`，不是开发 `electron .`；本席最终在**当前产物**上运行：**SUMMARY total=28, failed=0，exit 0，约 4.4 s**。输出中的 URL、rootDir、exe SHA、落盘文件都是实际读数，不是静态字符串。
- 覆盖（全部 PASS，详情见 [s4-smoke.out](evidence/s4-smoke.out)）：
  - 产物/exe/资源/package main、计数与哈希、无 node_modules、无 default_app.asar；
  - 启动渲染 `.aipi-wb`，页面为 `http://127.0.0.1:<随机>/`；9 个插件卡片；`getInfo.standalone=true`、`rootDir` 为打包 `resources\app`、`userDataDir` 为隔离目录；
  - `closeWindow()` 返回 `{"ok":false,"error":"only available in unpackaged test builds"}`；未授权路径 `saveProjectText` 返回 `{"ok":false,"error":"未授权的文件路径：只能覆盖经保存/打开对话框授权过的文件"}` 且文件不存在；
  - 种子 userData 启动经 session 回退载入 2 节点（工程名 recent、显示保存路径）；用 UI 把灯/继电器放到画布 2→3；最近文件下拉重开回到 2；再加到 3 并点保存，磁盘 `recent.aipi` 为 3 节点含 `axk-light`；
  - 打包应用保存本地 mock provider 设置，经 UI 输入发送，界面出现 `packaged mock reply: 打包聊天测试`，`chat-state.json` 有 2 条消息；
  - 打包态设置 `AIPI_WORKBENCH_TEST_SAVE_PATH` 的未用文件未生成；`DSH_HOME` 指向 userData 下哨兵目录且未被创建；console error/未捕获异常为空；截图已写出。
- 本席打开最终 [s4-packaged.png](../screenshots/s4-packaged.png) 核对：1424×861，画布为 3 节点，顶栏有“已保存 recent.aipi”，聊天区显示 mock 回复（真实图像，不是空文件）。修复后的截图断言也从恒真 `true` 改为“文件存在且 >1000 B”。

### 4. 打包态测试钩子与授权边界 — PASS（有测试质量说明）

- 动态实测：打包 exe 中 `closeWindow` 被拒（见上）；未授权任意 `.aipi` 路径保存被拒且无文件。
- 静态核对 `main.cjs`：`TEST_HOOKS = !app.isPackaged`；`close-window`、关闭选择 `AIPI_WORKBENCH_TEST_CLOSE_CHOICE`、保存固定路径 `AIPI_WORKBENCH_TEST_SAVE_PATH`、打开固定路径 `AIPI_WORKBENCH_TEST_OPEN_PATH` 四个测试入口均受该开关约束。打包态由 `electron.exe` 在 `resources/app` 找到应用，`app.isPackaged` 为真，这与动态结果一致。
- **不要把“未生成 should-not-use-test-save.aipi”当作所有钩子已动态证明**：这个流程的保存有已授权 session 路径，不进入 `needDialog` 分支，所以即使钩子误开也不会写那个 env 路径。它只证明没有额外文件；真正动态证明的只有 `closeWindow`，其余由同一开关的代码核对支撑。非阻塞，见 §三。

### 5. 脱仓、无 DSH、无开发依赖运行 — PASS（独立 21 项探针）

- 把整棵最终产物复制到 `D:\s4-tester-tmp\indep-run\AiPi-Workbench-win32-x64`（仓库外；**其所有祖先目录均无 `node_modules`**，`D:\s4-tester-tmp`、`D:\` 都实测不存在），exe/client 哈希与复制后的 BUILD-INFO 一致。
- 子进程环境只保留 8 个键：`SystemRoot, windir, SystemDrive, ComSpec, PATH(仅 System32), TEMP, TMP, AIPI_WORKBENCH_USER_DATA`；**没有 DSH_*、没有 NODE_PATH、没有 ELECTRON_RUN_AS_NODE、没有 APPDATA、PATH 不含仓库**。cwd 为副本目录，隔离 `--no-sandbox`/随机 CDP 端口。
- 探针**21/21 PASS，exit 0**；实际读数：
  - `getInfo.rootDir = D:\s4-tester-tmp\indep-run\AiPi-Workbench-win32-x64\resources\app`（是副本，不是仓库）；`electron=44.11.5`；`standalone=true`；`userDataDir` 是独立临时目录；
  - 页面 URL 为 `http://127.0.0.1:57475/`；页面内 `require`/`process` 均为 undefined；性能资源 origin 只有该本地 origin；9 张插件卡片；
  - stdout 是 standalone host 日志且不含仓库路径/DSH；stderr 只有一行 DevTools listening，无 DSH；**页面脚本显式 `Page.reload` 后再打开工作台，`consoleErrors=[]`、`exceptions=[]`**（补足 s4-test 只在 attach 后采错的限制）；
  - 只用合法预存的 `recent-files.json` + 2 节点工程（**没有预置 session.json/autosave**）启动：初始是默认 4 节点、不绑定文件；通过最近文件下拉打开后变 2 节点；**应用自己写出 `session.json`**，`path` 指向该文件，`fingerprint` 是真实非空字符串；
  - 再经 UI 加灯到 3 节点→点保存：磁盘工程节点为 `["aipi-hub","axk-temp","axk-light"]`；session 指纹随之更新；`autosave.aipi` 存在；`closeWindow` 被拒；另写未授权 `.aipi` 被拒且未落盘；
  - 应用数据目录只出现 `autosave.aipi`、`chat-state.json`、`indep-probe.aipi`、`recent-files.json`、`session.json`、`window-state.json` 等应用/隔离数据，没有 DSH 相关产物。
- 另做静态 require 审计：打包运行时代码只 require `electron`、`node:http/fs/path/crypto/child_process` 及相对模块 `./server.cjs`、`./chat-host.cjs`；没有第三方 npm 或 `@deepseek-ai/*`。`lib/client.js` 中的 DSH 字样只在历史注释/兼容分支，`renderer/start.js` 的独立入口启用独立对话面板，不加载 DSH。未发现开发入口依赖。

### 6. 种子 userData/session 的合法性，与“绕过原生对话框”的口径 — 非阻塞，口径诚实

- s4-test 种子是 `recent.aipi` 工程、`recent-files.json`、`session.json = {path, name, fingerprint:null}`。这是**合成的 userData 夹具**，不是用户点过原生保存的结果。`main.cjs` 的 `loadSessionData` 接受该形状、要求 path 存在，并由 `session-load` 自己读该文件返回 text；`recent-open` 只接受已在 `recent-files.json` 中的项；两者会把该 path 加入授权集，未授权 path 仍被拒。所以它不是“任意路径绕过”：必须已能写本机该用户自己的 userData，等价于同机已有授权。`fingerprint:null` 是当前应用正常保存时一般不会产出的值（正常为字符串），但被主进程/渲染层兼容：切回时用刚加载文件的真实指纹做基线。
- 本席的独立探针走另一个路径：只给合法的 `recent-files.json`，通过真实最近文件 UI 打开，应用自己写出带非空 fingerprint 的 `session.json` 并更新。由此确认当前应用确实能产生这类授权状态，种子不是非法格式。
- **结论口径**：测试证明打包应用能用 session/最近文件授权路径完成打开与覆盖保存，且打包态测试钩子关闭；它**不能**证明原生保存/打开对话框或关闭确认框经过真人点击。README 与 evidence §5 已明确写出该未验证项，测试注释“session has text”是陈旧注释（实际 session-load 从文件读 text），不影响结论；按此口径不阻塞。

### 7. 最终回归 — PASS

修复轮后重新独立运行（均针对当前源码；S1–S3 回归运行的是未打包的开发入口 `electron .`，S4 才是打包 exe）：

| 命令（工作目录） | 实际结果（摘要） | exit | 本席墙钟 |
|---|---|---:|---:|
| `npm run test:smoke`（standalone） | `{"total":28,"failed":0,...}` | 0 | 3.7 s |
| `npm run test:s2`（standalone） | `{"total":80,"failed":0,...}` | 0 | 25.3 s |
| `npm run test:s3`（standalone） | `{"total":57,"failed":0,...}` | 0 | 7.8 s |
| `node scripts/check.mjs`（仓库根） | `✓ 装配检查通过`，旧 DSH 插件 bundle/路由/串口帧检查通过 | 0 | — |

实际摘要行：
```
SUMMARY {"total":28,"failed":0,"screenshot":"...\\docs\\standalone-electron\\screenshots\\s1-standalone.png","userData":"...\\.smoke-RyVyYk","port":62559}
SUMMARY {"total":80,"failed":0,"screenshot":"...\\docs\\standalone-electron\\screenshots\\s2-save-open.png","userData":"...\\.smoke-s2-7hpL2B"}
SUMMARY {"total":57,"failed":0,"screenshot":"...\\docs\\standalone-electron\\screenshots\\s3-chat.png","userData":"...\\.smoke-s3-VRIHGt"}
```
`npm run test:s4` 的最终实际摘要：
```
SUMMARY {"total":28,"failed":0,"screenshot":"...\\docs\\standalone-electron\\screenshots\\s4-packaged.png","userData":"...\\.smoke-s4-jWarLQ"}
EXIT=0
```
回归后全部测试自己的 `.smoke-*` 临时 userData 已被脚本清理；本席结束时无 `electron`/`AiPi-Workbench`/测试 node 进程残留，也无 `.smoke-*`、`.userdata*` 目录残留。

### 8. 文档独立应用优先、历史存档与 `.gitignore` — PASS（测试/流程遗留见下）

- 根 [README.md](../../../README.md) 以独立 Electron 应用为首：开发启动/沙箱例外、Windows 便携打包、`test:*` 命令与实测数字、功能、数据位置与隐私、已知限制/未验证、目录、legacy 说明齐全；开头已改为“S1–S3 已双 PASS；S4 正在最终复验”（不再抢跑宣称 S4 完成）；文件数/计数已改 96、test:s4 28 PASS。
- 旧 DSH 插件 README 存档于 [docs/legacy-dsh-plugin.md](../../legacy-dsh-plugin.md)；[docs/PUBLISH.md](../../PUBLISH.md) 顶部仍有历史/不再当前发布路径声明。本席检查 markdown 相对链接：README、standalone/README、legacy 存档、PUBLISH、S4-evidence 均无失效链接；legacy 存档中原来的 `docs/PLUGIN-AUTHORING.md` 已修为同目录 `PLUGIN-AUTHORING.md`。
- [standalone/.gitignore](../../../standalone/.gitignore) 含 `dist/`、`.smoke-*/`、`.userdata*/`。`git check-ignore -v standalone/dist/BUILD-INFO.json` 命中 `standalone/.gitignore:4:dist/`；`git ls-files standalone/dist` 为 0 项；`git status --short` 不列 dist（也不列 `.smoke-*`）。根 `.gitignore` 不另写 `dist/` 也可以，因嵌套规则已覆盖构建产物。
- [standalone/README.md](../../../standalone/README.md) 的 S1–S4 标题、打包路径、约 368.6 MB 量级、26→已改 **28 PASS**、回归计数、未验证口径与实测一致；已注明默认桌面/AppData、原生对话框真人点击、真实 provider 未验证。
- [S4-evidence.md](S4-evidence.md) 已更新 builtAt/计数、时间约 17:45–17:58、PLAN §9 待双 PASS 后登记；最终复查时其 :15、:33 都为 386,482,934，无旧 93/932 数字残留。[S4-review.md](S4-review.md) 已更新为“第二轮复验 · 最终 PASS”并取代首轮报告；首轮旧数字只作为其历史说明/本报告的审计轨迹保留。

---

## 二、首轮阻塞与修复闭环（审计轨迹）

- **B1（阻塞，已闭环）**：修复前独立重建得到 93 / 386,480,590 只是 BUILD-INFO 写入前对 OUT 的计数，实际含两份根元数据的目录为 95 / 386,481,834 B；根 README:36 与 S4-evidence:15 把 93 当整个目录口径。按当时的交付元数据与文档事实不符，不能 PASS。实施者随后把 `build-dist.cjs` 改为“写完元数据后迭代计数至稳定并断言”，`s4-test` 加独立 `countTree` 断言，并复制项目 LICENSE、修正旧 README 链接、README-portable 路径/离线措辞、状态措辞与证据数字。
- **修复后独立结果**：96 / 386,482,934 B；BUILD-INFO=实际总数；exe/client 哈希一致；s4 28 PASS；S1–S3 28/80/57 PASS；根检查 0；副本探针 21/21。首次“932 vs 934”2 字节漂移也按上述冻结 README 后统一，最终复查证据无旧数字。
- **结论**：首轮发现的唯一阻塞已闭环，修复引入的新数字漂移亦已闭环；最终 **VERDICT PASS**。

---

## 三、剩余非阻塞问题 / 建议（不改变 PASS）

1. **测试断言质量（非阻塞，建议后续补强）**
   - `s4-test` 的 `AIPI_WORKBENCH_TEST_SAVE_PATH` 断言在该流程是弱断言：保存走已授权 session path，不经过 `needDialog`，即使 `TEST_HOOKS` 误开也不会写该 env 路径。它只能证明没有额外产物；四个测试入口中动态只证明了 `closeWindow`。其余由 `TEST_HOOKS=!app.isPackaged` 代码核对；若要动态验证 env 路径失效，需要另设不真的弹原生框的场景。
   - `s4-test` 的 console error 监听在 `Runtime.enable` 时页面已渲染完；启动早期错误理论上可漏采。本席探针在订阅后显式 reload 再验为空，覆盖了一次完整加载，但不能替代全程监控。
   - `载入后工程名 recent、无 dirty 且显示保存路径` 的名称含“无 dirty”，断言实际没检查 dirty 是否清除；本报告未把该名称当作 dirty 已验证。
   - 新的 `DSH_HOME` 哨兵是真实设置并确实未被创建，是有效进步；但“目录未创建”本身不能证明“从未读取已有 DSH 路径”，该结论仍由静态 require/源码核对与清空 DSH 环境补证，未做系统级文件访问监控。
   - `s4-test` 注释“（draft missing, session has text）”陈旧：种子的 session 没有 text，`session-load` 是自己读文件；不影响行为。
2. **流程状态**：[S4-review.md](S4-review.md) 已更新为第二轮复验 **PASS**（B1 闭环，无剩余阻塞，可进入 S4 登记）；本报告亦为 Tester PASS。PLAN §9 目前仍只有 S1–S3，root README 仍写“S4 正在最终复验”；待 lead 在双 PASS 后登记 §9/更新状态，这是流程收尾，不是产品阻塞。
3. **前述里程碑遗留（本轮未修，不因回归 PASS 而视为修复）**：1180 宽窗口 `.aipi-saved-path` 与居中工程名约 68 px 重叠；`writeDraft/saveSession` 非原子；window-state 无上限；will-quit 时 server close 未 await；tipLinked 文案仍称自动保存到文件；`view` 不参与 dirty；>10 万字符回复截断；200 会话上限用全局 fatal 且无删除入口；`getSettings` 回传 apiKey；坏 state 静默重置；API Key 明文存 userData（无 OS 密钥链）；响应体无硬上限；部分 S1–S3 测试含恒真截图/固定桩等。
4. **分发形态（S4 允许但非成品级）**：Windows x64 便携目录，不是安装器；无代码签名、无自动更新/卸载、exe 图标与版本资源未替换、未在干净 Win10/11 新机跑过。项目自身 LICENSE 本次已补进 `resources/app/LICENSE`（先前的打包建议已处理）。

---

## 四、未验证清单（不得当作 PASS 证据）

- **普通桌面默认启动 / 默认 `%APPDATA%\aipi-workbench`**：未验证。全部自动测试与本席探针都是 `--no-sandbox` + `AIPI_WORKBENCH_USER_DATA` 隔离目录；没有在普通用户桌面 token 下不带 `--no-sandbox` 双击，也没验证默认 AppData 写入/重启持久化。Windows 沙箱的这两个限制不当作产品缺陷，但不算已通过。
- **真实 OS 原生保存/打开对话框与未保存关闭确认框**：未由真人点击，也未在自动化里点原生对话框。打包验收走种子化 session/recent 授权路径；本席探针只补了真实最近文件 UI 路径。`dialog.showSaveDialog/showOpenDialog/showMessageBoxSync` 的交互结果未在打包态实测；“不弹原生对话框”是测试口径，不是声称原生对话框已通过。
- **真实 DeepSeek/第三方 provider**：未验证。无真实 API Key，只验证本地 mock OpenAI 兼容 provider；真实 HTTPS、模型名、配额、流式/工具调用/RAG 未测（实现为非流式）；API Key 明文在本地 userData。
- **平台/系统边界**：只测 Windows x64 当前机器；未测干净 Win10/11 新机、其它 Windows 版本/架构、多显示器边缘、最大化恢复、高 DPI、长路径、中文/特殊文件名、权限/杀软、系统 sleep 等。
- **打包 exe 全面回归**：S1–S3 的 28/80/57 项是开发入口的未打包 electron 回归；打包 exe 只跑了 `s4-test` 28 项和本席的副本 21 项探针，未在打包 exe 上重跑全部 S1–S3（例如规则编辑/新增、代码/预览切换、草稿损坏恢复、多轮错误/重试/21 会话重启、窗口记忆等全矩阵）。两者之间有 `resources/app` 资源复制、s4 流程与副本探针；没有证据表明有缺陷，但严格意义上不能写成“打包 exe 已验证 S1–S3 全部能力”。
- **未验证可执行运行**：无安装器/卸载器/签名/自动更新；双击行为只以 exe 命令行启动 + CDP 观测，未用普通用户交互式桌面会话实测；Electron 默认版本资源/图标未验证或未改。
- **无 DSH 的强证明边界**：已清 DSH 环境、隔离 userData、设置 DSH_HOME 哨兵并静态审计 require/资源；未做操作系统级文件访问跟踪来证明“从不读取任何机器上既有 DSH 文件/账号”。据现有静态与动态证据未发现 DSH 依赖。

---

## 五、清理与副作用

- 本席直接编辑/新增的唯一仓库文档是 `docs/standalone-electron/milestones/S4-test.md`；临时探针脚本/结果与复制产物均在工作区外临时目录或已删除。未修改实现、测试或证据文件。
- 测试脚本按设计重写了生成的 `docs/standalone-electron/screenshots/*.png`（回归截图，s4-packaged.png 仍为 1424×861 的有效图）；本席重建了本应 gitignore 的 `standalone/dist/`（最终由实施者/流程再次重建，计数与 hash 已在上面记录）。这些是运行产物，不是源码改动。
- 结束时清理了本席的临时副本（`D:\s4-tester-tmp` 与工作区临时目录）；最终检查无残留 `.smoke-*`/`.userdata*` 目录、无 `electron.exe`/`AiPi-Workbench.exe`/测试 node 进程。

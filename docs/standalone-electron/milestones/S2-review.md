# S2 独立评审报告（第五轮最终复验）· 工程文件与桌面数据生命周期

- 评审角色：同一独立 Reviewer（子智能体 `s2-reviewer`，未参与实现、本轮未改实现）
- 评审时间：2026-12-15 17:27 起（Asia/Shanghai）
- 审查基线：[PLAN.md](../PLAN.md) v1.0 §6、[S2-evidence.md](S2-evidence.md) §4–§7、[s2-smoke.out](evidence/s2-smoke.out)、[s2-save-open.png](../screenshots/s2-save-open.png)。本文件取代前几轮报告。
- 本轮对象：`lib/client.js` 的 B8 草稿基线修复（`draftFp`）、新增的 B7/B8 测试、README。main/server/preload 本轮未再改。DSH 0.3 会话适配仍属既有改动，只做静态兼容复核。

## VERDICT

**PASS（限 S2 范围；无剩余阻塞，可进入登记流程——仍须与 Tester 双 PASS）**

第四轮 Tester 的 **B8（全新工程干净关闭 → 同 userData 重开变 dirty）已闭环**。本席独立探针：全新空 `.aipi` 草稿（`meta.name=""`）→ 干净关闭（无测试关闭选项、exitCode 0）→ 同 userData 重开 1.8s 后，`未命名工程` 无 `•`、4 节点、`savedPath=""`。同时 **有文件绑定的 dirty 语义无回归**：文件 A 保存 4 节点→改成 5 节点且草稿落盘→重启后仍显示 `A •`、5 节点、savedPath 为 A、磁盘 A 仍 4 节点。  
`test:s2` **80 PASS**、`test:smoke` **28 PASS**、根 `check.mjs` 通过，均为本席复跑。**PASS 结论明确维持。**

## 一、B8 复验（本席独立探针）

探针为仓库外一次性脚本，隔离 userData 在 `standalone/.review5-*`，结束全部清理，无实现/证据输出改动。

```
=== A: B8 fresh untitled autosaved draft -> clean close -> reopen same userData ===
first launch: draftExists=true draft meta={"name":""} uiName="未命名工程" nodes=4
clean close (no TEST_CLOSE_CHOICE) exited=true exitCode=0
reopen: uiName="未命名工程" nodes=4 savedPath="" draftNodes=4
=== B: file-bound dirty after restart must stay dirty ===
before kill: uiName="A •" draft nodes=5 file nodes=4
reopen with session baseline: uiName="A •" nodes=5 savedPathHasA=true file nodes=4 consoleErrors=0
CLEANUP 2 remaining=0
```

- **B8 闭环**：`lib/client.js:1319-1358` 在草稿 `applyProject(draft,null)` 成功后保存其返回的 `draftFp`；当 `session-load` 没有 session 绑定（且草稿有效）时，把 `savedFingerprint=draftFp` 并清 dirty。这样空 `meta.name` 回退显示「未命名工程」不再使草稿与自己基线不等。78→80 PASS 的新增断言「全新工程干净关闭后重开仍不 dirty（未命名草稿恢复）」本席复跑通过。
- **有文件绑定的基线没被放错**：`:1333-1346` 仍优先使用 `s.fingerprint`（来自 session 的已保存文件基线）；B8 新增分支只在无 session path 时生效。探针 B 的「磁盘 4 节点、草稿 5 节点、重启仍 `A •`」证实未保存改动仍保持 dirty；78 项原有的编辑→`•`、保存清除、重启干净基线、R1/R2/B6 回归也继续通过。
- **语义取舍**：没有已保存文件绑定的 untitled 草稿被当作它自己的当前基线（显示名「未命名工程」、无 `savedPath`、无 `•`），表示「与上次恢复的草稿一致」而非「已存成 .aipi」；界面仍有 `tipLocal`/保存引导，草稿本身未丢。合理，不阻塞。若 session 存在但 `fingerprint` 不是字符串，会退回 `draftFp`（可能掩盖与文件的差异），但当前 `session-save` 总写指纹，属边界残余。
- **误触确认**：B7/B8 探针都在不设置 `AIPI_WORKBENCH_TEST_CLOSE_CHOICE` 的情况下让全新/未命名恢复会话以 `closeWindow` 退出（exitCode 0），未触发原生未保存确认；而带未保存文件修改的会话仍显示 `A •`（应提示）。真实原生确认框本身未真人点击，仍是已披露残余。

## 二、本轮复跑

| 项 | 结果 |
|---|---|
| `node --check`（main/preload/server/launch/smoke/s2/boot/start/lib client） | 全部 OK |
| 仓库根 `node scripts/check.mjs` | exit 0（不覆盖 standalone 分支） |
| `cd standalone; npm run test:s2` | **80 PASS / 0 FAIL / exit 0**（本席复跑；含 1 项恒真的截图步骤） |
| `cd standalone; npm run test:smoke` | **28 PASS / 0 FAIL / exit 0**（本席复跑；token 已打码） |
| 本轮临时文件 | 探针目录与输出已清理；未改实现。复跑时的其他并行 `.smoke-*` 目录未触碰 |

## 三、前几轮结论的最终状态

| 项 | 最终状态 |
|---|---|
| B1 icon/`__proto__` 白屏 | 已修（safeIcon、readInstalled normalize；内置重复过滤、remove validator 已在 R5 补） |
| B2 渲染层任意路径写 | 已修（authorizedWritePaths，未授权被拒；session/recent 只由主进程写）；未见渲染层绕过 |
| B3 dirty/草稿、R1/R2 | 已闭环：普通时序 dirty、首存 `meta.name`、缺失/损坏草稿读取 session 文件回退、打开后快速退出草稿同步；本席前几轮 P1/P2 与 80 项均验证 |
| B4 最近文件/路径/关闭确认 | 功能已接入并测试；R3 视觉重叠仍在（见四）；真实原生弹窗未真人点击；放弃关闭/草稿丢弃/重启恢复在 B6 测试钩子路径通过；`will-quit` host 关闭已修 |
| B5 畸形 rule/节点 | 已修并测试（对象型 event 被滤，页面不崩） |
| B7 全新 userData 首启 dirty | 已闭环（第四轮本席探针 + 78/80 项）；`view` 已从 fingerprint 排除 |
| B8 全新工程干净关闭后重开 dirty | **已闭环**（本轮本席探针 A + 80 项新增断言） |

## 四、非阻塞残余（记录为 S4 前处理，不改变 PASS）

1. **R3 布局只部分修好（中/UI）**：按钮已单行（1180 下 top 6–7、高 29–31），但 1180 宽（内容区 1164）时 `.aipi-proj-wrap` x=386…520 与 `.aipi-saved-path` x=284…454 **重叠 68×28px**；1024 最小宽下重叠 **110×28px**，路径只有 148px/scrollWidth≈650。官方截图顶栏仍能看出工程名与路径叠字；`.aipi-proj-wrap` 是绝对居中，内容增多后压到路径。测试只验证按钮 top/height，没有「可见文本矩形不相交」断言，也不测 1024。建议改布局并补断言。
2. **跨文件持久化仍非原子**：打开/保存的 `writeDraft` 与 `saveSession` 是两个独立 IPC（`lib/client.js` 打开/保存分支），窗口已很小但崩溃在两者之间或 `session-save` 返回失败（返回值未检查）仍可能留下「新草稿 + 旧 session 路径」。草稿/session 的 5MB 上限也会让超大工程失去文件关联（不会误覆盖）。建议合并主进程写事务、检查返回值、给草稿记录 ownerPath。
3. **原子写/退出清理**：draft、window-state、session、recent、用户 `.aipi`、插件清单仍直接写；断电容错不足。窗口状态 width/height 仍无上限；`will-quit` 的 `h.close()` 未 await、无 `closeAllConnections`。
4. **真实桌面行为未验证**：原生保存/打开框与原生关闭确认框未真人点击（实施者已披露）；取消/Quit 菜单路径未动态覆盖；普通 Windows 用户、普通 token、默认 `%APPDATA%\aipi-workbench`、多显示器/最小化/长路径/中文名、杀软、打包（S4）均未验证。全部自动化仍是工作区临时 userData + `--no-sandbox` + env 桩。
5. **文案/测试细节**：`tipLinked` 仍写「自动保存到该文件」，而 dirty 时 standalone 自动保存只写草稿。README 标题已改为「（S1–S2）」、preload 目录说明已更新、smoke token 已打码（前轮核实）；但 80 项仍含恒真的 `S2 截图保存` 步骤，「无需新对话框」仍无法由固定 env 桩区分是否真的未弹框；窗口状态仍靠测试手工灌 `1180×760`，两次会话仍 `taskkill /F`；无旧内置同名目录的专门回归测试；`launchApp` 仍晚于页面加载 attach `Runtime` 监听。Quit 菜单取消、关闭确认取消(0)、原生 dialog 均无自动覆盖。
6. **开发态测试钩子**：`closeWindow` 仅 `TEST_HOOKS=!app.isPackaged` 可用；打包构建中 handler 首行返回 `ok:false`，关闭选择 env 仅 `TEST_HOOKS && env !== undefined` 时生效（`main.cjs:22-23,145-147,207-212`），未发现打包产品绕过。未打包 dev 中 `AIPI_WORKBENCH_TEST_CLOSE_CHOICE=1` 等仍可改变行为，属 dev/test 残余；文档已说明测试专用。`session-load` 在读文件前先授权路径（失败仍留集合）建议改为读成功后再授权；多数 `ipcMain.handle` 仍未统一验证 sender（单窗口/CSP/沙箱下风险低）；`session.fingerprint` 缺失时的回退见第一节。

## 五、给 S3/S4 的建议

1. S2 登记备注保留上述非阻塞，尤其 R3 视觉重叠、原生 dialog 未点击、默认路径/普通 token 未验证；不得写「布局完全正确」「原生对话框已实测」。
2. S3 前若继续改 session/draft，把「路径 + 基线指纹 + 草稿」做同一持久化单元/事务，检查写入结果；草稿带 ownerPath；改原子写并补返回值错误提示。修 R3 加 1024 与文本 rect 不相交断言。
3. S3 独立对话沿用显式独立组件，不触碰 `uiWorkspace`；provider 请求放主进程窄 IPC；key `safeStorage`/userData、不进日志/错误/渲染；不要为直连放宽 CSP。S3 的历史与设置也采用 schema 校验和原子写。
4. 测试桩逐渐改为可注入/可计数依赖，避免固定路径掩盖「是否重弹/是否点击确认」；补真实普通桌面一次手工验证记录。

## 六、给 lead 的一句话

**第五轮最终 VERDICT：PASS（无剩余阻塞，S2 可登记，仍需与 Tester 双 PASS）。** B8 已闭环：全新未命名草稿干净关闭再开保持无 `•`，同时对有文件绑定的重启未保存改动仍显示 `A •`，基线分支没有混用。80/28/check 复跑通过；第四轮 PASS 结论维持；非阻塞只剩 R3 布局重叠、跨文件非原子/原子写、原生弹窗未真人点击等，建议列入登记备注并在 S4 前处理。

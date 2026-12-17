# S2 独立测试报告 · 第五轮复验（最终） · 工程文件与桌面数据生命周期

- 测试角色：同一独立测试者（`s2-tester`，未参与实现，**未改产品代码**）
- 测试时间：2026-12-15 17:26–17:29（Asia/Shanghai）
- 依据：[PLAN.md](../PLAN.md) §4/§6、[S2-evidence.md](S2-evidence.md) §7、当前工作区实现（含未提交改动）
- 方法：复跑全部命令；审读本轮 `lib/client.js` 草稿恢复基线改动；临时独立探针（真实 Electron + CDP + Win32 `WM_CLOSE` + 主进程 inspector 运行期桩/日志，均不写产品源码）。探针与临时 `.smoke-s2-r5-*` userData 已全部清理；结束无残留 Electron 进程。测试脚本按设计重写 `screenshots/` 下两张截图。

## VERDICT

**PASS（仅 S2 范围；本席未发现遗留阻塞）**

上一轮唯一阻塞 **B8 已关闭**：
- 全新 userData 首次启动无 `•`；未编辑关窗不弹未保存确认；新建不弹确认且干净。
- **未命名草稿关闭后重开（两次循环）都和首次一样 clean**；再关窗同样没有确认框；「新建 → 干净关窗 → 重开」也是 clean。
- **有 session 的未保存修改仍是 dirty**：保存 4 节点 → 加节点到 5（草稿 5、磁盘 4、`project •`）→ 强杀重启仍 `project •`、5 节点、磁盘 4；点保存覆盖同一授权文件到 5、清 dirty。

本轮 80 项、smoke、根 check 全部通过，前几轮关闭的 B1/B2/B6、D1、R1/R2/R3/R4/R5 均未回退。本 PASS 不把以下未验证项称作已通过：真实 OS 保存/打开/关闭确认弹窗的真人点击、普通桌面默认 token 与默认 `%APPDATA%\\aipi-workbench`、打包产物中测试钩子的关闭、最大化/多显示器、草稿写中崩溃原子性、S3/S4。

---

## 1. 实际复跑命令与结果

工作目录：`AiPi-Workbench/standalone`。

| 命令 | 实际结果 |
|---|---|
| `npm run test:s2` | **exit 0，80 PASS / 0 FAIL**；`SUMMARY {"total":80,"failed":0,"screenshot":"…\\screenshots\\s2-save-open.png","userData":"…\\standalone\\.smoke-s2-Ik6PpY"}` |
| `npm run test:smoke` | **exit 0，28 PASS / 0 FAIL**；`SUMMARY {"total":28,"failed":0,"screenshot":"…\\screenshots\\s1-standalone.png","userData":"…\\standalone\\.smoke-y3Jsgr","port":49616}`；URL 详情 `http://127.0.0.1:49618/?token=…`（token 已打码，无完整 token） |
| `node --check` main/preload/server/launch/smoke-test/s2-test/renderer boot+start/`lib/client.js`（9 文件） | 全部 OK |
| `cd AiPi-Workbench; node scripts/check.mjs` | **exit 0**；装配检查通过（aipi-workbench、inject `[slots,uiWorkspace]`、两座位、disposer 2 个、宿主工具/路由/桌面端适配仍在） |

80 项相对 77/78 新增的是 B7 首启断言与 **B8** 断言（`PASS 全新 userData 首次启动等待布局稳定后不误显示 dirty :: 未命名工程`、`PASS 初始草稿已由 autosave 防抖写出`、`PASS B8 全新工程干净关闭后重开仍不 dirty（未命名草稿恢复） :: 未命名工程`）；既有 R1/R2/B6/R4/R3/R5 及所有旧断言仍 PASS，不是只改计数。

---

## 2. 第五轮独立探针（不依赖 s2-test 的断言）

探针只设 `AIPI_WORKBENCH_USER_DATA` 隔离，**不设任何 `AIPI_WORKBENCH_TEST_*`**；dialog 方法只在主进程运行期打桩/写 JSONL 日志。使用真实 Win32 `WM_CLOSE` 给主窗口。

### 2.1 A · 未命名草稿：首启 → 关 → 重开 → 再关 → 再重开

```
A.firstStart       name "未命名工程", nodes 4, draftMeta {"name":""}, session:false
A.close1 (WM_CLOSE + showMessageBoxSync 日志桩)
                   exited:true, exitCode:0, msgs:0
                   log=[window-close-event, window-closed-event, app-before-quit, app-will-quit]
A.reopen1 (同一 userData，等 1600ms)
                   name "未命名工程", nodes 4, draftMeta {"name":"未命名工程"}, session:false,
                   pageErrors:[], consoleErrors:[]
A.close2 (WM_CLOSE) exited:true, exitCode:0, msgsTotal:0
A.reopen2          name "未命名工程", nodes 4, draftMeta {"name":"未命名工程"}   （仍未 dirty）
```

结论：B8 的首轮复现（重开变 `未命名工程 •`）**已不再出现**；草稿 `meta.name` 从空串到显示名的规范化不会再把 baseline 弄坏。两次干净关窗桩消息计数都为 0，没有误弹未保存确认。`applyProject(draft).fingerprint` 在无 session 时被设为 baseline 后，第二次重开也保持 clean（没有「只修一次」的问题）。

### 2.2 B · 新建 → 关 → 重开

全新 userData B，首次启动 `未命名工程` 4 节点；页面内仅测试探针覆盖 `window.confirm` 计数并点「新建」：

```
B.afterNew  confirmCalls:0, name "未命名工程", nodes 1, draftMeta {"name":""}, session:false
B.close1    WM_CLOSE → exited:true, exitCode:0, msgs:0
            log=[window-close-event, window-closed-event, app-before-quit, app-will-quit]
B.reopen1   同一 userData → name "未命名工程", nodes 1, draftMeta {"name":"未命名工程"}, session:false
B.close2    WM_CLOSE → exited:true, exitCode:0, msgsTotal:0
```

结论：**新建后未保存项目干净关闭、重开也 clean**；新建无 `window.confirm`，重开关窗无误弹确认。首轮要求的「新建不弹确认或至少 not dirty」由 confirmCalls=0 + 无 `•` + 无 msg 三项共同证成。

### 2.3 C · 有 session 的未保存修改仍须 dirty（本轮修复不能把它洗白）

独立 userData C，主进程运行期 save dialog 桩返回 `C/project.aipi`：

```
保存 4 节点:            name "project", path …/project.aipi, nodes 4, disk 4, session exists
加温湿度并等 autosave:  draft5=true, nodes 5, name "project •", disk 4
taskkill /F 强杀 → 重启：name "project •", nodes 5,
                        path …/project.aipi, draftNodes 5, diskNodes 4,
                        pageErrors:[], consoleErrors:[]
点保存:                 diskNodes 5, name "project"（clean），save-dialog 次数=1（首次保存）
```

结论：有 session 指纹时仍以已保存文件的指纹为基线，**草稿里的未保存修改跨强杀重启仍 dirty**；保存后覆盖已授权文件并清 dirty。新的「无 session 时把 draftFp 设 baseline」分支没有误伤这条语义。`save-dialog` 只调用一次也说明重启后的保存走了 session 授权的同一路径。

---

## 3. 逐条 S2 验收/覆盖表（截至本轮）

| 要求 | 结论 | 最终依据 |
|---|---|---|
| 原生 `.aipi` 打开/保存 IPC（dialog.showSaveDialog/showOpenDialog + fs，preload 白名单） | **PASS（调用边界）** | 二/三轮主进程运行期 dialog 桩：保存/打开参数、取消、另存为、覆盖同路径不重弹框、首次 meta.name 修正均验证；**真实 OS UI 没被点击** |
| 打开/保存/另存为后内容与元数据 | **PASS** | 首轮实存往返字段一致；后续首次保存 meta 修复、R2 立即 flush、session 授权保存等均 PASS |
| 未授权 path 不能写；授权只来自 dialog/open/最近/会话恢复 | **PASS** | 第二轮独立探针 save/session/recent 未授权拒绝、授权后成功；`authorizedWritePaths` 未回退，二轮后 80 项相关 PASS |
| 自动保存写 userData/autosave.aipi；草稿不清 dirty；跨端口/重启/崩溃恢复 | **PASS** | 首轮跨随机端口/强杀恢复；二轮 dirty 指纹；三轮 R1/R2；本轮 A/B/C 继续成立 |
| dirty 语义：首启 clean；建新 clean；未编辑关窗不误确认 | **PASS（B7 已修）** | 本轮 A/B：首启 0/500/1600/2300ms 无 `•`；new confirmCalls=0；`WM_CLOSE` 无 msg、exit 0 |
| **未命名草稿/新建草稿关闭后重开 clean** | **PASS（B8 已关闭）** | 本轮 A/B：重开 1600ms 无 `•`、节点数保持，close 两次 msgs=0；draft meta 规范化后仍 clean |
| 有 session 的未保存修改跨重启仍 dirty，保存后清 dirty | **PASS** | 本轮 C 独立探针：`project •` 5 节点/磁盘 4 → 重启仍 dirty；保存后磁盘 5 clean，无重复 save dialog |
| R1 草稿缺失/坏 JSON → session 文件回退、不 dirty、不覆盖 | **PASS** | 三轮独立探针 + 80 项仍 PASS；本轮 C 与 A 的路径分流（有/无 session）也正确 |
| R2 打开后 <900ms 强杀仍恢复 B | **PASS** | 三轮独立探针（32ms 看到 B、285ms 杀、重启 B4 clean）+ 80 项 R2 80ms PASS |
| B6 关闭确认取消留窗、放弃退出、草稿丢弃、重启回已保存文件 | **PASS** | 三轮真实 WM_CLOSE + dialog 桩 nextMsg=0/1（exit0、draftExists false、重启 B4 clean）；本轮 80 项对应全部 PASS |
| R4 放弃后忽略晚到 draft-write 并删草稿 | **PASS** | 三轮 WM_CLOSE 放弃日志/草稿不存在/重启一致；80 项 PASS |
| R3 1180 宽工具栏单行；R5 内置优先、非法 remove 拒绝 | **PASS** | 三轮/四轮输出：top 差 ≤3、高度 <36；R5 直接 server 探针 builtin source / remove 400；server.cjs 未变 |
| 保留名变体、icon 白名单/legacy 归一化、坏 rule 不白屏、UTF-8 跨块 | **PASS** | 二轮直接 server/UI 探针 + 80 项对应全 PASS；本轮未回退 |
| HTTP cookie/Host/Origin/Content-Type 防护 | **PASS** | 首轮直接原生 http 全矩阵；80 项 401/403/415/合法安装 PASS，相关 server 防护未变 |
| 窗口大小位置记忆、单实例 | **PASS（有边界）** | 首轮真实 Win32 MoveWindow→state→close→重启一致；80 项通过（窗口位置仍以手写状态文件验读回）；单实例 80 项/首轮探针通过 |
| 无 `dsh` 字段/无 DSH 依赖/DSH 兼容退回旧逻辑 | **PASS** | 根 check exit0、9 文件 node --check、require 静态扫描；`aipiDesktop` 缺失分支仍原 localStorage/File System Access |
| 权限处理器默认拒绝 | 静态 PASS / 未运行 | handler 返回 false；未做实际权限请求运行验证 |
| 无 console error/未捕获异常 | **PASS（已观测）** | 80 项两次会话/多次探针 pageErrors/consoleErrors 为空；smoke console 空断言 PASS |
| 真实 OS 保存/打开/关闭确认 UI 实际点击 | **未验证（非阻塞）** | 只用隔离 env/主进程运行期 dialog 桩；CUA 审批限制未变，本轮未点原生框；不声称已验证 |
| 普通桌面默认启动/默认 `%APPDATA%\\aipi-workbench`、打包后测试钩子关闭 | **未验证（非阻塞）** | 测试全部隔离 userData + `--no-sandbox`；`TEST_HOOKS=!app.isPackaged` 与 close-window 钩子仅静态读 |
| 打包分发、S3 AI、S4 | 不在 S2 | — |

---

## 4. 残余风险 / 非阻塞项（不改变 PASS）

1. **真实 OS 弹窗**：保存/打开与关闭确认的窗口本体未被人类点击；B6 及所有 dialog 调用的证据来自运行期方法桩和返回值模拟。实际显示/键盘操作/覆盖确认等桌面环境问题仍属未验证。
2. **默认 AppData / 普通桌面 token**：`%APPDATA%\\aipi-workbench` 的可写性、默认启动（sandbox 开启）与跨重启尚未实测；仅显式隔离 userData + `--no-sandbox` 成立。
3. **旧用户数据迁移未验证**：`session.json.fingerprint` 无版本字段；旧版写入的指纹若含 `view`（现在已从指纹删除），已有 session 重开可能出现一次误 dirty，保存一次即可重写。S2 尚未发布、测试用全新 userData；作为发布前注意事项，不是本轮阻塞。无 fingerprint 的旧 session 按实现以草稿为基线（不会误 dirty，但也不提示草稿与旧文件的差异）。
4. `view` 不参与 dirty 是修复 B7 的明确取舍：只改预览/代码模式或栏宽不会触发未保存提示；草稿与保存仍会落盘这些 view 状态，未发现数据丢失。
5. 自动保存草稿仍非原子写（writeFileSync 直写）；写中崩溃、损坏草稿、900ms 与显式保存竞态、旧指纹迁移未做系统级验证。`authorizedWritePaths` 只增不减；session/recent 为同用户普通文件，其本地篡改不在威胁模型内。
6. 窗口最大化/最小化/多显示器/长路径/中文文件名的系统回归、权限运行验证、S3/S4 均未验；`s2-test` 的截图 check 仍恒真、窗口位置仍靠手写 window-state 文件验读回、无「新端口≠旧端口」断言；这些是测试方法的局限，不掩盖本轮独立探针已确认的行为。

## 5. 测试质量复核（最终）

- 80 项新增的 B8 断言实际检查的是重开后的 DOM 名称不含 `•`，并先真实等 autosave.aipi 写出、以 taskkill /F 结束第一次启动，再重启同一 userData；它不是恒真。`npm run test:s2` 完整重跑输出 80 PASS / exit 0。smoke 的 URL token 已打码且仍验证 127.0.0.1 随机端口。根 check 通过。
- 我的独立探针覆盖了 s2-test 未覆盖的「未编辑干净 `WM_CLOSE` 不出现 showMessageBoxSync」「新建不弹 confirm」「重开第二次仍 clean」「有 session 的未保存改动重启仍 dirty」；结果与 s2-test 的 80 PASS 一致。
- 仍建议（非阻塞，可作后续测试强化）：把本轮 A/B/C 的干净关窗无 msg、新建 confirmCalls=0、session 未保存 dirty 持久化加入正式回归；把窗口位置改为真实移动与状态文件读写、给重启端口不同加断言、加另存为运行时和最大化/多显示器覆盖。

## 6. 结论

**VERDICT: PASS（S2 工程文件与桌面数据生命周期）**

在本测试环境、S2 范围的证据下，无遗留阻塞：B8 已修且通过两个独立场景（未命名草稿重开 clean、新建→关→重开 clean）；B7/B6、R1/R2 与此前全部修复未回退；有 session 的未保存修改仍正确 dirty。PASS 不含已验证原生 OS 对话框点击、普通桌面默认 AppData、打包后钩子关闭或 S3/S4。

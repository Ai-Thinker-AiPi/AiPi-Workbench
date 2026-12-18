# 小安派工作台 · 交接后待办（BACKLOG）

> 更新：2026-12-17。状态基线：S1–S4 已通关（见 `docs/standalone-electron/PLAN.md` §9）。
> 本文件把 `HANDOFF.md` §6、`REQUIREMENTS.md` §6 与各 `docs/standalone-electron/milestones/S*-review.md` 的「非阻塞残余」合并为可执行待办；需要拍板的事项对应 `docs/DECISIONS.md` 的 Q-01…Q-09。
> 优先级：**P0** 正式对外交付前必须完成 / **P1** 影响体验或产品闭环 / **P2** 工程化与后续增强。
> 完成标准一律可客观验证（自动断言、可复现命令 + 客观读数、或带截图的验收记录）；不写「体验流畅」「响应迅速」这类不可验收表述。做完把对应行移到文末「已关闭」。

## P0 · 正式对外交付前必须完成

| ID | 待办 | 现状 / 证据 | 完成标准 | 依赖 |
|---|---|---|---|---|
| B-01 | 普通 Windows 桌面全流程实测并留验收记录 | HANDOFF §5：默认 `%APPDATA%`、原生保存/打开/关闭确认、开始菜单/桌面快捷方式、卸载器均未由普通 token 真人验证；本机必须加 `--no-sandbox` | 在一台干净 Windows 按 `docs/standalone-electron/ACCEPTANCE-CHECKLIST.md` 逐项走完，PASS 项附截图；FAIL 项转本表；另一台机器复验是否仍需 `--no-sandbox` | 测试机；Q-06 |
| B-02 | 发布流程与产物归档 | `dist/` 被 `.gitignore` 忽略；无 tag / GitHub Release / CHANGELOG；`BUILD-INFO.json` 不入库；exe 与安装器未签名 | 打 `v0.1.0` tag；Release 附安装包、便携包、SHA-256、`BUILD-INFO.json`；写明签名状态与 SmartScreen 预期 | Q-07 |
| B-04 | `writeDraft` + `saveSession` 合并为一次事务 | S2-review #2：两者是独立 IPC，`session-save` 失败返回值未检查，崩溃在中间可能「新草稿 + 旧 session 路径」 | Given 保存/打开/退出在任一时刻中断，When 重启，Then 草稿与 session 指向同一工程或回退到一致基线；主进程单 IPC 落盘并检查返回值，补故障注入测试 | 无 |
| B-05 | API Key 不再回传渲染层 | S3-review R2：`getSettings()` 把 `apiKey` 回传用于设置表单；任一渲染层脚本可读到 key | `getSettings` 只返回 `{baseUrl, model, hasApiKey}`；保存时留空表示不修改；补断言「key 不出现在页面可读设置对象与 DOM」；中期评估 Electron `safeStorage` | Q-08 |
| B-06 | 200 会话上限边界与删除入口 | S3-review R1：上限提示走全局 `fatal`，跨会话残留，点「重试」会重发已完成会话；文案让用户删旧会话但本版无删除入口 | 上限提示为可关闭通知且不带「重试」；`retry()` 只对请求错误生效；提供单会话删除（或按时间淘汰）并补回归 | 无 |
| B-07 | AI 响应体硬上限与取消生成 | S3-review R3：`await response.text()` 无字节上限（4 MiB 回复仍 `ok:true`）；无停止生成；README 已披露 | 流式读取并设 1–2 MiB 硬上限，超限给可读错误；用户可取消在途请求；补超限与取消回归 | 无 |

## P1 · 影响体验或产品闭环

| ID | 待办 | 现状 / 证据 | 完成标准 | 依赖 |
|---|---|---|---|---|
| B-08 | 数据损坏隔离与保存失败可见 | S3-review R5：`readJson` 异常→静默重置，随后被空 state 覆盖；`chat.js` 忽略 `saveState` 的 `ok:false` | 载入失败先把坏文件改名为 `.bad` 并提示；保存失败在 UI 可见；补损坏恢复回归 | 无 |
| B-09 | 配置校验收口 | S3-review R6：`loadSettings` / `send` 不校验 `baseUrl`（手改 `chat-settings.json` 可绕过保存时的 https 限制）；`/chat/completions/` 尾斜杠不规范化 | 载入与发送前同样校验并给可读错误；「非 loopback 必须 https」的取舍写进 README 与设置页提示 | 无 |
| B-10 | 写出原子性、退出清理与状态上限 | S2-review #3：draft/session/window-state/recent/用户 `.aipi`/插件清单直接写；`window-state` 宽高无上限；`will-quit` 的 `server.close()` 未 await | 关键 JSON 写临时文件再 rename；窗口尺寸夹到显示器范围；退出等待 server 关闭；补单测或探针 | 无 |
| B-11 | 真实 provider 冒烟 | README：本机无 Key，只验证过本地 mock（请求格式 / 401 / 429 / 网络 / 超时 / 重试） | 用测试 Key 完成一次真实 DeepSeek 往返与一次错误 Key，记录日期、模型、结果；Key 不入库、不入日志、不入截图 | Q-05 |
| B-12 | 设备 / Agent 通道（「连接设备 / 下发到设备」变真） | FR-15：`/aipi-workbench/agent/poll` 恒返回 `[]`，工具栏按钮是原 UI 演示；无协议文档 | 先出协议方案（串口 / BLE / CLI、指令集、`.aipi`→下发内容映射）；再实现至少一种本地通道，端到端可观察 | Q-02；真机 |
| B-13 | `.aipi` schema 与版本迁移 | HANDOFF §6：无独立版本化 schema 文档与迁移策略 | 文档写清字段与约束（`version, host, channels, rules, meta` 等）、各 version 兼容与迁移规则；补「旧版本样例文件打开」回归 | Q-02 |
| B-14 | 测试防线补强 | S4-review R1/R2：save-path 测试未真正走到 dialog 分支、dirty 断言名实不符、console 仅 attach 后采集；S3-review 建议吸收 Tester 探针 | 删除/改写恒真断言；把 S3 的 in-flight 双会话、超时、重定向、响应体上限、损坏 state 并入 `s3-test.cjs` | 无 |
| B-15 | 指标与埋点基线 | REQUIREMENTS §6：粘性没有量化指标；当前完全本地、无遥测、无埋点 | 先定北极星与 3–5 个过程指标（Q-01），再决定是否做显式 opt-in 的匿名埋点；不采集工程内容 | Q-01、Q-04 |
| B-16 | 流式输出与体验项 | S3 已知限制：非流式、60s 超时、无停止生成 | 流式显示（可中止、失败可重试不丢输入）；首字延迟与时延有记录 | B-07 |
| B-23 | 1024 窄窗口约束恢复/缩窄后的 `leftWidth` | B-03 独立评审 N4：`applyProject` 仅把 `leftWidth` 夹 180–420；1440 下保存 leftWidth=420 的工程在 1024 恢复或由宽缩窄时超出内容宽约 152px，聊天被裁；工具栏本身不受影响，非 B-03 引入 | 1024 下恢复 1440 保存的 leftWidth=420 或从宽拖后缩窄，不出现水平溢出；补 CDP 断言并回归 B-03 工具栏几何 | 无 |

## P2 · 工程化与后续增强

| ID | 待办 | 现状 / 证据 | 完成标准 | 依赖 |
|---|---|---|---|---|
| B-17 | 拆分 `lib/client.js`（约 3000 行手写 React bundle） | HANDOFF §6：单文件、无构建、无类型；独立版与旧 DSH 分支共用 | 拆出模块后 smoke / s2 / s3 与新增 UI 回归全部通过；或至少加类型检查与关键路径单测 | 无 |
| B-18 | UI 回归自动化 | 现为 CDP 脚本，无 1024 / 1180 截图基线，无跨机器稳定性验证 | 关键流程（启动 / 画布 / 保存 / 对话 / 设置）进入统一回归脚本并产出截图基线；CI 可运行或明确标注人工步骤 | CI |
| B-19 | 插件生态与示例 | 仅内置 9 个 + 本地安装；无示例插件、无发布/审核/撤销流程 | `docs/PLUGIN-AUTHORING.md` 配套一个可安装示例；更新检查有 UI 入口；写清第三方插件信任边界 | 无 |
| B-20 | 多平台 / 自动更新 / 安装体验 | 仅 Windows x64 便携目录 + Inno 安装器；无自动更新、无文件关联 | 明确是否只支持 Windows；评估 electron-builder / electron-updater 与静默更新风险 | Q-07 |
| B-21 | 证据脱敏与归档 | `docs/desktop-adaptation/` 含 `D:\Users\Seahi\...` 个人路径与桌面 OCR 文本；旧路线证据与现行主线混放 | 旧路线证据移 `docs/archive/` 并脱敏；当前主线证据只保留可复现命令与去敏输出 | 无 |
| B-22 | legacy 物理搬迁（可选） | 根目录仍是旧 DSH 插件（`index.js` / `package.json` / `cordis.patch.yml` / `locale/`），新工程师易误认主入口 | 按 `docs/LEGACY-MIGRATION.md` 方案 B 搬到 `legacy/dsh-plugin/`，并同步改 `scripts/check.mjs` 与文档链接；搬迁后 `node scripts/check.mjs` 与全部 standalone 测试通过 | 无 |
| B-24 | 共享工具栏的英文/legacy 布局与 `664px` 耦合 | B-03 独立评审 N1/N6：`lib/client.js` 的固定 `100cqw - 664px` 按中文右侧组 322px 预算写死；英文右侧组约 393px，legacy 下会重叠，且 legacy 不加载 `theme.css` 的 saved-path/recent 样式；旧的绝对定位版本在 legacy 同样有重叠。当前 standalone 固定 zh-CN，故不阻塞 B-03 | 若 legacy/英文仍在交付范围：按实际右列内在宽度布局（不写死 664）、共享所需样式、补 en 验收；若不维护：在 README / HANDOFF 明确仅中文 standalone 受支持并把 legacy 移出当前交付声明 | 产品范围确认 |

## 建议推进顺序（不含工期承诺）

1. 基线固化：按 `docs/GIT-BASELINE.md` 提交并打 `v0.1.0` tag、push。
2. 真实桌面收尾：B-01 → B-02（先能装、能用、能留证据，再谈发布）。
3. 稳定性与安全债：B-04 → B-05 → B-06 → B-07。
4. 产品闭环：先拍板 Q-02 / Q-05，再做 B-12 / B-13；同期做 B-08 ~ B-11。
5. 工程化：B-14 起；B-15 取决于 Q-01 / Q-04。

## 已关闭（不要重开）

- S1–S4 全部验收项（证据见 `docs/standalone-electron/milestones/`）：独立启动、核心工作台、工程文件 / 自动恢复 / 单实例 / 安全、独立 AI 对话、打包（`test:s4` 29 PASS）、安装器脚本。
- B-03 修复 1180 / 1024 宽工具栏重叠（2026-12-17，2026-12-18 独立验收）：三段式 Grid、工程名按工具栏宽度省略；恢复/缩放/拖宽对话栏不再挤压工具栏，`test:s2` 扩至 86 项且全 PASS。独立测试 `qa-b03` AC-B03-01 **PASS**、独立评审 `reviewer-b03` **PASS WITH NOTES**（无阻塞）。证据见 [B03-toolbar-overlap.md](docs/standalone-electron/milestones/B03-toolbar-overlap.md)、[B03-test.md](docs/standalone-electron/milestones/B03-test.md)、[B03-review.md](docs/standalone-electron/milestones/B03-review.md)。

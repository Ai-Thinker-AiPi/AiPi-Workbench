# 小安派工作台（AiPi Workbench）· 需求基线（回填版）

> 2026-12-17 整理。**说明**：此前仓库没有单独的 PRD 文件；本文件依据用户在本项目中的明确指示、已批准计划 [docs/standalone-electron/PLAN.md](docs/standalone-electron/PLAN.md) 和已验收的 S1–S4 结果回填，作为交接需求基线。它不是一份另行签署的产品 PRD；若与用户最新指示冲突，以最新指示为准。

## 1. 需求来源

- **2026-12-15 16:31 用户方向变更（原文）**：“计划改变，为了增加客户粘性，需要吧工作台独立未应用端，用 Electron 进行封装运行，不作为dsh 的插件。”
- 由此推导出的已批准计划：`docs/standalone-electron/PLAN.md`（目标与非目标、S1–S4 里程碑、验收标准、统一通关流程）。
- 交付期间用户补充：
  - 开发可以用 npm 运行/预览，后来明确需要 `npm run dev`（已加，自动 `--no-sandbox`）；
  - 图标/品牌 logo 使用用户提供的 `D:\Users\Seahi\Desktop\SVG\资源 3.svg`（已复制到 `standalone/renderer/brand-logo.svg`，生成 ico/png 并使用）；
  - 需要打包成安装包 `installer.iss`（已用 Inno Setup 6 生成安装包）；
  - 需要可以让其他工程师接手的说明（`HANDOFF.md`、本文件）。
- 更早的产品原型/设计背景（非正式需求，但解释产品为何长这样）：`docs/report/原型设计报告.pdf` / `.html`。
- 旧 DSH 插件阶段的计划 `docs/desktop-adaptation/PLAN.md` 已归档，不再代表当前需求。

## 2. 产品目标

- **G1**：把“小安派工作台”做成**独立的 Windows Electron 桌面应用**，用户不安装、不启动 DeepSeek Harness；运行时不读 DSH profile/账号/会话/插件配置。
- **G2**：保留原有工作台核心体验：硬件插件库、六路 UART 主机画布、属性面板、事件→动作规则、预览/代码视图、`.aipi` 工程。
- **G3**：独立应用要有完整的本地数据生命周期（草稿、保存/打开、最近文件、窗口状态、单实例、权限）。
- **G4**：用自有的独立 AI 对话面板替换 DSH 会话占位，可配置提供方、可重试、历史/设置落本地。
- **G5**：可开发（npm 命令）、可打包（Windows 便携目录）、可安装（Inno Setup `installer.iss`）、有可复现的测试、证据与交接文档。

## 3. 功能性需求与状态

“状态”是本次交接时点（2026-12-17）的已知事实：DONE=已实现并有自动测试/证据；PARTIAL=已实现但完整真实桌面路径待验证；NOT IN SCOPE=当前计划不做。

| ID | 需求 | 状态 / 证据 |
|---|---|---|
| FR-01 | 独立启动：Electron 应用不依赖 DSH、无需 DSH 环境即可打开工作台 | DONE — S1；`smoke-test`、`S1-test.md`、`S1-review.md` |
| FR-02 | 核心工作台：9 个内置硬件插件、主机 6 路 UART、默认 4 节点画布、属性、预览/代码 | DONE — S1 tests、S1 evidence |
| FR-03 | 规则：自动推断事件/动作，可「固化为规则」，代码视图反映规则 | DONE — S1/S2 tests（原 UI 逻辑） |
| FR-04 | 独立插件注册表：内置 + userData 自装；安装/移除/查更新；清单校验/内置保护/路径安全 | DONE — S1/S2；`server.cjs`、`s2-test` |
| FR-05 | `.aipi` 保存/打开往返：原生主进程 dialog+fs；仅授权路径可覆盖；`meta.name` 与文件名一致；另存为 | DONE（自动测试用会话/授权路径与 dialog 桩）— S2；真实原生对话框真人点击未验证 |
| FR-06 | 自动保存/崩溃恢复：userData 草稿，跨随机端口/重启恢复；session 绑定/基线；草稿缺失/损坏回退已保存文件 | DONE — S2 多轮 tests/evidence |
| FR-07 | 最近文件下拉、保存路径显示、未保存关闭确认（取消/放弃并关闭且丢弃草稿）、窗口状态、单实例、权限拒绝 | DONE — S2 tests；原生确认框真人点击未验证 |
| FR-08 | 本地 HTTP 安全：仅 127.0.0.1 随机端口；会话 token HttpOnly cookie；Host/Origin/Content-Type 校验；CSP | DONE — S2 tests/评审 |
| FR-09 | 独立 AI 对话面板：欢迎、输入/发送、新对话、会话切换、消息历史持久化 userData、不依赖 DSH | DONE — S3；`s3-test`（本地 mock provider） |
| FR-10 | Provider 配置：默认 DeepSeek / 可填任意 OpenAI 兼容 baseURL+model+apiKey；无 Key 引导；401/429/网络/超时错误可读、可重试；key 不写日志 | DONE — S3；**真实 provider 未验证（无 key）**；key 明文存 userData |
| FR-11 | 打包分发：便携文件夹（Electron 44.11.5）、npm脚本 `build:dist`、品牌图标写入 exe、安装器 `installer.iss`（Inno Setup 6） | DONE/PARTIAL — S4 便携包自包含已验证；安装器编译成功，完整快捷方式/卸载器在普通桌面待实测 |
| FR-12 | 开发预览：npm 命令；需要时自动 `--no-sandbox` | DONE — `npm run dev`、`npm start`、`start:direct` |
| FR-13 | 品牌 logo：用户提供的 SVG 用于窗口/应用图标/favicon/聊天头部/欢迎区/exe 资源 | DONE — 见 S4-evidence §8 |
| FR-14 | 旧 DSH 插件（legacy）保留、不删除；独立应用不引用其运行 | DONE — 根 index.js/package/cordis 等保留；README/handout 说明 |
| FR-15 | 真实设备“连接设备/下发到设备” | **NOT IMPLEMENTED（当前为原 UI 演示；`/agent/poll` 返回 []，无 Agent/设备通道）** |
| FR-16 | 生成可执行逻辑文件 | **NOT IN SCOPE（PLAN 非目标）** |

## 4. 非功能性需求

| ID | 需求 | 状态 / 说明 |
|---|---|---|
| NFR-01 | 运行时不依赖 DSH / 不读写 `%DSH_HOME%` / 不读 DSH profile、账号、会话 | DONE — 结构 + 评审 + 打包测试（DSH 哨兵） |
| NFR-02 | 安全窗口：contextIsolation、nodeIntegration 关、sandbox、preload 最小暴露、CSP | DONE — main/preload 评审 |
| NFR-03 | 用户数据只落自有 userData（默认 `%APPDATA%\aipi-workbench` 或 `AIPI_WORKBENCH_USER_DATA` 覆盖） | DONE；API Key/历史/设置/工程/插件均在 userData |
| NFR-04 | 离线可用（除 AI 对话访问用户配置的模型服务） | DONE；真实联网 provider 未验证 |
| NFR-05 | 交付质量流程：每个里程碑必须有独立 Tester + Reviewer 双 PASS；证据/未验证项如实记录 | DONE — S1–S4 `S*-test.md`/`S*-review.md` 与 PLAN §9；补丁需看 evidence 后记 |
| NFR-06 | Windows x64；Electron 44.11.5；开发 Node 22+；打包可由 npm 脚本复现 | DONE；仅测 Windows x64，未做多平台/签名/自动更新 |
| NFR-07 | 文档可交接：规划、功能、架构、运行/测试、限制、后续建议 | DONE — `HANDOFF.md`、`README.md`、本文件、PLAN、milestone 证据 |

## 5. 非目标（当前 PLAN 明确不做）

- 不修改 AiPi-OS 内核/固件；不自建 LLM 服务；不做 AI 自动改画布/工具编排/复杂 RAG（S3 明确非目标）。
- 不生成可执行逻辑文件（原工作台工具栏“连接设备/下发到设备”仍是演示）。
- 不把独立应用发布到 npm/插件市场；不删除旧 DSH 插件源码（保留 legacy）。
- AI 对话只支持非流式（S3）；无会话删除入口。

## 6. 明确未验证 / 待产品确认的需求

1. **“增加客户粘性”没有量化指标**：没有留存/激活/使用频率等目标值，后续路线只能按功能优先级推断。
2. **真实设备闭环**没有定义：是否需要串口/BLE/WiFi 下发、代码生成格式、设备协议、Agent 后端架构；目前只是 UI 演示。
3. **AI 与画布的关系**：当前只做独立对话，不同步画布；是否允许 AI 生成/修改工程（结构化 diff、确认、撤销）未决定。
4. **账号/云同步/遥测**未定义：当前完全本地，无登录、无遥测、无自动更新。
5. **真实 provider 测试**：没有 DeepSeek/第三方 API Key 进行真实 HTTPS 往返（仅本地 mock）。
6. **普通 Windows 桌面全流程**：默认 `%APPDATA%`、原生保存/打开对话框、关闭确认、开始菜单/桌面快捷方式、卸载器尚未由真人验证；当前 agent 沙箱限制已记录各 evidence。
7. **签名/发布**：无代码签名；SmartScreen/未知发布者提示预期存在。
8. **数据保留/隐私**：API Key 明文保存在本地 userData，未用 OS 密钥链；用户数据卸载默认保留（没有数据清理策略）。
9. **已知瑕疵是否必须修**：如 1180 宽窗口保存路径与工程名重叠、draft/session 非原子、无会话删除、200 会话上限提示等（多在 S2–S4 的 reviewer 非阻塞项），需产品定优先级。

## 7. 验收与追溯索引

- 产品目标/范围/架构：`docs/standalone-electron/PLAN.md` §1–§3
- S1 验收：PLAN §5；`milestones/S1-test.md`、`S1-review.md`、`S1-evidence.md`
- S2 验收：PLAN §6；`S2-test.md`、`S2-review.md`、`S2-evidence.md`
- S3 验收：PLAN §7；`S3-test.md`、`S3-review.md`、`S3-evidence.md`
- S4 验收：PLAN §8；`S4-test.md`、`S4-review.md`、`S4-evidence.md`
- 安装包补丁：`milestones/installer-evidence.md`
- 品牌/启动器补丁：`S4-evidence.md` §7–§8
- 开发/测试/打包命令：`HANDOFF.md` §4、`README.md`
- 原始原型/交互参考：`docs/report/原型设计报告.pdf`（历史，不代表全部最新实现）

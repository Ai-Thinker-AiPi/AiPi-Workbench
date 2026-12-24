# 更新日志（CHANGELOG）

格式：每个版本写「日期 / 新增 / 变更 / 修复 / 已知限制」，与 git tag、GitHub Release 对应。版本号从 0.1.0 起。

## [Unreleased]

### 新增

- **板载 RGB 改为 Hub 默认内置能力（2026-12-23，取代左侧插件/`axk-ws2812` 节点）**：不占 UART/Type-C、无连线、不可删除；左侧插件 10→9。规则模型改为 `任意传感器/tick + 条件(anyOf 组间 OR / allOf 组内 AND / 单条 NOT) → 内置 RGB led.set`；多条规则按顺序、后匹配覆盖。新 `compile-rgb-rules` 用 CMP+JZT/JMP 短路分支，arg>0 字段用 `LOAD arg + COMPUTE` 读 CH 缓存，不新增 VM 操作码。AHT20 只是样例，演示 `aht20-rgb.aipi` / `radar-rgb.aipi` / `onboard-rgb.aipi`。旧工程加载时自动移除 LED 节点并迁移规则。
- 设备回读/实时值、免复位热加载、`program.reload` 保留；下发/热加载期间暂停 state/capability 轮询，避免与 `program.reload` 抢 host 通道（真机修复热加载 PENDING 卡住）。
- 固件配合作业：设备 RGB 页与控制中心灯条开关进入 V2 禁用态（LVGL 快照保留 20% 原色 + 降对比/亮度，主题蓝 #1F8BFF 居中横幅“逻辑控制中，此功能禁用”；CC 灯条磁贴带小锁、点按弹横幅 2s），不写灯；`axk_led_cap_workbench_authority` 预留模式开关；CH READ 去掉 AHT20/RD03 名称白名单。
- 官方固件 `program.reload` 免复位热加载适配：下发在 `activate` 后先尝试 `reload` 并回读确认，真机点击→生效 309ms；旧固件回 `UNSUPPORTED_OP` 自动回退 `device.reboot` + 自动重连。`onboard-led-test --real --expect-hot` 覆盖。
- 设备回读：连接后按 `capability.report` 的 CH1..CH6 plugin.name/display 自动把实际插入模块放上画布并对齐 UART（真机 CH2 雷达→UART2、CH3 AHT20→UART3），节点显示在线；`state.report` 显示实时温度/湿度/距离（固件侧修复 CH state.report 截断 bug）。
- AHT20 温度 → 板载 RGB 温控：`temp_change → led.set`，阈值 raw、高温色（规则 args.color）、低温色（offline.lowColor/off）可调；新 `compile-temp-led` 用 `CMP`（opcode 0x09）编译双分支；演示工程 `demo-projects/aht20-rgb.aipi`。固件把 VM READ 路由到 CH DDCP 缓存（不阻塞 VM 任务）。

### 修复

- B-03 工具栏重叠：顶部工具栏改为三段式 Grid；工程名在窄窗口/长标题下在中间列内省略，不再覆盖保存路径或右侧控件；恢复工程、缩窄窗口以及拖宽对话栏时均重新约束布局。

### 测试

- `test:s2` 从 80 项扩至 86 项，新增 1180 / 1024 宽工程名与保存路径、右侧控件的可见矩形几何断言；移除首次保存读取的异步写入竞态误报。最新回归：`smoke` 28、`s2` 86、`s3` 57、`s4` 29 PASS，根检查通过。
- 新增 `temp-led-test`（20 项）、真机 `device-readback-ui-test`、`aht20-rgb-ui-test`；`onboard-led-test` mock/真机（热加载）、`s2` 86、`s3` 57、`s4` 30、根检查通过。
- 新增 `rgb-rules-test`（20 项，AND/OR/NOT + 多规则 + arg1）、真机 `rgb-rules-ui-test`、`radar-rgb-real-test`；`smoke` 28、`s2` 86、`s3` 57 通过（旧 `onboard-led-test`/`aht20-rgb-ui-test` 随 LED 插件移除下线）。

## [0.1.0] - 2026-12-17（交接基线）

### 新增

- 独立 Electron 桌面应用（`standalone/`，S1–S4）：Electron 壳与核心工作台（9 个内置硬件插件、6 路 UART 主机画布、属性面板、规则、预览/代码视图）、`.aipi` 打开/保存/自动保存与恢复/最近文件/关闭确认/单实例、独立 AI 对话面板（DeepSeek 默认、任意 OpenAI 兼容 provider、历史与设置落本地）、本地 `127.0.0.1` 宿主与 token 鉴权、插件安装/移除/更新检查。
- Windows x64 打包脚本：`build:dist`（便携目录，Electron 44.11.5）、`build:installer`（Inno Setup 6）、品牌图标与启动器脚本。
- 自动验收脚本：`test:smoke`（28）、`test:s2`（80）、`test:s3`（57）、`test:s4`（29，打包产物）。
- 交接资料：`HANDOFF.md`、`REQUIREMENTS.md`、`BACKLOG.md`、`docs/DECISIONS.md`、`docs/GIT-BASELINE.md`、`docs/LEGACY-MIGRATION.md`、`docs/standalone-electron/ACCEPTANCE-CHECKLIST.md`；Windows CI（`.github/workflows/ci.yml`，静态检查 + 观察性界面冒烟）。

### 已知限制

- 未做代码签名；仅 Windows x64；无自动更新、多平台、账号与遥测。
- 普通 Windows 桌面的默认 `%APPDATA%`、原生对话框真人点击、开始菜单/桌面快捷方式、卸载器尚未真人走查（见 HANDOFF §5、验收清单）。
- 真实 DeepSeek / 第三方 provider 未验证（只测过本地 mock）。
- API Key 明文存本地 `userData/chat-settings.json`，`getSettings` 仍回传渲染层。
- 工具栏「连接设备 / 下发到设备」为演示，`/aipi-workbench/agent/poll` 恒空；不生成可执行逻辑文件。
- 已知缺陷清单与优先级：`BACKLOG.md`、`docs/DECISIONS.md`（Q-09）。

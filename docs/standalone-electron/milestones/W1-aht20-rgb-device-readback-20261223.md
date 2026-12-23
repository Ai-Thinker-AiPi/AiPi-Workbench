# 2026-12-23：设备回读 + AHT20 温度 → 板载 RGB 灯

> 后续设计变更（同日）：板载 RGB 已提升为 Hub 默认内置能力，规则通用化为「任意传感器 → 内置 RGB（AND/OR/NOT、多规则）」；
> 本文件中的 `axk-ws2812` 插件节点与单阈值温控 UI 为历史实现，见
> [W1-generic-sensor-rgb-builtin-20261223.md](W1-generic-sensor-rgb-builtin-20261223.md)。

## 设备回读（连接后自动上画布）

- 来源：官方 `capability.report`（CH1..CH6）的 `plugin.name/version` + `display.fields`；CH 的 `caps` 目前为空，按 name 映射到工作台插件。
- 映射：`aipi-aht20 → axk-temp`、`aipi-rd03 → axk-radar`（另预留灯/继电器/舵机/电机/屏幕/语音）。
- 行为：连接成功后自动请求全部 7 个 source 的 capability.report；已有同型号节点按实际 CH 修正 UART，缺失节点自动上画布；节点显示 `UARTn · 在线 / 未检测到`；设备面板列出 `设备：CHn · 名称 · 在线`。
- 实时值：官方 `state.request` → 6 条 `state.report`，与 display fields 按 cap/arg 对齐显示（AHT20 温湿度、RD03 距离/有人）。
- 实测（COM17，固件 `feat/ddcp-read-routing`）：
  - CH2 `aipi-rd03` → 自动新增雷达节点 UART2 在线；CH3 `aipi-aht20` → 自动对齐温湿度节点 UART3 在线；
  - 面板实时：`距离 407 cm / 有人 1`、`温度 31.4 °C / 湿度 35.9 %`；
  - 日志/截图：`E:\saierda\docs\evidence\official-firmware\device-readback-ui-real-20261223.log`、`device-readback-real-20261223.png`。
- 修复/注意：固件 `axk_hc_state_provider` 原来用 `n = snprintf(...)` 覆盖累计长度，带字段的 CH 报告被截断成 58B 非法 JSON；已在产品仓 `feat/ddcp-read-routing` 修复（用 `pos` 累计）。Workbench `ReportAssembler` 支持 `state.report/axk.state.report`；capability 与 state 请求串行，避免固件共用 `report_active` 时 state 请求打断 capability 枚举。

## AHT20 温度 → 板载 RGB 灯（温控 RGB）

- 工程模型：1 条规则 `event:'temp_change'`，触发源 `axk-temp`，动作 `led.set` 指向 `axk-ws2812`；高温色 = `args.color`；`offline.thresholdRaw`（默认 3000=30.0°C）、`offline.lowColor`（默认 blue，可 off）、`offline.periodMs`。
- 编译：`compiler/compile-temp-led.cjs` 生成 `READ aht20.temp → LOAD threshold → CMP GT → JZT → led.fill+led.power(高/低温分支)`；`axk-runfile.cjs` 允许 opcode 9 并校验 CMP 参数；演示工程 `demo-projects/aht20-rgb.aipi`（阈值 3300，低蓝高红）。
- UI：`温控 RGB 参数` 行可改温度阈值 raw、低温颜色、周期；规则编辑的颜色是高温色；静态校验（编译约束）识别该模式。
- 固件：`feat/ddcp-read-routing` 在 `axk_prog_runtime` 增加 `axk_pr_cap_adapter`：
  - AHT20/RD03 READ 读 CH 轮询缓存（manifest sumary 字段，cap/arg 对齐；不占用 CH 总线/不重复握手）；
  - Power 走 `axk_ddcp_app_call`；本地 LED/double 走 core-test；缓存未就绪返回 CAP_FAIL，下周期重试（不会阻塞 host-control）。
- 真机 UI 验收 `aht20-rgb-ui-test`：
  - 阈值 3300（当前温度约 31.4–31.6°C，< 33.0）下发：hot reload 527ms，`slot1 VALID seq36`；
  - 阈值改为 3000 再下发：hot reload 218ms，`slot0 VALID seq37`；
  - 两次 `runs` 正常、`faults=0`、`last_diag=0`，`uptime` 连续（129017→131262ms）；
  - 证据：`aht20-rgb-ui-real-20261223.log`、`aht20-rgb-real-discovered.png`、`aht20-rgb-real-cold.png`、`aht20-rgb-real-hot.png`。
- 独立的 24s 稳定性观察（`temp-led-stability-20261223.log`）：reload 后 `hello` 均为 17–42ms、24s 内 runs 24、faults 0。
- 已知边界：只有 summary 缓存的 READ 路由；CH 执行器 CALL 未接；同一 plugin_id 多路 CH 取第一个；若把温控 RGB 设为开机默认槽（CH 尚未扫描完成），前几个周期可能 CAP_FAIL（缓存未就绪），重新下发后 runs/faults 归零。

## 测试

- `temp-led-test` 20/20；`offline-compile-test`、`w1-test` 10/10；`onboard-led-test` mock PASS；`s2` 86/86、`s3` 57/57、`s4` 30/30（重建后）；`scripts/check.mjs` PASS。
- 真机：`device-readback-ui-test` PASS、`aht20-rgb-ui-test` PASS、`onboard-led-test --real --expect-hot` PASS（热加载 314ms）。

## 提交

- 工作台：分支 `feat/offline-run-w1`；Draft PR #3（累积分支）。
- 固件：`feat/ddcp-read-routing`（`axk_host_ctrl_app.c` state 修复 + `axk_prog_runtime.c` DDCP READ 适配）。

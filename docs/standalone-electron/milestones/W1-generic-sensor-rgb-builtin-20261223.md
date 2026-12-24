# 2026-12-23：板载 RGB 内置化 + 任意传感器 → RGB 通用规则（AND/OR/NOT）

## 结论

- 板载 RGB 不再作为左侧插件（`axk-ws2812` 从内置插件目录移除，10→9）；改为 Hub 节点内固定「板载 RGB · 内置」能力：无 UART、无 Type-C、无连线、不入“已接 N/6”、不可删除。
- 规则模型从 AHT20 温控特例改为通用 **任意传感器/tick → 内置 RGB**：
  - `source:'sensor'`（任意传感器 + 事件，含雷达 `person_enter`/`person_leave` 隐式有人条件）或 `source:'tick'`；
  - `condition`: `anyOf`（组间 OR）→ `allOf`（组内 AND）→ 叶子（`not`、`cmp`、`value`、传感器字段 `uart/cap/arg`）；也支持 `op` 树；
  - `then:[{target:'builtin:onboard-rgb', action:'led.set', args:{on,color}}]`；
  - 多条规则（最多 8 条）按列表顺序评估，**最后一条命中生效**；无命中保持上一帧。
- 工作台不提供手动灯控；设备 RGB 页/控制中心灯条开关禁用态 V2：整页/灯条磁贴降对比并保留约 20% 原色 + 主题蓝居中横幅“逻辑控制中，此功能禁用”；CC 点按灯条磁贴显示横幅 2s。原 AHT20 单阈值/低高温色编译路径保留为 legacy fixture 回归，不再作为 UI 主路径。

## 编译器

- 新增 `standalone/compiler/compile-rgb-rules.cjs`：
  - 条件用 `CMP`（6 种）+ `JZT`/`JMP` 短路分支实现 AND/OR/NOT，**不新增 VM 操作码**；
  - arg>0 字段使用 `LOAD arg + COMPUTE sensor_cap` 读 CH 缓存，arg=0 用 `READ`；
  - VAR0=matched / VAR1=rgb565 / VAR2=on；全部规则评估后一次性 `led.fill` + `led.power`；
  - 事件隐式条件：`person_enter` → 有人==1，`person_leave` → 有人==0；
  - 传感器 DDCP plugin_id 优先取节点 `ddcpPluginId`（自动发现时来自 state.report 或静态 catalog），否则用内置映射；
  - 颜色/开关：on=false 或 `color:'off'` → fill 0/power 0。
- `rgb-rules-test.cjs` 用 JS mini-VM 验证：AND/OR/NOT、多规则后覆盖、无命中不写灯、arg1 `COMPUTE`、错误路径（20/20 PASS）。

## 真机验证（COM17）

### AHT20 两条阈值规则 + UI 条件编辑

`rgb-rules-ui-test.cjs` PASS：

- 左侧无板载 RGB 卡片；Hub 内显示「板载 RGB · 内置」；2 条规则条件摘要 `温度 > 33.0°C` / `温度 ≤ 33.0°C`；
- 连接自动发现 CH2 雷达→UART2、CH3 AHT20→UART3，实时温度；
- 下发 seq52 热加载 **~749ms**，2 条规则 `runs=2 faults=0`；
- 在规则编辑器把第一条阈值 3300→3000，保存后条件摘要变 `温度 > 30.0°C`；再次下发 seq53 热加载 **~575ms**，`runs=2 faults=0`、`uptime` 连续；
- 修复热加载期间轮询竞争：`pushBusyRef` 在 install/reload 期间暂停 state/capability 轮询并等待 report 空闲，避免设备处于 PENDING 而 `program.reload` 被抢占。
- 证据：`E:\saierda\docs\evidence\official-firmware\rgb-rules-ui-real-20261223.log`、`rgb-rules-ui-cold.png`、`rgb-rules-ui-hot.png`。

### 雷达 AND/OR + 多规则 + arg1 COMPUTE

`radar-rgb-real-test.cjs` PASS：

- 3 条规则：有人→黄；`(有人 AND 距离<100) OR 距离<60`→红；无人→蓝；
- 真机 seq46/45，`runs≥2 faults=0`；arg1（有人）经 `LOAD+COMPUTE` 读取成功。
- 证据：`E:\saierda\docs\evidence\official-firmware\radar-rgb-real-20261223.log`。

### 稳定性

- 新程序（201B）在新固件上 30s 轮询：`hello` 17–21ms、`runs` 1→30、`faults=0`。
- 证据：`rgb-rules-stability-20261223.log`。

## 固件配套（产品仓 `feat/ddcp-read-routing`）

- `axk_pr_cap_adapter` 去掉 AHT20/RD03 名称白名单：任意 READY CH 槽按 `plugin_id` + manifest `(cap,arg)` + value_valid 读缓存；未命中返回 CAP_FAIL；
- 设备 RGB 页：V2 快照调色层（不可点击、不挡滑出；保留 20% 原色 + contrast 58% / brightness 80%）+ 主题蓝横幅；轮盘/亮度/电源/快捷色与 `axk_home_rgb_apply_now`/led worker/wake 补色全部门控；控制中心灯条磁贴快照（20/56/83）+ 小锁，点按弹横幅 2s；其它 CC 项不变；
- `axk_led_cap_workbench_authority()` 默认 1（工作台模式）；预留 `set_workbench_authority(0)`：本地模式时 VM `led.fill/power` 返回成功但不写灯，设备 UI 的灰遮罩/颜色与回调恢复（供作者后续模式开关接入）；
- 真机 OTA 成功；`radar-rgb-real` + `rgb-rules-ui-real` PASS。

## 测试

- `rgb-rules-test` 20/20、`temp-led-test` 20/20（legacy）、`offline-compile-test` PASS、`w1-test` 10/10、`smoke` 28/28、`s2` 86/86、`s3` 57/57、`s4` 30/30、`scripts/check.mjs` PASS。
- 真机：`rgb-rules-ui-test` PASS、`radar-rgb-real-test` PASS、`device-readback-ui-test` PASS（旧 fixture 迁移路径）。
- 旧 `onboard-led-test.cjs` / `aht20-rgb-ui-test.cjs` 随板载 LED 插件形态移除而下线；由 `rgb-rules-ui-test.cjs` 取代。

## 边界

- 设备 UI 灰态的实际观感 PC 无法回读，需现场目视确认；写灯回调门控已加。
- 同一 DDCP plugin_id 多路 CH 暂无法按通道绑定（runfile cap_ref 未带通道）；本版按单实例验收。
- 规则是周期评估（默认 1s），CH 缓存约 3s 更新，反应上限约 1–4s；不是事件中断。
- 作者“工作台/本地”模式开关尚未接入；当前默认工作台模式，`axk_led_cap_set_workbench_authority(0)` 预留。
- 自动发现仍按 `DDCP_NAME_TO_PLUGIN` 的已知 AHT20/RD03 映射；规则/固件读取已不按名称特判，新增 DDCP 传感器需要补一条目录映射与字段定义。

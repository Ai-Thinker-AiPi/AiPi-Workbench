# 2026-12-23：`program.reload` 免复位热加载（工作台对接）

## 背景

旧官方固件（`48fb5e3`）下发 `.run` 必须 `device.reboot`：固件发完响应后等 5s 再复位，USB-CDC 重新枚举、
工作台自动重连，体感约 8–10s。作者在最新 master `6dc9f0c` 实现产品侧拦截的 `program.reload`
（后续 `8aa4313`）；本工作台分支按作者协议对接并用其固件真机验证。

## 改动（提交 `8901b7e`、`aeb24f3`）

- 下发：`prepare → .run → program.activate → program.reload{slot,seq,crc32}`；
  - 成功：轮询 `program.info`（新槽 VALID、seq 匹配）/`run.status`（running），保持连接，toast
    `已热加载 slot N seq M（免重启，立即生效）`；
  - 失败 / 旧固件 `UNSUPPORTED_OP`：自动回退原 `activate + device.reboot` + 自动重连流程。
- `preload/main/w2-device-host` 增加 `w2.reload({slot,seq,crc32})`；`onboard-led-test --real --expect-hot`
  断言点击→回读 <3000ms。

## 真机结果（作者 `8aa4313`，CH343 UART OTA，bank=1）

- `onboard-led-test --real --expect-hot` PASS：
  - toast `已热加载 slot 0 seq 25（免重启，立即生效）`；
  - 点击→回读 **314ms**；`uptime_ms=7046` 连续；回读 active=0 VALID seq25（green）/ slot1 VALID seq24（blue）；
- 恢复用户蓝色工程：`program.reload{1,26,3279626349}` accepted；active=1 VALID seq26（blue）；
  `uptime_ms` 34358→38844 连续；1.6s 后 `runs=5, faults=0, state=running`。
- 旧固件/回退：mock 路径 `program.reload` 失败 → 自动 reboot/重连 PASS；旧真机路径此前已验证。
- 证据：`E:\saierda\docs\evidence\official-firmware\hot-reload-real-author-20261223.log`、
  `restore-blue-hot-author-20261223.log`、`onboard-rgb-real-readback.png`、
  `E:\saierda\docs\evidence\w2-real\ota-author-hot-reload-20261223.log`。

## 回归

- `onboard-led-test` mock（含键盘 Delete 断线回归）PASS；`s2` 86/86、`s3` 57/57、`s4` 30/30（重建后）；
  `scripts/check.mjs` PASS。
- dist 已重建、正常应用已重启；用户工程保持 4 节点 / 3 接线 / 0 条固化规则；板子 active slot1 blue（seq26）。

## 边界

- 旧固件仍走 reboot（自动重连）；`device.reboot` 的 5s 延迟未改（不影响新固件热加载路径）；
- reload 失败保留旧程序的路径未在真机注入坏 `.run` 验证；
- 作者已合入 `6dc9f0c`，我们旧的基础于 `5d972a8` 的 Draft PR #6 已关闭，不再需要 OS patch/ABI v1.10。

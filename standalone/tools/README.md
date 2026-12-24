# W2 host-control 验收工具（`w2_host.py`）

`w2_host.py` 是 W2 真机验收用的主机侧 CLI，通过 **USB-CDC 的 host 通道**按 `axk_link` 帧协议
发送 `0x02 + JSON` 控制消息 / `0x01 + .run`，并接收设备响应与 `capability.report` 分片。

它不是 Workbench 正式 UI；用于先让 W2 安装/重启/报告链路可在真机上被独立验收。

## 环境

- WSL Ubuntu 已安装 `pyserial`（3.5）。Windows 侧可在 WSL 中运行：
  `python3 /mnt/e/saierda/AiPi-Workbench/standalone/tools/w2_host.py ...`
- 端口必须是**主机控制通道**，不是调试 UART（CH343 控制台）。本机此前只读枚举到
  COM5=CH343、COM6=USB 串行设备，未确认对应关系；真机测试前由测试负责人确认，且不要在
  `seahi-serial` 占用串口时打开。

## 常用命令

```bash
# 只读
python3 w2_host.py --port /dev/ttyACM0 info
python3 w2_host.py --port /dev/ttyACM0 status

# 能力报告：请求并在主机侧重组成 source 报告；可保存为 JSON
python3 w2_host.py --port /dev/ttyACM0 report --source power --timeout 5 --save report.json
python3 w2_host.py --port /dev/ttyACM0 report --timeout 8

# 安装 W1 首例 .run：prepare → 0x01 传输 → program.result；可选 arm + reboot
python3 w2_host.py --port /dev/ttyACM0 install \
  --file /path/to/aht20-power.run --period 1000 --transfer-id 7 --activate

# 首例激活后（或手工复位后）回读；最终以 program.info + run.status + 物理现象为准
python3 w2_host.py --port /dev/ttyACM0 info
python3 w2_host.py --port /dev/ttyACM0 status

# 仅在线调试；VM 运行/上调度时会回 BUSY
python3 w2_host.py --port /dev/ttyACM0 invoke \
  --source power --plugin 1 --cap 1 --value 1
```

`install --reboot` 会发送 `device.reboot` 后立即尝试等回执；若设备已经复位，回执可能丢失，
按 F-10 主机应重连后只查 `program.info`/`run.status`，不要重发 `activate`/复位。

## 自测（无需硬件）

```bash
python3 w2_host_test.py
```

自测覆盖：`axk_link` 三个参考向量的逐字节 SHA-256 对拍、分块解析、能力报告 3 片乱序/重复
重组与不完整拒绝、请求/响应帧。

## 尚未覆盖

- 实际串口收发、波特率/端口选择、重连处理；
- `capability.report` 的 host 端 source 合并/offline 标记（当前只按 source 存完整报告）；
- 长超时/背压/丢帧的真实设备测试。

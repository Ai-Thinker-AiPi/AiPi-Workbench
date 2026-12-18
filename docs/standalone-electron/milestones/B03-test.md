# B-03 独立黑盒验收（AC-B03-01）

- 验收人：`qa-b03`（独立测试工程师，未参与实现，未修改仓库、未重建产物）
- 验收日期：2026-12-18
- 被测对象：分支 `fix/b-03-toolbar-overlap`，commit `094f31bde78f9fa9ce6db6ef10b4af608d595a26`
- 启动入口：`standalone/dist/AiPi-Workbench-win32-x64/启动小安派工作台.cmd`（为独立量测另加 `--remote-debugging-port`）
- **Verdict：PASS**

完整原始报告与证据：[b03-qa/REPORT-AC-B03-01.md](evidence/b03-qa/REPORT-AC-B03-01.md)、[b03-qa/evidence](evidence/b03-qa/evidence)。

## 产物核对

| 项 | 结果 |
|---|---|
| HEAD / 分支 | `094f31b` / `fix/b-03-toolbar-overlap`；开工与结束工作区都干净 |
| 产物 | 99 files / 386,043,202 bytes，与 `BUILD-INFO.json` 一致 |
| exe SHA-256 | `3AAE4FD8…03F6`，与 BUILD-INFO 一致，测试前后不变 |
| client.js SHA-256 | `60D4D90F…57D4`，与 BUILD-INFO 和 commit 一致 |
| 应用代码/资源 | `resources/app` 24 个文件中 23 个与 commit 逐字节一致（应用代码与运行时资源全部一致）；仅包内 `standalone/README.md` 仍是构建（16:48:03）时的旧文档（早于 commit 16:49:11 的 86 项更新）；纯文档、不参与运行 |

环境：Windows 11 专业版 10.0.26300 x64；Electron 44.11.5 / Chrome 152；2560×1440、DPR=1；独立 userData `E:\saierda\.qa-b03\userdata`。测试全程未触碰原有用户实例（PID 28888），测试实例结束后均已关闭。

## 方法与覆盖

经便携版正常入口启动；原生保存对话框用 Windows 窗口消息填写真实文件名控件（非 OS 级键鼠）；改名用 CDP 可信双击、Ctrl+A、输入、Enter；动态缩放用 Win32 `SetWindowPos`（只对自己实例的 PID），并用 `outerWidth/innerWidth` 与 `GetWindowRect` 交叉核对；接入 CDP 记录 console/exception/Log，并采集 `getBoundingClientRect()` 与截图。

共 **21 个量测场景、17 张截图**；汇总 `summary.json`：`allZeroOverlaps=true`、`allRequiredChecksPass=true`、`failedRows=[]`。控制台覆盖 6 次启动/重开、113 个事件：console error/assert、exceptionThrown、Log error、warning 均为 **0**，每场景 `#standalone-errors` 为空。

| 场景 | outer / inner | 工程名容器 [x,w] | 保存路径 [x,w] | 右侧组 [x,right] | 结果 |
|---|---|---|---|---|---|
| 保存后 1440×900 | 1440×900 / 1424×861 | [397,124] | [284,105] | [584,906] | 重叠 0、居中、单行 |
| 1180×760 重开（1440 保存时 chatWidth=508 → 夹回 248） | 1180×760 / 1164×721 | [397,124] | [284,105] | [584,906] | 重叠 0、居中、单行 |
| 动态缩到 1024×760（chatWidth→220） | 1024×760 / 1008×721 | [344,102] | [284,52] | [456,778] | 重叠 0、居中、单行 |
| 1024 关闭后重开 | 1024×760 / 1008×721 | [344,102] | [284,52] | [456,778] | 与动态缩放一致 |
| 1024 下改 50 字长工程名 | 1024×760 / 1008×721 | [344,102]（文字可见 86，scrollWidth 609） | [284,52] | [456,778] | 确实省略、重叠 0 |
| 1180 对话栏拖到允许边界 | 1180×760 / 1164×721 | [344,50] | [284,52] | [404,726] | 重叠 0；窄标题按设计省略 |
| 对话栏最宽后 1180→1024 | 1024×760 / 1008×721 | [344,102] | [284,52] | [456,778] | chat 被夹回 220，重叠 0 |

所有场景工程名容器中心与工具栏内容区中心偏差 0；保存路径最小可见宽 52px（>0，title 保留完整路径）；工具栏高 44、单行。填写长路径的测试工程确实写入 138 字符路径（987 B，4 节点）。

**AC-B03-01 结论：PASS。**

## 验收备注

- 仅验证当前机器 100% 缩放、DPR=1、中文 standalone 主线；其他 DPI、英文 locale 和 B-01 真人桌面交互未由本轮覆盖。
- 原生保存对话框通过窗口消息自动化（不是 OS 级键鼠），因为委派任务中 CUA app 审批不可用；这是测试手段限制，不是产品失败。
- 首轮因 UIA `WM_SETTEXT` 未生效导致一次保存到默认路径、并出现一次未复现的窗口状态异常；该轮整轮弃用、清空 userData 后从零重测，以上结果全部来自重测；详见原始报告 §7。
- 包内 `standalone/README.md` 是构建时旧副本（80 项→86 项文档滞后），不影响应用代码与 AC 判决；正式发布前需要重新构建自己的产物。

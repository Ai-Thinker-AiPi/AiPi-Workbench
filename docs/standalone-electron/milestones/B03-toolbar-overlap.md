# B-03 · 1024 / 1180 宽工具栏重叠修复

- 日期：2026-12-17
- 范围：`BACKLOG.md` B-03（P0，正式对外交付前完成）
- 分支：`fix/b-03-toolbar-overlap`

## 现象与根因

`S2-review` 已记录：1180 宽窗口下 `.aipi-proj-wrap` 与 `.aipi-saved-path` 重叠约 68×28px，1024 最小宽下约 110×28px；原测试只检查按钮单行，没有检查可见矩形是否相交。

根因有两层：

1. `.aipi-tool` 是 flex 行，但工程名 `.aipi-proj-wrap` 用 `position:absolute; left:50%` 浮在行上，路径/右侧控件仍在正常流里；空间不够时必然叠字。
2. 工程文件会保存 `view.chatWidth`。在大窗口保存后于 1180 重开时，原实现未按当前窗口约束恢复的对话栏宽度，工具栏被对话栏的 `paddingRight` 继续挤压：复现时 `.aipi-saved-path` 宽度被压到 1.8px（1024 重开时到 0px），物理上无法显示。窗口从宽变窄时也没有重新约束。

## 修复

- `lib/client.js`
  - 工具栏改为三段式 CSS Grid：`.aipi-tool-left`（新建/打开/保存/最近文件/保存路径）、中间工程名、`.aipi-tool-right`（预览代码/连接设备/支持/下发到设备）各占真实位置，不再用绝对定位覆盖。左右两列等宽，工程名仍在可用区域正中。
  - 工程名最大宽度用工具栏内容区的容器查询单位计算（`100cqw - 664px`，夹在 48–280px），超出省略；改名输入框改为 `min-width:0; width:100%`，不会撑出中间列。
  - 恢复工程时 `view.chatWidth` 被限制在当前窗口的 `fitChat()` 上限内；窗口缩小（`resize`）时同样重新夹紧，避免把工具栏压到右边控件下面。手工拖宽对话栏仍允许；工程名随实际剩余宽度继续收缩。
- `standalone/s2-test.cjs`
  - 新增 `measureToolbarLayout()`，用 CDP `getBoundingClientRect()` 计算工程名容器与保存路径、右侧控件区的重叠面积。
  - 新增 6 项断言：1180 重启后；1180 动态缩到 1024 后；对话栏拖到允许边界后；1024 重开后；1024 下改成超长工程名后；以及拖宽前置条件。5 项布局断言要求工程名、路径可见宽度 >0，工程名与保存路径、右侧控件的重叠面积均为 0；长标题确实发生省略，前置条件只验证拖宽动作已生效。
  - 顺手把「首次保存」的等待条件从“文件存在”改为“JSON 可解析且为 4 节点工程”，消除异步 `writeFile` 未完成时读取导致的一次性误报（测试竞态，不是产品改动）。

## 验证结果（2026-12-17，本机）

```
node --check lib/client.js                         PASS
node --check standalone/s2-test.cjs                PASS
node standalone/smoke-test.cjs                     28 PASS / 0 FAIL
node standalone/s2-test.cjs                        86 PASS / 0 FAIL
node standalone/s3-test.cjs                        57 PASS / 0 FAIL
node standalone/build-dist.cjs                      99 files / 386,043,202 B
node standalone/s4-test.cjs                        29 PASS / 0 FAIL
node scripts/check.mjs                             PASS
```

打包 exe SHA-256 未变：`3AAE4FD845C1E6F7EE189992A835FD9E9E3647F3310C7B442F98F113783903F6`；`BUILD-INFO.json` 与产物一致。

修复后 CDP 几何读数（单位 CSS px）：

| 场景 | 工程名容器 | 保存路径 | 右侧控件起始 | 结果 |
|---|---|---|---|---:|
| 1180 重启（有保存路径） | x=423.8, w=70.4 | x=284, w=131.8（右 415.8） | x=584 | 重叠面积 0 |
| 1180 动态缩到 1024 | x=359.8, w=70.4 | x=284, w=67.8（右 351.8） | x=456 | 重叠面积 0 |
| 1180 对话栏拖到允许边界 | x=344, w=50 | x=284, w=52（右 336） | x=404 | 重叠面积 0；标题按设计省略 |
| 1024 重开（有保存路径） | x=359.8, w=70.4 | x=284, w=67.8（右 351.8） | x=456 | 重叠面积 0 |
| 1024 长工程名 | x=344, w=102（名字可见 86） | x=284, w=52（右 336） | x=456 | 重叠面积 0；`scrollWidth 393 > clientWidth 86`，确实省略 |

截图 `../screenshots/s2-save-open.png` 已由测试刷新为修复后界面；其余三张里程碑截图也因顶部工具栏布局变化刷新。

## 独立验收（2026-12-18）

- 独立黑盒验收 `qa-b03`：**AC-B03-01 PASS**（被测 commit `094f31b` 的便携版；21 场景、17 张截图，重叠 0、控制台错误 0）。报告 [B03-test.md](B03-test.md)，原始证据 `evidence/b03-qa/`。
- 独立代码评审 `reviewer-b03`：**PASS WITH NOTES**，对 standalone 中文主线无阻塞。报告 [B03-review.md](B03-review.md)。
- 评审主要非阻塞项：legacy/英文布局（B-24）、`leftWidth` 窄窗口约束（B-23）、测试辨别力（已补强）、原始回执（已归档）、文档旧构建数字（已更新为 99 files / 386,043,202 B）。安装包仍是旧 dist 的产物，发布前需重打（B-02 未闭环）。
- 测试补强后重新运行 `test:s2`：**86 PASS**，原始输出见 `evidence/b03-s2-smoke.out`。应用运行时代码未因测试补强再改。

## 限制 / 未验证

- 仅通过 CDP 自动量测与开发入口测试，**普通 Windows 桌面上的真人交互验收（B-01）仍未进行**；1024/1180 结果也只来自当前机器 100% 缩放。
- 对话栏拖宽到边界时，工程名只保留几字并用省略号显示（完整工程名在 `title` 提示里）；这是本窄宽度下的明确取舍。
- 尚未推送到 fork 或上游；B-03 独立验收针对 `094f31b` 的构建产物。包内 `standalone/README.md` 是构建时旧副本（文档滞后，不影响代码），正式发布前需重新构建自己的产物。
- 英文 locale / legacy DSH 视图、DPI 非 100%、`leftWidth` 恢复的窄窗口溢出不在本次验收范围，已登记 B-23/B-24。

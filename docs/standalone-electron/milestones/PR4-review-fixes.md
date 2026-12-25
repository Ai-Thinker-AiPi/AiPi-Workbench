# PR #4 评审修复记录（2026-12-25）

评审对象：`AiPi-Workbench` PR #4，head `ff56899`（base `9e9fa07`）。
修复分支：`fix/pr4-review`（从 `ff56899` 起）。

## 修复内容

| 评审项 | 修复 | 证据 |
|---|---|---|
| 首次连接把编辑器规则当成设备已运行版本，待下发徽标消失 | 删除连接/重连时设置 `deployedBaseline` 的代码；基线未知时 `deployChanges` 显示待确认项；基线只在成功下发且回读确认后，用下发时的快照更新；断开连接清空基线 | `standalone/deploy-status-ui-test.cjs`：空设备回读“未发现已安装槽位”时徽标仍为 1；热加载确认后才消失 |
| 复位回退路径未回读就把四步标完成、报 `ok:true` | 回退路径显示“程序已写入…等待重连并回读确认”pending 状态；步骤 3 在复位路径显示“设备复位重连”；只有回读到目标槽位 `VALID`、seq 匹配且 `run.status.running` 才进入成功态并更新基线、清徽标；失败/超时/回连失败保留错误态 | `relay-readback-ui-test.cjs`：旧固件回退 → pending，“等待重连/等待”，徽标仍在；`deploy-status-ui-test.cjs`：热加载 + 回读确认 → 四步完成，徽标清掉，回读 `slot 0 · VALID · seq 1` |
| `emitBool` 对 AND/OR 只取前两个子条件，三元及以上被截断 | `emitBool` 改为遍历全部 children（AND 每个后续条件失败即短路；OR 依次尝试全部组） | `generic-rules-test.cjs` 新增 6 条：3 元 AND/OR、`op:and/or` 3 子条件，总数 22 → 28 全部通过 |
| 编辑 `op:and/or/not` 条件时表单为空，保存把条件丢掉 | 新增 DNF 展开（含德摩根取反）；打开展示为表单行；未改动条件时保存原样保留原始 `condition`；改动条件后按 DNF 全量保存；无法展开时保留原条件并给出提示；预览回退显示原条件摘要 | `condition-editor-ui-test.cjs`：三条件 `op:and` → 1 组 3 行；不改直接保存结构逐字节一致；改第二行阈值后保存 3 个叶子齐全（3150） |
| 关闭的 AI 抽屉仍可 Tab 进入；没有 `inert`/`aria-hidden` | 关闭时加 `inert` + `aria-hidden="true"`，开关按钮加 `aria-expanded` / `aria-controls`；旧工程缺 `view.chatHidden` 时默认关闭 | `deploy-status-ui-test.cjs`：关闭态 `inert===true` / `aria-hidden=true`；打开后 `inert===false`；再关闭恢复 |
| 旧非 w2 分支仍在新的 4 步弹窗里播放假进度并报 2/2 成功 | 改为明确错误“旧插件形态没有设备下发通道，未写入任何设备”，不再伪造进度/成功 | 代码检查 `lib/client.js` pushToDevice 非 w2 分支 |
| DESIGN §5 的 Ctrl+Enter / 焦点陷阱 / 焦点归还未实现 | 对话框 Tab 循环、首焦点、Escape 关闭并归还触发按钮；全局 Ctrl/Cmd+Enter（输入框内不劫持）启动下发；设计中“回退上一版本”标注仍未实现 | `deploy-status-ui-test.cjs`：Tab 首尾循环，Escape 归焦，Ctrl+Enter 打开下发流程 |
| `w2.reload` 的 slot/seq/crc32 身份参数被 preload/main 丢弃 | preload 透传参数，main 调 `w2Host.reload(p || {})`；mock 的测试专用 reload 会校验 slot/seq/crc32，不匹配返回 BAD_REQUEST | `deploy-status-ui-test.cjs` 热加载成功路径依赖此透传与 mock 身份校验 |
| 文档含真实用户绝对路径、README/HANDOFF/DESIGN 有过期或互相矛盾表述 | 删除个人路径；README/HANDOFF 更新多规则语义与真机可用范围；PRODUCT 更新固件版本门槛；DESIGN 更新基线/回读语义与“回退未实现”；测试计数 22 → 28 并补新测试行 | 见各文档 diff |

## 本轮复跑结果（Windows x64，headless CDP，mock 设备）

- `node --check`：改动的 `lib/client.js`、`standalone/main.cjs`、`standalone/preload.cjs`、编译器、mock、测试全部通过
- `node scripts/check.mjs`：通过
- `generic-rules-test.cjs`：**28 passed, 0 failed**
- `rgb-rules-test.cjs`：20 passed, 0 failed
- `temp-led-test.cjs`：20 passed, 0 failed
- `w1-test.cjs`：10 passed, 0 failed
- `offline-compile-test.cjs`、`w2-device-host-test.cjs`：PASS
- `smoke-test.cjs`：**28/28**
- `s2-test.cjs`：**86/86**
- `s3-test.cjs`：**57/57**
- `relay-readback-ui-test.cjs`：PASS（含旧固件回退 pending、第三步“等待重连”、徽标仍为 1）
- `deploy-status-ui-test.cjs`（新增）：PASS（基线未知、热加载确认、徽标清除、步骤态、焦点陷阱、Ctrl+Enter、Escape 归焦、抽屉 inert）
- `condition-editor-ui-test.cjs`（新增）：PASS

## 未在本轮验证 / 已知边界

- 未复跑 `s4-test`（需要先重建打包目录），未连接真机 COM17；PR 正文的真机读数仍属作者声明，本轮不为它新增真机结论。
- 规则阈值拖动微调、撤销/重做、完整串口错误横幅、下发成功后回退上一版本仍未实现（DESIGN §7 已有登记，回退本次在 §5 明示尚未实现）。
- 既有 `w2-ipc-test.cjs` 在 UI “导出 .run” 步骤失败（“W1 派生计划要求恰好 1 条规则”，UI 自动推断出 2 条）。已用未修改的 `ff56899` 原样复跑确认同样失败，属该 PR 之前既有的旧 W1 fixture 测试与新版布局/自动规则的脱节，本轮未改。

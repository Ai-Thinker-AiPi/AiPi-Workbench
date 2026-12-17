# 工作约定（本项目）

> **当前主线（2026-12-15 起）：独立 Electron 桌面应用，位于 `standalone/`。** 根目录的 `index.js` / `package.json` / `cordis.patch.yml` / `locale/` 是旧 DSH 插件（legacy），独立应用运行时不引用它。
> 先读：`HANDOFF.md`（交接指南）、`REQUIREMENTS.md`（需求基线）、`BACKLOG.md`（待办）、`docs/DECISIONS.md`（已定决策与待拍板）、`docs/GIT-BASELINE.md`（提交基线）。

## 主线（standalone/ 独立应用）约定

- 改源码优先用 node 脚本做结构化替换，不依赖 PowerShell 的跨行 `-replace`；每次改完立刻对改动的文件跑 `node --check`，并跑 `node scripts/check.mjs`（它仍检查根 legacy 插件不被破坏）。
- 改主进程/宿主（`standalone/main.cjs`、`server.cjs`、`chat-host.cjs`）需要重启应用；只改 `renderer/` 或 `lib/client.js` 刷新窗口即可。
- 声称「已修复」前必须有客观读数（自动测试断言、CDP 量测、接口返回字段或带截图的验收记录），不能只看代码。
- 测试专用环境变量与钩子（`AIPI_WORKBENCH_TEST_*`、`closeWindow`）只在未打包时可用，不得变成产品行为；打包后必须被禁用（`test:s4` 有断言，见 HANDOFF §4）。
- `lib/client.js` 仍是独立应用与 legacy 共用的单一来源；动它要同时跑 `node scripts/check.mjs` 与 standalone 测试，注意不要破坏旧分支。
- 不把 API Key 或用户数据写进日志、截图、文档或测试夹具；示例路径不要写死个人目录。
- 开发机上 Electron 可能需要 `--no-sandbox` 才能启动（本机特例，`npm run dev` 已自动加）；产品默认不关 sandbox，产品行为里不要新增安全例外。
- 不把演示说成已实现：工具栏「连接设备 / 下发到设备」、`/aipi-workbench/agent/poll` 目前仍是演示 / 空实现。

## 文档与交付约定

- 面向汇报的文档用通俗表述，不出现命令行、包名、接口名；面向工程师的文档（README / HANDOFF / BACKLOG 等）可保留命令与文件名。
- 不确定的地方直接说「还没做 / 没验证」，不把演示说成已实现。
- 更新文档里的数字前先复跑对应测试；进度与证据写进 `docs/standalone-electron/milestones/`，新待办进 `BACKLOG.md`，新决策进 `docs/DECISIONS.md`。
- 提交与 tag 遵循 `docs/GIT-BASELINE.md`；不要把 `standalone/node_modules`、`standalone/dist`、`.smoke-*`、`.userdata*` 提进仓库。

## 旧 DSH 插件（legacy）规则 —— 仅修改根目录旧插件代码时适用

- 旧路线已于 2026-12-15 归档，说明见 `docs/legacy-dsh-plugin.md`；不要用 legacy 的 `index.js` / 宿主工具口径描述独立应用现状。
- 改根 legacy 文件后仍要跑 `node scripts/check.mjs`；`host` 半边（根 `index.js`）改动沿用旧流程（重启宿主服务验证）。

### 原作者 DSH 工作流（仅原作者环境适用，其他工程师可忽略）

**每个有复用价值的阶段结束就归档，不等用户提醒。**

触发条件（满足任一即触发）：
- 一次任务跨越 3 轮以上对话；
- 踩到 2 个以上「不看不知道、看了才明白」的坑；
- 摸索出一套别人可以直接照抄的流程（取证方法、验收数值、参数表）。

动作：
1. 在 `~/.dsh/skills/<name>/SKILL.md` 写或改（只写可复用的判断与步骤，不写流水账、不写项目进度）；
2. 跑 `pwsh -File ~/.dsh/tools/sync-skill-to-hub.ps1 -Name <name>` 推到 memory hub；
3. 用 `skill_get` 按 id 读回校验，确认 `status=active` 且正文完整。

已归档：
- `aipi-workbench-plugin-sop`（skl-LCfl9MPSU9AT）：DSH 插件 UI 对齐取证法、硬件插件注册机制、单文件预览、工具真实性审查。
- `source-edit-safety`（skl-RVM6QjNpxQlY）：脚本改源码的安全规则（CRLF 静默不命中、括号配平替换、改完必检）。

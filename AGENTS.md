# 工作约定（本项目）

## 技能归档（强约束）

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

## 代码修改

- 改源码优先用 node 脚本做结构化替换，不依赖 PowerShell 的跨行 `-replace`；每次改完立刻 `node --check` 并跑 `node scripts/check.mjs`。
- 改宿主半边（`index.js`）要重启服务；改 `lib/client.js` 刷新即生效。
- 声称「已修复」前必须有一个客观读数（CDP 量的像素、接口返回的字段），不能只看代码。

## 交付

- 报告与文档面向汇报时用通俗表述，不出现命令行、包名、接口名。
- 不确定的地方直接说「还没做 / 没验证」，不把演示说成已实现。

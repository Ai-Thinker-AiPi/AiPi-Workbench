# 旧 DSH 插件（legacy）隔离与搬迁方案

> 更新：2026-12-17。现状：主交付是 `standalone/` 独立 Electron 应用；根目录的旧 DSH 插件文件保留为 legacy（决策 D-02）。本文件给出三种处理方案与推荐路线，**当前尚未执行任何物理搬迁**。

## 1. 为什么需要处理

- 新工程师 clone 仓库后先看到根 `package.json`：`name: aipi-workbench`、`version: 0.0.2`、`main: index.js`、`dsh` 字段、`engines.dsh`，没有一条 standalone 脚本 —— 很容易把旧插件当主交付，跑到 DSH 环境里。
- `AGENTS.md` 原内容面向旧 DSH 开发（`~/.dsh/skills` 归档、改 `index.js` 重启宿主），对独立应用不适用。
- 旧路线证据（`docs/desktop-adaptation/`）与现行主线证据（`docs/standalone-electron/`）混在同一个 `docs/` 下。
- 但 `lib/client.js` 同时被独立应用与 legacy 检查（`scripts/check.mjs`）引用，**不能简单删除 legacy 文件**。

## 2. 三种方案对比

| 方案 | 做法 | 成本 / 风险 | 适用时机 |
|---|---|---|---|
| **A · 原地标注（推荐立即做，已完成大部分）** | 文件不搬；根 `README.md` 顶部讲清主交付；根 `package.json` 增加 `app:*` 转发脚本；重写 `AGENTS.md`；`docs/DECISIONS.md` 写明 D-02 | 零风险、不改任何路径；`node scripts/check.mjs` 与 legacy 均不受影响 | 现在；2026-12-17 已随交接包完成 |
| **B · 搬进 `legacy/dsh-plugin/`（推荐下一阶段做）** | 把旧插件文件整体移入 `legacy/dsh-plugin/`，根目录只保留独立应用入口与一份新的根 `package.json`（`private: true`，scripts 转发到 `standalone/`） | 中：需同步更新 `scripts/check.mjs` 的读取路径、`docs/PLUGIN-AUTHORING.md` 的分享示例路径、若干文档链接；改完跑 `node scripts/check.mjs` 与全部 standalone 测试回归 | 交接后 1–2 周内，有维护者能回归时（BACKLOG B-22） |
| **C · 拆到独立分支 / 删除** | 把 legacy 推到 `archive/dsh-plugin` 分支或 tag，`main` 删除旧文件，只留 `docs/legacy-dsh-plugin.md` 说明历史 | 高（旧 profile 无法 `link:` 回退、文档链接失效）；收益主要是仓库干净 | 确认无人再用 DSH 插件版之后 |

## 3. 方案 B 操作清单（执行时按此逐项勾）

迁移映射（建议）：

| 原路径 | 新路径 |
|---|---|
| `index.js` | `legacy/dsh-plugin/index.js` |
| `cordis.patch.yml` | `legacy/dsh-plugin/cordis.patch.yml` |
| `locale/` | `legacy/dsh-plugin/locale/` |
| `scripts/check.mjs` | `legacy/dsh-plugin/scripts/check.mjs`（或保留根 `scripts/check.mjs` 改 `ROOT` 常量） |
| `docs/DETAIL.md`、`docs/DETAIL.zh.md`、`docs/PUBLISH.md`、`docs/PLUGIN-AUTHORING.md`、`docs/desktop-adaptation/`、`docs/legacy-dsh-plugin.md` | `legacy/dsh-plugin/docs/…`（或在 `docs/archive/` 保留并在 README 标历史） |
| `docs/preview.html`（已删）/`docs/desktop-preview.png` | `legacy/dsh-plugin/docs/…` |
| `assets/templates/aipi-plugin/`、`icon.svg` | 如独立应用不需要，随 legacy 走；`icon.svg` 目前被根 manifest 引用 |
| `lib/client.js` | **留在原地**（独立应用运行依赖） |
| 根 `package.json` | 替换为仓库根清单：`private: true`，无 `dsh` 字段，scripts：`app:dev / app:test / app:build / check:legacy` |

必须同步更新的引用（逐个 grep 确认）：

- [ ] `scripts/check.mjs`：入口路径、`package.json` 位置、`files` / `dsh` 校验、输出里的「导轨名 / 宿主工具」等相对读取全部改为 `legacy/dsh-plugin/...`；运行方式改为 `node legacy/dsh-plugin/scripts/check.mjs`（或根脚本 `npm run check:legacy`）。
- [ ] `docs/PLUGIN-AUTHORING.md` 中「放仓库里」的路径示例（原来假设在仓库根）。
- [ ] `README.md` 的「旧 DSH 插件（legacy）」一节、`docs/legacy-dsh-plugin.md` 的「目录结构」一节、`HANDOFF.md` 的目录图与关键文件定位。
- [ ] `REQUIREMENTS.md` FR-14 的描述、`docs/GIT-BASELINE.md` 的提交分组说明。
- [ ] 旧 `package.json` 中的 `files`、`exports`、`homepage`、`repository`（若搬迁后仍希望旧插件可 `npm pack`）。

验收（Given-When-Then）：

- Given 方案 B 完成，When 在仓库根执行 `node scripts/check.mjs`（或 `check:legacy`），Then 旧 DSH 静态检查全部通过，输出与搬迁前同等项。
- Given `standalone/` 执行 `pnpm run test:smoke` / `test:s2` / `test:s3`，When 结束，Then 全部 PASS（确认 `lib/client.js` 与路径变更无回归）。
- Given 新工程师只看仓库根，When 浏览根目录与 README，Then 主交付入口唯一、不需要读 legacy 文档即可开发。

## 4. 当前（方案 A）已完成的部分

- 根 `README.md`：顶部注明「独立 Electron 桌面应用」与交接资料索引；legacy 段落标注历史。
- 根 `AGENTS.md`：已区分主线约定与 legacy 规则（见 2026-12-17 改版）。
- 根 `package.json`：新增 `app:dev` / `app:test` / `app:build` 转发脚本；`dsh` 字段保留供 legacy 使用。
- `docs/DECISIONS.md` D-02 记录「legacy 保留不删除」；`BACKLOG.md` B-22 记录物理搬迁待办。

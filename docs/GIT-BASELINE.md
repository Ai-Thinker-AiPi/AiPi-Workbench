# Git 基线与提交分组清单

> 核对时间：2026-12-17。**执行结果（2026-12-17 09:26）**：按下文分组完成 4 个提交并推送 —— `e15c785`（独立应用）→ `86c1814`（legacy 归档）→ `8ac1186`（交接文档）→ `2a24f57`（CI）；annotated tag `v0.1.0` 指向 `2a24f57` 并已推送；`origin/main` = `2a24f57`，工作树 clean。远端仓库已迁至 `git@github.com:Ai-Thinker-AiPi/AiPi-Workbench.git`（本地 `origin` 已同步）。下列「1. 现状」是执行前快照，保留作追溯与后续提交参考。
> 目的：把当时只存在于本机的独立应用 + 交接文档固定成可交接的 git 基线。

## 1. 现状（2026-12-17 核对）

- 分支 `main`，远端 `origin` = `git@github.com:Ai-Thinker-AiPi/aipi-workbench.git`。
- 本地 `main` 比 `origin/main` **领先 24 个提交**（均为 11 月旧 DSH / 原型报告阶段），尚未推送。
- 工作树 **18 项**改动/未跟踪，关键事实：
  - `git ls-files standalone` = **0**、`git ls-files docs/standalone-electron` = **0** —— 整个独立 Electron 应用、S1–S4 证据、以及 `HANDOFF.md` / `REQUIREMENTS.md` **都不在版本库里**。
  - 未跟踪：`standalone/`、`docs/standalone-electron/`、`docs/desktop-adaptation/`、`HANDOFF.md`、`REQUIREMENTS.md`、`docs/DETAIL.md`、`docs/DETAIL.zh.md`、`docs/legacy-dsh-plugin.md`、`docs/desktop-preview.png`、`icon.svg`、`locale/`，以及 2026-12-17 新增的交接补充包。
  - 已修改：`README.md`、`docs/PLUGIN-AUTHORING.md`、`docs/PUBLISH.md`、`lib/client.js`（独立版适配，**应用运行依赖**）、`package.json`、`scripts/check.mjs`。
  - 已删除：`docs/preview.html`（需确认是有意删除；若只是本地清理可 `git checkout -- docs/preview.html` 还原）。
- **无任何 tag**。

## 2. 提交前检查（必须逐条确认）

```powershell
cd D:\...\AiPi-Workbench
git status --short
git status --ignored --short standalone | Select-String -Pattern "node_modules|dist|userdata|smoke|NVIDIA"   # 只应出现 ignored 项
git diff --stat
```

- [ ] `standalone/pnpm-lock.yaml` **要被纳入**（不要误 ignore；`standalone/.gitignore` 未忽略它）。
- [ ] 不要把 `standalone/node_modules`（约 750MB）、`standalone/dist`（约 479MB）、`standalone/.smoke-*`、`standalone/.userdata*`、`standalone/NVIDIA Corporation/` 提进仓库（均已在 `standalone/.gitignore`；用 `git status --ignored` 复核）。
- [ ] 搜密钥：暂存后 `git diff --cached | Select-String -Pattern "sk-[A-Za-z0-9]{16,}|apiKey"` 人工确认为示例/空值，不是真实 Key。
- [ ] `node scripts/check.mjs` 通过（旧 DSH 插件静态检查）；`cd standalone; node --check *.cjs` 通过。
- [ ] 确认 `docs/preview.html` 的删除是预期行为。
- [ ] 确认 `docs/desktop-adaptation/**` 里的个人目录路径 / 桌面 OCR 证据是否允许进入远端（对内私有仓库可接受；对外部工程师建议先按 BACKLOG B-21 脱敏或移入 `docs/archive/`）。

## 3. 建议的提交分组（不重写历史、不 amend）

> 若嫌拆太细，**最低限度两步**即可：(1) 只提交应用本体（`standalone/` + `lib/client.js` + 锁文件）；(2) 其余文档 / legacy / 交接包一次提交。重点是别把运行产物和用户数据提进去。

| 顺序 | 建议 commit message | 纳入路径 | 说明 |
|---|---|---|---|
| 1 | `feat(standalone): 独立 Electron 桌面应用 S1–S4（工作台/文件生命周期/AI 对话/打包）` | `standalone/`（含 `pnpm-lock.yaml`、`renderer/`、测试脚本、`build-*.cjs`、`installer.iss`，排除已 ignore 项）、`lib/client.js`、`standalone/package.json` 的 engines 改动 | 应用本体可独立运行所需；`lib/client.js` 含独立版适配分支，必须同批 |
| 2 | `chore(legacy): 归档旧 DSH 插件资源与文档` | `icon.svg`、`locale/`、`docs/DETAIL.md`、`docs/DETAIL.zh.md`、`docs/desktop-preview.png`、`docs/desktop-adaptation/`、`docs/legacy-dsh-plugin.md`、`docs/PLUGIN-AUTHORING.md`、`docs/PUBLISH.md`、`package.json`（保留 dsh 字段与新增的 app:* 脚本）、`scripts/check.mjs`、`docs/preview.html` 的删除 | 旧路线资源与静态检查脚本；与 D-02 一致（保留 legacy） |
| 3 | `docs(handover): 交接指南、需求基线、待办与决策/验收/基线文档` | `README.md`、`HANDOFF.md`、`REQUIREMENTS.md`、`BACKLOG.md`、`CHANGELOG.md`、`AGENTS.md`、`docs/DECISIONS.md`、`docs/GIT-BASELINE.md`、`docs/LEGACY-MIGRATION.md`、`docs/standalone-electron/**` | 证据截图在 `docs/standalone-electron/screenshots/`（KB 级，可入库） |
| 4 | `ci: 增加 Windows 静态检查 workflow、Node 版本固定与仓库元信息` | `.github/workflows/ci.yml`、`.nvmrc` | 与第 1 组无依赖顺序要求，可并到第 1 组 |

示例（按需调整；不要直接复制执行未核对的文件）：

```powershell
# 第 1 组
git add standalone lib/client.js
git commit -m "feat(standalone): 独立 Electron 桌面应用 S1–S4（工作台/文件生命周期/AI 对话/打包）"

# 第 2 组
git add icon.svg locale docs/DETAIL.md docs/DETAIL.zh.md docs/desktop-preview.png docs/desktop-adaptation docs/legacy-dsh-plugin.md docs/PLUGIN-AUTHORING.md docs/PUBLISH.md package.json scripts/check.mjs
git add -u docs/preview.html   # 若确认删除
git commit -m "chore(legacy): 归档旧 DSH 插件资源与文档"

# 第 3、4 组
git add README.md HANDOFF.md REQUIREMENTS.md BACKLOG.md CHANGELOG.md AGENTS.md docs/DECISIONS.md docs/GIT-BASELINE.md docs/LEGACY-MIGRATION.md docs/standalone-electron .github .nvmrc
git commit -m "docs(handover): 交接指南、需求基线、待办与决策文档"
```

提交后在干净目录复核一次（可选但推荐）：

```powershell
git clone <本地仓库路径> ../aipi-verify && cd ../aipi-verify/standalone
pnpm install --frozen-lockfile
node node_modules/electron/install.js   # 若 electron.exe 未下载
pnpm test                                # 或 node smoke-test.cjs 等
```

## 4. 推送、分支与 tag

- 先看这 24 个未推送提交是否都能公开 / 给接手人看：`git log --oneline origin/main..HEAD`、`git log origin/main..HEAD --stat`。
  - 可以公开 → `git push origin main`。
  - 不想推历史 → 从当前 HEAD 建交接分支：`git switch -c release/v0.1.0`，只推该分支：`git push -u origin release/v0.1.0`（`main` 暂不动）。
- 打基线 tag：

```powershell
git tag -a v0.1.0 -m "小安派工作台 独立桌面应用 0.1.0 基线（S1–S4 + 交接文档）"
git push origin v0.1.0
```

- 推送后在 GitHub 仓库：
  - 把 `main`（或 `release/v0.1.0`）设为默认分支并开启分支保护（至少禁止强推；是否要求 PR 评审按团队惯例）。
  - 建 `v0.1.0` Release：附安装包、便携包（或说明体积过大只放内网/制品库）、SHA-256、`BUILD-INFO.json`；写明「未签名，SmartScreen 会提示」「本机构建环境需 `--no-sandbox` 的已知现象」。
  - 确认接手人已有仓库读写权限；把 `HANDOFF.md` 作为仓库首屏指南。

## 5. 当前已知风险（提交/推送时留意）

- `standalone/dist` 目录被 `.gitignore` 忽略，`BUILD-INFO.json` 也不会入库；发布证据必须通过 Release 附件或文档留档，不能只留本机（对应 BACKLOG B-02）。
- `docs/desktop-adaptation/milestones/` 有个人绝对路径与桌面 OCR 文本；如需交付外部人员，先脱敏或移动（BACKLOG B-21）。
- 根 `package.json` 仍是旧 DSH 插件清单（v0.0.2，含 `dsh` 字段）；按 `docs/LEGACY-MIGRATION.md` 处理前，README 顶部已说明主交付在 `standalone/`。

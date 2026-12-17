# M3 实施者证据（不是 Tester / Reviewer 报告）

- 时间：2026-12-15 约 15:50–16:10（Asia/Shanghai；**首轮关卡 FAIL / CHANGES-REQUESTED 后的修订定稿**）
- 目标：tarball 打包、**非 link、干净 profile** 安装验证、文档收口、最终回归。是否通关以最终版 M3 Tester / Reviewer 报告为准。
- **首轮结果**：Tester `FAIL`（归档 tarball 里 README 是旧版，仍夸大“调用 13 个工具”）/ Reviewer `CHANGES-REQUESTED`（tarball 过期、README/PLUGIN-AUTHORING 多处事实过时、C3 缺 M3 后回归证据）。本文件记的是**修订后**的最终状态。

## 1. 文档/清单收口（最终版）

- `package.json`
  - `description` 诚实化：连接/下发是交互演示，尚不生成可执行逻辑文件。
  - `files`：加 `docs/PLUGIN-AUTHORING.md`（README 链接的文档）与 `scripts/check.mjs`（让包内 `npm run check` 也可用）→ 最终 **16 个文件**。
  - version 0.0.2、`engines.dsh` `^0.3.0-rc.2`、exports、locale/icon/DETAIL 资产沿用 M1。
- `README.md`（按首轮评审纠正的事实错误）：
  - 桌面端安装：本机实测的是 `plugin_manager install_bundle` 以**本目录绝对路径**装入 desktop profile；**`.tgz` 没在桌面端插件管理里单独实测**，只在干净非 link Web profile 用 pnpm `file:` 安装验证（原文已写明，不再暗示桌面端装过 tgz）。
  - “真的能用”移除无条件的“内嵌真实会话”；写明只验证了**已有消息的 active 会话**渲染，从会话里新发消息未验证。
  - 删除旧句“这些都要等宿主半边接上串口、注册表、校验与仿真之后才有意义”，改为宿主工具面已接上、但真机下发/运行文件/行为模型仿真未做。
  - 插件注册界面按真实 UI 改：只有「＋ 添加插件」单输入框（包名/GitHub/raw/本地路径）→「安装」；**当前界面无可用“检查更新”“删除自装插件”按钮**，只有后端路由；npmName 说明同步。
  - “真的能用/已验证”工具列表精确化：**注册 13 个；实际成功调用 9 个**（state、add_plugin、set_rules、validate、compile、simulate、save_project、open_project、serial_ports）；其余 4 个未在桌面实测。
  - pnpm 构建提示写清：默认 install 会因 `@serialport/bindings-cpp@13.0.0` 被拦的脚本以 exit 1 失败（文件已落盘）；把 allowBuilds 该包设为 true / approve-builds 后重跑 exit 0、node-gyp-build Done；其它平台未验证。
  - 修订了过期“必须自有 fork 打包”的说法（仍是桌面端装 bundle 的正路），保留 `dsh plugin --profile desktop` 仍被 CLI 拒的事实；旧 0.1.7-rc.2 web 路径只列开发联调。
- `docs/PLUGIN-AUTHORING.md`：按钮名改「＋ 添加插件」→「安装」；“检查更新/删除自装插件”改注为后端路由可用、当前界面无按钮；“版本升级才提示”同步。
- `docs/PUBLISH.md`：engines/files/版本例子 0.0.1→0.0.2、版本规范表、tag、serialport 构建提示、files 风险条目全部同步。
- `docs/desktop-adaptation/PLAN.md` / M2 记录 / M2-evidence：M2 第三轮通关、B5 需求方变更、残余；M3 首轮问题随后记录。
- **没有改** `lib/client.js` / `index.js`（M2 通过后无运行时代码改动），没有改 DSH/Electron。

## 2. 最终打包（定稿后重打）

在仓库执行 `npm pack --pack-destination %TEMP%\aipi-dsh-m3`：

- 产物：`aipi-workbench-0.0.2.tgz`，**208,421 B**
- SHA-256：`CC66700B332B879581FF3D381A827D2DA31FC8D7CC9303811EA4A93426A00818`
- 归档：[evidence/m3/aipi-workbench-0.0.2.tgz](evidence/m3/aipi-workbench-0.0.2.tgz)（替换首轮旧包）；`tar -tf` 16 个文件列于 [evidence/m3/npm-pack-list.txt](evidence/m3/npm-pack-list.txt)。
- 16 个文件与首轮相比多了 `scripts/check.mjs`，且 README/PUBLISH/PLUGIN-AUTHORING 为最终修订版。**首轮的 204,537B / `248046A9…` 包因 README 旧版作废**（Tester/Reviewer 首轮发现）；归档目录已替换为最终包。
- 包含：assets/plugins/builtin.json、模板、locale/en+zh、icon.svg、docs/DETAIL.md + DETAIL.zh.md + desktop-preview.png + PLUGIN-AUTHORING.md、scripts/check.mjs、index.js、lib/client.js、cordis.patch.yml、package.json、README.md、LICENSE。不含内部 `docs/desktop-adaptation/`（以及含他人会话名的窗口截图）。

## 3. 干净 profile 的 tarball 安装（非 link，重新做）

- 新建临时 DSH_HOME `%TEMP%\aipi-dsh-m3\home`（最终版重新从空建）：`profiles\web` 的 dependency = `file:...\aipi-workbench-0.0.2.tgz`，bundles = `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`、`aipi-workbench`。基础 cordis/pnpm-workspace 配置复制自旧 web profile（无 node_modules）。
- `pnpm 11.24.0` 第一次 `pnpm install`：`Packages: +22`；**exit=1**，`[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: @serialport/bindings-cpp@13.0.0`（文件已落盘；pnpm 自动在 pnpm-workspace.yaml 加 `allowBuilds` 提示）。原始输出归档 [evidence/m3/pnpm-install-ignored-build.out](evidence/m3/pnpm-install-ignored-build.out)。
- 把该 profile 的 `pnpm-workspace.yaml` 里 `'@serialport/bindings-cpp': true` 后重跑 `pnpm install`：**exit=0**，`node_modules/@serialport/bindings-cpp install$ node-gyp-build` → Done，691ms。输出归档 [evidence/m3/pnpm-install-approved.out](evidence/m3/pnpm-install-approved.out)。
- 安装后 `node_modules\aipi-workbench` 是**真实目录**（LinkType/Target 为空）、version 0.0.2；包含 assets/docs 等；包内 README 的 SHA-256 `0D83CF8F…7226C` 与仓库 README 一致（首轮的不一致问题已消除）。`scripts/check.mjs` 也存在；直接 `node node_modules\aipi-workbench\scripts\check.mjs` 通过。
- 起服务：同一份打包桌面端 0.3.0-rc.2 的 `lib/bin.js web --host 127.0.0.1 --port 3199 --no-open`（ELECTRON_RUN_AS_NODE，DSH_HOME=该临时 home，pid 33140）；stdout 打印 token（见 `%TEMP%\aipi-dsh-m3\cleanweb-stdout.log`）；stderr 为空。

## 4. 干净 tarball 安装后的验证（最终版）

- HTTP（带 token cookie，[evidence/m3/cleanweb-http-checks.txt](evidence/m3/cleanweb-http-checks.txt)）：
  - root 200，`boot_has_aipi=True`
  - `GET /aipi-workbench/plugins` → `ok=True, plugins_count=9`
  - `POST /aipi-workbench/agent/dev {op:"tool:workbench_serial_ports"}` → `ok=True, summary=串口：2 个, error=`（批准构建脚本后的干净安装）
- 无头 Chrome 1600×900（[evidence/m3/smoke-cleanweb.out](evidence/m3/smoke-cleanweb.out)）：点左侧“小安派工作台”后 `AFTER RAIL {"wb":true,"wbCount":1}`；`conversation.content` 在 `.aipi-chat-wrap` 内（hero+composer 有、无 chat-note）；**过滤型** console/exception 采集均 `[]`（不等于全量 console 干净）；截图 [evidence/m3/cleanweb-panel.png](evidence/m3/cleanweb-panel.png)（隔离 Web，非 Electron 窗口）。
- 仓库 `node scripts/check.mjs` 通过；安装包内同名脚本也通过。

## 5. 最终真实 desktop profile 回归（用户 16:10 补发 M3 后整窗截图）

- desktop profile 是指向仓库的本地 `link:`；M3 只改文档与 manifest（description/files/scripts），**没有改** `lib/client.js` / `index.js`。真实 Electron 整窗证据仍引用 M2 第三轮用户 15:44 直接提供的截图（2560×1438、353,265B、SHA256 5E38F53B…43BD；图见 M2 evidence）。
- M3 后真实桌面会话实际调用：`workbench_serial_ports` → 成功，返回 1 个 `COM1`（Tester 独立测试返回 COM1+COM9，动态）；`workbench_state` → “工作台没有响应”（该时面板不在前台，已知设计：面板可见时才轮询）。说明宿主半边与工具仍工作。
- 首轮评审指出 M2 整窗图（15:44）早于 M3 改动；需求方选择“**我现在补一张 M3 后的整窗截图**”，并在 2026-12-15 16:10:16 的会话里直接发图。原件 `%TEMP%\DingtalkPic\B8813EB5-E7DC-445e-9184-ED17887FFE5B.png`：**2560×1438、295,851 B、SHA-256 `27BE09A6…9AEC`**（会话附件规范化副本 SHA-256 `58CD336E…D65D`）。归档为 [evidence/m3/manual-user-window-after-m3-20261215-1610.png](evidence/m3/manual-user-window-after-m3-20261215-1610.png)，OCR 为 [evidence/m3/manual-user-window-after-m3-ocr.txt](evidence/m3/manual-user-window-after-m3-ocr.txt)。
- 这张 M3 后整窗图可见：完整 DeepSeek Harness 窗口（顶部应用菜单、左侧完整 DSH 导轨）；「小安派工作台」高亮选中；工作台完整渲染（硬件插件库、AiPi-NodeMCU-Hub **已接 3/6**、雷达/灯/语音三个节点与三色连线、主机属性面板、底部「逻辑 4 条规则」= baseline 0 条用户规则时的自动推断只读视图）；**右侧内嵌会话 active，显示本会话消息与输入区**；工程标题为 temp 的 `desktop-baseline`（4 节点 baseline）。图中工具栏按钮显示“底板已连接/支持/下发到设备”是演示按钮被点过的状态（不是真机连接）。该图直接来自用户在会话中发送的附件，是 **M3 完成后的真实 Electron 窗口回归证据**（CUA 仍被拒，主智能体没有自行取窗）。
- 与 M2 的 15:44 图相比，这张图更新到 M3 修改后的最终仓库状态（desktop profile 仍 link 到同一仓库、运行时代码未变、manifest description/files 更新）。仍未验证项见 §6；没有 M3 真实 Electron DevTools console（B5 需求方变更仍有效）。

## 6. 仍未验证/残余（沿 M2，不新增夸大）

B5 真实 Electron DevTools Console 未采集（需求方明确同意“未验证、非阻塞”，不是 PASS）；真实 Electron 窗口里从内嵌会话新发消息并看回复、hero↔active 切换/历史 hasTurns、900ms autosave 卸载、真实窗口原生 `.aipi` 保存/打开对话框与重启持久化、串口缺驱动回退、桌面端 plugin_manager 安装 `.tgz` 的流程（包括构建审批）未验证；工具栏连接/下发仍是演示；不生成可执行逻辑文件。

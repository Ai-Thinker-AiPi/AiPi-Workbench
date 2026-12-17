# S4 实施者证据 · 打包分发、独立应用文档与最终验收

- 时间：2026-12-15 约 17:45–17:58（Asia/Shanghai）
- 范围：[../PLAN.md](../PLAN.md) §8；以 S1–S3 全通关（`S1..S3` 测试与评审报告）为基础。
- 方向：独立 Electron 应用，不依赖 DSH；旧 DSH 插件源码保留 legacy，不参与运行。

## 1. 打包产物

- 脚本：`standalone/build-dist.cjs`（`npm run build:dist`）。做法：复制 Electron 44.11.5 的已安装运行时 + 组装 `resources/app`（独立应用入口、渲染资源、复用的 `lib/client.js`、`assets`、`icon.svg`），把 `electron.exe` 重命名为 `AiPi-Workbench.exe`，删除 `resources/default_app.asar`。等价于 electron-packager 的目录组装；未引入额外打包器依赖（也避免下载/联网）。
- 产物目录：`standalone/dist/AiPi-Workbench-win32-x64/`（**已 gitignore，不提交**）
  - `AiPi-Workbench.exe`（Electron 44.11.5 运行时）
  - `resources/app/standalone/{main.cjs,preload.cjs,server.cjs,chat-host.cjs,launch.cjs,renderer/*,README.md}`
  - `resources/app/lib/client.js`、`resources/app/assets/*`、`resources/app/icon.svg`、`resources/app/package.json`（main=`standalone/main.cjs`，version 0.1.0）
  - `BUILD-INFO.json`、`README-portable.txt`
- `standalone/dist/BUILD-INFO.json`（与产物根同内容）：产品 AiPi Workbench；version 0.1.0；electron 44.11.5；platform win32/x64；builtAt 2026-12-16T00:38:41.246Z；**files=100，bytes=386,491,027（368.6 MB）**；
  **exe SHA-256 = `3AAE4FD845C1E6F7EE189992A835FD9E9E3647F3310C7B442F98F113783903F6`**；client SHA-256 = `430C589B1B80B684A47256A84283A4B7F974E1EEDEA53EE8CCE591267E3F8AC4`。
- `BUILD-INFO.json` 的 totalFiles/totalBytes 是**整个产物目录最终实际计数**（含 `BUILD-INFO.json` 与 `README-portable.txt`）；`build-dist.cjs` 先写元数据再迭代计数到稳定并断言一致。另含项目根 LICENSE（MIT，复制到 `resources/app/LICENSE`，不覆盖 Electron 运行时自带 LICENSE）。
- 产物 `resources/app/node_modules` 不存在（**不依赖开发依赖**）；无 DSH、无 `@deepseek-ai` 包；运行时资源全部来自 `resources/app`。
- `standalone/package.json` 加 `build:dist`、`test:s4` 脚本；`.gitignore` 已忽略 `dist/`。

## 2. 打包产物验收（`npm run test:s4`）

`s4-test.cjs` 直接 `spawn` `dist/.../AiPi-Workbench.exe --no-sandbox --remote-debugging-port=<随机>`，cwd 为产物目录，环境清空 `DSH_*`/`ELECTRON_RUN_AS_NODE`，隔离 `AIPI_WORKBENCH_USER_DATA`（工作区 `.smoke-s4-*`，结束删除）。

结果：**29 PASS / 0 FAIL，exit 0**；输出 [evidence/s4-smoke.out](evidence/s4-smoke.out)；截图 `../screenshots/s4-packaged.png`（1424×861）。覆盖：
- 产物存在、BUILD-INFO Electron=44.11.5、exe SHA-256 与 BUILD-INFO 一致、`resources/app` 入口/资源齐全、无 `default_app.asar`、无 node_modules；package main 指向 `standalone/main.cjs`。
- 打包应用启动并渲染 `.aipi-wb`；页面 URL 是 `http://127.0.0.1:<随机>/`；getInfo standalone=true 且 rootDir 在打包 `resources/app` 内、userData=隔离目录；9 插件卡片；启动日志仅 `[aipi-workbench] standalone host:` 无 DSH 路径；
- **打包态测试钩子关闭**：`closeWindow()` 返回 `{ok:false,...}`（TEST_HOOKS=!app.isPackaged）；未授权 path 调 `saveProjectText` 返回 ok:false 且文件未写；
- 种子化 userData（`recent.aipi` 2 节点 + `session.json` 无指纹 + `recent-files.json`）：启动走 session 回退载入 2 节点、工程名 recent、保存路径显示；无需测试文件钩子（打包态没启用）即可。
- 点卡片「灯 / 继电器」→「放到画布」2→3 节点；最近文件下拉选择 `recent.aipi` → 回到 2 节点；再加灯到 3 节点→点「保存」→ 磁盘 recent.aipi 变 3 节点且含 axk-light（**走 session 授权路径，不弹原生对话框**）；
- 打包应用里用本地 mock provider：`chat.saveSettings` 保存 → 通过 UI 输入发送 → mock 收到并显示 `packaged mock reply: 打包聊天测试` → `chat-state.json` 2 消息；
- 打包应用 console error/未捕获异常为空。
- 复核新增：`s4-test` 独立 `countTree` 重数并断言等于 BUILD-INFO 的 100/386491027；`DSH_HOME` 明确指向 userData 下哨兵目录（真实设置）且测试后未创建；截图检查从恒真改为文件存在且 >1000B。共 **29 PASS**。另 s4-test 设了 `AIPI_WORKBENCH_TEST_SAVE_PATH` 并断言该文件未生成，但评审指出该路径的普通保存 `needDialog=false`，未进入读 env 的分支，所以这一条证据力有限；打包态测试钩子禁用由 `closeWindow()` 返回 ok:false 动态验证 + `TEST_HOOKS=!app.isPackaged` 同门控四个入口的静态核对成立。

## 3. 回归

- `npm run test:smoke` → **28 PASS / exit 0**（evidence/s1-smoke.out）
- `npm run test:s2` → **80 PASS / exit 0**（evidence/s2-smoke.out）
- `npm run test:s3` → **57 PASS / exit 0**（evidence/s3-smoke.out）
- 根 `node scripts/check.mjs` → exit 0（旧 DSH 插件静态检查仍过）
- `node --check` 关键脚本通过；无残留 `.smoke-*`/Electron 进程（测试后检查）。
- 旧证据：S1/S2/S3 的测试/评审报告逐轮；PLAN §9 已记录 S1–S3 通关，S4 待 Tester/Reviewer 双 PASS 后再登记。

## 4. 文档（独立应用优先）

- **根 README.md 重写**为独立 Electron 应用优先：快速开始（含本机沙箱 env 说明）、Windows 便携打包、日常测试命令/结果、功能（S1–S3）、数据位置与隐私、已知限制/未验证、目录结构、旧 DSH 插件 legacy 说明。
- 旧 DSH 插件 README 存档到 `docs/legacy-dsh-plugin.md`；`docs/PUBLISH.md` 顶部加历史文档说明（不再是当前发布路径）；根 README 指向旧计划/旧文档为历史。
- `standalone/README.md` 标题更新为 S1–S4，补 S4 打包/`test:s4`/已知未验证说明；S3 evidence/README 过期数值与标题已修。
- `.gitignore` 忽略 `dist/`（已确认 git status 不列 dist）、`.smoke-*`、`.userdata*/`。

## 5. 未验证 / 已知限制（如实）

- **普通桌面默认启动和默认 `%APPDATA%\aipi-workbench` 仍未验证**：本 agent 沙箱的 Electron 子进程需 `--no-sandbox`，且写不了 AppData/Temp；打包验收用工作区隔离 userData + `--no-sandbox`。`s4-test` 从产物目录/cwd 运行、清 DSH env，但这不等于在干净普通桌面 token 下双击 exe。
- **真实 OS 原生保存/打开对话框、关闭确认弹窗没有被真人点击**；打包态验收用种子化的 `session.json`/`recent-files.json` 授权路径完成打开与保存（无 TEST_HOOKS）；应用实际弹 dialog 的代码路径仍只通过未打包时 dialog 桩/评审检查，非真人交互。
- **真实 DeepSeek/第三方 provider 未验证**：本机无 API Key，仅本地 mock provider；非流式、无工具调用/RAG；API Key 明文存本地 userData（无 OS 密钥链）。
- 打包方式为便携目录（非安装器/非签名）；未做代码签名、安装器、自动更新、卸载；exe 名/图标是 Electron 默认图标（未替换）；exe 版本资源未用 rcedit 写版本信息。
- 仍保留的非阻塞残余（前序 gate 报告）：`aipi-saved-path` 与居中工程名在 1180 宽窗口约 68px 重叠；writeDraft/saveSession 非原子；window-state 无上限；will-quit close 未 await；tipLinked 文案；>10 万字符回复边界；200 会话上限用全局 fatal 且无删除入口；getSettings 回传 apiKey；坏 state 静默重置；测试含恒真截图断言/固定桩等。
- 兼容性只测 Windows x64（当前机器）；未在干净 Windows 10/11 新机运行。


## 7. 交付后补丁：双击无法打开 → 随产物附带 `--no-sandbox` 启动器（2026-12-15 18:07）

- 用户反馈双击 `AiPi-Workbench.exe` 无法打开。实测：`Start-Process AiPi-Workbench.exe`（不加 `--no-sandbox`）exit code -2147483645，事件日志 APPCRASH 0x80000003；加 `--no-sandbox` 后正常。与开发阶段观察一致：本机 Electron 44.11.5 的 Chromium sandbox 不可用。
- 修复：`build-dist.cjs` 生成同目录 `启动小安派工作台.cmd`（ASCII 内容、`%~dp0` 处理中文路径；`start "" "%~dp0AiPi-Workbench.exe" --no-sandbox %*`）；README-portable/README 均提示本机请改双击该启动器。未把 `--no-sandbox` 写死进 Electron 主程序（保留 raw exe 的默认 sandbox 语义与截图/安全测试口径）。
- 验证：通过 `cmd /c` 启动新启动器（隔离工作区 userData）可正常启动并 CDP 可达；Task Scheduler 交互令牌 + `--no-sandbox` + 工作区 userData 也可启动。但当前 agent 环境里同一探针写默认 `%APPDATA%` 仍被拒（0x5 拒绝访问，且进程未能启动，Electron 日志 Lock file/cache 拒绝访问），所以**普通桌面双击 + 默认 AppData 仍未被本 agent 证实**；已清理旧 `%APPDATA%\\aipi-workbench` 测试残留（只有本会话探针文件与浏览器缓存，无用户数据；备份已删）并移除所有诊断进程/任务/临时 cmd。
- 重新构建后产物：启动器补丁时（logo 补丁前）：**97 files / 386,483,544 B**，builtAt `2026-12-15T10:07:33.643Z`，exe SHA `376AD…44DD6`；`s4-test` 新增启动器存在/含 `--no-sandbox`/`%~dp0` 断言，现 **29 PASS / 0 FAIL**（echo 证据 s4-smoke.out 更新）；S1/S2/S3 回归不变（28/80/57 PASS）。README/S4-evidence 计数和测试数已同步为 97/29；原独立 Tester/Reviewer 的 S4 PASS 报告针对 96 文件/28 测试版本，此补丁未再走独立子智能体验证（用户手动可试启动器）。


## 8. 品牌 logo 补丁（2026-12-16）

- 用户提供 `D:\Users\Seahi\Desktop\SVG\资源 3.svg`（白色 wordmark，viewBox 772.77×185.25，2171B）；**原文 SVG** 复制为 `standalone/renderer/brand-logo.svg`。
- 生成图标：用 Chrome 无头把该 SVG 渲染在 #151517 深色 512×512 画布上（wordmark 宽 430px 居中）→ `standalone/renderer/app-icon.png`（512×512）；Pillow 生成 `standalone/renderer/app-icon.ico`（256/128/64/48/32/16）；根 `icon.svg` 替换为同款方形组合（512 viewBox，深色圆角底 + 同 logo，无 XML prolog，`scripts/check.mjs` 通过）。
- 应用使用：`main.cjs` 的 BrowserWindow 设置 `icon: renderer/app-icon.png`，`app.setAppUserModelId('com.aipi.workbench')`；`renderer/chat.js` 聊天头部（`.sa-chat-logo`）与欢迎区（`.sa-chat-welcome-logo`）显示该 wordmark；`index.html` favicon `/icon.svg` 已随根文件更新。
- 打包：`build-dist.cjs` 新增 devDependency `rcedit`（5.0.2）+ `patch-exe-icon.cjs`，在复制/改名 exe 后写入 ico 与版本信息（ProductName=AiPi Workbench、FileDescription=小安派工作台 · AiPi Workbench、CompanyName=安信可 Ai-Thinker、FileVersion 0.1.0.0、OriginalFilename=AiPi-Workbench.exe）。`node --check`、build exit 0；`Get-Item exe).VersionInfo` 确认 ProductName/FileDescription/CompanyName/FileVersion。
- 重建最终产物：**100 files / 386,491,027 B**，builtAt `2026-12-16T00:38:41.246Z`，exe SHA-256 = `3AAE4FD845C1E6F7EE189992A835FD9E9E3647F3310C7B442F98F113783903F6`；client SHA 不变。
- 回归：s4-test **29 PASS**（含启动器断言）、S2 **80 PASS**、S3 **57 PASS**（此前输出，最终仅动 icon/docs 未改逻辑）、smoke **28 PASS**、根 check exit 0。s4/s3/smoke 截图已刷新为含新 logo 的版本。
- 残余：未在真实桌面双击验证新 exe icon 的视觉（png/ico 生成与 rcedit 版本信息已验；Task Scheduler 探针下默认 AppData 仍被拒写，见 §7）；图标为深色底白色 wordmark 的简化方形，不是专业多平台图标系统。

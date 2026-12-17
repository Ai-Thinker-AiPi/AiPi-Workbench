# AiPi Workbench · 独立 Electron 应用（S1–S4）

这是“小安派工作台”的独立桌面应用包：**不是 DSH 插件**，运行时不需要 DeepSeek Harness，不读写 `%DSH_HOME%`。
计划与里程碑在 [../docs/standalone-electron/PLAN.md](../docs/standalone-electron/PLAN.md)。

## 启动（开发）

```powershell
cd standalone
pnpm install        # 或 npm install
# 如果 node_modules/electron/dist/electron.exe 不存在：
node node_modules/electron/install.js
npm start
```

- **本机实测（2026-12-15）**：Electron 44.11.5 不加 `--no-sandbox` 启动崩溃（exit -2147483645 / 0x80000003），打包 exe 双击同样。所以本机可用 `npm run dev`（等价 `npm start` 但自动给 Electron 加 `--no-sandbox`），或给 `npm start` 先设 `AIPI_NO_SANDBOX=1`；打包版请双击同目录 `启动小安派工作台.cmd`（内部 `--no-sandbox`）。普通交互令牌 + `--no-sandbox` + 工作区 userData 已经 Task Scheduler 探针验证可启动；默认 `%APPDATA%` 完整手动流程未走查。下面自动测试都用隔离 userData。
- **本机 agent 会话里**（Windows 沙箱中的子进程）：Electron 不加 `--no-sandbox` 会立即崩溃，且子进程不能写 AppData/Temp。
  这时用 `AIPI_NO_SANDBOX=1`（启动器会加 `--no-sandbox`）并把 `AIPI_WORKBENCH_USER_DATA` 指向工作区里的临时目录：

  ```powershell
  $env:AIPI_NO_SANDBOX='1'
  $env:AIPI_WORKBENCH_USER_DATA="$PWD\.userdata-dev"
  npm start
  ```

  `launch.cjs` 只在显式设置 `AIPI_NO_SANDBOX=1` / `AIPI_WORKBENCH_DEV=1` 时才关闭 sandbox；产品默认不会。
  目前“普通桌面直接双击 / 普通 token 下 AppData 可写”没有在本 agent 沙箱里实测（S1 只验证隔离启动）。

## 自测

```powershell
npm run test:smoke
```

`smoke-test.cjs` 用临时 userData（工作区内的 `.smoke-*`，结束后删除）启动独立 Electron、清掉 `DSH_*` 环境、用 CDP 检查：
页面标题 / `.aipi-wb` / 9 个插件卡片 / 默认 3 插件画布 / 4 条自动规则 / 独立对话占位 / 代码视图切换 /
点插件卡片看属性 / 添加插件弹窗 / 独立插件 API（9 内置 + 本地安装/移除临时清单 + updates + 空 agent poll）/
控制台 error 与未捕获异常为空 / 截图（`../docs/standalone-electron/screenshots/s1-standalone.png`）。

```powershell
npm run test:s2
```

`s2-test.cjs` 用隔离 userData 跑 86 项断言：单实例（第二次启动很快退出不另开窗口）、点「保存」经主进程 IPC 写 `.aipi`（4 节点，首次保存就写对 `meta.name`）、
「放到画布」加到 5 节点后自动保存草稿到 `userData/autosave.aipi`（此时磁盘 `.aipi` 仍是旧 4 节点且显示 dirty •）、
再点保存覆盖同一文件并清 dirty、**关闭后用新随机端口重启自动恢复 5 节点且 dirty 基线恢复**、重启后点保存仍覆盖会话里的同一已授权文件（不重弹框）、
从「最近文件」下拉重新打开已存文件回到 5 节点、工具栏显示保存路径、点「打开」（对话框桩）载入含非法 rule 的 `.aipi` 不白屏、窗口大小/位置恢复、
未授权 path 不能绕过保存对话框写任意文件、插件清单加固（拒绝内置同名覆盖/非字符串 events/CON.txt 等保留名变体/删内置；`icon:"__proto__"` 和旧的坏已装清单都被归一化不崩）、
会话 token（无 cookie 页面 403、API 401）、Host/Origin/Content-Type 检查（恶意外站 POST 403、text/plain 415、同源 cookie JSON POST 成功）。
第二轮 gate 回归还覆盖：草稿缺失/损坏时回退到 session 指向的已保存文件（不再用默认画布覆盖真文件）、打开新文件后 80ms 内退出仍保持新文件的草稿/session 一致、
原始关闭确认的「放弃更改并关闭」真的关闭窗口并丢草稿/重启不再恢复、1180 宽窗口工具栏单行布局、全新 userData 首启与未命名草稿重开均不误 dirty。
B-03 还覆盖：1180 重启、1180 动态缩到 1024、对话栏拖到允许边界、1024 重开与 1024 长工程名下，工程名的可见矩形不与保存路径或右侧控件相交；长名在中间列内省略。
截图 `../docs/standalone-electron/screenshots/s2-save-open.png`。

> 说明：自动测试只在**未打包**时用测试环境变量 `AIPI_WORKBENCH_TEST_SAVE_PATH` / `AIPI_WORKBENCH_TEST_OPEN_PATH` 让主进程的文件对话框处理器直接返回固定路径
>（等价于用户点完原生对话框），**没有真的在自动化里点击 OS 原生对话框**；`dialog.showSaveDialog/showOpenDialog` 本身与普通桌面 token 下手动点一次仍属未自动验证项。
> 应用数据：自动保存草稿 `userData/autosave.aipi`（同步 IPC 读写，不再靠随机端口的 localStorage）；已装插件 `userData/plugins/`；窗口状态 `userData/window-state.json`；上次文件绑定/基线 `userData/session.json`；最近文件 `userData/recent-files.json`。

```powershell
npm run test:s3
```

`s3-test.cjs` 用本地 mock OpenAI 兼容 provider 测试独立 AI 对话：首次无 Key 引导、设置对话框保存 baseUrl/model/apiKey、重试/发送得到 mock 回复、携带上下文消息、会话新建与切换、401/429/网络错误可读并可重试、设置与历史落 userData 并在重启后恢复、API Key 不出现在 stdout/stderr、跨会话错误互不串用、21 个会话不丢最新、>20k 字符长回复可继续对话；57 项 PASS，截图 `../docs/standalone-electron/screenshots/s3-chat.png`。
真实 DeepSeek/第三方 provider 未测试（本机没有 API Key，只验证了本地 mock）。设置：`userData/chat-settings.json`（**API Key 明文存本地 userData**）；会话：`userData/chat-state.json`。

## 当前范围与现状（S1–S4）

- 已有：独立 Electron 主进程（contextIsolation、nodeIntegration 关）、只监听 127.0.0.1 的本地宿主与静态服务、**每启动随机 token 的 HttpOnly cookie 保护页面/API（校验 Host、写接口 Origin/Content-Type）**、独立插件注册表（**清单规范化/内置 id 不可覆盖/拒绝 Windows 保留名**）
  （内置清单 + userData 下的自装清单，网络来源解析不含 DSH）、工作台既有画布 UI（复用 `../lib/client.js`）、
  **独立 AI 对话面板**（`[data-standalone-chat="chat"]`，不渲染 DSH 会话；见 S3）。
- S2 已加：原生 `.aipi` 打开/保存的主进程 IPC（文件对话框 + fs；只允许覆盖经对话框/会话授权过的路径）、userData 自动保存草稿（跨随机端口/跨重启恢复）、dirty 按最近显式保存/打开的内容指纹判断（草稿自动保存不清 dirty；关闭有原生确认）、会话文件绑定、最近文件下拉、保存路径展示、窗口大小/位置记忆、单实例锁、权限处理器默认拒绝。工具栏「连接设备 / 下发到设备」仍是原 UI 的演示；不生成可执行逻辑文件。
- S3 已加：独立 AI 对话面板（替代 DSH conversation 占位；自有新对话/会话切换/设置/错误重试；主进程受控 HTTP 非流式请求；历史与设置持久化到 userData）。
- S4：`npm run build:dist` 生成 `dist/AiPi-Workbench-win32-x64/AiPi-Workbench.exe`（便携目录，约 368.6MB，见 `dist/BUILD-INFO.json`）以及同目录 `启动小安派工作台.cmd`（带 `--no-sandbox`，本机双击用它）；`npm run test:s4` 对打包产物做隔离 userData 验收（29 PASS，截图 `../docs/standalone-electron/screenshots/s4-packaged.png`）。打包态测试钩子禁用（closeWindow 返回 ok:false）；普通桌面默认启动/默认 AppData 与真实 provider 仍未验证。

## 目录

```
standalone/
  package.json      独立应用包（无 dsh 字段）
  main.cjs          Electron 主进程：建安全窗口、启动本地宿主
  preload.cjs       最小 contextBridge（app-info / 草稿 / 受控文件 / session / recent）
  server.cjs        127.0.0.1 随机端口：静态文件 + 插件 API + 空 agent poll
  launch.cjs        npm start 的启动器（本机沙箱才显式加 --no-sandbox）
  smoke-test.cjs    CDP 冒烟测试（S1）
  s2-test.cjs       S2 验收冒烟（保存/打开/自动恢复/单实例/安全）
  s3-test.cjs       S3 验收冒烟（依赖本地 mock provider）
  chat-host.cjs     S3 对话宿主（设置/历史/主进程 HTTP）
  renderer/         index.html / boot.js / start.js / theme.css / vendor(React18 UMD)
                    chat.js 为独立聊天面板
```



## 品牌图标 / logo

用户提供 SVG wordmark 原文：`renderer/brand-logo.svg`；由它渲染生成 `renderer/app-icon.png`（512×512，深色底）与 `renderer/app-icon.ico`（多尺寸）。
应用窗口使用 `app-icon.png`；根 `icon.svg` 也已替换为同款方形标志；聊天头部/欢迎区显示 wordmark。`npm run build:dist` 通过 `rcedit` 把 `app-icon.ico` 与版本信息写入 `AiPi-Workbench.exe`（devDependency，需 `pnpm install`）。

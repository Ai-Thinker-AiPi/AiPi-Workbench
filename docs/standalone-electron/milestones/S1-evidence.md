# S1 实施者证据 · 独立 Electron 壳与核心工作台

- 时间：2026-12-15 约 16:31–16:50（Asia/Shanghai）
- 任务变更：用户 16:31 决定工作台改为独立 Electron 应用、不再作为 DSH 插件；新计划 [../PLAN.md](../PLAN.md)。
- 本轮实现：`standalone/`（独立包），`docs/standalone-electron/PLAN.md`，`docs/standalone-electron/screenshots/s1-standalone.png`，evidence。未改 DSH 本体；旧 DSH 插件源码/根 package 保留 legacy。

## 1. 实现结构

- `standalone/package.json`：`name=aipi-workbench-app`、`version=0.1.0`、Electron **44.11.5**（与可用 DSH 桌面同系；先试 45.7.0 后换 44.11.5）、React/ReactDOM 18.3.1；**没有任何 `dsh` / `dsh.bundle` / `dsh.client` 字段**。脚本 `start`→`node launch.cjs`、`test:smoke`→`node smoke-test.cjs`。
- `standalone/main.cjs`：创建 BrowserWindow（1440×900，contextIsolation:true、nodeIntegration:false、sandbox:true、最小 preload）；启动本地宿主（127.0.0.1 随机端口）；`setWindowOpenHandler` 把外链交给系统浏览器；拦截非本地导航；`app.setPath('userData')` 到独立目录。
- `standalone/preload.cjs`：仅 `window.aipiDesktop = { isStandalone, platform, getInfo() }`，经 ipc `aipi-workbench:app-info` 返回版本/Electron/平台/userDataDir/rootDir/pid。
- `standalone/server.cjs`：不依赖 DSH/Cordis 的独立宿主：
  - 静态：`/`→renderer/index.html、`/renderer/*`（防目录穿越）、`/lib/client.js`、`/icon.svg`。
  - `GET /aipi-workbench/plugins`：内置（读 `assets/plugins/builtin.json`）9 个 + userData/plugins 下已装；`dir` 指向 userData。
  - `POST /aipi-workbench/plugins/install`：支持 `manifest` 或 `source`（本地目录/raw/GitHub/base/npm 经 unpkg/jsdelivr；只读 JSON，不执行）；`{remove:id}` 删除自装（内置拒绝）。
  - `GET /aipi-workbench/plugins/updates`：按 npmName 查 npm latest（未知/离线为 null，不崩）。
  - `GET /aipi-workbench/agent/poll` → `[]`；`POST /agent/result` → `{ok:true}`（S1 无 Agent 后端；满足 client 轮询不报错）。
- `standalone/renderer/`：`index.html`（CSP：script-src 'self'；style-src 'self' 'unsafe-inline'；img-src 'self' data:；connect-src 'self'）、`boot.js`（定义 `__ModuleLoader__`、错误收集与错误条）、`start.js`（最小 `ctx.slots` 与 `ctx.get` 适配，调用 `lib/client.js` 的模块工厂/apply，渲染 main 座位；**`conversation.content` 替换成独立自有占位** `.sa-chat`，不调用 DSH 会话/workspace）、`theme.css`（沿用设计 token）、`vendor/react.js`/`react-dom.js`（React 18 UMD 生产构建，从 npm 包复制）。
- `standalone/launch.cjs`：`npm start` 的启动器；默认等同 `electron .`；仅显式 `AIPI_NO_SANDBOX=1` 或 `AIPI_WORKBENCH_DEV=1` 才加 `--no-sandbox`；启动前删 `ELECTRON_RUN_AS_NODE`。
- `standalone/smoke-test.cjs`：可重复 CDP 冒烟（见下）。
- `standalone/README.md`、`.gitignore`（node_modules、.smoke-*、.userdata-test 等忽略）。

## 2. 环境限制（必须如实记录）

1. **Electron 在本 agent 的 Windows 沙箱里不加 `--no-sandbox` 会立即崩溃**（exit -2147483645；连 `electron --version` 都这样；Electron 45/44 都复现）。普通用户从桌面启动是否需要/是否正常**未验证**；产品代码默认不加 `--no-sandbox`，只在测试/显式 `AIPI_NO_SANDBOX=1` 时加。
2. **本 agent 的 fire-and-forget 子进程（Electron 主进程）写不了 `%APPDATA%` / `%TEMP%`**（mkdir EPERM；Chromium cache/lock 也 access denied），但写**工作区内**目录正常。所以 smoke 用 `standalone/.smoke-*` 作为 `AIPI_WORKBENCH_USER_DATA` 隔离 userData（结束后删除），并清空 `DSH_*`、`ELECTRON_RUN_AS_NODE` 环境。**产品默认 userData 仍是 `%APPDATA%\aipi-workbench`**（普通桌面 token 是否可写未在本沙箱实测）。`AIPI_WORKBENCH_USER_DATA` 仅测试/开发覆盖用。
3. 因上述环境，`npm start` 在本机需要：`AIPI_NO_SANDBOX=1` + `AIPI_WORKBENCH_USER_DATA=<工作区内目录>`。已在 harness 用 `cmd /c npm start` 实测：stdout 打印 `[aipi-workbench] standalone host: http://127.0.0.1:62531/ userData: ...standalone\.userdata-npmstart`；随后清理进程与目录。**普通双击启动/普通用户 AppData 持久化留 S2/S4 验证**。
4. 单实例锁（`app.requestSingleInstanceLock`）在本机 Electron 下同样被 Chromium lock 文件 access denied 影响导致 app.quit；S1 不做（计划原本放 S2），代码注释已写明。

## 3. 自测（已跑）

```
cd standalone
npm run test:smoke
```

结果：**28 项全 PASS，exit 0**；原始输出 [evidence/s1-smoke.out](evidence/s1-smoke.out)；截图 [../screenshots/s1-standalone.png](../screenshots/s1-standalone.png)（1424×861，114,416B）。

覆盖：
- Electron 启动 + CDP（Chrome/152.0.7977.169）、页面标题「小安派工作台」、URL 是 `http://127.0.0.1:<port>/`；
- `.aipi-wb` 恰好 1 个、9 张 `.aipi-card`；
- 默认画布 `已接 3 / 6`（AiPi-NodeMCU-Hub + 雷达/灯/语音）且逻辑区有 4 条自动推断规则；
- 独立对话占位 `[data-standalone-chat]` 存在、`.aipi-chat-note`（旧 DSH 会话缺失提示）为 0；
- 页面自身错误数组 `[]`；真实浏览器 `Runtime` 采集 error 为空、未捕获异常为空（警告列表也一并捕获，无 Electron CSP 警告；早期未加 CSP 时曾有 Electron Security Warning，已用 CSP 修掉）；
- preload app-info 正确（standalone=true、userDataDir===测试临时目录、electron 44.11.5）；
- 交互：切「代码」(`.aipi-code.show`) 并切回预览；点「温湿度模组」卡片后属性显示 `sensor.read_temp` / `temp_change`；「添加插件」弹窗可开可关；
- 独立 API：GET plugins → 9 个；dir 在临时 userData；POST install 本地 fixture → `smoke-custom` 成功、列表 10 个；remove → 成功回 9 个；GET updates → ok/[]；GET agent/poll → []；standalone/package.json 无 dsh 字段；
- 启动日志含 `[aipi-workbench] standalone host:`，stdout 不含 DSH 路径/DSH env；`AIPI_SMOKE_STDERR=1` 捕获的 Electron stderr 仅 `DevTools listening...` 一行（无错误）；
- 所有新 JS `node --check` 通过（main/preload/server/launch/smoke/boot/start）。
- 语法检查：`node --check standalone/{main,preload,server,launch,smoke-test}.cjs`、`boot.js/start.js`。

## 4. 范围/未做（S1 按计划）

未做：原生 `.aipi` 打开/保存对话框、自动保存恢复、userData 内插件/草稿跨重启持久化测试、单实例/窗口记忆（S2）；真正独立 AI 对话/provider 设置（S3，当前为占位）；打包（S4）。未改 DSH/旧插件运行时（根 `lib/client.js` 原样复用；`index.js` 不参与启动）。工具栏「连接设备 / 下发到设备」仍是原 UI 演示。

## 5. 给 Tester / Reviewer

- 可直接复跑 `npm run test:smoke`；E2E 脚本启动自己的 Electron（临时 userData 放在 `standalone/.smoke-*`，结束删除）。
- 请独立检查 `standalone/` 的 require/import 是否出现 `@deepseek-ai` 或 DSH 读取；检查 `package.json` 无 dsh 字段；确认 smoke stdout 的 DSH scrub 逻辑；确认普通用户默认 userData 与沙箱内覆盖区别写清。
- 限制项（普通桌面启动、AppData 默认路径、单实例锁）本轮未验证；如认为影响 S1 通关，请在报告写明阻塞/建议。

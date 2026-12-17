# S1 独立测试报告 · 独立 Electron 壳与核心工作台

- 角色：S1 独立测试者（子智能体 `s1-tester`；未参与实现，未改实现代码）
- 时间：2026-12-15 16:40–16:46（Asia/Shanghai）
- 基线：[PLAN.md](../PLAN.md) v1.0（16:31 需求变更）、[S1-evidence.md](S1-evidence.md)、[s1-standalone.png](../screenshots/s1-standalone.png)
- 范围：独立复核 S1-1..S1-6；S1-7 的代码审按约定留给 Reviewer，本席不代判。测试中的临时 CDP 探针与临时 userData 只放在 `standalone/.tester-scratch/`（已删除，未进交付），没有改 `standalone/`、`lib/` 或其他实现文件。

## VERDICT

**PASS（测试关）** — S1-1..S1-6 都有本席独立实跑的通过证据，没有发现阻塞 S1 验收的问题。**通关登记仍需 Reviewer 对 S1-7 的独立结论。**

这个 PASS **不把下列事项当作已验证**：普通 Windows 用户机上不带环境覆盖的默认 `npm start`、默认 `%APPDATA%\aipi-workbench` 可写/跨重启、单实例、原生工程文件对话框/持久化（S2）、真实独立 AI 对话（S3）、打包产物（S4）。本席复现了本 harness 下 Electron 默认 sandbox 启动失败；该限制在证据 §2 已如实写明，不把它算成通过项。

## 1. 实际命令与关键输出

### 1.1 官方 smoke：独立复跑通过

```
cd standalone
$env:AIPI_SMOKE_STDERR='1'
npm run test:smoke
```

本席的父进程环境当时**确实含有** `DSH_HOME=D:\Users\Seahi\.dsh`、`DSH_PROFILE_DIR` 等 `DSH_*` 和 `ELECTRON_RUN_AS_NODE=1`；smoke 仍然跑通。输出摘要：

- `PASS app 启动并开放 CDP :: Chrome/152.0.7977.169`
- `PASS 页面 URL 是本地 http :: http://127.0.0.1:56787/`
- `PASS .aipi-wb 渲染且唯一 :: 1`
- `PASS 插件库卡片 9 个 :: 9`
- `PASS 默认画布（主机 + 雷达/灯/语音，已接 3/6）`
- `PASS 逻辑区有 4 条自动推断规则`
- `PASS 独立对话占位存在（不渲染 DSH 会话）`
- `PASS 切到「代码」显示 code 视图并可切回`、`PASS 点温湿度插件卡片后属性显示其能力`、`PASS 「添加插件」弹窗可开可关`
- `PASS 真实浏览器控制台 error 为空`、`PASS 未捕获异常为空`
- `PASS 截图已保存 :: ...\docs\standalone-electron\screenshots\s1-standalone.png`
- `SUMMARY {"total":28,"failed":0,"screenshot":"...\\s1-standalone.png","userData":"...\\standalone\\.smoke-QEICcb","port":56783}`；**exit 0**（`port:56783` 是 CDP 端口，页面 URL 是上面的 56787）。
- stderr tail 只有一行 `DevTools listening on ws://127.0.0.1:56783/...`；结束后无 `.smoke-*` 目录、无残留 electron 进程。
- 截图实测 1424×861、114,416B；复跑前后 SHA-256 都是 `99F55E63E58BA9DC6FF8A518C71B937EA63948917CD79F5B4B8DBE1A1C0A3605`。本席另打开截图看过：是真实工作台页面（主机+雷达/灯/语音、温湿度属性、底部「4 条规则」、右侧独立对话占位），不是 DSH Web，也不是自绘预览。

smoke 的 `cleanEnv()`（[smoke-test.cjs](../../../standalone/smoke-test.cjs) 第 31–39 行）确实过滤 `/^DSH_/i` 与 `ELECTRON_RUN_AS_NODE`，同时丢弃调用方 `AIPI_WORKBENCH_USER_DATA` 后再设成工作区内 `.smoke-*` 目录。上面的实测是在这些变量存在时通过的，可印证 scrub 生效（若子进程仍带 `ELECTRON_RUN_AS_NODE=1` 就不会开窗）。

### 1.2 `node --check`、独立性静态检查

```
cd standalone
node --check launch.cjs        # exit 0
node --check main.cjs
node --check preload.cjs
node --check server.cjs
node --check smoke-test.cjs
node --check renderer\boot.js
node --check renderer\start.js
node --check renderer\vendor\react.js
node --check renderer\vendor\react-dom.js
```

全部 exit 0。两个 vendor 文件的 SHA-256 与 `standalone/node_modules/react`/`react-dom` 的 UMD 生产文件逐一相等（React 页面里报告 `18.3.1`）。

- `standalone/package.json` 键：`name,productName,version,description,private,type,main,scripts,devDependencies,dependencies`；`'dsh' in pkg` 为 false，无 `dsh.bundle` / `dsh.client`，脚本为 `start: node launch.cjs`、`test:smoke: node smoke-test.cjs`。
- 对 `standalone/` 源码（不含 `node_modules`）扫 `@deepseek-ai|DSH_HOME|DSH_`：只有 `server.cjs:11` 的注释和 `smoke-test.cjs:177` 的 stdout 正则；没有 import/require `@deepseek-ai/*`，没有读取 `DSH_HOME`/DSH env。`standalone/node_modules` 下也没有 `@deepseek-ai` 目录。
- 运行时实际被页面加载的根 `lib/client.js`：唯一的外部 `require` 是 `react`（第 22 行），没有 `process.env`，`fetch` 目标只有相对路径的 `/aipi-workbench/*`。
- `main.cjs` 的 require 树只有 `electron`、`node:path/fs`、`./server.cjs`；`server.cjs` 只 require Node 内置；`launch.cjs` 只 require `node:child_process` 与 `electron`。没有根 `index.js`、`cordis.patch.yml` 或 Cordis/DSH 模块进入启动路径。

### 1.3 启动器 `launch.cjs`：sandbox 门控（mock spawn 探针，未真正启动 Electron）

拦截 `child_process.spawn` 后 require `launch.cjs`，得到：

| 环境 | 实际传给 electron 的 args | 子进程 env 有 `ELECTRON_RUN_AS_NODE`？ |
|---|---|---|
| 无 `AIPI_*` 标志 | `["."]` | 否（父进程原为 `1`，被删） |
| `AIPI_NO_SANDBOX=0` | `["."]` | 否 |
| `AIPI_NO_SANDBOX=1` | `["--no-sandbox","."]` | 否 |
| `AIPI_WORKBENCH_DEV=1` | `["--no-sandbox","."]` | 否 |
| `AIPI_WORKBENCH_DEV=yes` | `["."]` | 否 |

即：**只有显式 `AIPI_NO_SANDBOX=1` 或 `AIPI_WORKBENCH_DEV=1` 才会关 sandbox，产品默认保持 sandbox**。多余参数会转发到 Electron 后面。

本 harness 中不带这些覆盖、但仍把 `AIPI_WORKBENCH_USER_DATA` 指到工作区临时目录时：

- `electron .` → 很快退出，Node 报 exit code `2147483651`（即 0x80000003；与证据里的有符号写法 `-2147483645` 一致），stderr 空。
- `node launch.cjs` → 同样 exit `2147483651`。

这与证据 §2「本 harness 中 Electron 默认 sandbox 启动会崩」一致，是环境限制，**不算默认普通桌面启动已验证**。

带文档要求的覆盖后，走真正的 `npm start`（`cmd /c npm start -- --remote-debugging-port=<临时端口>`）成功打开独立窗口：宿主 URL `http://127.0.0.1:50507/`，CDP 目标 URL 即该 URL，页面 UA 含 `Electron/44.11.5`。本席的 CDP 环境里还把 `DSH_HOME` 指到工作区内一个不存在的路径、并清掉 `DSH_*`/`ELECTRON_RUN_AS_NODE`；应用照常启动，且该无效 DSH 路径始终没有被创建。

### 1.4 本席独立 CDP 深度测试（不只是 smoke 的文本自夸）

写了一个临时 CDP 探针（在 `standalone/.tester-scratch/`，测后删除），同时用 `Runtime`、`Log`、`Network` 域：先启用再 `Page.reload` 重新读取整页，收集 console/exception/network，逐项用 DOM 结构与真实 API 响应断言。结果：

| 启动方式 | 结果 |
|---|---|
| 直接 `electron .`（`--no-sandbox`、临时 userData） | **60 PASS / 0 FAIL**，exit 0，页面 URL `http://127.0.0.1:54164/` |
| 经 `npm start` 启动器（`AIPI_NO_SANDBOX=1`、临时 userData） | **52 PASS / 0 FAIL**，exit 0，页面 URL `http://127.0.0.1:50507/` |
| 同一 userData 经 `npm start` 再启动（验证插件落盘） | **46 PASS / 0 FAIL**，exit 0，新端口 `http://127.0.0.1:53673/`，`tester-custom` 仍在（source=`installed`，共 10 项） |

关键实测（DOM 结构计数，不再只是正文 regex）：

- `location.href` = `http://127.0.0.1:<随机端口>/`、hostname `127.0.0.1`、`pathname=/`；CDP page target URL 与该 host URL 完全相同；端口不是 DSH Web 的 52203。UA：`... AiPiWorkbench/0.1.0 Chrome/152.0.7977.169 Electron/44.11.5 ...`。全部渲染器请求（含轮询 `/agent/poll`）都只打该应用 origin，没有外网请求、没有 HTTP>=400 的资源响应（我故意制造的负例请求除外，见下）。
- 页面里 `typeof window.require/process/module` 都是 `undefined`；`window.aipiDesktop` 键恰为 `['getInfo','isStandalone','platform']` 且冻结；`getInfo()` 返回 `standalone:true, electron:'44.11.5', version:'0.1.0', rootDir:<repo>, userDataDir:<临时 userData>, pid`。
- 适配层状态：`errors:[]`、`mounted:true`、`hasDef:true`、`seats:['main','sidebar.panellist']`；页面里 `window.React.version === '18.3.1'`；`#root` 有且仅有 1 个子元素。
- `.aipi-wb` 1 个；`.aipi-card` 9 个，名称覆盖全部 9 个内置插件（主机 AiPi-NodeMCU-Hub、雷达、温湿度、灯/继电器、四路继电器、1.3″ 屏幕、舵机、直流电机、Ai-WV01-32S 语音）。
- 默认画布 `.aipi-node` 4 个（1 个 host + 3 个插件），host 文本 `已接 3 / 6`；`.aipi-socket.on` 3 个；可见 `.aipi-wire` 3 条。三个插件分别占用 UART1 雷达、UART2 灯/继电器、UART3 语音。不是脚本里的文字假象，是 DOM 数量。
- **关于「4 条自动推断规则」的核实**：页面上显示的是 **2 张事件分组卡（有人靠近 / 有人离开）**，每组挂 2 个动作（开灯 + 语音播报），合计 4 条「事件×动作」；逻辑头显示「**4 条规则**」；`logicRules` 为 4；默认无编辑按钮（只读自动推断）。点「固化为规则」后变为 2 张可编辑规则卡（每张 2 个动作，共 4 个动作），代码视图 DSL 的 `rules` 变成 2 条（`when` 分别是 `person_enter`/`person_leave`，`then` 各 2 项）。**固化前 DSL 的 `rules` 是 `[]` 是原设计（自动推断规则只预览，固化后才进 DSL），不是故障。** 验收的「4 条」按逻辑头/动作级规则计；建议以后写测试不要把 4 当成 `.aipi-lgroup` 元素数。
- 「预览/代码」切换：点代码后 `.aipi-code.show` 为真、`display:block`，`pre` 文本 591 字符且是可 `JSON.parse` 的 DSL（键 `version,host,channels,rules`，`channels` 3 条）；`.aipi-stage` 变 `display:none`；切回预览后 code 隐藏、stage 恢复 `display:block`。固化之后再切代码，DSL `rules.length===2` 且 `then` 各 2 项（含事件/动作参数），见上。
- 点「温湿度模组」卡片：右侧 `.aipi-col.right` 属性栏出现名称、id `axk-temp`、能力 `sensor.read_temp`、事件 `temp_change`；点「放到画布」：节点 4→5（新节点含 `温湿度模组 UART4`），host 文本 `已接 4 / 6`，占用 socket 3→4，wire 3→4；点新节点再点「从画布移除」：回到 4 节点、`已接 3 / 6`、3 条 wire、右侧属性栏消失。
- 「添加插件」：点 `.aipi-addbtn` 出现 `.aipi-mask` + `.aipi-dialog`（`role=dialog`、`aria-modal=true`、标题「添加插件」、有输入框、空输入时安装按钮 disabled）；关闭按钮能关。**通过弹窗真实安装本地 fixture**：输入临时目录路径→「安装」→ 提示 `已安装 测试自装插件（v1.2.3）`，卡片 9→10，出现自装卡片；清单文件确实写到 `<临时 userData>/plugins/tester-custom/aipi-plugin.json`。关闭弹窗后 GET `/aipi-workbench/plugins` 200、`ok:true`、共 10 条、`dir` 以临时 userData 开头；自装 entry 的 `source:'installed'`、`cap:'sensor.tester'`、`version:'1.2.3'`、`io.out:['tester_event']`。
- 用 API `{remove:'tester-custom'}` 移除：200 ok，列表回 9，清单文件消失。再用 `{source:<本地 fixture 目录>}` 安装：200 ok，列表 10；整页 reload 后 UI 显示 10 张卡片并含「测试自装插件」。
- 重启持久化（超出 S1 最低线，额外核实）：保留临时 userData 后用 `npm start` 再启动（端口从 50507 变 53673），GET 列表仍有 10 项、`tester-custom` 的 `source` 仍是 `installed`。即已装清单确实从 userData 重新读到，不是进程内假状态。**未验证**默认 `%APPDATA%` 路径下的同样行为。
- API 行为：GET `/agent/poll` 200 `[]`；POST `/agent/result` 200 `{ok:true}`；删内置 `axk-temp` → 400「内置插件不能删除」；`../..` 这类 id → 400；缺 capability 的 manifest → 400。
- `GET /updates`：只有内置插件（都无 `npmName`）时 200 `{ok:true,updates:[]}`，零网络；装一个带不存在 `npmName` 的自装清单后请求，约 0.4–4s 返回 200，`{id:'tester-upd',current:'1.0.0',latest:null,outdated:false}`，不崩。
- **真正强制网络失败的离线路径**（用真实 `server.cjs` + `globalThis.fetch` 强制 `TypeError: fetch failed` 的 Node 探针，2 个自装清单均带 `npmName`）：`OFFLINE_UPDATES_STATUS 200 ms 2 fetchCalls 2`；body 为 `{"ok":true,"updates":[{"id":"offline-upd-a","current":"1.0.0","latest":null,"outdated":false},{"id":"offline-upd-b",...同}]}`；失败后再请求 `/agent/poll` 仍 200 `[]`。这才覆盖了 S1-4 的「网络不可用也不崩」；官方 smoke 的 updates 用例只走了零请求路径，本身覆盖不足。
- **安装不执行插件代码**：构造带 `main/entry/install/postinstall` 指向 `index.js`（一执行就会写 `EXECUTED.txt` 标记）的本地清单，经真实 `source` 安装 200；`<临时 userData>/plugins/tester-noexec/` 里**只有 `aipi-plugin.json`**，fixture 的标记文件不存在；静态上 server 只有 `JSON.parse`/`readFileSync`/`writeFileSync`，没有对清单的 `require/import/eval/new Function`。`iconSvg` 清单字段在客户端无渲染引用（客户端里的 `iconSvg` 是本地内置图标函数）。
- Console/异常：从 reload 开始采集，`Runtime.consoleAPICalled type=error` 为 `[]`、`Runtime.exceptionThrown` 为 `[]`、无 warning；`.aipi-chat-note` 为 0，`[data-standalone-chat]` 的文本含「独立运行，不依赖 DeepSeek Harness」「独立 AI 对话将在后续里程碑接入；当前这里暂为占位。」。浏览器 Log 只有一条 `source:intervention` 的 beforeunload 提示（我用 CDP `Page.reload` 重载已被我改脏的页面时 Chrome 的 UI 干预日志，不是 JS 错误/CSP 错）；此外的 4 条 `Failed to load resource ... 400` 全是我**故意**打负例（删内置/非法 id/缺 capability/重名覆盖探针）产生的预期 400，做洁净度断言时取了这些负例之前的快照。不作为缺陷。

### 1.5 静态定位（行号）与证据局限

- [smoke-test.cjs](../../../standalone/smoke-test.cjs):173 的 `check('console warnings 记录（仅信息）', true, ...)` 是**恒真计数项**；:116 的「本地 URL」只断言 `protocol==='http:'`，:121 的「4 条规则」是匹配正文 `/4\s*条规则/`，:177 名为「stdout/env 无 DSH」但实际只扫 `out`（env 是测试自己 scrub 的）。这些断言松散，本席上面的深度测试用结构和数量补了证，**不影响**本轮判定，但建议后续收紧。官方 28 项里该恒真项不应被当成独立验证。
- [S1-evidence.md](S1-evidence.md) §2 四条环境限制（sandbox 崩溃、AppData/Temp 写失败、npm start 需覆盖、单实例锁）如实写了，且我复现了第 1 条；[standalone/README.md](../../../standalone/README.md) 第 16 行说普通 Windows 上 `npm start` 直接起/数据在 `%APPDATA%` 是肯定句式，但同文件第 27 行与证据又写未实测——建议改成「预期/未在普通桌面实测」，属文档措辞小瑕疵（Reviewer 亦已指出）。证据头部「约 16:31–16:50」的结束时刻早于文件 mtime，也只能当估计，不要当时间线证据。
- 测试时，本测试者所在宿主自身就是 DSH Web（127.0.0.1:52203），无法声称机器上「没有 DSH 进程」。能证的是：被测应用是独立 Electron 进程，页面 URL 是应用自己的随机端口而非 52203，全部渲染器请求只访问该 origin，主进程 require 树不含 DSH/Cordis，也没有启动 DSH 子进程。`lib/client.js` 共享文件仍保留 DSH 会话代码/注释，但它们被 `start.js` 的 `renderFactorySlot('conversation.content')` 替换，实际不执行。
- `launch.cjs` 只清 `ELECTRON_RUN_AS_NODE`，不清 `DSH_*`（产品不读它们，无碍）；smoke 才清 `DSH_*`。不要把它写成「产品启动器清空 DSH env」。

## 2. 逐条验收

| 项 | 判定 | 独立依据与边界 |
|---|---|---|
| S1-1 独立启动/无 DSH 依赖 | **PASS（隔离环境，带已披露限制）** | 代码 require 树无 DSH/Cordis；`standalone/package.json` 无 dsh 字段；用真实 `npm start` + `AIPI_NO_SANDBOX=1` + 工作区临时 `AIPI_WORKBENCH_USER_DATA` 启动并连上 CDP，页面 UA 为 Electron 44.11.5；`DSH_HOME` 指向不存在路径时仍启动且该路径未被创建。**未验证**普通桌面默认启动/默认 AppData；本 harness 无 flag 启动 exit 2147483651（与证据一致）。 |
| S1-2 默认 UI/DOM/截图/console | **PASS** | smoke 28/0 exit 0；深度 CDP：`.aipi-wb`=1、9 cards、4 nodes（1 host+3）`已接 3/6`、3 socket+3 wire、逻辑头 4 条规则（2 事件组 × 2 动作，固化后 DSL 2 规则 × 2 动作）、独立占位存在、旧 `.aipi-chat-note`=0；真实 console error/exceptions 为空；截图 1424×861 哈希前后一致。 |
| S1-3 界面交互 | **PASS** | 插件卡片显示属性；「预览/代码」真实切换且 DSL 可 parse；添加插件弹窗可开、可关、可填路径并完成本地安装；另验证放到画布/移除节点、固化为规则、页面 reload。无未捕获异常。 |
| S1-4 独立宿主 API | **PASS** | GET plugins 200/count 9/`dir` 为临时 userData；POST install（本地 source 与 manifest 两种）→ 10 条，清单写到 userData，不写真实 DSH；remove → 9；重启同 userData 仍 10；`updates` 默认空数组、未知 npm 包 200/null、fetch 强制失败的离线探针 200/latest:null 且服务仍响应；agent poll→[]、result→ok；安装的清单里的可执行文件未被复制/执行。 |
| S1-5 不依赖 DSH | **PASS** | 静态扫描：无 `@deepseek-ai/*` import/require、无 DSH env/path 读取、无 DSH 模块装入（只 node 内置/electron/./server.cjs，页面只 require react）；只访问 `/aipi-workbench/*` 和本地静态资源；旧根插件 `index.js`/cordis 不在启动路径。共享 `lib/client.js` 的 DSH 分支未被执行（占位替换）。测试宿主本身在跑 DSH，故只作「应用不启动/不连接 DSH」的结论。 |
| S1-6 语法/自测可重复 | **PASS** | 9 个新 JS（含两个 vendor）`node --check` 全 0；官方 smoke 独立复跑 28/0；本席深度探针三类启动路径 60/0、52/0、46/0；重复运行截图哈希稳定、残留 0。 |
| S1-7 Reviewer 代码审 | **Reviewer 待判** | 按约定由独立 Reviewer 走代码/diff 审查（范围、可维护性、安全）；本席不代判、也不把 Reviewer 的结论算作自己的实测。本席只把发现的风险放进下面「非阻塞」。 |

## 3. 阻塞项

**无**（按 PLAN v1.0 的 S1 验收口径）。S1-7 的 Reviewer 结论尚未由测试者代判。

## 4. 非阻塞问题 / 观察（建议修，但不改本轮 PASS）

1. **N1［中］自装清单可用内置 id 覆盖内置，随后又被「内置不能删」永久卡住（独立复现）。** 用临时 userData 经真实 API POST `{manifest:{id:'axk-temp', name:'SHADOW TEMP', version:'9.9.9', capability:{cap:'sensor.shadow',type:'sensor'}}}` → `installStatus 200, ok:true`；GET 列表里 `axk-temp` 变 `source:'installed', name:'SHADOW TEMP'`；再 `{remove:'axk-temp'}` → `400 {"ok":false,"error":"内置插件不能删除"}`。原因：[server.cjs](../../../standalone/server.cjs):160-165 的 `readAll()` 先放内置再按 id `Map.set` 让 installed 覆盖内置，:193-201 安装只校验格式，:174 删除却先查 `builtinIds`。建议：安装时大小写不敏感地拒绝内置 id（或给自装项独立命名空间并永不覆盖内置）；保留「自装可删」不变式。**只影响冲突输入，不破坏 S1 的正例（自定义 id 安装/删除）；内置的 9 个默认状态仍是 9。**（Reviewer 的 F1 也指到同一处；此处是本席另一次独立复现。）测试中我清掉了临时 userData 下的影子目录；未触碰真实用户数据。
2. **N2［中，面向 S2］localStorage 自动保存绑在「随机端口 origin」上，跨重启不会恢复。** 客户端把草稿写 `localStorage['aipi-workbench:autosave']`（`lib/client.js:1137-1155/1159-1167`），而每次启动 HTTP host 端口随机。实测 ud5 的 Chromium LevelDB 里确有旧 origin `http://127.0.0.1:54164` 的 autosave 数据；随后同一 userData 两次新启动（端口 57653、61281）里 `Object.keys(localStorage)=[]`、`autosaveLen=0`、`rules=0`（回到默认）。S1 允许 localStorage 自动保存，故不阻塞 S1；但 **S2 的「自动保存恢复：重开应用后恢复」按现状做不到**，需改成稳定的 app 协议/固定 origin，或把草稿写进 userData 由主进程读写。
3. **N3［低］安装后的 UI 管理入口没有接起来。** `lib/client.js` 里 `checkUpdates`、`removePlugin`、`installPlugin`、`pluginUpdates` 都只出现一次（定义处），没有调用点；UI 没有自装插件的卸载入口或「检查更新」按钮，移除/更新只能走 API（本报告中的 remove 就是走 API）。S1-3/S1-4 没要求 UI 卸载或版本检查，故不判失败；结合 N1，装到冲突/坏清单后用户只能清 userData 目录。建议补接 UI 操作或在 README 写明当前只有 API。
4. **N4［低］官方 smoke 的若干断言偏弱（不影响本轮，但别把它们当全覆盖）。** 详见 §1.5：一个恒真项、URL 只看 protocol、规则只数标题、stdout/env 检查只扫 stdout。深度测试已用结构断言补证。建议下轮把这些断言改硬并把 `node --check` + 依赖扫描也放进测试脚本。
5. **N5［低，文档措辞］** 见 §1.5 第二条：README 第 16 行对「普通 Windows 上默认启动/AppData」用了肯定句式，应改成「预期/未在本机实测」；证据时间区间写成 16:31–16:50 但文件 16:40 已落盘，属时间戳笔误。

## 5. 未验证 / 不计入通过

- **普通 Windows 桌面（非 agent 沙箱）默认启动**：不加 `--no-sandbox`、不改 userData；以及默认 `%APPDATA%\aipi-workbench` 的目录创建/Chromium cache/Lock 可写与跨重启。本席只复现了 harness 中无 flag 启动失败，以及带 `--no-sandbox` + 工作区临时 userData 的成功；不能声称普通用户环境已验证。
- 单实例锁、第二实例聚焦、窗口大小/位置记忆（PLAN 放 S2；`main.cjs` 现无 `requestSingleInstanceLock`）。
- 原生 `.aipi` 打开/保存对话框、文件往返、自动保存恢复、已装插件之外的用户设置持久化（S2）。本席只额外验证了已装插件跨重启；localStorage 草稿跨重启反而有 N2 风险。
- 真正独立 AI 对话、provider 设置/密钥存储（S3）；打包后可脱离仓库启动（S4）；真实硬件连接/下发/编译（旧 UI 仍为演示，不属 S1）。
- 远端清单来源（GitHub / npm / 任意 URL）的实际成功安装：本席只测了本地目录、直接 manifest、未知 `npmName` 的 updates 与强制 fetch 失败的离线分支；没对公网 GitHub/npm 做安装尝试，也没测代理/证书/TLS 失败细节。
- 「物理断网」的更新请求：用真实 server + 强制 fetch 失败覆盖了错误路径，不是拔网线/防火墙级断网。
- 本机 DSH 进程存在与否的强断言（测试宿主自身是 DSH Web，见 §1.5）；应用侧未启动 DSH 子进程由 require 树/网络/进程观察支撑。
- S1-7 的安全/可维护性完整代码审：留给 Reviewer。

## 6. 复跑方法与交付边界

- 官方自测复跑只需：`cd standalone; npm run test:smoke`（会重写 `docs/standalone-electron/screenshots/s1-standalone.png`，字节应稳定为上面的 SHA-256；本席跑后该文件哈希未变、`.smoke-*` 已清理、无残留 electron）。
- 本报告里的深度 CDP、离线更新、无执行、localStorage、启动参数探针是为了独立取证而临时写的；都在 `standalone/.tester-scratch/` 内，**已整体删除**，没有留在交付物里，也没有改实现代码或仓库其它文件。除了本报告外，未写其它交付文件。

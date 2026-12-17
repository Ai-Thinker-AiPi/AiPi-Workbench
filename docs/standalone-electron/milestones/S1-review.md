# S1 独立评审报告 · 独立 Electron 壳与核心工作台

- 评审角色：S1 独立评审者（子智能体 `s1-reviewer`，未参与实现）
- 评审时间：2026-12-15 16:40–16:44（Asia/Shanghai）
- 审查基线：[PLAN.md](../PLAN.md) v1.0（16:31 需求变更）、[S1-evidence.md](S1-evidence.md)、[s1-smoke.out](evidence/s1-smoke.out)、[s1-standalone.png](../screenshots/s1-standalone.png)
- 审查对象：`standalone/` 的 `package.json`、`main.cjs`、`preload.cjs`、`server.cjs`、`launch.cjs`、`smoke-test.cjs`、`renderer/{index.html,boot.js,start.js,theme.css}`、`vendor/`、`README.md`、`.gitignore`，以及 `lib/client.js`、`assets/plugins/builtin.json`、根 `package.json` 的复用关系。
- 范围说明：没有改实现代码；旧 `desktop-adaptation` M1–M3 的阶段成果不在本次重审范围。工作区中 `lib/client.js` / 根 `package.json` 的未提交修改 mtime 为 14:55 / 15:54，早于 16:31 的 PLAN 变更，不属本轮 S1 改动；旧 DSH 根插件（`index.js`、根 `package.json` 的 `dsh` 字段）原样保留。

## VERDICT

**PASS**（仅限 S1 范围；本席未发现阻塞 S1 验收的问题）。

本 PASS **不把以下未验证项当作通过**：普通 Windows 用户机上不带环境覆盖的默认 `npm start`、默认 `%APPDATA%\aipi-workbench` 可写与跨重启持久化、单实例、打包产物。这些要么是计划明确留给 S2/S4 的，要么已被实施者如实写成未验证。下文 F1/F2 虽不判为 S1 阻塞，但建议作为 S2 的第一批加固项，不要留到打包前。

## 一、验收逐条结论

| 项 | 结论 | 依据与边界 |
|---|---|---|
| S1-1 | PASS（隔离环境） | 源码 require 仅 Electron / Node 内置 / `./server.cjs`，无 `@deepseek-ai/*`、无 DSH env/path 读取；`standalone/package.json` 键中没有 `dsh`；Electron 44.11.5 已安装。本席用 `AIPI_NO_SANDBOX=1` + 工作区内临时 `AIPI_WORKBENCH_USER_DATA` 独立跑 `npm start`：得到 `[aipi-workbench] standalone host: http://127.0.0.1:59356/`，`GET /` 200 且标题为「小安派工作台」。**带环境覆盖的启动成立；普通用户默认启动未验证**（见第四、五节）。 |
| S1-2 | PASS | 独立复跑 smoke：28 PASS / 0 FAIL / exit 0；`.aipi-wb` 1 个、`.aipi-card` 9 个；页内错误 `[]`、CDP 控制台 error 空、未捕获异常空。截图是真实 Electron CDP 输出（1424×861，114,416B，SHA-256 `99f55e63…605`），可见主机 + 雷达/灯/语音三插件、属性面板（温湿度）、底部逻辑条与「4 条规则」、独立对话占位。DOM 断言有的只是正文文本匹配（见 F4），但截图与代码互相印证。 |
| S1-3 | PASS | smoke 实测：切「代码」出现 `.aipi-code.show` 并切回；点「温湿度模组」卡片属性出现 `sensor.read_temp` / `temp_change`；「添加插件」弹窗 `.aipi-mask` 可开可关；console error / exception 空。 |
| S1-4 | PASS（一项覆盖不足） | 独立 API：GET plugins 200、9 个、`dir` 在临时 userData；POST 本地 fixture 清单 → 安装 `smoke-custom` → 列表 10 个 → remove → 回 9 个；updates → ok/[]；agent/poll → []。实现上远程来源只 `JSON.parse` 后存 `aipi-plugin.json`，无 require/import/eval 清单内容的路径。「updates 网络不可用」只验证了无 `npmName` 的零请求路径，真正发请求的离线路径没被跑到（代码有 try/catch + 4s Abort，静态看会返回 latest:null），见 F4。 |
| S1-5 | PASS（静态为主） | 代码层无 DSH 模块、无 `DSH_HOME`/profile 读取；`userDataDir` 只由 `app.getPath('appData')/aipi-workbench` 或测试用的 `AIPI_WORKBENCH_USER_DATA` 得出（`standalone/main.cjs:20-24`）；根 `index.js`、`cordis.patch.yml` 未被任何 S1 代码引用；服务只读根 `lib/client.js`、`assets/plugins/builtin.json`、`icon.svg`。smoke 清空 `DSH_*` 与 `ELECTRON_RUN_AS_NODE`。旧根插件仅作为可被 DSH 加载的 legacy 存在，不进入启动路径。 |
| S1-6 | PASS | 本席独立 `node --check`：`main.cjs`、`preload.cjs`、`server.cjs`、`launch.cjs`、`smoke-test.cjs`、`renderer/boot.js`、`renderer/start.js` 全部通过。`npm run test:smoke` 复跑 exit 0；运行前后截图哈希相同；结束后无 `.smoke-*` 残留、无 electron 进程。vendor 两个 UMD 文件与 `node_modules/react/umd/react.production.min.js`、`react-dom/umd/react-dom.production.min.js` 哈希逐一相等，版本 18.3.1。 |
| S1-7 | PASS（有非阻塞发现） | 见第二、三节。contextIsolation / sandbox / nodeIntegration 设置正确；仅 127.0.0.1 随机端口；无 DSH 数据写入；不执行远端代码。发现的注册表冲突、本地 API 缺少来源校验、清单字段未校验，不改变 S1 判定，但应当修。 |

## 二、独立复核记录

以下均由本席在本机重新执行，没有改实现代码，没有碰真实桌面 profile / `%APPDATA%`。

1. **语法**：上列 7 个文件 `node --check` 全 OK；`package.json` 可解析，键为 `name, productName, version, description, private, type, main, scripts, devDependencies, dependencies`，无 `dsh`；`standalone/node_modules` 无 `@deepseek-ai`。
2. **smoke**：`cd standalone; npm run test:smoke` → `SUMMARY {"total":28,"failed":0,"screenshot":"…\\s1-standalone.png","userData":"…\\.smoke-p2j4Lj","port":56921}`，exit 0；页面 URL `http://127.0.0.1:56923/`。截图 SHA-256 运行前后均为 `99F55E63E58BA9DC6FF8A518C71B937EA63948917CD79F5B4B8DBE1A1C0A3605`（复跑会重写截图文件，但字节相同）。没有遗留 `.smoke-*` 目录，也没有遗留 Electron 进程。
3. **启动器**：清掉 `DSH_*`/`ELECTRON_RUN_AS_NODE`，加 `AIPI_NO_SANDBOX=1`、`AIPI_WORKBENCH_USER_DATA=<standalone 内临时目录>` 后 `cmd /c npm start` → 宿主机 URL 行出现，`GET /` 200、795B、标题存在；临时目录下确实生成 Chromium 数据（Cache、blob_storage 等），说明 `app.setPath('userData')` 生效；结束后清理，无遗留 electron 进程。**这不是普通用户默认路径的验证。**
4. **服务端探针**（直接 `require('./server.cjs')` 起临时 userData，仅本席临时目录）：
   - `server.address()` → `{address:'127.0.0.1', family:'IPv4', port:55113}`。
   - 目录穿越：`/renderer/..%2f..%2fpackage.json` 403；`/renderer/..%5c..%5cpackage.json` 403；`/renderer/%2e%2e%5cpackage.json` 403；`/renderer//etc/passwd` 403；`%00`、空目录等 404。未发现可越出 `RENDERER_DIR` 的路径。
   - id：`../..`、`..`、`a/b` 均 400；空 id 400。**但 Windows 保留名 `CON`、结尾带点的 `a..` 被 200 接受**（可用性/可移植性问题，非穿越）。
   - 删除内置 `aipi-hub` → 400「内置插件不能删除」（正确）。**但安装同 id 清单可以覆盖内置**，详见 F1。
   - 跨站形态请求：`POST /aipi-workbench/plugins/install`，`content-type: text/plain` + `Origin: https://evil.example` → 200 且成功写入 `cross-origin-probe`；`GET /aipi-workbench/plugins` 带 `Host: evil.example` → 200 / 5010B。详见 F2。

## 三、评审发现

### 阻塞项

无（按 S1 验收口径）。

### 非阻塞项（按建议处理优先级排序）

**F1［中］自装清单可与内置 id 冲突：能覆盖内置、随后又删不掉。**
`server.cjs:160-165` 的 `readAll()` 先放内置再放已装，`Map.set` 让同 id 的已装项覆盖内置；`server.cjs:193-201` 的安装只校验格式，不拒绝与内置重名；`server.cjs:174` 的删除却因原名属内置而永久 400。实测：POST `{manifest:{id:'aipi-hub', name:'SHADOW HUB', capability:{cap:'fake.y'}}}` → 200；再 GET，`aipi-hub` 的 name 变成 `SHADOW HUB`、`source` 变 `installed`；再 POST `{remove:'aipi-hub'}` → 400「内置插件不能删除」。另装 `AIPI-HUB` 时（Windows 文件系统大小写不敏感）会写进同一个目录，列表同时出现 `aipi-hub`（builtin 又露出来）与 `AIPI-HUB`（installed），删除后者后目录消失、内置恢复。对 S1 验收的安装/删除正例无影响；但「内置不可删」的不变量被绕开，且给伪造内置卡片/能力留了口子（只改清单数据，不执行代码）。建议：安装时按小写比较拒绝所有内置 id（或给自装项设独立命名空间并禁止覆盖内置）；删除时同时考虑大小写别名；补一条「内置 id 重名安装被拒」的测试；顺手拒绝 Windows 保留设备名和结尾点/空格。

**F2［中］本地 HTTP 写接口缺少来源/令牌校验；loopback + 随机端口不是身份边界。**
`server.cjs:241-301` 没有校验 `Host`、`Origin`、启动随机令牌；`readJsonBody`（110-124）也不要求 `Content-Type: application/json`。实测 `text/plain` + 任意外域 `Origin` 的 POST 直接进入安装流程并写入；任意 `Host` 的 GET 返回 200 与完整清单（含绝对 `dir`）。这意味着同一台机器上的任意本地进程可改插件注册表；若浏览器对公共网页→loopback 的限制（CORS/PNA）被绕过（DNS rebinding 等），远程网页也可能触达。**没有对 Chromium 152 做浏览器侧利用复现**，所以只按「缺少防护、影响限于本地 userData 里的清单数据；无代码执行、无 DSH 写入」计，不按 S1 阻塞处理。建议：在 `will-navigate`/HTML 注入之外，给 `/aipi-workbench/*` 全部加一层校验——每启动一次性随机 token（由主进程经 preload 或页面注入交给同一源页面，写请求必须携带）、只接受 `Host == 127.0.0.1:<port>`、有 `Origin` 时必须同源、写接口强制 `application/json`；不满足一律 403。或者这层 API 改走 IPC/自定义协议，不再用 HTTP。S2 会新增文件对话框 IPC、插件持久化，宜在此之前定好这个边界。

**F3［中低］清单只校验了 id/name/capability.cap，其余字段原样存、原样进渲染。**
`server.cjs:20-46` 的 `toCatalogEntry` 把 `capability.events/params` 直接当 `io.out/io.in` 数组用（不做 `Array.isArray` / 元素类型检查）；`price`、`icon` 等也有非字符串透传。`lib/client.js:2432-2433` 会把 `io.out` 的元素直接当 React child 渲染——若元素是对象，React 会抛「Objects are not valid as a React child」，选中该插件时整棵 `root` 卸载、只剩错误条，且因为清单已落盘、重启后依旧，除非手动删 userData。此条为代码推演，未做端到端复现；未发现来自清单字段的脚本执行路径（字符串由 React 转义，`iconSvg` 清单字段未被渲染，`dangerouslySetInnerHTML` 只用于本地 ICON 表）。建议：服务端边界做 schema 校验和归一化（字符串/字符串数组、长度上限、枚举、剥离未知字段，无效则 400）；这也正好能让 Tester 更容易验证「清单只是数据」。

**F4［低］“28 项 PASS”的真实覆盖面小于字面。**
- `smoke-test.cjs:173` 的 `check('console warnings 记录（仅信息）', true, …)` 恒真，不计入有效断言；本次输出无 warning detail，故「无 CSP warning」这个结论本身与输出一致。
- `smoke-test.cjs:116` 的「本地 http」只比较 `location.protocol === 'http:'`，没有断言 host 为 127.0.0.1（port 只是打印）；`:121` 的「4 条规则」是 `/4\s*条规则/` 匹配正文标题，不是数规则卡；`:120` 的画布检查是正文子串，不是节点数量；`:126` 的「preload 只暴露最小 app-info」只验两个字段，不验暴露面；`:177` 的检查名写「stdout/env 无 DSH」，实际只扫 `out`，env 是测试自己 scrub 的；`:172` 截图保存只在有数据时记一项，若沿用上一轮旧截图不能发现。
- smoke 不含 `node --check`，也不扫描 `@deepseek-ai` / DSH_HOME；S1-5 的独立性结论来自代码阅读，不是这 28 项。S1-6 的语法结论来自实施者另跑的检查与本席复核。
- `:160-161` 的 updates 仅覆盖无 `npmName` 的零网络路径（输出已如实写「无需联网」）；有 `npmName` + 断网/超时这条 S1-4 字面要求没有被自动化验证，建议加一个强制失败/超时的注册表 stub 或环境变量测试。
建议 Tester/后续里程碑把这些弱断言收紧：结构数量用 DOM/状态、host 断言 `location.hostname`、preload 暴露面用 `Object.keys(window.aipiDesktop)`、子进程 env 与源码扫描分开断言。

**F5［低］文档措辞/时间戳有小瑕疵。**
- `standalone/README.md:16` 写「普通 Windows 用户机器上，`npm start` 直接起 Electron（sandbox 保持开启），应用数据在 `%APPDATA%\aipi-workbench`」，是陈述句；同文件 27 行与 [S1-evidence.md](S1-evidence.md) 第 2 节又明确说普通桌面启动/AppData 可写未实测。应改成「预期/设计上…未在本机实测」，避免让人把待验证事项读成已通过。
- README 给的开发临时目录 `$PWD\.userdata-dev` 不在 `standalone/.gitignore`（只忽略 `.smoke-*/`、`.userdata-test/`）；实际用的是 `.userdata-npmstart` 且已清理。建议补 `/.userdata-dev/`（或把示例改成 `.userdata-test/`）。
- [S1-evidence.md](S1-evidence.md) 第 3 行写「约 16:31–16:50」，但该文件 mtime 16:40:05、本席开始阅读时约 16:40；结束时间写成未来时刻。疑为估计时段的笔误，建议统一成实际落盘时间，保证时间线可复核。

**F6［低/加固］主进程生命周期与 Electron 默认面。**
- `main.cjs:57` 明确把单实例留到 S2，与 PLAN 一致，S1 接受。普通桌面上同时启动两个实例会争 Chromium userData 锁，这是已知残余风险，S2 须优先补 `requestSingleInstanceLock` + 第二实例聚焦既有窗口。
- `main.cjs:87-93` 用私有字段 `host._server.close()`，没有用 `server.cjs:311` 暴露的 Promise 版 `close()`，也未等待/`closeAllConnections`；`app.quit()` 会结束进程所以本轮无实害。S2 应统一关闭顺序并等待资源清理。
- `ipcMain.handle` 目前只在 `app.whenReady` 内注册一次（`main.cjs:59`），不会随 `activate`/重复 `createWindow` 重复注册；S2 加文件、自动保存 IPC 时要保持「启动时注册一次」，不要放进 `createWindow`。
- 未设 `session.setPermissionRequestHandler` / `setPermissionCheckHandler`（默认可能批准权限请求）；建议在 S2 前 deny-by-default。`serveFile`（228-239）的 `createReadStream` 没有 error 监听（文件 stat 后被并发删除的窗口）；`will-attach-webview` 未处理，但 `webviewTag` 默认关、CSP 下也无 iframe。
- `launch.cjs:16` 只在显式 `AIPI_NO_SANDBOX=1` / `AIPI_WORKBENCH_DEV=1` 时加 `--no-sandbox`，默认保持 sandbox，**合理**。产品 main 不传远程调试端口；smoke 的 CDP 只在测试进程参数里。普通 Windows 用户默认是否可启动未验证，属环境限制，不是实现默认关闭 sandbox 的借口。

## 四、独立性与适配性细评（通过，附维护建议）

- **代码独立性**：S1 的 require 只有 `electron`、`node:http/fs/path/url/child_process`、`./server.cjs`；root `index.js` 与 Cordis 未被引用。`app.setPath('userData')` 落在 `%APPDATA%\aipi-workbench` 或 `AIPI_WORKBENCH_USER_DATA`，不落 `%DSH_HOME%`。测试 `cleanEnv`（`smoke-test.cjs:31-39`）删掉了 DSH_* 与 `ELECTRON_RUN_AS_NODE`；注意因此「跑通了」本身不能证明它不读 DSH env，独立性还依赖上面的静态证据。
- **适配成立性**：[boot.js](../../../standalone/renderer/boot.js) 提供 `__ModuleLoader__.load`；[start.js](../../../standalone/renderer/start.js) 提供最小 `ctx.slots.inject/register` 并把 `main` 座位取出渲染；`lib/client.js:22` 的唯一外部 require 是 `react`；`lib/client.js:2836-2883` 的 apply 只触碰 `ctx.slots` 与 `ctx.get('uiWorkspace')`，在独立版 `ctx.get` 返回 `undefined` 不会崩。`exports.inject = ['slots','uiWorkspace']` 被 start.js 忽略，不影响。
- **会话替换是干净的**：`start.js:57-63` 的 `renderFactorySlot` 对 `conversation.content` 直接返回占位组件，所以 `lib/client.js:2815-2826` 的 DSH 会话代码（`uiWorkspace.openWorkspace` / `onWorkspaceSelected` / `EmbeddedChatView`）在本路径不会被执行。实测 `.aipi-chat-note` 0 个、`[data-standalone-chat]` 存在。**但这属于「共享文件里仍保留 DSH 分支、靠宿主回调绕开」**，并非消除依赖：以后改 `lib/client.js` 的人需要同时知道这个隐式契约。建议 S2/S3 把「对话面板」抽成显式可注入组件（独立版传自己的组件/适配层，DSH 版传原 renderFactorySlot），不要让两侧继续依赖一个假的 factory 回调；S3 替换时尤其要防止误触 `uiWorkspace`。
- **共享根资产**：`main.cjs:14` 的 `ROOT_DIR = path.resolve(__dirname, '..')` 让 `standalone/` 依赖根目录的 `lib/client.js`、`assets/plugins/builtin.json`、`icon.svg`。开发时正确、也是 PLAN 指定的复用方式；但 `standalone/` 单独拷走会页面空白/内置 0 条，S4 打包要把这三样带进包内并把 `ROOT_DIR` 改到资源路径，并做「脱离仓库目录启动」验证。CSS 变量缺失项全部在 `var(..., fallback)` 里有兜底，theme.css 提供 34 个客户端用到的变量，未发现运行期未定义 token 导致的崩。
- **S2/S3 预判**：`window.aipiDesktop` 目前只有 `isStandalone/platform/getInfo()`，client 尚未消费；S2 的文件对话框可据此分支走 IPC，但要注意 `getInfo` 返回 `rootDir/userDataDir/pid` 给渲染层，新 IPC 不要为了省事变成万能 `invoke(channel, ...)` 透传。S3 的 provider 请求应在主进程发（当前 `index.html:6` 的 `connect-src 'self'` 会挡住渲染层直连外网），key 不进渲染层/日志，不为了直连而放宽 CSP 到 https 通配或 `unsafe-inline` 脚本。
- **重复运行/资源**：`server.cjs` 监听随机端口后再 `createWindow`，启动失败 catch 后 `app.quit()`；`activate` 重建窗口复用已有 host。`setWindowOpenHandler` 只把 `https?://` 交系统浏览器并一律 deny 新建窗口；`will-navigate` 以 `host.url`（带尾斜杠）前缀判断，本席未找到同前缀绕过到异源的写法。CSP `default-src 'self'; script-src 'self'; ...` 不妨碍 React 18 UMD/内联样式/本地 API fetch；未发现 eval/new Function 依赖。整体方向正确。

## 五、环境限制与证据诚实性

- **已如实写出的未验证项**：普通桌面双击/普通 token 下 AppData 可写、默认 `%APPDATA%\aipi-workbench`、单实例锁 —— [S1-evidence.md](S1-evidence.md) 第 2 节 1–4 条与 README:27 都写明。本席复跑也只在「`--no-sandbox` + 工作区临时 userData」下成功。故**接受这些为 S1 的已知限制**；单实例在 PLAN §6/S2 已列，S1 不做与计划一致。缺陷是 README:16 的肯定句式（F5），不是隐瞒。
- **不能升级为「已验证」的表述**：「在普通用户机 `npm start` 能启动」「默认 AppData 持久化正常」本轮都不成立为已验证；「运行时不需要 DSH」成立（静态 + 隔离运行可证），但**不要说成「代码里没有任何 DSH 字样/分支」**——`lib/client.js` 共享文件仍有 DSH 会话代码与注释，只是独立版不进入那些分支。
- **证据真实性**：`[s1-smoke.out]` 存在（3122B，16:39:36），输出与本次复跑同形（28 项、SUMMARY 28/0）；截图路径存在、尺寸/字节数/哈希与证据描述一致，是真实 CDP 截图（不是手绘预览页），能看到标题、9 插件库滚动列表、四个节点（主机 + 3 已接）、温湿度属性、逻辑区「4 条规则」、占位面板。本席服务端探针里写入的 `SHADOW HUB` 等测试清单只在本席临时目录、已删除，不污染仓库/真实数据。
- **范围诚实**：README 明确写入未做的 S2/S3/S4 与「连接设备/下发仍是演示」；smoke 的 updates/agent 空队列也说明了没有后端。PLAN §9 仍是「S1 未开始」——这是「双 PASS 后才登记」的规则，现在未登记不算遗漏；待 Tester 通过后再改。

## 六、残余风险清单

1. 普通用户默认启动与默认 `%APPDATA%` 下的 Chromium/userData 写入、跨重启持久化，均未验证；工作区临时 userData 不能代表真实桌面 token 的权限、杀软、锁文件表现。
2. 单实例未做；多开会共享同一 userData（Chromium 锁冲突、插件目录并发写）。
3. 本地 HTTP 写 API 的来源校验/令牌缺失（F2）；恶意/错误的清单字段可造成注册表覆盖（F1）或渲染崩溃（F3）。
4. `GET /plugins/updates` 的真实联网/断网路径未实测；若未来插件普遍带 `npmName`，串行 4s 超时可能让 UI 等待较久。
5. 共享 `lib/client.js` 的独立/DSH 双路径靠调用方约定，后续改动存在回归风险；打包前 `ROOT_DIR`/根资产还没进包。
6. 原工具栏「连接设备 / 下发到设备」、浏览器文件保存的下载回退路径均仍是演示/未在 S1 验证；不属于 S1 通关。
7. 没有自动化证明「不启动 DSH 进程」「不读 DSH env」；本席以源码扫描 + scrub 后运行作为现有最佳证据，建议 Tester 独立复看。

## 七、给 S2 的建议

1. **先修 F1/F2，再扩 API 面**：安装时拒绝内置 id（大小写不敏感）及保留名；给 `/aipi-workbench/*` 加每启动随机 token + Host/Origin/Content-Type 校验（或改用 IPC）；写接口做清单 schema 校验（F3）。把这三点纳入 S2 的测试（含重名、跨站 simple POST、字段类型畸形用例）。
2. **单实例与退出顺序**：在 `whenReady` 最前面拿 `requestSingleInstanceLock`，第二实例走 `second-instance` 聚焦已有窗口；确认普通桌面下 Chromium 单实例锁可写；`before-quit` 用暴露的异步 `close()` 并 `closeAllConnections`；窗口状态记忆、最小化到托盘（如需）与 `window-all-closed` 的平台语义一并定义。
3. **数据生命周期**：`userData` 同时容纳 Chromium 数据与 `plugins/`；S2 落盘插件/草稿/设置时做原子写（临时文件+rename）和版本/校验；不要把 `AIPI_WORKBENCH_USER_DATA` 变成产品正式入口而未文档化。真实默认 AppData 路径必须在普通桌面会话里实测一次再声称「用户数据落盘」。
4. **IPC 面**：preload 维持白名单式小 API（open/save dialogs、app-info、后续 provider）；主进程 `ipcMain.handle` 在启动时注册一次；对路径参数做主进程侧 dialog 授权，不接受渲染层任意路径；`setPermissionRequestHandler` deny-by-default；不要开 `nodeIntegration` 或放宽 `sandbox`。
5. **对话 S3 的接缝**：把 `conversation.content` 的独立实现从 `renderFactorySlot` 拦截改成显式独立组件/props 契约，避免误用 `uiWorkspace`；provider 调用走主进程，key 用 `safeStorage` 或至少仅 userData、绝不出现在日志/CSP 外泄面；`connect-src` 不禁到放开外网。
6. **Tester 的自动化**：按 F4 把 smoke 的弱断言换成结构断言并加 `node --check`、源码依赖扫描（`@deepseek-ai`/`DSH_HOME`）、env 断言；S2 增加重启往返、真实默认 userData（普通桌面）、关窗退出、坏清单/重名安装的负例。
7. **S4 打包前置**：把 `lib/client.js`、`assets/plugins/builtin.json`、`icon.svg` 和 React/ReactDOM 资产纳入包；验证从另一目录启动、离线启动、无 DSH 机器；届时再评估是否保留 legacy 根插件的 auto 收录，以免两份入口默认值漂移。

## 八、给 lead 的一句话

S1 的壳、独立宿主、核心 UI、独立占位、隔离自测与证据是真实且可复现的；可以按计划登记 S1，但登记文字不得包含「普通桌面默认启动 / 默认 AppData / 单实例 / 打包已验证」。F1（内置被覆盖且删不掉）和 F2（本地写接口无来源校验）是下一次改动的首要项。

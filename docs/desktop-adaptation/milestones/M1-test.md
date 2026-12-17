# M1 独立测试报告（Tester）

- 里程碑：M1 · 契约与可安装元数据修复
- 被测对象：`aipi-workbench` 0.0.2（工作树未提交改动，基线提交 `1e1438c`）
- 目标宿主：DSH 0.3.0-rc.2（Electron 同版本运行时，boot release `commit 7196f87`）
- 隔离实例：`http://127.0.0.1:3197`（独立 `DSH_HOME=%TEMP%\aipi-dsh-compat`，未触碰用户 `desktop` profile）
- 测试时间：2026-12-15 15:10–15:16（Asia/Shanghai）
- 角色：独立 Tester（未参与实现）。只读实现代码，仅新增本报告；临时脚本与截图均在 `%TEMP%\aipi-dsh-compat\`，不是交付物。

## 结论

**PASS**（Tester）。A1–A6 实测全部通过；A7 按计划由独立 Reviewer 判定，本报告不代替，Tester 未发现阻塞问题。

## 环境与前提核验

- 隔离实例进程 pid 31116 于 2026-12-15 14:56:13 启动，参数 `dsh web --host 127.0.0.1 --port 3197 --no-open`；`stdout.log` 中为 `dsh web: http://127.0.0.1:3197/?token=…`（token 不写入本报告）。测试期间未重启实例。
- 隔离 profile 的 `profiles\web\node_modules\aipi-workbench` 是真实目录拷贝（不是软链）；测试前比对它与仓库源码 SHA-256 一致（逐文件 SAME）：
  - `lib/client.js` `33AA86AC2A04E281B66552A9E8CAC7C267C94AFA21014CBC675B25DE41046AD1`（184407 字节）
  - `package.json` `8AD19DA0DFF5217847A783FE40989E6826BC1DCCAB3BB1AFCD6D7A0B2B2F7642`（1749 字节）
  - `scripts/check.mjs` `44FFD34C396290E2AB8E1B553B1979EE68195105705765C1E9BFFF5C4FC5868C`（10880 字节）
  - `locale/en.json`、`locale/zh.json`、`icon.svg`、`docs/DETAIL.md`、`assets/plugins/builtin.json` 也逐字节一致。
  - 仓库这些文件的最后修改时间均 <= 14:56:05，早于进程启动 14:56:13，因此实例加载的是最新改动。
- 无头 Chrome 158.0.8127.108，新临时 `--user-data-dir`，每次测试独立进程/端口；没有使用用户浏览器数据。
- 本机 `node v22.22.3`、`npm 12.2.3`。DSH 自带的引擎评估用 `E:\Soft\deepseek-harness\DeepSeek Harness.exe`（`ELECTRON_RUN_AS_NODE=1`，其内嵌 Node v24.22.3）导入 app.asar 内的 `@deepseek-ai/dsh-app-boot` 0.3.0-rc.2 执行。
- DSH 源码取证：用 Electron Node 模式从 `E:\Soft\deepseek-harness\resources\app.asar\dsh\node_modules\@deepseek-ai\` 只读导出相关包到 `%TEMP%\aipi-dsh-compat\dsh-src\` 后阅读。下文引用该包内相对路径。

## 验收项逐条判定（A1–A7）

| 项 | 判定 | 实测证据（摘要） |
|---|---|---|
| **A1** | **PASS** | 带 token 换取的会话 cookie 后 `GET /aipi-workbench/plugins` → HTTP 200、`ok=true`、`plugins.length=9`（9 条 `source=builtin`）；boot 为 `release {version:"0.3.0-rc.2", commit:"7196f87"}`，`entries` 中有 `{id:"aipi-workbench", url:"plugins/??aipi-workbench/client.js&rev=c21e0a6124ef", rev:"c21e0a6124ef", immediately:true}`。请求该 URL（带 cookie）→ HTTP 200、170821 字符、`text/javascript`，含 `__ModuleLoader__`，且含本次三处改动。详见 `m1-a1b.out`。 |
| **A2** | **PASS** | 无头 Chrome 打开隔离实例，点左侧导轨「小安派工作台」→ `.aipi-wb` 出现且唯一，rect `{x:280,y:0,w:1320,h:900}`；`innerText` 719 字；`4 条规则`、`固化为规则`、`硬件插件`、`AiPi-NodeMCU-Hub`、`雷达模组` 均在；`.aipi-canvas` rect `420×636`、子树 73 个节点。**Runtime.consoleAPICalled=0、Log.entryAdded=0、Runtime.exceptionThrown=0**。截图 `m1-01-after-rail.png`（1600×900）。 |
| **A3** | **PASS** | ① 契约：`dsh-client-ui-conversation/src/client/contract/slots.ts:738-746` 中 `onWorkspaceSelected: WorkspaceSelectedHandler` 必填，该类型在 `:496` 为 `(workspaceId, adopt) => Promise<void>`；`:151` 的 hero `onPick` 调用该回调。② `lib/client.js:2774-2777` 定义 `EmbeddedChatView`，`:2796-2805` `selectWorkspace` 转调 `hostUiWorkspace.openWorkspace(workspaceId, adopt)` 并返回 Promise；`:2815-2824` 第二参加 `onWorkspaceSelected`、第三参 `slots:{views:EmbeddedChatView}`；`:2842` 从 `ctx.get('uiWorkspace')` 取服务，`:2884` `inject=['slots','uiWorkspace']`，与 `dsh-client-ui-subagent/src/client/index.ts:44` 官方 inject 一致。③ 宿主实现 `dsh-client-ui-workspace/src/client/navigation.ts:313-338` 的 `openWorkspace` 返回 Promise 并调 `replaceMain(..., 'reveal', beforeOpen)`；官方嵌入写法见 `dsh-client-ui-subagent/src/client/sidebar-chat/index.tsx:232-234,253-255,304`，工作台写法与之一致。④ **运行时实测**：点工作台内嵌 hero 的工作区按钮（`aria-label="选择工作区"`，文本「默认工作区」）→ 菜单出现 `role=menuitem`「默认工作区」「添加工作区…」→ 点「默认工作区」→ 3 秒后 `.aipi-wb` 消失（count 0），主区出现 `data-conversation-variant="main"` 的对话（同一 `session-673849c4-…`），即真实走到宿主 `openWorkspace` 的 reveal 路径；随后 console/exception 仍为 0。截图 `m1-01`→`m1-03`。⑤ React Fiber 实测：`FactoryOutlet name="conversation.content"` 的 `props.slots` 只有 `views`，`views.name="EmbeddedChatView"`，源码为 `viewProps.renderSlot('conversation.session', { view: 'chat' })`；`ConversationContent` 的 props 有 `variant:"embedded"`、`onWorkspaceSelected` 为 function（非空实现）。`m1-fiber.out`。 |
| **A4** | **PASS** | 仓库目录运行 `npm pack --dry-run --json`（exit 0）。本机 npm 输出为以包名 `aipi-workbench` 为 key 的对象；`id=aipi-workbench@0.0.2`，`entryCount=14`，`size=199235`，`unpackedSize=381217`。14 个文件全含运行必需文件（package.json、index.js、lib/client.js、cordis.patch.yml、README.md、LICENSE）和全部要求项：`assets/plugins/builtin.json`（5016B）、`assets/templates/aipi-plugin/aipi-plugin.json`（463B）、`locale/en.json`、`locale/zh.json`、`icon.svg`、`docs/DETAIL.md`、`docs/DETAIL.zh.md`、`docs/desktop-preview.png`。磁盘存在、打包大小与磁盘一致；`builtin.json` 可解析为数组且正好 9 条（9 个 id 见下）。 |
| **A5** | **PASS** | 用 DSH 0.3.0-rc.2 自带 `dsh-app-boot` 的 `getDshRuntimeVersion()` 得 `0.3.0-rc.2`；`evaluatePluginCompatibility(manifest)` → `undefined`（全部要求满足）。manifest 实际 `engines.dsh="^0.3.0-rc.2"`（`package.json:30-32`），旧 `>=0.1.7-rc.2` 已不在文件中（`git diff package.json` 可见 1 行替换）。负控：改 `^0.4.0`、`^0.3.0`、`^0.3.1` 均被判 unmet；内置 semver（`includePrerelease:true`）对 `^0.3.0-rc.2` 评 0.3.0-rc.2 为 true。另用 DSH 自己的 `readPluginMeta` 读到 en/zh 的 `title`/`description` 及 `data:image/svg+xml;base64,…` 图标；用 `dsh-plugin-detail` 的 `readPackageDocument` 对 en/zh/en-US/zh-CN 均读到 `origin=locale` 的对应 DETAIL 文档，`detailImage` 解析到包内 `docs/desktop-preview.png`。 |
| **A6** | **PASS** | 仓库目录执行 `node --check lib/client.js`、`node --check scripts/check.mjs` 均 exit 0（另测 `node --check index.js` exit 0）；`node scripts/check.mjs` exit 0，输出含 `inject ["slots","uiWorkspace"]`、`桌面端适配 engine=^0.3.0-rc.2 · files 8 项 · locale/icon/DETAIL 齐`。负控（临时拷贝，不动仓库）把 `engines.dsh` 改回 `>=0.1.7-rc.2` → check exit 1 且明确报 `engines.dsh 不是已验证的 ^0.3.0-rc.2`；从 `files` 删 `assets/plugins/builtin.json` → exit 1 报 `files 缺少：assets/plugins/builtin.json`。说明新增断言不是恒真。 |
| **A7** | **未判定（Reviewer）** | 按 PLAN 由独立 Reviewer 做逐文件审 diff；本 Tester 只记录可见规格出入：预览图出处/文案见「非阻塞问题」。不代替 Reviewer 下 A7 结论。 |

**Tester 判定：PASS**（A1–A6 PASS，A7 待 Reviewer；按统一通关规则，里程碑最终通关仍需 Reviewer 也 PASS）。

## 实测执行的命令与关键原始输出

> 所有 `m1-*` 探针脚本/输出/截图都是本次 Tester 新写的，位于 `%TEMP%\aipi-dsh-compat\`（即 `D:\Users\Seahi\AppData\Local\Temp\aipi-dsh-compat\`）。未使用实现者 `smoke3.mjs` 的原有截图覆盖证据；重新跑的是自己写的同思路探针 `m1-smoke.mjs`。

### 环境/证据来源

```text
node --version  -> v22.22.3
npm --version   -> 12.2.3
Chrome headless -> Chrome/158.0.8127.108
isolated pid    -> 31116, StartTime 2026/12/15 14:56:13
```

### A1 — 路由、boot 与 client 脚本

命令（Node 22，先 GET=`?token=` 手工跟随 303 拿 cookie，再请求）：

```text
node %TEMP%\aipi-dsh-compat\m1-a1b.mjs > %TEMP%\aipi-dsh-compat\m1-a1b.out
```

关键输出（`m1-a1b.out`）：

```text
boot keys: [ 'rev', 'release', 'entries', 'batches' ]
  rev = 62fe93ed4032
  release object keys version,commit
fetching http://127.0.0.1:3197/plugins/??aipi-workbench/client.js&rev=c21e0a6124ef
STATUS 200 bytes 170821 content-type text/javascript; charset=utf-8
has __ModuleLoader__: true has onWorkspaceSelected: true has hostUiWorkspace: true has EmbeddedChatView: true
```

`m1-a1.out`（同一探针的第一次版本）：

```text
ROOT 200 bytes 50552 cookies 1
release {"version":"0.3.0-rc.2","commit":"7196f87"} rev 62fe93ed4032
boot entries total 95
boot aipi entry: {"id":"aipi-workbench","url":"plugins/??aipi-workbench/client.js&rev=c21e0a6124ef","rev":"c21e0a6124ef","immediately":true}
PLUGINS 200 ok= true count= 9
ids= aipi-hub,axk-radar,axk-temp,axk-light,axk-relay4,axk-screen,axk-servo,axk-motor,axk-wv01-32s
plugins dir= D:\Users\Seahi\AppData\Local\Temp\aipi-dsh-compat\aipi-workbench\plugins
builtin source count: 9
```

说明：`m1-a1.out` 里的 `boot group with aipi-workbench: NONE` 是探针用错了字段名（真实字段是 `batches`，不是 `groups`）；`ENTRY_SCRIPT 404` 是探针手拼了错误路径 `plugins/aipi-workbench/client.js`（真实入口在 boot 的 `entries[].url`）。这两条是**探针纠错**，不是产品失败；修正后如 `m1-a1b.out`：按 boot 给出的 URL 取到 HTTP 200 的 client 脚本。boot 的 3 个 `batches` 条目里也包含 `aipi-workbench/client.js`（`m1-page.html` 原始 HTML 可核）。

### A2 — 无头 Chrome、导轨、面板内容与零异常

命令：

```text
node %TEMP%\aipi-dsh-compat\m1-smoke.mjs > %TEMP%\aipi-dsh-compat\m1-smoke.out
```

关键输出（`m1-smoke.out`，JSON 为单行压缩）：

```text
RAIL_CLICK => {"cls":"wtg9ga_panelRow","x":11,"y":190,"w":258,"h":32}
AFTER_RAIL: {"wb":true,"wbCount":1,"rect":{"x":280,"y":0,"w":1320,"h":900},"wbLen":719,
 "hasRules4":true,"hasRulesTitle":true,"hasHardwareLib":true,"hasNodeMCUHub":true,"hasRadar":true,
 "canvasPresent":true,"canvasRect":{"w":420,"h":636},"canvasChildCount":73,"chatWrap":true,"notes":[],
 "chatText":"探索未至之境\n预览版\n默认工作区\n标准模式\n描述你想要构建的内容, / 调用指令, @ 文件或对话\n请选择模型",
 "contentVariant":"embedded","contentPhase":"hero","contentSession":"session-673849c4-82ec-455a-996c-4c764c766724",
 "sessionSlotAttrs":{"data-plugin":"@deepseek-ai/dsh-client-ui-conversation","data-slot":"conversation.session","style":"display: contents;"},
 "sessionSlotChildCount":0,"hasComposerSlot":true,"viewSlots":[],
 "factories":["conversation.content","directory.browser","directory.browser.native"]}
...
CONSOLE_COUNT: 0
CONSOLE_ALL: []
LOG_ENTRY_COUNT: 0
LOG_ENTRIES: []
EXCEPTION_COUNT: 0
EXCEPTIONS: []
```

截图：`m1-00-loaded.png`（初始）、`m1-01-after-rail.png`（点导轨后，1600×900）。

### A3 — 契约静态核对 + 工作区交互 + 视图锁定

源文件核对（只读 DSH 0.3.0-rc.2 源码，导出副本在 `%TEMP%\aipi-dsh-compat\dsh-src\`）：

- `dsh-client-ui-conversation/src/client/contract/slots.ts:738-746`：`ConversationContentInputProps` 的 `onWorkspaceSelected` 是必填（无 `?`），`variant`/`phase`/`hero` 同见；`:496` 为 `WorkspaceSelectedHandler = (workspaceId, adopt) => Promise<void>`；`:397-400` factory 声明 `slots: { views; widthControls }`。
- `dsh-client-ui-conversation/src/client/skeleton/ConversationContent.tsx:29,151`：`useFactorySlot('views', ConversationSessionView)`；hero 选择时 `void props.onWorkspaceSelected(workspaceId, moveDraft).catch(...)`。
- `dsh-client-ui-workspace/src/client/navigation.ts:157-161,208,313-338`：`ctx.uiWorkspace` 服务；`UiWorkspaceService.openWorkspace(workspaceId, beforeOpen?, options?)` 返回 `Promise<void>`，成功后 `replaceMain(sessionId, navigation, 'reveal', beforeOpen)`。
- `dsh-client-ui-subagent/src/client/sidebar-chat/index.tsx:232-234,253-255,304`：官方 `FixedChatConversationView` → `renderSlot('conversation.session', { view: 'chat' })`；`renderFactorySlot('conversation.content', {variant:'embedded', phase, hero, onWorkspaceSelected: openWorkspace}, { slots: { views: FixedChatConversationView } })`；`openWorkspace: (workspaceId, adopt) => ctx.uiWorkspace.openWorkspace(workspaceId, adopt)`。工作台实现与之同构。
- 工作台：`lib/client.js:2774-2777`（EmbeddedChatView 返回 `renderSlot('conversation.session',{view:'chat'})`）；`:2796-2805`（selectWorkspace 调 `hostUiWorkspace.openWorkspace(workspaceId, adopt)` 并 `Promise.resolve`；缺服务时返回 rejected Promise，不是静默空函数）；`:2815-2824`（必填入参 + 第三参）；`:2842`（`ctx.get('uiWorkspace') || ctx.uiWorkspace`）；`:2884`（`inject=['slots','uiWorkspace']`）。`ConversationMainPanel.tsx:44` 可见 main 座位传 `onWorkspaceSelected: openWorkspace`，官方主/嵌入两个路径用同一入参。

运行时工作区交互（`m1-smoke.mjs`，A2 之后的同一页面）：

```text
CHIP_INFO: {"aria":"选择工作区","text":"默认工作区","cls":"WOwLGG_workspace","rect":{"x":1217,"y":386,"w":117,"h":28}}
MENU_ITEMS: [{"text":"默认工作区","role":"menuitem","tag":"BUTTON",...},{"text":"添加工作区…","role":"menuitem",...}]
PICKED: "默认工作区"
AFTER_PICK: {"url":"http://127.0.0.1:3197/","wbPresent":false,"wbCount":0,
 "contents":[{"variant":"main","phase":"hero","session":"session-673849c4-82ec-455a-996c-4c764c766724","inWb":false,"text":"探索未至之境..."}]}
```

即：改前（可对比实现者早期 `smoke4.out` 仅得到空的 workspace 槽、无点击结果）无法验证点击；改后点 hero 的工作区按钮能开菜单、选定后宿主主区从工作台面板切换到 native conversation（variant 由 embedded 的 `aipi-wb` 变为 main 且 `inWb=false`）。该转移是 `uiWorkspace.openWorkspace` 的 reveal 路径生效的实测证据；同一轮测试结束时 `CONSOLE_COUNT:0`、`EXCEPTION_COUNT:0`。截图 `m1-02-after-chip-click.png`（菜单打开）、`m1-03-after-workspace-pick.png`（选完主区已切换）。

React Fiber 运行时确认（`node …\m1-fiber.mjs > …\m1-fiber.out`）：

```text
SLOT_PROPS: {"outlet":"conversation.content","slotKeys":["views"],"viewsType":"function","viewsName":"EmbeddedChatView",
"viewsSrc":"function EmbeddedChatView(viewProps) {\r\n            return h(React.Fragment, null, viewProps.renderSlot('conversation.session', { view: 'chat' }));\r\n        }",
"callerType":"object","inputPropsKeys":["variant","phase","hero","onWorkspaceSelected"]}
```

即运行时传给 factory 的 `inputProps` 含 `onWorkspaceSelected`，本地槽 `views` 实际是 `EmbeddedChatView`，其源码固定 `{view:'chat'}`。另 `m1-observer.out` 的 Fiber 显示 `ConversationContent` 的 `variant:"embedded"`, `phase:"hero"`, `hero:true`, `hasOnWorkspaceSelected:"function"`。

Hero ↔ active 的 DOM 观察器（补充，非 A1–A6 通关必需）：隔离 profile 只有一个空白 session（`session-673849c4…`），无法在未登录/无可用模型的实例里发真实消息得到 active 会话，因此用合成 DOM 子节点只验证观察器接线（`m1-observer.mjs`）：

```text
T0 hero: {"phase":"hero","variant":"embedded","heroText":true,"sessionChildren":0,"hasComposer":true}
INSERT: 1
T1 after synthetic child: {"phase":"active","variant":"embedded","heroText":false,"sessionChildren":1,"hasComposer":true}
REMOVE: true
T2 after removing child: {"phase":"hero","variant":"embedded","heroText":true,"sessionChildren":0,"hasComposer":true}
```

即 `lib/client.js:2788` 的 `[data-slot="conversation.session"] > *` 观察在当前 0.3.0-rc.2 槽渲染结构上会随子节点出现/移除在 hero↔active 间切换，且 `hasComposer` 始终为 true。真实发消息导致的 host 驱动 active 切换未验证（见「未验证项」）。

### A4 — npm pack 清单与资产有效性

命令：

```text
cd D:\Users\Seahi\Desktop\项目文档\下一代开源硬件\AiPi-Workbench
npm pack --dry-run --json 1> %TEMP%\aipi-dsh-compat\m1-pack.json 2> %TEMP%\aipi-dsh-compat\m1-pack.err
node %TEMP%\aipi-dsh-compat\m1-pack-check.mjs > %TEMP%\aipi-dsh-compat\m1-pack-check.out
```

关键输出（`m1-pack-check.out`）：

```text
top-level type: object keys: aipi-workbench
id: aipi-workbench@0.0.2 version: 0.0.2 filename: aipi-workbench-0.0.2.tgz size: 199235 unpackedSize: 381217 entryCount: 14 files.length: 14
--- files in tarball ---
    1079 LICENSE
   13191 README.md
    5016 assets/plugins/builtin.json
     463 assets/templates/aipi-plugin/aipi-plugin.json
     329 cordis.patch.yml
  134485 docs/desktop-preview.png
     194 docs/DETAIL.md
     147 docs/DETAIL.zh.md
     395 icon.svg
   38636 index.js
  184407 lib/client.js
     569 locale/en.json
     557 locale/zh.json
    1749 package.json
--- required checks ---
PRESENT assets/plugins/builtin.json
PRESENT assets/templates/aipi-plugin/aipi-plugin.json
PRESENT locale/en.json
PRESENT locale/zh.json
PRESENT icon.svg
PRESENT docs/DETAIL.md
PRESENT docs/DETAIL.zh.md
PRESENT docs/desktop-preview.png
PRESENT package.json
PRESENT index.js
PRESENT lib/client.js
PRESENT cordis.patch.yml
PRESENT README.md
PRESENT LICENSE
missing must: []
missing runtime: []
manifest.files all present in pack: true
builtin type: array length: 9 ids: aipi-hub,axk-radar,axk-temp,axk-light,axk-relay4,axk-screen,axk-servo,axk-motor,axk-wv01-32s
builtin all have id/name: true
png bytes: 134485 signature: 89504e470d0a1a0a validSig: true
png IHDR width: 1600 height: 900 bitDepth: 8 colorType: 2 IEND tail: 49454e44ae426082
DETAIL.md lines: "![AiPi Workbench open in the DSH desktop surface: hardware plugin library on the left, a six-UART hub canvas in the middle, and the embedded conversation pane on the right](desktop-preview.png)\n" non-empty lines: 1 isSingleImageLine: true
DETAIL.zh.md non-empty lines: 1 ...
disk/pack size mismatches: []
```

补充：`npm pack` 的 `package.json` 实际 `version=0.0.2`、`engines.dsh=^0.3.0-rc.2`；exports 含 `./locale/*.json` → `./locale/*.json`、`./icon` → `./icon.svg`（`package.json:7-14`）；`files` 13 项（`package.json:15-29`）。PNG 文件头/尾、IHDR 与字节数均有效（1600×900、8-bit RGB、约 131 KiB 合理）；我用图片查看器看过，内容确实为工作台界面（可见性质量见下）。`docs/DETAIL.md` 与 `docs/DETAIL.zh.md` 都只有 1 行非空内容且是图片 Markdown，符合约定。

### A5 — 宿主自身兼容评估 + 元数据读取

命令（`ELECTRON_RUN_AS_NODE=1`，动态 import app.asar 内的 dsh-app-boot / plugin-detail lib）：

```text
$env:ELECTRON_RUN_AS_NODE='1'
& 'E:\Soft\deepseek-harness\DeepSeek Harness.exe' %TEMP%\aipi-dsh-compat\m1-a5.mjs
```

关键输出（`m1-a5.out`）：

```text
getDshRuntimeVersion() => 0.3.0-rc.2
manifest engines.dsh => "^0.3.0-rc.2"
evaluatePluginCompatibility(current manifest) => undefined (all requirements satisfied)
synthetic old range >=0.1.7-rc.2 => undefined
synthetic future ^0.4.0 => {"name":"aipi-workbench","version":"0.0.2","runtimeVersion":"0.3.0-rc.2","requirements":{"engines.dsh":"^0.4.0"},"exempted":false}
semver.satisfies(0.3.0-rc.2, ^0.3.0-rc.2, includePrerelease) => true
semver.satisfies(0.3.0-rc.2, >=0.1.7-rc.2, includePrerelease) => true
```

说明：旧范围能匹配是 PLAN 已知背景（所以 PLAN 才要「收紧」）；关键是 manifest 现已不含旧范围，且 0.3.0-rc.2 自带评估器对当前 manifest 返回 `undefined`（通过）。负控 `^0.4.0` 被判 unmet，证明评估器不是对任何范围都放行。

元数据实测（`m1-meta.out` / `m1-detail.out`）：

```text
readPluginMeta => {
 "title": {"en":"AiPi Workbench","zh":"小安派工作台"},
 "description": {"en":"A visual hardware workbench ...","zh":"安信可 AiPi 开源硬件的可视化工作台。..."},
 "icon": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzNiIgaGVpZ2h0PSIzNiI..."
}
en -> origin locale path docs/DETAIL.md markdownLen 194 preview "![AiPi Workbench open ..."
   image => {"path":"docs/desktop-preview.png","mediaType":"image/png"} exists true
zh -> origin locale path docs/DETAIL.zh.md markdownLen 73 preview "![在 DSH 桌面端打开的小安派工作台：..."
   image => {"path":"docs/desktop-preview.png","mediaType":"image/png"} exists true
en-US -> origin locale path docs/DETAIL.md ... exists true
zh-CN -> origin locale path docs/DETAIL.zh.md ... exists true
```

（readPluginMeta 的 icon 输出在上方为摘要，原输出 `m1-meta.out` 中为完整 base64；`icon.svg` 为 36×36 SVG、395 字节，小于宿主 256 KiB 上限。）

### A6 — 语法检查、check.mjs 与负控

命令与输出（`m1-syntax-check.out`）：

```text
=== node --version ===
v22.22.3
=== node --check lib/client.js ===
exit=0
=== node --check scripts/check.mjs ===
exit=0
=== node scripts/check.mjs ===
✓ 装配检查通过：
  bundle id      aipi-workbench
  导轨名         小安派工作台
  inject         ["slots","uiWorkspace"]
  座位           main / sidebar.panellist
  disposer       已释放 2 个座位
  ...
  串口帧         129 字节，magic=AIPI，往返一致
  桌面端适配     engine=^0.3.0-rc.2 · files 8 项 · locale/icon/DETAIL 齐
exit=0
```

负控（`%TEMP%\aipi-dsh-compat\m1-check-copy` 为仓库临时副本，只改副本）：

```text
robocopy 副本 -> baseline node scripts/check.mjs exit=0 （同样两条适配断言通过）
把副本 engines.dsh 改为 >=0.1.7-rc.2 -> ✗ engines.dsh 不是已验证的 ^0.3.0-rc.2：>=0.1.7-rc.2  exit=1
从副本 files 删 assets/plugins/builtin.json -> ✗ files 缺少：assets/plugins/builtin.json（打包后会缺文件） exit=1
```

（另试删除整个 `engines` 字段，副本中 check 会以 uncaught TypeError 退出 1；属于断言写法的报错可读性小瑕疵，不影响当前 manifest 通过。）

### 备注：改动范围（只读观察，供 Reviewer 参考，不代替 A7）

`git -C <repo> status --short` 测试开始时为：` D docs/preview.html`（按任务说明是既有工作区状态，不是本次改动）、` M lib/client.js`、` M package.json`、` M scripts/check.mjs`、`?? docs/DETAIL.md`、`?? docs/DETAIL.zh.md`、`?? docs/desktop-adaptation/`、`?? docs/desktop-preview.png`、`?? icon.svg`、`?? locale/`。`git diff --stat` 中本次修改为 `lib/client.js 27 行变更`、`package.json 16 行变更`、`scripts/check.mjs 43 行变更`（另含既有 `docs/preview.html` 删除）。Tester 只新增了本报告文件。

## 独立发现的问题

### 阻塞（会令 Tester 判 FAIL）

- 无。

### 非阻塞

1. **预览图取自隔离 Web 无头冒烟截图，且带登录浮层；alt 文案写「桌面端」容易误读。**
   - `docs/desktop-preview.png` 字节级等于实现者这次冒烟留下的 `%TEMP%\aipi-dsh-compat\12-after-rail.png`（SHA-256 `B02FA93C74369C41D5139792305D611665E8BF1B5B138B25DE53A6ED9724B730`、134485 字节、1600×900；我的独立测试截图 `m1-01-after-rail.png` 仅多出少量字节，视觉相同）。它是在 `127.0.0.1:3197` 的隔离 Web 实例用无头 Chrome 截的，不是真实 Electron desktop 窗口（那是 M2 的范围）。
   - 图中央有 DSH 的「开始使用 / 登录 DeepSeek 账号，或添加 API Key」浮层，遮挡了画布和右侧会话区；右上 hero 还带「预览版」。作为插件详情页首图观感与可信度欠佳，也会让读者误以为这是已验证的桌面实装效果。
   - `docs/DETAIL.md:1` 的 alt 写 “open in the DSH desktop surface”，`docs/DETAIL.zh.md:1` 写「在 DSH 桌面端打开的小安派工作台」，两处指向同一张隔离 Web 图。
   - 对 M1 判定：**非阻塞**。M1 的 A4 只要求有效 PNG、大小合理、DETAIL 为单行图片，均满足；建议在 M2/M3 换成真实桌面窗口、关闭欢迎浮层的干净截图并同步 alt 文案，或在文案中明确是隔离 Web 兼容冒烟截图。不要在 M1 就把「桌面端实装」当已证明。
2. **自检的 `engines` 断言在 `engines` 字段整个缺失时只会在末尾以 TypeError 爆掉**（`scripts/check.mjs:175` 用 `pkg.engines && pkg.engines.dsh !== '^0.3.0-rc.2'`，`:206` 直接拼 `pkg.engines.dsh`）。当前 manifest 完整，所以不影响 A6 通过；仅建议改成显式断言必需字段，让失败信息可读。非阻塞。

## 未验证项（如实记录）

- **A7** 逐文件 diff 审查：由独立 Reviewer 完成，本 Tester 未评价其结论。
- **真实 Electron desktop profile / 桌面窗口**：未验证（M2 范围；本次未动用户 `desktop` profile，只在隔离 Web 实例 `3197` 上测）。
- **有消息会话的 hero→active 真实切换**：隔离 profile 仅有 1 个空白 session（`session-673849c4-82ec-455a-996c-4c764c766724`，`data-conversation-session` 与 `sessionChildren=0`），无登录凭据/可选模型，未发送真实消息，因此未验证「发出一条消息后 DOM 观察器把 phase 从 hero 切到 active」的宿主驱动全过程。仅验证了：hero 渲染、输入区存在、合成插入/移除 `[data-slot="conversation.session"]` 子节点时 phase 在 hero↔active 正确翻转（`m1-observer.out`），以及官方契约与槽 props（`m1-fiber.out`）。
- **非 chat 视图的实际屏蔽**：空会话 hero 不渲染 `conversation.view`（`viewSlots: []`），无法在界面上观察「固定 chat 后其它 view 不显示」。已确认运行时 `views=EmbeddedChatView` 且源码传 `{view:'chat'}`，与官方固定 chat 写法逐字同构；有消息会话下最终只显示 chat 的渲染未单独回归。
- **打包产物安装 / 干净 profile 安装**：只做了 `npm pack --dry-run --json` 清单检查，未真正安装 tarball（M3 范围）。
- **M2/M3 内容**：真实桌面内嵌会话发消息、`workbench_*` 工具在桌面会话的调用、`.aipi` 文件保存/打开、串口可选依赖行为、README 收口等，均不在本次 M1 验证范围。
- **预览图是否为真实桌面截图**：明确不是（见非阻塞问题 1）。

## 证据文件索引（均为本次 Tester 产物，位于 `%TEMP%\aipi-dsh-compat\`）

| 证据 | 路径 |
|---|---|
| A1 路由/boot 探针脚本与输出 | `m1-a1.mjs`、`m1-a1b.mjs`、`m1-a1.out`、`m1-a1b.out`、`m1-page.html` |
| A1/A2/A3 无头 Chrome 冒烟脚本与原始输出 | `m1-smoke.mjs`、`m1-smoke.out` |
| A2/A3 截图（1600×900） | `m1-00-loaded.png`、`m1-01-after-rail.png`、`m1-02-after-chip-click.png`、`m1-03-after-workspace-pick.png` |
| hero↔active 观察器补充探针 | `m1-observer.mjs`、`m1-observer.out`、`m1-04-observer-active.png`、`m1-05-observer-back-hero.png` |
| A3 运行时 fiber 槽确认 | `m1-fiber.mjs`、`m1-fiber.out` |
| A4 npm pack 原始 JSON 与校验输出 | `m1-pack.json`、`m1-pack.err`（空）、`m1-pack-check.mjs`、`m1-pack-check.out` |
| A5 引擎/元数据/详情原生 API 实测 | `m1-a5.mjs`、`m1-a5.out`、`m1-meta.mjs`、`m1-meta.out`、`m1-detail.mjs`、`m1-detail.out` |
| A6 语法检查与 check 原始输出 | `m1-syntax-check.out`；负控副本 `m1-check-copy\`、`m1-mut1.mjs`、`m1-mut2.mjs`、`m1-mut3.mjs` |
| DSH 0.3.0-rc.2 源码只读导出 | `dsh-src\`（从 app.asar 拷贝；聊天/工作区/subagent/plugin-detail/app-boot 等） |

本报告仅为 Tester 观察与判定；按 PLAN 的统一规则，M1 需 Tester + Reviewer 都 PASS 才算通关。

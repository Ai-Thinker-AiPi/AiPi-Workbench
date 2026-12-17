# S2 实施者证据 · 工程文件与桌面数据生命周期

- 时间：2026-12-15 约 16:50–17:10（Asia/Shanghai）
- 范围：[../PLAN.md](../PLAN.md) S2 + S1 Tester/Reviewer 的非阻塞发现（F1–F6）。
- 本轮未新增 DSH 依赖；旧 DSH 插件（根 `index.js`/`package.json`/`cordis.patch.yml`）仍是 legacy，不参与 standalone 启动。

## 1. 实现内容

### 1.1 工程文件原生 IPC（`lib/client.js` + `standalone/main.cjs` + `preload.cjs`）
- 独立版 `window.aipiDesktop` 增加：
  - `saveProjectText({text,suggestedName,path,saveAs})` → 主进程 `dialog.showSaveDialog`（首次/另存）或直接覆盖已保存路径；写 `.aipi`，返回 `{ok,path,name}` / `{canceled}` / `{ok:false,error}`；自动补 `.aipi` 扩展；文件名清洗非法字符。
  - `openProjectFile()` → `dialog.showOpenDialog`（过滤 `.aipi/.json`）→ 读 UTF-8 返回 `{ok,path,name,text}` / `{canceled}`。
  - 写入/读取都在主进程（contextIsolation 不变；渲染层不拿 Node）。
- `lib/client.js` 的 `saveProject` / `openProject` 在检测到 `window.aipiDesktop.isStandalone` 时走上面的桌面分支（DSH 版路径原样保留）；保存后 `projName` 取 `basename`，修掉以前把完整路径当工程名的问题。桌面分支的 `fileRef` 只记 `{name,path}`，下次保存→覆盖同一文件；另存为→空路径→再弹保存框。

### 1.2 自动保存跨随机端口/跨重启（解决 S1 关键遗留）
- S1 测试发现 localStorage 绑在 `http://127.0.0.1:<随机端口>` origin，同 userData 重启（新端口）无法恢复草稿。
- `lib/client.js` 增加 `standaloneDesktop()` 判定与 `draftRead/draftWrite/draftClear`：独立版走 preload 的同步 IPC `readDraft/writeDraft/clearDraft`；DSH 版无 `aipiDesktop`，退回原 localStorage。
- 主进程在 `userData/autosave.aipi` 存草稿（同步 IPC `aipi-workbench:draft-*`）；自动保存 effect 在独立版只写这个草稿文件，不依赖端口 origin。挂载时从草稿恢复；`newProject` 会清草稿；显式保存后也把当前文本更新进草稿。
- 显式保存仍写用户选择的 `.aipi` / 上次保存路径；自动保存只写草稿（不会偷偷改上次另存的文件）。

### 1.3 桌面生命周期
- 单实例：`app.requestSingleInstanceLock()`（需在 `app.setPath('userData')` 之后）；第二次启动快速退出并把焦点还回第一窗口；新增 `second-instance` 处理（restore/show/focus）。
- 窗口状态：`userData/window-state.json` 存 `{x,y,width,height,maximized}`；resize/move 400ms 防抖 + close + before-quit 时保存；createWindow 时若保存位置与某个显示器工作区交集足够（≥80px）才用 x/y，尺寸限制 ≥min；maximized 则 maximize。
- 权限：`session.defaultSession.setPermissionRequestHandler` / `setPermissionCheckHandler` 默认全部拒绝（本应用不需要通知/摄像头等）。
- `before-quit` 改用导出的 `host.close()`；`serveFile` 的读流绑 error 监听（避免未处理 stream error 崩进程）。
- `app.setName` + userData 默认 `%APPDATA%\\aipi-workbench`（与 DSH 无关）；测试可用 `AIPI_WORKBENCH_USER_DATA` 覆盖（产品默认 path 需要普通桌面 token 才能写，见 S1 证据 §2；本机沙箱子进程被拒）。

### 1.4 S1 安全/健壮性修复
- **F1 内置覆盖/非法 id**：`normalizeManifest` 强制 id 小写+合法正则+非 Windows 保留名（CON/PRN/AUX/NUL/COM1-9/LPT1-9）+不以点结尾；`POST /plugins/install` **拒绝内置 id 覆盖**（400 “内置插件 id 不可覆盖”）；remove 路径同样小写化。旧 `toCatalogEntry` 对 events/params 只保留字符串。
- **F3 清单规范化**：只保留已知纯数据字段；id/name/capability.cap 必填；cap 类型枚举校验；events/params 必须是非空字符串数组（每项 ≤80 字符，≤64 项）；iconSvg ≤20000、其余字符串/长度截断/归一化；对象型 event 会 400，不再可能喂给 React 渲染。
- **F2 本地 HTTP 硬化**：
  - 每启动生成 `crypto.randomBytes(24)` token；主窗口加载 `http://127.0.0.1:<随机端口>/?token=...`；服务端对 `/` 的有效 token 下发 `Set-Cookie: aipi_session=<token>; HttpOnly; SameSite=Strict; Path=/`。
  - 除 `/?token=` 初始加载外，所有页面/静态/接口都要求有效 cookie（无 cookie → 页面/静态 403，API 401）。
  - 所有请求要求 Host 精确等于 `127.0.0.1:<req.socket.localPort>`（否则 403 forbidden host）。
  - `/aipi-workbench/` 的 POST 要求 `Origin === http://127.0.0.1:<port>`（否则 403）且 `Content-Type` 以 `application/json` 开头（否则 415）。
  - 主进程日志只打印 host URL（不含 token）。
- **F4 smoke 断言改进**：`s1-smoke` 的 URL 检查改为 127.0.0.1 且随机端口不是 52203；console warning 从恒真改为断言为空；stdout/env DSH 检查加入环境变量键扫描；新增 S2 的 40 项测试（见下）。
- **F5 文案/忽略**：standalone README 的“普通 Windows 直接起”改为“按设计…本 agent 沙箱未实测”；`.gitignore` 用 `.userdata*/` 覆盖 dev 路径。
- **F6**：见 1.3（导出 close、权限处理器、stream error）。

### 1.5 测试辅助环境变量（仅测试/开发）
- `AIPI_WORKBENCH_TEST_SAVE_PATH`：主进程 save IPC 在需要弹对话框时直接用该路径（不弹原生 dialog）。
- `AIPI_WORKBENCH_TEST_OPEN_PATH`：open IPC 直接读该路径。
- `AIPI_NO_SANDBOX=1` / `AIPI_WORKBENCH_DEV=1`：仅 `launch.cjs` 给 Electron 加 `--no-sandbox`（本机沙箱需要；默认不加）。
- 上述变量只在环境显式设置时生效；正常桌面不设置。

## 2. 自测结果

- `cd standalone; npm run test:smoke` → **28 PASS / 0 FAIL，exit 0**；输出 [evidence/s1-smoke.out](evidence/s1-smoke.out)；截图 `../screenshots/s1-standalone.png`。
- `cd standalone; npm run test:s2` → **63 PASS / 0 FAIL，exit 0**（首轮为 40 项，修订后扩展）；输出 [evidence/s2-smoke.out](evidence/s2-smoke.out)；截图 `../screenshots/s2-save-open.png`。
- `node --check` 新改动 JS 全部通过（main/preload/server/launch/smoke-test/s2-test/boot/start）；根 `node scripts/check.mjs` 仍通过（DSH legacy 没崩）。
- S2 测试覆盖：
  - 独立启动（userData 在隔离目录）；单实例第二次启动 8s 内退出、无第二个 CDP、第一个实例仍存活可交互；
  - 初始 4 节点；点「保存」→ 主进程 IPC 写 `savedFile`（stub 路径）、合法 `format=aipi-workbench-project` 4 节点；工程名是 `roundtrip` 不是路径；
  - 点温湿度卡片→「放到画布」→5 节点；900ms 后 `userData/autosave.aipi` 存在且 5 节点；再点「保存」覆盖同一文件为 5 节点且 `meta.name=roundtrip`；
  - close → **新随机端口**重启同一 userData → 无对话框自动恢复 5 节点、工程名 roundtrip；窗口状态强制写入 1180×760@(180,140) 后重启，`window.screenX/Y/outerWidth/outerHeight` 读回 `{x:180,y:140,w:1180,h:760}`；
  - 重启后再加到 6 节点→点「打开」（stub 路径）→回到已存文件的 5 节点、名字 roundtrip；
  - 无 console error/未捕获异常（两次会话）；有 HttpOnly 会话 cookie；无 cookie 页面 403、API 401；`Host: evil.example` 403；`Origin: https://evil.example` POST 403；`text/plain` POST 415；同源 JSON+cookie POST 安装成功并可移除；内置同名覆盖拒绝、events 非字符串拒绝、id CON 拒绝、删内置拒绝、内置目录仍 9 个且雷达名未变。
- 所有临时 `.smoke-*` userData 结束后删除；无残留 Electron 进程（测试后检查）。

## 3. 未验证 / 偏差（必须如实记录）

- **原生 OS 对话框本体**：自动测试通过 `AIPI_WORKBENCH_TEST_SAVE_PATH/OPEN_PATH` 走同一主进程 IPC 的固定路径分支，**没有在自动化中真的弹出并点 OS 保存/打开对话框**；`dialog.showSaveDialog/showOpenDialog` 与真机普通 token 下手动点一次仍属未验证。代码路径直接调用标准 Electron dialog。
- **普通桌面默认启动**：本 agent 沙箱子进程没有普通 AppData 写权限，默认 `%APPDATA%\\aipi-workbench` 与双击启动仍未在本沙箱验证；测试全部用工作区隔离 userData + `--no-sandbox`。
- 窗口最小化/多显示器边缘/长路径/中文文件名未做系统级回归（文件名逻辑只做了 basename；`roundtrip` 为例）；自动保存 900ms 防抖与显式保存同时发生的竞态未专项测；草稿损坏时 `applyProject` 会忽略（原逻辑）。
- 其他 S1 未验证项不变（真实桌面普通 token、打包 S4、S3 AI 等）。

## 4. 首轮 gate 反馈后的修订（2026-12-15 约 17:10–17:40）

首轮 S2 gate：Tester FAIL、Reviewer CHANGES-REQUESTED。以下是逐项修复与新的客观读数（最终以重新 gate 报告为准）。

- **B1 原型污染/白屏**：`safeIcon` 白名单（hub/radar/temp/light/relay/screen/servo/motor/voice），`normalizeManifest` 和 `toCatalogEntry` 都强制；`readInstalled` 现在也先 `normalizeManifest` 再转目录项。测试：`icon:"__proto__"` 安装返回 icon=relay，`.aipi-wb` 重载不消失；手工放的 legacybad 坏已装清单读取也被归一化，清理后插件回 9 个。
- **B2 保存 IPC 任意路径**：主进程维护 `authorizedWritePaths`（只记经保存/打开对话框授权、或最近/会话恢复里主进程认可的路径）。未授权 `path` 且非保存对话框的请求直接 `{ok:false,error:'未授权的文件路径…'}`；测试确认该路径文件不存在。测试用路径钩子限制为 `!app.isPackaged`；`session-save` 也拒绝未授权路径，`session-load` 与启动时会把已存在的会话文件重新加进授权集。渲染层 `path` 仅用于覆盖已授权文件；新路径必须走 dialog。**已实测**：evaluate 直接 `window.aipiDesktop.saveProjectText({path:<workspace 外文件>})` 返回失败且不写；重启后 Ctrl+S 覆盖同一文件成功（session 授权恢复）。
- **B3 dirty/数据**：新增 `savedFingerprint`（去掉 savedAt 和节点 uid 的规范指纹）与会话 baseline；draft 自动保存不再清 dirty。`dirty` = 当前指纹 ≠ 最近显式保存/打开指纹。首次保存主进程把 `meta.name` 改为最终文件 basename 并返回实际文本；测试断言首次保存即 `meta.name=roundtrip`。测试：加插件后草稿落盘 5 节点、磁盘 `.aipi` 仍 4 节点、UI 显示 `•`；第二次保存后文件 5 节点且 dirty 清除；新端口重启后加载 session 基线 dirty 清除（指纹忽略 uid 差异）；重启后直接保存仍覆盖同一已授权文件；`before-quit` 保存窗口状态；显式保存/打开/新建同步 session。
- **B4 范围缺口**：新增 `userData/session.json`（上次文件路径/名称/指纹）、`userData/recent-files.json`；菜单栏可见最近文件下拉（`select.aipi-recent`）与保存路径文本（`.aipi-saved-path`），打开/保存后刷新；`openProject` 支持从下拉传路径，走主进程 `recent-open`（校验最近列表）。窗口关闭时若 renderer dirty → 主进程原生 `showMessageBoxSync` 确认（取消/放弃更改并关闭）；dirty 通过 IPC `dirty-changed` 同步。测试覆盖最近文件下拉可打开、路径文本显示、重启后保存覆盖；**关闭确认弹窗本身只做了代码实现/未实际点击验证**（会弹原生框，自动化未点）。
- **B5 非法 rule 白屏**：`applyProject` 对 `raw.logic.rules` 逐字段校验：rule 必须对象、event 必须字符串、then 必须含字符串 action；非法项丢弃，args 只保留 string/number/boolean 原生值最多 20 项；节点非对象也会跳过。测试：写含 `event:{evil:true}` 的 `.aipi`→点打开→工作台仍渲染、无 console error/异常。
- **Windows 保留名**：正则改为前缀匹配 `^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)`，并全部小写化；测试 CON.txt/con.foo/COM1.txt/aux.log 全部 400。
- **其他**：`readJsonBody` 改 Buffer 数组按 UTF-8 解码（避免多字节跨 chunk）；README 口径已按上节。`s2-test` 新增未授权路径、path 授权、dirty、首次 meta.name、路径显示、最近文件、icon、坏清单、坏 rule、保留名变体等断言，共 63 项。

复核读数（本轮）：`node s2-test.cjs` **63 PASS / 0 FAIL，exit 0**；`npm run test:smoke` **28 PASS / 0 FAIL，exit 0**；根 `node scripts/check.mjs` exit 0；`node --check` 通过。

## 5. 第二轮 gate 反馈后的修订（2026-12-15 约 17:40–18:00）

第二轮：Tester 发现 B6（关闭确认选放弃后窗口不关闭）、Reviewer 发现 R1/R2（数据覆盖风险）并给 R3–R6 建议。修复：

- **R1 草稿缺失/损坏 + session 绑定**：启动恢复改为统一流程——草稿有效→按草稿恢复并用 session 指纹作基线；草稿缺失/坏 JSON→回退到 `session-load` 返回的已保存文件文本（`session-load` 现读文件返回 `text`，不存在/不可读则不绑定），不再出现默认画布 + savedPath 指向真文件。若文件也不可用则不绑定；不会用默认画布盖真文件。
- **R2 打开后 900ms 内退出**：`applyProject` 现在返回规范化后的指纹；打开成功立即 `writeDraft(text)` + `saveSession({path,name,fingerprint})`（不再等 900ms 定时/effect）；测试打开 B 后 80ms 内 taskkill，草稿已是 B 4 节点、session 已指向 B，新端口重启显示 B 4 节点且不 dirty。
- **B6 关闭确认放弃**：`webContents.on('will-prevent-unload')` 在 `forceClose` 时 `event.preventDefault()` 放行；`close-window` 测试 IPC 走主进程 `BrowserWindow.close()`，在 `AIPI_WORKBENCH_TEST_CLOSE_CHOICE=1` 下验证窗口真的退出（exitCode 0）。
- **R4 放弃更改**：选放弃时置 `discardDraftOnClose`（draft-write 忽略晚到写入）并删草稿；'closed' 再删；重启不恢复被放弃的 5 节点草稿（回到已保存 B 4 节点）；host 关闭从 `before-quit` 移到 `will-quit`，避免取消关闭时 host 已被关。
- **R3 布局**：theme.css 给 `.aipi-tool .aipi-btn`/`.aipi-seg` 设 `flex:0 0 auto;white-space:nowrap`，recent select 固定 108px，saved-path 可收缩 max 170px；测试在 1180 宽窗口量所有 `.aipi-tool .aipi-btn` top 差 ≤3 且高度 <36（单行）。
- **R5**：readInstalled 跳过内置 id；readAll 内置优先不覆盖；remove 分支使用 isValidPluginId。**R6**：README 标题/说明更新；仍在未验证里保留：原生对话框/确认框没被真人点击、普通桌面 token 未验证、原子写/退出 await 等非阻塞项。
- **测试**：s2-test 扩到 **77 PASS / 0 FAIL**（新增 R1 草稿缺失+损坏、R2 80ms 退出、B6/R4 关闭放弃、工具栏 1180 布局等）。smoke **28 PASS**，根 check exit 0，无残留进程/.smoke 目录。

## 6. 第三轮 Tester B7 后的修订（2026-12-15 约 18:00–18:10）

- **B7 全新 userData 首次启动误 dirty**：根因是挂载后 `fitChat` 自动改 `chatWidth`，而 dirty 指纹包含 `view`（布局字段）。修复：`fingerprintOfProject` 删除 `view`（布局宽度/模式不再让工程变脏；只按元数据、节点、规则、device 等工程内容判断）。s2-test 增加断言「全新 userData 首次启动等布局稳定后无 •」（78 项全 PASS）。
- 顺便：README 标题改 S1–S2、preload 目录描述更新、smoke 输出 URL 的 token 打码。
- 本轮：s2-test **78 PASS / 0 FAIL**，smoke **28 PASS**，根 check exit0。

## 7. 第四轮 Tester B8 后的修订（2026-12-15 约 18:10–18:20）

- **B8 全新工程干净关闭后重开变 dirty**：无 session 时草稿 `meta.name=""` 经 `applyProject` 回退显示名「未命名工程」，与初始基线（空名）指纹不等。修复：草稿恢复后若没有 session 文件绑定（或 session 无指纹），就把 `applyProject(draft).fingerprint` 设为 `savedFingerprint` 基线并清 dirty；有 session 指纹时仍以已保存文件为基线（保留未保存改动 dirty 的语义）。
- s2-test 增加「初始草稿写出→关闭→同 userData 重开 1s 后仍未命名工程且无 •」断言；**80 PASS / 0 FAIL**。smoke 28 PASS、根 check exit0。

# S3 独立评审报告（第二轮复验 · 最终）· 独立 AI 对话面板

- 评审角色：`s3-reviewer`（未参与实现；本轮只读审查、复跑测试与独立探针，未改实现/证据；临时探针与 userData 已清理）
- 复验时间：2026-12-15 17:45–17:50（Asia/Shanghai）
- 本文件取代 17:35 的首轮报告（首轮 VERDICT：**CHANGES-REQUESTED**，阻塞 B1/B2）。
- 复验基线：[PLAN.md](../PLAN.md) §7/§9、[S3-evidence.md](S3-evidence.md)（§4 修订）、[standalone/README.md](../../../standalone/README.md)。
- 本轮读过的变更：`standalone/renderer/chat.js`（17:43，231 行）、`standalone/chat-host.cjs`（17:43，197 行）、`standalone/s3-test.cjs`（17:44，279 行）、`README.md`、`S3-evidence.md`。`main.cjs`/`preload.cjs`/`renderer/start.js`/`index.html`/`theme.css` 本轮未改（仍为首轮读过的版本）。

## VERDICT

**PASS（限 S3 范围；无剩余阻塞，可进入登记流程——最终仍须与 Tester 的复验 PASS 双关）**

首轮两个阻塞项**均已闭环**，本席用独立探针复现确认；修复没有引入新的阻塞或回归：

- **B1（跨会话错误/重试串用）— 闭环**：`requests[sid]` 按会话隔离，busy/error 只读 active 自己的；A 在途 429 时仍可新对话并另发 B（并行 in-flight），B 正常收答且不出现 A 的错误；切回 A 仍显示 A 的 429、重试只发 A 的上下文并追加到 A。磁盘 A=`user,assistant,user,assistant`、B=`user,assistant`，无串写。
- **B2（>20 会话静默丢最新）— 闭环**：宿主改保留最近 200 个（`slice(-200)`），渲染层到 200 才提示；独立探针 21 会话→磁盘 21 且 activeId=最新→切回 A→重启仍 21 个、active=A、A 的 4 条消息（含失败后重试的回复）精确恢复。s3-test 重启断言已改为精确 `firstMessages`（16）。
- 首轮非阻塞中：hint 闪烁已修（重载全程 observer=false）；body 读取超时已正确映射 TIMEOUT（探针 `stall-after-headers -> TIMEOUT 518ms`）；带 query 的 baseURL 拼接已修；`redirect:'manual'` 已生效（307 不再跟随）；非 loopback http 在**保存设置时**被拒。
- 其余仍未处理/新见的小项都属非阻塞（第三节），不改变 PASS。

---

## 一、首轮阻塞项复验（独立探针，不是只读实现者测试）

### B1 — 闭环

实现核对（`renderer/chat.js`）：`:35-36` 新增 `requests` 字典；`:45-47` `busy = !!activeRequest.busy`、`error = activeRequest.error || fatal`，均为 active 自己的；`:84-101` `requestReply(sessionId, msgs)` 的 busy/error 与成功追加只写 `sessionId`（`:94-97`）或原 sid 的错误（`:90,99`）；`:103-116` 发送只按当前会话 guard；`:118-121` 重试仍用**当前**会话，但错误本身已按会话归属，故是原会话；`:148-153` 会话下拉与「新对话」不再被别的会话的 busy 禁用。

独立 UI/CDP 探针（真实 Electron，本地 mock 按请求内容返回并记录；A 的 `A-fail` 延迟 1400ms 回 429，B 的 `B-ok` 延迟 700ms 回 200）：

```
A busy: send.disabled= true  newchat.disabled= false
new chat while A busy clicked= true  options= 2  welcome visible= true  error shown= false
B busy: send.disabled= true  busy label= true
switched to A while A still waiting: busy label= true  error now= ""
A error appears on A only= true  text= "请求被限流（HTTP 429），请稍后重试：slow 429 for A-fail"  messages on screen= 3
on B: error box present= false  assistant msgs= 1  last bubble= "reply to B-ok"  messages= 2
back to A: error still= "请求被限流（HTTP 429），请稍后重试：slow 429 for A-fail"  retry button present= true
after retry on A: assistant msgs= 2  error box= false
disk A= ["user:A1","assistant:reply to A1","user:A-fail","assistant:reply to A-fai"]
disk B= ["user:B-ok","assistant:reply to B-ok"]
retry request after A-fail -> ["user,assistant,user","user,assistant,user"]
B request -> ["user"]
```

- 结论：错误只在 A 出现、不会带进 B；B 可在 A 在途时独立发送，B 的回复只进 B（B 的请求只带 1 条自己的 user）；A 的 busy 正确阻止 A 重发（send 禁用），但不阻止新对话；切回 A 错误仍在，重试只发 A 的完整上下文（两次 A-fail 请求各为 3 条 user,assistant,user，无重复 user 追加），回复进 A；A、B 磁盘历史正确且无串写。**首轮 B1 闭环。**
- 新增回归（`s3-test.cjs:213-228`）：A 401→新对话不继承错误→B 发送只带 B 自己 1 条→切回 A 仍见其 401→重试 A 成功并追加第 8 条助手消息。断言有辨别力（本次 57 PASS 含这些项）。该用例是在 401 返回后才点新对话，**没有**覆盖「仍在途」；在途并发由本席上面的探针补证。

### B2 — 闭环

实现核对（`chat-host.cjs:79-81`）：`s.sessions.slice(-200)` 保留最近 200 个；`:94-95` activeId 仍在结果里则保留；`renderer/chat.js:123-129` 新建上限同为 200，到限提示「会话数量已达上限 200…」，不再默默追加。

独立 UI/CDP 探针（同一 userData 两次启动）：

```
=== 21 sessions: disk keeps all and active newest; switch back to A; restart ===
ui options= 21  disk sessions= 21  disk activeId=latest? true  ui active=latest? true
switched to A: dom messages= 4
disk before kill: sessions= 21  activeId==A? true
after restart: options= 21  active==A? true  dom messages= 4  last bubble= "reply to A-fail"
```

- 结论：把会话数推过 20 后，磁盘确实是 21 个、activeId 是最新会话；再切回 A、重启后仍是 21 个、active 是 A、DOM 4 条与磁盘一致、最后一条是重试得到的回复。**首轮 B2 闭环**（首轮探针的 21→磁盘 20、重启剩 20 的复现不再发生）。
- `s3-test.cjs:230-239,254-265`：新建到 21 个→断言磁盘 21 且 activeId 指向最新→切回第一会话→重启断言会话数 21、消息数 `=== firstMessages`（本轮复跑 detail `msgs=16 expectedTotal=16`）。**`>=2` 的弱断言已消除**，这是有效的上限/恢复回归。
- 边界残余见 R1（达到 200 上限后的 `fatal` 错误框），非 S3 正常路径阻塞。

### O1（首轮非阻塞，实施者顺手修）— 已处理

- `chat-host.cjs:14-17,128-130`：单条/存储字符上限 20000→100000，单次总量 60000→300000；`s3-test.cjs:205-211`：mock 返回 >25000 字符回复 → 气泡 `innerText.length>=25000` → `chat-state.json` 不截断 → 继续发送得到第 7 条助手消息。
- 本席 host 探针：100001 字符 → `BAD_MESSAGES`；总量 300001 → `BAD_MESSAGES`；100000 字符 → `ok:true`；s3-test 57/0 包含长回复三项。`O1`（截断后不能再发）从根因上消失。

### 顺手修项的本席复核

| 首轮发现 | 复验 |
|---|---|
| N1 已保存 Key 的空会话重载 hint 闪烁 | **已修**：`chat.js:31,62-66,164` 加 `settingsReady` 门。UI 探针重载后装新文档 MutationObserver：`hint seen (observer)= false`（首轮为 true）。 |
| N4 读 body 超时误报「空内容」 | **已修**：`chat-host.cjs:164-169` 单独 catch；探针仅在进程内把 60000ms 缩到 500ms：`stall-after-headers -> TIMEOUT false ms 518 "请求超时（超过 60 秒没有回复）…"`。 |
| N4 带 query 的 baseURL 拼错 | **已修**：`:108-118` URL 对象；探针 `.../v1?x=1` → 服务器看到 `/v1/chat/completions?x=1`（首轮为 `/v1?x=1/chat/completions`）。 |
| N3 非本机 http 明文 key / 自动跟随重定向 | **保存路径已修**：`:51-55` 非 loopback http 返回 `ok:false`（探针 `http://192.168.1.5/v1`、`http://example.com/v1` 被拒；`http://localhost:11434/v1`、`https://api.deepseek.com` 允许）；`:157` `redirect:'manual'`，307→`HTTP_307` 错误且服务器只收到 1 次 POST，无跟随。加载时复验缺口见 R5。 |
| N6 README 标题 | `README.md:1` 已改「S1–S3」；其余仍过期见 R7。 |

---

## 二、本轮复跑结果

测试由本席在 `standalone/` 执行，输出只写临时目录；测试脚本照其既有行为重写了 `docs/.../screenshots` 下的官图。Electron 仍需 `--no-sandbox` + 隔离 userData（S1/S2 已知环境限制）。

| 命令 | 结果 |
|---|---|
| `npm run test:s3` | **57 PASS / 0 FAIL**，exit 0；重启 detail `msgs=16 expectedTotal=16`；`SUMMARY total 57 failed 0` |
| `npm run test:s2` | **80 PASS / 0 FAIL**，exit 0 |
| `npm run test:smoke` | **28 PASS / 0 FAIL**，exit 0 |
| 根 `node scripts/check.mjs` | exit 0 |
| `node --check`（chat-host.cjs、renderer/chat.js、main.cjs、preload.cjs、s3-test.cjs） | 全部 exit 0 |

独立探针（脚本在 `%TEMP%`，userData 在 `standalone/.review-s3r2-*` / `.review-s3cap-*`，均清理；未改实现）：

1. **Chat-host 白盒探针**（Node 直接 require 新 `chat-host.cjs`，本地 HTTP mock）——主要输出：

```
saveSettings http://192.168.1.5/v1 -> false 非本机接口地址必须使用 https://（避免 API Key 明文传输）
saveSettings http://localhost:11434/v1 -> true ; https://api.deepseek.com -> true ; http://127.0.0.1:1/v1 -> true
baseUrl .../v1/chat/completions/ -> server saw "/v1/chat/completions/"   (R6)
baseUrl .../v1?x=1 -> server saw "/v1/chat/completions?x=1"
redirect 307 -> false HTTP_307 307 请求失败（HTTP 307）：{"moved":true} requests seen 1 ["POST /v1/chat/completions"]
big response -> ok true len 4194304
oversize msg 100001 -> BAD_MESSAGES ; total 300001 -> BAD_MESSAGES ; 100000 -> accepted ok:true
stall-after-headers -> TIMEOUT false ms 518
tampered http settings: getSettings.baseUrl= http://192.168.1.5/v1 send code= NETWORK err= 无法连接模型服务：fetch failed
```

2. **UI/CDP 并发探针**：见第一节 B1、B2 输出（真实窗口、本地 mock、按请求内容延迟/失败；覆盖两个会话同时在途、失败/成功乱序返回、切换归位、21 会话重启）。`console errors first= []`，key 未出现在首启 stdout。
3. **200 上限探针**：预置 200 会话状态后启动，点「新对话」→ error 文案「会话数量已达上限 200，请先删除旧会话（当前版本暂无删除入口）。」；切到无错误的空会话，该提示仍在；切回有历史且有错误的 seed199，点错误框里的「重试」→ mock 收到 1 次请求（2 条消息），DOM assistant 1→2。详见 R1。

---

## 三、非阻塞残余（不改变 PASS；建议 S4 前处理）

### R1（低-中，新见）200 会话上限走 `fatal` 错误框：提示跨会话残留、点「重试」会重发已完成会话

- `chat.js:37,124` `newChat()` 达 200 设组件级 `fatal`；`:47` 所有会话的 `error` 都 fallback 到 `fatal`；`:180-186` 这个提示被渲染成带「重试」「打开设置」的错误框；`:118-121` `retry()` 并不区分「请求失败的错误」与「上限类 fatal」，仍会 `requestReply(active.id, messages)`。
- 探针（第三节-3）：上限提示切到其他空会话仍显示（无法关闭，只能重启）；在 seed199（已有 user+assistant 的完整对话）按「重试」真的发出请求并把一条多余 assistant 追加上去。上限文案还让用户「先删除旧会话」，但本版本没有删除入口——到了 200 会话后只能继续用旧会话或手改 JSON。
- 影响面小（需 200 个会话才触发，正常路径不受影响），但这是 B2 修复引入的新边界：建议 `fatal` 不进带「重试」的 errorBox、加可关闭提示或至少 `retry()` 只对请求错误生效；并给会话删除/淘汰入口（或把提示改为不引导删除）。加一个「到了上限点重试不发请求」的回归。

### R2（中，安全纵深，首轮 N2 未处理）API Key 仍回传渲染层并回填 DOM

- `chat-host.cjs:43` `getSettings()` 返回完整 `apiKey`；`chat.js:30,64,132,215` 保持进 React state、设置表单与 password input `value`（本轮该路径未改；首轮探针已证打开设置后 `input.value === saved key`；`s3-test:262-263` 还直接断言 `getSettings` 返回 key）。
- 现状仍符合计划字面：落盘只在 `userData/chat-settings.json`、无日志、CSP 远程脚本禁止、消息纯文本。但收发已放主进程，渲染层不需要真 key；任一渲染层脚本泄露即可 `getSettings()` 拿走全部 key。建议改成返回 `{baseUrl, model, hasApiKey}`、保存留空表示不变；长期用 `safeStorage`。加断言「key 不出现在页面 DOM/内存可读设置对象」。

### R3（中，健壮性，首轮 N4 部分未处理）响应大小仍无硬上限

- `chat-host.cjs:165` `await response.text()` 无字节上限；本轮 host 探针 4 MiB 的回复仍 `ok:true contentLen=4194304`。渲染层整段进 DOM，落盘时才截到 100000（O1 抬限后单条上限变大，但往返仍可能不一致）；同步 `writeFileSync` 写大 state、主进程内存都会被拖累。建议流式读 body + 字节硬上限（如 1–2 MiB），并在接收端按同一字符上限处理；加超限回归。200 非 JSON 且无 choices 仍统一报 `EMPTY`（丢弃诊断）——低优先。

### R4（低-中，数据恢复，首轮 N5 未处理）损坏 state 静默重置、保存失败不可见

- 未改：`readJson` 异常→null→`normalizeState` 空→`chat.js:54-58` 建空会话→效果保存覆盖损坏文件；无 `.bak`/隔离。`chat.js:71-77` 仍忽略 `saveState` 的 `{ok:false}`/异常（`:139-143` 的设置保存有提示）。建议落盘前保留上一份好文件，load 失败隔离坏文件并提示；保存失败在 UI 可见。

### R5（低-中，安全补丁的边界）http 限制只在 `saveSettings` 生效；`loadSettings/send` 不复验

- `chat-host.cjs:33-39,42-43` 只做字符串裁剪；`:138` 直接用 `loadSettings()`；`:51-55` 的 https/loopback 检查只在保存时。探针手改 `chat-settings.json` 为 `baseUrl=http://192.168.1.5/v1` 后，`getSettings()` 原样回传，`send` 仍发起 fetch（探针因该地址不可达得 NETWORK）。首轮旧的允许任意 http 的设置文件升级后也会继续被使用。建议 `loadSettings`/`send` 同样校验并在无效时给可读错误（而非静默用或回退默认）。另注意：新规则**拒绝**了局域网 http 的 Ollama 类服务（`http://192.168.x.x`），这是有意的取舍，README 宜写明「非 loopback 须 https」。伪造数据属本地可信目录，非安全边界，故不阻塞。

### R6（低）`endpointFor` 对已以 `/chat/completions/` 结尾的 baseURL 现会保留尾斜杠

- `chat-host.cjs:111-113` 正则 `\/chat\/completions\/?$` 命中后不规范化尾斜杠；探针 `.../v1/chat/completions/` → 服务器看到 `/v1/chat/completions/`（首轮实现会去掉）。本轮 host 探针的宽松 mock 仍回 200；但 `s3-test.cjs:44` 的严格 mock 正则 `.../chat/completions$` 会对该写法回 404。属输入变体边界：建议 `u.pathname = u.pathname.replace(/\/+$/, '')` 后再判断/拼接并补一条断言。

### R7（低，文档口径）README/evidence 仍有过期表述

- `README.md:1` 已改「S1–S3」，但 `:65` 小标题仍「（S1 + S2）」、`:69` 仍把 S3 面板写成「独立 AI 对话占位」、`:36` smoke 描述仍写「独立对话占位」；`smoke-test.cjs:125` 的断言名仍是「独立对话占位存在」（实际断言 `[data-standalone-chat]`，真聊天面板也能过）。
- `S3-evidence.md:43`（§3）仍写「每次最多 50 条/20k 每条/60k 总量」，与同文件 §4（100000/300000）矛盾，应改一处；§4 已如实保留 getSettings/响应大小/损坏 state/无删除与停止/真实 provider 未验证。
- `theme.css:55-72` 的 S1 占位样式（`.sa-chat-inner/.sa-chat-kicker/...`）仍无对应 DOM。都不影响功能。

### R8（低，测试覆盖）新增回归有效，但仍有若干弱断言/空白

- 已改善：重启消息断言改为精确 `=== firstMessages`（不再 `>=2`）；新增 B1 跨会话、21 会话上限、长回复可继续的用例；57 项实测有辨别力（B1/B2 旧行为会失败）。
- 仍在：`:252` 截图 `check(..., true)` 恒真；`:161`「无 Key 引导消失（保存设置后）」仍是空转断言（此时已在消息分支，hint 只在空会话欢迎分支渲染，无论 key 如何都不存在）——hint 修复实际由本席重载 observer 探针证明，不在正式测试；没有「配好 key 的空会话重载全程无 hint」；没有在途并发/切换的正式用例（新增 B1 是在 401 返回后才新对话）；没有 XSS payload、响应大小/超时/5xx/坏 JSON/带 query/尾斜杠/redirect/https 的正式用例（本轮由本席 host/UI 探针补证）；console 采集仍在 `Runtime.enable`（`:102`）后且只抓 error（早期 error 可能漏）；key 扫描仍仅 stdout/stderr（不扫渲染层日志/DOM）。
- 建议把本席探针中可复用的用例（in-flight 双会话、hint observer、XSS、超时/重定向/响应体上限/损坏 state）并入 s3-test 后再作为最终回归护栏。

---

## 四、未验证 / 残余风险（如实，口径沿用）

1. **真实 provider 仍未验证**（实施者已披露，符合 PLAN）：本机无 key；仅供本地 mock。真实 DeepSeek/第三方 HTTPS 的连通、证书、模型名、配额/限流原文与超时行为未测；不得写成「已连接真实模型」。
2. **API Key 明文存 `userData/chat-settings.json`**（无 OS 密钥链/ACL/加密）；R2 的渲染层回传未改。能读该目录的本机进程可取得 key；崩溃转储/备份/杀软是否包含未评估。
3. **普通桌面默认启动/默认 `%APPDATA%\aipi-workbench` 持久化**仍未实测（S1/S2 披露延续）；本轮全部隔离 userData + `--no-sandbox`；原生 OS 对话框/真人点击仍未验证。
4. **无流式、无停止生成/取消、无删除会话**（60s 自动 abort）；无多窗口并发；均非 S3 要求，证据如实披露。O1 抬限后上限状态（每会话 200 条、单条 100000、总量 300000、发送最近 50 条、会话 200 个）已与实现对齐（除 R7 的 evidence §3 旧文字）。
5. **S2 遗留未在本轮复核**：R3 布局重叠、draft/session 跨文件非原子、will-quit close 未 await 等（见 S2-review §四）仍应在 S4 前处理；本轮 s2 80 PASS 回归通过不代表已修。
6. 未做内存/性能/长会话压力测试；200 会话上限与 R1/R3 的边界风险见上。

---

## 五、给 lead / S4 前建议

1. 首轮 B1/B2 **已闭环**，本席首轮两阻塞可销项；O1 限值不一致已修。请 Tester 按相同口径复验；双 PASS 后按流程登记 S3。
2. S4 前建议优先处理：R1（200 上限错误框/重试/无删除）、R2（key 不回渲染层）、R3（响应字节上限）、R4（损坏文件备份+保存失败提示），顺手 R5/R6（load 时复验、尾斜杠）、R7（README/evidence 口径、死样式）、R8（补正式回归断言）。这些均非本轮 S3 PASS 的阻塞。
3. S4 与最终验收：保留「真实 provider 未验证、key 明文、非流式、普通桌面未验证」口径；不能拿本轮 mock/57 PASS 写成真实 provider 已通路。

### 给 lead 的一句话

**第二轮复验 VERDICT：PASS（无剩余阻塞，仍须与 Tester 双 PASS）。** B1 跨会话错误/重试串用已闭环（独立探针：A 在途 429→新对话 B→B 独立发送且无 A 错误→切回 A 错误仍在、重试只发 A）；B2 已闭环（21 会话磁盘 21/activeId 最新→切回 A→重启 21、active=A、4 条消息恢复）；hint 闪烁、body 超时、query URL、redirect、保存时 https 限制也已验证。57/80/28 全部复跑通过。新见非阻塞仅 R1（200 会话上限的 fatal 错误框可重试重发、提示跨会话残留、无删除入口）及首轮未处理的 key 回传/响应大小/损坏文件等；报告：[S3-review.md](S3-review.md)。

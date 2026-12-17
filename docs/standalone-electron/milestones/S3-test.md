# S3 独立测试报告（第 2 轮复验）· 独立 AI 对话面板

- 测试者：S3 独立 Tester（未参与实现，未改实现代码，只读实现/测试文件）
- 轮次：第 1 轮 2026-12-15 17:31–17:42（VERDICT **FAIL**）；第 2 轮复验 2026-12-15 17:45–18:00（Asia/Shanghai）
- 范围：[PLAN.md](../PLAN.md) §7；实施者证据 [S3-evidence.md](S3-evidence.md)（含 §4 修订）；`standalone/chat-host.cjs`、`standalone/renderer/chat.js`、`standalone/s3-test.cjs`、`standalone/README.md`；`main.cjs`/`preload.cjs` 未变（文件时间仍为 17:29）
- 环境：Windows；Node v22.22.3；npm 12.2.3；Electron 44.11.5；沿用本 agent 沙箱限制：Electron 需 `--no-sandbox`，测试用隔离 userData，清掉 `DSH_*` 并另设 `DSH_HOME` 哨兵目录

## 1. 判定

**VERDICT: PASS**

**阻塞：无。** 第 1 轮阻塞项已闭环，本轮独立复验未发现新的阻塞；存在若干非阻塞残余（§5）与未验证边界（§7）。

### 第 1 轮发现 → 修订 → 本轮独立复验

| 首轮发现 | 修订（S3-evidence §4 / 代码） | 第 2 轮独立复验结果 |
|---|---|---|
| Tester B1（本轮证据里称 B2）：20 个会话上限保留**最旧**的、丢掉最新（`slice(0,20)` vs UI append） | `chat-host.cjs:80` 改 `slice(-200)`；renderer 到 200 才提示上限；s3-test 加 21 会话 / activeId / 精确恢复 | **PASS/已闭环**。host：21 个全保留且 activeId=最新；201 个→保留最近 200 个（丢最旧、留最新）；UI：真实点「新对话」到 21 个→`chat-state.json` 21 个、activeId=最新；切回第 1 个→重启后 21 个都在、activeId 仍是第 1 个、历史条数精确一致（本次探针 4/4，s3-test 16/16）。到 200 再新建被拦并显示可读提示 |
| Reviewer B1：跨会话 error / busy / retry 串用（首轮报告 §6-4 曾作代码观察提出） | `renderer/chat.js` 改按会话 `requests[sid]={busy,error}`（36、45-47、84-101 行）；「新对话」不再因 busy 禁用 | **PASS/已闭环**。完整复演：A 401 → 点新对话建 B 不继承错误 → B 成功且请求**只含 B 自己 1 条** → 切回 A 仍显示 A 的 401（仅 1 个错误框）→ 重试 A 成功且上下文是 A 的 3 条（不含 B 的消息）。另加强测了 busy：B 在途时新建 C 可发送，B/C 回复各自归属正确（§3.3） |
| O1：>20000 字符回复落盘截断，界面内存仍是全文 → 后续发送/重试一直报「单条消息过长」 | 单条/内容上限 100000、总量 300000（`chat-host.cjs:14-17,128-130`） | **PASS/已闭环（对原场景）**。mock 25005 字符回复：界面显示 25005、`chat-state.json` 完整存 25005、紧接着再发送成功，且请求带完整 25005 字符 assistant。残余同类边界见 §5-1 |
| 手修其他项：设置 URL 策略、`redirect:'manual'`、`endpointFor` URL/query、body 读取错误/超时、`settingsReady` 防引导闪烁 | chat-host.cjs / chat.js / s3-test | 逐项独立验证通过，见 §3.3、§4 |

首轮报告中记录的「非阻塞、未处理」项（如 `getSettings` 把 apiKey 回传渲染层、无删除会话/停止生成、真实 provider 未测等）按 S3-evidence §4 如实保留，列在 §5/§7。

## 2. 方法

- 先读 S3-evidence §4 与改动文件（`chat-host.cjs` 10657 B、`renderer/chat.js` 14018 B、`s3-test.cjs` 24675 B、README；`main.cjs`/`preload.cjs` 未变），再逐行核修复逻辑与本轮 `s3-test.cjs` 新断言。
- 实际运行：`npm run test:s3`、`npm run test:smoke`、`npm run test:s2`、根 `node scripts/check.mjs`。
- 查看本轮重新生成的截图 `docs/standalone-electron/screenshots/s3-chat.png`（1424×861，129690 B）：仍是真实独立聊天面板；因 s3-test 把长回复测试放在截图之前，画面主体是一大块 25k 长回复的 `x` 气泡（见 §5-5，仅观感/证据可读性问题，非功能）。
- 测试者另做三份**临时**独立探针（均在仓库外临时目录，跑完已删除，未改实现）：
  - host 级 35 条断言（纯 Node 直接 `require(standalone/chat-host.cjs)` + 本地 HTTP mock，隔离 userData）：**35 PASS / 0 FAIL**；
  - Electron + CDP UI 级 54 条断言（真实进程、隔离 userData、`DSH_HOME` 哨兵、无 DSH 环境）：**54 PASS / 0 FAIL**；
  - 超时路径 2 条断言（在该探针进程内把 60000ms abort 计时器钳到 500ms）：**2 PASS / 0 FAIL**。
- 如实说明探针自身校准：host 探针首次因我写错字段名（`mock.requests` 应为 `state.requests`）中断，修正后 35/35；UI 探针首次 3 条 FAIL 是我按固定下标取 mock 请求（失败请求也被 mock 记录）造成的计数错位，改成按每次动作前后计数后复跑 54/54。这两次均**不是产品缺陷**，不计入结论。
- 测试环境沿用 S1/S2：Electron 需 `--no-sandbox` + 工作区隔离 userData；未改 `main.cjs`/`preload.cjs`。

## 3. 实际命令与输出

### 3.1 `cd standalone; npm run test:s3`

```
> aipi-workbench-app@0.1.0 test:s3
> node s3-test.cjs
...（首轮 43 项全部仍 PASS，此处略）...
PASS 长回复显示（>20000 字符）
PASS 长回复写入 chat-state.json 不截断
PASS 长回复后仍可继续发送 :: 7
PASS 切到新会话后不继承 A 的错误且欢迎区显示
PASS 新会话独立发送成功（只带自己的上下文） :: 1
PASS 跨会话请求只含新会话自己的消息 :: [{"role":"user","content":"B only message"}]
PASS 切回 A 仍看到它自己的 401 错误（不是 B 的） :: API Key 无效或无权限（HTTP 401）：mock invalid key
PASS 错误只显示一条，绑定 A 会话
PASS A 会话重试追加第 8 条助手消息 :: 8
PASS UI 可新建超过 20 个会话（21 个选项）
PASS chat-state.json 保留全部 21 会话（不静默丢最新）
PASS 最新会话在磁盘且 activeId 指向最新
PASS 重启后会话数仍为 21
PASS 重启后历史消息恢复（当前会话与重启前一致） :: msgs=16 expectedTotal=16
SUMMARY {"total":57,"failed":0,"screenshot":"D:\\...\\docs\\standalone-electron\\screenshots\\s3-chat.png","userData":"D:\\...\\standalone\\.smoke-s3-QIltoS"}

EXITCODE=0
```

- 实际输出共 **57 条 PASS、0 FAIL、exit 0**（SUMMARY total=57 failed=0）。上面只摘录新增项，原有 43 项仍全 PASS。
- 对新增断言的审阅：跨会话场景用 `mock.requests[mock.requests.length-1]` 的新会话请求断言 `messages.length===1` 且内容为 `B only message`，切回 A 后断言错误文本含 401、只有一个错误框、重试后 `assistant===8`；21 会话用真实点击循环建到 21，断言磁盘 21 个、activeId===最后一个 option、重启后 option 21 且 `document.querySelectorAll('.sa-chat-msg').length === firstMessages`（16，精确）；长回复 mock 内容 `'LONG:'+'x'.repeat(25000)`，断言显示 ≥25000、写盘 ≥25000、下一轮 assistant 数 7。这些有实际辨别力（能失败）。仍需指出：截图项仍是恒真 `check('聊天截图保存', true, ...)`；跨会话场景未覆盖 busy 在途时的隔离（本轮我用 UI 探针补证）；本轮复验的键盘/IME、HTML 安全未重跑（相关代码行未变，首轮已实测，见 §4）。

### 3.2 回归

```
> npm run test:smoke
SUMMARY {"total":28,"failed":0,"screenshot":"D:\\...\\s1-standalone.png","userData":"D:\\...\\.smoke-k6dZqa","port":64670}
EXITCODE=0

> npm run test:s2
SUMMARY {"total":80,"failed":0,"screenshot":"D:\\...\\s2-save-open.png","userData":"D:\\...\\.smoke-s2-OiCPNQ"}
EXITCODE=0

> cd ..; node scripts/check.mjs
...
  串口帧         129 字节，magic=AIPI，往返一致
  桌面端适配     engine=^0.3.0-rc.2 · files 8 项 · locale/icon/DETAIL 齐
EXITCODE=0
```

**S3 修订未破坏 S2**：草稿恢复、dirty 基线、已授权保存覆盖、未授权路径拒绝、单实例、安全校验、关闭确认等 80 项全部 PASS；S1 smoke 28 项全部 PASS（smoke 输出中「独立对话占位存在」的旧标签仍是过期命名，断言仍通过）。

### 3.3 独立探针实际结果（关键行）

**host 探针（35/35 PASS；摘要）**：

```
PASS 设置校验：非本机 http://example.com/v1 被拒 :: 非本机接口地址必须使用 https://（避免 API Key 明文传输）
PASS 设置校验：http://localhost.evil.example/v1 被拒（不能只 prefix）
PASS 设置校验：http://127.0.0.1.evil.example/v1 被拒
PASS 设置校验：http://user@example.com/v1 被拒
PASS 设置校验：https://example.com/v1 允许
PASS 设置校验：http://localhost:1234/v1 允许（mock）
PASS 设置校验：http://127.0.0.1:1234/v1 允许（mock）
PASS 设置校验：http://[::1]:1234/v1 允许（mock）
PASS 设置校验：ftp://localhost/v1 仍被拒
PASS 设置校验：https://example.com/v1 空 model 仍被拒
PASS endpointFor 保留 query 且补 /chat/completions：/v1/chat/completions?api-version=… :: {"ok":true,"url":"/v1/chat/completions?api-version=2024-01-01"}
PASS endpointFor 尾部斜杠 + query：path 不出现双斜杠且 query 保留 :: {"ok":true,"url":"/v1/chat/completions?x=1"}
PASS 302 不自动跟随：target 收到 0 请求、返回可读 HTTP 302 错误 :: {"status":302,"code":"HTTP_302","error":"请求失败（HTTP 302）：redirect body","targetHits":[]}
PASS redirect 错误后恢复正常发送
PASS 响应 body 中途断开：可读错误「读取模型响应失败」/ NETWORK :: {"code":"NETWORK","error":"读取模型响应失败：terminated"}
PASS >50 条只送最近 50 条（仍） :: n=50
PASS 单条 100001 字符被拒（新上限 100000） :: 单条消息过长（最多 100000 字符）
PASS 单条 100000 字符边界允许
PASS 总量 400000 被拒（新上限 300000） :: 对话内容过长（最多 300000 字符），请新建对话
PASS 总量 300000 边界允许
PASS 21 个会话全部保留（新上限 200），activeId 指向最新 s20 :: n=21 active=s20
PASS 201 个会话 → 保留最近 200 个（丢掉最旧 t000，保留 t001…t200） :: n=200 first=t001 last=t200 active=t200
PASS activeId 指向被裁掉的会话时回退到现存第一个 t001
PASS 每会话仍保留最近 200 条 :: first=msg-50
PASS 消息内容新上限 100000（截尾） :: len=100000
SUMMARY {"checks":35,"pass":35,"fail":0}
```

（其余 PASS 包含：默认设置仍 DeepSeek/deepseek-chat/空 key、无 key `NO_API_KEY`、合法 mock 可发送、非 user/assistant/system 角色仍过滤、被拒设置不覆盖旧值、key 只在 chat-settings.json 等。）

**UI 探针（真实 Electron + CDP，54/54 PASS；关键行）**：

```
PASS 初始无 key 引导可见（settingsReady 后）
PASS 设置校验（UI）：非本机 http baseURL 被拒、错误含 https、modal 不关、不落盘
PASS 保存后无 key 引导消失
PASS 弹窗关闭时 key 不在 DOM/localStorage :: {"html":false,"text":false,"local":false}
PASS 弹窗打开时仅 password input 内有 key（body innerText 不含） :: {"htmlHas":true,"textHas":false,"keyVal":true,"keyType":"password"}
PASS A 401 错误可读（含 API Key 与 401）、assistant 仍 1
PASS 错误状态下「新对话」按钮仍可点（不再因 busy/error 禁用）
PASS 切到新会话 B：不继承 A 的错误、欢迎区显示、无错误框
PASS B 独立发送成功：assistant 1，mock 最后请求只带 B 自己的 1 条消息 :: [{"role":"user","content":"B only message"}]
PASS 真正切回 A：仍显示它自己的 401 错误且只有 1 个错误框 :: API Key 无效或无权限（HTTP 401）：r2 mock invalid key
PASS 切回 A：消息是 A 自己的（user 2 / assistant 1），不是 B 的
PASS A 重试成功：assistant 2、错误消失，最后一次 mock 请求是 A 的 3 条上下文（不含 B 的消息） :: ["user:A first question","assistant:r2 reply [1]: A first que","user:A will 401"]
PASS 切到 B：B 不受 A 的重试影响（assistant 1、无错误、含 B only message）
PASS B 请求等待中：显示 busy 且发送按钮 disabled，但「新对话」按钮 enabled
PASS B busy 时仍可点「新对话」创建 C（选项 3）
PASS 新会话 C 不继承 B 的等待状态：无 busy、欢迎区、发送按钮非禁用
PASS C 输入后发送按钮 enabled（不被 B 的 busy 卡住）
PASS B 在途时 C 仍能发出请求（只有 C 的 1 条消息） :: requests=6
PASS C 收到自己的回复（assistant 1，内容对应 C fast question）且 busy 消失 :: r2 reply [1]: C fast question
PASS B 的在途回复只写回 B：B 现在 user 2 / assistant 2，最后回复对应 B slow question，且不含 C 的回复
PASS C 的消息只有自己的（user 1 / assistant 1），未被 B 的回复串入
PASS 25k 回复：界面显示完整长度 25005 :: assistant=2
PASS 25k 回复落盘 chat-state.json 完整 25005（不截断）
PASS 25k 回复之后仍可继续发送：新请求带上完整的 25005 字符 assistant 并在界面得到第 3 条 assistant :: requests=8 assistant=3
PASS UI 新建到 21 个会话（选项 21）
PASS chat-state.json 保留全部 21 个会话，且 activeId = 最新的第 21 个（不是最旧） :: {"n":21,"activeIsLast":true}
PASS 切回 A（第 1 个会话）后消息数精确一致：DOM === state :: dom=4 state=4
PASS 重启后：独立聊天面板仍在（data-standalone-chat=chat，非占位）
PASS 重启后：21 个会话仍在、activeId 仍是重启前选中的第 1 个 A、标题一致 :: {"n":21,"active":"smxoiq3hbbo854r","first":"smxoiq3hbbo854r"}
PASS 重启后：A 的历史条数精确恢复（4 条，原 >=2 弱断言已改精确） :: dom=4 state=4
PASS 重启后：A 的 assistant 历史内容完整恢复（首条 "r2 reply [1]: A first question"…）
PASS 重启后 provider 设置仍在 userData（baseUrl/model/key）
PASS 空会话（已保存 key）：当前不显示无 key 引导（新增第 22 个空会话并落盘）
PASS 已保存 Key + 空会话重载：无 key 引导从未闪现（MutationObserver 全程未见） :: {"hintSeen":false,"hintNow":false,"welcome":true,"options":22}
PASS 对照：清除 key 后重载，无 key 引导会出现（settingsReady 守卫没有屏蔽正常引导） :: hintSeen=true
PASS 201 个会话写入 → 保留最近 200 个（丢 cap-000，留 cap-001…cap-200，activeId 回退到 cap-001）
PASS 重载后 UI 显示 200 个会话
PASS 200 上限：点「新对话」不新增（仍 200），出现可读上限提示 :: 会话数量已达上限 200，请先删除旧会话（当前版本暂无删除入口）。
PASS 整棵 userData 只有 chat-settings.json 含 key :: ["chat-settings.json"]
PASS console 任意级别/异常不含 key；无 console error 或未捕获异常
PASS stdout/stderr 两次进程全程无 key
PASS DSH_HOME 哨兵目录全程零文件写入
SUMMARY {"checks":54,"pass":54,"fail":0}
```

（UI 探针续证了首轮的其他点：`data-standalone-chat=chat`；`typeof require/process/module/Buffer/global` 全 `undefined`；preload `chat.*` 仍是 5 个函数且未暴露 `ipcRenderer`；初始默认设置正确；发送请求 `/v1/chat/completions` + `Bearer` + model + `stream:false`、UA=`node`；chat-state.json 不含 key。完整 54 条输出留在本轮日志中，探针已删除。）

**超时探针（2/2 PASS）**：在探针自己的 Node 进程里把 `setTimeout(…,60000)` 钳到 500ms（只影响该进程，不修改实现），验证「等响应头挂住」与「响应 body 中途挂住」两种路径都在计时后返回 `TIMEOUT`，错误文案为 `请求超时（超过 60 秒没有回复），请检查网络或稍后重试。`（实际耗时约 517ms / 506ms）。**没有真正等满 60 秒**，见 §7。

## 4. 逐条验收（第 2 轮状态）

| # | 验收点 | 结果 | 独立证据 |
|---|---|---|---|
| 1 | 自有聊天组件替换 `conversation.content` 占位；欢迎/输入框/发送按钮 | PASS | `start.js:45-56` 仍返回 `window.__AIPI_STANDALONE_CHAT__`；UI 探针首行断言；截图见 §2 |
| 2 | 无 DSH 环境可独立加载；不读 DSH | PASS | 清掉 `DSH_*` 启动成功；`DSH_HOME` 哨兵目录运行/重启全程零文件；`main.cjs`/`preload.cjs` 未变、未引入 DSH |
| 3 | `aipiDesktop.chat.*` 经 preload；渲染层无 Node | PASS | UI 探针：5 个 chat 函数、无 `ipcRenderer`；`typeof require/process/module/Buffer/global` 全 `undefined`（与首轮一致）；CSP `connect-src 'self'` 首轮已验证未改 |
| 4 | 请求由主进程发出、非流式 | PASS | UI 探针：mock 收到 `/v1/chat/completions`、Bearer、model、`stream:false`、UA=`node`；请求头无 Origin/Referer/Sec-Fetch-Site（首轮已证，代码未改）；渲染层 fetch 被 CSP 拦（首轮已证） |
| 5 | 默认 DeepSeek / 自定义 baseURL、model、apiKey | PASS | 默认仍 `https://api.deepseek.com` / `deepseek-chat` / 空 key；保存自定义 mock 成功 |
| 6 | 无 key 清楚引导 | PASS | 首轮 + 本轮：初始 hint 可见；保存 key 后对话框关闭、hint 消失；清除 key 后重载 hint 再次出现（探针对照，`hintSeen=true`） |
| 7 | 设置校验（新增非本机 http 策略） | PASS | 非本机 `http://` 被拒（含 `localhost.evil.example`、`127.0.0.1.evil.example`、带 userinfo 的地址），错误含 https/明文；`https://` 允许；`localhost`/`127.0.0.1`/`[::1]` 的 http 允许；空/空白 model、ftp/file 仍拒；被拒时旧设置不变。UI 模态中断言通过（不落盘、不关闭） |
| 8 | 消息收发与上下文 | PASS | A 首轮发送成功；新会话 B 请求只带自己的 1 条；A 重试请求带 A 的 3 条且不含 B；第二轮上下文首轮已证 |
| 9 | 非流式 | PASS | 所有 mock 请求体 `stream:false`；代码无 SSE |
| 10 | 新建 / 切换会话、错误与重试归属 | PASS | 见 §1、§3.3。A 401→B 无错误→B 自己发送→切回 A 仍是 401→重试 A 成功；busy 独立：B 在途时 C 可发送、回复各自归属。到 200 个封顶（提示可读） |
| 11 | 历史持久化 userData、重启恢复 | PASS | 21 会话/activeId=最新→切回第 1 个→重启：21 个都在、activeId 仍是第 1 个、历史 4/4 精确（内容一致）；设置 baseUrl/model/key 恢复；首轮还验证过 10 条历史精确恢复 |
| 12 | 历史/消息上限 | PASS | 21 不丢；201→最近 200（丢最旧）；每会话 250→最近 200 条；内容 100001→截到 100000；标题 80；单次发送 60 条只留最近 50；单条 100001 拒、100000 允许；总量 400000 拒、300000 允许（全部本轮 host 实测） |
| 13 | 401/429/网络错误可读、可重试 | PASS | 首轮 s3-test 的三条错误 + 重试成功仍全通过；本轮 A 的 401 → 切会话 → 切回重试成功；host 仍测 500/403/空回复/非 JSON/`choices[0].text`、`redirect` 302 不跟随、body 断开可读、超时（缩短计时器）可读 |
| 14 | key 只存本地 userData，不写日志 | PASS（在「password input 除外」范围内） | 本轮：整棵 userData 只有 `chat-settings.json` 含 key；`chat-state.json` 无；两次进程 stdout/stderr 无；所有 console/异常无 key；关闭设置时 DOM/localStorage 无 key；打开时仅 password input 内有（outerHTML 的 `value` 属性属于该输入框，首轮已记录为允许例外）；「无 console error/未捕获异常」本轮也通过 |
| 15 | HTML 渲染安全 | PASS（首轮实测；本轮相关渲染代码未变） | 首轮：`<img onerror>/<b>/<script>` 均未产生元素、`window.__xss` undefined、文本为转义原文；仍用 `h('div', …, m.content)` 文本子节点，无 `dangerouslySetInnerHTML` |
| 16 | 输入法 / Enter / Shift+Enter / 发送按钮 | PASS（首轮实测；本轮代码行未变 + busy 新语义复测） | 首轮：真实 CDP Shift+Enter 换行不发送、Enter 发送、组合态 Enter 不发送；本轮：B busy 时其发送按钮 disabled、新会话 C enabled 可发；空白禁用/非空启用首轮已测。本轮未重跑键盘/IME 探针 |
| 17 | 自动 mock 测试 | PASS | `s3-test` 本次 57/57 PASS、exit 0，真实本地 HTTP mock；新增跨会话/长回复/21 会话断言有辨别力。缺陷项见 §5-4 |
| 18 | README/证据如实 | 基本 PASS（残留过期文字） | README 标题已改 `S1–S3`，S3 自测段新增跨会话/21 会话/长回复并仍注明真实 provider 未测、key 明文；但正文标题仍「当前范围与现状（S1 + S2）」，且 S3-evidence §1/§3 的旧上限数字未同步到 §4 的新值（见 §5-3） |

首轮的常规验证（无 key 引导、40 余条 s3-test 断言、DOM/HTML 安全、键盘/IME、CSP/主进程网络归属）在未改这些路径的前提下仍成立，且本轮 43 条旧断言全 PASS。

## 5. 非阻塞残余与建议

1. **>100000 字符回复仍存在与 O1 同类的边界**：host 探针实测——保存时把 100001 字符 assistant 截到 100000；界面内存若保留 100001 字符，下一次发送/重试会是 `BAD_MESSAGES: 单条消息过长（最多 100000 字符）`。比原 20k 阈值高很多、触发概率低，不阻塞；建议收到回复时即按上限截断（或 UI 告知），并补同型回归。
2. **200 会话上限的提示与「无删除入口」**：到 200 时新对话被拦、提示「请先删除旧会话（当前版本暂无删除入口）」，用户实际没有出路（只能不再新建）。且该提示是全局 `fatal`，探针观察到切到别的会话后仍显示同一提示，错误框还有「重试」按钮（有可能把当前会话最后一条消息重发）。属低概率 UX 边界，不阻塞；建议补删除/归档入口，或把上限提示按会话清理并去掉无关的重试按钮。
3. **文档过期**：`standalone/README.md:65` 仍是「当前范围与现状（S1 + S2）」；`S3-evidence.md` §1/§3 仍写「限 20 会话 / 每次 20000 每条约 60000 总长」和旧 URL 规则，而 §4 才是新值（200 / 100000 / 300000、非本机 http 拒）。非阻塞，建议统一。
4. **测试质量小项**：`s3-test.cjs:252` 截图断言仍恒真（`check('聊天截图保存', true, ...)`）；跨会话测试覆盖了 error/retry 但没覆盖 busy 在途隔离（本轮我的 UI 探针已补证，建议并入正式测试）；旧 smoke 文案仍称「独立对话占位」。
5. **截图观感**：本轮 `s3-chat.png` 因测试顺序，聊天区被 25k 字符的 `x` 长回复占满，可读性差于首轮；仍是实际界面截图，非功能问题。建议截图前切到普通会话或先清掉长回复。
6. 首轮已记录的非阻塞安全/设计点本轮仍未改（S3-evidence §4 已承认）：`getSettings` 把完整 apiKey 回传给渲染层用于预填（DOM 仅 password 输入框可见，首轮已测）；无响应体大小硬上限；损坏 state 无备份；无停止生成；无多窗口并发。
7. 上限提升后的体积风险（未压测）：理论上 200 会话 × 200 条 × 100000 字符可到约 4GB，`chat-state.json` 每次变化都以同步写整份 JSON 的方式重写，可能有主进程停顿/内存压力。只是量级推算，未在本次验证。

## 6. 未验证 / 环境边界（如实）

- **真实 provider 仍未验证**：本机环境变量名枚举无 `DEEPSEEK*`/`OPENAI*`/`API_KEY*` 等（只看名字）；只有本地 mock HTTP，真实 DeepSeek/OpenAI/第三方 HTTPS 的 TLS、鉴权、模型名、配额、真实错误格式均未验证。证据与 README 已如实列为未验证。
- API Key 明文存 `userData/chat-settings.json`（无 OS 密钥链/加密/ACL）；非流式；无工具调用/RAG/上下文压缩（非目标）；无停止生成/取消按钮；多窗口并发未测。
- 普通桌面默认启动（无 `--no-sandbox`、默认 `%APPDATA%\aipi-workbench`）沿用 S1/S2 限制未复测；所有 UI 交互为 CDP 驱动；本轮**未重跑**真实 CDP 键盘/IME 探针（首轮已测，相关按键处理代码行未变）。
- 60s 超时：本轮是把探针进程的计时器钳到 500ms 后验证了响应头等待和 body 读取两阶段的 TIMEOUT 分支与文案，**没有真等 60s**；真实网络慢/中断时表现未逐项测。
- 首轮探针的校准问题（Node fetch 自带 `sec-fetch-mode: cors` 导致我最初断言过严）已在第一轮删除的探针中修正；本轮额外确认仍无 Origin/Referer/Sec-Fetch-Site、UA=node。

## 7. 结论

- **第 2 轮 VERDICT: PASS；阻塞：无。** 首轮的会话上限丢最新、跨会话错误/重试串用（及本轮新增验证的 busy 隔离）均已修复并经独立探针闭环；O1 的 25k 场景已闭环；无 key 引导、设置校验、主进程受控非流式请求、mock 自动测试、401/429/网络错误可重试、key 不落日志、重启恢复、HTML 纯文本安全、键盘/IME（首轮）等常规验收通过；S1/S2 回归无新破损（28/80/根 check 全过）。
- 非阻塞残余见 §5（尤其 >100000 同类边界、200 上限无删除出路、过期文档、测试弱项），建议随 S4 清理，不影响本轮 S3 通关判定（最终以 Tester + Reviewer 双 PASS 登记）。
- 本报告只写此文件；未改实现代码；三轮临时探针与临时 userData 已清理。

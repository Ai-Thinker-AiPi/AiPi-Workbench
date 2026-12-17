# S3 实施者证据 · 独立 AI 对话面板

- 时间：2026-12-15 约 17:20–17:40（Asia/Shanghai）
- 范围：[../PLAN.md](../PLAN.md) §7：用自有聊天组件替换 `conversation.content` 占位；provider 设置；多会话/历史持久化；主进程受控 HTTP；mock provider 自动测试。
- 不依赖 DSH 会话/账号；未改 DSH 本体（`lib/client.js` 的 S2 分支已在 S2 双 PASS 记录；本轮未再改 client）。

## 1. 实现

- `standalone/chat-host.cjs`（新，主进程模块）：
  - 设置：默认 `baseUrl=https://api.deepseek.com`、`model=deepseek-chat`、`apiKey=''`；存 `userData/chat-settings.json`（原子写 tmp+rename）。`saveSettings` 校验 URL 必须 http/https、≤300；model 非空 ≤120；apiKey ≤500；无效设置返回可读 error，不覆盖旧设置。
  - 历史：`userData/chat-state.json`；`{activeId, sessions:[{id,title,messages:[{role,content,at}]}]}`；normalize 保留最近 200 会话/每会话最近 200 条/内容 100000 字符；只接受 user/assistant/system 角色。设置与历史都在自有 userData，不读 DSH。
  - 发送：`send(messages)` 走 Node `fetch`（主进程；渲染层不拿 Node）POST `endpointFor(baseUrl)`（已以 `/chat/completions` 结尾就用原值，否则补 `/chat/completions`），body `{model,messages,stream:false}`，`Authorization: Bearer <key>`；60s AbortController 超时；上限 50 条/100000 每条/300000 总长。
  - 错误映射：无 key → `NO_API_KEY` 文案并引导设置；401/403→“API Key 无效或无权限（HTTP 401）…”；429→“请求被限流（HTTP 429）…”；5xx→“模型服务暂时不可用…”；网络异常→“无法连接模型服务：…”；超时→“请求超时…；空返回→“模型返回了空内容”。响应提取 `choices[0].message.content`（兼容 `choices[0].text`）。**不写日志，不打印 key**。
- `standalone/preload.cjs`：新增 `window.aipiDesktop.chat = {getSettings, saveSettings, loadState, saveState, send}`（contextBridge 调用主进程 IPC；未暴露 Node/ipcRenderer）。
- `standalone/main.cjs`：`createChatHost({userDataDir})`（whenReady 时）；IPC `chat-get-settings/chat-save-settings/chat-load-state/chat-save-state/chat-send`。
- `standalone/renderer/chat.js`（新） + `index.html` 加载 + `start.js` 的 `renderFactorySlot('conversation.content')` 返回 `window.__AIPI_STANDALONE_CHAT__`；`theme.css` 完整聊天面板样式。
  - UI：头部品牌 + 会话 `<select class="sa-chat-sessions">` + 「新对话」「设置」；欢迎区/无 key `.sa-chat-setup-hint`；消息 `.sa-chat-msg.user/assistant` 气泡；错误 `.sa-chat-error` + 「重试」「打开设置」；输入 `.sa-chat-textarea` + 发送 `.sa-chat-send`（Enter 发送、Shift+Enter 换行、输入法 composing 时忽略）；等待提示；设置 modal `.sa-chat-modal`，字段 `data-field=base-url/model/api-key`（key 用 password input，autocomplete off）。
  - 新建会话：唯一 id，默认 title「新对话」；首条 user 消息生成 title（前 24 字）；切换会话用 select；所有会话/activeId 变化经 effect 调用 `chat.saveState`。消息失败时用户消息保留、可重试（不重复追加用户消息）；成功助手消息追加；不支持流式（按计划非流式）。
- 测试：`standalone/s3-test.cjs`（npm `test:s3`）。

## 2. 自测结果

- `cd standalone; npm run test:s3` → **43 PASS / 0 FAIL，exit 0**（首轮；gate 反馈后扩到 **57 PASS**，见 §4）；输出 `evidence/s3-smoke.out`；截图 `../screenshots/s3-chat.png`。
- 本轮也回归：`npm run test:smoke` **28 PASS**；`npm run test:s2` **80 PASS**；根 `node scripts/check.mjs` exit 0；`node --check` 通过（chat-host/chat.js/main/preload/start/test/s3-test）。
- `s3-test.cjs` 实际做的事（本地 127.0.0.1 mock HTTP server，非真 provider）：
  - 启动隔离 userData（DSH 环境清空）：`[data-standalone-chat="chat"]` / `.sa-chat-textarea` / `.sa-chat-head` 存在（不再是 placeholder），欢迎区/无 Key 引导存在；
  - 未配 Key 发消息 → 可读错误包含 API Key，user 消息保留可重试；
  - 点设置 → 填 mock `baseUrl=http://127.0.0.1:<mockport>/v1`、`model=mock-model`、`apiKey=test-secret-key-s3` → 保存 modal 关闭、`chat-settings.json` 落盘；无 key 引导消失；
  - 点错误框「重试」→ mock 收到 `/v1/chat/completions`，断言 `Authorization: Bearer test-secret-key-s3`、`model=mock-model`、`stream:false`，1 条 user message；显示 AI 回复 `mock reply (1 msgs): echo 你好 first question`；`chat-state.json` 2 消息；
  - 输入第二句发送 → 回复到达；mock 收到 3 条上下文 messages（user/assistant/user），历史 4 条落盘；
  - 「新对话」→ 空会话欢迎区 + 2 sessions；用会话 `<select>` 切回第一会话 → 2 assistant/2 user 历史恢复；
  - mock 401 → error 含 API Key/401、助手数未增；mock 正常后重试 → 第 3 条 assistant；
  - mock 429 → error 含 429/限流；重试成功 → 第 4 条；
  - mock 断连（network）→ error 含「无法连接模型服务」；重试成功 → 第 5 条；
  - 非法 baseURL（ftp://）saveSettings 返回 ok:false、旧 settings 未被覆盖；
  - 主进程 stdout/stderr 不含 API key（首次会话与重启后）；console error/未捕获异常为空；
  - 关闭后同一 userData 重启：独立聊天面板在、2 sessions 在、当前会话历史（共 10 消息）恢复、provider 设置含 baseUrl/model/key 恢复；重启后 stdout/stderr 也不含 key。
- 现有 `test:smoke`/`test:s2` 均通过；旧 DSH legacy `node scripts/check.mjs` 通过。

## 3. 未验证 / 限制（如实）

- **真实 provider 未测试**：本机环境没有 DEEPSEEK/OPENAI API Key（已查环境变量名，无）；只验证了本地 mock OpenAI 兼容服务。真实 DeepSeek / 任意第三方 HTTPS 的实际连通/模型名/配额/证书未验证；如果用户给 key，可再手动/CDP 验证。
- 只支持非流式（计划允许）；不解析 markdown、无工具调用/上下文压缩（非目标）；每会话最多保留最近 200 条、每次送最多 50 条/100k 每条/300k 总量。
- API Key 明文存 `userData/chat-settings.json`（本机应用数据目录），没有 OS 密钥链；未加文件权限 ACL/加密。符合“只存本地 userData、不写日志”，但需在文档写明。
- 没有专门的“停止生成/取消”按钮（超时 60s 自动 abort）；未做多窗口并发/会话冲突处理。
- 自动化 UI 用 CDP DOM 事件与 native setter 触发 React 受控输入；没有真人手动点击。

## 4. 首轮 gate 反馈后的修订（2026-12-15 约 17:45–18:00）

首轮 S3 gate：Tester FAIL（会话上限 B）、Reviewer CHANGES-REQUESTED（B1/B2）。修订：

- **B1 跨会话错误/重试串用**：`renderer/chat.js` 把全局 `error/busy` 改为 **按会话 `requests[sid] = {busy,error}`**；`error/busy` 只取当前 active 会话自己的状态；`requestReply(sessionId, msgs)` 成功/失败只更新该 sid；切到新会话不继承错误，切回 A 仍显示 A 的错误并可重试；「新对话」不再被其他会话 busy 禁用（可达 200 上限时提示）。busy 只阻止当前会话重复发送；请求完成写回原 sid，不受切换影响。新增测试：A 401 错误→新建会话→新会话成功只带自己 1 条消息→切回 A 仍 401→重试 A 成功（第 8 条助手消息）；错误只显示一条。
- **B2 >20 会话静默丢最新**：`chat-host.cjs` 的 `normalizeState` 从 `slice(0,20)`（最旧优先）改为 `slice(-200)`（保留最近 200 个，新会话 append 在末尾）；renderer 在新建时若达 200 会提示「会话数量已达上限 200」。新增测试：新建到 21 个会话→`chat-state.json` 仍 21 个且 activeId 指向最新；切换回第一会话；重启后 21 个仍在、当前会话历史 16 条精确恢复。
- **O1 长回复截断后不能再发**：把消息/存储上限从 20000 提到 100000 字符、单次总量 300000；25k 字符 mock 回复显示/落盘完整，随后再发送成功（测试覆盖）。
- 其他顺手：`settingsReady` 防止已保存 Key 的空会话重载时闪烁无 Key 引导；非本机 http baseURL 要求 https（避免 API Key 明文外传；127.0.0.1/localhost 允许 http mock）；`fetch` 加 `redirect:'manual'` 不自动跟随重定向；`endpointFor` 用 URL 对象处理带 query 的 baseURL；读取响应 body 阶段超时/错误单独返回可读信息。
- 首轮 Reviewer 其余非阻塞仍未处理：getSettings 回传 apiKey 回填（改为 hasApiKey 占位未做）、响应大小硬上限、损坏 state 自动重置无备份、无删除会话/停止生成按钮、真实 provider 未验证。如实保留。
- 本轮：s3-test **57 PASS / 0 FAIL**，待 S3 Tester/Reviewer 复验。


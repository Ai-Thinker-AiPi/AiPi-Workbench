# M1 独立评审报告 · 契约与可安装元数据修复

- 评审日期：2026-12-15
- 评审角色：M1 Reviewer（独立评审，未参与实现；只写本报告）
- 对照规格：[PLAN.md](../PLAN.md)，重点 M1 范围（第 45–69 行）、统一通关流程（第 37–43 行）、M2 范围（第 71–92 行）
- 评审工作树：`1e1438c` + 未提交改动（下述 M1 diff），版本 `0.0.2`

## 结论：**PASS**

**阻塞问题：无。** 核心契约修补真实生效，打包清单、引擎范围、locale/icon/详情文档与声明式检查均落地；我没有发现必须在进入 M2 前返工的代码缺陷。

但这是一张**诚实限定范围的 PASS**：证据来自隔离的 DSH 0.3.0-rc.2 **Web 运行时**，不是桌面端实装验收；hero 工作区选择会离开工作台面板，是真实存在、必须写进已知行为的用户可感知交互；检查脚本还有一个会放过“整个 engines 字段被删”的条件断言。建议项见下，M2 首轮应把这几项转为验收记录。

---

## 1. 审查范围与看到的具体 diff

### 1.1 工作树与改动边界

`git diff --numstat` 与 `git status --short` 看到：

| 文件 | 实际变化 | 是否 M1 |
|---|---|---|
| [lib/client.js](../../../lib/client.js) | +26 / −1，全部集中在 ChatPane / apply 的会话接线附近 | 是 |
| [package.json](../../../package.json) | +13 / −3（版本、exports、files、engines） | 是 |
| [scripts/check.mjs](../../../scripts/check.mjs) | +42 / −1（新增桌面适配静态检查） | 是 |
| 新增 [locale/en.json](../../../locale/en.json)、[locale/zh.json](../../../locale/zh.json)、[icon.svg](../../../icon.svg)、[docs/DETAIL.md](../../../docs/DETAIL.md)、[docs/DETAIL.zh.md](../../../docs/DETAIL.zh.md)、[docs/desktop-preview.png](../../../docs/desktop-preview.png)、[docs/desktop-adaptation/PLAN.md](../PLAN.md) | 新增未跟踪文件 | 是 |
| [docs/preview.html](../../../docs/preview.html) | `D`，−3345 行 | **否，按派单说明为既有工作区删除** |

关于 `docs/preview.html`：确认它不属于 M1 变化面——本次 diff 不涉及预览生成脚本，新增详情文档引用的是 [desktop-preview.png](../../../docs/desktop-preview.png) 而非该 HTML，新增 `files` 清单也不包含它。仅凭当前工作树无法独立证明删除发生在何时，所以我不把它计为 M1 缺陷，但**提交 M1 时应把这项删除留在提交之外**，避免把无关删除混入本次改动。

没有修改 DSH 安装包、宿主源码、画布组件或规则/DSL 模型；没有新增依赖；没有触碰用户 `desktop` profile（本次评审也只用了隔离实例与临时 headless Chrome profile）。

### 1.2 我实际读过/对照过的依据

- 规格：[PLAN.md](../PLAN.md)、dsh-doc 的 [host-plugin.md](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/references/host-plugin.md)、[plugin-details.md](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/references/plugin-details.md)、[dsh-version.md](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/references/dsh-version.md)。
- DSH 0.3.0-rc.2 源码（app.asar 内用 read 工具直接读取）：`dsh-client-ui-conversation` 的契约/内容/会话渲染、`dsh-client-ui-subagent` 的官方嵌入、`dsh-client-ui-workspace` 的 navigation、`dsh-client-ui-renderer` 的 scoped-slots。
- 0.1.7-rc.2 旧安装的已编译客户端（仅静态检查，未启动旧宿主），用于判断“是否一定打断旧 Web”。
- 实跑：`node scripts/check.mjs`、`node --check`（client/script/index）、`npm pack --dry-run --json`、给定 `smoke3.mjs` 重跑、另写的只读 DOM 交互探针。

### 1.3 实跑结果

- `node scripts/check.mjs`：exit 0；输出 `inject ["slots","uiWorkspace"]`、`座位 main / sidebar.panellist`、`桌面端适配 engine=^0.3.0-rc.2 · files 8 项 · locale/icon/DETAIL 齐`。
- `node --check lib/client.js`、`node --check scripts/check.mjs`、`node --check index.js`：全部 exit 0。
- `npm pack --dry-run --json`：`aipi-workbench@0.0.2`，14 个文件，199,235 B packed / 381,217 B unpacked；包内确认含 `assets/plugins/builtin.json`、`assets/templates/aipi-plugin/aipi-plugin.json`、两种 `locale/*.json`、`icon.svg`、`docs/DETAIL.md`、`docs/DETAIL.zh.md`、`docs/desktop-preview.png`、`lib/client.js`、`index.js`、`cordis.patch.yml`、`package.json`、`README.md`、`LICENSE`。没有生成 tgz 残留。
- 重跑给定 `%TEMP%\aipi-dsh-compat\smoke3.mjs`（隔离实例 `127.0.0.1:3197`）：导轨点击后 `.aipi-wb` 出现且唯一；`data-slot-factory="conversation.content"`；hero 文本“探索未至之境 / 预览版 / 默认工作区 / 标准模式 / 描述你想要构建的内容…”；`CONSOLE: []`、`EXCEPTIONS: []`。
- 额外探针（只读 DOM + 真实点击，不改源码）：点开内嵌 hero 的“默认工作区”菜单并选择该工作区后，`wb:false`、`wbCount:0`、`mainConvCount:1`、主会话 `variant:"main" phase:"hero"`；`CONSOLE: []`、`EXCEPTIONS: []`。详见第 2.3 与第 3.3 项的已知行为。

---

## 2. 正确性 / 宿主契约

### 2.1 `conversation.content` 入参：**通过**

- 依据：0.3.0-rc.2 [slots.ts:381–401](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-conversation/src/client/contract/slots.ts#L381-L401) 的工厂声明仍允许 `variant/phase/hero`，并在 [slots.ts:738–746](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-conversation/src/client/contract/slots.ts#L738-L746) 把 `onWorkspaceSelected: WorkspaceSelectedHandler` 定为必填（`(workspaceId, adopt) => Promise<void>`）。
- 实现：[lib/client.js:2815–2824](../../../lib/client.js#L2815-L2824) 传入 `variant:'embedded'`、`phase`、`hero`、`onWorkspaceSelected: selectWorkspace`，第三参 `{slots:{views:EmbeddedChatView}}`。
- `selectWorkspace`：[lib/client.js:2796–2805](../../../lib/client.js#L2796-L2805) 真实转发 `hostUiWorkspace.openWorkspace(workspaceId, adopt)`，既转 Promise 也捕获同步异常，**不是空实现或吞异常占位**。`adopt`（`WorkspaceSessionAdopter`）与 `openWorkspace` 第二个参数 `beforeOpen` 签名同形；0.3 的 [navigation.ts:313–338](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-workspace/src/client/navigation.ts#L313-L338) 会连接/复用该工作区的空白会话、再 `replaceMain(..., 'reveal', beforeOpen)`。
- `hostUiWorkspace` 来源：[lib/client.js:2842](../../../lib/client.js#L2842) 优先 `ctx.get('uiWorkspace')`，回退 `ctx.uiWorkspace`；[lib/client.js:2884](../../../lib/client.js#L2884) 把 `uiWorkspace` 加入 `inject`。[navigation.ts:157–162,208](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-workspace/src/client/navigation.ts#L157-L208) 确认这是 `UiWorkspaceService` 提供的真实 Cordis 服务，不是猜测的名字。实际点击探针已调用到它（结果见 2.3），所以不是“传了但永远走不到”的死路径。
- 实跑覆盖了 `openWorkspace` 的真实成功路径：点工作区后主面板确实显示新的 `variant:"main"` 会话，console/exception 为空。失败路径（宿主创建会话被拒等）本次未制造，无证据可下结论；代码层面 `openWorkspace` 自己会报 toast 并 reject，hero 在 [ConversationContent.tsx:148–153](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/ConversationContent.tsx#L148-L153) 自行 catch 并清掉 pending 状态。注意：`selectWorkspace` 自己的 `Promise.reject(new Error('宿主没有提供…'))` 分支在 `inject` 强制依赖下正常不会到达，而且该分支只有静默 catch，没有用户提示；这不是当前 bug，但说明“依赖缺失”时的体验是静默回退，不要把该分支当作已验证的降级实现。

### 2.2 锁定 chat 的 `slots.views`：**通过，与官方用法一致，不踩局部槽限制**

- 官方嵌入方 [sidebar-chat/index.tsx:231–255](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-subagent/src/client/sidebar-chat/index.tsx#L231-L255) 的 `FixedChatConversationView` 就是“render props 的 `renderSlot('conversation.session',{view:'chat'})`”，并以第三参 `{slots:{views: FixedChatConversationView}}` 调用 `renderFactorySlot('conversation.content', …)`。
- 实现 [lib/client.js:2774–2777](../../../lib/client.js#L2774-L2777) 与 [lib/client.js:2821–2824](../../../lib/client.js#L2821-L2824) 逐项对齐；`views` 确实是 0.3.0 `conversation.content` 声明的局部槽（[slots.ts:397–400](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-conversation/src/client/contract/slots.ts#L397-L400)）。
- 渲染器不是简单地“按名字就过”：[scoped-slots.tsx:867–920](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-renderer/src/client/scoped-slots.tsx#L867-L920) 会核对 factory 声明的 `slots`、给局部组件提供 factory 授权的 `renderSlot`，并在 [scoped-slots.tsx:1069–1073](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-renderer/src/client/scoped-slots.tsx#L1069-L1073) 拒绝未声明的局部槽。这里 `views` 已声明，合法；`EmbeddedChatView` 只调用 `conversation.session`，也是该 factory 的 children。未看到会触犯 `SlotOwnershipError` 的路径；冒烟中也出现了 `data-slot="conversation.session"` 与 `conversation.hero.*`，没有 slot crash 锚点。
- “已锁定 chat”这一点的运行时证据有限：冒烟处于空白 hero，默认视图本来就是 chat，只能从源码证明调用形式一致，不能从本实例证明“当其他视图存在/被选中时仍锁 chat”。这属于合入前可接受的静态证明，M2 应在有消息的会话上补一次运行态确认。

### 2.3 ⚠ 用户可感知行为：hero 选择工作区会**离开 Workbench 面板，reveal 主对话**

这是我在真实 DOM 中确认的行为，不是理论风险：

- 点内嵌 hero 的“默认工作区”按钮 → 菜单出现“默认工作区 / 添加工作区…” → 点“默认工作区”后，`.aipi-wb` 被卸载（`wb:false`），主会话出现（`conversation.content` 的 `variant:"main"`），console/exceptions 均空。
- 链路：`onWorkspaceSelected → uiWorkspace.openWorkspace → replaceMain(..., 'reveal') → ctx.layout.selectPanel(null)`（[navigation.ts:567–598](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-workspace/src/client/navigation.ts#L567-L598)，`if (panel === 'reveal') this.ctx.layout.selectPanel(null)` 在第 598 行）。在官方右侧栏嵌入里，这个语义是 “选工作区并把主会话带出来”；但 Workbench 是 `main` 座位上的一个面板，reveal 主对话等于**切走工作台**，不是只在右侧会话里切换工作区。它和 `EmptyWorkspaceOwnerProps.onPick` 的注释“onWorkspaceSelected: What a Workspace picked in the Hero does in this occurrence”是相符的契约使用方式，但用户会感知为“点工作区选择器，工作台没了”。
- 影响不止视觉切换：[lib/client.js:1137–1156](../../../lib/client.js#L1137-L1156) 的工作台画布自动保存是 900 ms 防抖，组件卸载会走 `clearTimeout` 清理。如果用户刚改完画布、在 900 ms 内点了 hero 工作区，这次改动可能未写入 localStorage 就随面板卸载；返回工作台时恢复的是上一次已保存内容。我**没有做**“编辑后立即点工作区再返回比较”的运行时数据丢失复现，因此不把它升级为已证实的数据丢失；但代码路径显示该风险真实存在。
- 判定：**不阻塞 M1**。PLAN A3 的硬要求是“传入真实可用处理函数，不允许空实现”，这一条已满足，且实现方式是 DSH 0.3 官方嵌入同一路径，不是伪造；PLAN 并没有要求“选工作区必须留在 workbench 内”。但这是**必须以已知行为记录的用户可感知缺陷候选**：不能把它写成“hero 工作区选择已在工作台内可用”。M2 首轮应复现“画布有未落盘改动时点工作区”的后果（以及仅切换时视图丢失是否符合预期），再决定是接受、加提示/确认，还是采用不改主选择的嵌入方案。若甲方把“工作台内选工作区必须留在工作台”当作必须体验，那么它升级为 M2 的必修项，但不改变我给出的 M1 PASS（不是本轮契约错误）。

### 2.4 `inject` 增加 `uiWorkspace` 的兼容性与失败模式

- 成功路径已在隔离 0.3.0-rc.2 实测：导轨出现、面板和 hero 渲染、工作区回调可调用。
- 失败模式：`inject` 是**强制依赖**。若组合缺 `uiWorkspace`（例如只装了会话 UI、没装 workspace 导航），整个 client plugin 不会 apply，导轨/工作台整体消失，而不是仅让 hero 选择器降级。PLAN 的 0.3.0-rc.2 桌面基线带 workspace，因此这是可接受的基线假设；若未来要支持精简组合，应改为可选依赖/功能探测，而不是无提示地整插件不激活。没有证据表明目标 0.3.0-rc.2 桌面缺这个服务（[navigation.ts:208](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-workspace/src/client/navigation.ts#L208) `super(ctx,'uiWorkspace')`，且 0.3 官方 subagent 也直接 `ctx.uiWorkspace.openWorkspace`）。
- **对旧 Web 0.1.7**：我静态检查了旧安装。旧版也导出 `uiWorkspace`（旧 `dsh-client-ui-workspace/lib/client.js` 的 770 行）并实现同形 `openWorkspace(workspaceId, beforeOpen)`（822 行）；旧的 `conversation.content` factory 也声明 `slots.views`（旧 `dsh-client-ui-conversation/lib/client.js` 18107–18110 行），旧的官方 subagent 也用 `FixedChatConversationView` + `slots.views`（旧 `dsh-client-ui-subagent/lib/client.js` 771–786 行）。新增的 `onWorkspaceSelected` 是旧内容组件未声明的额外输入，旧实现按自身旧契约渲染，不应当作旧必填项；是否会被旧实现意外透传到 DOM，我未跑旧宿主验证。结论：**没有找到“必定打断旧 Web”的静态证据**；旧版本被 `engines.dsh` 有意排除在承诺范围之外，旧 `web` profile 的运行时回归未做，不要对外宣称旧 Web 已复测通过。
- 项目为兼容 0.3 收紧 `engines.dsh` 是正确的取舍；如果产品上仍要维持旧 Web 用户，需要另开兼容任务并实际跑 0.1.7，而不是把本轮 PASS 当作已保证。

### 2.5 `hasTurns` 的 DOM MutationObserver：**在 0.3.0-rc.2 上仍能工作，但仍是内部 DOM 启发式，应记录并限制**

- 现状：[lib/client.js:2782–2795](../../../lib/client.js#L2782-L2795) 观察 `[data-slot="conversation.session"] > *`，用它决定传 `phase:'hero'/'active'` 与 `hero`。
- 0.3 依据：[DefaultConversationViews.tsx:34–46](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/DefaultConversationViews.tsx#L34-L46) 在 `session.blank && conversationPhase(...) === 'blank'` 时 `return null`，否则渲染一个 `div.viewArea` 子节点。渲染器 [scoped-slots.tsx:1437–1493](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-renderer/src/client/scoped-slots.tsx#L1437-L1493) 的 `data-slot="conversation.session"` 锚点是 `display:contents` 的 div，成功的 entry 不额外包一层 DOM。两者组合意味着“空白会话 ⇒ 该锚点没有子元素；有内容 ⇒ 有 `.viewArea` 子元素”，所以这个判断在当前版本**语义上没有立刻失效**。
- 补充探针中，空白 hero 时 `[data-slot="conversation.session"]` 的 `children.length === 0`、`data-content-phase:"hero"`、`data-conversation-variant:"embedded"`；这与源码返回 null 一致。因而不能以“0.3 的 slot 包装总是有子节点”来否定它。
- 局限：
  1. 它依赖的是 DSH 的内部渲染 DOM 与 `data-slot` 锚点，不是插件可用的公共稳定 API（`data-slot` 的注释只是给宿主动态样式用的可寻址 seam）。DSH 未来调整包装、换渲染器或改空白判定，就会失效。
  2. 它丢掉了真实会话的 `phase`/`settling` 语义：在加载中、切换历史会话的首帧，Workbench 仍可能先传 `hero:true`，出现欢迎屏/工作区行与已有 transcript 同屏的一帧闪烁（这是旧逻辑既有的同类风险，不是 0.3 新增；我未实测到可见闪烁帧）。
  3. 我只验证了 **blank hero**。有消息的 active、保存后重开非空会话、发第一条消息后 blank→active、不同会话切换后 active→hero 都**没有在本轮隔离实例上实跑**（该实例没有可用账号/模型，无法发消息）。源码推断应能翻转，但不能替代回归结论。
- 判定：**不阻塞 M1**；0.3.0-rc.2 的 static + 空白态证据支持“暂时仍合理”。但必须在适配记录里写明“依赖内部 DOM、只验证了 hero 态”；M2 真实桌面测试要专门过一遍空会话→发送首条→重开历史会话，并在失败时改用标准 session/conversation 状态而非继续加 DOM 选择器。不要把它当作长期稳定契约。

---

## 3. 打包与元数据

### 3.1 `files` / 版本 / engines：**通过**

- [package.json:15–29](../../../package.json#L15-L29) 确实把 `assets/plugins/builtin.json` 列入并实际打包；宿主运行时读取该路径的代码在 [index.js:126,161–166](../../../index.js#L126-L166)，`npm pack --dry-run` 实证在包内，M1 修复了“打包后内置 9 插件丢失”的真实问题。[package.json:3](../../../package.json#L3) 已升至 `0.0.2`。
- `files` 也包含 `lib`（覆盖 `lib/client.js`）、`index.js`、`cordis.patch.yml`、`README.md`、`LICENSE`、icon、两种 locale、两份详情文档及图片；`npm pack` 的 14 项与之吻合。`serialport` 仍是 optionalDependency（[package.json:67–69](../../../package.json#L67-L69)），不影响 JSON 清单。
- [package.json:30–32](../../../package.json#L30-L32) `engines.dsh: "^0.3.0-rc.2"` 符合 [dsh-version.md:5–11](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/references/dsh-version.md#L5-L11)：它接受 `0.3.0-rc.2`、`0.3.0`、`0.3.x`，拒绝 `0.3.0` 以下（含旧 `0.1.7-rc.2`）与 `0.4.0`。我未调用 DSH 运行时的兼容评估器本身，只按源码规则核对；冒烟证明 0.3.0-rc.2 可加载。
- 未从实际 npm registry / `pnpm add <tarball>` 干净 profile 安装；M3 才要求干净环境安装。M1 的 `npm pack --dry-run` 清单证据充分。

### 3.2 可见的元数据遗漏（非运行阻塞，多为既有债务）

- **模板出现在包里，但解释它的文档不在包里**：M1 主动列入了 [assets/templates/aipi-plugin/aipi-plugin.json](../../../assets/templates/aipi-plugin/aipi-plugin.json)（[package.json:22](../../../package.json#L22)），但被包的 [README.md:250](../../../README.md#L250) 仍链接到 `docs/PLUGIN-AUTHORING.md`，该文件既不在 `files`，也不在 `npm pack` 清单。结果是打包用户 README 断链，且能见到模板却找不到说明。`docs/PLUGIN-AUTHORING.md` 是面向插件共创者的说明而非运行必需文件，因此不阻塞 M1/M2 运行；**M3 文档收口时应二选一**：把 `docs/PLUGIN-AUTHORING.md` 加进包（并核对其中引用 `assets/templates`/截图等资源），或从包的 README 移除该链接并删除模板的 `files` 条目。不要把“模板已经进包”当作“模板文档链路已经完整”。
- `assets/design-reference.html`、`assets/preview.spec.mjs`、`scripts/make-preview.mjs`、`scripts/report-shots.mjs` 不在包内：我未发现 `index.js`/`lib/client.js` 运行时读取它们（在 index.js 的对 `templates|design-reference|preview.spec` 检索无运行时命中；运行时仅直接读 `assets/plugins/builtin.json`）。它们属开发/预览资料，排除是合理的；但 README 的仓库结构/开发命令提到 `scripts/make-preview.mjs`（[README.md:201](../../../README.md#L201)），打包 README 的开发者可能找不到脚本；M3 改 README 时一并处理。`docs/PLUGIN-AUTHORING.md` 未被 [package.json:15–29](../../../package.json#L15-L29) 覆盖是确实存在的“文档引用会被缺失”，不是运行时缺陷。
- [README.md](../../../README.md) 与 [docs/PUBLISH.md](../../../docs/PUBLISH.md) 仍有旧版本号/旧 `0.1.7-rc.2` 引擎/旧“必须 fork”类说法与旧打包体积；PLAN 把这部分明确放到 M3（[PLAN.md:94–111](../PLAN.md#L94-L111)）。M1 PASS 不等于这些文档已收口，M3 不能漏。
- [package.json:4](../../../package.json#L4) 顶层 description 仍写“把硬件插件拖进画布连线，生成逻辑并下发到底板”，没有像 locale 那样声明连接/下发 UI 是演示。locale 存在时 Plugin Manager 用 locale，但 npm registry 卡片/README 首屏仍会读到顶层 description；建议 M2/M3 对齐成有同样免责声明的措辞，避免把 UI 演示当作真实下发。这是文案债务的延续，不阻塞本轮。

### 3.3 locale / icon / DETAIL：**通过宿主规范核对；存在预览素材的诚实性与本地化问题（非阻塞）**

- [package.json:7–14](../../../package.json#L7-L14) 导出 `./locale/*.json` → `./locale/*.json`、`./icon` → `./icon.svg`，路径拼写与 [host-plugin.md:33–56](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/references/host-plugin.md#L33-L56) 的样例一致。`readPluginMeta` 会通过导出的 locale 资源枚举语言、通过 `./icon` 读 base64；这些导出缺一不可，现在都有。
- [locale/en.json:2–6](../../../locale/en.json#L2-L6) / [locale/zh.json:2–6](../../../locale/zh.json#L2-L6)：`meta.title`、`meta.description`、`meta.detail` 三个字段齐全；英文详情路径 `docs/DETAIL.md`、中文 `docs/DETAIL.zh.md` 分别在各自 locale 指向正确文件。两种描述都点名左侧导轨入口、画布/规则/保存、AI 工具可读写画布；**都明确写了连接设备/下发是演示、可执行逻辑文件输出尚未实现**，没有把 PLAN 非目标（逻辑执行文件/编译器/运行文件）说成已交付。英文 “sentence case” 标题用了正确名词，`Ai-Thinker`、`AiPi` 品牌写法一致。核心描述与 PLAN 对当前功能的定位相符。
- 详情文档符合“一行图片 + 有意义 alt”的约定（[docs/DETAIL.md:1](../../../docs/DETAIL.md#L1)、[docs/DETAIL.zh.md:1](../../../docs/DETAIL.zh.md#L1)）；两者各只引用同目录 `desktop-preview.png`，该图已在包内，134,485 B < 5 MiB（也 < 1 MiB 建议值）。icon 为 395 B 的 SVG、36×36 viewBox、小于 256 KiB，文件结构合法；`readPluginMeta` 的 icon 校验是格式+大小+归属，不是内容语义验证，我没有在真实插件管理页目视验证渲染（见残余风险）。
- ⚠ **预览图/alt 的“桌面端”表述超出已验证事实**：`docs/desktop-preview.png` 的 SHA-256 与 `%TEMP%\aipi-dsh-compat\12-after-rail.png`（`smoke3.mjs` 在隔离 Web 实例上产出的“点完导轨”截图）逐字节相同：`B02FA93C…4B730`。它不是 DSH Electron 桌面窗口的截图；本轮 M2 尚未实装桌面。alt 却写 “open in the DSH desktop surface” / “在 DSH 桌面端打开的小安派工作台”。建议改成不声称桌面实装的事实性描述（例如“在 DSH 0.3.0-rc.2 界面中的工作台（隔离浏览器冒烟）”，最终桌面截图可在 M2 后替换），绝不能用这张图作为桌面实装验收证据。这是**非阻塞的表述问题**，但应尽快改，避免对外误导。
- ⚠ **预览图本地化/观感**：同一张中文界面截图同时被英文和中文详情引用，而 [plugin-details.md:19](E:/Soft/deepseek-harness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/references/plugin-details.md#L19) 明确说预览带本地化内容时应给英文/用户语言各一份；英文用户看到的是中文截图。更明显的是图里中央仍叠着“开始使用 / 登录 DeepSeek 账号，或添加 API Key”的首次运行弹窗，遮住画布，且右侧 panel 在 1600 px 下被截断。它不影响加载，但**不适合作为插件详情首图**：M2 或 M3 应在真实桌面窗口重拍无弹窗的干净图，并给英文版一份英文界面截图（或改文字无关图）。同样非阻塞。

### 3.4 验证范围（本轮**不能**声称的）

- 没做：真实 Electron 桌面窗口安装、desktop profile 启用、真实账号发消息与回复、桌面内 `workbench_*` 工具发现/调用、桌面窗口 `.aipi` File System Access 保存/打开、串口驱动实际状态、插件管理 UI 中英双语标题/描述/详情图渲染与诊断检查（源码已静态对上，渲染态未看）。
- 已做/可声称：**隔离的 DSH 0.3.0-rc.2 兼容 Web 运行时**加载、包清单/引擎/导出/metadata 文件静态核对、headless Chrome 导轨→面板→内嵌 hero 渲染 + 真实英雄工作区回调路径、check 脚本通过。
- 结论表述建议统一为：“M1 已通过隔离 0.3.0-rc.2 Web 冒烟与静态元数据检查；桌面端实装与端到端仍待 M2。” 不要把 3197 的截图写成桌面窗口，也不要写“桌面端已验证可安装”。

---

## 4. `scripts/check.mjs` 质量

### 4.1 明确的问题（都不阻塞当前 PASS，但建议在 M2 前顺手修）

1. **engines 断言存在条件恒真（漏测）**：[scripts/check.mjs:175](../../../scripts/check.mjs#L175) 是 `if (pkg.engines && pkg.engines.dsh !== '^0.3.0-rc.2') fail(...)`。如果 `engines` 整个字段被删除，前半为假 → 不 fail；如果 `engines` 被改成 `{}`（`dsh` undefined）→ undefined !== pin → fail。所以它只漏掉“缺失整个 engines”这一类回归，但这是现实存在的错误方式。PLAN 要求“真正能失败的断言”，应改成 `if (!pkg.engines || pkg.engines.dsh !== '^0.3.0-rc.2') fail(...)`，并最好先判定 `typeof pkg.engines.dsh === 'string'`。**这是当前脚本最实在的缺陷**，但包内实际字段是对的，且不影响运行时，所以我没有把它升为阻塞。
2. **精确字符串 pin 过死**：[scripts/check.mjs:175](../../../scripts/check.mjs#L175) 要求范围必须逐字等于 `^0.3.0-rc.2`。当前与 PLAN 对齐是好的，但如果未来实测后扩成 `^0.3.0`/`>=0.3.0-rc.2 <0.4.0`，或换等价写法，测试会无理报红。这不是“现在错误”，是维护摩擦。可接受为本轮刻意锁定；建议改成“评估当前 0.3.0-rc.2 通过 + 范围覆盖预期版本”，而不是字面 pin。
3. **两处源码子串断言过死且可以“假绿”**：[scripts/check.mjs:204–205](../../../scripts/check.mjs#L204-L205) 的 `src.includes('onWorkspaceSelected: selectWorkspace')`、`src.includes('slots: { views: EmbeddedChatView }')`。当前它们确实能因为该字段缺失而失败，不是纯恒真；但换空格式、重命名变量/内联写法、Prettier 重排空格就会误报；反过来保留一行注释里的字样或字符串常量也能让 prop 实际被删后仍通过。更根本的是它只检查源码字面量，不验证传入的是**函数**、确实会在 hero 回调时转发给 `openWorkspace`。我会把这当作“冒烟前的粗线拦截”可接受，但 M2 应把它升级为行为断言：至少导出一个小的 `buildChatProps`/回调装配 helper 在 stub renderFactorySlot 下检查入参类型与行为；或者用真实 slot 渲染测试/隔离运行时代码调用路径（我本次的探针已证明真实路径通，但脚本没有覆盖）。
4. **清单检查是静态 `files.includes` 白名单，会与真实打包漂移**：[scripts/check.mjs:176–185](../../../scripts/check.mjs#L176-L185) 只对 8 个新增文件同时要求“files 含此精确字符串 + 磁盘存在”，并不验证 `index.js`/`lib/client.js`/`cordis.patch.yml` 仍在 `files`，也不验证 `DETAIL.md` 引用的 PNG 一定被打进去、不验证 `exports` 指向的文件可 `require.resolve`。若以后删掉 `lib` 项或换目录写法，脚本仍可能绿。建议最终以 `npm pack --dry-run --json` 结果为准（或额外断言核心运行项 + 解析详情图片引用），当前 `npm pack` 人工输出是好证据，但它不是门禁。
5. **小瑕疵**：[scripts/check.mjs:187](../../../scripts/check.mjs#L187) `builtin.length < 9` 允许 >9，却在报错信息说“不是预期的 9 条”；可接受为前瞻（允许加插件），但会使“内置插件意外重复为 10”不被抓到。`scripts/check.mjs:198–203` 只检英文 DETAIL 是否单行图片，未按同样标准检 `DETAIL.zh.md`；PNG 只要求存在，不校验是有效可解码图像/大小。均为小改进项。
6. `check` 新 `ctx.get` stub（[scripts/check.mjs:69–75](../../../scripts/check.mjs#L69-L75)）和 `inject` 断言确保注册可跑，但 stub 的 `openWorkspace` 永远不会被调用（`apply` 只注册 main 组件，不执行 hero），所以它**不能**证明工作区回调可用；这一点由我的交互探针补证。脚本文档开头也仍然只声明是“静态装配检查、不做渲染断言”（[scripts/check.mjs:1–11](../../../scripts/check.mjs#L1-L11)），新增的字面量断言不应被后来者误读为运行态契约测试；建议在注释/命名中区分 `assembly` 与 `behaviour`。

### 4.2 不是问题、无需改的点

- `existsSync` 导入和 `root=join(here,'..')` 路径计算正确，脚本在仓库根/相对目录运行都定位正常。
- 直接 `JSON.parse` 抛异常会作为堆栈失败，不会假绿；`fail()` 走 `process.exit(1)`。
- 断言 `mod.inject.indexOf('uiWorkspace') < 0` 能失败（`inject` 已先验证数组），当前正确。
- 我对 `npm pack --dry-run`、`node --check`、`node scripts/check.mjs` 的实际运行结果均为通过，没有改脚本/实现。

---

## 5. 范围、旧基线回归与风险

- **范围**：符合 PLAN 非目标——没有改 DSH/Electron 包，没有改画布组件、规则模型或编译逻辑，没有实现逻辑执行文件；`lib/client.js` 的实质代码 diff 只在 ChatPane 和 apply 的依赖/服务接线。新文件均为适配元数据/文档/截图。未发现越权修改。
- **本地测试污染**：只用了 `%TEMP%\aipi-dsh-compat` 隔离 profile、临时 Chrome user-data-dir；未登录/改写用户 `desktop` profile，也没有安装真实桌面插件。报告是与实现分离的本次唯一仓库写入（外加新建本报告目录）。
- **旧 Web 0.1.7**：静态看到 `uiWorkspace`、同形 `openWorkspace`、旧 factory `slots.views`、旧官方 FixedChat 用法都存在，不存在明显“加依赖就全挂”的证据；`engines.dsh` 有意不再承诺旧版。未跑旧宿主，因此旧 web profile 的回归结论是“未见必然破坏，未验证”。
- **新增强制依赖失败模式**：缺 `uiWorkspace` 的组合整插件不激活（无导轨），不会优雅降级；在 0.3 desktop 基线可接受。如果产品需要裁剪/无 workspace 导航的组合，这是已知限制，应写进兼容性文档。
- **M2 是否可开工**：可以。没有发现必须“先修才能进 M2”的代码/契约阻塞。M1 的 PASS 不应被外推为“桌面端可用”或“发送消息/保存/工具已验证”。

---

## 6. 未验证项与残余风险（诚实清单）

1. 真实 Electron 桌面窗口的安装/激活/导轨/面板（M2 B1/B2 全部仍待做）。本报告的 3197 结果一律是隔离 Web 运行时。
2. 真实账号下内嵌会话发送并看到回复；因此 `hasTurns` 的 blank→active、非空会话首帧、历史会话重开、`settling` 相位都没有实跑证据；`view:'chat'` 在非 chat 视图注册/选中时是否仍锁定也未实跑（仅源码形态对齐）。
3. `onWorkspaceSelected` 的失败分支（创建会话被拒/权限失败）与它是否会给用户及时反馈：未制造失败；源码说明官方 `openWorkspace` 会 toast 后 reject，但我的 wrapper 的“缺服务”reject 没有可见提示，而 mandatory inject 又让该分支基本不可达。
4. hero 工作区选择离开 Workbench + 900 ms 自动保存卸载清理的潜在丢改动：已证实会离开面板，未做“改完立即选工作区再返回”的数据丢失复现。
5. 从打好的 tarball 干净安装（M3 C1）、Plugin Manager 详情页双语渲染/图片/图标/诊断/390px 溢出/浅色主题：全部未验证。`readPluginMeta` 的规则是读源码得到的，不是 UI 观测；预览图仍是深色中文、含登录弹窗的 Web 截图。
6. 真实桌面的 `.aipi` 保存/打开（File System Access API / 对话框）、`workbench_*` 工具发现调用、`serialport` optional 依赖行为：未验证（M2 范围）。
7. 旧 Web 0.1.7 运行回归未做；`engines` 收紧后旧 profile 不再在声明支持范围内。
8. `scripts/check.mjs` 的 engines 缺失漏测、字面量断言误报/假绿、清单静态白名单漂移：是测试质量风险，不是已发生的运行时故障。

---

## 7. 对 M2 的前置建议（按优先级）

1. **先把已知行为写进 M2 首轮验收**：在“真实桌面窗口”首轮手工点一次内嵌 hero 的工作区选择，记录它会 reveal 主对话并卸载 Workbench。随后复现：画布刚改（<900 ms）点工作区 → 返回 Workbench，是否恢复到了旧版本。若确认会丢未落盘改动，这是一个用户可感知缺陷，应在 M2 修复（至少卸载前 flush 自动保存；产品上则决定是否改为提示/阻止或留在面板）。不要把这个行为留在“意外”里，也不要在 M2 前声称 hero 工作区在面板内完成切换。
2. **用真实桌面实例补 `hasTurns` 全相位回归**：空会话 hero → 发送第一条（或可用的测试消息）→ active 转录出现且欢迎屏消失；打开已有消息的会话；刷新/重进面板；切换到其他会话。若 DOM 启发式不稳定，改用标准 session/conversation 状态而不是追加 DOM 选择器。把“依赖内部 `[data-slot="conversation.session"] > *`，不是公共稳定 API”写进适配记录/已知风险。
3. **在真实桌面确认 chat 锁定的运行态证据**：有消息且存在其他 conversation view 的情况下，右侧内嵌仍显示 chat；如果无法触发其他视图，至少记录“源码与官方用法一致、运行态未复现”，不要写成已实测锁定。
4. **替换详情首图并修正文案**：在 M2 拿到真实桌面窗口的无弹窗、无截断截图后再换 `docs/desktop-preview.png`；给英文详情配英文截图（或使用无文字图）。现在先去掉 alt 中“DSH desktop surface / 在 DSH 桌面端打开”的既成事实表述，或明确标“隔离浏览器冒烟截图”。不要用当前与 `12-after-rail.png` 同哈希的图作桌面实装证据。
5. **顺手修检查脚本**：把 [scripts/check.mjs:175](../../../scripts/check.mjs#L175) 改成 engines 缺失必失败；把两条 `src.includes` 换成行为/结构级断言或至少 AST/导出 helper 断言；考虑用 `npm pack --dry-run --json` 或补核心运行时项来验证真实发货清单，并给中文 DETAIL/预览图引用加校验。这些可作为 M2 的第一笔小修，不必阻塞 M1 起点。
6. **M2/M3 文档收口**：M3 处理 README/PUBLISH 旧版本/旧基线说法；在打包进 `docs/PLUGIN-AUTHORING.md` 与移除包内 README 链接之间二选一，别留断链。若要对外支持旧 Web 0.1.7，需要明确是否放弃 `engines` 收紧并跑旧宿主回归；否则在发布说明里明确仅支持 0.3.x 范围。
7. **保留证据链**：M2 测试记录应同时包括 `git diff` 基线、`npm pack` 清单、隔离 Web 冒烟与真实桌面截图的明确标签。本报告的 PASS 不能引用为桌面端验收已通过。

---

## 8. 最终判定记录

| 关卡 | 结果 |
|---|---|
| 统一通关：Reviewer | **PASS**（无阻塞项；建议项见第 4、6、7 节） |
| M1 A1–A2（隔离路由/渲染/console） | 我在重跑 `smoke3` 中独立看到通过（不含路由 200 的精确响应，派单与原记录称通过；我未另行抓响应体） |
| M1 A3（hero 回调、chat 锁定） | 回调真实可用并经真实点击验证；chat 锁定静态与官方一致、非空白运行态待 M2 补证；见 2.1–2.2 |
| M1 A4（打包清单） | `npm pack --dry-run --json` 实际 14 项，含全部要求，通过 |
| M1 A5（engines） | 源码规则核对通过；未调用运行时评估器本体，见 3.1 |
| M1 A6（check / syntax） | 实跑通过；检查脚本有非阻塞质量缺口，见第 4 节 |
| M1 A7（范围审） | 通过；无越权、无空实现、无残留旧契约缺失；`docs/preview.html` 未计为本次缺陷 |
| 是否必须修才能进 M2 | **否** |

**一句话结论：PASS；M1 的核心契约修补与元数据修复可以进入 M2，但不能把隔离 Web 冒烟当作真实桌面实装已验证，且应把“hero 选工作区会切走 Workbench”与“hasTurns 依赖内部 DOM”登记为已知行为/残余风险。**

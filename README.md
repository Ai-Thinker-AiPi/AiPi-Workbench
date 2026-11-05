# 小安派工作台 · AiPi Workbench

安信可「小安派」工作台，以 **DSH 插件**形态提供：装进 DeepSeek Harness 桌面端后，左侧导轨多一个入口「小安派工作台」，点开占满主区域。

> AiPi = 小安派，安信可的开源硬件品牌线。包名 / loader id / bundle id 统一为 `aipi-workbench`。

## 它长什么样

```
┌ 硬件插件库 ┬──── 工作区 ────┬ 属性 ┬── AI 对话 ──┐
│ 主机 · 底座 │ 预览 | 代码     │ 作者 │            │
│ 分类筛选    │ 连接 支持 下发  │ 购买 │  DSH 原生   │
│ 卡片×8      │   可拖拽画布    │ 能力 │  会话（真） │
└────────────┴────────────────┴──────┴────────────┘
```

- **左栏**：主机（AiPi-NodeMCU-Hub）单独置顶，下面按分类（传感器 / 控制类 / 电机类 / AI语音）排列硬件插件，每张卡是「预览图 + 底部名字」。
- **中间**：顶部左边「预览 | 代码」切换，右边「连接设备 / 支持 / 下发到设备」；下面是画布。其中「连接设备 / 下发到设备」目前是**演示动画**（写死的枚举与进度），真实下发走 Agent 工具 workbench_push（见下文「Agent 通道」），两者不要混淆。
- **画布的模型**：主机（AiPi-NodeMCU-Hub）是底座，有 **6 路双向 UART**；插件不是彼此连线，而是**插到主机的某一路 UART 上**。插件拖进画布会自动占用最小空闲通道（1→6），插件自带一左一右两个 Type-C 口（双向），从任一个口拖到主机的 Type-C 口即可指定通道；6 路占满后拒绝再接并提示。
- **右栏（属性）**：选中节点后显示作者、能力、可下发参数、价格与购买方式；**没选中时整列收起**，宽度让给对话。
- **最右（对话）**：内嵌 **DSH 的真实会话**，默认 604px，左侧分隔条可拖拽调整宽度。

## 最右那条对话是真的

DSH 的中心面板（`main`）同一时刻只能显示一个面板，聊天占的是保留键 `conversation`，我们占 `aipi-wb`。
插件**不能**把别人的插槽渲染进自己的面板（会抛 `SlotOwnershipError`），所以聊天框不是仿的、也不是塞 iframe。

实现方式是渲染 DSH 的**工厂槽** `conversation.content`——`client-ui-subagent` 就是这么把会话挂进侧栏标签页的：

```js
props.renderFactorySlot('conversation.content', { variant: 'embedded', phase: 'active', hero: false })
```

前提是宿主把 `renderFactorySlot` 传给 `main` 座位的组件。**没给就在面板上如实显示**（列出当前可用的 props），不静默失败。

## 目录结构

```
AiPi-Workbench/
├─ index.js            宿主半边（Host）：目前只做装配日志，预留串口/校验/下发
├─ lib/client.js       浏览器半边（Client）：整块工作台界面，手写 bundle，无构建
├─ cordis.patch.yml    bundle patch：往 profile 里插一条 loader 行
├─ package.json        dsh.bundle / dsh.client 声明
├─ scripts/check.mjs   静态装配检查（npm run check）
└─ assets/             设计参考稿（design-reference.html）
```

## 怎么装进 DSH

插件是标准的三件套：`package.json` 的 `dsh.bundle.patch` + `dsh.client`、一条 `cordis.patch.yml` 插入行、一个能被模块加载器接住的 `lib/client.js`。

**装到哪个 profile**：`desktop`（Electron 桌面端）这名字由 Electron 把持，CLI 明确拒绝对它做插件管理。所以本地联调一律用 `web` profile，装好后用 `dsh web` 打开验证；要进桌面端，走「自有 fork 在构建期打包」这条路（见项目文档《上位机软件》§2.2）。

```sh
# 1) 本地连到 web profile（pnpm 转发）
dsh plugin --profile web add "D:\Users\Seahi\Desktop\项目文档\下一代开源硬件\AiPi-Workbench"

# 2) 把包名加进 profile 的 bundles
#    %DSH_HOME%\profiles\web\package.json → dsh.profile.bundles 里加 "aipi-workbench"

# 3) 起 web
dsh web
```

## 工程文件（`.aipi`）

工具条左侧：**新建 / 打开 / 保存**，快捷键 `Ctrl+N` / `Ctrl+O` / `Ctrl+S`（`Ctrl+Shift+S` 另存为）。

工程就是一份 JSON（`format: aipi-workbench-project`, `version: 1`）：

```json
{ "meta": { "name": "自动迎宾装置" },
  "nodes": [{ "pluginId": "axk-radar", "x": 22, "y": 62, "rot": 0, "uart": 1, "side": "right" }],
  "view": { "mode": "preview", "leftWidth": 232, "chatWidth": 404 },
  "device": { "connected": false } }
```

连线**不单独存**——由每个插件的 `uart`（占用主机第几路）和 `side`（从哪个 Type-C 口出线）推导，避免两处真值打架。

**自动保存**：改动后 900ms 落盘。有文件句柄（走过一次「保存」）就写回原文件；没有句柄则写 `localStorage`，下次打开自动恢复并提示。

## 多语言

界面语言**跟随 DSH**：读 `<html lang>`（DSH 切语言时会改它），用 `MutationObserver` 监听变化实时重渲染。

- 词表在 `lib/client.js` 的 `STRINGS`（`zh` / `en`），`t('key', {n})` 取词
- 插件目录自带英文名（`nameEn` / `descEn` / `catEn` / `authorEn`），`pl(p)` 按语言取
- 目前覆盖：工具条、插件库与分类、画布节点/主机接口文案、属性面板、主要提示与 toast；
  校验清单和少数长提示仍是中文，后续补

## 开发

客户端 `lib/client.js` 是**手写 bundle**：没有 `import`/`export`、没有 JSX、没有构建步骤。整份文件包在

```js
window.__ModuleLoader__.load({ id: 'aipi-workbench', factory: (require) => { ... } })
```

里，只能用 `require('react')`。改完存盘，配合宿主的客户端插件 HMR 可以直接刷新面板；没有 HMR 就刷新页面。

装配自检（不启动 DSH 也能跑）：

```sh
npm run check   # 校验 bundle id、apply/inject、两个座位、导轨名、disposer 释放
```

生成单文件预览页（不启动 DSH 也能看界面）：

```sh
# 用 DSH 的 preview 工具，或手工：
# preview gen(plugin=<本目录>) → assets/preview.html
```

## 现在做到哪一步（诚实版）

**真的能用**：拖拽加节点、插件按 6 路 UART 插到主机（自动分配 / 拖拽换通道 / 超额拒绝）、选中与属性面板、**点插件栏卡片也在右侧看属性**、**选中节点按空格旋转 90°（文字始终正向）**、预览/代码切换、静态校验 8 条、模拟设备连接与下发进度、内嵌真实会话。

**还是假的**：
- 工具栏的「连接设备 / 下发到设备」**是模拟**（浏览器拿不到 COM 口）；真实串口能力在宿主半边，通过 workbench_serial_* / workbench_push 提供；
- 能力清单是内置目录（能力名与 `06_工程资产/v0/data/registry.json` 同源），**没有真正枚举底板插件**；
- 代码页的 DSL 是由画布关系即时拼的骨架，**不是真正的编译器输出**；
- 除主机与雷达/灯/语音外的 5 个插件是占位条目，作者与价格均为示例。

这些都要等宿主半边接上串口、注册表、校验与仿真之后才有意义——不要在演示里说成已完成。

## 许可

MIT

## Agent 通道（让 DSH 直接操作工作台）

宿主半边 `index.js` 把工作台暴露成工具，浏览器半边 `lib/client.js` 轮询执行：

```
Agent ──tool──▶ index.js ──队列──▶ GET /aipi-workbench/agent/poll
                     ▲                        │
                     └── POST /result ◀── 执行（React 状态）──┘
```

| 工具 | 作用 |
|---|---|
| `workbench_state` | 读画布：主机与插件、每路 UART 占用、规则、插件目录（可用 id + 事件/参数） |
| `workbench_add_plugin` | 放一个插件到画布（自动找空闲 UART） |
| `workbench_remove_plugin` | 移除插件并释放通道 |
| `workbench_set_rules` | 整体替换逻辑规则（`uart/event/then[{uart,action,args}]`） |

约束与坑：

- **面板没打开时命令没人执行**：工具会等 12s 然后返回「工作台没有响应」，不会假装成功。
- **只能有一个实例轮询**：工作台可能被挂载多份（侧栏预览 / 主画布），多个轮询者会把命令随机分到不同的状态副本（实测 `nodes` 在 3/4 之间跳）。现在只有可见实例能拿到通道（`window.__aipiAgentOwner`）。
- 工具输出统一是 `{ summary, json }`：DSH 要求每个工具声明 `output.schema + render`，所以结构化数据放在 `json` 字符串里。
- `/agent/dev` 是本机自测入口，和工具走同一条队列，方便用脚本验证整条链路。

### 工具清单（13 个）

| 工具 | 作用 |
| --- | --- |
| workbench_state | 读画布：主机与插件、每路 UART、规则、插件目录（可用 id + 事件/参数） |
| workbench_add_plugin | 放一个插件到画布（自动找空闲 UART） |
| workbench_remove_plugin | 移除插件并释放通道 |
| workbench_set_rules | 整体替换逻辑规则 |
| workbench_validate | 静态校验，返回 passed 与 issues |
| workbench_compile | 编译成下发 DSL（channels + rules）并返回摘要 |
| workbench_simulate | 只读仿真，返回按时间排序的执行步骤 |
| workbench_save_project | 导出 .aipi 并写到宿主磁盘 |
| workbench_open_project | 从宿主磁盘读 .aipi 并载入工作台 |

一条最小闭环（Agent 视角）：

1. workbench_state 看画布与目录
2. workbench_add_plugin 摆上雷达与灯
3. workbench_set_rules 写规则
4. workbench_validate 校验通过
5. workbench_compile 拿 DSL
6. workbench_save_project 存盘

### 串口服务

宿主侧用 `serialport`（`optionalDependencies`，装不上插件照常启动）提供四个工具：

| 工具 | 作用 |
| --- | --- |
| workbench_serial_ports | 枚举 COM 口 |
| workbench_push | 编译 → 打 AIPI 帧 → 写串口 → 读回 self-test；`dry:true` 只打包 |
| workbench_serial_read | 打开串口读 N 毫秒日志 |
| workbench_serial_close | 关闭连接 |

帧格式（`export function frameDsl` 可直接单测）：

```
'AIPI' | ver(1) | type(1=DSL) | len(u32 LE) | payload(UTF-8 JSON) | checksum(u16 LE = 字节和)
```

自测：`node scripts/check.mjs` 里有打包/解包往返断言（magic、长度、payload、校验和、总长）。

## 单文件界面预览

不想装宿主、只想看界面时，可以生成一个**自包含的 HTML**（内联 React 与插件代码，双击即开、离线可用）：

```powershell
node scripts/make-preview.mjs            # 产物：docs/preview.html
```

- 首次使用需准备 React 18 的 UMD 两份文件（`react.js` / `react-dom.js`），脚本会提示放哪里
- 预览页复用真实 `lib/client.js`，只是把宿主面（`__ModuleLoader__` / `require('react')` / `ctx.slots`）mock 掉
- 会话区是静态占位（真实环境里是 DSH 原生会话），并补了一套与深色 DSH 等价的主题变量
- 页面顶部有错误面板：渲染失败会直接显示原因，不会白屏

## 硬件插件注册机制

硬件插件不再写死在界面代码里：目录来自**宿主侧的注册表**，界面只负责读取与展示。

### 清单格式（`aipi-plugin.json`）

```json
{
  "schema": 1,
  "id": "my-sensor",
  "name": "光照传感器",
  "nameEn": "Light sensor",
  "version": "0.3.0",
  "category": "传感器",
  "icon": "temp",
  "iconSvg": "<svg…>",
  "npmName": "aipi-plugin-my-sensor",
  "description": "…",
  "capability": {
    "cap": "sensor.read_lux",
    "type": "sensor",
    "events": ["lux_change"],
    "params": []
  }
}
```

字段说明：`id` 唯一且只含字母/数字/点/下划线/短横线；`version` 用于版本检查；`npmName` 可选，填了才能在「检查更新」里查到 npm 上的新版本；`icon` 可用内置图标键，`iconSvg` 可直接给 SVG。

### 存放位置

| 来源 | 路径 |
|---|---|
| 内置 | 随包的 `assets/plugins/builtin.json` |
| 已安装 | `$DSH_HOME/aipi-workbench/plugins/<id>/aipi-plugin.json` |

同 id 时已安装的覆盖内置，方便更新内置插件的数据。

### 注册方式

- **界面**：插件库标题栏的「＋」→ 填名称 / id / 版本 / 分类 / 能力 / 事件 / 参数 / 描述 / 图标 / npm 包名 → 注册；面板里还能看到「已注册 + 版本」列表、检查更新、删除自装插件
插件面向用户共创：写一份清单即可分享，详见 [docs/PLUGIN-AUTHORING.md](docs/PLUGIN-AUTHORING.md)（含字段说明、GitHub 链接与 npm 两种分享方式、模板）。

- **接口**：宿主提供三条路由，供界面与脚本使用
  - `GET  /aipi-workbench/plugins` 列出合并后的插件
  - `POST /aipi-workbench/plugins/install` 传 `{ manifest }` 注册、传 `{ remove: id }` 删除（内置不可删）
  - `GET  /aipi-workbench/plugins/updates` 对声明了 npm 包的插件查最新版本

插件是**纯数据**，注册过程中不执行任何插件代码；读取失败或没有宿主路由时，界面回退到内置目录，保证离线可用。

// 小安派工作台 · AiPi Workbench · 浏览器半边（client half）
//
// 这是一个**手写 bundle**：没有构建步骤、没有 import/export、没有 JSX。
// 页面把它当脚本加载，模块加载器给它一个 require，它只能要 React。
//
// 它贡献两处界面：
//   1. `sidebar.panellist` —— 左侧导轨上的一个入口（图标 + 名字）；
//   2. `main` —— 与入口同 key 的中心区面板，占满 DSH 主区域。
//
// 布局事实（照 dsh-wsl-tool 验证过的写法）：
//   · `sidebar.panellist` 的条目带 `id` / `order` / `label`，图标自己画；
//   · `main` 用同一个 id 作 key，`inject` 回调给它补 props；
//   · 注册返回 disposer，必须在 apply 里交回去，否则热重载后旧面板不释放。

window.__ModuleLoader__.load({
    id: 'aipi-workbench',
    factory: (require) => {
        var module = { exports: {} };
        var exports = module.exports;
        Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

        const React = require('react');
        const h = React.createElement;

        const PANEL_ID = 'aipi-wb';

        // ── 节点尺寸：固定值，连线坐标由它算出来，不依赖 DOM 测量 ──────────
        // 插件节点做成正方形：旋转 90° 后外框footprint 不变，内容不会被框切掉
        const NW = 112;   // 节点宽
        const NH = 112;   // 节点高
        const PORT_Y = NH / 2; // 端口垂直中心

        // 折叠按钮图标（来自用户提供的 折叠.svg，viewBox 1024，用 currentColor 跟主题）
        const PANEL_ICON_PATH = 'M932 872a60 60 0 0 1-60 60l-720 0a60 60 0 0 1-60-60L92 152a60 60 0 0 1 60-60L872 92a60 60 0 0 1 60 60z m-612-12L320 164l-156 0 0 696 156 0z m540 0L860 164 392 164l0 696L860 860z m-373.44-193.44a36 36 0 0 0 50.94 50.88l180-180a36 36 0 0 0 0-50.88l-180-180a36 36 0 0 0-50.94 50.88L641.12 512l-154.56 154.56z';
        const panelIcon = (size) => '<svg viewBox="0 0 1024 1024" width="' + size + '" height="' + size
            + '" fill="currentColor"><path d="' + PANEL_ICON_PATH + '"/></svg>';
        // ── 主机：6 路双向 UART，插件逐个插上去 ────────────────────────────
        // ── 工程文件（.aipi）────────────────────────────────────────
        const PROJECT_FORMAT = 'aipi-workbench-project';
        const PROJECT_VERSION = 1;
        const PROJECT_EXT = '.aipi';
        const AUTOSAVE_KEY = 'aipi-workbench:autosave';
        const HANDLE_DB = 'aipi-workbench';
        const HANDLE_STORE = 'handles';

        // ── 独立 Electron 版（standalone/preload.cjs 暴露 window.aipiDesktop）─────────
        // 独立版的页面 origin 是随机端口，localStorage 会随端口变化；因此草稿改走主进程
        // userData/autosave.aipi（同步 IPC）。DSH 版没有 aipiDesktop，下面全部退回 localStorage。
        const standaloneDesktop = () => (typeof window !== 'undefined' && window.aipiDesktop && window.aipiDesktop.isStandalone === true)
            ? window.aipiDesktop : null;
        const draftRead = () => {
            const d = standaloneDesktop();
            if (d && typeof d.readDraft === 'function') { try { return d.readDraft() || null; } catch (e) { /* fallthrough */ } }
            try { return localStorage.getItem(AUTOSAVE_KEY); } catch (e) { return null; }
        };
        const draftWrite = (text) => {
            const d = standaloneDesktop();
            if (d && typeof d.writeDraft === 'function') { try { if (d.writeDraft(text)) return true; } catch (e) { /* fallthrough */ } }
            try { localStorage.setItem(AUTOSAVE_KEY, text); return true; } catch (e) { return false; }
        };
        const draftClear = () => {
            const d = standaloneDesktop();
            if (d && typeof d.clearDraft === 'function') { try { d.clearDraft(); } catch (e) { /* ignore */ } }
            try { localStorage.removeItem(AUTOSAVE_KEY); } catch (e) { /* ignore */ }
        };
        // dirty 指纹：去掉每次保存都会变的 savedAt，以及 applyProject 重新编号的节点 uid。
        const fingerprintOfProject = (obj) => {
            try {
                const copy = Object.assign({}, obj);
                delete copy.savedAt;
                delete copy.view; // 左右栏/对话栏宽度由窗口自适应，不应让全新工程一启动就变成 dirty
                if (Array.isArray(copy.nodes)) copy.nodes = copy.nodes.map((n) => { const c = Object.assign({}, n); delete c.uid; return c; });
                return JSON.stringify(copy);
            } catch (e) { return ''; }
        };

        // 文件句柄存 IndexedDB：刷新后还能接着写同一个 .aipi（Chrome 允许持久化 FileSystemFileHandle）
        const idbOpen = () => new Promise((resolve, reject) => {
            const req = indexedDB.open(HANDLE_DB, 1);
            req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(HANDLE_STORE)) req.result.createObjectStore(HANDLE_STORE); };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        const idbSet = async (key, value) => {
            const db = await idbOpen();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(HANDLE_STORE, 'readwrite');
                tx.objectStore(HANDLE_STORE).put(value, key);
                tx.oncomplete = resolve;
                tx.onerror = () => reject(tx.error);
            });
            db.close();
        };
        const idbGet = async (key) => {
            const db = await idbOpen();
            const value = await new Promise((resolve, reject) => {
                const tx = db.transaction(HANDLE_STORE, 'readonly');
                const req = tx.objectStore(HANDLE_STORE).get(key);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            });
            db.close();
            return value;
        };

        /** 有写权限就直接写；权限过期就先申请（浏览器要求用户手势，通常在点击保存时通过） */
        const writeHandle = async (handle, text) => {
            if (handle.queryPermission) {
                let state = await handle.queryPermission({ mode: 'readwrite' });
                if (state !== 'granted') state = await handle.requestPermission({ mode: 'readwrite' });
                if (state !== 'granted') throw new Error('没有文件写入权限');
            }
            const writable = await handle.createWritable();
            await writable.write(text);
            await writable.close();
        };

        const RAIL_W = 16;   // 折叠后的窄轨宽度 = 图标宽度（和 DSH 折叠图标同尺寸）
        const HOST_UARTS = 6;
        const HOST_W = 220;     // 主机节点宽
        const HOST_H = 168;     // 主机节点高

        // ── 图标：内联 SVG 字符串，按尺寸补 width/height 后塞进 span ────────
        const ICON = {
            radar: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="24" cy="24" r="15" opacity=".25"/><circle cx="24" cy="24" r="9" opacity=".45"/><circle cx="24" cy="24" r="3" fill="currentColor" stroke="none"/><path d="M24 24 L36 15"/></svg>',
            light: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M24 9a10 10 0 0 0-6 18v4h12v-4a10 10 0 0 0-6-18z"/><path d="M18 36h12M20 41h8"/></svg>',
            voice: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="19" y="10" width="10" height="18" rx="5"/><path d="M14 24a10 10 0 0 0 20 0M24 34v6M19 40h10"/></svg>',
            temp: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M28 12a5 5 0 0 0-10 0v16a8 8 0 1 0 10 0z"/><path d="M23 20v10"/></svg>',
            servo: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="12" y="17" width="24" height="17" rx="3"/><path d="M24 17v-4M24 13h9"/><circle cx="24" cy="26" r="4.5"/></svg>',
            motor: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="24" cy="24" r="11"/><path d="M24 13v6M24 29v6M13 24h6M29 24h6"/><circle cx="24" cy="24" r="3" fill="currentColor" stroke="none"/></svg>',
            relay: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="11" y="15" width="26" height="18" rx="2"/><path d="M17 33v5M24 33v5M31 33v5M18 21h12"/></svg>',
            screen: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="10" y="12" width="28" height="19" rx="2"/><path d="M18 36h12M24 31v5"/></svg>',
            hub: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="7" y="12" width="34" height="24" rx="4"/><rect x="18" y="19" width="12" height="10" rx="2"/><path d="M13 12V8M31 12V8M13 36v4M31 36v4M7 20h-3M7 28h-3M44 20h-3M44 28h-3"/></svg>',
        };
        const iconSvg = (k, size) =>
            (ICON[k] || ICON.relay).replace('<svg ', '<svg width="' + size + '" height="' + size + '" ');

        // ── 硬件插件目录（能力名与 06_工程资产/v0/data/registry.json 同源）──
        // ── 硬件插件目录（能力名与 06_工程资产/v0/data/registry.json 同源）──
        // *En 字段是英文界面用的文案；缺了会回退中文
        // 兜底目录：宿主没提供注册表（或读取失败）时仍能离线使用；正常情况由宿主清单覆盖
        let CATALOG = [
            {
                id: 'aipi-hub', name: 'AiPi-NodeMCU-Hub', nameEn: 'AiPi-NodeMCU-Hub',
                cat: '主机', catEn: 'Host', icon: 'hub',
                cap: 'hub.runtime', capType: 'host', io: { out: [], in: [] },
                author: '安信可官方', authorEn: 'Ai-Thinker', price: '¥99', sku: 'BL618DG 核心板',
                iface: '6 × Type-C（UART）· USB 2.0 HS · WiFi6',
                uarts: 6,
                desc: '逻辑执行中枢。6 路双向 UART，插件都插在它上面，逻辑与算法在本地芯片跑。',
                descEn: 'Logic hub. Six bidirectional UART ports; every plugin plugs into it and logic runs on the local chip.',
            },
            {
                id: 'axk-radar', name: '雷达模组', nameEn: 'Radar module', cat: '传感器', catEn: 'Sensor', icon: 'radar',
                cap: 'radar.person_detect', capType: 'sensor',
                io: { out: ['person_enter', 'person_leave'], in: [] },
                ddcpPluginId: 4,
                fields: [
                    { cap: 1, arg: 0, label: '距离', unit: 'cm', scale: 1, precision: 0 },
                    { cap: 1, arg: 1, label: '有人', unit: '', scale: 1, precision: 0, bool: true },
                ],
                author: '安信可官方', authorEn: 'Ai-Thinker', price: '¥29', sku: 'AiPi-Radar-24G',
                desc: '24GHz 人体感应，输出靠近/离开事件与距离。',
                descEn: '24 GHz presence sensing; emits approach / leave events with distance.',
            },
            {
                id: 'axk-temp', name: '温湿度模组', nameEn: 'Temp & humidity', cat: '传感器', catEn: 'Sensor', icon: 'temp',
                cap: 'sensor.read_temp', capType: 'sensor',
                io: { out: ['temp_change'], in: [] },
                ddcpPluginId: 2,
                fields: [
                    { cap: 1, arg: 0, label: '温度', unit: '°C', scale: 0.01, precision: 1 },
                    { cap: 1, arg: 1, label: '湿度', unit: '%', scale: 0.01, precision: 1 },
                ],
                author: '安信可官方', authorEn: 'Ai-Thinker', price: '¥19', sku: 'AiPi-TH-01',
                desc: '温度 ±0.3℃，湿度 ±3%RH，周期上报。',
                descEn: 'Temperature ±0.3 °C, humidity ±3 %RH, periodic reporting.',
            },
            {
                id: 'axk-light', name: '灯 / 继电器', nameEn: 'Light / relay', cat: '控制类', catEn: 'Control', icon: 'light',
                cap: 'light.set', capType: 'actuator', io: { out: [], in: ['on'] },
                author: '安信可官方', authorEn: 'Ai-Thinker', price: '¥25', sku: 'AiPi-Light-01',
                desc: '单路继电器，支持开/关。',
                descEn: 'Single-channel relay, on / off.',
            },
            {
                id: 'axk-relay4', name: '四路继电器', nameEn: '4-ch relay', cat: '控制类', catEn: 'Control', icon: 'relay',
                cap: 'relay.set', capType: 'actuator', io: { out: [], in: ['ch', 'on'] },
                author: '社区 · 阿树', authorEn: 'Community · Ashu', price: '¥59', sku: 'AS-Relay4',
                desc: '四路独立控制，适合多设备场景。',
                descEn: 'Four independently switched channels for multi-device scenes.',
            },
            {
                id: 'axk-screen', name: '1.3" 屏幕', nameEn: '1.3" display', cat: '控制类', catEn: 'Control', icon: 'screen',
                cap: 'screen.show', capType: 'interaction', io: { out: [], in: ['text'] },
                author: '社区 · 林', authorEn: 'Community · Lin', price: '¥45', sku: 'AS-LCD13',
                desc: '显示文字与简单表情。',
                descEn: 'Shows short text and simple emoji.',
            },
            {
                id: 'axk-servo', name: '舵机', nameEn: 'Servo', cat: '电机类', catEn: 'Motor', icon: 'servo',
                cap: 'servo.set_angle', capType: 'actuator', io: { out: [], in: ['angle'] },
                author: '安信可官方', authorEn: 'Ai-Thinker', price: '¥22', sku: 'AiPi-Servo-9G',
                desc: '0–180° 角度控制，PWM 驱动。',
                descEn: '0–180° angle control, PWM driven.',
            },
            {
                id: 'axk-motor', name: '直流电机', nameEn: 'DC motor', cat: '电机类', catEn: 'Motor', icon: 'motor',
                cap: 'motor.run', capType: 'actuator', io: { out: [], in: ['speed', 'dir'] },
                author: '社区 · 阿树', authorEn: 'Community · Ashu', price: '¥35', sku: 'AS-Motor-130',
                desc: '调速 + 正反转。',
                descEn: 'Variable speed, forward / reverse.',
            },
            {
                id: 'axk-wv01-32s', name: 'Ai-WV01-32S 语音', nameEn: 'Ai-WV01-32S voice', cat: 'AI语音', catEn: 'Voice', icon: 'voice',
                cap: 'speech.ask_llm', capType: 'interaction', io: { out: [], in: ['prompt'] },
                author: '安信可官方', authorEn: 'Ai-Thinker', price: '¥69', sku: 'Ai-WV01-32S',
                desc: '离线唤醒 + 云端 TTS，说一句即可。',
                descEn: 'Offline wake word plus cloud TTS — just say it.',
            },
            {
                id: 'axk-ws2812', name: '板载 RGB 灯', nameEn: 'Onboard RGB LED', cat: '控制类', catEn: 'Control', icon: 'light',
                cap: 'led.set', capType: 'actuator', io: { out: ['tick'], in: ['on', 'color'] }, local: true,
                hidden: true, builtin: true,
                author: '安信可官方 · 板载本地能力', authorEn: 'Ai-Thinker · onboard local capability', price: '板载', sku: 'WS2812',
                desc: 'MagicV1 板载 WS2812 灯，固件本地能力（非 DDCP 插件）。周期触发可设置亮灭与颜色。',
                descEn: 'MagicV1 onboard WS2812 LED, a firmware-local capability (not a DDCP plugin). Periodic trigger sets on/off and color.',
            },
        ];
        const CATS = ['全部', '主机', '传感器', '控制类', '电机类', 'AI语音'];
        const byId = (id) => CATALOG.filter((p) => p.id === id)[0];
        // 板载 RGB 是 Hub 的默认内置能力，不在左侧插件库、不占 UART；规则通过内置目标引用。
        const BUILTIN_RGB_TARGET = 'builtin:onboard-rgb';
        const RGB_COLORS_UI = [['red', '红'], ['green', '绿'], ['blue', '蓝'], ['white', '白'], ['yellow', '黄'], ['cyan', '青'], ['magenta', '紫']];
        const RULE_CMPS_UI = [['gt', '>'], ['ge', '≥'], ['lt', '<'], ['le', '≤'], ['eq', '='], ['ne', '≠']];
        const LEGACY_LED_UART = 0; // 旧工程迁移时的临时哨兵，不会入库到新规则
        // DDCP capability.report 的 plugin.name → 工作台内置插件 id（CH capability.report 的 caps 目前为空，
        // 用 plugin.name + display.fields 识别实际插入的模块）。
        const DDCP_NAME_TO_PLUGIN = Object.freeze({
            'aipi-aht20': 'axk-temp',
            'aipi-rd03': 'axk-radar',
            'aipi-light': 'axk-light',
            'aipi-relay': 'axk-light',
            'aipi-relay4': 'axk-relay4',
            'aipi-servo': 'axk-servo',
            'aipi-motor': 'axk-motor',
            'aipi-screen': 'axk-screen',
            'aipi-wv01-32s': 'axk-wv01-32s',
        });
        /** 节点是不是主机底座（主机判定原来散在 8 处，统一到这里） */
        const isHostNode = (n) => !!n && (byId(n.id) || {}).capType === 'host';
        /** 画布上的主机节点 */
        const hostOf = (list) => (list || []).filter(isHostNode)[0];

        // 规则动作参数规格（规则草稿、校验、动作摘要共用）；宿主内置插件清单只用字段名描述 io.in。
        const PARAM_SPECS = {
            on: { kind: 'bool' },
            ch: { kind: 'num', min: 1, max: 4, step: 1 },
            angle: { kind: 'num', min: 0, max: 180, step: 5 },
            speed: { kind: 'num', min: 0, max: 100, step: 5 },
            dir: { kind: 'enum', options: [['fwd', '正转'], ['rev', '反转']] },
            text: { kind: 'text' },
            prompt: { kind: 'text' },
            color: { kind: 'enum', options: [['red', '红'], ['green', '绿'], ['blue', '蓝'], ['white', '白'], ['yellow', '黄'], ['cyan', '青'], ['magenta', '紫']] },
        };
        const PARAM_LABELS = { on: '开', ch: '通道', angle: '角度', speed: '速度', dir: '方向', text: '文本', prompt: '提示词', color: '颜色' };
        const paramNames = (plugin) => ((plugin && plugin.io && plugin.io.in) || []);
        const paramDefault = (plugin) => {
            const out = {};
            paramNames(plugin).forEach((n) => {
                const s = PARAM_SPECS[n] || { kind: 'text' };
                out[n] = s.kind === 'bool' ? true : (s.kind === 'num' ? (s.min || 0) : (s.kind === 'enum' ? s.options[0][0] : ''));
            });
            return out;
        };
        const argsText = (args) => Object.keys(args || {}).map((k) => {
            const s = PARAM_SPECS[k] || { kind: 'text' };
            const v = args[k];
            return k + '=' + (s.kind === 'bool' ? (v ? '开' : '关') : String(v));
        }).join(' · ');
        /** 画布上接受动作参数的插件（执行器/交互输出，如继电器、舵机、屏幕）。 */
        const isActionTargetPlugin = (plugin) => !!plugin && !!plugin.cap && paramNames(plugin).length > 0;
        /** 外接执行器动作能力绑定（与 compiler 的 ACTION_BINDINGS 对齐；当前仅 aipi-relay）。 */
        const ACTION_BINDINGS_UI = Object.freeze({
            'axk-light': Object.freeze({ action: 'light.set', label: '开关灯 / 继电器' }),
        });
        /** 规范化/校验某插件的动作参数；成功返回 {ok:true,args}。 */
        function normalizeActionArgs(plugin, rawArgs) {
            const args = {};
            const base = paramDefault(plugin);
            const raw = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {};
            for (const name of paramNames(plugin)) {
                const spec = PARAM_SPECS[name] || { kind: 'text' };
                const val = raw[name] !== undefined ? raw[name] : base[name];
                if (spec.kind === 'bool') {
                    if (typeof val !== 'boolean') return { ok: false, error: (PARAM_LABELS[name] || name) + ' 必须是开/关' };
                    args[name] = val;
                } else if (spec.kind === 'num') {
                    const n = Number(val);
                    if (!Number.isInteger(n) || n < spec.min || n > spec.max) {
                        return { ok: false, error: (PARAM_LABELS[name] || name) + ' 必须是 ' + spec.min + '..' + spec.max + ' 的整数' };
                    }
                    args[name] = n;
                } else if (spec.kind === 'enum') {
                    if (!spec.options.some((o) => o[0] === val)) return { ok: false, error: (PARAM_LABELS[name] || name) + ' 取值不合法' };
                    args[name] = val;
                } else {
                    if (typeof val !== 'string' || !val.trim()) return { ok: false, error: (PARAM_LABELS[name] || name) + ' 不能为空' };
                    args[name] = val;
                }
            }
            return { ok: true, args };
        }

        // ── 多语言：跟随 DSH 的 <html lang>，DSH 切语言时自动跟着切 ──────────
        const STRINGS = {
            zh: {
                newProject: '新建', openProject: '打开', saveProject: '保存',
                newTip: '新建工程 (Ctrl+N)', openTip: '打开工程 (Ctrl+O)', saveTip: '保存工程 (Ctrl+S)',
                untitled: '未命名工程', renameTip: '双击重命名', tipLinked: '（自动保存到该文件）', tipLocal: '（仅本地草稿，Ctrl+S 存成文件）',
                preview: '预览', code: '代码',
                connect: '连接设备', scanning: '扫描中…', connected: '底板已连接',
                support: '支持', push: '下发到设备',
                pushVerify: '校验通过…', pushCompile: '编译字节码…', push40: '下发 40%…', push80: '下发 80%…', pushSelfTest: '回读 self-test…',
                pushDone: '下发成功 · 验证报告：预期 2/2 命中',
                helpTitle: '支持', help1: '· 插件没识别到？检查底板是否插入、串口是否被占用。', help2: '· 下发失败会回读 self-test，给出「逻辑错 / 物理错」归因。',
                hardware: '硬件插件', count: '{n} 个', hostBase: '主机 · 底座', dragTip: '（拖到画布上使用）',
                collapsePanel: '折叠插件栏', expandPanel: '展开插件栏', catHost: '主机',
                logicTitle: '逻辑', rulesUnit: '条规则', run: '运行', running: '运行中…',
                viewCards: '卡片', viewFlow: '流图',
                addRule: '＋ 规则', pinRules: '固化为规则', saveRule: '保存', cancelRule: '取消',
                ruleWhen: '触发通道', ruleEvent: '事件', ruleThen: '执行通道', deleteRule: '删除规则',
                pinned: '已固化为可编辑规则', ruleSaved: '规则已添加', ruleUpdated: '规则已更新', editRule: '编辑规则',
                logicNote: '只读预览：规则由「有事件上报的通道 → 有参数下发的通道」自动推断，编辑与连线将在下一版开放。',
                logicEmpty: '画布上还没有能组成逻辑的插件（至少需要一个传感器 + 一个执行器）。',
                collapseLogic: '收起逻辑面板', expandLogic: '展开逻辑面板', dragLogicHeight: '拖动调整高度（双击复位）',
                catAll: '全部', catSensor: '传感器', catControl: '控制类', catMotor: '电机类', catVoice: 'AI语音',
                emptyTitle: '把左边的硬件插件拖进来',
                emptyHint: '插件会自动插到主机空闲的 UART 上；也可从插件两侧的 Type-C 口拖到指定接口',
                idle: '空闲', hostTitle: '主机 · {n} 路 UART', pluggedIn: '已接 {n} / {m}',
                unplugged: '未接入', uart: 'UART{n}', typeC: 'Type-C {n}',
                hostExists: '画布上已经有主机了', uartFull: '主机 {n} 路 UART 已占满，先移除一个插件',
                assigned: '已接入 UART{n}', uartTaken: 'UART{n} 已被占用', unpluggedToast: '已断开连接', removed: '已从画布移除',
                props: '属性', category: '分类', desc: '说明', iface: '接口', author: '作者',
                capability: '能力', events: '可上报事件', params: '可下发参数',
                purchase: '购买方式', buy: '去官方店铺购买', remove: '从画布移除', toCanvas: '放到画布',
                rules: '静态校验',
                ruleSchema: '结构 schema', ruleCaps: '能力存在性', ruleHost: '主机在位', ruleChannel: '通道不冲突',
rulePlugged: '插口已接', ruleEvents: '事件合法', ruleLimit: '实例上限', ruleSensor: '至少一个触发源',
                pass: '通过', canvasEmpty: '画布为空', allInRegistry: '全部命中注册表',
                hostOk: '唯一主机', hostMissing: '缺主机', chUsed: '已用 {n}/{m}', chConflict: 'UART 重复占用',
                allPlugged: '全部已接', nUnplugged: '{n} 个插件未接 UART', inModel: '均在 behavior_model 事件集内',
                plugins: '插件 {n}/{m}', nSensors: '{n} 个', noSensor: '缺传感器',
                savedTo: '已保存 {name}', exported: '已导出到下载目录：{name}', opened: '已打开 {name}',
                skipped: '（跳过 {n} 个未知插件）', canceledSave: '已取消保存', canceledOpen: '已取消打开',
                newDone: '已新建工程', restored: '已恢复上次自动保存的工程',
                saveFailed: '保存失败：{e}', openFailed: '打开失败：{e}', confirmNew: '当前工程还没保存，确定新建？',
                devConnected: '已断开', dragLeft: '拖动调整插件栏宽度（双击恢复默认）', dragChat: '拖动调整对话宽度（双击恢复默认）',
                chatNoSlot: '宿主没有把 renderFactorySlot 传给 main 座位，内嵌会话不可用。',
                chatFailed: '渲染失败：{e}',
            },
            en: {
                newProject: 'New', openProject: 'Open', saveProject: 'Save',
                newTip: 'New project (Ctrl+N)', openTip: 'Open project (Ctrl+O)', saveTip: 'Save project (Ctrl+S)',
                untitled: 'Untitled project', renameTip: 'double-click to rename', tipLinked: '(auto-saving to this file)', tipLocal: '(local draft only — Ctrl+S to save as file)',
                preview: 'Preview', code: 'Code',
                connect: 'Connect device', scanning: 'Scanning…', connected: 'Hub connected',
                support: 'Help', push: 'Download',
                pushVerify: 'Validating…', pushCompile: 'Compiling…', push40: 'Uploading 40%…', push80: 'Uploading 80%…', pushSelfTest: 'Reading self-test…',
                pushDone: 'Deployed · verification 2/2 hit',
                helpTitle: 'Help', help1: '· Plugin not detected? Check the hub and whether the serial port is busy.', help2: '· On failure we read back self-test and attribute logic vs hardware faults.',
                hardware: 'Hardware plugins', count: '{n} items', hostBase: 'Host · base', dragTip: '(drag onto the canvas)',
                collapsePanel: 'Collapse panel', expandPanel: 'Expand panel', catHost: 'Host',
                logicTitle: 'Logic', rulesUnit: 'rules', run: 'Run', running: 'Running…',
                viewCards: 'Cards', viewFlow: 'Flow',
                addRule: '+ Rule', pinRules: 'Pin as rules', saveRule: 'Save', cancelRule: 'Cancel',
                ruleWhen: 'Trigger channel', ruleEvent: 'Event', ruleThen: 'Target channel', deleteRule: 'Delete rule',
                pinned: 'Pinned as editable rules', ruleSaved: 'Rule added', ruleUpdated: 'Rule updated', editRule: 'Edit rule',
                logicNote: 'Read-only preview: rules are inferred from channels that emit events to channels that accept actions. Editing lands in the next version.',
                logicEmpty: 'Not enough plugins for logic yet — need at least one sensor and one actuator.',
                collapseLogic: 'Collapse logic panel', expandLogic: 'Expand logic panel', dragLogicHeight: 'Drag to resize (double-click to reset)',
                catAll: 'All', catSensor: 'Sensor', catControl: 'Control', catMotor: 'Motor', catVoice: 'Voice',
                emptyTitle: 'Drag hardware plugins here',
                emptyHint: 'Plugins take the next free UART automatically; you can also drag a Type-C port onto a specific one',
                idle: 'free', hostTitle: 'Host · {n} UART', pluggedIn: 'Plugged {n} / {m}',
                unplugged: 'Not connected', uart: 'UART{n}', typeC: 'Type-C {n}',
                hostExists: 'The canvas already has a host', uartFull: 'All {n} UART ports are taken — remove a plugin first',
                assigned: 'Connected to UART{n}', uartTaken: 'UART{n} is taken', unpluggedToast: 'Disconnected', removed: 'Removed from canvas',
                props: 'Properties', category: 'Category', desc: 'Description', iface: 'Interface', author: 'Author',
                capability: 'Capability', events: 'Events', params: 'Parameters',
                purchase: 'Buy', buy: 'Open official store', remove: 'Remove from canvas', toCanvas: 'Put on canvas',
                rules: 'Validation',
                ruleSchema: 'Schema', ruleCaps: 'Capabilities', ruleHost: 'Host present', ruleChannel: 'Channels',
rulePlugged: 'Ports', ruleEvents: 'Events', ruleLimit: 'Limit', ruleSensor: 'Trigger source',
                pass: 'ok', canvasEmpty: 'canvas is empty', allInRegistry: 'all in registry',
                hostOk: 'single host', hostMissing: 'no host', chUsed: '{n}/{m} used', chConflict: 'duplicate UART',
                allPlugged: 'all plugged', nUnplugged: '{n} plugin(s) not plugged', inModel: 'all in behavior_model',
                plugins: '{n}/{m} plugins', nSensors: '{n}', noSensor: 'none',
                savedTo: 'Saved {name}', exported: 'Exported to Downloads: {name}', opened: 'Opened {name}',
                skipped: ' (skipped {n} unknown plugins)', canceledSave: 'Save cancelled', canceledOpen: 'Open cancelled',
                newDone: 'New project created', restored: 'Restored the last autosaved project',
                saveFailed: 'Save failed: {e}', openFailed: 'Open failed: {e}', confirmNew: 'This project has unsaved changes. Create a new one?',
                devConnected: 'Disconnected', dragLeft: 'Drag to resize the plugin panel (double-click to reset)', dragChat: 'Drag to resize the chat column (double-click to reset)',
                chatNoSlot: 'The host did not pass renderFactorySlot to the main seat, so the embedded session is unavailable.',
                chatFailed: 'Render failed: {e}',
            },
        };
        /** 按当前语言二选一（给宿主回调、系统对话框文案用，这些拿不到 t()） */
        const tt = (zh, en) => (pickLang() === 'zh' ? zh : en);
        const pickLang = () => {
            let tag = '';
            try { tag = document.documentElement.lang || ''; } catch (e) { tag = ''; }
            if (!tag) tag = (typeof navigator !== 'undefined' && navigator.language) || 'zh';
            return String(tag).toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
        };

        // ── 样式：一次性注入，全部选择器收在 .aipi-wb 下，不污染宿主 ────────
        const CSS = `
/* 配色全部取自 DSH 自己的语义令牌（--dsw-alias-*），深浅色主题由宿主切换，
   插件不再自己写死浅色/深色两套。令牌缺失时（脱离 DSH 单独预览）用括号里的兜底值。 */
.aipi-wb{display:flex;flex-direction:column;height:100%;min-height:0;position:relative;overflow:hidden;
  font-family:var(--dsw-font-family,"Microsoft YaHei","PingFang SC",system-ui,sans-serif);
  font-size:13px;line-height:1.6;
  color:var(--dsw-alias-label-primary,#1f2328);
  background:var(--dsw-alias-bg-base,#f7f9fb);
  --panel:var(--dsw-alias-bg-layer-1,#fff);
  --canvas:var(--dsw-alias-bg-base,#fbfcfe);
  --node:var(--dsw-alias-bg-layer-2,#fff);
  --line:var(--dsw-alias-border-l2,#dce2ea);
  --nline:var(--dsw-alias-border-l3,#d7dee8);
  --muted:var(--dsw-alias-label-tertiary,#6b7684);
  --acc:var(--dsw-alias-link,#2f6feb);
  --acc-soft:color-mix(in srgb,var(--acc) 16%,transparent);
  --grid:color-mix(in srgb,var(--dsw-alias-label-primary,#1f2328) 9%,transparent);
  --danger:var(--dsw-static-red-400,#f25a5a);
  --danger-soft:var(--dsw-alias-interactive-bg-hover-danger,rgba(242,90,90,.15));
  --ok:var(--dsw-static-green-400,#3fb950)}
.aipi-wb *{box-sizing:border-box}
.aipi-wb button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}
@media (max-width: 1279px){.aipi-wb .aipi-chat-toggle{display:none}}
.aipi-col{display:flex;flex-direction:column;min-width:0;background:var(--panel)}
/* 工具栏下面那一行：左栏 + 画布/属性 + 对话 */
.aipi-main{flex:1;min-width:0;min-height:0;display:flex;position:relative}
/* 左栏放在一个占位槽里：折叠时槽只有 44px，悬停时面板浮出覆盖画布、不挤压布局 */
.aipi-left-slot{flex:none;position:relative;z-index:4;min-width:0}
.aipi-col.left{position:absolute;left:0;top:0;bottom:0;border-right:1px solid var(--line);
  background:var(--panel);display:flex;flex-direction:column;min-height:0;overflow:hidden;
  transition:width .16s ease,box-shadow .16s ease}
.aipi-col.left.collapsed .aipi-left-gap,
.aipi-col.left.collapsed .aipi-cats,
.aipi-col.left.collapsed .aipi-grid,
.aipi-col.left.collapsed .aipi-hd-title{display:none}
.aipi-col.left .aipi-hd{position:relative}
.aipi-col.left.collapsed .aipi-hd{justify-content:center;padding:8px 0}
.aipi-collapse-left{width:28px;height:28px;padding:0;border-radius:7px;color:var(--muted);margin-left:auto;
  display:grid;place-items:center;line-height:0}
.aipi-collapse-left:hover{background:var(--acc-soft);color:var(--acc)}
.aipi-collapse-left .aipi-collapse-ico{display:grid;place-items:center;opacity:.9}
/* 折叠态水平镜像（只做 transform，path 不变）：箭头指向「展开回来」 */
.aipi-collapse-left .aipi-collapse-ico.flipped{transform:scaleX(-1)}

.aipi-col.left.collapsed .aipi-collapse-left{width:16px;height:16px;border-radius:4px;margin:0 auto}
/* 左栏顶部这一行放工程操作，高度与中央工具条一致；下面的『硬件插件』与『属性』齐平 */
.aipi-left-gap .aipi-btn.sm{flex:none;padding:3px 7px;font-size:11px}
.aipi-left-gap .aipi-proj{flex:1;min-width:0;max-width:none}
.aipi-col.right{width:264px;flex:0 0 264px;border-left:1px solid var(--line);
  display:flex;flex-direction:column;min-height:0;overflow:hidden}
.aipi-right-body{flex:1;min-height:0;overflow:auto;padding:0 12px 14px}
.aipi-col.center{flex:1 1 0;background:var(--canvas);min-width:0;position:relative}
/* 中间列 = 通栏工具条 + 下面一行[画布 | 属性]：属性开合只改画布宽度。
   min-width 兜住画布：空间不够时挤的是对话栏，不是把画布压成 0。 */
.aipi-mid{flex:1 1 0;min-width:0;min-height:0;display:flex;flex-direction:column;background:var(--canvas)}
.aipi-body{flex:1;min-width:0;min-height:0;display:flex}
/* 对话栏：宽度由内联 style 给，但允许被压缩，最少 220 */
.aipi-col.chat{flex:0 1 auto;min-width:220px;border-left:1px solid var(--line);min-height:0;
  /* 会话区用 DSH 原本的底色，避免比外部深/浅一档出现接缝 */
  background:var(--dsw-alias-bg-base,transparent)}
/* 分隔条：不占布局宽度（否则相邻两栏之间会多出 9px 底色，顶栏像被切断），
   视觉上两栏直接相邻；用一个悬在中缝上的透明伪元素提供命中区 */
.aipi-resizer{width:0;flex:none;position:relative;z-index:2}
.aipi-resizer::after{content:'';position:absolute;top:0;bottom:0;left:-5px;width:10px;
  cursor:col-resize}
/* 画布下方的逻辑 dock（只读预览） */
.aipi-logic{flex:none;display:flex;flex-direction:column;border-top:1px solid var(--line);
  /* 底色跟 DSH 一致；标题栏单独保留面板底色（见下一条） */
  background:var(--dsw-alias-bg-base,transparent);min-height:37px;overflow:hidden}
.aipi-logic-resizer{height:6px;flex:none;cursor:ns-resize;margin-top:-3px}
.aipi-logic-resizer:hover{background:var(--acc-soft)}
.aipi-logic-hd{display:flex;align-items:center;gap:8px;height:36px;flex:none;padding:0 10px;
  background:var(--panel);
  font-size:12px;font-weight:600;border-bottom:1px solid var(--line)}
.aipi-logic-hd .t{font-weight:600}
.aipi-logic-hd .n{font-size:11px;color:var(--muted);font-weight:400}
.aipi-logic-body{flex:1;min-height:0;overflow:auto;padding:8px 10px 10px}
.aipi-w1row{display:flex;align-items:center;gap:10px;font-size:11px;color:var(--muted);margin-bottom:8px;flex-wrap:wrap}
.aipi-w1row .lbl{font-weight:600;color:inherit}
.aipi-w1row label{display:inline-flex;align-items:center;gap:4px}
.aipi-w1row input{width:72px;font:inherit;font-size:11px;padding:2px 5px;border:1px solid var(--line);border-radius:5px;background:var(--panel);color:inherit}
.aipi-w1row select{font:inherit;font-size:11px;padding:2px 5px;border:1px solid var(--line);border-radius:5px;background:var(--panel);color:inherit}
.aipi-w1row .hint{opacity:.75}
.aipi-logic-note{font-size:11px;color:var(--muted);line-height:1.6;margin-bottom:8px}
.aipi-logic-empty{font-size:12px;color:var(--muted);padding:10px 0}
/* 只读流图：左传感器 / 右动作，自动布局 */
.aipi-flow-wrap{overflow:auto;max-height:186px}
.aipi-flow{position:relative}
.aipi-flow-wires{position:absolute;left:0;top:0;pointer-events:none;overflow:visible}
.aipi-flow-wire{fill:none;stroke:var(--line);stroke-width:1.6}
.aipi-flow-wire.on{stroke:var(--acc);stroke-width:2.4}
.aipi-fnode{position:absolute;display:flex;align-items:center;gap:8px;padding:0 10px;
  border:1px solid var(--line);border-radius:8px;background:var(--panel);overflow:hidden}
.aipi-fnode.on{border-color:var(--acc);box-shadow:0 0 0 3px var(--acc-soft)}
.aipi-fnode .ico{display:grid;place-items:center;color:var(--acc);flex:none}
.aipi-fnode .tx{min-width:0;flex:1}
.aipi-fnode .t1{font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aipi-fnode .t2{font-size:10px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aipi-fnode .ch{position:absolute;right:7px;top:4px;font-size:9px;color:var(--muted);opacity:.8}
.aipi-fnode.action{background:var(--acc-soft)}
.aipi-lgroups{display:flex;flex-direction:column;gap:8px}
.aipi-ruledraft{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;
  padding:6px 8px;border:1px dashed var(--line);border-radius:8px}
.aipi-ruledraft .lbl{font-size:11px;color:var(--muted)}
.aipi-ruledraft select{font:inherit;font-size:11px;color:inherit;background:var(--panel);
  border:1px solid var(--line);border-radius:5px;padding:2px 4px;max-width:150px}
.aipi-ruledraft .arrow{color:var(--muted)}
.aipi-pfield{display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--muted)}
.aipi-pfield input[type="number"],.aipi-pfield input[type="text"]{width:64px;font:inherit;font-size:11px;
  color:inherit;background:var(--panel);border:1px solid var(--line);border-radius:5px;padding:2px 4px}
.aipi-ruleedit{width:16px;height:16px;padding:0;border-radius:4px;color:var(--muted);
  font:11px/1 sans-serif;margin-left:auto}
.aipi-ruleedit:hover{color:var(--acc);background:var(--acc-soft)}
.aipi-lgroup.clickable{cursor:pointer}
.aipi-lgroup.clickable:hover{border-color:var(--acc)}
.aipi-ruledel{width:16px;height:16px;padding:0;border-radius:4px;color:var(--muted);
  font:12px/1 sans-serif;margin-left:6px}
.aipi-ruledel:hover{color:#c92a2a;background:var(--acc-soft)}
.aipi-lgroup{border:1px solid var(--line);border-radius:8px;padding:8px;background:var(--canvas)}
.aipi-lwhen{display:flex;align-items:center;gap:6px;font-size:12px}
.aipi-lwhen .ico{display:grid;place-items:center;color:var(--acc)}
.aipi-lwhen .who{color:var(--muted)}
.aipi-lwhen .ev{color:var(--dsw-alias-label-primary,inherit);font-weight:600}
.aipi-lwhen .ch{margin-left:auto;font-size:10px;color:var(--muted)}
.aipi-lthen{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;padding-left:21px}
.aipi-laction{display:inline-flex;align-items:center;gap:5px;font-size:11px;
  padding:3px 8px;border-radius:20px;background:var(--acc-soft);color:var(--acc)}
.aipi-laction em{font-style:normal;color:var(--muted);font-size:10px}
.aipi-laction.on{outline:1px solid var(--acc);background:var(--acc);color:#fff}
.aipi-laction.on em{color:rgba(255,255,255,.8)}
.aipi-lrules{display:flex;flex-direction:column;gap:4px}
.aipi-lrule{display:flex;align-items:center;gap:8px;font-size:12px;padding:5px 8px;border-radius:6px;
  border:1px solid transparent;color:var(--dsw-alias-label-secondary,inherit)}
.aipi-lrule.on{border-color:var(--acc);background:var(--acc-soft)}
.aipi-lrule .when{color:var(--acc)}
.aipi-lrule .arrow{color:var(--muted)}
.aipi-lrule .then{color:var(--dsw-alias-label-primary,inherit)}
.aipi-trace{margin-top:10px;border-top:1px dashed var(--line);padding-top:8px;
  font:11px/1.7 var(--ds-font-family-code,Consolas,monospace);color:var(--muted)}
.aipi-trace .row{display:flex;gap:8px}
.aipi-trace .t{color:var(--acc);min-width:44px;text-align:right}
.aipi-chat-wrap{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column}
.aipi-chat-note{padding:10px 12px;font-size:11px;color:var(--muted);
  line-height:1.8;border-bottom:1px dashed var(--line)}
.aipi-hd{display:flex;align-items:center;gap:8px;padding:8px 12px;font-size:12px;font-weight:600}
.aipi-hd .s{margin-left:auto;color:var(--muted);font-weight:400;font-size:11px}
.aipi-host{padding:0 10px 8px}
.aipi-host .lbl{font-size:10px;color:var(--muted);letter-spacing:.4px;margin:2px 2px 5px}
.aipi-cats{display:flex;flex-wrap:wrap;gap:5px;padding:0 10px 8px}
.aipi-cat{font-size:11px;padding:3px 8px;border-radius:20px;color:var(--muted);border:1px solid transparent}
.aipi-cat.on{background:var(--acc-soft);color:var(--acc)}
/* 卡片尺寸固定：栏拉宽只多排几列，不把卡片本身撑大 */
.aipi-grid{overflow:auto;padding:2px 10px 14px;display:grid;
  grid-template-columns:repeat(auto-fill,100px);justify-content:start;gap:8px}
.aipi-card{border:1px solid var(--line);border-radius:10px;background:var(--panel);padding:6px;
  cursor:grab;user-select:none;position:relative;transition:.12s}
.aipi-card:hover{border-color:var(--acc);transform:translateY(-1px)}
.aipi-card.wide{grid-column:span 2}
.aipi-card.wide .thumb{aspect-ratio:auto;height:74px}
.aipi-card.host{display:flex;align-items:center;gap:9px;padding:7px;cursor:grab}
.aipi-card .thumb{aspect-ratio:1/.86;border-radius:7px;display:grid;place-items:center;
  background:var(--acc-soft);color:var(--acc);overflow:hidden}
.aipi-card.host .thumb{width:44px;height:44px;aspect-ratio:auto;flex:none}
.aipi-card .nm{margin-top:5px;font-size:11px;text-align:center;overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
.aipi-card.host .nm{margin:0;text-align:left;font-size:12px;font-weight:600}
.aipi-card.host .sm{font-size:10px;color:var(--muted);margin-top:2px;white-space:nowrap;
  overflow:hidden;text-overflow:ellipsis}
.aipi-card .tag{position:absolute;top:6px;right:6px;font-size:9px;color:var(--muted);
  background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:0 4px}
/* 添加插件入口：胶囊按钮 */
.aipi-wb .aipi-addbtn{height:22px;padding:0 9px;border-radius:999px;flex:none;margin-left:8px;margin-right:auto;
  background:#f9fafb;color:#0f1012;
  font-size:11px;font-weight:500;display:inline-flex;align-items:center;gap:3px;border:0;cursor:pointer;
  white-space:nowrap;line-height:1}
.aipi-wb .aipi-addbtn:hover{background:#ffffff}
.aipi-addbtn .plus{font-size:12px;font-weight:400;line-height:1}
.aipi-hd .aipi-collapse-left{margin-left:0}

/* 添加插件弹窗：严格对齐 DSH 的 Modal 与按钮/输入框尺寸（数值取自 DSH 前端样式） */
.aipi-mask{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;
  padding:max(24px,var(--dsh-frame-overlay-top,24px)) 24px;
  background:var(--dsw-alias-bg-mask-1,rgba(0,0,0,.55));
  backdrop-filter:var(--dsw-mask-blur,blur(2px));-webkit-backdrop-filter:var(--dsw-mask-blur,blur(2px))}
.aipi-dialog{box-sizing:border-box;position:relative;z-index:1;display:flex;flex-direction:column;gap:20px;
  width:min(560px,100%);max-height:min(800px,100%);padding:0 0 24px;overflow:hidden;border:0;
  border-radius:var(--dsw-radius-panel,14px);background:var(--dsw-alias-bg-layer-2,var(--panel));
  box-shadow:var(--dsw-elevation-prominent,0 24px 64px rgba(0,0,0,.45))}
.aipi-dialog-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:22px 14px 12px 24px}
.aipi-dialog-title{margin:0;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary,inherit)}
.aipi-dialog-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;
  border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;cursor:pointer;
  color:var(--dsw-alias-label-secondary,var(--muted));font:16px/1 sans-serif;padding:0}
.aipi-dialog-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.07))}
.aipi-dialog-desc{margin:0;padding:0 24px;font-size:14px;line-height:22px;font-weight:400;
  color:var(--dsw-alias-label-primary,inherit)}
.aipi-dialog-content{display:flex;flex-direction:column;width:100%;min-height:0;overflow-y:auto}
.aipi-dialog-body{display:flex;flex-direction:column;gap:12px;min-width:0;margin-top:20px;padding:0 24px}
.aipi-dialog-field{display:flex;flex-direction:column;gap:6px;font-size:13px}
.aipi-dialog-input{height:40px;padding:0 14px;font:inherit;font-size:13px;outline:none;
  border:.5px solid var(--dsw-alias-border-l4,var(--line));border-radius:var(--dsw-radius-md,12px);
  background:var(--dsw-alias-bg-layer-3,var(--canvas));color:var(--dsw-alias-label-primary,inherit)}
.aipi-dialog-input:focus{border-color:var(--dsw-alias-state-business-primary,var(--acc));
  box-shadow:inset 0 0 0 .5px var(--dsw-alias-state-business-primary,var(--acc))}
.aipi-dialog-input::placeholder{color:var(--dsw-alias-label-dimmed,var(--muted))}
.aipi-dialog-guide-toggle{display:inline-flex;align-items:center;gap:4px;align-self:flex-start;margin-top:4px;padding:0;
  border:0;background:none;cursor:pointer;font:inherit;font-size:12.5px;
  color:var(--dsw-alias-label-secondary,var(--muted))}
.aipi-dialog-guide-toggle:hover{color:var(--dsw-alias-label-primary,inherit)}
.aipi-dialog-chevron{display:inline-block;transition:transform .16s}
.aipi-dialog-guide-toggle[aria-expanded="true"] .aipi-dialog-chevron{transform:rotate(180deg)}
.aipi-dialog-guide{display:flex;flex-direction:column;gap:10px;padding:8px 14px;
  border:.5px solid var(--dsw-alias-border-l4,var(--line));border-radius:var(--dsw-radius-lg,12px);
  background:var(--dsw-alias-bg-layer-1,var(--canvas))}
.aipi-dialog-guide-hint{margin:6px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,var(--muted))}
.aipi-dialog-footer{display:flex;flex-direction:column;gap:20px;padding:0 24px;min-width:0}
.aipi-dialog-safety{margin:0;padding:10px 12px;font-size:12px;line-height:18px;
  border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-state-warn-tertiary,rgba(255,190,90,.12));
  color:var(--dsw-alias-label-secondary,var(--muted))}
.aipi-wb .aipi-dialog-run{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;
  width:100%;min-height:36px;padding:0 14px;border:none;border-radius:var(--dsw-radius-md,12px);cursor:pointer;
  font-size:14px;line-height:22px;background:#f9fafb;color:#0f1012}
.aipi-wb .aipi-dialog-run:hover:not(:disabled){background:#ffffff}
.aipi-wb .aipi-dialog-run:disabled{cursor:not-allowed;opacity:.4}
.aipi-dialog-msg{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,var(--muted))}
.aipi-tool{display:grid;grid-template-columns:minmax(0,1fr) max-content minmax(0,1fr);align-items:center;column-gap:8px;height:44px;padding:0 12px;flex:none;position:relative;container-type:inline-size;
  border-bottom:1px solid var(--line);
  /* 底色用 DSH 原本的，避免和外部差一档出现横条接缝 */
  background:var(--dsw-alias-bg-base,transparent)}
/* 工具栏三段式布局：左右两列等宽，工程名在可见区域正中，不与操作按钮抢位 */
.aipi-tool-left,.aipi-tool-right{display:flex;align-items:center;gap:8px;min-width:0}
.aipi-tool-left{justify-self:stretch}
.aipi-tool-right{justify-self:end;white-space:nowrap}
/* 工程名：双击改名；按工具栏实际宽度收缩并省略，给两侧控件留足位置 */
.aipi-proj-wrap{display:flex;align-items:center;justify-content:center;min-width:0;max-width:clamp(48px,calc(100cqw - 824px),280px);
  padding:0 8px;border-radius:6px;cursor:text}
.aipi-proj-wrap:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}
.aipi-proj-name{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aipi-proj-input{font:inherit;font-size:12px;color:inherit;background:var(--panel);border:1px solid var(--acc);
  border-radius:5px;padding:2px 6px;min-width:0;width:100%;outline:none;text-align:center}
/* 分段切换：照 DSH 原生标签页（文字 + 选中项底部 2px 下划线） */
.aipi-seg{display:flex;align-items:center;gap:28px;background:none;border:0;padding:0;position:relative}
.aipi-seg button{background:none;border:0;padding:0;font-size:12px;font-weight:500;line-height:16px;
  color:var(--dsw-alias-label-tertiary,var(--muted));cursor:pointer;position:relative}
.aipi-seg button::after{content:'';position:absolute;left:0;right:0;bottom:-6px;height:2px;border-radius:2px;background:transparent}
.aipi-seg button.on{color:var(--dsw-alias-state-business-primary,var(--acc))}
.aipi-seg button.on::after{background:var(--dsw-alias-state-business-primary,var(--acc))}
.aipi-seg.sm{gap:18px;padding:0}
.aipi-seg.sm button{padding:0;font-size:12px}
.aipi-seg.sm button::after{bottom:-5px}
.aipi-sp{flex:1}
.aipi-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);
  border-radius:8px;padding:5px 11px;font-size:12px;background:var(--panel)}
.aipi-btn:hover{border-color:var(--acc);color:var(--acc)}
.aipi-btn.primary{background:var(--dsw-alias-button-primary-fill,var(--acc));border-color:var(--dsw-alias-button-primary-fill,var(--acc));color:var(--dsw-alias-label-primary-foreground,#fff)}
.aipi-btn.primary:hover{background:var(--dsw-alias-button-primary-hover,var(--acc));color:var(--dsw-alias-label-primary-foreground,#fff)}
.aipi-btn.sm{padding:4px 9px}
.aipi-proj{max-width:112px;font-size:11px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aipi-btn:disabled{opacity:.45;cursor:not-allowed}
.aipi-led{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-dimmed,#b9c2ce)}
.aipi-led.on{background:var(--ok);box-shadow:0 0 0 3px color-mix(in srgb,var(--ok) 22%,transparent)}
.aipi-stage{position:relative;flex:1;min-height:0;overflow:auto}
.aipi-canvas{position:relative;min-height:100%;min-width:100%;
  background-image:radial-gradient(var(--grid) 1px,transparent 1px);background-size:16px 16px}
.aipi-empty{position:absolute;inset:0;display:grid;place-content:center;text-align:center;
  color:var(--muted);font-size:12px;line-height:2;pointer-events:none}
.aipi-empty b{display:block;color:inherit;font-size:13px;margin-bottom:2px}
/* 节点：图标是主体，名字只是下面一行小字（放不下就省略，完整名在 title 里）。
/* 节点容器本身不转：只有 .aipi-rot 这一层（外框 + 接口）跟着 --rot 转，
   图标 / 名字 / × 始终正向。 */
.aipi-node{position:absolute;width:112px;height:112px;background:transparent;border:0;
  user-select:none;cursor:move;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px}
.aipi-rot{position:absolute;inset:0;z-index:0;transform:rotate(var(--rot,0deg));transform-origin:center}
.aipi-frame{position:absolute;inset:0;border:1px solid var(--nline);border-radius:12px;
  background:var(--node);box-shadow:0 1px 3px rgba(0,0,0,.18);
  transition:border-color .12s,box-shadow .12s}
.aipi-node:hover .aipi-frame{border-color:var(--dsw-alias-border-l4,#b9c6d8)}
.aipi-node.sel .aipi-frame{border-color:var(--acc);box-shadow:0 0 0 3px var(--acc-soft)}
/* 仿真时正在流动的节点 */
.aipi-node.flow .aipi-frame{border-color:var(--acc);box-shadow:0 0 0 4px var(--acc-soft)}
.aipi-node.host .aipi-frame{background:linear-gradient(180deg,var(--acc-soft),var(--node))}
.aipi-node-ico,.aipi-node-nm,.aipi-node-ch,.aipi-host-body{position:relative;z-index:1}
.aipi-node-ico svg{width:32px;height:32px;display:block;stroke-width:2.4}
.aipi-node-nm{max-width:100px;font-size:11px;line-height:1.2;color:var(--muted);
  text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* 删除按钮：常驻可见（淡一点），hover 或选中时变实；颜色跟随主题，不用死白底 */
.aipi-del{position:absolute;top:6px;right:6px;width:16px;height:16px;border-radius:50%;
  display:grid;place-items:center;font:12px/1 sans-serif;color:var(--muted);
  background:var(--panel);border:1px solid var(--line);opacity:.45;transition:opacity .12s,color .12s,border-color .12s;z-index:3}
.aipi-node:hover .aipi-del,.aipi-node.sel .aipi-del{opacity:1}
.aipi-del:hover{color:var(--danger);border-color:var(--danger);background:var(--danger-soft);opacity:1}
.aipi-port{position:absolute;top:50%;width:10px;height:10px;border-radius:50%;
  background:var(--panel);border:2px solid var(--nline);transform:translateY(-50%);z-index:2}
.aipi-port.in{left:-6px;border-color:var(--dsw-alias-label-caption,#9aa8b8)}
.aipi-port.out{right:-6px;border-color:var(--acc);cursor:crosshair}
/* 插件自身的 Type-C 口：一左一右，双向；未接入时与主机空闲接口完全同款（灰描边空心） */
.aipi-plug{position:absolute;width:16px;height:8px;border-radius:5px;z-index:3;background:var(--panel);
  border:2px solid var(--dsw-alias-label-caption,#9aa8b8);cursor:crosshair}
.aipi-plug.left{left:-6px;top:50%;transform:translateY(-50%)}
.aipi-plug.right{right:-6px;top:50%;transform:translateY(-50%)}
.aipi-plug.on,.aipi-plug:hover{background:var(--acc);border-color:var(--acc)}
/* 插件右下角的通道标记 */
.aipi-node-ch{margin-top:-2px;font-size:10px;line-height:1;letter-spacing:.3px;color:var(--acc)}
.aipi-node-ch.off{color:var(--muted)}
.aipi-node-ch.online{color:var(--ok)}
.aipi-node-ch.offline{color:var(--muted)}
/* 主机：卡片本体只放图标 / 名字 / 占用数，6 个 Type-C 接口挂在 下、上、右 三条边上 */
.aipi-node.host{width:220px;height:168px;padding-top:16px;overflow:visible}
.aipi-host-body{display:flex;flex-direction:column;align-items:center;gap:5px;pointer-events:none}
        .aipi-host-body .ico{display:grid;place-items:center;color:var(--acc)}
        .aipi-host-body .nm{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary,inherit)}
        .aipi-host-body .sub{font-size:10px;color:var(--muted);letter-spacing:.3px}
        .aipi-builtin{margin-top:4px;display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border:1px solid var(--line);border-radius:999px;font-size:10px;color:var(--muted);background:var(--panel)}
        .aipi-builtin .ico{color:var(--acc)}
/* Type-C 接口：圆角小长条，贴在边上；标签朝卡片内侧 */
.aipi-socket{position:absolute;width:16px;height:8px;border-radius:5px;z-index:3;
  background:var(--panel);border:2px solid var(--dsw-alias-label-caption,#9aa8b8);cursor:crosshair}
.aipi-socket.on{background:var(--acc);border-color:var(--acc)}
.aipi-socket .lbl{position:absolute;font-size:9px;line-height:1;color:var(--muted);white-space:nowrap}
.aipi-socket.top{top:-4px;transform:translateX(-50%)}
.aipi-socket.top .lbl{left:50%;top:11px;transform:translateX(-50%) rotate(calc(var(--rot,0deg) * -1))}
.aipi-socket.bottom{bottom:-4px;transform:translateX(-50%)}
.aipi-socket.bottom .lbl{left:50%;bottom:11px;transform:translateX(-50%) rotate(calc(var(--rot,0deg) * -1))}
.aipi-socket.right{right:-6px;transform:translateY(-50%)}
.aipi-socket.right .lbl{right:17px;top:50%;transform:translateY(-50%) rotate(calc(var(--rot,0deg) * -1))}
.aipi-socket:hover{background:var(--acc);border-color:var(--acc)}
.aipi-port:hover{background:var(--acc);border-color:var(--acc)}
.aipi-wires{position:absolute;inset:0;overflow:visible;pointer-events:none}
.aipi-wire{fill:none;stroke:var(--acc);stroke-width:2;opacity:.75;pointer-events:stroke;cursor:pointer}
.aipi-wire:hover{opacity:1;stroke-width:3}
.aipi-wire.tmp{stroke-dasharray:4 4;opacity:.6;pointer-events:none}
/* 连接线：加粗透明命中区 + 选中态 */
.aipi-wire-hit{fill:none;stroke:transparent;stroke-width:16;pointer-events:stroke;cursor:pointer}
.aipi-wire.sel{opacity:1;stroke-width:3.5;filter:drop-shadow(0 0 3px var(--acc))}
.aipi-code{display:none;flex:1;overflow:auto;padding:14px 16px}
.aipi-code.show{display:block}
.aipi-code pre{margin:0 0 12px;background:var(--panel);border:1px solid var(--line);
  border-radius:8px;padding:12px 14px;font-family:var(--ds-font-family-code,Consolas,monospace);font-size:12px;line-height:1.7;
  overflow:auto}
.aipi-rules{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 14px;font-size:12px}
.aipi-rules .t{font-size:11px;color:var(--muted);margin-bottom:6px;letter-spacing:.4px}
.aipi-rule{display:flex;gap:8px;padding:2px 0}
.aipi-rule .k{width:14px;text-align:center}
.aipi-rule.ok .k{color:var(--ok)}.aipi-rule.bad .k{color:var(--danger)}
.aipi-rule .n{flex:1}
.aipi-rule .v{color:var(--muted)}
.aipi-f{margin-bottom:12px}
.aipi-f .lbl{font-size:11px;color:var(--muted);margin-bottom:3px}
.aipi-f .val{font-size:12px}
.aipi-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}
.aipi-chip{font-size:11px;padding:2px 7px;border-radius:5px;background:var(--acc-soft);color:var(--acc)}
.aipi-div{height:1px;background:var(--line);margin:12px 0}
.aipi-price{display:flex;align-items:baseline;gap:6px}
.aipi-price b{font-size:16px}
.aipi-buy{display:block;text-align:center;margin-top:6px;padding:7px;border-radius:8px;
  background:var(--dsw-alias-button-info-fill,var(--acc));color:var(--dsw-alias-label-primary-foreground,#fff);font-size:12px;text-decoration:none}
/* 状态提示：工作区顶部居中，从上往下弹出 */
.aipi-caps{position:absolute;right:12px;bottom:12px;width:300px;max-height:46%;overflow:auto;z-index:8;
  background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:11px;
  box-shadow:0 8px 24px rgba(0,0,0,.15)}
.aipi-caps .hd{display:flex;align-items:center;gap:5px;margin-bottom:4px}
.aipi-caps .hd b{font-size:12px}
.aipi-caps .tag{font-size:10px;padding:1px 6px;border-radius:6px;background:var(--acc-soft);color:var(--acc)}
.aipi-caps .tag.off{opacity:.6}
.aipi-caps .mini{margin-left:2px;font-size:10px;padding:2px 5px;border-radius:5px;border:1px solid var(--line)}
.aipi-caps .hd .mini:last-child{margin-left:auto}
.aipi-caps .src{margin-top:6px;font-weight:600;font-size:11px}
.aipi-caps .src.off{opacity:.55}
.aipi-caps .cap{display:flex;gap:6px;padding:1px 0;color:var(--muted)}
.aipi-caps .cap b{font-weight:600;color:inherit}
.aipi-caps .devst{border-bottom:1px solid var(--line);padding:2px 0 6px;margin-bottom:4px;line-height:1.55}
.aipi-caps .devst .err{color:var(--danger)}
.aipi-toast{position:absolute;left:50%;top:10px;transform:translateX(-50%);
  background:var(--panel);border:1px solid var(--line);border-top:3px solid var(--acc);
  border-radius:8px;padding:8px 14px;font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,.16);
  max-width:340px;z-index:9;animation:aipi-drop .18s ease-out}
@keyframes aipi-drop{from{opacity:0;transform:translate(-50%,-8px)}to{opacity:1;transform:translate(-50%,0)}}
.aipi-pop{position:absolute;top:44px;right:12px;z-index:8;background:var(--panel);
  border:1px solid var(--line);border-radius:10px;padding:12px 14px;width:250px;font-size:12px;
  box-shadow:0 10px 30px rgba(0,0,0,.15)}
.aipi-pop p{margin:4px 0;color:var(--muted);line-height:1.7}
.aipi-pop b{display:block;margin-bottom:6px}

/* ===== Direction A「焊盘丝印」visual layer (batch 1) ===== */
.aipi-wb{
  --bg:#08111C;--panel:#0C1828;--canvas:#08111C;--node:#0C1828;
  --line:#1C3350;--line2:#29496F;--nline:#29496F;--muted:#93A9C2;--faint:#7590AB;
  --acc:#4D9FFF;--acc-soft:rgba(77,159,255,.16);--grid:#182C46;
  --danger:#F06A5A;--danger-soft:rgba(240,106,90,.16);--ok:#5FD38A;--warn:#F2C14E;--blue2:#8CC0FF;
  font-size:14px;line-height:1.55;color:#E8F1FA;background:var(--bg);
}
.aipi-wb .aipi-tool{height:44px;padding-left:14px;background:var(--panel);border-bottom:1px solid var(--line);column-gap:10px}
.aipi-wb .aipi-tool-left,.aipi-wb .aipi-tool-right{gap:7px}
.aipi-wb .aipi-brand{display:flex;align-items:center;margin-right:4px;flex:none}
.aipi-wb .aipi-brand img{height:18px;width:auto;display:block}
@media (max-width:1279px){.aipi-wb .aipi-brand{display:none}}
.aipi-wb .aipi-btn{height:30px;padding:0 10px;border-radius:6px;border:1px solid var(--line2);background:transparent;color:#E8F1FA;font-size:12.5px;white-space:nowrap;transition:background .12s,border-color .12s,color .12s}
.aipi-wb .aipi-btn:hover{border-color:var(--acc);color:var(--blue2);background:#0F1D31}
.aipi-wb .aipi-btn.sm{height:28px;padding:0 9px;font-size:12px}
.aipi-wb .aipi-btn.primary{background:var(--acc);border-color:var(--acc);color:#061326;font-weight:600}
.aipi-wb .aipi-btn.primary:hover{background:var(--blue2);border-color:var(--blue2);color:#061326}
.aipi-wb .aipi-btn:disabled{opacity:.45;cursor:not-allowed}
.aipi-wb .aipi-proj-name{font-size:13px;color:#E8F1FA}
.aipi-wb .aipi-proj-wrap:hover{background:#102138}
.aipi-wb .aipi-proj-input{font-size:13px;background:var(--bg);border-color:var(--acc);border-radius:5px;height:26px}
.aipi-wb .aipi-recent{height:28px;border:1px solid var(--line2);border-radius:6px;background:var(--bg);color:#E8F1FA;font-size:11.5px;padding:0 5px}
.aipi-wb .aipi-saved-path{font-size:11px;color:var(--faint)}
.aipi-wb .aipi-seg{gap:3px;background:#0A1524;border:1px solid var(--line);border-radius:6px;padding:2px}
.aipi-wb .aipi-seg button{padding:3px 9px;border-radius:4px;font-size:12px;line-height:1.45}
.aipi-wb .aipi-seg button::after{display:none}
.aipi-wb .aipi-seg button.on{background:#102138;color:var(--blue2)}
.aipi-wb .aipi-seg.sm{gap:2px;background:transparent;border:0;padding:0}
.aipi-wb .aipi-seg.sm button{padding:4px 9px}
.aipi-wb .aipi-seg.sm button.on{background:#102138;color:var(--blue2)}
.aipi-wb .aipi-led{width:7px;height:7px;background:#3D536B}
.aipi-wb .aipi-led.on{background:var(--ok);box-shadow:0 0 0 3px rgba(95,211,138,.18),0 0 6px rgba(95,211,138,.45)}
/* left library */
.aipi-wb .aipi-col.left{background:var(--panel);border-right:1px solid var(--line)}
.aipi-wb .aipi-hd{padding:12px 12px 8px;font-size:13px;font-weight:600;color:#E8F1FA}
.aipi-wb .aipi-hd{gap:8px}
.aipi-wb .aipi-addbtn{height:26px;padding:0 9px;border-radius:6px;background:transparent;color:var(--blue2);border:1px solid var(--line2);font-size:11.5px;font-weight:400;margin-left:4px;margin-right:auto}
.aipi-wb .aipi-addbtn:hover{background:#102138;border-color:var(--acc)}
.aipi-wb .aipi-collapse-left{width:28px;height:28px;border-radius:6px;color:var(--muted)}
.aipi-wb .aipi-collapse-left:hover{background:#102138;color:var(--blue2)}
.aipi-wb .aipi-cats{padding:0 12px 8px;gap:4px}
.aipi-wb .aipi-cat{font-size:11.5px;padding:3px 9px;border-radius:999px;color:var(--muted);border:1px solid transparent}
.aipi-wb .aipi-cat:hover{color:#E8F1FA}
.aipi-wb .aipi-cat.on{background:#102138;color:var(--blue2);border-color:var(--line2)}
.aipi-wb .aipi-grid{flex:1;min-height:0;display:flex;flex-direction:column;gap:2px;padding:0 8px 12px;overflow-y:auto;overflow-x:hidden}
.aipi-wb .aipi-card,.aipi-wb .aipi-card.wide,.aipi-wb .aipi-card.host{display:flex;flex-direction:row;align-items:center;gap:9px;width:100%;min-height:42px;padding:4px 6px;border:1px solid transparent;border-radius:6px;background:transparent;box-shadow:none;transform:none;cursor:grab}
.aipi-wb .aipi-card:hover{background:#0F1D31;border-color:var(--line);transform:none}
.aipi-wb .aipi-card .thumb,.aipi-wb .aipi-card.host .thumb{order:1;width:30px;height:30px;flex:none;aspect-ratio:auto;border-radius:5px;background:var(--bg);border:1px solid var(--line);display:grid;place-items:center;color:var(--blue2);overflow:hidden}
.aipi-wb .aipi-card .thumb svg,.aipi-wb .aipi-card.host .thumb svg{width:20px!important;height:20px!important;stroke-width:2.2}
.aipi-wb .aipi-card .nm,.aipi-wb .aipi-card.host .nm{order:2;margin:0;font-size:13px;font-weight:500;text-align:left;color:#E8F1FA;min-width:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aipi-wb .aipi-card .tag{position:static;order:3;margin-left:auto;flex:none;font-size:11px;color:var(--faint);background:none;border:0;padding:0}
.aipi-wb .aipi-card.host .sm{font-size:11px;color:var(--faint)}
/* canvas + nodes + sockets */
.aipi-wb .aipi-stage{background:var(--bg)}
.aipi-wb .aipi-canvas{background-color:var(--bg);background-image:radial-gradient(var(--grid) 1px,transparent 1px);background-size:16px 16px}
.aipi-wb .aipi-empty{color:var(--muted);font-size:13px}
.aipi-wb .aipi-empty b{color:#E8F1FA;font-size:14px}
.aipi-wb .aipi-node .aipi-frame{border:1px solid var(--line2);border-radius:10px;background:var(--node);box-shadow:none}
.aipi-wb .aipi-node:hover .aipi-frame{border-color:#3D6FA8}
.aipi-wb .aipi-node.sel .aipi-frame{border-color:var(--acc);box-shadow:0 0 0 3px rgba(77,159,255,.16);background:#102138}
.aipi-wb .aipi-node.flow .aipi-frame{border-color:var(--acc);box-shadow:0 0 0 4px rgba(77,159,255,.16)}
.aipi-wb .aipi-node.host .aipi-frame{background:var(--node)}
.aipi-wb .aipi-node-ico{color:var(--blue2)}
.aipi-wb .aipi-node-ico svg{stroke-width:2.2}
.aipi-wb .aipi-node-nm{font-size:12px;color:#E8F1FA}
.aipi-wb .aipi-node-ch{font-size:11px;color:var(--blue2);letter-spacing:.2px}
.aipi-wb .aipi-node-ch.off,.aipi-wb .aipi-node-ch.offline{color:var(--faint)}
.aipi-wb .aipi-host-body .ico{color:var(--blue2)}
.aipi-wb .aipi-host-body .nm{font-size:14px;color:#E8F1FA}
.aipi-wb .aipi-host-body .sub{font-size:11.5px;color:var(--muted)}
.aipi-wb .aipi-builtin{margin-top:6px;font-size:11px;padding:3px 8px;border-color:#2E4A22;background:#1A2B14;color:#B9D894}
.aipi-wb .aipi-builtin .ico{color:#B9D894}
.aipi-wb .aipi-node .aipi-del{top:5px;right:5px;width:18px;height:18px;background:var(--panel);border-color:var(--line);color:var(--muted)}
.aipi-wb .aipi-socket{width:16px;height:8px;background:var(--bg);border:2px solid #5E7C9E;border-radius:5px}
.aipi-wb .aipi-socket.on{background:var(--acc);border-color:var(--acc);box-shadow:0 0 0 2px rgba(77,159,255,.18)}
.aipi-wb .aipi-socket:hover{background:var(--blue2);border-color:var(--blue2)}
.aipi-wb .aipi-socket .lbl{font-size:10px;color:var(--muted)}
.aipi-wb .aipi-socket.on .lbl{color:var(--blue2)}
.aipi-wb .aipi-plug{width:16px;height:8px;background:var(--bg);border:2px solid #5E7C9E;border-radius:5px}
.aipi-wb .aipi-plug.on,.aipi-wb .aipi-plug:hover{background:var(--acc);border-color:var(--acc)}
.aipi-wb .aipi-wire{stroke:var(--acc);stroke-width:1.8;opacity:.85}
.aipi-wb .aipi-wire:hover{opacity:1;stroke-width:2.6}
.aipi-wb .aipi-wire.sel{opacity:1;stroke-width:3;filter:drop-shadow(0 0 3px var(--acc))}
/* right properties */
.aipi-wb .aipi-col.right{background:var(--panel);border-left:1px solid var(--line)}
.aipi-wb .aipi-right-body{padding:0 14px 14px}
.aipi-wb .aipi-f .lbl{font-size:11.5px;color:var(--faint);letter-spacing:.02em}
.aipi-wb .aipi-f .val{font-size:13px;color:#E8F1FA}
.aipi-wb .aipi-chips{gap:5px;margin-top:5px}
.aipi-wb .aipi-chip{font-size:11px;padding:3px 7px;border-radius:4px;background:#0F1D31;border:1px solid var(--line);color:var(--muted)}
.aipi-wb .aipi-div{background:var(--line);margin:12px 0}
.aipi-wb .aipi-price b{font-size:16px;color:#E8F1FA}
.aipi-wb .aipi-price span{font-size:11px!important;color:var(--faint)!important}
.aipi-wb .aipi-buy{margin-top:8px;padding:8px;border-radius:6px;background:transparent;border:1px solid var(--line2);color:var(--blue2);font-size:12px}
.aipi-wb .aipi-buy:hover{background:#102138;border-color:var(--acc)}
/* logic dock */
.aipi-wb .aipi-logic{background:#0A1524;border-top:1px solid var(--line)}
.aipi-wb .aipi-logic-resizer:hover{background:rgba(77,159,255,.16)}
.aipi-wb .aipi-logic-hd{height:42px;padding:0 16px;gap:10px;background:#0A1524;border-bottom:1px solid var(--line);font-size:13px}
.aipi-wb .aipi-logic-hd .n{font-size:12px;color:var(--faint)}
.aipi-wb .aipi-logic-hd .aipi-sp{margin:0}
.aipi-wb .aipi-logic-body{padding:12px 16px 10px}
.aipi-wb .aipi-w1row{font-size:12px;color:var(--muted);gap:12px;margin-bottom:10px}
.aipi-wb .aipi-w1row .lbl{color:#E8F1FA;font-weight:600}
.aipi-wb .aipi-w1row input,.aipi-wb .aipi-w1row select{height:28px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:#E8F1FA;font-size:12px;padding:2px 7px}
.aipi-wb .aipi-w1row .hint{font-size:11.5px;color:var(--faint);opacity:1}
.aipi-wb .aipi-lgroups{max-width:1560px;margin:0 auto;width:100%;display:flex;flex-direction:column;gap:8px}
.aipi-wb .aipi-lgroup{border:1px solid var(--line2);border-radius:8px;background:var(--panel);padding:12px 14px}
.aipi-wb .aipi-lgroup.clickable:hover{border-color:var(--acc)}
.aipi-wb .aipi-lwhen{font-size:13.5px;gap:8px}
.aipi-wb .aipi-lwhen .ev{color:#E8F1FA;font-weight:600}
.aipi-wb .aipi-lwhen .who{color:var(--muted)}
.aipi-wb .aipi-lwhen .ch{font-size:11.5px;color:var(--faint)}
.aipi-wb .aipi-lthen{gap:6px;margin-top:8px;padding-left:24px}
.aipi-wb .aipi-laction{font-size:12px;padding:4px 9px;border-radius:5px;background:#102138;color:var(--blue2);border:1px solid var(--line2)}
.aipi-wb .aipi-laction em{font-size:11px;color:var(--muted)}
.aipi-wb .aipi-laction.on{background:var(--acc);color:#061326;border-color:var(--acc)}
.aipi-wb .aipi-laction.on em{color:#061326;opacity:.8}
.aipi-wb .aipi-ruleedit,.aipi-wb .aipi-ruledel{width:24px;height:24px;border-radius:5px;font-size:13px}
.aipi-wb .aipi-ruleedit:hover{background:#102138;color:var(--blue2)}
.aipi-wb .aipi-ruledraft{background:#0A1524;border:1px dashed var(--line2);border-radius:8px;padding:10px 12px;gap:8px;margin-bottom:10px}
.aipi-wb .aipi-ruledraft .lbl,.aipi-wb .aipi-pfield{font-size:12px;color:var(--muted)}
.aipi-wb .aipi-ruledraft select,.aipi-wb .aipi-pfield input[type="number"],.aipi-wb .aipi-pfield input[type="text"]{height:28px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:#E8F1FA;font-size:12px;padding:2px 7px}
.aipi-wb .aipi-logic-note{font-size:12px;color:var(--faint)}
.aipi-wb .aipi-flow-wrap{max-height:186px}
.aipi-wb .aipi-fnode{border:1px solid var(--line2);border-radius:8px;background:var(--panel)}
.aipi-wb .aipi-fnode .t1{font-size:13px;color:#E8F1FA}
.aipi-wb .aipi-fnode .t2{font-size:11px;color:var(--faint)}
.aipi-wb .aipi-fnode .ch{font-size:10px;color:var(--muted)}
/* code view + floating device panel + toast + dialog */
.aipi-wb .aipi-code pre{background:var(--panel);border:1px solid var(--line);color:#C9D9EE;font-size:12.5px}
.aipi-wb .aipi-rules{background:var(--panel);border:1px solid var(--line2);border-radius:8px;padding:12px 14px;font-size:12.5px}
.aipi-wb .aipi-rules .t{font-size:12px;color:var(--faint)}
.aipi-wb .aipi-caps{background:var(--panel);border:1px solid var(--line2);border-radius:10px;font-size:12px;box-shadow:0 14px 40px rgba(0,0,0,.45);width:330px}
.aipi-wb .aipi-caps .hd b{font-size:13px}
.aipi-wb .aipi-caps .tag{font-size:11px;padding:2px 7px;border-radius:999px;background:#102138;color:var(--blue2)}
.aipi-wb .aipi-caps .mini{font-size:11px;padding:3px 7px;border-radius:5px;border:1px solid var(--line2);color:var(--muted)}
.aipi-wb .aipi-caps .mini:hover{border-color:var(--acc);color:var(--blue2)}
.aipi-wb .aipi-caps .src{font-size:12px}
.aipi-wb .aipi-caps .cap{font-size:11.5px}
.aipi-wb .aipi-toast{background:var(--panel);border:1px solid var(--line2);border-top:3px solid var(--acc);border-radius:8px;padding:9px 14px;font-size:12.5px;color:#E8F1FA;max-width:360px;box-shadow:0 12px 34px rgba(0,0,0,.45)}
.aipi-wb .aipi-mask{background:rgba(2,6,12,.58)}
.aipi-wb .aipi-dialog{border:1px solid var(--line2);border-radius:12px;background:var(--panel);box-shadow:0 24px 70px rgba(0,0,0,.55)}
.aipi-wb .aipi-dialog-title{font-size:16px;color:#E8F1FA}
.aipi-wb .aipi-dialog-desc{font-size:13px;color:var(--muted)}
.aipi-wb .aipi-dialog-input{height:36px;border:1px solid var(--line2);border-radius:6px;background:var(--bg);color:#E8F1FA;font-size:13px}
.aipi-wb .aipi-dialog-input:focus{border-color:var(--acc);box-shadow:0 0 0 2px rgba(77,159,255,.16)}
.aipi-wb .aipi-dialog-run{min-height:36px;border-radius:6px;background:var(--acc);color:#061326;font-size:13.5px;font-weight:600}
.aipi-wb .aipi-dialog-run:hover:not(:disabled){background:var(--blue2)}
/* chat column */
.aipi-wb .aipi-col.chat{background:#0A1524;border-left:1px solid var(--line)}
.aipi-wb .aipi-col.chat.drawer{box-shadow:-16px 0 40px rgba(0,0,0,.45);border-left:1px solid var(--line2);min-width:220px}
.aipi-wb .aipi-col.chat.drawer.closed{box-shadow:none}
.aipi-wb .aipi-chat-scrim{position:absolute;inset:0;background:rgba(2,6,12,.38);z-index:24}
.aipi-wb .aipi-resizer.chat-rz.closed{opacity:0;pointer-events:none}
.aipi-wb .aipi-btn.aipi-chat-toggle.on{background:#102138;border-color:var(--acc);color:var(--blue2)}
.aipi-wb .aipi-status{display:flex;align-items:center;gap:20px;height:36px;flex:none;padding:0 16px;background:#0A1524;border-bottom:1px solid var(--line);font-size:12px;color:var(--muted);overflow:hidden;white-space:nowrap}
.aipi-wb .aipi-status .st-item{display:flex;align-items:center;gap:6px;min-width:0}
.aipi-wb .aipi-status .st-item svg{color:var(--faint);flex:none}
.aipi-wb .aipi-status .st-item b{font:500 12px Consolas,monospace;color:#E8F1FA}
.aipi-wb .aipi-status .st-item.on svg{color:var(--ok)}
.aipi-wb .aipi-status .st-item.warn svg,.aipi-wb .aipi-status .st-item.warn b{color:var(--red)}
.aipi-wb .aipi-status .st-item.err{color:var(--red)}
.aipi-wb input[type=number]{appearance:textfield;-moz-appearance:textfield}
.aipi-wb input[type=number]::-webkit-inner-spin-button,.aipi-wb input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.aipi-wb .aipi-chat-toggle{display:inline-flex}
.aipi-wb .aipi-deploy-badge{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#061326;color:var(--blue2);font:600 11px Consolas,monospace;margin-left:5px}
.aipi-wb .aipi-deploy-dialog{width:min(580px,100%);padding-bottom:18px}
.aipi-wb .aipi-deploy-body{display:flex;flex-direction:column;gap:12px;padding:0 24px;min-width:0}
.aipi-wb .aipi-deploy-target{display:flex;align-items:center;gap:8px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:#0A1524;font-size:13px;color:#E8F1FA}
.aipi-wb .aipi-deploy-dim{color:var(--faint);font-size:12px;margin-left:auto}
.aipi-wb .aipi-deploy-chips{display:flex;gap:8px;flex-wrap:wrap}
.aipi-wb .aipi-deploy-chips span{font-size:12px;padding:4px 9px;border:1px solid var(--line);border-radius:6px;color:var(--muted);background:#0A1524}
.aipi-wb .aipi-deploy-pending{font-size:12.5px;padding:9px 11px;border-radius:7px;border:1px solid #4A3D16;background:#1C1806;color:var(--warn);line-height:1.55}
.aipi-wb .aipi-deploy-pending.ok{border-color:#28513A;background:#10251B;color:var(--ok)}
.aipi-wb .aipi-deploy-steps{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#0A1524}
.aipi-wb .aipi-deploy-step{display:flex;align-items:center;gap:12px;padding:10px 12px;border-bottom:1px solid var(--line);font-size:13px;color:var(--muted)}
.aipi-wb .aipi-deploy-step:last-child{border-bottom:0}
.aipi-wb .aipi-deploy-step .num{width:24px;height:24px;border-radius:50%;border:1px solid var(--line2);display:grid;place-items:center;font:11px Consolas,monospace;color:var(--faint);flex:none}
.aipi-wb .aipi-deploy-step .txt{flex:1;color:#E8F1FA}
.aipi-wb .aipi-deploy-step .st{font-size:12px;color:var(--faint)}
.aipi-wb .aipi-deploy-step.active{background:#102138}
.aipi-wb .aipi-deploy-step.active .num{border-color:var(--acc);color:var(--blue2)}
.aipi-wb .aipi-deploy-step.active .st{color:var(--blue2)}
.aipi-wb .aipi-deploy-step.done .num{background:var(--ok);border-color:var(--ok);color:#061326}
.aipi-wb .aipi-deploy-step.done .st{color:var(--ok)}
.aipi-wb .aipi-deploy-step.error .num{border-color:var(--red);color:var(--red)}
.aipi-wb .aipi-deploy-step.error .st{color:var(--red)}
.aipi-wb .aipi-deploy-result{padding:10px 12px;border-radius:7px;border:1px solid var(--line);background:#0A1524;font-size:12.5px;line-height:1.6}
.aipi-wb .aipi-deploy-result.ok{color:var(--ok);border-color:#28513A;background:#10251B}
.aipi-wb .aipi-deploy-result.err{color:var(--red);border-color:#5A2A26;background:#251312}
.aipi-wb .aipi-deploy-result.pending{color:var(--warn);border-color:#4A3D16;background:#1C1806}
.aipi-wb .aipi-deploy-stepnow{font-size:12px;color:var(--faint)}
.aipi-wb .aipi-deploy-foot{flex-direction:row;justify-content:flex-end;gap:10px;padding-top:4px}
/* logic panel: structured rule draft + tidy rule cards */
.aipi-wb .aipi-logic-body{padding:12px 16px 14px;display:flex;flex-direction:column;gap:10px}
.aipi-wb .aipi-w1row{margin-bottom:0;padding:0 2px;gap:10px;font-size:12px}
.aipi-wb .aipi-w1row label{gap:6px}
.aipi-wb .aipi-w1row input{width:84px;height:28px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:#E8F1FA;font:12px Consolas,monospace;text-align:center}
.aipi-wb .aipi-rd-info{margin-left:auto;font-size:11.5px;color:var(--faint);border-bottom:1px dashed var(--line2);cursor:help}
.aipi-wb .aipi-ruledraft{display:flex;flex-direction:column;align-items:stretch;gap:8px;max-width:1180px;width:100%;margin:0 auto;padding:12px 16px;background:var(--panel);border:1px solid var(--line2);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.25)}
.aipi-wb .aipi-ruledraft .rd-head{display:flex;align-items:baseline;gap:10px}
.aipi-wb .aipi-ruledraft .rd-head b{font-size:14px;color:#E8F1FA}
.aipi-wb .aipi-ruledraft .rd-sub{font-size:12px;color:var(--faint)}
.aipi-wb .aipi-ruledraft .rd-section{display:flex;flex-direction:column;gap:6px}
.aipi-wb .aipi-ruledraft .rd-sec-head{display:flex;align-items:baseline;gap:10px}
.aipi-wb .aipi-ruledraft .rd-sec-title{font-size:12px;color:var(--faint);font-weight:600;letter-spacing:.02em}
.aipi-wb .aipi-ruledraft .rd-line{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap}
.aipi-wb .aipi-ruledraft .rd-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)}
.aipi-wb .aipi-ruledraft select,.aipi-wb .aipi-ruledraft input[type=number],.aipi-wb .aipi-ruledraft input[type=text]{height:32px;border-radius:6px;border:1px solid var(--line2);background:var(--bg);color:#E8F1FA;font-size:13px;padding:0 8px;outline:none}
.aipi-wb .aipi-ruledraft select{min-width:176px;padding-right:22px}
.aipi-wb .aipi-ruledraft select:focus,.aipi-wb .aipi-ruledraft input:focus{border-color:var(--acc);box-shadow:0 0 0 2px rgba(77,159,255,.16)}
.aipi-wb .aipi-ruledraft .rd-arrow{color:var(--faint);padding-bottom:8px;font-size:14px}
.aipi-wb .aipi-ruledraft .rd-static{height:32px;display:inline-flex;align-items:center;padding:0 10px;border:1px dashed var(--line2);border-radius:6px;font-size:12px;color:var(--muted)}
.aipi-wb .aipi-ruledraft .rd-group{border:1px solid var(--line);border-radius:8px;background:#0A1524;padding:8px 10px;display:flex;flex-direction:column;gap:6px}
.aipi-wb .aipi-ruledraft .rd-group-hd{display:flex;align-items:center;gap:8px}
.aipi-wb .aipi-ruledraft .rd-group-name{font:600 12px Consolas,monospace;color:var(--blue2);border:1px solid var(--line2);border-radius:4px;padding:2px 7px}
.aipi-wb .aipi-ruledraft .rd-group-note{font-size:12px;color:var(--faint)}
.aipi-wb .aipi-ruledraft .rd-group-actions{margin-left:auto;display:flex;gap:6px}
.aipi-wb .aipi-ruledraft .rd-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.aipi-wb .aipi-ruledraft .rd-not{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--muted);white-space:nowrap}
.aipi-wb .aipi-ruledraft input[type=checkbox]{accent-color:var(--acc);width:15px;height:15px}
.aipi-wb .aipi-ruledraft .rd-col-field{flex:0 1 320px;min-width:220px;max-width:380px}.aipi-wb .aipi-ruledraft .rd-col-cmp{width:88px;min-width:88px}.aipi-wb .aipi-ruledraft .rd-col-val{width:110px;min-width:110px;font-family:Consolas,monospace;text-align:center}.aipi-wb .aipi-ruledraft .rd-val-wrap{display:inline-flex;align-items:center;gap:6px}.aipi-wb .aipi-ruledraft .rd-unit{font:12px Consolas,monospace;color:var(--muted)}
.aipi-wb .aipi-ruledraft .rd-row-del{width:28px;height:28px;border-radius:5px;color:var(--faint);display:grid;place-items:center}
.aipi-wb .aipi-ruledraft .rd-row-del:hover{color:var(--red);background:rgba(240,106,90,.12)}
.aipi-wb .aipi-ruledraft .rd-empty{font-size:12px;color:var(--faint);padding:2px 0}
.aipi-wb .aipi-ruledraft .rd-add-group{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.aipi-wb .aipi-ruledraft .rd-hint{font-size:11.5px;color:var(--faint)}
.aipi-wb .aipi-ruledraft .rd-hint.rd-warn{color:var(--warn)}
.aipi-wb .aipi-ruledraft .rd-param select,.aipi-wb .aipi-ruledraft .rd-param input{min-width:96px}
.aipi-wb .aipi-ruledraft .rd-sec-title{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--muted)}
.aipi-wb .aipi-ruledraft .rd-step{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;border:1px solid var(--line2);background:#102138;color:var(--blue2);font:600 11px Consolas,monospace}
.aipi-wb .aipi-ruledraft .rd-preview{display:flex;flex-direction:column;gap:2px;padding:7px 10px;border:1px solid var(--line2);border-radius:8px;background:#0A1524}
.aipi-wb .aipi-ruledraft .rd-prev-label{font-size:11px;color:var(--faint);font-weight:600;letter-spacing:.04em}
.aipi-wb .aipi-ruledraft .rd-prev-text{font-size:13px;line-height:1.5;color:#E8F1FA}
.aipi-wb .aipi-ruledraft .rd-suffix{align-self:flex-end;padding-bottom:8px;font-size:12px;color:var(--muted)}
.aipi-wb .aipi-ruledraft .rd-empty-cond{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:2px 0}
.aipi-wb .aipi-ruledraft .rd-groups{display:flex;flex-direction:column;gap:8px}
.aipi-wb .aipi-ruledraft .rd-or{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--faint);margin:1px 0}
.aipi-wb .aipi-ruledraft .rd-or::before,.aipi-wb .aipi-ruledraft .rd-or::after{content:'';flex:1;height:1px;background:var(--line)}
.aipi-wb .aipi-ruledraft .rd-group-foot{display:flex;align-items:center;gap:8px;padding-top:2px}
.aipi-wb .aipi-rd-info.rd-warn{color:var(--warn)}
.aipi-wb .aipi-ruledraft .rd-foot{display:flex;justify-content:flex-end;gap:8px;border-top:1px solid var(--line);padding-top:8px}
.aipi-wb .aipi-lgroups{max-width:1180px;margin:0 auto;display:flex;flex-direction:column;gap:8px;width:100%}
.aipi-wb .aipi-lgroup{display:flex;flex-direction:column;gap:10px;padding:14px 16px;border:1px solid var(--line2);border-radius:8px;background:var(--panel);max-width:1180px;width:100%;margin:0 auto;box-sizing:border-box}
.aipi-wb .aipi-lrow{display:flex;align-items:center;gap:10px}
.aipi-wb .aipi-lwhen{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.aipi-wb .aipi-lwhen .ico{width:30px;height:30px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--blue2);display:grid;place-items:center;flex:none}
.aipi-wb .aipi-lwhen-txt{display:flex;flex-direction:column;gap:1px;min-width:0}
.aipi-wb .aipi-lwhen-main{display:flex;align-items:baseline;gap:8px;white-space:nowrap}
.aipi-wb .aipi-lwhen .who,.aipi-wb .aipi-lwhen .ev{font-size:13.5px;color:#E8F1FA;font-weight:600}
.aipi-wb .aipi-lwhen .ch{font:11px Consolas,monospace;color:var(--faint);margin-left:0}
.aipi-wb .aipi-rule-actions{display:flex;align-items:center;gap:4px;margin-left:auto;flex:none}
.aipi-wb .aipi-ruleedit,.aipi-wb .aipi-ruledel{width:28px;height:28px;padding:0;margin:0;border-radius:5px;display:grid;place-items:center;color:var(--muted);font-size:12px;line-height:1}
.aipi-wb .aipi-ruleedit:hover{background:#102138;color:var(--blue2)}
.aipi-wb .aipi-ruledel:hover{background:rgba(240,106,90,.12);color:var(--red)}
.aipi-wb .aipi-lflow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding-left:40px}
.aipi-wb .aipi-lcond{font:13px Consolas,monospace;padding:6px 10px;border-radius:5px;background:#1C1806;border:1px solid #4A3D16;color:var(--warn)}
.aipi-wb .aipi-lcond.none{background:#0F1D31;border-color:var(--line);color:var(--muted);font-family:inherit}
.aipi-wb .aipi-larrow{color:var(--faint)}
.aipi-wb .aipi-lthen{margin:0;padding:0;display:flex;gap:6px;flex-wrap:wrap}
.aipi-wb .aipi-laction{font-size:12.5px;padding:6px 10px;border-radius:5px;background:#102138;color:var(--blue2);border:1px solid var(--line2)}
.aipi-wb .aipi-laction em{font-size:11px;color:var(--muted);font-family:Consolas,monospace}

/* scrollbars */
.aipi-wb *{scrollbar-width:thin;scrollbar-color:#29496F transparent}
.aipi-wb *::-webkit-scrollbar{width:8px;height:8px}
.aipi-wb *::-webkit-scrollbar-thumb{background:#29496F;border-radius:4px}
.aipi-wb *::-webkit-scrollbar-track{background:transparent}
@media (prefers-reduced-motion: reduce){.aipi-wb *{animation:none!important;transition:none!important}}
`;

        /** 注入样式表（只注入一次，按 id 去重）。 */
        function useStyle() {
            React.useEffect(() => {
                if (document.getElementById('aipi-wb-style')) return;
                const el = document.createElement('style');
                el.id = 'aipi-wb-style';
                el.textContent = CSS;
                document.head.appendChild(el);
            }, []);
        }

        /** 内联图标。 */
        function Ico(props) {
            return h('span', {
                className: props.cls || '',
                style: props.style,
                dangerouslySetInnerHTML: { __html: iconSvg(props.name, props.size || 20) },
            });
        }

        // ── 主面板 ────────────────────────────────────────────────────────
        function Workbench(props) {
            useStyle();

            // 语言跟随 DSH：读 <html lang>，宿主切语言时自动重渲染
            const [lang, setLang] = React.useState(pickLang);
            React.useEffect(() => {
                const html = document.documentElement;
                const obs = new MutationObserver(() => setLang(pickLang()));
                obs.observe(html, { attributes: true, attributeFilter: ['lang'] });
                return () => obs.disconnect();
            }, []);
            const t = React.useCallback((key, vars) => {
                const pack = STRINGS[lang] || STRINGS.zh;
                let s = pack[key];
                if (s == null) s = STRINGS.zh[key];
                if (s == null) return key;
                if (vars) Object.keys(vars).forEach((k) => { s = s.split('{' + k + '}').join(String(vars[k])); });
                return s;
            }, [lang]);
            /** 目录条目的本地化视图（缺 *En 字段回退中文） */
            const catLabel = React.useCallback((c) => ({ '全部': t('catAll'), '传感器': t('catSensor'), '控制类': t('catControl'), '主机': t('catHost'), '电机类': t('catMotor'), 'AI语音': t('catVoice') }[c] || c), [t]);
            const pl = React.useCallback((p) => (lang === 'zh' || !p ? p : Object.assign({}, p, {
                name: p.nameEn || p.name,
                cat: p.catEn || p.cat,
                desc: p.descEn || p.desc,
                author: p.authorEn || p.author,
            })), [lang]);

            const [filter, setFilter] = React.useState('全部');
            // 每个插件占主机一路 UART（node.uart = 1..6）；主机自己不需要 uart
            const [nodes, setNodes] = React.useState(() => [
                { uid: 'n2', id: 'aipi-hub', x: 172, y: 150 },
                { uid: 'n1', id: 'axk-radar', x: 16, y: 40, uart: 1 },
                { uid: 'n3', id: 'axk-light', x: 16, y: 180, uart: 2 },
                { uid: 'n4', id: 'axk-wv01-32s', x: 16, y: 316, uart: 3 },
            ]);
            const [sel, setSel] = React.useState('n1');
            // 左侧插件栏里点中的卡片（还没放到画布），右侧同样显示它的属性
            const [cardSel, setCardSel] = React.useState(null);
            // 选中的连接线（值是被连插件的 uid）；Delete 断开它
            const [wireSel, setWireSel] = React.useState(null);
            // 工程文件状态
            const [projName, setProjName] = React.useState(''); // 空 = 未命名（显示时按当前语言补）
            const [dirty, setDirty] = React.useState(false);
            const [linkedName, setLinkedName] = React.useState(''); // 已绑定到磁盘文件的文件名
            const [editing, setEditing] = React.useState(false);     // 工程名是否在改名中
            const [draft, setDraft] = React.useState('');
            const fileRef = React.useRef(null);      // File System Access 句柄
            const savedTextRef = React.useRef('');   // 最近一次落盘的工程文本，用来判断是否真有改动
            // 独立 Electron 版：与上次显式保存/打开的 .aipi 内容（不含时间戳）比较来判断 dirty。
            const [savedPath, setSavedPath] = React.useState('');
            const [savedFingerprint, setSavedFingerprint] = React.useState(null);
            const pendingBaselineRef = React.useRef(false);
            const [recentFiles, setRecentFiles] = React.useState([]);
            const [mode, setMode] = React.useState('preview');
            const [connected, setConnected] = React.useState(false);
            const [portPath, setPortPath] = React.useState('');
            const [scanning, setScanning] = React.useState(false);
            const [reconnecting, setReconnecting] = React.useState(false);
            const [pushing, setPushing] = React.useState(false);
            const [pushStep, setPushStep] = React.useState('');
            const [deployOpen, setDeployOpen] = React.useState(false);
            const [deployStage, setDeployStage] = React.useState(-1);
            const [deployResult, setDeployResult] = React.useState(null);
            const [deployMode, setDeployMode] = React.useState('hot');
            const [deployedBaseline, setDeployedBaseline] = React.useState(null);
            const transferIdRef = React.useRef(1);
            const deviceStateGen = React.useRef(0);
            const [capabilities, setCapabilities] = React.useState(null);
            const [liveStates, setLiveStates] = React.useState({});
            const reportBusyRef = React.useRef(false);
            const pushBusyRef = React.useRef(false); // 下发/热加载期间暂停 state/capability 轮询，避免与 program.reload 抢 host 通道
            const [deviceState, setDeviceState] = React.useState(null);
            const [toast, setToast] = React.useState('');
            const SUPPORT_URL = 'https://aipi.ai-thinker.com';
            // 逻辑面板（只读预览）：展开状态、当前高亮规则、仿真轨迹
            const [logicOpen, setLogicOpen] = React.useState(true);
            const [runningLogic, setRunningLogic] = React.useState(false);
            const [activeRule, setActiveRule] = React.useState(null);
            const [flow, setFlow] = React.useState(null);
            const [trace, setTrace] = React.useState([]);
            const [logicView, setLogicView] = React.useState('cards'); // cards | flow
            // 逻辑 dock 高度：可上下拖动调整
            const [logicH, setLogicH] = React.useState(220);
            const [logicDrag, setLogicDrag] = React.useState(null);
            const logicTimer = React.useRef(null);
            // 用户规则（可编辑、会写进 .aipi）；为空时退回自动推断
            const [userRules, setUserRules] = React.useState([]);
            const [w1ThresholdRaw, setW1ThresholdRaw] = React.useState(3000);
            const [w1PeriodMs, setW1PeriodMs] = React.useState(1000);
            const [w1LowColor, setW1LowColor] = React.useState('blue');
            const [ruleDraft, setRuleDraft] = React.useState(null);
            // 打开规则编辑时自动展开逻辑面板，避免表单被折叠高度截断
            React.useEffect(() => {
                if (ruleDraft) { setLogicOpen(true); setLogicH((v) => Math.max(v || 0, 520)); }
            }, [ruleDraft]);
            // 右栏对话宽度：默认 604，可拖分隔条调整
            const [chatW, setChatW] = React.useState(604);
            // 右栏 AI 对话可隐藏（本轮外部 Agent 走 MCP，内嵌对话暂不展示）；状态仅本机持久化。
            const [chatHidden, setChatHidden] = React.useState(() => {
                try { return window.localStorage.getItem('aipi.chatHidden') !== '0'; } catch (e) { return true; }
            });
            // 窄窗口不渲染“隐藏/显示 AI 助手”按钮，避免工具栏在 1180/1024 宽被挤换行（B-03）。
            const [compactToolbar, setCompactToolbar] = React.useState(() => {
                try { return window.innerWidth < 1280; } catch (e) { return false; }
            });
            const [resize, setResize] = React.useState(null);
            // 左栏插件库宽度：默认 232，同样可拖
            const [leftW, setLeftW] = React.useState(232);
            const [leftCollapsed, setLeftCollapsed] = React.useState(false); // 插件栏折叠成窄轨
            const [leftResize, setLeftResize] = React.useState(null);
            React.useEffect(() => () => {
                if (logicTimer.current) clearTimeout(logicTimer.current);
            }, []);
            React.useEffect(() => {
                const onWinResize = () => setCompactToolbar(window.innerWidth < 1280);
                window.addEventListener('resize', onWinResize);
                return () => window.removeEventListener('resize', onWinResize);
            }, []);

            // 画布平移（鼠标中键拖）：只影响显示，不改节点坐标
            const [pan, setPan] = React.useState({ x: 0, y: 0 });
            const [panning, setPanning] = React.useState(null);
            const [drag, setDrag] = React.useState(null); // 连线拖拽中
            const [move, setMove] = React.useState(null); // 节点拖动中

            const canvasRef = React.useRef(null);
            const rootRef = React.useRef(null);
            const deployDialogRef = React.useRef(null);
            // 初始/载入工程时把节点整组居中到可视画布（只改视口平移，不改节点坐标）
            const nodeKey = nodes.map((n) => n.uid).join(',');
            const nodesRef = React.useRef(nodes);
            nodesRef.current = nodes;
            React.useEffect(() => {
                if (!nodeKey) return undefined;
                const cv = canvasRef.current;
                const stage = cv && cv.parentElement;
                if (!stage) return undefined;
                let raf = 0;
                const fit = () => {
                    cancelAnimationFrame(raf);
                    raf = requestAnimationFrame(() => {
                        const sw = stage.clientWidth, sh = stage.clientHeight;
                        if (!sw || !sh) return;
                        const list = nodesRef.current;
                        if (!list.length) return;
                        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                        list.forEach((n) => {
                            const w = n.id === 'aipi-hub' ? HOST_W : NW;
                            const hh = n.id === 'aipi-hub' ? HOST_H : NH;
                            minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
                            maxX = Math.max(maxX, n.x + w); maxY = Math.max(maxY, n.y + hh);
                        });
                        const pad = 36;
                        const dx = Math.round(sw / 2 - (minX + maxX) / 2);
                        const dy = Math.round(sh / 2 - (minY + maxY) / 2);
                        if (minX < pad || maxX > sw - pad || minY < pad || maxY > sh - pad) {
                            setPan({ x: dx, y: dy });
                        }
                    });
                };
                fit();
                const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
                if (ro) ro.observe(stage);
                return () => { if (ro) ro.disconnect(); cancelAnimationFrame(raf); };
            }, [nodeKey]);
            const uidRef = React.useRef(100);
            const toastTimer = React.useRef(null);

            // 对话栏默认宽度跟着容器走：1280 这种窄窗口下写死 604 会把画布压没。
            // 预算 = 容器宽 - 左栏 - 属性栏 264 - 给画布的 300
            const fitChat = React.useCallback((avail, left) => {
                const w = avail || 1200;
                const l = left || 232;
                return Math.max(220, Math.min(604, Math.round(w - l - 264 - 420)));
            }, []);

            // 首次挂载按容器宽度定一次对话栏宽度
            React.useEffect(() => {
                const el = rootRef.current;
                if (!el) return;
                setChatW(fitChat(el.clientWidth, 232));
            }, [fitChat]);

            // 窗口缩小时，按当前可见宽度重新约束已恢复/拖动过的对话栏，避免工具栏被挤压。
            React.useEffect(() => {
                const onResize = () => {
                    const el = rootRef.current;
                    if (!el) return;
                    setChatW((w) => Math.min(w, fitChat(el.clientWidth, leftW)));
                };
                window.addEventListener('resize', onResize);
                return () => window.removeEventListener('resize', onResize);
            }, [fitChat, leftW]);

            const say = React.useCallback((msg) => {
                setToast(msg);
                if (toastTimer.current) clearTimeout(toastTimer.current);
                toastTimer.current = setTimeout(() => setToast(''), 2600);
            }, []);
            const toggleChat = React.useCallback(() => {
                const next = !chatHidden;
                setChatHidden(next);
                try { window.localStorage.setItem('aipi.chatHidden', next ? '1' : '0'); } catch (e) { /* ignore */ }
                if (!next && rootRef.current) {
                    setChatW(fitChat(rootRef.current.clientWidth, leftW));
                }
            }, [chatHidden, fitChat, leftW]);
            /** 两个矩形（带内边距）是否重叠 */
            const hits = (a, b, pad) => {
                const p = pad || 0;
                return !(a.x + a.w + p <= b.x || b.x + b.w + p <= a.x
                    || a.y + a.h + p <= b.y || b.y + b.h + p <= a.y);
            };

            /**
             * 给插件算一个位置：优先贴着它那一侧的接口，其次上/下/右的网格，
             * 全程限制在画布可视区内。没有这一步时所有插件都会堆在 (40,40)。
             */
            const placeNearSocket = (prev, host, uart, size, bounds) => {
                const GAP = 30;
                const PITCH = size.w + 12;
                const W = Math.max(bounds && bounds.w ? bounds.w : 420, 260);
                const H = Math.max(bounds && bounds.h ? bounds.h : 600, 260);
                const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
                const used = prev.map((n) => {
                    const s = sizeOf(n);
                    return { x: n.x, y: n.y, w: s.w, h: s.h };
                });
                const p = uartPos(host, uart);
                const mySide = uart <= 2 ? 'down' : uart <= 4 ? 'up' : 'right';
                // 每条边排两列/两行，和主机居中对齐；放不下就往外再排一圈
                const rowStart = host.x + (HOST_W - (2 * size.w + 12)) / 2;
                const colStart = host.y + (HOST_H - (2 * size.h + 12)) / 2;
                const cands = [];
                const add = (side, x, y) => cands.push({ side, x, y });
                for (let r = 0; r < 4; r += 1) {
                    for (let c = 0; c < 2; c += 1) {
                        add('down', rowStart + c * PITCH, host.y + HOST_H + GAP + r * (size.h + 12));
                        add('up', rowStart + c * PITCH, host.y - size.h - GAP - r * (size.h + 12));
                        add('right', host.x + HOST_W + GAP + r * (size.w + 12), colStart + c * PITCH);
                    }
                }
                // 越界先夹进边界，能不能用交给 free()：夹进来若压住主机或别的节点自会被拒，
                // 但「上方」在矮画布上正好还能用（夹到 y=8 时并不压主机）
                const fit = (cand) => ({
                    x: clamp(cand.x, 8, W - size.w - 8),
                    y: clamp(cand.y, 8, H - size.h - 8),
                    w: size.w,
                    h: size.h,
                });
                const free = (r) => !used.some((u) => hits(r, u, 10));
                const dist = (cand) => Math.abs(cand.x + size.w / 2 - p.x) + Math.abs(cand.y + size.h / 2 - p.y);
                cands.sort((a, b) => {
                    const sa = a.side === mySide ? 0 : 1;
                    const sb = b.side === mySide ? 0 : 1;
                    if (sa !== sb) return sa - sb;
                    return dist(a) - dist(b);
                });
                for (const cand of cands) {
                    const r = fit(cand);
                    if (r && free(r)) return { x: r.x, y: r.y };
                }
                // 全被占：按网格扫一遍画布，仍找不到才退回左上角
                for (let gy = 8; gy + size.h <= H - 8; gy += size.h + 10) {
                    for (let gx = 8; gx + size.w <= W - 8; gx += size.w + 10) {
                        const cand = { x: gx, y: gy, w: size.w, h: size.h };
                        if (free(cand)) return { x: gx, y: gy };
                    }
                }
                return { x: 8, y: 8 };
            };
            const addNode = React.useCallback((id, x, y) => {
                const p = byId(id);
                if (!p) return { ok: false, error: 'unknown-plugin' };
                const isHost = p.cat === '主机';
                // 先基于当前 nodes 判断能不能加：拒绝要同步返回原因，Agent 工具靠这个结果，
                // 否则工具会「报成功但画布没变」
                if (isHost && nodes.some(isHostNode)) {
                    say(t('hostExists'));
                    return { ok: false, error: 'host-exists' };
                }
                let uart = null;
                if (!isHost) {
                    const used = nodes.map((n) => n.uart).filter(Boolean);
                    for (let i = 1; i <= HOST_UARTS; i += 1) {
                        if (used.indexOf(i) < 0) { uart = i; break; }
                    }
                    if (!uart) {
                        say('主机 ' + HOST_UARTS + ' 路 UART 已占满，先移除一个插件');
                        return { ok: false, error: 'channels-full' };
                    }
                }
                const uid = 'n' + (++uidRef.current);
                const auto = (x === null || x === undefined || y === null || y === undefined);
                let px = x;
                let py = y;
                if (auto) {
                    const hostNode = hostOf(nodes);
                    // 必须在本实例的根节点里找，不能用 document——页面里可能还有另一份隐藏的工作台
                    const scope = rootRef.current || document;
                    const stageEl = scope.querySelector('.aipi-stage');
                    const bounds = {
                        w: stageEl ? stageEl.clientWidth : 900,
                        h: stageEl ? stageEl.clientHeight : 600,
                    };
                    if (!isHost && hostNode && uart) {
                        const spot = placeNearSocket(nodes, hostNode, uart, { w: NW, h: NH }, bounds);
                        px = spot.x;
                        py = spot.y;
                    } else {
                        px = Math.max(8, Math.round((bounds.w - HOST_W) / 2));
                        // 上留一排、下留两排插件的高度：主机居中但别贴顶
                        py = Math.max(142, Math.min(Math.round((bounds.h - HOST_H) / 2), Math.max(142, bounds.h - 442)));
                    }
                }
                // 从插件库拖进来时默认走右口；之后用哪个口由用户拖拽决定，不再自动换
                const node = { uid, id, x: Math.max(6, px), y: Math.max(6, py), uart, side: 'right' };
                if (!isHost) {
                    const host = hostOf(nodes);
                    if (host) node.rot = faceAngle(node, host, uart);
                }
                setNodes((prev) => prev.concat(node));
                setSel(uid);
                return { ok: true, uid, uart };
            }, [say, t, nodes]);

            /** 从画布移除一个节点；占用的 UART 随节点一起释放。 */
            const removeNode = React.useCallback((uid) => {
                const gone = nodes.filter((n) => n.uid === uid)[0];
                if (gone && gone.uart) {
                    // 节点移除后，引用它的已固化规则会变成不可见的悬空规则；一并清掉，避免“逻辑面板空白但下发被禁用”。
                    setUserRules((prev) => prev.filter((r) =>
                        String(r.uart) !== String(gone.uart)
                        && !(Array.isArray(r.then) && r.then.some((t) => String(t.uart) === String(gone.uart)))));
                }
                setNodes((prev) => prev.filter((n) => n.uid !== uid));
                setSel((cur) => (cur === uid ? null : cur));
                say(t('removed'));
            }, [nodes, say, t]);

            // ── 工程：序列化 / 反序列化 / 新建 / 打开 / 保存 ────────────────────
            /** 当前工作台全部状态 → 工程对象（连线由每个插件的 uart + side 推导，不单独存） */
            const serialize = React.useCallback(() => ({
                format: PROJECT_FORMAT,
                version: PROJECT_VERSION,
                savedAt: new Date().toISOString(),
                meta: { name: projName },
                host: { id: 'aipi-hub', uarts: HOST_UARTS },
                nodes: nodes.map((n) => ({
                    uid: n.uid,
                    pluginId: n.id,
                    x: Math.round(n.x),
                    y: Math.round(n.y),
                    rot: n.rot || 0,
                    uart: n.uart || null,
                    side: n.side || 'right',
                    ...(n.ddcpPluginId ? { ddcpPluginId: n.ddcpPluginId } : {}),
                })),
                view: { mode, leftWidth: leftW, chatWidth: chatW, chatHidden },
                logic: { rules: userRules },
                offline: { version: 1, thresholdRaw: w1ThresholdRaw, lowColor: w1LowColor, periodMs: w1PeriodMs },
                device: { connected: standaloneDesktop() ? false : connected },
            }), [nodes, projName, mode, leftW, chatW, chatHidden, connected, userRules, w1ThresholdRaw, w1LowColor, w1PeriodMs]);

            /** 工程文本 → 工作台状态；不认识/越界的数据按规则收敛，并返回提示信息 */
            const applyProject = React.useCallback((text, nameFromFile, opts = {}) => {
                let raw;
                try { raw = JSON.parse(text); } catch (e) { throw new Error('不是合法的 JSON'); }
                if (!raw || raw.format !== PROJECT_FORMAT) throw new Error(tt('不是小安派工作台工程（' + PROJECT_EXT + '）', 'Not an AiPi Workbench project (' + PROJECT_EXT + ')'));
                if (!Number.isInteger(raw.version) || raw.version < 1) throw new Error('工程版本号不合法');
                if (raw.version > PROJECT_VERSION) throw new Error('工程版本 ' + raw.version + ' 比当前插件新，请先升级工作台');

                const list = Array.isArray(raw.nodes) ? raw.nodes : [];
                const kept = [];
                let dropped = 0;
                const legacyLedUarts = [];
                list.forEach((n, i) => {
                    if (!n || typeof n !== 'object') { dropped += 1; return; }
                    if (n.pluginId === 'axk-ws2812') {
                        // 旧版板载 RGB 是“假插件节点”；新版是 Hub 内置能力，节点直接移出画布。
                        if (Number(n.uart) >= 1) legacyLedUarts.push(Number(n.uart));
                        dropped += 1;
                        return;
                    }
                    const p = byId(n.pluginId);
                    if (!p) { dropped += 1; return; }
                    kept.push({
                        uid: 'n' + (i + 1000),
                        id: n.pluginId,
                        x: Math.max(0, Number(n.x) || 0),
                        y: Math.max(0, Number(n.y) || 0),
                        rot: (((Number(n.rot) || 0) % 360) + 360) % 360,
                        uart: Number.isInteger(Number(n.uart)) && Number(n.uart) >= 1 ? Number(n.uart) : null,
                        side: n.side === 'left' ? 'left' : 'right',
                        ...(Number.isInteger(Number(n.ddcpPluginId)) && Number(n.ddcpPluginId) > 0
                            ? { ddcpPluginId: Number(n.ddcpPluginId) } : {}),
                    });
                });
                if (!kept.length) throw new Error('工程里没有可用的插件');

                // 主机只留第一个，插件按原通道尽量保留，冲突/超额的重排
                const hostNode = hostOf(kept) || null;
                const plugins = kept.filter((n) => n !== hostNode);
                const used = [];
                let overflow = 0;
                plugins.forEach((n) => {
                    let ch = n.uart;
                    if (!ch || ch > HOST_UARTS || used.indexOf(ch) >= 0) {
                        ch = 0;
                        for (let i = 1; i <= HOST_UARTS; i += 1) {
                            if (used.indexOf(i) < 0) { ch = i; break; }
                        }
                    }
                    if (!ch) { overflow += 1; n.uart = null; } else { used.push(ch); n.uart = ch; }
                });
                const next = (hostNode ? [hostNode] : []).concat(plugins);

                setNodes(next);
                uidRef.current = next.length + 1000;
                setSel(next.length ? next[0].uid : null);
                setCardSel(null);
                setWireSel(null);
                const view = raw.view || {};
                const nextLeftW = Number.isFinite(view.leftWidth) ? Math.max(180, Math.min(420, Math.round(view.leftWidth))) : leftW;
                const fitNow = fitChat(rootRef.current ? rootRef.current.clientWidth : 1200, nextLeftW);
                const nextChatW = Number.isFinite(view.chatWidth)
                    ? Math.max(220, Math.min(fitNow, Math.round(view.chatWidth)))
                    : Math.min(chatW, fitNow);
                const nextMode = (view.mode === 'code' || view.mode === 'preview') ? view.mode : mode;
                // 连接状态属于运行期，不随 .aipi 工程恢复；旧工程里的 connected:true 不能伪造“已连接”。
                const nextConnected = standaloneDesktop() ? false : !!(raw.device && raw.device.connected);
                if (Number.isFinite(view.leftWidth)) setLeftW(nextLeftW);
                if (Number.isFinite(view.chatWidth)) setChatW(nextChatW);
                // 旧工程没有 view.chatHidden 时沿用新的“默认关闭”，不能把缺省当成 false 又把抽屉弹开。
                setChatHidden(view.chatHidden === undefined ? true : view.chatHidden === true);
                if (view.mode === 'code' || view.mode === 'preview') setMode(nextMode);
                setConnected(nextConnected);
                setRuleDraft(null);
                setFlow(null);
                setActiveRule(null);
                setTrace([]);
                if (standaloneDesktop() && opts && opts.disconnect) {
                    // 切工程会换画布/规则；不要让旧工程的串口连接与设备面板残留成“假在线”。
                    deviceStateGen.current += 1;
                    setCapabilities(null);
                    setLiveStates({});
                    setDeviceState(null);
                    try {
                        const dw = standaloneDesktop().w2;
                        if (dw && typeof dw.disconnect === 'function') void dw.disconnect();
                    } catch { /* ignore */ }
                }
                const off = (raw.offline && typeof raw.offline === 'object') ? raw.offline : {};
                const offPm = Number(off.periodMs);
                const offThresholdRaw = Number(off.thresholdRaw);
                const nextThresholdRaw = Number.isInteger(offThresholdRaw) && offThresholdRaw >= 0 && offThresholdRaw <= 32767
                    ? offThresholdRaw : 3000;
                const nextPeriodMs = Number.isInteger(offPm) && offPm >= 1 && offPm <= 600000 ? offPm : 1000;
                const nextLowColor = (typeof off.lowColor === 'string'
                    && ['red', 'green', 'blue', 'white', 'yellow', 'cyan', 'magenta', 'off'].indexOf(off.lowColor) >= 0)
                    ? off.lowColor : 'blue';
                const rgbColors = RGB_COLORS_UI.map((c) => c[0]);
                const cleanArgs = (x) => {
                    const a = (x && x.args && typeof x.args === 'object' && !Array.isArray(x.args)) ? x.args : {};
                    return {
                        on: a.on === false ? false : true,
                        color: rgbColors.indexOf(a.color) >= 0 ? a.color : 'red',
                    };
                };
                const rawRules = (raw.logic && Array.isArray(raw.logic.rules)) ? raw.logic.rules : [];
                const cleanRules = [];
                rawRules.forEach((r, i) => {
                    if (!r || typeof r !== 'object' || !Array.isArray(r.then)) return;
                    const rid = (typeof r.id === 'string' && r.id) ? r.id : ('r' + (i + 1));
                    const isNew = r.source === 'sensor' || r.source === 'tick' || r.then.some((x) => x && x.target);
                    const toBuiltin = (x) => x && typeof x === 'object' && (x.target === BUILTIN_RGB_TARGET
                        || (x.action === 'led.set' && !x.target));
                    const builtinThens = r.then.filter(toBuiltin);
                    if (isNew) {
                        const cleanedThens = [];
                        for (const x of r.then) {
                            if (!x || typeof x !== 'object') return;
                            if (toBuiltin(x)) {
                                cleanedThens.push({ target: BUILTIN_RGB_TARGET, action: 'led.set', args: cleanArgs(x) });
                                continue;
                            }
                            if (x.target) return;
                            const tu = Number(x.uart);
                            const tnode = kept.filter((n) => String(n.uart) === String(tu))[0];
                            const tp = tnode ? byId(tnode.id) : null;
                            if (!tu || !tnode || !tp || !isActionTargetPlugin(tp) || x.action !== tp.cap) return;
                            const na = normalizeActionArgs(tp, x.args);
                            if (!na.ok) return;
                            cleanedThens.push({ uart: tu, action: tp.cap, args: na.args });
                        }
                        if (cleanedThens.length !== 1) return;
                        const source = r.source === 'tick' ? 'tick' : 'sensor';
                        const one = {
                            id: rid, source,
                            ...(source === 'tick' ? { event: 'tick' } : { uart: Number(r.uart) || null, event: r.event || '' }),
                            then: cleanedThens,
                        };
                        if (one.source === 'sensor' && !one.uart) return;
                        if (r.condition && typeof r.condition === 'object') one.condition = r.condition;
                        cleanRules.push(one);
                        return;
                    }
                    // 旧版规则迁移：轴 LED 节点（已移除）为目标的动作转成内置 RGB；其它外部执行器规则本版不支持，跳过。
                    if (!builtinThens.length) return;
                    const srcTick = r.event === 'tick' || legacyLedUarts.indexOf(Number(r.uart)) >= 0;
                    const srcUart = srcTick ? null : (Number(r.uart) || null);
                    if (!srcTick && !srcUart) return;
                    const highArgs = cleanArgs(builtinThens[0]);
                    const rgb = (color) => (color === 'off'
                        ? { target: BUILTIN_RGB_TARGET, action: 'led.set', args: { on: false, color: 'red' } }
                        : { target: BUILTIN_RGB_TARGET, action: 'led.set', args: { on: true, color } });
                    if (srcTick) {
                        cleanRules.push({ id: rid, source: 'tick', event: 'tick', then: [rgb(highArgs.color)] });
                        return;
                    }
                    if (r.event === 'temp_change' && offThresholdRaw !== undefined) {
                        // 旧版 AHT20 温控（单阈值 + high/low 两色）迁移为两条通用条件规则。
                        cleanRules.push({
                            id: rid + '-hot', source: 'sensor', uart: srcUart, event: 'temp_change',
                            condition: { anyOf: [{ allOf: [{ uart: srcUart, cap: 1, arg: 0, cmp: 'gt', value: nextThresholdRaw }] }] },
                            then: [rgb(highArgs.on === false ? 'off' : highArgs.color)],
                        });
                        cleanRules.push({
                            id: rid + '-cold', source: 'sensor', uart: srcUart, event: 'temp_change',
                            condition: { anyOf: [{ allOf: [{ uart: srcUart, cap: 1, arg: 0, cmp: 'le', value: nextThresholdRaw }] }] },
                            then: [rgb(nextLowColor)],
                        });
                        return;
                    }
                    cleanRules.push({
                        id: rid, source: 'sensor', uart: srcUart, event: r.event || '',
                        then: [rgb(highArgs.on === false ? 'off' : highArgs.color)],
                    });
                });
                setUserRules(cleanRules);
                setDeployedBaseline(null);
                setW1ThresholdRaw(nextThresholdRaw);
                setW1PeriodMs(nextPeriodMs);
                setW1LowColor(nextLowColor);
                const nm = String(nameFromFile || (raw.meta && raw.meta.name) || '未命名工程');
                const nextName = nm.replace(/\.aipi$/i, '');
                setProjName(nextName);
                setDirty(false);
                const fp = fingerprintOfProject({
                    format: PROJECT_FORMAT,
                    version: PROJECT_VERSION,
                    meta: { name: nextName },
                    host: { id: 'aipi-hub', uarts: HOST_UARTS },
                    nodes: next.map((n) => ({
                        uid: n.uid, pluginId: n.id, x: Math.round(n.x), y: Math.round(n.y),
                        rot: n.rot || 0, uart: n.uart || null, side: n.side || 'right',
                        ...(n.ddcpPluginId ? { ddcpPluginId: n.ddcpPluginId } : {}),
                    })),
                    view: { mode: nextMode, leftWidth: nextLeftW, chatWidth: nextChatW },
                    logic: { rules: cleanRules },
                    offline: { version: 1, thresholdRaw: nextThresholdRaw, lowColor: nextLowColor, periodMs: nextPeriodMs },
                    device: { connected: nextConnected },
                });
                return { dropped, overflow, hasHost: !!hostNode, fingerprint: fp };
            }, [fitChat, leftW, chatW, mode, connected]);
            /** 双击改名后提交：空名字视为不动 */
            const commitRename = React.useCallback(() => {
                const name = String(draft || '').trim();
                setEditing(false);
                if (!name) return;
                setProjName(name);
            }, [draft]);

            /** 保存：有句柄直接覆盖；没有就调系统保存框；系统框不可用/报错就退回下载 */
            const saveProject = React.useCallback(async (saveAs) => {
                const text = JSON.stringify(serialize(), null, 2);
                const download = () => {
                    const blob = new Blob([text], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = (projName || t('untitled')) + PROJECT_EXT;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 2000);
                    savedTextRef.current = text;
                    setDirty(false);
                        say(t('exported', { name: projName + PROJECT_EXT }));
                };
                const afterFileSave = async (handle) => {
                    fileRef.current = handle;
                    setLinkedName(handle.name || '');
                    savedTextRef.current = text;
                    setProjName(String(handle.name || projName).replace(/\.aipi$/i, ''));
                    try { await idbSet('file', handle); } catch (e) { /* 句柄存不下不影响保存 */ }
                    setDirty(false);
                    say('已保存 ' + (handle.name || projName + PROJECT_EXT));
                };

                try {
                    // 0) 独立 Electron 版：原生保存对话框（主进程 dialog + fs）与同路径覆盖。
                    const desktop = standaloneDesktop();
                    if (desktop && typeof desktop.saveProjectText === 'function') {
                        const prevPath = fileRef.current && fileRef.current.path ? fileRef.current.path : '';
                        const res = await desktop.saveProjectText({
                            text,
                            suggestedName: (projName || t('untitled')) + PROJECT_EXT,
                            path: saveAs ? '' : prevPath,
                            saveAs: !!saveAs,
                        });
                        if (!res || res.canceled) { say('已取消保存'); return; }
                        if (!res.ok) { say('保存失败：' + ((res && res.error) || '未知错误')); return; }
                        const savedText = typeof res.text === 'string' ? res.text : text;
                        let fp = projectFingerprint;
                        try { fp = fingerprintOfProject(JSON.parse(savedText)); } catch (e) { /* keep current fingerprint */ }
                        fileRef.current = { name: res.name || '', path: res.path || '' };
                        setLinkedName(res.name || '');
                        setSavedPath(res.path || '');
                        savedTextRef.current = savedText;
                        setProjName(String(res.name || projName).replace(/\.aipi$/i, ''));
                        pendingBaselineRef.current = false;
                        setSavedFingerprint(fp);
                        setDirty(false);
                        try { desktop.writeDraft(savedText); } catch (e) { /* ignore draft write failure after explicit save */ }
                        try { if (typeof desktop.saveSession === 'function') desktop.saveSession({ path: res.path || '', name: res.name || '', fingerprint: fp }); } catch (e) { /* ignore */ }
                        try {
                            if (typeof desktop.getRecentFiles === 'function') desktop.getRecentFiles().then((list) => { if (Array.isArray(list)) setRecentFiles(list); }).catch(() => {});
                        } catch (e) { /* ignore */ }
                        say('已保存 ' + (res.name || ''));
                        return;
                    }
                    // 1) 已有句柄且不是「另存为」：直接覆盖原文件
                    if (!saveAs && fileRef.current) {
                        try {
                            await writeHandle(fileRef.current, text);
                            await afterFileSave(fileRef.current);
                            return;
                        } catch (e) {
                            // 权限丢了/句柄失效 → 往下走，让用户重选或下载
                        }
                    }
                    // 2) 系统保存框
                    if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
                        try {
                            const handle = await window.showSaveFilePicker({
                                suggestedName: (projName || t('untitled')) + PROJECT_EXT,
                                types: [{ description: tt('小安派工作台工程', 'AiPi Workbench project'), accept: { 'application/json': [PROJECT_EXT] } }],
                            });
                            await writeHandle(handle, text);
                            await afterFileSave(handle);
                            return;
                        } catch (e) {
                            if (e && e.name === 'AbortError') { say('已取消保存'); return; }
                            // 系统框被环境挡住（无手势/无权限/headless）→ 下载兜底
                        }
                    }
                    // 3) 兜底：直接下载
                    download();
                } catch (err) {
                    say('保存失败：' + ((err && err.message) || err));
                }
            }, [serialize, projName, say]);


            /** 打开：优先系统打开框，退回落 file input；拿到的句柄记下来给自动保存用 */
            const openProject = React.useCallback(async (recentArg) => {
                if (pushing || reconnecting) { say(pushing ? '正在下发，请稍候…' : '设备正在重启，请稍候…'); return; }
                const fromRecent = typeof recentArg === 'string' && recentArg ? recentArg : '';
                const finish = async (text, name, handle) => {
                    try {
                        const r = applyProject(text, name, { disconnect: true });
                        if (handle) {
                            fileRef.current = handle;
                            setLinkedName(name || '');
                            if (standaloneDesktop() && handle.path) {
                                setSavedPath(handle.path);
                                if (typeof r.fingerprint === 'string') {
                                    pendingBaselineRef.current = false;
                                    setSavedFingerprint(r.fingerprint);
                                    try { standaloneDesktop().saveSession({ path: handle.path, name: handle.name || name || '', fingerprint: r.fingerprint }); } catch (e) { /* ignore */ }
                                } else {
                                    pendingBaselineRef.current = true;
                                }
                                // 打开后立即 flush 草稿，避免 900ms 内退出时 session 已指向新文件而 draft 还是旧内容。
                                try { standaloneDesktop().writeDraft(text); } catch (e) { /* ignore */ }
                                setDirty(false);
                            }
                            try { await idbSet('file', handle); } catch (e) { /* 存不下不影响打开 */ }
                        }
                        say('已打开 ' + name + (r.dropped ? '（跳过 ' + r.dropped + ' 个未知插件）' : ''));
                    } catch (err) {
                        say('打开失败：' + ((err && err.message) || err));
                    }
                };
                try {
                    // 独立 Electron 版：主进程原生打开对话框 + 读文件；句柄只需记住路径供下次保存覆盖。
                    const desktop = standaloneDesktop();
                    if (desktop && typeof desktop.openProjectFile === 'function') {
                        const res = fromRecent && typeof desktop.openRecentFile === 'function'
                            ? await desktop.openRecentFile(fromRecent)
                            : await desktop.openProjectFile();
                        if (!res || res.canceled) { say('已取消打开'); return; }
                        if (!res.ok) { say('打开失败：' + ((res && res.error) || '未知错误')); return; }
                        await finish(res.text, res.name || '未命名.aipi', { name: res.name || '', path: res.path || '' });
                        try {
                            if (typeof desktop.getRecentFiles === 'function') {
                                const list = await desktop.getRecentFiles();
                                if (Array.isArray(list)) setRecentFiles(list);
                            }
                        } catch (e) { /* ignore */ }
                        return;
                    }
                    if (typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function') {
                        let handles = null;
                        try {
                            handles = await window.showOpenFilePicker({
                                multiple: false,
                                types: [{ description: tt('小安派工作台工程', 'AiPi Workbench project'), accept: { 'application/json': [PROJECT_EXT] } }],
                            });
                        } catch (e) {
                            if (e && e.name === 'AbortError') { say('已取消打开'); return; }
                            handles = null; // 系统框不可用 → 走 input
                        }
                        if (handles && handles[0]) {
                            const file = await handles[0].getFile();
                            await finish(await file.text(), file.name, handles[0]);
                            return;
                        }
                    }
                    const input = document.createElement('input');
                    input.type = 'file';
                    input.accept = PROJECT_EXT + ',application/json';
                    input.onchange = async () => {
                        const f = input.files && input.files[0];
                        if (!f) return;
                        await finish(await f.text(), f.name, null);
                    };
                    input.click();
                } catch (err) {
                    say('打开失败：' + ((err && err.message) || err));
                }
            }, [applyProject, pushing, reconnecting, say]);
            const newProject = React.useCallback(() => {
                if (pushing || reconnecting) { say(pushing ? '正在下发，请稍候…' : '设备正在重启，请稍候…'); return; }
                if (dirty && typeof window !== 'undefined' && window.confirm && !window.confirm('当前工程还没保存，确定新建？')) return;
                fileRef.current = null;
                setLinkedName('');
                setSavedPath('');
                setSavedFingerprint(null);
                pendingBaselineRef.current = true;
                try { const d = standaloneDesktop(); if (d && typeof d.saveSession === 'function') d.saveSession({ path: '' }); } catch (e) { /* ignore */ }
                try { idbSet('file', null); } catch (e) { /* 忽略 */ }
                const uid = 'n' + (++uidRef.current);
                // 主机放在工作区正中（按当前画布可视区域算，滚动条/尺寸变化都能用对）
                const cv = canvasRef.current;
                const cw = cv ? cv.clientWidth : 420;
                const ch = cv ? cv.clientHeight : 600;
                setNodes([{
                    uid,
                    id: 'aipi-hub',
                    x: Math.max(12, Math.round((cw - HOST_W) / 2)),
                    // 上方留一排插件的高度，下面留两排，插件才能围着主机排开
                    y: Math.max(142, Math.min(Math.round((ch - HOST_H) / 2), Math.max(142, ch - 442))),
                }]);
                setSel(uid);
                setCardSel(null);
                setWireSel(null);
                setProjName('');
                setUserRules([]);
                setDeployedBaseline(null);
                setW1ThresholdRaw(3000);
                setW1PeriodMs(1000);
                setW1LowColor('blue');
                setRuleDraft(null);
                setMode('preview');
                setConnected(false);
                setCapabilities(null);
                setLiveStates({});
                setDeviceState(null);
                deviceStateGen.current += 1;
                try {
                    const nw = standaloneDesktop();
                    const w2 = nw && nw.w2;
                    if (w2 && typeof w2.disconnect === 'function') void w2.disconnect();
                } catch { /* ignore */ }
                draftClear();
                setDirty(false);
                say(t('newDone'));
            }, [dirty, pushing, reconnecting, say]);

            // 自动保存（900ms 防抖）：独立版的草稿只写 userData/autosave.aipi；dirty 按「当前内容 vs 最近
            // 显式保存/打开的文件内容指纹（去掉 savedAt）」判断——草稿自动保存不再把文件 dirty 清掉。
            const projectText = React.useMemo(() => JSON.stringify(serialize(), null, 2), [serialize]);
            const projectFingerprint = React.useMemo(() => {
                try { return fingerprintOfProject(serialize()); } catch (e) { return projectText; }
            }, [serialize, projectText]);
            React.useEffect(() => {
                const desktop = standaloneDesktop();
                if (desktop) {
                    if (savedFingerprint === null || pendingBaselineRef.current) {
                        pendingBaselineRef.current = false;
                        setSavedFingerprint(projectFingerprint);
                        setDirty(false);
                        try {
                            if (desktop.saveSession && fileRef.current && fileRef.current.path) {
                                desktop.saveSession({ path: fileRef.current.path, name: fileRef.current.name || '', fingerprint: projectFingerprint });
                            }
                        } catch (e) { /* session persist is best effort */ }
                    } else {
                        setDirty(projectFingerprint !== savedFingerprint);
                    }
                    const timer = setTimeout(() => {
                        try { draftWrite(projectText); } catch (e) { /* 自动保存失败不打断操作 */ }
                    }, 900);
                    return () => clearTimeout(timer);
                }
                if (projectText === savedTextRef.current) { setDirty(false); return undefined; }
                setDirty(true);
                const timer = setTimeout(async () => {
                    try {
                        if (fileRef.current && typeof fileRef.current.createWritable === 'function') {
                            const w = await fileRef.current.createWritable();
                            await w.write(projectText);
                            await w.close();
                        } else {
                            draftWrite(projectText);
                        }
                        savedTextRef.current = projectText;
                        setDirty(false);
                    } catch (e) { /* 自动保存失败不打断操作 */ }
                }, 900);
                return () => clearTimeout(timer);
            }, [projectText, projectFingerprint, savedFingerprint]);

            // 挂载时恢复：独立版把草稿与 session 文件绑定一起处理，草稿缺失/损坏时回退到已保存文件，
            // 不再出现“默认画布绑定到真实文件→保存时覆盖真文件”的情况；DSH 版保持原逻辑。
            React.useEffect(() => {
                const desktop = standaloneDesktop();
                (async () => {
                    let draft = null;
                    let draftOk = false;
                    let draftFp = null;
                    try { draft = draftRead(); } catch (e) { draft = null; }
                    if (draft) {
                        try {
                            const draftResult = applyProject(draft, null);
                            draftFp = draftResult && typeof draftResult.fingerprint === 'string' ? draftResult.fingerprint : null;
                            draftOk = true;
                            say(t('restored'));
                        } catch (e) {
                            draftOk = false;
                            if (desktop) { try { desktop.clearDraft(); } catch (e2) { /* ignore */ } }
                        }
                    }
                    if (!desktop) return;
                    try {
                        const r = typeof desktop.loadSession === 'function' ? await desktop.loadSession() : null;
                        const s = r && r.ok ? r.session : null;
                        if (s && s.path) {
                            if (draftOk) {
                                if (!fileRef.current) fileRef.current = { name: s.name || '', path: s.path };
                                if (s.name) setLinkedName(s.name);
                                setSavedPath(s.path);
                                if (typeof s.fingerprint === 'string') setSavedFingerprint(s.fingerprint);
                                else if (typeof draftFp === 'string') setSavedFingerprint(draftFp);
                            } else if (typeof s.text === 'string') {
                                try {
                                    const rr = applyProject(s.text, s.name || null);
                                    fileRef.current = { name: s.name || '', path: s.path };
                                    setLinkedName(s.name || '');
                                    setSavedPath(s.path);
                                    if (typeof rr.fingerprint === 'string') setSavedFingerprint(rr.fingerprint);
                                    pendingBaselineRef.current = false;
                                    try { desktop.writeDraft(s.text); } catch (e2) { /* ignore */ }
                                    setDirty(false);
                                    say(t('restored'));
                                } catch (e2) { /* 坏文件也不绑定，避免误覆盖 */ }
                            }
                        } else if (draftOk && typeof draftFp === 'string') {
                            // 没有已保存文件绑定：刚恢复的草稿本身就是当前基线（避免未命名空名与显示名差异误报 dirty）。
                            setSavedFingerprint(draftFp);
                            pendingBaselineRef.current = false;
                            setDirty(false);
                        }
                    } catch (e) { /* 会话恢复失败不阻塞界面 */ }
                    try {
                        const list = typeof desktop.getRecentFiles === 'function' ? await desktop.getRecentFiles() : [];
                        if (Array.isArray(list)) setRecentFiles(list);
                    } catch (e) { /* ignore */ }
                })();
            }, []);

            // 挂载时把上次绑定的文件句柄取回来（权限还在就继续自动写该文件）
            React.useEffect(() => {
                (async () => {
                    try {
                        const handle = await idbGet('file');
                        if (!handle) return;
                        let state = handle.queryPermission ? await handle.queryPermission({ mode: 'readwrite' }) : 'prompt';
                        if (state === 'granted') {
                            fileRef.current = handle;
                            setLinkedName(handle.name || '');
                            if (handle.name) setProjName(String(handle.name).replace(/\.aipi$/i, ''));
                        }
                    } catch (e) { /* 句柄失效无所谓，走下载/重选 */ }
                })();
            }, []);

            React.useEffect(() => {
                const onKey = (e) => {
                    if (!(e.ctrlKey || e.metaKey)) return;
                    const el = e.target;
                    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
                    const k = String(e.key || '').toLowerCase();
                    if (k === 's') { e.preventDefault(); saveProject(e.shiftKey); }
                    else if (k === 'o') { e.preventDefault(); openProject(); }
                    else if (k === 'n') { e.preventDefault(); newProject(); }
                };
                window.addEventListener('keydown', onKey);
                return () => window.removeEventListener('keydown', onKey);
            }, [saveProject, openProject, newProject]);

            // 有未保存改动时离开页面给个提醒
            React.useEffect(() => {
                const h = (e) => { if (!dirty) return; e.preventDefault(); e.returnValue = ''; };
                window.addEventListener('beforeunload', h);
                return () => window.removeEventListener('beforeunload', h);
            }, [dirty]);

            // 独立版：把 dirty 状态告诉主进程，用于关闭窗口时的原生确认（草稿不等同于已保存文件）。
            React.useEffect(() => {
                const desktop = standaloneDesktop();
                if (desktop && typeof desktop.setDirty === 'function') {
                    try { desktop.setDirty(!!dirty); } catch (e) { /* ignore */ }
                }
            }, [dirty]);

            // 逻辑 dock：拖动上沿改高度（往上拖变高）
            React.useEffect(() => {
                if (!logicDrag) return;
                const onMove = (e) => {
                    const scope = rootRef.current || document;
                    const stage = scope.querySelector('.aipi-stage');
                    const maxH = Math.max(120, (stage ? stage.clientHeight : 600) - 120);
                    const next = logicDrag.h0 - (e.clientY - logicDrag.py);
                    setLogicH(Math.max(80, Math.min(Math.round(next), maxH)));
                };
                const onUp = () => setLogicDrag(null);
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                return () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                };
            }, [logicDrag]);

            // 中键拖动平移画布
            React.useEffect(() => {
                if (!panning) return undefined;
                const onMove = (e) => {
                    setPan({ x: panning.x0 + (e.clientX - panning.px), y: panning.y0 + (e.clientY - panning.py) });
                };
                const onUp = () => setPanning(null);
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                return () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                };
            }, [panning]);

            React.useEffect(() => {
                if (!move) return;
                const onMove = (e) => {
                    setNodes((prev) => prev.map((n) => (n.uid === move.uid
                        ? { ...n, x: Math.max(0, move.x0 + e.clientX - move.px), y: Math.max(0, move.y0 + e.clientY - move.py) }
                        : n)));
                };
                const onUp = () => setMove(null);
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                return () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                };
            }, [move]);

            // 连线拖拽：从插件的出线口拖到主机某一路 UART 上，松手即占用该通道
            React.useEffect(() => {
                if (!drag) return;
                const onMove = (e) => {
                    const r = canvasRef.current.getBoundingClientRect();
                    setDrag((d) => (d ? { ...d, x: e.clientX - r.left, y: e.clientY - r.top } : d));
                };
                const onUp = (e) => {
                    const el = document.elementFromPoint(e.clientX, e.clientY);
                    const port = el && el.closest ? el.closest('[data-uart]') : null;
                    if (port) {
                        const n = parseInt(port.getAttribute('data-uart'), 10);
                        if (n >= 1) {
                            setNodes((prev) => {
                                const taken = prev.some((x) => x.uid !== drag.from && x.uart === n);
                                if (taken) { say('UART' + n + ' 已被占用'); return prev; }
                                const host = hostOf(prev);
                                say('已接入 UART' + n);
                                return prev.map((x) => {
                                    if (x.uid !== drag.from) return x;
                                    const next = { ...x, uart: n, side: drag.side || 'right' };
                                    // 转到接口正对该 UART，线才不会横穿
                                    if (host) next.rot = faceAngle(next, host, n);
                                    return next;
                                });
                            });
                        }
                    }
                    setDrag(null);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                return () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                };
            }, [drag, say]);

            // 空格：只转容器外框（.aipi-rot），内部元素不跟转
            // Delete：选中的连接线 → 断开；选中的插件 → 从画布移除
            React.useEffect(() => {
                const onKey = (e) => {
                    // 不要用 const t：会遮蔽翻译函数 t()，Delete 断线时会抛 "t is not a function"。
                    const el = e.target;
                    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
                    if (e.key === 'Delete' || e.key === 'Backspace') {
                        if (wireSel) {
                            e.preventDefault();
                            setNodes((prev) => prev.map((x) => (x.uid === wireSel ? { ...x, uart: null } : x)));
                            setWireSel(null);
                            say(t('unpluggedToast'));
                            return;
                        }
                        if (sel) {
                            e.preventDefault();
                            removeNode(sel);
                        }
                        return;
                    }
                    if (!sel) return;
                    if (e.code !== 'Space' && e.key !== ' ') return;
                    e.preventDefault();
                    setNodes((prev) => prev.map((n) => (n.uid === sel
                        ? { ...n, rot: ((n.rot || 0) + 90) % 360 }
                        : n)));
                };
                window.addEventListener('keydown', onKey);
                return () => window.removeEventListener('keydown', onKey);
            }, [sel, wireSel, removeNode, say, t]);

            // 拖分隔条调整对话宽度
            React.useEffect(() => {
                if (!resize) return;
                const onMove = (e) => {
                    const w = resize.w0 - (e.clientX - resize.px);
                    const avail = rootRef.current ? rootRef.current.clientWidth : 1200;
                    const max = Math.max(240, avail - 232 - 264 - 240);
                    setChatW(Math.max(220, Math.min(max, w)));
                };
                const onUp = () => setResize(null);
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                return () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                };
            }, [resize]);

            // 左栏（插件库）拖拽调宽
            React.useEffect(() => {
                if (!leftResize) return;
                const onMove = (e) => {
                    const w = leftResize.w0 + (e.clientX - leftResize.px);
                    const avail = rootRef.current ? rootRef.current.clientWidth : 1200;
                    // 上限：保证中间列 520、对话栏 220 之后还有余量
                    const max = Math.max(200, Math.min(420, avail - 520 - 220 - 18));
                    setLeftW(Math.max(180, Math.min(max, w)));
                };
                const onUp = () => setLeftResize(null);
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                return () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                };
            }, [leftResize]);
            const nodeByUid = (uid) => nodes.filter((x) => x.uid === uid)[0] || null;
            // 主机节点（画布上最多一个）
            const hostNode = hostOf(nodes) || null;

            /** 节点自身的宽高（主机是加宽加高的一块底座） */
            const sizeOf = (n) => (isHostNode(n)
                ? { w: HOST_W, h: HOST_H } : { w: NW, h: NH });
            /** 把节点内的偏移点按节点旋转角（绕中心）转过去，连线端点和接口位置都靠它 */
            const spin = (n, px, py) => {
                const { w, h } = sizeOf(n);
                const cx = n.x + w / 2;
                const cy = n.y + h / 2;
                const t = ((n.rot || 0) * Math.PI) / 180;
                const dx = px - cx;
                const dy = py - cy;
                return {
                    x: cx + dx * Math.cos(t) - dy * Math.sin(t),
                    y: cy + dx * Math.sin(t) + dy * Math.cos(t),
                };
            };
            /** 插件某个 Type-C 口的位置（跟随节点旋转）。用哪个口由节点自己记着，不按远近自动换 */
            const plugPos = (n, side) => {
                const { w, h } = sizeOf(n);
                return side === 'left'
                    ? spin(n, n.x, n.y + h / 2)
                    : spin(n, n.x + w, n.y + h / 2);
            };
            const plugDir = (n, side) => dirOf((n.rot || 0) + (side === 'left' ? 180 : 0));
            /** 单位方向向量（0° = 向右，顺时针为正），旋转按 90° 走 */
            const dirOf = (deg) => {
                const t = ((deg || 0) * Math.PI) / 180;
                return { x: Math.cos(t), y: Math.sin(t) };
            };
            /** 主机某个接口朝外的法线方向（接口在哪个边就朝哪边，再叠加主机自身旋转） */
            const socketDir = (host, i) => {
                const base = i <= 2 ? 90 : i <= 4 ? -90 : 0; // 下 / 上 / 右
                return dirOf(base + (host.rot || 0));
            };
            /**
             * 主机的 6 个 Type-C 接口：下边 2 个（1、2）、上边 2 个（3、4）、右边 2 个（5、6）。
             * 返回接口中心的画布坐标（已按主机旋转角转过去）。
             */
            const uartPos = (host, i) => {
                let px;
                let py;
                if (i <= 2) { px = host.x + HOST_W * (i === 1 ? 0.3 : 0.7); py = host.y + HOST_H; }
                else if (i <= 4) { px = host.x + HOST_W * (i === 3 ? 0.3 : 0.7); py = host.y; }
                else { px = host.x + HOST_W; py = host.y + HOST_H * (i === 5 ? 0.35 : 0.65); }
                return spin(host, px, py);
            };
            /**
             * 连线：两端都沿各自接口的法线方向进出，插件转成“接口对着主机接口”时
             * 线就会变成一段顺滑的直角弯，而不是横着穿过去。
             */
            const wirePath = (a, aDir, b, bDir) => {
                const dist = Math.hypot(b.x - a.x, b.y - a.y);
                const d = Math.max(24, Math.min(110, dist * 0.5));
                const c1x = a.x + aDir.x * d;
                const c1y = a.y + aDir.y * d;
                const c2x = b.x + bDir.x * d;
                const c2y = b.y + bDir.y * d;
                return 'M' + a.x + ',' + a.y + ' C' + c1x + ',' + c1y + ' ' + c2x + ',' + c2y + ' ' + b.x + ',' + b.y;
            };
            /** 插件该转多少度，才能让自己的接口正对某个 UART 口（取最近的 90°） */
            const faceAngle = (node, host, uart) => {
                const { w, h } = sizeOf(node);
                const p = uartPos(host, uart);
                const ang = (Math.atan2(p.y - (node.y + h / 2), p.x - (node.x + w / 2)) * 180) / Math.PI;
                return ((Math.round(ang / 90) * 90) % 360 + 360) % 360;
            };

            // 代码视图：主机 + 每路 UART 上挂了哪个插件
            const dsl = React.useMemo(() => {
                const channels = nodes
                    .filter((n) => n.uart)
                    .map((n) => {
                        const p = byId(n.id);
                        if (!p) return null;
                        return {
                            uart: 'UART' + n.uart,
                            plugin: p.cap,
                            type: p.capType,
                            events: p.io.out || [],
                            params: p.io.in || [],
                        };
                    })
                    .filter(Boolean)
                    .sort((a, b) => a.uart.localeCompare(b.uart));
                // 规则也编进 DSL：Agent 拿到的产物必须是「能直接下发」的完整描述，
                // 而不是只有通道清单（之前这里漏了规则，模型只能看到接线）
                return {
                    version: '0.2',
                    host: 'AiPi-NodeMCU-Hub',
                    builtins: [{ id: 'onboard-rgb', name: '板载 RGB 灯', target: BUILTIN_RGB_TARGET }],
                    channels,
                    rules: userRules.map((r) => ({
                        when: r.source === 'tick' ? { source: 'tick', event: 'tick' } : { uart: 'UART' + r.uart, event: r.event },
                        ...(r.condition ? { condition: r.condition } : {}),
                        then: r.then.map((t) => ({
                            target: t.target || ('UART' + t.uart),
                            action: t.action,
                            args: t.args || {},
                        })),
                    })),
                };
            }, [nodes, userRules]);

            // 设备回读：从最新固件的 capability.report（CH1..CH6）识别实际插入的模块。
            const discoveredDevices = React.useMemo(() => {
                const out = {};
                const srcs = (capabilities && capabilities.sources) || {};
                Object.keys(srcs).forEach((src) => {
                    const m = /^CH([1-6])$/.exec(src);
                    const s = srcs[src];
                    const name = s && s.plugin && typeof s.plugin.name === 'string' ? s.plugin.name : '';
                    const pluginId = DDCP_NAME_TO_PLUGIN[name];
                    if (!m || !pluginId) return;
                    const meta = byId(pluginId);
                    out[m[1]] = {
                        source: src,
                        channel: Number(m[1]),
                        pluginId,
                        ddcpName: name,
                        ddcpPluginId: (liveStates && liveStates[src] && Number.isInteger(liveStates[src].plugin_id))
                            ? liveStates[src].plugin_id
                            : ((meta && meta.ddcpPluginId) || 0),
                        title: (s.display && s.display.title) || (meta ? meta.name : name),
                        display: (s.display && Array.isArray(s.display.fields)) ? s.display : null,
                        online: !!(connected && s.online),
                    };
                });
                return out;
            }, [capabilities, connected, liveStates]);

            // 设备动态值：state.report 的 fields 与 capability.report display.fields 按 cap/arg 对齐。
            const liveText = React.useCallback((d, max) => {
                const st = d && liveStates[d.source];
                if (!d || !d.display || !st || !Array.isArray(st.fields)) return '';
                const byKey = new Map(st.fields.map((f) => [String(f.cap) + ':' + String(f.arg), f]));
                const out = [];
                (d.display.fields || []).forEach((df) => {
                    if (out.length >= (max || 2) || df.summary === false) return;
                    const lv = byKey.get(String(df.cap) + ':' + String(df.arg));
                    if (!lv || !lv.valid) return;
                    const scale = Number(df.scale || 1);
                    const precision = Number.isInteger(Number(df.precision)) ? Number(df.precision) : 0;
                    const value = Number(lv.raw) * (Number.isFinite(scale) ? scale : 1);
                    const text = value.toFixed(precision) + (df.unit ? ' ' + df.unit : '');
                    out.push((df.label ? df.label + ' ' : '') + text);
                });
                return out.join(' / ');
            }, [liveStates]);

            // 接入设备后自动把实际插入的模块放上画布；已有同型号节点则按实际 CH 修正 UART。
            React.useEffect(() => {
                if (!connected || !capabilities || !capabilities.connected) return;
                const devs = Object.keys(discoveredDevices).map((k) => discoveredDevices[k]);
                if (!devs.length) return;
                let next = nodes;
                let changed = false;
                const added = [];
                const moved = [];
                devs.forEach((d) => {
                    const same = next.filter((n) => n.id === d.pluginId);
                    if (same.length) {
                        const n0 = same[0];
                        const taken = next.some((n) => n.uid !== n0.uid && String(n.uart) === String(d.channel));
                        if (String(n0.uart) !== String(d.channel) && !taken) {
                            next = next.map((n) => (n.uid === n0.uid
                                ? { ...n, uart: d.channel, ...(d.ddcpPluginId ? { ddcpPluginId: d.ddcpPluginId } : {}) }
                                : n));
                            moved.push(d);
                            changed = true;
                        } else if (d.ddcpPluginId && n0.ddcpPluginId !== d.ddcpPluginId) {
                            next = next.map((n) => (n.uid === n0.uid ? { ...n, ddcpPluginId: d.ddcpPluginId } : n));
                            changed = true;
                        }
                    } else if (!next.some((n) => String(n.uart) === String(d.channel))) {
                        const spots = [[120, 150], [120, 300], [120, 450], [900, 150], [900, 300],
                            [900, 450], [250, 600], [850, 600]];
                        let spot = spots[0];
                        for (let i = 0; i < spots.length; i += 1) {
                            const [cx, cy] = spots[i];
                            if (!next.some((n) => Math.abs(n.x - cx) < 120 && Math.abs(n.y - cy) < 90)) { spot = spots[i]; break; }
                        }
                        next = next.concat([{
                            uid: 'disc-' + d.channel + '-' + d.pluginId,
                            id: d.pluginId, x: spot[0], y: spot[1], rot: 0,
                            uart: d.channel, side: 'right',
                            ...(d.ddcpPluginId ? { ddcpPluginId: d.ddcpPluginId } : {}),
                        }]);
                        added.push(d);
                        changed = true;
                    }
                });
                if (!changed) return;
                setNodes(next);
                setDirty(true);
                const notes = [];
                if (added.length) notes.push('已接入 ' + added.map((d) => d.title + '→UART' + d.channel).join('、'));
                if (moved.length) notes.push('已按设备回读更新 ' + moved.map((d) => d.title + '→UART' + d.channel).join('、'));
                if (notes.length) say(notes.join('；'));
            }, [capabilities, connected, discoveredDevices]);

            const rules = React.useMemo(() => {
                const plugins = nodes.filter((n) => !isHostNode(n));
                const used = plugins.map((n) => n.uart).filter(Boolean);
                const dup = used.length !== new Set(used).size;
                const unassigned = plugins.filter((n) => !n.uart).length;
                const sensors = plugins.filter((n) => (((byId(n.id) || {}).io || {}).out || []).length > 0).length;
                const hasTrigger = sensors > 0 || (userRules || []).some((r) => r && r.source === 'tick');
                const hasHost = !!hostNode;
                const capsOk = nodes.every((n) => {
                    const pp = byId(n.id);
                    return !!pp && !!pp.cap;
                });
                const nodeOfUart = (u) => nodes.filter((n) => String(n.uart) === String(u))[0];
                const leafOk = (x) => x && nodeOfUart(x.uart) && Number.isInteger(x.cap) && x.cap >= 0
                    && Number.isInteger(x.arg) && x.arg >= 0 && RULE_CMPS_UI.some((c) => c[0] === x.cmp)
                    && Number.isInteger(x.value) && x.value >= -32768 && x.value <= 32767;
                const condOk = (c) => {
                    if (c === undefined || c === null) return true;
                    if (Array.isArray(c.anyOf)) return c.anyOf.every((g) => {
                        const arr = Array.isArray(g && g.allOf) ? g.allOf : (Array.isArray(g) ? g : [g]);
                        return arr.length > 0 && arr.every(leafOk);
                    });
                    if (Array.isArray(c.allOf)) return c.allOf.length > 0 && c.allOf.every(leafOk);
                    if (c.op === 'and' || c.op === 'or') return Array.isArray(c.children) && c.children.length > 0 && c.children.every(condOk);
                    if (c.op === 'not') return Array.isArray(c.children) && c.children.length === 1 && condOk(c.children[0]);
                    return leafOk(c);
                };
                const actionOk = (x) => {
                    if (!x || !x.args || typeof x.args !== 'object') return false;
                    if (x.target === BUILTIN_RGB_TARGET) {
                        return x.action === 'led.set'
                            && (x.args.on === false || RGB_COLORS_UI.some((c) => c[0] === (x.args.color || 'red')));
                    }
                    if (x.target) return false;
                    const tn = nodeOfUart(x.uart);
                    const tp = tn ? byId(tn.id) : null;
                    if (!tn || !tp || !isActionTargetPlugin(tp) || x.action !== tp.cap) return false;
                    return normalizeActionArgs(tp, x.args).ok;
                };
                const illegal = (userRules || []).filter((r) => {
                    if (!r) return true;
                    if (r.source === 'tick') {
                        if (r.event !== 'tick') return true;
                    } else {
                        const srcNode = nodeOfUart(r.uart);
                        const src = srcNode ? byId(srcNode.id) : null;
                        if (!src || ((src.io && src.io.out) || []).indexOf(r.event) < 0) return true;
                    }
                    if (!Array.isArray(r.then) || r.then.length !== 1 || !actionOk(r.then[0])) return true;
                    return !condOk(r.condition);
                });
                const eventsOk = illegal.length === 0;
                const editable = userRules || [];
                const externalRules = editable.filter((r) => r && Array.isArray(r.then) && r.then[0]
                    && r.then[0].target !== BUILTIN_RGB_TARGET);
                const unmappedExternal = externalRules.filter((r) => {
                    const tn = nodeOfUart(r.then[0].uart);
                    const tp = tn ? byId(tn.id) : null;
                    return !(tp && ACTION_BINDINGS_UI[tp.id]);
                });
                let compileOk = false;
                let compileMsg = '';
                if (!editable.length) {
                    compileMsg = '请先添加/固化 1 条规则';
                } else if (editable.length > 8) {
                    compileMsg = '最多 8 条规则（当前 ' + editable.length + ' 条）';
                } else if (!Number.isInteger(w1PeriodMs) || w1PeriodMs < 1 || w1PeriodMs > 600000) {
                    compileMsg = '周期必须是 1..600000 的整数';
                } else if (!eventsOk) {
                    compileMsg = illegal.length + ' 条规则结构/字段不合法';
                } else if (unmappedExternal.length) {
                    compileMsg = unmappedExternal.length + ' 条外接执行器尚未绑定 DDCP 动作能力（可保存，不能编译/下发）';
                } else {
                    compileOk = true;
                    compileMsg = editable.length + ' 条规则（任意触发/条件 → 执行器，AXK-RUN v3 显式通道，命中动作按顺序执行，同执行器后写覆盖）';
                }
                return [
                    ['结构 schema', nodes.length > 0, nodes.length ? '通过' : '画布为空'],
                    ['能力存在性', capsOk, capsOk ? '全部命中注册表' : '有节点的能力解析不到'],
                    ['主机在位', hasHost, hasHost ? '唯一主机' : '缺主机'],
                    ['通道不冲突', !dup, dup ? 'UART 重复占用' : '已用 ' + used.length + '/' + HOST_UARTS],
                    ['插口已接', unassigned === 0, unassigned ? unassigned + ' 个插件未接 UART' : '全部已接'],
                    ['规则合法', eventsOk, eventsOk ? '触发/条件/动作合法' : illegal.length + ' 条规则结构/字段不合法'],
                    ['实例上限', plugins.length <= HOST_UARTS, '插件 ' + plugins.length + '/' + HOST_UARTS],
                    ['至少一个触发源', hasTrigger, hasTrigger ? '触发源 ' + sensors + ' 个 / 内置周期' : '缺触发源'],
                    ['编译约束', compileOk, compileMsg],
                ];
            }, [nodes, hostNode, userRules, w1PeriodMs]);

            // 逻辑预览：按「传感器 + 事件」分组，下面挂它能触发的动作
            const EVENT_TEXT = {
                person_enter: ['有人靠近', 'person enters'],
                person_leave: ['有人离开', 'person leaves'],
                temp_change: ['温度变化', 'temperature changes'],
                tick: ['周期触发', 'periodic tick'],
            };
            const ACTION_TEXT = {
                'light.set': ['开灯', 'turn the light on'],
                'speech.ask_llm': ['语音播报', 'speak'],
                'screen.show': ['显示文字', 'show text'],
                'servo.set_angle': ['转到角度', 'set the angle'],
                'motor.run': ['转动电机', 'run the motor'],
                'relay.set': ['切换继电器', 'switch the relay'],
                'sensor.read_temp': ['读取温度', 'read the temperature'],
                'led.set': ['设置板载灯', 'set the onboard LED'],
            };
            const L = (pair, fallback) => (pair ? (lang === 'zh' ? pair[0] : pair[1]) : fallback);

            /** 某路 UART 上传感器可用的字段（静态 catalog + capability.report display 的动态字段） */
            const sensorFieldsFor = (uart) => {
                const n = nodes.filter((x) => String(x.uart) === String(uart))[0];
                if (!n) return [];
                const meta = byId(n.id) || {};
                const disc = discoveredDevices[String(uart)];
                const raw = (disc && disc.display && disc.display.fields && disc.display.fields.length)
                    ? disc.display.fields
                    : (meta.fields || []);
                return raw.map((f) => ({
                    cap: Number(f.cap), arg: Number(f.arg),
                    label: f.label || ('字段' + f.cap + '.' + f.arg),
                    unit: f.unit || '', scale: Number(f.scale || 1),
                    precision: Number.isInteger(Number(f.precision)) ? Number(f.precision) : 0,
                    bool: !!f.bool,
                })).filter((f) => Number.isInteger(f.cap) && Number.isInteger(f.arg));
            };
            const cmpWord = (c) => (RULE_CMPS_UI.filter((x) => x[0] === c)[0] || [c, c])[1];
            const leafText = (x) => {
                const field = sensorFieldsFor(x.uart).filter((f) => f.cap === Number(x.cap) && f.arg === Number(x.arg))[0];
                const raw = Number(x.value);
                const shown = Number.isFinite(field && field.scale) ? (raw * field.scale).toFixed(field.precision || 0) : String(raw);
                const val = field && field.bool ? (raw ? '1' : '0') : (shown + (field && field.unit ? field.unit : ''));
                return (x.not ? '非(' : '') + (field ? field.label : ('cap' + x.cap + '.' + x.arg)) + ' ' + cmpWord(x.cmp) + ' ' + val + (x.not ? ')' : '');
            };
            const conditionSummary = (cond) => {
                if (!cond) return '';
                const any = Array.isArray(cond.anyOf) ? cond.anyOf : null;
                if (any) {
                    return any.map((g) => {
                        const all = Array.isArray(g && g.allOf) ? g.allOf : (Array.isArray(g) ? g : [g]);
                        return all.map(leafText).join(' 且 ');
                    }).filter(Boolean).join(' 或 ');
                }
                if (Array.isArray(cond.allOf)) return cond.allOf.map(leafText).join(' 且 ');
                if (cond.op) {
                    const join = cond.op === 'or' ? ' 或 ' : (cond.op === 'and' ? ' 且 ' : '');
                    const parts = (cond.children || []).map((c) => {
                        if (c && c.op) return '(' + conditionSummary({ op: c.op, children: c.children }) + ')';
                        return leafText(c);
                    });
                    return cond.op === 'not' ? '非(' + parts.join('') + ')' : parts.join(join);
                }
                return leafText(cond);
            };

            const logicGroups = React.useMemo(() => {
                const rgbAction = (args) => ({
                    uid: 'builtin-rgb', uart: null, builtin: true,
                    name: '板载 RGB 灯', icon: 'light', cap: 'led.set',
                    args: Object.assign({ on: true, color: 'red' }, args || {}),
                    label: '设置板载 RGB',
                });
                const externalAction = (t) => {
                    const tn = nodes.filter((n) => String(n.uart) === String(t && t.uart))[0];
                    const tp = tn ? byId(tn.id) : null;
                    if (!tn || !tp) return null;
                    const na = normalizeActionArgs(tp, t.args);
                    const action = t.action || tp.cap;
                    const label = (ACTION_BINDINGS_UI[tp.id] && ACTION_BINDINGS_UI[tp.id].label)
                        || (ACTION_TEXT[action] ? L(ACTION_TEXT[action], action) : action);
                    return {
                        uid: 'node-' + tn.uid, uart: tn.uart, nodeUid: tn.uid, builtin: false,
                        name: pl(tp).name, icon: tp.icon, cap: action,
                        args: na.ok ? na.args : Object.assign({}, t.args || {}),
                        label,
                    };
                };
                // 1) 有用户规则：按规则渲染（可编辑）；任意触发源/条件 → 内置 RGB 或画布执行器
                if (userRules.length) {
                    return userRules.map((r) => {
                        const isTick = r.source === 'tick';
                        const sNode = isTick ? null : nodes.filter((n) => String(n.uart) === String(r.uart))[0];
                        const sp = sNode ? byId(sNode.id) : null;
                        if (!isTick && !sp) return null;
                        const t = (r.then || [])[0];
                        if (!t) return null;
                        const act = t.target === BUILTIN_RGB_TARGET
                            ? (t.action === 'led.set' ? rgbAction(t.args) : null)
                            : externalAction(t);
                        if (!act) return null;
                        return {
                            key: r.id,
                            ruleId: r.id,
                            source: isTick ? 'tick' : 'sensor',
                            sensorUid: isTick ? 'builtin-tick' : sNode.uid,
                            sensorName: isTick ? '周期触发' : pl(sp).name,
                            sensorIcon: isTick ? 'cpu' : sp.icon,
                            uart: isTick ? null : r.uart,
                            event: isTick ? 'tick' : r.event,
                            eventLabel: isTick ? '周期' : L(EVENT_TEXT[r.event], r.event),
                            conditionText: conditionSummary(r.condition),
                            actions: [act],
                        };
                    }).filter(Boolean);
                }
                // 2) 没有用户规则：为当前传感器事件 + 内置周期触发推断“→ 板载 RGB”候选（只读）
                const sensors = nodes.filter((n) => {
                    const p = byId(n.id);
                    return p && (p.io && p.io.out ? p.io.out.length : 0) > 0 && n.uart;
                });
                const groups = [];
                sensors.forEach((s) => {
                    const sp = byId(s.id);
                    (sp.io.out || []).forEach((ev) => {
                        groups.push({
                            key: s.uid + ':' + ev,
                            source: 'sensor',
                            sensorUid: s.uid,
                            sensorName: pl(sp).name,
                            sensorIcon: sp.icon,
                            uart: s.uart,
                            event: ev,
                            eventLabel: L(EVENT_TEXT[ev], ev),
                            conditionText: ev === 'person_enter' ? '有人 = 1' : (ev === 'person_leave' ? '有人 = 0' : ''),
                            actions: [rgbAction({ on: true, color: ev === 'person_leave' ? 'blue' : 'red' })],
                        });
                    });
                });
                groups.push({
                    key: 'builtin-tick:tick', source: 'tick', sensorUid: 'builtin-tick',
                    sensorName: '周期触发', sensorIcon: 'cpu', uart: null, event: 'tick',
                    eventLabel: '周期', conditionText: '',
                    actions: [rgbAction({ on: true, color: 'cyan' })],
                });
                return groups;
            }, [nodes, lang, userRules, discoveredDevices]);

            /** 只读流图布局：左侧传感器事件、右侧动作，自动排布（不拖拽、不缩放） */
            const flowLayout = React.useMemo(() => {
                const NW2 = 152;
                const NH2 = 46;
                const GAP = 12;
                const COL_GAP = 96;
                const left = [];
                const right = [];
                const edges = [];
                let y = 6;
                logicGroups.forEach((g) => {
                    const gid = 'g:' + g.key;
                    left.push({
                        id: gid,
                        x: 6,
                        y,
                        w: NW2,
                        h: NH2,
                        icon: g.sensorIcon,
                        title: g.sensorName,
                        sub: g.eventLabel,
                        ch: g.source === 'tick' ? '内置' : 'UART' + g.uart,
                        kind: 'sensor',
                    });
                    let ay = y;
                    g.actions.forEach((a) => {
                        const aid = 'a:' + g.key + '>' + a.uid;
                        right.push({
                            id: aid,
                            x: 6 + NW2 + COL_GAP,
                            y: ay,
                            w: NW2,
                            h: NH2,
                            icon: a.icon,
                            title: a.label,
                            sub: a.name,
                            ch: a.uart ? 'UART' + a.uart : '内置',
                            kind: 'action',
                        });
                        edges.push({ key: g.key + '>' + a.uid, from: gid, to: aid });
                        ay += NH2 + GAP;
                    });
                    y = Math.max(y + NH2 + GAP, ay) + 8;
                });
                const nodes = left.concat(right);
                const byIdMap = {};
                nodes.forEach((n) => { byIdMap[n.id] = n; });
                return { nodes, edges, byIdMap, width: 6 + NW2 + COL_GAP + NW2 + 6, height: Math.max(y, 120) };
            }, [logicGroups]);
            /** 把自动推断的规则固化成可编辑数据 */
            const pinRules = React.useCallback(() => {
                if (!logicGroups.length) return;
                setUserRules(logicGroups.map((g, i) => ({
                    id: 'r' + (i + 1) + '-' + Date.now().toString(36),
                    source: g.source || 'sensor',
                    ...(g.source === 'tick' ? {} : { uart: g.uart, event: g.event }),
                    ...(g.source === 'tick' ? { event: 'tick' } : {}),
                    then: [{
                        target: BUILTIN_RGB_TARGET,
                        action: 'led.set',
                        args: Object.assign({}, g.actions[0].args || {}),
                    }],
                })));
                say(t('pinned'));
            }, [logicGroups, say, t]);

            const newRuleDraft = React.useCallback(() => {
                const sensorNodes = nodes.filter((n) => {
                    const p = byId(n.id);
                    return n.uart && p && (p.io && p.io.out ? p.io.out.length : 0) > 0;
                });
                if (sensorNodes.length) {
                    const n0 = sensorNodes[0];
                    const p0 = byId(n0.id);
                    return {
                        source: 'sensor', uart: String(n0.uart),
                        event: ((p0.io && p0.io.out) || [])[0] || '',
                        groups: [], to: 'builtin', color: 'red', args: {},
                    };
                }
                return { source: 'tick', uart: '', event: 'tick', groups: [], to: 'builtin', color: 'red', args: {} };
            }, [nodes]);
            // 把任意 AND/OR/NOT 条件转成表单的 DNF（anyOf(allOf(leaf))）；不能安全展开时保留原结构。
            const draftGroupsFor = (cond) => {
                const row = (x) => ({
                    uart: String(x.uart), cap: Number(x.cap), arg: Number(x.arg),
                    cmp: x.cmp || 'gt', value: Number(x.value), not: x.not === true,
                });
                if (cond === undefined || cond === null) return { groups: [], complete: true };
                if (typeof cond !== 'object' || Array.isArray(cond)) return { groups: [], complete: false };
                const MAX_TERMS = 32;
                const combineAnd = (a, b) => {
                    const out = [];
                    for (const x of a) for (const y of b) {
                        out.push(x.concat(y));
                        if (out.length > MAX_TERMS) return null;
                    }
                    return out;
                };
                const toDnf = (node, negated) => {
                    if (!node || typeof node !== 'object' || Array.isArray(node)) return null;
                    if (Array.isArray(node.anyOf)) {
                        const children = node.anyOf.map((g) => (g && Array.isArray(g.allOf)
                            ? { op: 'and', children: g.allOf }
                            : (Array.isArray(g) ? { op: 'and', children: g } : g)));
                        return toDnf({ op: 'or', children }, negated);
                    }
                    if (Array.isArray(node.allOf)) return toDnf({ op: 'and', children: node.allOf }, negated);
                    if (node.op === 'not') {
                        const ch = Array.isArray(node.children) ? node.children : [];
                        if (ch.length !== 1) return null;
                        return toDnf(ch[0], !negated);
                    }
                    if (node.op === 'and' || node.op === 'or') {
                        const ch = Array.isArray(node.children) ? node.children : [];
                        if (!ch.length) return null;
                        // 取反时按德摩根定律翻转 AND/OR，并把 NOT 下推到叶子。
                        const isAnd = (node.op === 'and') !== !!negated;
                        let acc = isAnd ? [[]] : [];
                        for (const c of ch) {
                            const sub = toDnf(c, negated);
                            if (!sub) return null;
                            if (isAnd) {
                                acc = combineAnd(acc, sub);
                                if (!acc) return null;
                            } else {
                                acc = acc.concat(sub);
                                if (acc.length > MAX_TERMS) return null;
                            }
                        }
                        return acc;
                    }
                    if (node.uart === undefined) return null;
                    return [[{ ...node, not: (node.not === true) !== !!negated }]];
                };
                let dnf;
                try { dnf = toDnf(cond, false); } catch (e) { dnf = null; }
                if (!Array.isArray(dnf)) return { groups: [], complete: false };
                return {
                    complete: true,
                    groups: dnf.map((leaves) => ({ rows: leaves.map(row) })).filter((g) => g.rows.length > 0),
                };
            };
            const saveRuleDraft = React.useCallback(() => {
                const d = ruleDraft;
                if (!d) return;
                let uart = null; let event = 'tick';
                if (d.source !== 'tick') {
                    uart = Number(d.uart); event = d.event;
                    const srcNode = nodes.filter((n) => String(n.uart) === String(uart))[0];
                    const srcP = srcNode ? byId(srcNode.id) : null;
                    if (!uart || !event || !srcNode || !srcP || ((srcP.io && srcP.io.out) || []).indexOf(event) < 0) {
                        say('请完整选择触发传感器和事件');
                        return;
                    }
                }
                let actionThen;
                if (!d.to || d.to === 'builtin') {
                    if (d.color !== 'off' && !RGB_COLORS_UI.some((c) => c[0] === d.color)) {
                        say('请选择合法的 RGB 颜色');
                        return;
                    }
                    const rgbArgs = d.color === 'off' ? { on: false, color: 'red' } : { on: true, color: d.color || 'red' };
                    actionThen = { target: BUILTIN_RGB_TARGET, action: 'led.set', args: rgbArgs };
                } else {
                    const targetUart = Number(String(d.to).replace(/^uart:/, ''));
                    const tn = nodes.filter((n) => String(n.uart) === String(targetUart))[0];
                    const tp = tn ? byId(tn.id) : null;
                    if (!tn || !tp || !isActionTargetPlugin(tp)) {
                        say('请选择有效的执行器');
                        return;
                    }
                    const na = normalizeActionArgs(tp, d.args);
                    if (!na.ok) { say('动作参数不合法：' + na.error); return; }
                    actionThen = { uart: targetUart, action: tp.cap, args: na.args };
                }
                let condition;
                if (!d.conditionDirty && d.preservedCondition) {
                    // 未改条件时原样保留（含 op:and/or/not 的旧结构和无法展开的复杂条件）。
                    condition = JSON.parse(JSON.stringify(d.preservedCondition));
                } else {
                    const groups = [];
                    for (const grp of (d.groups || [])) {
                        const rows = (grp && grp.rows) || [];
                        if (!rows.length) continue;
                        const leaves = [];
                        for (const x of rows) {
                            const sn = nodes.filter((n) => String(n.uart) === String(x.uart))[0];
                            if (!sn || !RULE_CMPS_UI.some((c) => c[0] === x.cmp) || !Number.isInteger(Number(x.value))) {
                                say('条件不完整或阈值不是整数');
                                return;
                            }
                            leaves.push({
                                uart: Number(x.uart), cap: Number(x.cap), arg: Number(x.arg),
                                cmp: x.cmp, value: Math.max(-32768, Math.min(32767, Math.round(Number(x.value)))),
                                ...(x.not ? { not: true } : {}),
                            });
                        }
                        groups.push({ allOf: leaves });
                    }
                    condition = groups.length ? { anyOf: groups } : undefined;
                }
                const existing = d.id ? userRules.filter((r) => r.id === d.id)[0] : null;
                if (d.id && !existing) {
                    setRuleDraft(null);
                    say('该规则已被删除，保存未生效');
                    return;
                }
                const next = {
                    id: existing ? existing.id : ('r' + Date.now().toString(36)),
                    source: d.source === 'tick' ? 'tick' : 'sensor',
                    ...(d.source === 'tick' ? { event: 'tick' } : { uart, event }),
                    ...(condition ? { condition } : {}),
                    then: [actionThen],
                };
                setUserRules((prev) => (existing
                    ? prev.map((r) => (r.id === existing.id ? next : r))
                    : prev.concat(next)));
                setRuleDraft(null);
                say(t(existing ? 'ruleUpdated' : 'ruleSaved'));
            }, [ruleDraft, nodes, userRules, say, t]);

            /** 点规则卡片：触发源与执行器节点（若有）同时高亮。 */
            const focusRule = React.useCallback((g) => {
                if (!g) return;
                const a = (g.actions || [])[0];
                setFlow({ from: g.sensorUid, to: a && a.nodeUid ? a.nodeUid : g.sensorUid });
                setTimeout(() => setFlow(null), 900);
            }, []);

            const editRule = React.useCallback((g) => {
                const r = userRules.filter((x) => x.id === g.ruleId)[0];
                if (!r) return;
                const a = (r.then || [])[0] || {};
                const args = a.args || {};
                const isBuiltin = a.target === BUILTIN_RGB_TARGET || (!a.target && a.action === 'led.set' && !a.uart);
                let draftArgs = {};
                if (!isBuiltin) {
                    const tn = nodes.filter((n) => String(n.uart) === String(a.uart))[0];
                    const tp = tn ? byId(tn.id) : null;
                    const na = tp ? normalizeActionArgs(tp, args) : { ok: false };
                    draftArgs = na.ok ? na.args : Object.assign({}, args);
                }
                const draftCondition = draftGroupsFor(r.condition);
                setRuleDraft({
                    id: r.id, source: r.source === 'tick' ? 'tick' : 'sensor',
                    uart: r.uart !== undefined && r.uart !== null ? String(r.uart) : '',
                    event: r.event || 'tick',
                    groups: draftCondition.groups,
                    preservedCondition: r.condition ? JSON.parse(JSON.stringify(r.condition)) : null,
                    conditionComplete: draftCondition.complete,
                    conditionDirty: false,
                    to: isBuiltin ? 'builtin' : ('uart:' + Number(a.uart)),
                    color: args.on === false ? 'off' : (args.color || 'red'),
                    args: draftArgs,
                });
            }, [userRules, nodes]);

            const deleteRule = React.useCallback((id) => {
                setUserRules((prev) => prev.filter((r) => r.id !== id));
                setRuleDraft((cur) => (cur && cur.id === id ? null : cur));
            }, []);
            const moveRule = React.useCallback((id, dir) => {
                setUserRules((prev) => {
                    const i = prev.findIndex((r) => r.id === id);
                    const j = i + dir;
                    if (i < 0 || j < 0 || j >= prev.length) return prev;
                    const next = prev.slice();
                    const tmp = next[i]; next[i] = next[j]; next[j] = tmp;
                    return next;
                });
            }, []);
            /** 仿真按「事件 × 动作」逐条播，画布高亮起止插件 */
            const logicRules = React.useMemo(() => {
                const out = [];
                logicGroups.forEach((g) => {
                    g.actions.forEach((a) => {
                        out.push({
                            key: g.key + '>' + a.uid,
                            fromUid: g.sensorUid,
                            toUid: a.nodeUid || a.uid,
                            sentence: g.sensorName + ' ' + g.eventLabel + ' → ' + a.label + '（' + a.name + '）',
                        });
                    });
                });
                return out.slice(0, 24);
            }, [logicGroups]);

            const runLogic = React.useCallback(() => {
                if (runningLogic || !logicRules.length) return;
                if (logicTimer.current) clearTimeout(logicTimer.current);
                setRunningLogic(true);
                setTrace([]);
                setActiveRule(null);
                let i = 0;
                const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                const step = () => {
                    if (i >= logicRules.length) {
                        setRunningLogic(false);
                        setActiveRule(null);
                        setFlow(null);
                        return;
                    }
                    const r = logicRules[i];
                    setActiveRule(r.key);
                    setFlow({ from: r.fromUid, to: r.toUid });
                    // 用真实经过的毫秒数，不再编造 4ms/16ms
                    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                    setTrace((prev) => prev.concat({ at: Math.max(0, Math.round(now - t0)), text: r.sentence }));
                    i += 1;
                    logicTimer.current = setTimeout(step, 320);
                };
                step();
            }, [logicRules, runningLogic]);

            // ── 硬件插件注册表：目录来自宿主（内置清单 + 已安装目录），不再写死在界面代码里 ──
            const [catalogRev, setCatalogRev] = React.useState(0);
            const [pluginDirOpen, setPluginDirOpen] = React.useState(false);
            const [pluginSource, setPluginSource] = React.useState('');
            const [pluginGuide, setPluginGuide] = React.useState(false);
            const [pluginMsg, setPluginMsg] = React.useState('');
            const [pluginUpdates, setPluginUpdates] = React.useState({});

            const reloadCatalog = React.useCallback(async () => {
                try {
                    const res = await fetch('/aipi-workbench/plugins', { headers: { accept: 'application/json' } });
                    if (!res.ok) return;
                    const data = await res.json();
                    if (data && Array.isArray(data.plugins) && data.plugins.length) {
                        CATALOG = data.plugins;
                        setCatalogRev((n) => n + 1);
                    }
                } catch { /* 没有路由（纯浏览器预览）就用内置兜底 */ }
            }, []);

            React.useEffect(() => { reloadCatalog(); }, [reloadCatalog]);

            const checkUpdates = React.useCallback(async () => {
                setPluginMsg('');
                try {
                    const res = await fetch('/aipi-workbench/plugins/updates', { headers: { accept: 'application/json' } });
                    const data = await res.json();
                    const map = {};
                    (data && data.updates ? data.updates : []).forEach((u) => { map[u.id] = u; });
                    setPluginUpdates(map);
                    const n = Object.keys(map).filter((k) => map[k].outdated).length;
                    setPluginMsg(n ? n + ' 个插件有新版本' : '插件都是最新版本');
                } catch {
                    setPluginMsg('版本检查不可用（宿主没有提供接口）');
                }
            }, []);

            const [pluginInstalling, setPluginInstalling] = React.useState(false);
            const installFromSource = React.useCallback(async () => {
                const src = String(pluginSource || '').trim();
                if (!src || pluginInstalling) return;
                setPluginInstalling(true);
                setPluginMsg('');
                try {
                    const res = await fetch('/aipi-workbench/plugins/install', {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ source: src }),
                    });
                    const data = await res.json();
                    if (data.ok) {
                        setPluginMsg(tt('已安装 ' + data.installed.name + '（v' + data.installed.version + '）', 'Installed ' + data.installed.name + ' v' + data.installed.version));
                        setPluginSource('');
                        await reloadCatalog();
                    } else {
                        setPluginMsg(tt('安装失败：' + (data.error || '未知错误'), 'Failed: ' + (data.error || 'unknown')));
                    }
                } catch (e) {
                    setPluginMsg(tt('安装失败：' + String((e && e.message) || e), String((e && e.message) || e)));
                } finally {
                    setPluginInstalling(false);
                }
            }, [pluginSource, pluginInstalling, reloadCatalog, tt]);

            const installPlugin = React.useCallback(async (manifest) => {
                try {
                    const res = await fetch('/aipi-workbench/plugins/install', {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ manifest }),
                    });
                    const data = await res.json();
                    if (!data.ok) { setPluginMsg('安装失败：' + (data.error || '未知错误')); return false; }
                    setPluginMsg('已注册 ' + manifest.name + '（' + manifest.id + '）');
                    await reloadCatalog();
                    return true;
                } catch (e) {
                    setPluginMsg('安装失败：' + String((e && e.message) || e));
                    return false;
                }
            }, [reloadCatalog]);

            const removePlugin = React.useCallback(async (id) => {
                try {
                    const res = await fetch('/aipi-workbench/plugins/install', {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ remove: id }),
                    });
                    const data = await res.json();
                    setPluginMsg(data.ok ? '已删除 ' + id : '删除失败：' + (data.error || '未知错误'));
                    await reloadCatalog();
                } catch (e) {
                    setPluginMsg('删除失败：' + String((e && e.message) || e));
                }
            }, [reloadCatalog]);
            // ── Agent 通道：浏览器这侧的命令执行器 ────────────────────────────
            // 宿主 index.js 把命令排进队列，这里轮询取走、执行、回执。
            const AGENT_POLL = '/aipi-workbench/agent/poll';
            const AGENT_RESULT = '/aipi-workbench/agent/result';

            const agentRef = React.useRef(null);
            agentRef.current = async (cmd) => {
                const op = cmd && cmd.op;
                const args = (cmd && cmd.args) || {};
                if (op === 'state') {
                    return {
                        ok: true,
                        data: {
                            name: projName || null,
                            connected: !!connected,
                            nodes: nodes.map((n) => {
                                const pp = byId(n.id) || {};
                                return {
                                    uid: n.uid,
                                    pluginId: n.id,
                                    name: pl(pp).name,
                                    cat: pp.cat || '',
                                    capType: pp.capType || '',
                                    uart: n.uart || null,
                                    side: n.side || null,
                                };
                            }),
                            rules: userRules,
                            catalog: CATALOG.map((pp) => ({
                                id: pp.id,
                                name: pl(pp).name,
                                cat: pp.cat,
                                cap: pp.cap,
                                events: (pp.io && pp.io.out) || [],
                                params: (pp.io && pp.io.in) || [],
                            })),
                            validation: rules.map((r) => ({ name: r[0], ok: !!r[1], detail: r[2] })),
                        },
                    };
                }
                if (op === 'add_plugin') {
                    const pp = byId(args.pluginId);
                    if (!pp) return { ok: false, error: '未知插件 id：' + args.pluginId };
                    const r = addNode(args.pluginId, args.x == null ? null : args.x, args.y == null ? null : args.y);
                    if (!r.ok) return { ok: false, error: r.error };
                    return { ok: true, data: { added: args.pluginId, uid: r.uid, uart: r.uart } };
                }
                if (op === 'remove_plugin') {
                    if (!nodes.some((n) => n.uid === args.uid)) return { ok: false, error: '没有这个节点：' + args.uid };
                    removeNode(args.uid);
                    return { ok: true, data: { removed: args.uid } };
                }
                if (op === 'set_rules') {
                    const list = Array.isArray(args.rules) ? args.rules : [];
                    const norm = list.map((r, i) => ({
                        id: r.id || ('r' + (i + 1)),
                        source: r.source === 'tick' ? 'tick' : 'sensor',
                        ...(r.source === 'tick' ? { event: 'tick' } : { uart: Number(r.uart) || null, event: r.event || '' }),
                        ...(r.condition && typeof r.condition === 'object' ? { condition: r.condition } : {}),
                        then: Array.isArray(r.then) ? r.then.map((x) => ({
                            ...(x.target === BUILTIN_RGB_TARGET
                                ? { target: BUILTIN_RGB_TARGET }
                                : { uart: Number(x.uart) || null }),
                            action: x.action || '',
                            args: x.args || {},
                        })) : [],
                    })).filter((r) => (r.source === 'tick' || (r.uart && r.event)) && r.then.length);
                    setUserRules(norm);
                    return { ok: true, data: { count: norm.length } };
                }
                if (op === 'validate') {
                    const issues = [];
                    const hostNode = hostOf(nodes);
                    if (!hostNode) issues.push({ level: 'error', code: 'NO_HOST', message: '画布上没有主机' });
                    nodes.forEach((n) => {
                        const pp = byId(n.id) || {};
                        if (pp.capType === 'host') return;
                        if (!n.uart) issues.push({ level: 'error', code: 'NO_UART', message: '插件没接到主机：' + n.uid + ' ' + pl(pp).name });
                    });
                    userRules.forEach((r, i) => {
                        if (!nodes.some((n) => n.uart === r.uart)) {
                            issues.push({ level: 'error', code: 'RULE_TRIGGER_MISSING', message: '第 ' + (i + 1) + ' 条规则的触发通道 UART' + r.uart + ' 上没有插件' });
                        }
                        r.then.forEach((t) => {
                            if (t.target === BUILTIN_RGB_TARGET) return;
                            if (!nodes.some((n) => n.uart === t.uart)) {
                                issues.push({ level: 'error', code: 'RULE_TARGET_MISSING', message: '第 ' + (i + 1) + ' 条规则的执行通道 UART' + t.uart + ' 上没有插件' });
                            }
                        });
                    });
                    rules.forEach((r) => {
                        if (!r[1]) issues.push({ level: 'error', code: 'CHECK', message: r[0] + '：' + r[2] });
                    });
                    return { ok: true, data: { passed: issues.filter((x) => x.level === 'error').length === 0, issues } };
                }
                if (op === 'compile') {
                    return {
                        ok: true,
                        data: {
                            dsl,
                            summary: {
                                nodes: nodes.length,
                                channels: nodes.filter((n) => n.uart).length,
                                rules: userRules.length,
                            },
                        },
                    };
                }
                if (op === 'export_state') {
                    return { ok: true, data: { project: serialize(), name: projName || '' } };
                }
                if (op === 'import_state') {
                    try {
                    applyProject(JSON.stringify(args.project || {}), args.name || 'agent.aipi', { disconnect: true });
                        return { ok: true, data: { imported: true, nodes: (args.project && args.project.nodes ? args.project.nodes.length : 0) } };
                    } catch (e) {
                        return { ok: false, error: String((e && e.message) || e) };
                    }
                }
                if (op === 'simulate') {
                    const steps = [];
                    logicGroups.forEach((g) => g.actions.forEach((a) => steps.push({
                        at: steps.length * 12 + 4,
                        text: g.sensorName + ' ' + g.eventLabel + ' → ' + a.label + '（' + a.name + '）',
                    })));
                    return { ok: true, data: { steps } };
                }
                return { ok: false, error: '未知命令：' + op };
            };

            React.useEffect(() => {
                let stopped = false;
                // 工作台可能被挂载多份（侧栏预览 / 主画布各一个），只能有一个实例轮询，
                // 否则命令会被随机分到不同的状态副本上（曾出现 nodes 在 3/4 之间跳）。
                // 规则：只有可见实例参与，且最后声明可见的实例拥有通道。
                const ownerToken = {};
                const el = rootRef.current;
                const loop = async () => {
                    while (!stopped) {
                        if (window.__aipiAgentOwner !== ownerToken) {
                            const visible = el && el.isConnected && el.offsetWidth > 0;
                            if (!visible) { await new Promise((r) => setTimeout(r, 350)); continue; }
                            window.__aipiAgentOwner = ownerToken;
                        }
                        if (el && (!el.isConnected || el.offsetWidth === 0)) {
                            await new Promise((r) => setTimeout(r, 350));
                            continue;
                        }
                        try {
                            const res = await fetch(AGENT_POLL, { headers: { accept: 'application/json' } });
                            if (res.ok) {
                                const list = await res.json();
                                for (const cmd of (Array.isArray(list) ? list : [])) {
                                    let out;
                                    try {
                                        out = await agentRef.current(cmd);
                                    } catch (e) {
                                        out = { ok: false, error: String((e && e.message) || e) };
                                    }
                                    try {
                                        await fetch(AGENT_RESULT, {
                                            method: 'POST',
                                            headers: { 'content-type': 'application/json' },
                                            body: JSON.stringify(Object.assign({ id: cmd.id }, out)),
                                        });
                                    } catch { /* 回执失败：宿主那边会超时 */ }
                                }
                            }
                        } catch { /* 没有这条路由：静默，不影响界面 */ }
                        await new Promise((r) => setTimeout(r, 350));
                    }
                };
                loop();
                return () => {
                    stopped = true;
                    // 归属令牌要还回去：否则实例卸载后令牌悬空，下一个实例要等一轮才能接管
                    if (window.__aipiAgentOwner === ownerToken) window.__aipiAgentOwner = null;
                };
            }, []);
            // 必须有已固化（写进 logic.rules）的规则才能编译；自动推断的只读规则要先点“固化为规则”。
            const rulesValid = userRules.length > 0 && rules.every((r) => r[1]);
            const canPush = rulesValid;
            const deployChanges = React.useMemo(() => {
                if (!deployedBaseline) {
                    return userRules.length ? ['尚未确认设备当前运行的规则版本（基线未知）'] : [];
                }
                const out = [];
                userRules.forEach((r) => {
                    const d = deployedBaseline.rules.find((x) => x.id === r.id);
                    if (!d) out.push('新增规则');
                    else if (JSON.stringify(d) !== JSON.stringify(r)) out.push('修改规则');
                });
                deployedBaseline.rules.forEach((d) => { if (!userRules.some((r) => r.id === d.id)) out.push('删除规则'); });
                if (deployedBaseline.period !== w1PeriodMs) out.push('周期 ' + deployedBaseline.period + ' → ' + w1PeriodMs + ' ms');
                return out;
            }, [userRules, w1PeriodMs, deployedBaseline]);
            // 板载节点只在设备真正回读到 info 且无错误时才算在线，避免“端口开着但设备正在复位”的假在线。
            const deviceReady = !!(connected && deviceState && deviceState.info && !deviceState.error);
            const capGroups = React.useMemo(() => {
                const out = {};
                ((capabilities && capabilities.caps) || []).forEach((c) => {
                    const src = c.source || '?';
                    if (!out[src]) out[src] = { online: c.online !== false, caps: [] };
                    out[src].caps.push(c);
                    if (c.online === false) out[src].online = false;
                });
                return out;
            }, [capabilities]);
            const deviceLines = React.useMemo(() => {
                if (!deviceState) return null;
                const info = deviceState.info;
                let prog = '未读取';
                if (info) {
                    const slots = Array.isArray(info.slots) ? info.slots : [];
                    if (!slots.length) prog = '未发现已安装槽位';
                    else {
                        // 正式 host-control：active=-1 表示当前无可用槽；槽状态/seq/tries 为官方字段。
                        const activeIdx = (info.active === -1 || info.active === null || info.active === undefined) ? null : info.active;
                        const one = (activeIdx !== null && slots.find((x) => x && x.slot === activeIdx))
                            || slots.find((x) => x && x.state !== 'EMPTY') || null;
                        if (!one) prog = '未发现已安装槽位';
                        else prog = 'slot ' + one.slot + ' · ' + one.state + ' · seq ' + one.seq + ' · tries ' + one.tries;
                    }
                }
                let run = '未读取';
                if (deviceState.run) {
                    run = deviceState.run.state + ' · runs ' + deviceState.run.runs + ' · faults ' + deviceState.run.faults;
                }
                return { prog, run, error: deviceState.error || '' };
            }, [deviceState]);

            const statusInfo = React.useMemo(() => {
                const info = deviceState && deviceState.info;
                const run = deviceState && deviceState.run;
                let seq = null;
                if (info && Array.isArray(info.slots) && info.slots.length) {
                    const activeIdx = (info.active === -1 || info.active === null || info.active === undefined) ? null : info.active;
                    const one = (activeIdx !== null && info.slots.find((x) => x && x.slot === activeIdx))
                        || info.slots.find((x) => x && x.state !== 'EMPTY') || null;
                    if (one && one.seq !== undefined && one.seq !== null) seq = one.seq;
                }
                return {
                    seq,
                    runState: run && run.state ? String(run.state) : '',
                    faults: run ? (Number(run.faults) || 0) : 0,
                    error: (deviceState && deviceState.error) || '',
                };
            }, [deviceState]);
            const runLabel = connected
                ? ({ running: '运行中', idle: '空闲', stopped: '已停止', starting: '启动中', fault: '故障' }[statusInfo.runState] || statusInfo.runState || '—')
                : '已停止';
            // W2 能力报告：连接后先查一次；若还没有，就主动请求 power source（W1 首例）。
            const refreshCapabilities = async (requestReport) => {
                const desk = standaloneDesktop();
                const w2 = desk && desk.w2;
                if (!w2) return;
                try {
                    if (requestReport) {
                        reportBusyRef.current = true;
                        // 不传 source：固件 capability.report.request 会枚举全部 7 个 source（power+CH1..6），
                        // 必须等 CH 报告到齐再判定设备；传 source 只会等 power，CH 报告会在后面才到。
                        try { await w2.report({ timeoutMs: 3500 }); } catch { /* 旧固件可能不支持 */ }
                        finally { reportBusyRef.current = false; }
                    }
                    const c = await w2.capabilities();
                    const hasInfo = c && c.ok && (
                        (c.caps && c.caps.length > 0) ||
                        Object.keys(c.sources || {}).some((src) => {
                            const s = c.sources[src];
                            return s && ((s.plugin && s.plugin.name) || (s.display && s.display.title));
                        })
                    );
                    if (hasInfo) setCapabilities(c);
                } catch { /* 能力报告失败不影响连接/下发 */ }
            };
            const refreshStates = async () => {
                const desk = standaloneDesktop();
                const w2 = desk && desk.w2;
                if (!w2 || typeof w2.states !== 'function') return;
                // state.request 与 capability.report.request 在固件里共用 report_active；capability 枚举未完成时不要发。
                if (reportBusyRef.current || pushBusyRef.current) return;
                reportBusyRef.current = true;
                try {
                    const st = await w2.states({ timeoutMs: 1200 });
                    if (st && st.ok && st.reports) setLiveStates(st.reports);
                } catch { /* 旧固件无 state.report；忽略 */ }
                finally { reportBusyRef.current = false; }
            };
            const refreshDeviceState = async () => {
                const desk = standaloneDesktop();
                const w2 = desk && desk.w2;
                if (!w2) return;
                const gen = ++deviceStateGen.current;
                let next = { info: null, run: null, error: '' };
                // 复位/重新枚举后刚连上时设备可能还在启动，info/status 偶发超时；自动重试几次再显示错误。
                for (let attempt = 0; attempt < 3; attempt += 1) {
                    try {
                        const ir = await w2.info();
                        const sr = await w2.status();
                        const info = ir && ir.ok ? ir.response.result : null;
                        const run = sr && sr.ok ? sr.response.result : null;
                        const error = (!ir || !ir.ok) ? ((ir && ir.error) || 'info 失败')
                            : ((!sr || !sr.ok) ? ((sr && sr.error) || 'status 失败') : '');
                        next = { info, run, error };
                    } catch (e) {
                        next = { info: null, run: null, error: String((e && e.message) || e) };
                    }
                    if (!next.error) break;
                    if (attempt < 2) await new Promise((r) => setTimeout(r, 700));
                }
                if (deviceStateGen.current !== gen) return null;
                if (next.error) {
                    // 串口已掉线/设备复位后，主进程可能已把 connected 置 false；同步回 UI，避免“已连接”假象。
                    try {
                        const ws = await w2.state();
                        if (deviceStateGen.current !== gen) return null;
                        if (ws && !ws.connected) {
                            setConnected(false);
                            setDeployedBaseline(null);
                            say('设备连接已断开，请重新连接');
                        }
                    } catch { /* ignore */ }
                }
                setDeviceState(next);
                return next;
            };
            // 正式 host-control 不含 capability.report 请求；先读 info/status，再展示可选扩展已缓存的报告。
            const refreshAll = async () => {
                await refreshDeviceState();
                await refreshCapabilities(true);
                try {
                    const w2 = standaloneDesktop() && standaloneDesktop().w2;
                    const c = w2 ? await w2.capabilities() : null;
                    const all = c && c.sources && ['power', 'CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6']
                        .every((k) => !!c.sources[k]);
                    if (all) await refreshStates();
                } catch { /* ignore */ }
            };
            // 只有设备回读到“目标槽位 VALID 且 seq 一致、run.status 为 running”才算下发确认。
            const programIsRunning = async (w2, slotNo, seqNo) => {
                const ir = await w2.info();
                const sr = await w2.status();
                const info = ir && ir.ok ? ir.response.result : null;
                const run = sr && sr.ok ? sr.response.result : null;
                const slot = info && Array.isArray(info.slots)
                    ? info.slots.find((s) => s && Number(s.slot) === Number(slotNo))
                    : null;
                return !!(slot && slot.state === 'VALID' && Number(slot.seq) === Number(seqNo)
                    && run && run.state === 'running');
            };
            const waitProgramRunning = async (w2, slotNo, seqNo, tries) => {
                const count = tries || 24;
                for (let i = 0; i < count; i += 1) {
                    try { if (await programIsRunning(w2, slotNo, seqNo)) return true; } catch { /* 设备还在启动，继续等 */ }
                    await new Promise((r) => setTimeout(r, 150));
                }
                return false;
            };
            // 下发后设备复位会先让 COM17 消失、再重新枚举；自动等待并重连，避免用户点到正在复位的端口。
            // 返回 {ok} 或 {ok:false, stage, error}，由 pushToDevice 决定是否把下发结果标为成功。
            const reconnectAfterReboot = async (portPath, expected) => {
                const desk = standaloneDesktop();
                const w2 = desk && desk.w2;
                if (!w2 || !portPath) return { ok: false, stage: 2, error: '缺少设备串口路径，无法自动重连' };
                setReconnecting(true);
                try {
                    const start = Date.now();
                    let sawGone = false;
                    let portBack = false;
                    while (Date.now() - start < 20000) {
                        let ports = [];
                        try { const lr = await w2.listPorts(); ports = (lr && lr.ports) || []; } catch { /* 还没回来 */ }
                        const has = ports.some((p) => p.path === portPath);
                        if (!has) sawGone = true;
                        if (sawGone && has) { portBack = true; break; }
                        // 端口在 8 秒内都没消失：可能设备没有按预期复位，交回用户手动连接。
                        if (!sawGone && Date.now() - start > 8000) break;
                        await new Promise((r) => setTimeout(r, 500));
                    }
                    if (!sawGone) return { ok: false, stage: 2, error: '设备未重新枚举，请稍后重新连接确认' };
                    if (!portBack) return { ok: false, stage: 2, error: '设备重启后未重新出现，请检查连接后重新确认' };
                    await new Promise((r) => setTimeout(r, 1800));
                    let c = null;
                    for (let i = 0; i < 10; i += 1) {
                        c = await w2.connect({ path: portPath, baudRate: 115200 });
                        if (c && c.ok) break;
                        await new Promise((r) => setTimeout(r, 800));
                    }
                    if (!c || !c.ok) return { ok: false, stage: 2, error: '设备已重启但自动重连失败，请点“连接设备”后确认' };
                    setConnected(true);
                    setPortPath(portPath || '');
                    say('设备已重启，正在回读状态…');
                    const st = await refreshDeviceState();
                    await refreshCapabilities(false);
                    if (st === null) return { ok: false, stage: 3, error: '回读被后续状态请求取代，请重新连接确认' };
                    if (st && st.error) {
                        try { await w2.disconnect(); } catch { /* ignore */ }
                        setConnected(false);
                        setDeployedBaseline(null);
                        return { ok: false, stage: 3, error: '设备自动重连后回读失败：' + st.error };
                    }
                    setDeployStage(3);
                    setPushStep('回读确认中…');
                    const confirmed = await waitProgramRunning(w2, expected && expected.slot, expected && expected.seq);
                    if (!confirmed) {
                        return {
                            ok: false, stage: 3,
                            error: '重连成功但未回读到 slot ' + (expected && expected.slot) + ' seq ' + (expected && expected.seq) + ' 处于 VALID/running',
                        };
                    }
                    await refreshDeviceState();
                    return { ok: true };
                } catch (e) {
                    return { ok: false, stage: 2, error: '自动重连异常：' + ((e && e.message) || e) };
                } finally {
                    setReconnecting(false);
                }
            };
            // 页面重载后若主进程串口仍连着，以 w2.state 为准同步 UI；工程文件里的 connected 不采用。
            React.useEffect(() => {
                const desk = standaloneDesktop();
                const w2 = desk && desk.w2;
                if (!w2 || typeof w2.state !== 'function') return undefined;
                let cancelled = false;
                (async () => {
                    try {
                        const st = await w2.state();
                        if (cancelled || !st || !st.connected) return;
                        setConnected(true);
                        if (st.path) setPortPath(st.path);
                        await refreshCapabilities(false);
                        if (!cancelled) await refreshDeviceState();
                    } catch { /* 同步失败不影响手动连接 */ }
                })();
                return () => { cancelled = true; };
            }, []);
            // 拔线/设备自复位时主进程已标记断开；轻量轮询让画布节点与“底板已连接”及时收回，避免假在线。
            React.useEffect(() => {
                if (!connected) return undefined;
                const desk = standaloneDesktop();
                const w2 = desk && desk.w2;
                if (!w2 || typeof w2.state !== 'function') return undefined;
                let cancelled = false;
                const timer = setInterval(async () => {
                    try {
                        const st = await w2.state();
                        if (cancelled) return;
                        if (st && st.connected === false) {
                            deviceStateGen.current += 1;
                            setConnected(false);
                            setDeployedBaseline(null);
                            setPortPath('');
                            setCapabilities(null);
                            setLiveStates({});
                            setDeviceState(null);
                            say('设备连接已断开');
                        } else if (st && st.connected) {
                            if (pushBusyRef.current) return;
                            const c = await w2.capabilities();
                            if (cancelled) return;
                            const all = c && c.sources && ['power', 'CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6']
                                .every((k) => !!c.sources[k]);
                            void refreshCapabilities(false);
                            if (all) {
                                await refreshStates();
                            }
                        }
                    } catch { /* ignore */ }
                }, 2000);
                return () => { cancelled = true; clearInterval(timer); };
            }, [connected, say]);
            const connectDevice = async () => {
                const desk = standaloneDesktop();
                const w2 = desk && desk.w2;
                if (w2) {
                    if (scanning) return;
                    if (reconnecting) { say('设备正在重启，正在自动重连…'); return; }
                    if (pushing) { say('正在下发，请稍候…'); return; }
                    if (connected) {
                        deviceStateGen.current += 1;
                        try {
                            await w2.disconnect();
                            const off = await w2.capabilities();
                            if (off && off.ok) setCapabilities(off.caps && off.caps.length ? off : null);
                            setLiveStates({});
                        } catch { /* ignore */ }
                        setConnected(false);
                        setDeployedBaseline(null);
                        setPortPath('');
                        setDeviceState(null);
                        say(t('devConnected'));
                        return;
                    }
                    setScanning(true);
                    try {
                        const lr = await w2.listPorts();
                        if (!lr || !lr.ok) throw new Error((lr && lr.error) || '串口不可用');
                        const ports = Array.isArray(lr.ports) ? lr.ports : [];
                        if (!ports.length) throw new Error('未发现串口');
                        let chosen = ports.find((p) => String(p.vendorId || '').toLowerCase() === 'ffff'
                            && String(p.productId || '').toLowerCase() === '0002') || null;
                        if (!chosen && ports.length === 1) chosen = ports[0];
                        // 绝不再让用户在其它串口（COM1/COM3/COM7 等）里猜设备；找不到 MagicV1 USB-CDC 就明确提示。
                        if (!chosen) {
                            say('未发现 MagicV1 设备（COM17 可能正在重启）；请稍候再点“连接设备”');
                            return;
                        }
                        const path = chosen.path || chosen.comName;
                        const c = await w2.connect({ path, baudRate: 115200 });
                        if (!c || !c.ok) throw new Error((c && c.error) || '连接失败');
                        setConnected(true);
                        setPortPath(path || '');
                        say('已连接 ' + path);
                        void refreshAll();
                    } catch (e) {
                        say('连接失败：' + ((e && e.message) || e));
                    } finally {
                        setScanning(false);
                    }
                    return;
                }
                if (connected) { setConnected(false); say(t('devConnected')); return; }
                setScanning(true);
                setTimeout(() => {
                    setScanning(false);
                    setConnected(true);
                    say('found: AiPi-NodeMCU-Hub · 枚举到 3 个插件');
                }, 900);
            };
            const exportRunfile = async () => {
                const desk = standaloneDesktop();
                if (!desk || typeof desk.compileOffline !== 'function') {
                    say('仅独立应用支持导出 .run');
                    return;
                }
                try {
                    const c = await desk.compileOffline({ project: serialize() });
                    if (!c || !c.ok) {
                        const err = c && c.error;
                        throw new Error((err && (err.message || err.code)) || '编译失败');
                    }
                    const res = await desk.saveRunfile({
                        base64: c.run.base64,
                        suggestedName: (projName || 'program') + '.run',
                    });
                    if (res && res.canceled) { say('已取消导出'); return; }
                    if (!res || !res.ok) throw new Error((res && res.error) || '保存失败');
                    say('已导出 ' + (res.path || res.name || 'program.run') + '（' + c.run.length + ' B · CRC ' + c.run.crc32 + '）');
                } catch (e) {
                    say('导出失败：' + ((e && e.message) || e));
                }
            };
            const pushToDevice = async () => {
                const desk = standaloneDesktop();
                const w2 = desk && desk.w2;
                if (w2) {
                    if (!connected) {
                        setDeployOpen(true); setDeployResult({ ok: false, text: '设备未连接：请先点顶部“连接设备”。' }); setDeployStage(-1);
                        say('请先连接设备'); return;
                    }
                    setDeployOpen(true); setDeployResult(null); setDeployStage(0); setDeployMode('hot');
                    setPushing(true);
                    pushBusyRef.current = true;
                    // 基线只认“成功写入并回读确认”的版本；连接时不能把编辑器当前规则当成设备已运行版本。
                    const deploySnapshot = { rules: JSON.parse(JSON.stringify(userRules)), period: w1PeriodMs };
                    try {
                        setPushStep(t('pushCompile'));
                        const c = await desk.compileOffline({ project: serialize() });
                        if (!c || !c.ok) {
                            const err = c && c.error;
                            throw new Error('编译失败：' + ((err && (err.message || err.code)) || '未知错误'));
                        }
                        setDeployStage(1);
                        setPushStep(t('push40'));
                        // 等正在进行的 state/capability 请求收尾，再进入 install/reload，避免固件 report_active 抢占。
                        for (let w = 0; w < 40 && reportBusyRef.current; w += 1) {
                            await new Promise((r) => setTimeout(r, 50));
                        }
                        const tid = transferIdRef.current;
                        transferIdRef.current = (transferIdRef.current % 0xfffe) + 1;
                        // 在 reboot 之前记住端口/mock 身份：若复位回执丢失先掉线，state() 的 path 会被清空，
                        // 必须仍按已知路径进入自动重连。
                        let preInstallState = null;
                        try { preInstallState = await w2.state(); } catch { /* ignore */ }
                        const rebootPortPath = (preInstallState && preInstallState.path) || '';
                        const autoReconnect = !!(preInstallState && !preInstallState.mock && rebootPortPath);
                        const inst = await w2.install({
                            runHex: c.run.hex, periodMs: c.plan.period_ms, transferId: tid, activate: true,
                            runfileVersion: c.run.runfileVersion || c.run.sidecar && c.run.sidecar.runfile_version || 2,
                        });
                        if (!inst || !inst.ok) {
                            const ie = String((inst && inst.error) || '未知错误');
                            if (/BAD_RUNFILE|BAD_REQUEST|UNSUPPORTED/i.test(ie)) {
                                throw new Error('安装失败：' + ie + '（AXK-RUN v3 需要固件 aipi-os beta-v0.0.43 / 主线 a44bd64 及以上）');
                            }
                            throw new Error('安装失败：' + ie);
                        }
                        setDeployStage(2);
                        setPushStep(t('push80'));
                        const instResult = (inst.result.data && inst.result.data.result) || inst.result.data || {};
                        // 优先尝试官方新固件的免复位热加载 program.reload；旧固件回 UNSUPPORTED_OP 时自动回退 reboot。
                        let hotReloaded = false;
                        let reloadNote = '';
                        try {
                            const rl = await w2.reload({
                                slot: instResult.slot, seq: instResult.seq, crc32: instResult.crc32,
                            });
                            if (rl && rl.ok) {
                                hotReloaded = await waitProgramRunning(w2, instResult.slot, instResult.seq);
                                if (!hotReloaded) reloadNote = '免重启加载未确认';
                            } else {
                                reloadNote = '固件不支持免重启加载';
                            }
                        } catch (e) {
                            reloadNote = '免重启加载请求异常';
                        }
                        if (hotReloaded) {
                            await refreshDeviceState();
                            await refreshCapabilities(false);
                            setDeployStage(4);
                            setDeployResult({ ok: true, text: '下发成功 · 已热加载 slot ' + instResult.slot + ' seq ' + instResult.seq + '（免重启，立即生效）' });
                            setDeployedBaseline(deploySnapshot);
                            say('已热加载 slot ' + instResult.slot + ' seq ' + instResult.seq + '（免重启，立即生效）');
                            return;
                        }
                        // 设备执行复位时 ack 可能丢：安装已经成功，不能因为 reboot 回执缺失把它算失败。
                        let rebootNote = '';
                        try {
                            const rb = await w2.reboot();
                            if (!rb || !rb.ok) rebootNote = '复位回执未确认（' + ((rb && rb.error) || '未知') + '）';
                        } catch (e) {
                            rebootNote = '复位回执未确认（' + ((e && e.message) || e) + '）';
                        }
                        setDeployMode('reboot');
                        setDeployStage(2);
                        setPushStep(t('pushSelfTest'));
                        // 设备已请求复位：先释放宿主机串口句柄，避免 UI 已显示未连接还占着 COM 口。
                        deviceStateGen.current += 1;
                        try { await w2.disconnect(); } catch { /* ignore */ }
                        setConnected(false);
                        setDeployedBaseline(null);
                        setLiveStates({});
                        setCapabilities(null);
                        setDeviceState(null);
                        const pendingText = '程序已写入 slot ' + instResult.slot + ' seq ' + instResult.seq
                            + (reloadNote ? '；' + reloadNote : '')
                            + (rebootNote ? '；' + rebootNote : '')
                            + (autoReconnect
                                ? '；设备已请求复位，正在等待重连并回读确认…'
                                : '；设备已请求复位，请点“连接设备”重连并回读确认（尚未确认成功）');
                        setDeployResult({ ok: false, pending: true, text: pendingText });
                        say('程序已写入 slot ' + instResult.slot + ' seq ' + instResult.seq + '，等待回读确认');
                        if (autoReconnect) {
                            const confirmed = await reconnectAfterReboot(rebootPortPath, {
                                slot: instResult.slot, seq: instResult.seq,
                            });
                            if (confirmed && confirmed.ok) {
                                setDeployStage(4);
                                setDeployResult({
                                    ok: true,
                                    text: '下发成功 · 复位重连后已回读确认 slot ' + instResult.slot + ' seq ' + instResult.seq + ' 正在运行',
                                });
                                setDeployedBaseline(deploySnapshot);
                                say('已复位重连并回读确认 slot ' + instResult.slot + ' seq ' + instResult.seq);
                            } else {
                                setDeployStage((confirmed && confirmed.stage) || 3);
                                const why = (confirmed && confirmed.error) || '未回读到匹配的槽位和运行状态';
                                setDeployResult({
                                    ok: false,
                                    text: '程序已写入 slot ' + instResult.slot + ' seq ' + instResult.seq + '，但回读确认失败：' + why,
                                });
                                say('回读确认失败：' + why);
                            }
                        }
                    } catch (e) {
                        setDeployResult({ ok: false, text: '下发失败：' + ((e && e.message) || e) });
                        say('下发失败：' + ((e && e.message) || e));
                    } finally {
                        pushBusyRef.current = false;
                        setPushing(false);
                        setPushStep('');
                    }
                    return;
                }
                // 旧 DSH 插件形态没有设备下发通道；不再播放假进度/假成功。
                setDeployOpen(true); setDeployStage(-1);
                setDeployResult({
                    ok: false,
                    text: '当前运行在旧插件形态，没有设备下发通道，未写入任何设备。请使用独立桌面应用下发。',
                });
                say('当前模式不支持下发到设备');
            };
            // 下发表单打开时把焦点放进对话框；关闭后还给触发按钮（DESIGN §5）。
            React.useEffect(() => {
                if (!deployOpen) return undefined;
                const previous = document.activeElement;
                const dlg = deployDialogRef.current;
                if (dlg) {
                    const focusable = dlg.querySelector('.aipi-deploy-foot button.primary:not([disabled])')
                        || dlg.querySelector('.aipi-deploy-foot button:not([disabled])')
                        || dlg.querySelector('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
                    if (focusable && typeof focusable.focus === 'function') focusable.focus();
                    else dlg.focus();
                }
                return () => {
                    try {
                        if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus();
                    } catch { /* 原控件可能已卸载 */ }
                };
            }, [deployOpen]);
            React.useEffect(() => {
                const onKey = (e) => {
                    if (e.key === 'Escape' && deployOpen && !pushing) { e.preventDefault(); setDeployOpen(false); return; }
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canPush && !pushing && !reconnecting) {
                        const el = e.target;
                        if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
                        e.preventDefault();
                        void pushToDevice();
                    }
                };
                window.addEventListener('keydown', onKey);
                return () => window.removeEventListener('keydown', onKey);
            }, [deployOpen, pushing, reconnecting, canPush, pushToDevice]);

            const selNode = nodes.filter((n) => n.uid === sel)[0] || null;
            const cardPlugin = cardSel ? byId(cardSel) : null;
            const selPlugin = selNode ? byId(selNode.id) : cardPlugin;
            const selShow = selPlugin ? pl(selPlugin) : null;

            // 主机也是插件列表里的第一项（不再单独置顶）
            const list = CATALOG.filter((p) => !p.hidden && (filter === '全部' || p.cat === filter));

            function cardProps(p, isHost) {
                return {
                    className: 'aipi-card' + (isHost ? ' wide' : ''),
                    draggable: true,
                    onDragStart: (e) => {
                        e.dataTransfer.setData('text/plain', p.id);
                        e.dataTransfer.effectAllowed = 'copy';
                    },
                    // 点击卡片只在右侧看它的属性；放进画布仍然是拖拽（或面板里的「放到画布」）
                    onClick: () => { setCardSel(p.id); setSel(null); setWireSel(null); },
                    title: pl(p).name + (p.version ? ' · v' + p.version : '') + ' ' + t('dragTip'),
                };
            }

            return h('div', { className: 'aipi-wb', ref: rootRef },
                // 顶部工具栏：固定在工作台顶部，插件栏折叠/展开都不影响它
                h('div', {
                    className: 'aipi-tool',
                    // AI 助手改为浮层抽屉，工具栏不再为它预留宽度
                    style: { paddingRight: 10 },
                },
                    h('div', { className: 'aipi-tool-left' },
                        standaloneDesktop() && h('span', { className: 'aipi-brand', 'aria-label': 'AiPi' },
                            h('img', { src: '/renderer/brand-logo.svg', alt: 'AiPi', draggable: false })),
                        h('button', { className: 'aipi-btn sm', title: t('newTip'), onClick: newProject }, t('newProject')),
                        h('button', { className: 'aipi-btn sm', title: t('openTip'), onClick: openProject }, t('openProject')),
                        h('button', { className: 'aipi-btn sm', title: t('saveTip'), onClick: () => saveProject(false) }, t('saveProject')),
                        recentFiles.length ? h('select', {
                            className: 'aipi-recent',
                            title: '最近打开的文件',
                            value: '',
                            onChange: (e) => { const v = e.target.value; e.target.value = ''; if (v) openProject(v); },
                        }, [h('option', { key: '__recent', value: '' }, '最近文件…')].concat(recentFiles.map((f) => h('option', { key: f.path, value: f.path, title: f.path }, f.name)))) : null,
                        savedPath ? h('span', { className: 'aipi-saved-path', title: savedPath }, savedPath) : null,
                    ),
                    h('div', {
                        className: 'aipi-proj-wrap',
                        title: (projName || t('untitled')) + PROJECT_EXT + ' ' + (linkedName ? t('tipLinked') : t('tipLocal')) + ' · ' + t('renameTip') + (savedPath ? '\n' + savedPath : ''),
                        onDoubleClick: () => { setDraft(projName || t('untitled')); setEditing(true); },
                    }, editing
                        ? h('input', {
                            className: 'aipi-proj-input',
                            autoFocus: true,
                            value: draft,
                            onChange: (e) => setDraft(e.target.value),
                            onBlur: () => commitRename(),
                            onKeyDown: (e) => {
                                if (e.key === 'Enter') { e.preventDefault(); commitRename(); }
                                else if (e.key === 'Escape') { e.preventDefault(); setEditing(false); }
                                e.stopPropagation();
                            },
                        })
                        : h('span', { className: 'aipi-proj-name' }, (projName || t('untitled')) + (dirty ? ' •' : ''))),
                    h('div', { className: 'aipi-tool-right' },
                        h('button', {
                            className: 'aipi-btn aipi-chat-toggle' + (chatHidden ? '' : ' on'),
                            title: chatHidden ? tt('显示 AI 助手', 'Show AI assistant') : tt('隐藏 AI 助手', 'Hide AI assistant'),
                            'aria-expanded': chatHidden ? 'false' : 'true',
                            'aria-controls': 'aipi-chat-drawer',
                            onClick: toggleChat,
                        }, tt('AI 助手', 'AI')),
                        h('div', { className: 'aipi-seg' },
                            h('button', { className: mode === 'preview' ? 'on' : '', onClick: () => setMode('preview') }, t('preview')),
                            h('button', { className: mode === 'code' ? 'on' : '', onClick: () => setMode('code') }, t('code')),
                        ),
                        h('button', {
                            className: 'aipi-btn',
                            onClick: connectDevice,
                        }, h('span', { className: 'aipi-led' + (connected ? ' on' : '') }),
                            scanning ? t('scanning') : (reconnecting ? tt('重连中…', 'Reconnecting…') : (connected ? t('connected') : t('connect')))),
                        // 支持：直接跳官网，不再弹本地提示
                        h('a', {
                            className: 'aipi-btn',
                            href: SUPPORT_URL,
                            target: '_blank',
                            rel: 'noopener noreferrer',
                            style: { textDecoration: 'none' },
                        }, t('support')),
                        h('button', {
                            className: 'aipi-btn primary',
                            disabled: !canPush || pushing || reconnecting,
                            title: canPush
                                ? ''
                                : (userRules.length ? '规则校验未通过，请检查触发/条件/动作/编译约束' : '请先在逻辑面板点“固化为规则”'),
                            onClick: () => { setDeployOpen(true); if (canPush && !pushing) void pushToDevice(); },
                        }, pushing ? pushStep : [t('push'), deployChanges.length ? h('span', { key: 'b', className: 'aipi-deploy-badge' }, String(deployChanges.length)) : null]),
                    ),
                ),
                h('div', { className: 'aipi-main' },
                // 左：插件库（可折叠；折叠后只留一条窄轨，点图标展开）
                h('div', { className: 'aipi-left-slot', style: { width: leftCollapsed ? RAIL_W : leftW } },
                    h('div', {
                        className: 'aipi-col left' + (leftCollapsed ? ' collapsed' : ''),
                        style: { width: leftCollapsed ? RAIL_W : leftW },
                    },
                        // 标题行：左边标题，紧跟一枚胶囊「添加插件」，右边是折叠按钮
                        h('div', { className: 'aipi-hd' },
                            h('span', { className: 'aipi-hd-title' }, t('hardware')),
                            !leftCollapsed && h('button', {
                                className: 'aipi-addbtn pill',
                                onClick: () => { setPluginMsg(''); setPluginDirOpen(true); },
                            }, h('span', { className: 'plus' }, '+'), tt('添加插件', 'Add plugin')),
                            h('button', {
                                className: 'aipi-collapse-left',
                                title: leftCollapsed ? t('expandPanel') : t('collapsePanel'),
                                onClick: () => setLeftCollapsed(!leftCollapsed),
                            }, h('span', { className: 'aipi-collapse-ico' + (leftCollapsed ? ' flipped' : '') },
                                h('svg', {
                                    viewBox: '92 92 840 840',
                                    width: 16,
                                    height: 16,
                                    fill: 'currentColor',
                                    'aria-hidden': 'true',
                                }, h('path', { d: PANEL_ICON_PATH })))),
                        ),
                        h('div', { className: 'aipi-cats' },
                            CATS.map((c) => h('button', {
                                key: c,
                                className: 'aipi-cat' + (c === filter ? ' on' : ''),
                                onClick: () => setFilter(c),
                            }, catLabel(c))),
                        ),                        h('div', { className: 'aipi-grid' },
                            list.map((p) => h('div', Object.assign({ key: p.id }, cardProps(p, p.capType === 'host')),
                                h('div', { className: 'tag' }, pl(p).cat),
                                h('div', { className: 'thumb' }, h(Ico, { name: p.icon, size: 42 })),
                                h('div', { className: 'nm' }, pl(p).name),
                            )),
                        ),
                    ),
                ),

                // 左栏与工作区之间的分隔条：拖动调插件库宽度，双击回到 232（折叠时不需要）
                !leftCollapsed && h('div', {
                    className: 'aipi-resizer left' + (leftResize ? ' on' : ''),
                    title: t('dragLeft'),
                    onPointerDown: (e) => {
                        e.preventDefault();
                        setLeftResize({ w0: leftW, px: e.clientX });
                    },
                    onDoubleClick: () => setLeftW(232),
                }),

                // 中：工具条横跨「画布 + 属性」整行 —— 属性栏开合只挤压画布，
                // 不会把工具条挤窄；两者都在工具条下面那一行里
                h('div', {
                    className: 'aipi-mid',
                    // 画布最小宽度兜底：空间不够时先挤对话栏，不会把画布压没
                    style: { minWidth: 520 },
                },
                    h('div', { className: 'aipi-status', 'aria-label': '设备状态' },
                        h('div', { className: 'st-item', title: '串口连接状态：' + (connected ? '已连接' : '未连接') },
                            h('span', { className: 'aipi-led' + (connected ? ' on' : '') }),
                            h('b', null, portPath || (connected ? '已连接' : '未连接'))),
                        h('div', { className: 'st-item', title: '当前程序序号（来自设备回读）' },
                            h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 },
                                h('rect', { x: 4, y: 4, width: 8, height: 8, rx: 1 }),
                                h('path', { d: 'M6 1v3M10 1v3M6 12v3M10 12v3M1 6h3M1 10h3M12 6h3M12 10h3' })),
                            h('b', null, statusInfo.seq !== null ? 'seq' + statusInfo.seq : '—')),
                        h('div', { className: 'st-item' + (connected && statusInfo.runState === 'running' ? ' on' : ''), title: '运行状态：' + runLabel },
                            h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'currentColor' },
                                connected
                                    ? h('path', { d: 'M5 3l8 5-8 5z' })
                                    : h('rect', { x: 4, y: 4, width: 8, height: 8, rx: 1 })),
                            h('b', null, runLabel)),
                        h('div', { className: 'st-item' + (connected && statusInfo.faults > 0 ? ' warn' : ''), title: '故障计数：规则程序单次运行失败次数（本次启动累计）' },
                            h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.35, strokeLinejoin: 'round' },
                                h('path', { d: 'M8 2.1 14.3 13.1H1.7L8 2.1Z' }),
                                h('path', { d: 'M8 6.2v3.2', strokeLinecap: 'round' }),
                                h('circle', { cx: 8, cy: 11.1, r: 0.75, fill: 'currentColor', stroke: 'none' })),
                            h('b', null, connected ? String(statusInfo.faults) : '—')),
                        statusInfo.error ? h('div', { className: 'st-item err', title: '回读失败：' + statusInfo.error }, '回读失败') : null,
                    ),
                    h('div', { className: 'aipi-body' },
                    h('div', { className: 'aipi-col center' },
                    h('div', {
                        className: 'aipi-stage',
                        style: mode === 'code' ? { display: 'none' } : null,
                    },
                        h('div', {
                            className: 'aipi-canvas',
                            ref: canvasRef,
                            // 中键按住拖动整张画布（只改显示偏移，不动节点坐标）
                            style: {
                                transform: 'translate(' + pan.x + 'px,' + pan.y + 'px)',
                                cursor: panning ? 'grabbing' : undefined,
                            },
                            onPointerDown: (e) => {
                                if (e.button !== 1) return;
                                e.preventDefault();
                                setPanning({ x0: pan.x, y0: pan.y, px: e.clientX, py: e.clientY });
                            },
                            onAuxClick: (e) => { if (e.button === 1) e.preventDefault(); },
                            onDragOver: (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; },
                            onDrop: (e) => {
                                e.preventDefault();
                                const id = e.dataTransfer.getData('text/plain');
                                if (!id) return;
                                const r = canvasRef.current.getBoundingClientRect();
                                addNode(id, e.clientX - r.left - NW / 2, e.clientY - r.top - NH / 2);
                            },
                            onClick: () => { setSel(null); setCardSel(null); setWireSel(null); },
                        },
                            nodes.length === 0 && h('div', { className: 'aipi-empty' },
                                h('b', null, t('emptyTitle')),
                                t('emptyHint'),
                            ),
                            h('svg', { className: 'aipi-wires' },
                                // 占着 UART 的插件，各画一条「插件 Type-C 口 → 主机接口」的线
                                // 可见线 + 一条加粗透明的命中线，点一下选中，Delete 断开
                                hostNode && nodes.filter((n) => n.uart).map((n) => {
                                    const target = uartPos(hostNode, n.uart);
                                    const side = n.side || 'right';
                                    const d = wirePath(plugPos(n, side), plugDir(n, side), target, socketDir(hostNode, n.uart));
                                    return [
                                        h('path', {
                                            key: 'w' + n.uid,
                                            className: 'aipi-wire' + (wireSel === n.uid ? ' sel' : ''),
                                            d,
                                        }),
                                        h('path', {
                                            key: 'wh' + n.uid,
                                            className: 'aipi-wire-hit',
                                            d,
                                            onClick: (e) => {
                                                e.stopPropagation();
                                                setWireSel(n.uid);
                                                setSel(null);
                                                setCardSel(null);
                                            },
                                        }),
                                    ];
                                }),
                                drag && nodeByUid(drag.from) && (() => {
                                    const src = nodeByUid(drag.from);
                                    const p0 = plugPos(src, drag.side);
                                    const d0 = plugDir(src, drag.side);
                                    return h('path', {
                                        className: 'aipi-wire tmp',
                                        d: wirePath(p0, d0, { x: drag.x, y: drag.y }, { x: -1, y: 0 }),
                                    });
                                })(),
                            ),
                            nodes.map((n) => {
                                const p = byId(n.id) || {};
                                const isHost = p.capType === 'host';
                                const ownDisc = (!p.local && !isHost && n.uart) ? discoveredDevices[String(n.uart)] : null;
                                const discOnline = !!(ownDisc && ownDisc.pluginId === n.id && ownDisc.online);
                                const ddcpShow = !!(connected && capabilities && n.uart && !p.local && !isHost);
                                return h('div', {
                                    key: n.uid,
                                    className: 'aipi-node' + (sel === n.uid ? ' sel' : '') + (isHost ? ' host' : '')
                                        + (flow && (flow.from === n.uid || flow.to === n.uid) ? ' flow' : ''),
                                    style: Object.assign({
                                        left: n.x, top: n.y,
                                        ...(isHost ? { height: HOST_H } : {}),
                                        '--rot': (n.rot || 0) + 'deg',
                                    }),
                                    title: p.name,
                                    // 选中不能只靠 pointerdown：pointerup 之后浏览器还会补一个
                                    // click，它会冒泡到画布把 sel 清掉 —— 属性栏「一闪而过」就是这个。
                                    onClick: (e) => { e.stopPropagation(); setSel(n.uid); setCardSel(null); setWireSel(null); },
                                    onPointerDown: (e) => {
                                        if (e.button !== 0) return;
                                        if (e.target.classList.contains('aipi-port')) return;
                                        if (e.target.classList.contains('aipi-plug')) return;
                                        if (e.target.closest && e.target.closest('.aipi-del')) return;
                                        e.stopPropagation();
                                        setSel(n.uid);
                                        setMove({ uid: n.uid, x0: n.x, y0: n.y, px: e.clientX, py: e.clientY });
                                    },
                                },
                                    // 外框单独一层：只转「框 + 接口」，里面的图标 / 文字始终正向
                                    h('div', { className: 'aipi-rot', key: 'rot' },
                                        h('div', { className: 'aipi-frame', key: 'frame' }),
                                        isHost
                                            ? Array.from({ length: HOST_UARTS }).map((_, k) => {
                                                const ch = k + 1;
                                                const used = nodes.filter((x) => x.uart === ch)[0];
                                                const edge = ch <= 2 ? 'bottom' : ch <= 4 ? 'top' : 'right';
                                                const style = edge === 'right'
                                                    ? { top: ch === 5 ? '35%' : '65%' }
                                                    : { left: (ch % 2 === 1 ? '30%' : '70%') };
                                                return h('div', {
                                                    key: 'sock' + ch,
                                                    className: 'aipi-socket ' + edge + (used ? ' on' : ''),
                                                    style,
                                                    'data-uart': ch,
                                                    title: 'Type-C ' + ch + ' · ' + (used ? pl(byId(used.id) || {}).name : t('idle')),
                                                }, h('span', { className: 'lbl' }, 'Type-C ' + ch));
                                            })
                                            // 插件自带一左一右两个 Type-C 口（双向），任一个都能插到主机
                                            : ['left', 'right'].map((side) => h('div', {
                                                key: 'plug' + side,
                                                className: 'aipi-plug ' + side
                                                    + ((n.uart && (n.side || 'right') === side) ? ' on' : ''),
                                                'data-uid': n.uid,
                                                title: 'Type-C（双向）· 拖到主机某个接口',
                                                onPointerDown: (e) => {
                                                    e.stopPropagation();
                                                    e.preventDefault();
                                                    const r = canvasRef.current.getBoundingClientRect();
                                                    setDrag({
                                                        from: n.uid,
                                                        side,
                                                        x: e.clientX - r.left,
                                                        y: e.clientY - r.top,
                                                    });
                                                },
                                            })),
                                    ),
                                    h('button', {
                                        className: 'aipi-del',
                                        key: 'del',
                                        title: '从画布移除',
                                        onPointerDown: (e) => e.stopPropagation(),
                                        onClick: (e) => { e.stopPropagation(); removeNode(n.uid); },
                                    }, '×'),

                                    isHost ? h('div', { className: 'aipi-host-body', key: 'body' },
                                        h('span', { className: 'ico' }, h(Ico, { name: p.icon, size: 24 })),
                                        h('div', { className: 'nm' }, pl(p).name),
                                        h('div', { className: 'sub' },
                                            t('pluggedIn', { n: nodes.filter((x) => x.uart).length, m: HOST_UARTS })),
                                        h('div', { className: 'aipi-builtin', key: 'builtin', title: 'Hub 默认内置能力 · 不占 UART / Type-C' },
                                            h(Ico, { name: 'light', size: 12 }),
                                            h('span', null, '板载 RGB · 内置')))
                                        : [
                                            h('div', { className: 'aipi-node-ico', key: 'ico' },
                                                h(Ico, { name: p.icon, size: 30 })),
                                            h('div', { className: 'aipi-node-nm', key: 'nm' }, pl(p).name),
                                            h('div', {
                                                className: 'aipi-node-ch' + (n.uart ? '' : ' off')
                                                    + (p.local
                                                        ? (deviceReady ? ' online' : ' offline')
                                                        : (ddcpShow ? (discOnline ? ' online' : ' offline') : '')),
                                                key: 'ch',
                                            }, p.local
                                                ? ((n.uart ? 'UART' + n.uart + ' · ' : '') + (deviceReady ? '板载在线' : '板载离线'))
                                                : (n.uart
                                                    ? 'UART' + n.uart + (ddcpShow ? (discOnline ? ' · 在线' : ' · 未检测到') : '')
                                                    : t('unplugged'))),
                                        ],
                                );
                            }),
                        ),
                    ),
                    // 画布下方：逻辑（只读预览）dock

                    h('div', { className: 'aipi-code' + (mode === 'code' ? ' show' : '') },
                        h('pre', null, JSON.stringify(dsl, null, 2)),
                        h('div', { className: 'aipi-rules' },
                            h('div', { className: 't' }, t('rules')),
                            rules.map((r, i) => h('div', { key: i, className: 'aipi-rule ' + (r[1] ? 'ok' : 'bad') },
                                h('span', { className: 'k' }, r[1] ? '✓' : '✗'),
                                h('span', { className: 'n' }, r[0]),
                                h('span', { className: 'v' }, r[2]),
                            )),
                        ),
                    ),

                    deployOpen && h('div', { className: 'aipi-mask aipi-deploy-mask', onClick: (e) => { if (e.target === e.currentTarget && !pushing) setDeployOpen(false); } },
                        h('div', {
                            className: 'aipi-dialog aipi-deploy-dialog', role: 'dialog', 'aria-modal': 'true',
                            'aria-label': '下发到设备', ref: deployDialogRef, tabIndex: -1,
                            // 焦点陷阱：Tab 在对话框内循环；关闭后由上面的 effect 把焦点还给触发按钮。
                            onKeyDown: (e) => {
                                if (e.key !== 'Tab') return;
                                const list = Array.from(e.currentTarget.querySelectorAll(
                                    'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
                                )).filter((el) => el.offsetWidth > 0 || el.offsetHeight > 0);
                                if (!list.length) { e.preventDefault(); e.currentTarget.focus(); return; }
                                const first = list[0];
                                const last = list[list.length - 1];
                                const active = document.activeElement;
                                if (e.shiftKey && (active === first || active === e.currentTarget)) {
                                    e.preventDefault(); last.focus();
                                } else if (!e.shiftKey && (active === last || active === e.currentTarget)) {
                                    e.preventDefault(); first.focus();
                                }
                            },
                        },
                            h('div', { className: 'aipi-dialog-hd' },
                                h('h3', { className: 'aipi-dialog-title' }, '下发到设备'),
                                h('button', { className: 'aipi-dialog-close', disabled: pushing, onClick: () => setDeployOpen(false) }, '×')),
                            h('div', { className: 'aipi-deploy-body' },
                                h('div', { className: 'aipi-deploy-target' },
                                    h('span', { className: 'aipi-led' + (connected ? ' on' : '') }),
                                    h('b', null, connected ? (portPath || '已连接') : '未连接设备'),
                                    h('span', { className: 'aipi-deploy-dim' }, statusInfo.seq !== null ? '当前运行 seq' + statusInfo.seq : '尚未回读到运行序号')),
                                h('div', { className: 'aipi-deploy-chips' },
                                    h('span', null, projName || t('untitled')),
                                    h('span', null, nodes.length + ' 个节点'),
                                    h('span', null, userRules.length + ' 条规则')),
                                deployChanges.length
                                    ? h('div', { className: 'aipi-deploy-pending' }, '待下发 ' + deployChanges.length + ' 项：' + deployChanges.join('；'))
                                    : h('div', { className: 'aipi-deploy-pending ok' }, '当前没有待下发更改'),
                                h('ol', { className: 'aipi-deploy-steps' },
                                    (deployMode === 'reboot'
                                        ? ['编译工程', '写入待激活槽位', '设备复位重连', '回读确认']
                                        : ['编译工程', '写入待激活槽位', '热加载切换', '回读确认']).map((label, i) => {
                                        let state = 'waiting';
                                        let stateText = '等待';
                                        if (deployResult && deployResult.ok) state = 'done';
                                        else if (deployResult && deployResult.pending) {
                                            if (i < deployStage) state = 'done';
                                            else if (i === deployStage) {
                                                if (pushing || reconnecting) state = 'active';
                                                else stateText = '等待重连';
                                            }
                                        } else if (deployResult && !deployResult.ok) {
                                            if (i < deployStage) state = 'done';
                                            else if (i === deployStage) state = 'error';
                                        } else if (pushing) {
                                            state = deployStage > i ? 'done' : (deployStage === i ? 'active' : 'waiting');
                                        }
                                        return h('li', { key: label, className: 'aipi-deploy-step ' + state },
                                            h('span', { className: 'num' }, String(i + 1)),
                                            h('span', { className: 'txt' }, label),
                                            h('span', { className: 'st' }, state === 'done' ? '完成' : state === 'active' ? '进行中' : state === 'error' ? '失败' : stateText));
                                    })),
                                deployResult && h('div', { className: 'aipi-deploy-result ' + (deployResult.ok ? 'ok' : (deployResult.pending ? 'pending' : 'err')) }, deployResult.text),
                                pushStep && pushing && h('div', { className: 'aipi-deploy-stepnow' }, pushStep),
                            ),
                            h('div', { className: 'aipi-dialog-footer aipi-deploy-foot' },
                                h('button', { className: 'aipi-btn', disabled: pushing, onClick: () => setDeployOpen(false) }, pushing ? '下发中…' : '关闭'),
                                h('button', { className: 'aipi-btn primary', disabled: pushing || !canPush, onClick: () => { if (!pushing && canPush) void pushToDevice(); } }, pushing ? (pushStep || '下发中…') : (deployResult && deployResult.ok ? '再次下发' : (deployResult && deployResult.pending ? '重新下发' : '开始下发'))))),
                    ),
                    // 状态提示：跟画布同一个坐标系，顶部居中往下弹
                    toast && h('div', { className: 'aipi-toast' }, toast),
                    (capabilities || deviceState) && h('div', { className: 'aipi-caps' },
                        h('div', { className: 'hd' }, [
                            h('b', { key: 't' }, '设备状态'),
                            h('span', { key: 's', className: 'tag' + ((capabilities ? capabilities.connected : connected) ? '' : ' off') },
                                (capabilities ? capabilities.connected : connected) ? 'online' : 'offline'),
                            h('button', { key: 'r', className: 'mini', onClick: () => { void refreshAll(); } }, '刷新'),
                            h('button', { key: 'x', className: 'mini', onClick: () => { setCapabilities(null); setDeviceState(null); } }, '×'),
                        ]),
                        deviceLines && h('div', { className: 'devst' }, [
                            h('div', { key: 'p' }, '程序：' + deviceLines.prog),
                            h('div', { key: 'r' }, '运行：' + deviceLines.run),
                            deviceLines.error ? h('div', { key: 'e', className: 'err' }, '回读错误：' + deviceLines.error) : null,
                            ...Object.keys(discoveredDevices).map((k) => {
                                const d = discoveredDevices[k];
                                const lv = liveText(d, 2);
                                return h('div', { key: 'disc' + d.channel },
                                    '设备：CH' + d.channel + ' · ' + d.title + ' · ' + (d.online ? '在线' : '离线')
                                    + (lv ? ' · ' + lv : ''));
                            }),
                        ]),
                        Object.keys(capGroups).map((src) => h('div', { key: 'src-' + src }, [
                            h('div', { key: 'h', className: 'src' + (capGroups[src].online ? '' : ' off') },
                                src + ' · ' + capGroups[src].caps.length + ' 项'),
                            ...capGroups[src].caps.map((c, i) => h('div', { key: 'c' + i, className: 'cap' },
                                h('b', null, (c.plugin_id !== undefined ? c.plugin_id + '.' : '') + (c.cap_id !== undefined ? c.cap_id : '')),
                                h('span', null, c.name || c.cap || ''),
                                c.kind ? h('span', null, c.kind) : null)),
                        ])),
                    ),
                ),

                // 属性：停靠在「工作区」里（工具条下面那一行），只挤压画布，
                // 不改变工具条宽度；没有选中节点时整列不渲染
                selShow && h('div', { className: 'aipi-col right' },
                        h('div', { className: 'aipi-hd' }, t('props')),
                        h('div', { className: 'aipi-right-body' },
                        selShow && h('div', null,
                            h('div', { className: 'aipi-f', style: { display: 'flex', gap: 10, alignItems: 'center' } },
                                h('span', {
                                    style: {
                                        width: 38, height: 38, flex: 'none', borderRadius: 9,
                                        display: 'grid', placeItems: 'center',
                                        background: 'var(--acc-soft)', color: 'var(--acc)',
                                    },
                                }, h(Ico, { name: selShow.icon, size: 24 })),
                                h('div', { style: { minWidth: 0 } },
                                    h('div', { className: 'val' }, h('b', null, selShow.name)),
                                    h('div', { style: { color: 'var(--muted)', fontSize: 11 } }, selShow.id),
                                ),
                            ),
                            h('div', { className: 'aipi-f' },
                                h('div', { className: 'lbl' }, t('category')),
                                h('div', { className: 'val' }, selShow.cat),
                            ),
                            h('div', { className: 'aipi-f' },
                                h('div', { className: 'lbl' }, t('desc')),
                                h('div', { className: 'val', style: { color: 'var(--muted)' } }, selShow.desc),
                            ),
                            selShow.iface && h('div', { className: 'aipi-f' },
                                h('div', { className: 'lbl' }, t('iface')),
                                h('div', { className: 'val' }, selShow.iface),
                            ),
                            h('div', { className: 'aipi-div' }),
                            h('div', { className: 'aipi-f' },
                                h('div', { className: 'lbl' }, t('author')),
                                h('div', { className: 'val' }, selShow.author),
                            ),
                            selShow.capType !== 'host' && h('div', null,
                                h('div', { className: 'aipi-f' },
                                    h('div', { className: 'lbl' }, t('capability')),
                                    h('div', { className: 'aipi-chips' },
                                        h('span', { className: 'aipi-chip' }, selShow.cap),
                                        h('span', { className: 'aipi-chip' }, selShow.capType),
                                    ),
                                ),
                                h('div', { className: 'aipi-f' },
                                    h('div', { className: 'lbl' }, (selShow.io.out || []).length ? t('events') : t('params')),
                                    h('div', { className: 'aipi-chips' },
                                        ((selShow.io.out || []).length ? selShow.io.out : selShow.io.in)
                                            .map((x) => h('span', { key: x, className: 'aipi-chip' }, x)),
                                    ),
                                ),
                            ),
                            h('div', { className: 'aipi-div' }),
                            h('div', { className: 'aipi-f' },
                                h('div', { className: 'lbl' }, t('purchase')),
                                h('div', { className: 'aipi-price' },
                                    h('b', null, selShow.price),
                                    h('span', { style: { color: 'var(--muted)', fontSize: 11 } }, selShow.sku),
                                ),
                                h('a', { className: 'aipi-buy', href: '#', onClick: (e) => e.preventDefault() }, t('buy')),
                            ),
                            h('div', { className: 'aipi-f', style: { marginTop: 14 } },
                                selNode
                                    ? h('button', {
                                        className: 'aipi-btn', style: { width: '100%', justifyContent: 'center' },
                                        onClick: () => removeNode(selNode.uid),
                                    }, t('remove'))
                                    : h('button', {
                                        className: 'aipi-btn primary',
                                        style: { width: '100%', justifyContent: 'center' },
                                        onClick: () => {
                                            addNode(cardSel, null, null);
                                            setCardSel(null);
                                        },
                                    }, t('toCanvas')),
                            ),
                        ),
                    ),
                ),
                ),
                ),

                // AI 助手：浮层抽屉（默认关闭；DOM 常驻以便对话历史与快捷键/测试继续可用）
                h(React.Fragment, null,
                    !chatHidden && h('div', { className: 'aipi-chat-scrim', onClick: toggleChat }),
                    h('div', {
                        className: 'aipi-resizer chat-rz' + (chatHidden ? ' closed' : '') + (resize ? ' on' : ''),
                        title: t('dragChat'),
                        style: { position: 'absolute', right: chatW, top: 0, bottom: 0, height: 'auto', zIndex: 26 },
                        onPointerDown: (e) => {
                            e.preventDefault();
                            setResize({ w0: chatW, px: e.clientX });
                        },
                        onDoubleClick: () => setChatW(fitChat(rootRef.current ? rootRef.current.clientWidth : 1200)),
                    }),
                    h('div', {
                        id: 'aipi-chat-drawer',
                        className: 'aipi-col chat drawer' + (chatHidden ? ' closed' : ''),
                        role: 'complementary',
                        'aria-label': 'AI 助手',
                        'aria-hidden': chatHidden ? 'true' : 'false',
                        ...(chatHidden ? { inert: '' } : {}),
                        style: {
                        width: chatW,
                        position: 'absolute', top: 0, right: 0, bottom: 0, height: '100%', marginTop: 0, zIndex: 25,
                        transform: chatHidden ? 'translateX(100%)' : 'none',
                        opacity: chatHidden ? 0 : 1,
                        pointerEvents: chatHidden ? 'none' : 'auto',
                        transition: 'transform .2s ease',
                        },
                    },
                        h(ChatPane, props),
                    ),
                ),
                ),
                // 底部通栏：和顶部工具栏一样的宽度，不受左右栏折叠影响
                mode === 'preview' && h('div', {
                        className: 'aipi-logic' + (logicOpen ? ' open' : ''),
                        style: Object.assign({ paddingRight: 10 }, logicOpen ? { height: logicH } : {}),
                },
                    // 上沿可拖：往上拖变高，双击复位
                    h('div', {
                        className: 'aipi-logic-resizer',
                        title: t('dragLogicHeight'),
                        onPointerDown: (e) => { e.preventDefault(); setLogicDrag({ h0: logicH, py: e.clientY }); },
                        onDoubleClick: () => setLogicH(220),
                        style: logicOpen ? undefined : { display: 'none' },
                    }),
                    h('div', { className: 'aipi-logic-hd' },
                        h('span', { className: 't' }, t('logicTitle')),
                        h('span', { className: 'n' }, logicRules.length + ' ' + t('rulesUnit')),
                        h('div', { className: 'aipi-sp' }),
                        !userRules.length && logicGroups.length > 0 && h('button', {
                            className: 'aipi-btn sm', title: t('pinRules'), onClick: pinRules,
                        }, t('pinRules')),
                        h('button', {
                            className: 'aipi-btn sm', title: t('addRule'),
                            onClick: () => setRuleDraft(newRuleDraft()),
                        }, t('addRule')),
                        h('div', { className: 'aipi-seg sm' },
                            h('button', { className: logicView === 'cards' ? 'on' : '', onClick: () => setLogicView('cards') }, t('viewCards')),
                            h('button', { className: logicView === 'flow' ? 'on' : '', onClick: () => setLogicView('flow') }, t('viewFlow')),
                        ),
                        h('button', {
                            className: 'aipi-btn sm',
                            disabled: runningLogic || !logicRules.length,
                            onClick: runLogic,
                        }, runningLogic ? t('running') : t('run')),
                        h('button', {
                            className: 'aipi-btn sm',
                            title: '编译并导出 AXK-RUN v2 .run',
                            onClick: exportRunfile,
                        }, '导出 .run'),
                        h('button', {
                            className: 'aipi-collapse-left',
                            title: logicOpen ? t('collapseLogic') : t('expandLogic'),
                            onClick: () => setLogicOpen(!logicOpen),
                        }, h('span', { className: 'aipi-collapse-ico' },
                            // 逻辑面板是上下折叠，用竖直箭头：展开时朝下（收起），收起时朝上（展开）
                            h('svg', {
                                viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none',
                                stroke: 'currentColor', strokeWidth: 2.2,
                                strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
                            }, h('path', { d: logicOpen ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6' })))),
                    ),
                    logicOpen && h('div', { className: 'aipi-logic-body' },
                        h('div', { className: 'aipi-w1row' }, [
                            h('label', { key: 'p' }, '周期',
                                h('input', { type: 'number', min: 1, max: 600000, value: w1PeriodMs,
                                    onChange: (e) => {
                                        setW1PeriodMs(Math.max(1, Math.min(600000, Math.round(Number(e.target.value) || 1))));
                                        setDirty(true);
                                    } }), 'ms'),
                            h('span', { key: 'h', className: 'aipi-rd-info', title: '任意传感器/内置周期 → 内置 RGB 或画布执行器；条件支持 且/或/非；多条规则按顺序执行，所有命中的动作依次执行，同一执行器后写覆盖、不同执行器同时生效；规则编译为 AXK-RUN v3 显式通道' }, '规则按顺序执行：同一执行器后写覆盖，不同执行器同时生效'),
                        ]),
                        ruleDraft && (() => {
                            const sensors = nodes.filter((n) => {
                                const pp = byId(n.id);
                                return n.uart && pp && (pp.io.out || []).length;
                            });
                            const d = ruleDraft;
                            const p0 = nodes.filter((n) => String(n.uart) === String(d.uart))[0];
                            const events = p0 ? ((byId(p0.id) || {}).io || {}).out || [] : [];
                            const allFields = [];
                            sensors.forEach((sn) => {
                                const sp = byId(sn.id) || {};
                                sensorFieldsFor(sn.uart).forEach((f) => allFields.push({
                                    ...f, uart: String(sn.uart), nodeName: (sp.name || '传感器') + ' UART' + sn.uart,
                                }));
                            });
                            const setD = (patch) => setRuleDraft({
                                ...d, ...patch,
                                ...(patch && Object.prototype.hasOwnProperty.call(patch, 'groups') ? { conditionDirty: true } : {}),
                            });
                            const setRow = (gi, ri, patch) => setD({
                                groups: (d.groups || []).map((g, i) => (i !== gi ? g : {
                                    ...g, rows: g.rows.map((r, j) => (j !== ri ? r : { ...r, ...patch })),
                                })),
                            });
                            const newDraftRow = () => {
                                const f0 = allFields[0];
                                return {
                                    uart: f0 ? f0.uart : '', cap: f0 ? f0.cap : 1, arg: f0 ? f0.arg : 0,
                                    cmp: 'gt', value: 0, not: false,
                                };
                            };
                            const addFirstCondition = () => {
                                if (!allFields.length) { say('先插入并连接至少一个传感器，才能添加条件'); return; }
                                setD({ groups: [{ rows: [newDraftRow()] }] });
                            };
                            const addRow = (gi) => {
                                if (!allFields.length) { say('先插入并连接至少一个传感器，才能添加条件'); return; }
                                setD({
                                    groups: (d.groups || []).map((g, i) => (i !== gi ? g : {
                                        ...g, rows: (g.rows || []).concat([newDraftRow()]),
                                    })),
                                });
                            };
                            const addOrGroup = () => {
                                if (!allFields.length) { say('先插入并连接至少一个传感器，才能添加条件'); return; }
                                const kept = (d.groups || []).filter((g) => g && (g.rows || []).length);
                                setD({ groups: kept.concat([{ rows: [newDraftRow()] }]) });
                            };
                            const removeRow = (gi, ri) => setD({
                                groups: (d.groups || []).map((g, i) => (i !== gi ? g : {
                                    ...g, rows: (g.rows || []).filter((_, j) => j !== ri),
                                })).filter((g) => g && (g.rows || []).length),
                            });
                            const removeGroup = (gi) => setD({
                                groups: (d.groups || []).filter((_, i) => i !== gi).filter((g) => g && (g.rows || []).length),
                            });
                            const colorChoices = RGB_COLORS_UI.concat([['off', '关灯']]);
                            const actionTargets = nodes.filter((n) => {
                                const pp = byId(n.id);
                                return n.uart && isActionTargetPlugin(pp);
                            });
                            const selectedTo = d.to || 'builtin';
                            const targetNode = selectedTo !== 'builtin'
                                ? nodes.filter((n) => ('uart:' + n.uart) === selectedTo)[0]
                                : null;
                            const targetPlugin = targetNode ? byId(targetNode.id) : null;
                            const targetArgs = targetPlugin
                                ? Object.assign({}, paramDefault(targetPlugin), d.args || {})
                                : {};
                            const setArg = (k, v) => setD({
                                args: Object.assign({}, targetArgs, { [k]: v }),
                            });
                            const visibleGroups = (d.groups || [])
                                .map((grp, gi) => ({ grp, gi }))
                                .filter((x) => x.grp && (x.grp.rows || []).length > 0);
                            // 实时预览：把控件翻译成一句人话，内部结构仍是 anyOf(allOf)。
                            let triggerSentence;
                            if (d.source === 'tick') triggerSentence = '每个周期';
                            else if (p0) triggerSentence = 'UART' + p0.uart + ' ' + pl(byId(p0.id)).name + ' 检测到「' + L(EVENT_TEXT[d.event], d.event) + '」';
                            else triggerSentence = '选择触发源和事件';
                            const previewGroups = visibleGroups.map(({ grp }) => (grp.rows || [])
                                .filter((r) => r && r.uart !== '' && r.uart !== undefined));
                            const previewCondParts = previewGroups.map((rows) => rows.map(leafText).join(' 且 '));
                            const preservedComplex = !d.conditionDirty && d.conditionComplete === false && d.preservedCondition;
                            const condSentence = preservedComplex
                                ? '，并且满足 ' + conditionSummary(d.preservedCondition)
                                : (previewCondParts.length === 0 ? ''
                                    : (previewCondParts.length === 1
                                        ? '，并且满足 ' + previewCondParts[0]
                                        : '，并且满足（' + previewCondParts.join('）或（') + '）'));
                            let actionSentence = '选择执行器';
                            if (selectedTo === 'builtin') {
                                const colorKey = d.color || 'red';
                                const colorName = (RGB_COLORS_UI.filter((c) => c[0] === colorKey)[0] || ['', '红'])[1];
                                actionSentence = colorKey === 'off'
                                    ? '关闭内置：板载 RGB 灯'
                                    : '把内置：板载 RGB 灯设为「' + colorName + '色」';
                            } else if (targetNode && targetPlugin) {
                                if (targetPlugin.id === 'axk-light') {
                                    actionSentence = (targetArgs.on === false ? '关闭' : '打开')
                                        + ' UART' + targetNode.uart + ' ' + pl(targetPlugin).name;
                                } else {
                                    const na = normalizeActionArgs(targetPlugin, d.args);
                                    const a = na.ok ? na.args : targetArgs;
                                    const ptext = argsText(a);
                                    actionSentence = '让 UART' + targetNode.uart + ' ' + pl(targetPlugin).name
                                        + (ptext ? ' 执行（' + ptext + '）' : ' 执行');
                                }
                            }
                            const previewSentence = triggerSentence + condSentence + '，就 ' + actionSentence + '。';
                            const renderConditionRow = (r, ri, gi) => {
                                const fv = String(r.uart) + '|' + String(r.cap) + '|' + String(r.arg);
                                const fld = allFields.filter((f) => String(f.uart) === String(r.uart) && Number(f.cap) === Number(r.cap) && Number(f.arg) === Number(r.arg))[0] || null;
                                const scale = fld && Number(fld.scale) > 0 ? Number(fld.scale) : 1;
                                const prec = fld && Number.isInteger(Number(fld.precision)) ? Math.max(0, Math.min(6, Number(fld.precision))) : 0;
                                const shown = r.shown !== undefined ? r.shown : (fld && fld.bool ? (r.value ? '1' : '0') : (Number(r.value) * scale).toFixed(prec));
                                const step = fld && fld.bool ? 1 : Number(Math.pow(10, -prec).toFixed(6));
                                return h('div', { key: 'r-' + ri, className: 'rd-row' },
                                    h('label', { className: 'rd-not', title: '非（取反）' },
                                        h('input', { type: 'checkbox', checked: !!r.not,
                                            onChange: (e) => setRow(gi, ri, { not: e.target.checked }) }), '非'),
                                    h('select', { className: 'rd-col-field', value: fv, 'aria-label': '字段', onChange: (e) => {
                                        const [u, c, a] = e.target.value.split('|');
                                        setRow(gi, ri, { uart: u, cap: Number(c), arg: Number(a), shown: undefined });
                                    } },
                                        allFields.map((f) => {
                                            const v = f.uart + '|' + f.cap + '|' + f.arg;
                                            return h('option', { key: v, value: v }, f.nodeName + ' · ' + f.label);
                                        })),
                                    h('select', { className: 'rd-col-cmp', value: r.cmp, 'aria-label': '比较', onChange: (e) => setRow(gi, ri, { cmp: e.target.value }) },
                                        RULE_CMPS_UI.map(([v, l]) => h('option', { key: v, value: v }, l))),
                                    fld && fld.bool
                                        ? h('select', { className: 'rd-col-val', 'aria-label': fld.label || '值', value: r.value ? '1' : '0',
                                            onChange: (e) => setRow(gi, ri, { value: Number(e.target.value), shown: undefined }) },
                                            h('option', { value: '1' }, fld.label === '有人' ? '有人' : '是'),
                                            h('option', { value: '0' }, fld.label === '有人' ? '无人' : '否'))
                                        : h('span', { className: 'rd-val-wrap' },
                                            h('input', {
                                                className: 'rd-col-val', type: 'text', inputMode: 'decimal', value: shown,
                                                'aria-label': (fld && fld.label ? fld.label : '阈值') + (fld && fld.unit ? '（' + fld.unit + '）' : ''),
                                                onChange: (e) => {
                                                    const txt = e.target.value;
                                                    const v = parseFloat(txt);
                                                    const raw = Number.isFinite(v)
                                                        ? Math.max(-32768, Math.min(32767, Math.round(v / scale)))
                                                        : r.value;
                                                    setRow(gi, ri, { value: raw, shown: txt });
                                                },
                                                onBlur: () => {
                                                    const v = parseFloat(shown);
                                                    if (!Number.isFinite(v)) { setRow(gi, ri, { shown: undefined }); return; }
                                                    const raw = Math.max(-32768, Math.min(32767, Math.round(v / scale)));
                                                    setRow(gi, ri, { value: raw, shown: (raw * scale).toFixed(prec) });
                                                },
                                                onKeyDown: (e) => {
                                                    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                                                    e.preventDefault();
                                                    const cur = parseFloat(shown);
                                                    const base = Number.isFinite(cur) ? cur : (Number(r.value) * scale);
                                                    const nv = base + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
                                                    const raw = Math.max(-32768, Math.min(32767, Math.round(nv / scale)));
                                                    setRow(gi, ri, { value: raw, shown: (raw * scale).toFixed(prec) });
                                                },
                                            }),
                                            fld && fld.unit ? h('span', { className: 'rd-unit' }, fld.unit) : null),
                                    h('button', { className: 'rd-row-del', title: '删除条件', 'aria-label': '删除条件',
                                        onClick: () => removeRow(gi, ri) }, '×'));
                            };
                            const groupChildren = [];
                            visibleGroups.forEach(({ grp, gi }, vi) => {
                                if (vi > 0) groupChildren.push(h('div', { key: 'or-' + gi, className: 'rd-or' }, '或者'));
                                groupChildren.push(h('div', { key: 'g-' + gi, className: 'rd-group' },
                                    ...(grp.rows || []).map((r, ri) => renderConditionRow(r, ri, gi)),
                                    h('div', { key: 'foot', className: 'rd-group-foot' },
                                        h('button', { className: 'aipi-btn sm', onClick: () => addRow(gi) }, '＋ 添加条件'),
                                        visibleGroups.length > 1 && h('button', {
                                            className: 'aipi-btn sm', title: '删除这组条件',
                                            onClick: () => removeGroup(gi),
                                        }, '删除这组'))));
                            });
                            groupChildren.push(h('div', { key: 'add-or', className: 'rd-add-group' },
                                h('button', { className: 'aipi-btn sm', onClick: addOrGroup }, '＋ 添加“或”条件组'),
                                h('span', { className: 'rd-hint' }, '满足其中任意一组即可')));
                            return h('div', { className: 'aipi-ruledraft' },
                                h('div', { className: 'rd-head' },
                                    h('b', null, d.id ? '编辑规则' : '新建规则')),
                                h('div', { className: 'rd-preview' },
                                    h('span', { className: 'rd-prev-label' }, '规则预览'),
                                    h('div', { className: 'rd-prev-text' }, previewSentence)),
                                h('div', { className: 'rd-section' },
                                    h('div', { className: 'rd-sec-title' }, [
                                        h('span', { key: 'n', className: 'rd-step' }, '1'),
                                        ' 当发生什么',
                                    ]),
                                    h('div', { className: 'rd-line' },
                                        h('label', { className: 'rd-field' }, h('span', null, '触发源'),
                                            h('select', {
                                                value: d.source === 'tick' ? 'tick' : String(d.uart || ''),
                                                onChange: (e) => {
                                                    const uart = e.target.value;
                                                    if (uart === 'tick') { setD({ source: 'tick', uart: '', event: 'tick' }); return; }
                                                    const node0 = nodes.filter((n) => String(n.uart) === uart)[0];
                                                    const ev0 = node0 ? (((byId(node0.id) || {}).io || {}).out || [])[0] || '' : '';
                                                    setD({ source: 'sensor', uart, event: ev0 });
                                                },
                                            },
                                                h('option', { value: 'tick' }, '周期触发（内置）'),
                                                sensors.map((n) => h('option', { key: n.uid, value: String(n.uart) },
                                                    'UART' + n.uart + ' ' + pl(byId(n.id)).name)))),
                                        d.source === 'tick'
                                            ? h('span', { className: 'rd-static' }, '每个周期自动触发')
                                            : h('label', { className: 'rd-field' }, h('span', null, '事件'),
                                                h('select', {
                                                    value: d.event,
                                                    onChange: (e) => setD({ event: e.target.value }),
                                                },
                                                    h('option', { value: '' }, '—'),
                                                    events.map((ev) => h('option', { key: ev, value: ev }, L(EVENT_TEXT[ev], ev))))),
                                        d.source === 'tick' ? null : h('span', { className: 'rd-suffix' }, '时'))),
                                h('div', { className: 'rd-section' },
                                    h('div', { className: 'rd-sec-title' }, [
                                        h('span', { key: 'n', className: 'rd-step' }, '2'),
                                        ' 还要满足（可选）',
                                    ]),
                                    (!d.conditionDirty && d.conditionComplete === false && d.preservedCondition)
                                        ? h('div', { className: 'rd-hint rd-warn', role: 'status' },
                                            '该条件结构未能在表单中完整展开；不修改条件时保存会原样保留，修改条件将按上表重建。')
                                        : null,
                                    visibleGroups.length === 0
                                        ? h('div', { className: 'rd-empty-cond' },
                                            h('button', { className: 'aipi-btn sm', onClick: addFirstCondition }, '＋ 添加条件'),
                                            h('span', { className: 'rd-hint' }, '不加条件则每次触发都会执行'))
                                        : h('div', { className: 'rd-groups' }, groupChildren)),
                                h('div', { className: 'rd-section rd-then' },
                                    h('div', { className: 'rd-sec-title' }, [
                                        h('span', { key: 'n', className: 'rd-step' }, '3'),
                                        ' 就执行',
                                    ]),
                                    h('div', { className: 'rd-line' },
                                        h('label', { className: 'rd-field' }, h('span', null, '执行器'),
                                            h('select', {
                                                className: 'rd-target', 'aria-label': '执行器', value: selectedTo,
                                                onChange: (e) => {
                                                    const v = e.target.value;
                                                    if (v === 'builtin') { setD({ to: 'builtin', args: {} }); return; }
                                                    const u = Number(String(v).replace(/^uart:/, ''));
                                                    const tn = nodes.filter((n) => String(n.uart) === String(u))[0];
                                                    const tp = tn ? byId(tn.id) : null;
                                                    setD({ to: v, args: tp ? paramDefault(tp) : {} });
                                                },
                                            },
                                                h('option', { value: 'builtin' }, '内置：板载 RGB 灯'),
                                                actionTargets.map((n) => h('option', { key: n.uid, value: 'uart:' + n.uart },
                                                    'UART' + n.uart + ' ' + pl(byId(n.id)).name)))),
                                        selectedTo === 'builtin'
                                            ? h('label', { key: 'color', className: 'rd-field' }, h('span', null, '效果'),
                                                h('select', {
                                                    value: d.color || 'red',
                                                    'aria-label': '效果',
                                                    onChange: (e) => setD({ color: e.target.value }),
                                                }, colorChoices.map(([v, l]) => h('option', { key: v, value: v }, l))))
                                            : targetPlugin
                                            ? [
                                                ...paramNames(targetPlugin).map((name) => {
                                                    const spec = PARAM_SPECS[name] || { kind: 'text' };
                                                    const label = PARAM_LABELS[name] || name;
                                                    const val = targetArgs[name] !== undefined ? targetArgs[name] : paramDefault(targetPlugin)[name];
                                                    if (spec.kind === 'bool') {
                                                        return h('label', { key: 'p-' + name, className: 'rd-field rd-param' },
                                                            h('span', null, label),
                                                            h('select', { value: val ? '1' : '0', 'aria-label': label,
                                                                onChange: (e) => setArg(name, e.target.value === '1') },
                                                                h('option', { value: '1' }, '开'),
                                                                h('option', { value: '0' }, '关')));
                                                    }
                                                    if (spec.kind === 'num') {
                                                        return h('label', { key: 'p-' + name, className: 'rd-field rd-param' },
                                                            h('span', null, label),
                                                            h('input', {
                                                                type: 'number', min: spec.min, max: spec.max, step: spec.step,
                                                                value: val, 'aria-label': label,
                                                                onChange: (e) => setArg(name, Number(e.target.value)),
                                                            }));
                                                    }
                                                    if (spec.kind === 'enum') {
                                                        return h('label', { key: 'p-' + name, className: 'rd-field rd-param' },
                                                            h('span', null, label),
                                                            h('select', { value: val, 'aria-label': label,
                                                                onChange: (e) => setArg(name, e.target.value) },
                                                                spec.options.map((o) => h('option', { key: o[0], value: o[0] }, o[1]))));
                                                    }
                                                    return h('label', { key: 'p-' + name, className: 'rd-field rd-param' },
                                                        h('span', null, label),
                                                        h('input', {
                                                            type: 'text', value: val, placeholder: label, 'aria-label': label,
                                                            onChange: (e) => setArg(name, e.target.value),
                                                        }));
                                                }),
                                                h('span', {
                                                    key: 'bind',
                                                    className: 'rd-hint' + (ACTION_BINDINGS_UI[targetPlugin.id] ? '' : ' rd-warn'),
                                                }, ACTION_BINDINGS_UI[targetPlugin.id]
                                                    ? '外接执行器：按 AXK-RUN v3 显式通道编译（需固件 aipi-os beta-v0.0.43+）'
                                                    : '尚未绑定运行能力，可保存但不能编译/下发'),
                                            ]
                                            : h('span', { key: 'missing', className: 'rd-hint rd-warn' }, '目标执行器已不在画布'))),
                                h('div', { className: 'rd-foot' },
                                    h('button', { className: 'aipi-btn', onClick: () => setRuleDraft(null) }, t('cancelRule')),
                                    h('button', { className: 'aipi-btn primary', onClick: saveRuleDraft }, t('saveRule'))));})(),
                        logicGroups.length === 0
                            ? h('div', { className: 'aipi-logic-empty' }, t('logicEmpty'))
                            : logicView === 'flow'
                            ? h('div', { className: 'aipi-flow-wrap' },
                                h('div', { className: 'aipi-flow', style: { width: flowLayout.width, height: flowLayout.height } },
                                    h('svg', { className: 'aipi-flow-wires', width: flowLayout.width, height: flowLayout.height },
                                        flowLayout.edges.map((e) => {
                                            const a = flowLayout.byIdMap[e.from];
                                            const b = flowLayout.byIdMap[e.to];
                                            const x1 = a.x + a.w;
                                            const y1 = a.y + a.h / 2;
                                            const x2 = b.x;
                                            const y2 = b.y + b.h / 2;
                                            const dx = Math.max(26, (x2 - x1) * 0.5);
                                            return h('path', {
                                                key: e.key,
                                                className: 'aipi-flow-wire' + (activeRule === e.key ? ' on' : ''),
                                                d: 'M' + x1 + ',' + y1 + ' C' + (x1 + dx) + ',' + y1 + ' '
                                                    + (x2 - dx) + ',' + y2 + ' ' + x2 + ',' + y2,
                                            });
                                        })),
                                    flowLayout.nodes.map((n) => {
                                        const actId = activeRule ? 'a:' + activeRule : null;
                                        const grpId = activeRule ? 'g:' + activeRule.split('>')[0] : null;
                                        const on = n.id === actId || n.id === grpId;
                                        return h('div', {
                                            key: n.id,
                                            className: 'aipi-fnode ' + n.kind + (on ? ' on' : ''),
                                            style: { left: n.x, top: n.y, width: n.w, height: n.h },
                                        },
                                            h('span', { className: 'ico' }, h(Ico, { name: n.icon, size: 16 })),
                                            h('div', { className: 'tx' },
                                                h('div', { className: 't1' }, n.title),
                                                h('div', { className: 't2' }, n.sub)),
                                            h('span', { className: 'ch' }, n.ch));
                                    })))
                            : h('div', { className: 'aipi-lgroups' },
                                logicGroups.map((g) => h('div', {
                                    key: g.key,
                                    className: 'aipi-lgroup clickable',
                                    onClick: () => focusRule(g),
                                },
                                    h('div', { className: 'aipi-lrow' },
                                        h('div', { className: 'aipi-lwhen' },
                                            h('span', { className: 'ico' }, h(Ico, { name: g.sensorIcon, size: 17 })),
                                            h('div', { className: 'aipi-lwhen-txt' },
                                                h('div', { className: 'aipi-lwhen-main' },
                                                    h('span', { className: 'who' }, g.sensorName),
                                                    h('b', { className: 'ev' }, g.eventLabel)),
                                                h('span', { className: 'ch' }, g.source === 'tick' ? '内置' : 'UART' + g.uart))),
                                        g.ruleId && h('div', { className: 'aipi-rule-actions' },
                                            h('button', {
                                                className: 'aipi-ruleedit', title: '上移（更早执行）',
                                                onClick: (e) => { e.stopPropagation(); moveRule(g.ruleId, -1); },
                                            }, h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M4 10l4-4 4 4' }))),
                                            h('button', {
                                                className: 'aipi-ruleedit', title: '下移（更晚执行，同执行器覆盖先执行）',
                                                onClick: (e) => { e.stopPropagation(); moveRule(g.ruleId, 1); },
                                            }, h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M4 6l4 4 4-4' }))),
                                            h('button', {
                                                className: 'aipi-ruleedit', title: t('editRule'),
                                                onClick: (e) => { e.stopPropagation(); editRule(g); },
                                            }, h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round' }, h('path', { d: 'M3 13l.7-3.2L11.3 2.2a1.4 1.4 0 0 1 2 0l.5.5a1.4 1.4 0 0 1 0 2L6.2 12.3 3 13Z' }))),
                                            h('button', {
                                                className: 'aipi-ruledel', title: t('deleteRule'),
                                                onClick: (e) => { e.stopPropagation(); deleteRule(g.ruleId); },
                                            }, h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M4 4l8 8M12 4l-8 8' }))))),
                                    h('div', { className: 'aipi-lflow' },
                                        g.conditionText
                                            ? h('span', { className: 'aipi-lcond' }, g.conditionText)
                                            : h('span', { className: 'aipi-lcond none' }, '无条件'),
                                        h('span', { className: 'aipi-larrow' }, '→'),
                                        h('div', { className: 'aipi-lthen' },
                                            g.actions.map((a) => h('span', {
                                                key: a.uid,
                                                className: 'aipi-laction'
                                                    + (activeRule === (g.key + '>' + a.uid) ? ' on' : ''),
                                            },
                                                h(Ico, { name: a.icon, size: 13 }),
                                                h('b', null, a.label),
                                                h('em', null, (a.uart ? 'UART' + a.uart : '内置') + (argsText(a.args) ? ' · ' + argsText(a.args) : ''))))))))),
                        trace.length > 0 && h('div', { className: 'aipi-trace' },
                            trace.map((x, i) => h('div', { key: i, className: 'row' },
                                h('span', { className: 't' }, x.at + 'ms'),
                                h('span', null, x.text)))),
                    ),
                ),
                pluginDirOpen && h('div', { className: 'aipi-mask', onClick: () => setPluginDirOpen(false) },
                    h('div', { className: 'aipi-dialog', onClick: (e) => e.stopPropagation(), role: 'dialog', 'aria-modal': 'true' },
                        h('div', { className: 'aipi-dialog-hd' },
                            h('h2', { className: 'aipi-dialog-title' }, tt('添加插件', 'Add plugin')),
                            h('button', {
                                type: 'button',
                                className: 'aipi-dialog-close',
                                'aria-label': tt('关闭', 'Close'),
                                onClick: () => setPluginDirOpen(false),
                            }, '×')),
                        h('p', { className: 'aipi-dialog-desc' },
                            tt('输入插件的包名、GitHub 仓库地址或本地目录路径。',
                                "Enter the plugin's package name, GitHub repository address, or local directory path.")),
                        h('div', { className: 'aipi-dialog-content' },
                            h('div', { className: 'aipi-dialog-body' },
                                h('div', { className: 'aipi-dialog-field' },
                                    h('input', {
                                        type: 'text',
                                        className: 'aipi-dialog-input',
                                        autoFocus: true,
                                        value: pluginSource,
                                        placeholder: '例如 aipi-plugin-xxx  /  https://github.com/author/repo  /  D:\\path',
                                        onChange: (e) => setPluginSource(e.target.value),
                                        onKeyDown: (e) => { if (e.key === 'Enter') installFromSource(); },
                                    })),
                                h('button', {
                                    type: 'button',
                                    className: 'aipi-dialog-guide-toggle',
                                    'aria-expanded': pluginGuide ? 'true' : 'false',
                                    onClick: () => setPluginGuide(!pluginGuide),
                                },
                                h('span', { className: 'aipi-dialog-chevron' }, '⌄'),
                                tt('插件安装引导和示例', 'Install guide and examples')),
                                pluginGuide && h('div', { className: 'aipi-dialog-guide' },
                                    h('div', { className: 'aipi-dialog-guide-hint' },
                                        tt('· npm 包：把 aipi-plugin.json 放在包根目录',
                                            'npm: put aipi-plugin.json at the package root')),
                                    h('div', { className: 'aipi-dialog-guide-hint' },
                                        tt('· GitHub：仓库根目录放 aipi-plugin.json，填仓库地址即可',
                                            'GitHub: put aipi-plugin.json at the repo root, then enter the repo address')),
                                    h('div', { className: 'aipi-dialog-guide-hint' },
                                        tt('· 本地目录：填绝对路径，目录里要有 aipi-plugin.json',
                                            'Local: an absolute path containing aipi-plugin.json')))),
                        h('div', { className: 'aipi-dialog-footer' },
                            h('p', { className: 'aipi-dialog-safety' },
                                tt('请确认插件来源可信。插件在本机以你的权限运行，来源不明的插件可能损坏工作台或读取你的数据。',
                                    'Install only plugins you trust: they run with your permissions and can damage the workbench or leak your data.')),
                            h('button', {
                                type: 'button',
                                className: 'aipi-dialog-run',
                                disabled: !pluginSource.trim() || pluginInstalling,
                                onClick: installFromSource,
                            }, pluginInstalling ? tt('安装中…', 'Installing…') : tt('安装', 'Install')),
                            pluginMsg && h('p', { className: 'aipi-dialog-msg' }, pluginMsg))),
                )),
            );
        }

        /** 左侧导轨上的入口图标。 */
        function RailIcon() {
            return h('span', {
                style: { display: 'grid', placeItems: 'center', width: 20, height: 20 },
                dangerouslySetInnerHTML: { __html: iconSvg('hub', 18) },
            });
        }

        // ── 面板内的原生对话 ──────────────────────────────────────────────
        //
        // 目标：在工作台右侧直接显示 DSH 的原生会话，不动主区、不依赖右侧栏。
        //
        // 做法是渲染 DSH 的工厂槽 `conversation.content` —— client-ui-subagent
        // 就是用 `renderFactorySlot('conversation.content', …)` 把会话挂进侧栏标签页的。
        //
        // 前提是宿主把这个 render 函数传给 main 座位的组件。给没给、给了什么，
        // 这里如实显示出来：拿不到就把可用 props 列在面板上，一眼能看出缺什么。
        //
        // DSH 0.3 的 conversation.content 入参加了必填的 onWorkspaceSelected，
        // 官方嵌入方（client-ui-subagent）还会用第三参把视图锁成 chat。下面两样
        // 都按 0.3.0-rc.2 的契约给齐：选工作区交给宿主的 uiWorkspace.openWorkspace，
        // 视图由 EmbeddedChatView 固定成 chat 视图。
        let hostUiWorkspace = null;
        function EmbeddedChatView(viewProps) {
            return h(React.Fragment, null, viewProps.renderSlot('conversation.session', { view: 'chat' }));
        }
        const ChatPane = React.memo(function ChatPaneInner(props) {
            const note = (text) => h('div', { className: 'aipi-chat-note' }, String(text));
            // 新对话（还没有消息）时让 DSH 自己渲染欢迎屏：logo + 探索未至之境 + 项目/模式选择器。
            // 一旦有消息就切回 active，否则欢迎屏会一直盖在消息上面。
            const [hasTurns, setHasTurns] = React.useState(false);
            const hostRef = React.useRef(null);
            React.useEffect(() => {
                const el = hostRef.current;
                if (!el || typeof MutationObserver === 'undefined') return undefined;
                const check = () => {
                    const hit = el.querySelector('[data-slot="conversation.session"] > *');
                    setHasTurns(!!hit);
                };
                const mo = new MutationObserver(check);
                mo.observe(el, { childList: true, subtree: true });
                check();
                return () => mo.disconnect();
            }, []);
            const selectWorkspace = React.useCallback((workspaceId, adopt) => {
                try {
                    if (hostUiWorkspace && typeof hostUiWorkspace.openWorkspace === 'function') {
                        return Promise.resolve(hostUiWorkspace.openWorkspace(workspaceId, adopt));
                    }
                    return Promise.reject(new Error('宿主没有提供 uiWorkspace.openWorkspace'));
                } catch (error) {
                    return Promise.reject(error);
                }
            }, []);

            if (!props || typeof props.renderFactorySlot !== 'function') {
                return h('div', { className: 'aipi-chat-wrap' },
                    note('宿主没有把 renderFactorySlot 传给 main 座位，内嵌会话不可用。'),
                    note('当前可用的 props：' + Object.keys(props || {}).join(' / ')),
                );
            }

            try {
                const node = props.renderFactorySlot('conversation.content', {
                    variant: 'embedded',
                    phase: hasTurns ? 'active' : 'hero',
                    hero: !hasTurns,
                    // DSH 0.3 起该入参必填；hero 里选工作区会调用它。
                    onWorkspaceSelected: selectWorkspace,
                }, {
                    // 与官方侧栏会话嵌入一致：锁定 chat 视图。第三参只认 factory 声明的局部槽。
                    slots: { views: EmbeddedChatView },
                });
                if (node === undefined || node === null) return note('conversation.content 返回了空。');
                return h('div', { className: 'aipi-chat-wrap', ref: hostRef }, node);
            } catch (error) {
                console.error('aipi-workbench: conversation.content 渲染失败', error);
                return h('div', { className: 'aipi-chat-wrap' },
                    note('渲染失败：' + String((error && error.message) || error)),
                );
            }
        });

        // ── apply ─────────────────────────────────────────────────────────
        function apply(ctx) {
            try {
                if (!ctx || !ctx.slots) {
                    console.error('aipi-workbench: 这个 DSH 没有 slots 服务，面板不会挂载');
                    return;
                }
                hostUiWorkspace = (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null) || ctx.uiWorkspace || null;
                // 导轨名是宿主渲染的，语言变了要重新注册一次座位，宿主才会重画
                const railLabel = () => tt('小安派工作台', 'AiPi Workbench');
                let remountRail = null;
                let observer = null;
                ctx.slots.inject('main', () =>
                    ctx.slots.inject('sidebar.panellist', () => {
                        const stopMain = ctx.slots.register(
                            { name: 'main', key: PANEL_ID },
                            Workbench,
                        );
                        let stopIcon = ctx.slots.register(
                            { name: 'sidebar.panellist', id: PANEL_ID, order: 40, label: railLabel },
                            RailIcon,
                        );
                        // DSH 改语言 → <html lang> 变 → 重注册导轨条目，名字跟着变
                        remountRail = () => {
                            try {
                                if (typeof stopIcon === 'function') stopIcon();
                                stopIcon = ctx.slots.register(
                                    { name: 'sidebar.panellist', id: PANEL_ID, order: 40, label: railLabel },
                                    RailIcon,
                                );
                            } catch (e) { /* 重注册失败就维持旧的 */ }
                        };
                        try {
                            if (typeof MutationObserver === 'function' && document.documentElement) {
                                observer = new MutationObserver(() => { if (remountRail) remountRail(); });
                                observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
                            }
                        } catch (e) { /* 观察不了就算了 */ }
                        return () => {
                            if (observer) { observer.disconnect(); observer = null; }
                            if (typeof stopIcon === 'function') stopIcon();
                            if (typeof stopMain === 'function') stopMain();
                        };
                    }),
                );
            } catch (error) {
                console.error('aipi-workbench: 注册面板失败', error);
            }
        }
        const inject = ['slots', 'uiWorkspace'];
        exports.apply = apply;
        exports.inject = inject;
        return module.exports;
    },
});

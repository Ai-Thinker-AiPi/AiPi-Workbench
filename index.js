/**
 * 小安派工作台 · 宿主半边（Host half）
 * AiPi Workbench — DSH plugin, host half
 *
 * 这一半负责把工作台暴露成 Agent 可调用的工具：
 *
 *   Agent ──tool call──▶ 本文件（工具） ──队列──▶ 浏览器（工作台 React 状态）
 *                                ◀──HTTP 回执──┘
 *
 * 浏览器每 ~350ms 拉一次 /aipi-workbench/agent/poll，执行完把结果 POST 回来，
 * 工具那边等 Promise resolve，再把结构化结果交给模型。
 *
 * 约束：
 *   · 工作台面板没打开时，命令没人执行 → 工具返回明确错误，而不是假装成功；
 *   · 本文件不碰 React 状态，只做转发与超时。
 */

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, rmSync, statSync, copyFileSync } from 'node:fs';
import { resolve, join, basename } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

/** 插件名，cordis 用它做主键之一。 */
export const name = 'aipi-workbench';

export const inject = ['tools'];

/**
 * 工具的 output 描述：DSH 要求每个工具声明 schema + render。
 * 统一用 { summary, json } 两个字符串：summary 给一行人类可读结论，
 * json 给结构化数据（模型自己 parse），schema 因此可以保持简单。
 */
const OUTPUT = {
    schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
            summary: { type: 'string' },
            json: { type: 'string' },
        },
        required: ['summary', 'json'],
    },
    render: (_args, value) => [{ type: 'text', text: String(value.summary || '') + '\n' + String(value.json || '{}') }],
};

/** 把任意执行结果包装成工具输出。 */
function pack(summary, payload) {
    return { summary, json: JSON.stringify(payload === undefined ? {} : payload) };
}

const ROUTE_POLL = '/aipi-workbench/agent/poll';
const ROUTE_RESULT = '/aipi-workbench/agent/result';
// ── 硬件插件注册表 ──────────────────────────────────────────────────
//
// 硬件插件不再是写死在界面代码里的常量，而是「一份清单 + 若干个 json 文件」：
//   · 内置：随包发布的 assets/plugins/builtin.json
//   · 已装：$DSH_HOME/aipi-workbench/plugins/<id>/aipi-plugin.json
// 这样用户可以从外部仓库或 npm 安装插件，界面只负责读取与展示。
/**
 * 从外部来源取插件清单，供「共创」场景使用：
 *   · http(s) URL —— 直接取 JSON（放 GitHub raw 就能分享）
 *   · npm 包名    —— 经 unpkg / jsdelivr 取包内的 aipi-plugin.json（不需要解包 tarball）
 * 只取清单文本，不执行任何远端代码。
 */
async function fetchManifestFromSource(source) {
    const src = String(source || '').trim();
    if (!src) throw new Error('来源为空');

    // 1) 本地目录 / 本地文件：直接读，不联网（共创作者本机调试用）
    const isLocal = /^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(src);
    if (isLocal) {
        const target = /aipi-plugin\.json$/i.test(src) ? src : join(src, 'aipi-plugin.json');
        if (!existsSync(target)) throw new Error('本地目录里没有 aipi-plugin.json：' + target);
        const manifest = JSON.parse(readFileSync(target, 'utf8'));
        if (!manifest || !manifest.id) throw new Error('清单缺少 id');
        manifest.installedFrom = target;
        return { manifest, url: target };
    }

    const urls = [];

    // 2) GitHub：blob 链接取 raw 原文；仓库地址试 main / master 下的清单
    const ghFile = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i.exec(src);
    const ghRepo = /^https?:\/\/github\.com\/([^/]+)\/([^/#?]+?)(?:\.git)?\/?$/i.exec(src);
    if (ghFile) {
        urls.push('https://raw.githubusercontent.com/' + ghFile[1] + '/' + ghFile[2] + '/' + ghFile[3] + '/' + ghFile[4]);
    } else if (ghRepo) {
        urls.push('https://raw.githubusercontent.com/' + ghRepo[1] + '/' + ghRepo[2] + '/main/aipi-plugin.json');
        urls.push('https://raw.githubusercontent.com/' + ghRepo[1] + '/' + ghRepo[2] + '/master/aipi-plugin.json');
    } else if (/^https?:\/\//i.test(src) || /^data:/i.test(src)) {
        // 3) 任意 http(s) / data 链接
        urls.push(src);
    } else if (/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(\/[\w.-]+)?$/i.test(src)) {
        // 4) npm 包名：经 unpkg 取包内清单，失败回退 jsdelivr
        const pkg = src.replace(/\/+$/, '');
        urls.push('https://unpkg.com/' + pkg + '/aipi-plugin.json');
        urls.push('https://cdn.jsdelivr.net/npm/' + pkg + '/aipi-plugin.json');
    } else {
        throw new Error('来源格式不支持：只接受包名、GitHub 地址、本地目录或 http(s) 链接');
    }

    let lastError = '';
    for (const url of urls) {
        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 8000);
            const res = await fetch(url, { signal: ctrl.signal });
            clearTimeout(timer);
            if (!res.ok) { lastError = 'HTTP ' + res.status + ' ' + url; continue; }
            const text = await res.text();
            const manifest = JSON.parse(text);
            if (!manifest || !manifest.id) throw new Error('清单缺少 id');
            manifest.installedFrom = url;
            return { manifest, url };
        } catch (error) {
            lastError = String((error && error.message) || error) + ' ' + url;
        }
    }
    throw new Error('取不到插件清单：' + lastError);
}
const ROUTE_PLUGINS = '/aipi-workbench/plugins';
const ROUTE_PLUGIN_INSTALL = '/aipi-workbench/plugins/install';
const ROUTE_PLUGIN_UPDATES = '/aipi-workbench/plugins/updates';

const pluginRoot = () => join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'aipi-workbench', 'plugins');
const builtinFile = () => fileURLToPath(new URL('./assets/plugins/builtin.json', import.meta.url));

/** 清单 → 界面用的目录项（字段名保持与客户端一致）。 */
function toCatalogEntry(m, source) {
    const cap = (m.capability || {});
    return {
        id: String(m.id || ''),
        name: String(m.name || m.id || ''),
        nameEn: String(m.nameEn || m.name || m.id || ''),
        cat: String(m.category || '其它'),
        catEn: String(m.categoryEn || m.category || 'Other'),
        icon: m.icon || 'chip',
        iconSvg: m.iconSvg || null,
        cap: String(cap.cap || ''),
        capType: String(cap.type || 'sensor'),
        io: { out: Array.isArray(cap.events) ? cap.events : [], in: Array.isArray(cap.params) ? cap.params : [] },
        author: m.author || '',
        authorEn: m.authorEn || m.author || '',
        price: m.price || '',
        sku: m.model || '',
        iface: m.iface || '',
        uarts: Number(m.uarts) || 6,
        desc: m.description || '',
        descEn: m.descriptionEn || m.description || '',
        version: String(m.version || '0.0.0'),
        npmName: m.npmName || '',
        homepage: m.homepage || '',
        source,
    };
}

/** 读内置清单：文件缺失时返回空数组，不影响已安装插件。 */
const builtinIds = () => new Set(readBuiltin().map((p) => p.id));

/** 读内置清单：文件缺失时返回空数组，不影响已安装插件。 */
function readBuiltin() {
    try {
        const raw = JSON.parse(readFileSync(builtinFile(), 'utf8'));
        return (Array.isArray(raw) ? raw : []).map((m) => toCatalogEntry(m, 'builtin'));
    } catch { return []; }
}

/** 读已安装目录：每个子目录一个 aipi-plugin.json。 */
function readInstalled() {
    const dir = pluginRoot();
    if (!existsSync(dir)) return [];
    const out = [];
    for (const name of readdirSync(dir)) {
        const file = join(dir, name, 'aipi-plugin.json');
        if (!existsSync(file)) continue;
        try {
            const m = JSON.parse(readFileSync(file, 'utf8'));
            const entry = toCatalogEntry(m, 'installed');
            if (entry.id) out.push(entry);
        } catch { /* 单个坏清单不影响其它插件 */ }
    }
    return out;
}

/** 合并：已安装的同 id 覆盖内置（允许用户升级内置插件的数据）。 */
function readAll() {
    const builtin = readBuiltin();
    const installed = readInstalled();
    const byId = new Map();
    for (const e of builtin) byId.set(e.id, e);
    for (const e of installed) byId.set(e.id, e);
    return [...byId.values()];
}

const ROUTE_DEV = '/aipi-workbench/agent/dev';

/** 等待浏览器执行的最长时间（毫秒）：面板没开时不要卡住模型。 */
const CMD_TIMEOUT_MS = 12000;

/** 工具名 → 执行函数：dev 路由靠它做本机自测（不经过模型）。 */
const TOOL_IMPL = new Map();

/** 待执行命令队列 + 正在等回执的 Promise。 */
// ── 串口服务 ────────────────────────────────────────────────────────
//
// serialport 是 optionalDependency：装不上（或 ABI 不匹配）时插件照常启动，
// 只是串口类工具返回明确的「驱动不可用」，不会把整个插件拖垮。
//
// 帧格式（下发 DSL 用）：
//   'AIPI' | ver(1) | type(1) | len(u32 LE) | payload(UTF-8 JSON) | checksum(u16 LE, 字节和)
let serialModule = null;
let serialPort = null;
let serialPath = '';

async function loadSerial() {
    if (serialModule) return serialModule;
    const mod = await import('serialport');
    serialModule = mod.default || mod;
    return serialModule;
}

/** 字节和校验（简单、可复现；真机协议定了再换 CRC）。 */
export function sum16(buf) {
    let s = 0;
    for (let i = 0; i < buf.length; i += 1) s = (s + buf[i]) & 0xffff;
    return s;
}

/** 把 DSL 打成一帧。 */
export function frameDsl(dsl) {
    const payload = Buffer.from(JSON.stringify(dsl), 'utf8');
    const head = Buffer.alloc(10);
    head.write('AIPI', 0, 'ascii');
    head[4] = 1; // version
    head[5] = 1; // type: DSL
    head.writeUInt32LE(payload.length, 6);
    const tail = Buffer.alloc(2);
    tail.writeUInt16LE(sum16(payload), 0);
    return Buffer.concat([head, payload, tail]);
}

/** 打开一个串口（同一时间只保留一个连接）。 */
async function openSerial(path, baudRate) {
    const { SerialPort } = await loadSerial();
    if (serialPort) {
        if (serialPath === path) return serialPort;
        serialPort.close();
        serialPort = null;
    }
    serialPort = await new Promise((resolveOpen, rejectOpen) => {
        const p = new SerialPort({ path, baudRate: baudRate || 115200 }, (err) => {
            if (err) rejectOpen(err);
            else resolveOpen(p);
        });
    });
    serialPath = path;
    return serialPort;
}

/** 读一段时间的串口输出，返回文本。 */
function readFor(portInstance, ms) {
    return new Promise((resolveRead) => {
        let text = '';
        const onData = (chunk) => { text += chunk.toString('utf8'); };
        portInstance.on('data', onData);
        const timer = setTimeout(() => {
            portInstance.removeListener('data', onData);
            resolveRead(text);
        }, ms);
        if (typeof timer.unref === 'function') timer.unref();
    });
}
const pending = [];
const waiting = new Map();
let seq = 0;

/**
 * 把一条命令交给浏览器执行，并等它回执。
 *
 * @param {string} op   命令名（state / add_plugin / remove_plugin / set_rules）
 * @param {object} args 参数
 * @returns {Promise<object>} { ok, data?, error? }
 */
function enqueue(op, args) {
    return new Promise((resolve) => {
        const id = 'c' + (++seq);
        const timer = setTimeout(() => {
            waiting.delete(id);
            const at = pending.findIndex((c) => c.id === id);
            if (at >= 0) pending.splice(at, 1);
            resolve({ ok: false, error: '工作台没有响应：面板可能没打开、或页面已刷新' });
        }, CMD_TIMEOUT_MS);
        waiting.set(id, { resolve, timer });
        pending.push({ id, op, args: args || {} });
    });
}

/** 统一的 JSON 回包。 */
function json(response, status, body) {
    response.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
    });
    response.end(JSON.stringify(body));
}

/** 读请求体（有大小上限，避免被巨包拖死）。 */
function readBody(request) {
    return new Promise((resolve) => {
        let raw = '';
        let done = false;
        const finish = (value) => { if (!done) { done = true; resolve(value); } };
        request.on('data', (chunk) => {
            raw += chunk;
            if (raw.length > 1 << 20) { finish(null); request.destroy(); }
        });
        request.on('end', () => {
            try { finish(JSON.parse(raw || '{}')); } catch { finish(null); }
        });
        request.on('error', () => finish(null));
    });
}

/**
 * 装配入口。
 *
 * 注意：cordis 把 apply 的返回值当 effect 收集，只能返回 undefined/null、
 * 一个 dispose 函数、或 thenable/iterator。返回普通对象会抛 Invalid effect。
 */
export function apply(ctx, config = {}) {
    try {
        ctx?.logger?.info?.(`aipi-workbench: 已装配（enabled=${config.enabled !== false}）`);
    } catch { /* 日志失败不影响装配 */ }

    // ── webServer 路由：浏览器 ↔ 宿主 ──────────────────────────────────
    try {
        if (typeof ctx?.inject === 'function') {
            ctx.inject(['webServer'], (inner) => {
                const webServer = inner.webServer;
                if (!webServer || typeof webServer.register !== 'function') return;
                const publish = (path, handler, label) => {
                    const disposer = webServer.register({ kind: 'exact', path, handler });
                    if (typeof inner.effect === 'function') inner.effect(() => disposer, label);
                };

                // 浏览器轮询：取走当前排队的命令
                publish(ROUTE_POLL, (request, response) => {
                    if (request.method !== 'GET') { json(response, 405, { ok: false }); return; }
                    json(response, 200, pending.splice(0, pending.length));
                }, 'aipi-workbench: agent poll');

                // 浏览器回执：{ id, ok, data?, error? }
                publish(ROUTE_RESULT, async (request, response) => {
                    if (request.method !== 'POST') { json(response, 405, { ok: false }); return; }
                    const body = await readBody(request);
                    if (!body || !body.id) { json(response, 400, { ok: false, error: 'id 必填' }); return; }
                    const slot = waiting.get(body.id);
                    if (slot) {
                        waiting.delete(body.id);
                        clearTimeout(slot.timer);
                        slot.resolve(body);
                    }
                    json(response, 200, { ok: true });
                }, 'aipi-workbench: agent result');

                // 插件注册表：列表
                publish(ROUTE_PLUGINS, (request, response) => {
                    if (request.method !== 'GET') { json(response, 405, { ok: false }); return; }
                    try {
                        json(response, 200, { ok: true, plugins: readAll(), dir: pluginRoot() });
                    } catch (error) {
                        json(response, 500, { ok: false, error: String(error.message || error) });
                    }
                }, 'aipi-workbench: plugins');

                // 插件注册表：安装 / 删除（只接受清单或目录，不执行任何插件代码）
                publish(ROUTE_PLUGIN_INSTALL, async (request, response) => {
                    if (request.method !== 'POST') { json(response, 405, { ok: false }); return; }
                    const body = await readBody(request);
                    try {
                        if (body && body.remove) {
                            const id = String(body.remove);
                            const target = join(pluginRoot(), id);
                            if (builtinIds().has(id)) { json(response, 400, { ok: false, error: '内置插件不能删除' }); return; }
                            if (!existsSync(target)) { json(response, 404, { ok: false, error: '没有这个插件' }); return; }
                            rmSync(target, { recursive: true, force: true });
                            json(response, 200, { ok: true, removed: id });
                            return;
                        }
                        // 两种写法：直接给清单（界面表单），或给一个外部来源（共创分享）
                        let manifest = body && body.manifest;
                        if (!manifest && body && body.source) {
                            try {
                                const got = await fetchManifestFromSource(body.source);
                                manifest = got.manifest;
                            } catch (error) {
                                json(response, 400, { ok: false, error: String(error.message || error) });
                                return;
                            }
                        }
                        if (!manifest || !manifest.id) { json(response, 400, { ok: false, error: '清单缺少 id' }); return; }
                        if (!/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(String(manifest.id))) {
                            json(response, 400, { ok: false, error: 'id 只能包含字母、数字、点、下划线和短横线' });
                            return;
                        }
                        if (!manifest.name) { json(response, 400, { ok: false, error: '清单缺少名称' }); return; }
                        if (!manifest.capability || !manifest.capability.cap) { json(response, 400, { ok: false, error: '清单缺少能力标识' }); return; }
                        const dir = join(pluginRoot(), String(manifest.id));
                        mkdirSync(dir, { recursive: true });
                        writeFileSync(join(dir, 'aipi-plugin.json'), JSON.stringify(manifest, null, 2), 'utf8');
                        json(response, 200, { ok: true, installed: toCatalogEntry(manifest, 'installed') });
                    } catch (error) {
                        json(response, 500, { ok: false, error: String(error.message || error) });
                    }
                }, 'aipi-workbench: plugin install');

                // 版本检查：对声明了 npmName 的插件查一次 npm 上的最新版本
                publish(ROUTE_PLUGIN_UPDATES, async (request, response) => {
                    if (request.method !== 'GET') { json(response, 405, { ok: false }); return; }
                    const list = readAll().filter((p) => p.npmName);
                    const out = [];
                    for (const p of list) {
                        try {
                            const ctrl = new AbortController();
                            const timer = setTimeout(() => ctrl.abort(), 4000);
                            const res = await fetch('https://registry.npmjs.org/' + encodeURIComponent(p.npmName) + '/latest', { signal: ctrl.signal });
                            clearTimeout(timer);
                            if (!res.ok) { out.push({ id: p.id, current: p.version, latest: null, outdated: false }); continue; }
                            const meta = await res.json();
                            const latest = String((meta && meta.version) || '');
                            out.push({ id: p.id, current: p.version, latest, outdated: !!latest && latest !== p.version });
                        } catch {
                            out.push({ id: p.id, current: p.version, latest: null, outdated: false });
                        }
                    }
                    json(response, 200, { ok: true, updates: out });
                }, 'aipi-workbench: plugin updates');

                // 本机调试入口：直接像工具一样跑一条命令（给自测脚本用）
                publish(ROUTE_DEV, async (request, response) => {
                    if (request.method !== 'POST') { json(response, 405, { ok: false }); return; }
                    const body = await readBody(request);
                    if (!body || !body.op) { json(response, 400, { ok: false, error: 'op 必填' }); return; }
                    // tool:<name> 直接跑某个工具实现（本机自测，不经过模型）
                    if (body.op.indexOf('tool:') === 0) {
                        const fn = TOOL_IMPL.get(body.op.slice(5));
                        if (!fn) { json(response, 404, { ok: false, error: '没有这个工具' }); return; }
                        try {
                            json(response, 200, { ok: true, data: await fn(body.args || {}) });
                        } catch (error) {
                            json(response, 200, { ok: false, error: String((error && error.message) || error) });
                        }
                        return;
                    }
                    json(response, 200, await enqueue(body.op, body.args || {}));
                }, 'aipi-workbench: agent dev');
            });
        }
    } catch (error) {
        console.warn('aipi-workbench: 注册路由失败', error);
    }

    // ── 工具：给 Agent 用的操作面 ─────────────────────────────────────
    try {
        if (!ctx?.tools || typeof ctx.tools.register !== 'function') return;

        /**
         * 跑一条浏览器命令并统一处理失败：工具里 9 处相同的
         * `if (!r.ok) return pack('X失败：' …)` 收拢到这里。
         * @param op 命令名 @param args 参数 @param label 失败时的中文前缀
         */
        const runCmd = async (op, args, label) => {
            const r = await enqueue(op, args || {});
            if (!r.ok) return { failed: true, out: pack(label + '失败：' + (r.error || '未知错误'), { error: r.error }) };
            return { failed: false, data: r.data || {} };
        };
        // 工具注册统一走 mount：dev 路由靠 TOOL_IMPL 也能调到全部工具，而不只是串口那几个
        const mount = (def) => {
            TOOL_IMPL.set(def.name, def.execute);
            ctx.tools.register(def);
        };

        mount({
            name: 'workbench_state',
            description: '读取小安派工作台当前状态：画布上的主机与插件、每路 UART 占用、逻辑规则、插件目录（可用 id）。'
                + '做任何改动前先读一次，改完再读一次确认。',
            parameters: { type: 'object', properties: {}, additionalProperties: false },
            output: OUTPUT,
            execute: async () => {
                const r = await enqueue('state');
                if (!r.ok) return pack('读取失败：' + (r.error || '未知错误'), { error: r.error });
                const d = r.data || {};
                return pack('工作台：' + (d.nodes || []).length + ' 个节点、' + (d.rules || []).length + ' 条规则', d);
            },
        });

        mount({
            name: 'workbench_add_plugin',
            description: '往画布上放一个硬件插件（按插件目录里的 id）。插件会自动插到主机空闲的 UART；主机已存在时再加主机会被拒绝。',
            parameters: {
                type: 'object',
                properties: {
                    pluginId: { type: 'string', description: '插件 id，来自 workbench_state 的 catalog' },
                    x: { type: 'number', description: '可选：画布坐标 x' },
                    y: { type: 'number', description: '可选：画布坐标 y' },
                },
                required: ['pluginId'],
                additionalProperties: false,
            },
            output: OUTPUT,
            execute: async (args) => {
                const r = await enqueue('add_plugin', args || {});
                if (!r.ok) return pack('添加失败：' + (r.error || '未知错误'), { error: r.error });
                return pack('已添加插件 ' + (args && args.pluginId), r.data || {});
            },
        });

        mount({
            name: 'workbench_remove_plugin',
            description: '从画布移除一个插件（按 uid），它占用的 UART 随之释放。',
            parameters: {
                type: 'object',
                properties: { uid: { type: 'string', description: '节点 uid，来自 workbench_state 的 nodes[].uid' } },
                required: ['uid'],
                additionalProperties: false,
            },
            output: OUTPUT,
            execute: async (args) => {
                const r = await enqueue('remove_plugin', args || {});
                if (!r.ok) return pack('移除失败：' + (r.error || '未知错误'), { error: r.error });
                return pack('已移除节点 ' + (args && args.uid), r.data || {});
            },
        });

        mount({
            name: 'workbench_set_rules',
            description: '整体替换工作台的逻辑规则。每条规则 = 触发通道上某个事件 → 一个或多个执行通道上的动作（可带参数）。'
                + '事件名与动作名必须来自插件目录的能力定义，否则校验会失败。',
            parameters: {
                type: 'object',
                properties: {
                    rules: {
                        type: 'array',
                        description: '规则数组；传空数组即清空规则（退回自动推断的只读视图）',
                        items: {
                            type: 'object',
                            properties: {
                                uart: { type: 'number', description: '触发通道号 1-6' },
                                event: { type: 'string', description: '事件名，如 person_enter' },
                                then: {
                                    type: 'array',
                                    items: {
                                        type: 'object',
                                        properties: {
                                            uart: { type: 'number' },
                                            action: { type: 'string' },
                                            args: { type: 'object' },
                                        },
                                        required: ['uart', 'action'],
                                    },
                                },
                            },
                            required: ['uart', 'event', 'then'],
                        },
                    },
                },
                required: ['rules'],
                additionalProperties: false,
            },
            output: OUTPUT,
            execute: async (args) => {
                const r = await enqueue('set_rules', args || {});
                if (!r.ok) return pack('写入失败：' + (r.error || '未知错误'), { error: r.error });
                return pack('已写入 ' + ((r.data && r.data.count) || 0) + ' 条规则', r.data || {});
            },
        });

        mount({
            name: 'workbench_validate',
            description: '按当前画布与规则跑一遍静态校验：主机是否存在、插件是否都接到通道、规则引用的通道是否存在、以及内置的工程校验项。返回 passed 与 issues 列表。',
            parameters: { type: 'object', properties: {}, additionalProperties: false },
            output: OUTPUT,
            execute: async () => {
                const r = await runCmd('validate', {}, '校验');
                if (r.failed) return r.out;
                const d = r.data;
                const n = (d.issues || []).length;
                return pack((d.passed ? '校验通过' : '校验未通过') + '（' + n + ' 条问题）', d);
                return pack((d.passed ? '校验通过' : '校验未通过') + '（' + n + ' 条问题）', d);
            },
        });

        mount({
            name: 'workbench_compile',
            description: '把当前工作台编译成下发用的 DSL（通道、插件、规则），返回 dsl 与规模摘要。编译不写盘、不下发。',
            parameters: { type: 'object', properties: {}, additionalProperties: false },
            output: OUTPUT,
            execute: async () => {
                const r = await runCmd('compile', {}, '编译');
                if (r.failed) return r.out;
                const s = (r.data && r.data.summary) || {};
                return pack('已编译：' + (s.nodes || 0) + ' 节点 / ' + (s.rules || 0) + ' 规则', r.data);
            },
        });

        mount({
            name: 'workbench_simulate',
            description: '按当前规则跑一次只读仿真，返回按时间排序的执行步骤（谁触发、执行了什么）。不连硬件。',
            parameters: { type: 'object', properties: {}, additionalProperties: false },
            output: OUTPUT,
            execute: async () => {
                const r = await runCmd('simulate', {}, '仿真');
                if (r.failed) return r.out;
                const steps = (r.data && r.data.steps) || [];
                return pack('仿真：' + steps.length + ' 步', { steps });
            },
        });

        mount({
            name: 'workbench_save_project',
            description: '把当前工作台导出成 .aipi 工程文件并写到宿主磁盘。path 省略时写到当前工作目录下 <工程名>.aipi。',
            parameters: {
                type: 'object',
                properties: {
                    path: { type: 'string', description: '目标文件路径（绝对或相对宿主 cwd）' },
                },
                additionalProperties: false,
            },
            output: OUTPUT,
            execute: async (args) => {
                const r = await enqueue('export_state');
                if (!r.ok) return pack('导出失败：' + (r.error || '未知错误'), { error: r.error });
                const project = (r.data && r.data.project) || {};
                const name = (project.meta && project.meta.name) || 'untitled';
                const target = args && args.path ? resolve(args.path) : resolve(process.cwd(), name + '.aipi');
                try {
                    writeFileSync(target, JSON.stringify(project, null, 2), 'utf8');
                } catch (error) {
                    return pack('写盘失败：' + error.message, { path: target });
                }
                return pack('已保存到 ' + target, { path: target });
            },
        });

        mount({
            name: 'workbench_open_project',
            description: '从宿主磁盘读一个 .aipi 工程并载入工作台（替换当前画布与规则）。',
            parameters: {
                type: 'object',
                properties: {
                    path: { type: 'string', description: '工程文件路径（绝对或相对宿主 cwd）' },
                },
                required: ['path'],
                additionalProperties: false,
            },
            output: OUTPUT,
            execute: async (args) => {
                const target = resolve((args && args.path) || '');
                let raw;
                try {
                    raw = JSON.parse(readFileSync(target, 'utf8'));
                } catch (error) {
                    return pack('读取失败：' + error.message, { path: target });
                }
                const r = await enqueue('import_state', { project: raw, name: target });
                if (!r.ok) return pack('载入失败：' + (r.error || '未知错误'), { error: r.error });
                return pack('已载入 ' + target, r.data || {});
            },
        });


        mount({
            name: 'workbench_serial_ports',
            description: '列出宿主上可用的串口（COM 口）。驱动未安装或加载失败时返回明确原因。',
            parameters: { type: 'object', properties: {}, additionalProperties: false },
            output: OUTPUT,
            execute: async () => {
                try {
                    const { SerialPort } = await loadSerial();
                    const list = await SerialPort.list();
                    return pack('串口：' + list.length + ' 个', { ports: list });
                } catch (error) {
                    return pack('串口驱动不可用：' + error.message, { ports: [], error: String(error.message || error) });
                }
            },
        });

        mount({
            name: 'workbench_push',
            description: '编译当前工作台并下发：把 DSL 打成 AIPI 帧写到串口，然后读回一段时间的输出（self-test）。'
                + 'dry=true 或省略 path 时只做打包预览，不打开串口。',
            parameters: {
                type: 'object',
                properties: {
                    path: { type: 'string', description: '串口路径，如 COM5' },
                    baudRate: { type: 'number', description: '波特率，默认 115200' },
                    readMs: { type: 'number', description: '下发后读回时长（毫秒），默认 1500' },
                    dry: { type: 'boolean', description: 'true = 只打包不发送' },
                },
                additionalProperties: false,
            },
            output: OUTPUT,
            execute: async (args) => {
                const a = args || {};
                const r = await enqueue('compile');
                if (!r.ok) return pack('编译失败：' + (r.error || '未知错误'), { error: r.error });
                const dsl = (r.data && r.data.dsl) || {};
                const frame = frameDsl(dsl);
                const hexHead = frame.subarray(0, Math.min(24, frame.length)).toString('hex');
                if (a.dry || !a.path) {
                    return pack('打包完成（未发送）：' + frame.length + ' 字节', {
                        bytes: frame.length,
                        hexHead,
                        rules: (dsl.rules || []).length,
                        channels: (dsl.channels || []).length,
                        checksum: sum16(frame.subarray(10, frame.length - 2)),
                        dry: true,
                    });
                }
                try {
                    const port = await openSerial(a.path, a.baudRate);
                    const readP = readFor(port, a.readMs || 1500);
                    await new Promise((res, rej) => { port.write(frame, (err) => (err ? rej(err) : res())); });
                    await new Promise((res) => port.drain(() => res()));
                    const received = await readP;
                    return pack('已下发 ' + frame.length + ' 字节到 ' + a.path + '，读回 ' + received.length + ' 字符', {
                        path: a.path, bytes: frame.length, hexHead, received: received.slice(0, 2000),
                    });
                } catch (error) {
                    return pack('下发失败：' + error.message, { path: a.path, error: String(error.message || error) });
                }
            },
        });

        mount({
            name: 'workbench_serial_read',
            description: '打开串口并读取指定时长（默认 1000ms）的输出，用来抓 self-test 日志。',
            parameters: {
                type: 'object',
                properties: {
                    path: { type: 'string', description: '串口路径，如 COM5' },
                    baudRate: { type: 'number', description: '波特率，默认 115200' },
                    ms: { type: 'number', description: '读取时长，默认 1000' },
                },
                required: ['path'],
                additionalProperties: false,
            },
            output: OUTPUT,
            execute: async (args) => {
                const a = args || {};
                try {
                    const port = await openSerial(a.path, a.baudRate);
                    const text = await readFor(port, a.ms || 1000);
                    return pack('读回 ' + text.length + ' 字符', { path: a.path, text: text.slice(0, 4000) });
                } catch (error) {
                    return pack('读取失败：' + error.message, { path: a.path, error: String(error.message || error) });
                }
            },
        });

        mount({
            name: 'workbench_serial_close',
            description: '关闭当前打开的串口。',
            parameters: { type: 'object', properties: {}, additionalProperties: false },
            output: OUTPUT,
            execute: async () => {
                if (!serialPort) return pack('没有打开的串口', { closed: false });
                const path = serialPath;
                try { await new Promise((res) => serialPort.close(() => res())); } catch { /* 关掉就行 */ }
                serialPort = null;
                serialPath = '';
                return pack('已关闭 ' + path, { closed: true, path });
            },
        });
    } catch (error) {
        console.warn('aipi-workbench: 注册工具失败', error);
    }
}

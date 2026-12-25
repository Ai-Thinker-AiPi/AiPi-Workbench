'use strict';

/**
 * 小安派工作台 · 独立版本地宿主（不依赖 DSH / Cordis）
 *
 * Electron 主进程在 127.0.0.1 的随机端口上起这个 HTTP 服务：
 *   - 提供 standalone/renderer 的静态文件和 lib/client.js
 *   - 提供工作台自己的插件注册表 API（与旧 DSH 插件里的 /aipi-workbench/plugins* 同形）
 *   - 提供空的 agent 队列（client.js 的轮询会一直拿 []，不报错）
 *
 * 所有可变数据都在 userDataDir 下，绝不读写 %DSH_HOME%。
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const RENDERER_DIR = path.join(__dirname, 'renderer');
const SAFE_ICONS = new Set(['hub', 'radar', 'temp', 'light', 'relay', 'screen', 'servo', 'motor', 'voice']);
const safeIcon = (value) => (typeof value === 'string' && SAFE_ICONS.has(value) ? value : 'relay');

function safeFields(list) {
    if (!Array.isArray(list)) return undefined;
    const out = [];
    list.slice(0, 16).forEach((f) => {
        if (!f || typeof f !== 'object') return;
        const cap = Number(f.cap); const arg = Number(f.arg);
        if (!Number.isInteger(cap) || !Number.isInteger(arg)) return;
        const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
        out.push({
            cap, arg, label: str(f.label, 40), unit: str(f.unit, 16),
            scale: Number.isFinite(Number(f.scale)) ? Number(f.scale) : 1,
            precision: Number.isInteger(Number(f.precision)) ? Number(f.precision) : 0,
            bool: !!f.bool,
        });
    });
    return out.length ? out : undefined;
}

function toCatalogEntry(m, source) {
    const cap = (m.capability || {});
    const events = Array.isArray(cap.events) ? cap.events.filter((x) => typeof x === 'string') : [];
    const params = Array.isArray(cap.params) ? cap.params.filter((x) => typeof x === 'string') : [];
    return {
        id: String(m.id || ''),
        name: String(m.name || m.id || ''),
        nameEn: String(m.nameEn || m.name || m.id || ''),
        cat: String(m.category || '其它'),
        catEn: String(m.categoryEn || m.category || 'Other'),
        icon: safeIcon(m.icon),
        iconSvg: typeof m.iconSvg === 'string' ? m.iconSvg : null,
        cap: String(cap.cap || ''),
        capType: String(cap.type || 'sensor'),
        io: { out: events, in: params },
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
        local: m.local === true,
        source,
        ...(safeFields(m.fields) ? { fields: safeFields(m.fields) } : {}),
        ...(Number.isInteger(Number(m.ddcpPluginId)) && Number(m.ddcpPluginId) > 0 ? { ddcpPluginId: Number(m.ddcpPluginId) } : {}),
    };
}

/** 从外部来源取插件清单；只取/解析 JSON，不执行任何远端代码。 */
async function fetchManifestFromSource(source) {
    const src = String(source || '').trim();
    if (!src) throw new Error('来源为空');

    const isLocal = /^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(src);
    if (isLocal) {
        const target = /aipi-plugin\.json$/i.test(src) ? src : path.join(src, 'aipi-plugin.json');
        if (!fs.existsSync(target)) throw new Error('本地目录里没有 aipi-plugin.json：' + target);
        const manifest = JSON.parse(fs.readFileSync(target, 'utf8'));
        if (!manifest || !manifest.id) throw new Error('清单缺少 id');
        manifest.installedFrom = target;
        return { manifest, url: target };
    }

    const urls = [];
    const ghFile = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i.exec(src);
    const ghRepo = /^https?:\/\/github\.com\/([^/]+)\/([^/#?]+?)(?:\.git)?\/?$/i.exec(src);
    if (ghFile) {
        urls.push('https://raw.githubusercontent.com/' + ghFile[1] + '/' + ghFile[2] + '/' + ghFile[3] + '/' + ghFile[4]);
    } else if (ghRepo) {
        urls.push('https://raw.githubusercontent.com/' + ghRepo[1] + '/' + ghRepo[2] + '/main/aipi-plugin.json');
        urls.push('https://raw.githubusercontent.com/' + ghRepo[1] + '/' + ghRepo[2] + '/master/aipi-plugin.json');
    } else if (/^https?:\/\//i.test(src) || /^data:/i.test(src)) {
        urls.push(src);
    } else if (/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(\/[\w.-]+)?$/i.test(src)) {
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

function sendJson(res, status, body) {
    res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
    });
    res.end(JSON.stringify(body));
}

function readJsonBody(req) {
    return new Promise((resolve) => {
        const chunks = [];
        let size = 0;
        let done = false;
        const finish = (value) => { if (!done) { done = true; resolve(value); } };
        req.on('data', (chunk) => {
            chunks.push(chunk);
            size += chunk.length;
            if (size > 1 << 20) { finish(null); req.destroy(); }
        });
        req.on('end', () => {
            try { finish(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { finish(null); }
        });
        req.on('error', () => finish(null));
    });
}

const RESERVED_WIN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

function isValidPluginId(id) {
    return typeof id === 'string'
        && /^[a-z0-9][a-z0-9._-]{1,63}$/i.test(id)
        && !id.endsWith('.')
        && !RESERVED_WIN.test(id);
}

function stringList(value, field) {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error(field + ' 必须是字符串数组');
    if (value.length > 64) throw new Error(field + ' 最多 64 项');
    const out = [];
    for (const item of value) {
        if (typeof item !== 'string' || !item.trim() || item.length > 80) throw new Error(field + ' 的元素必须是非空字符串（≤80 字符）');
        out.push(item.trim());
    }
    return out;
}

/** 规范化清单：只保留已知的纯数据字段，避免任意对象进入 UI 渲染/状态。 */
function normalizeManifest(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('清单不是对象');
    const id = typeof input.id === 'string' ? input.id.trim().toLowerCase() : '';
    if (!isValidPluginId(id)) throw new Error('id 只能包含字母、数字、点、下划线和短横线，且不能是 Windows 保留名或以点结尾');
    const name = typeof input.name === 'string' ? input.name.trim().slice(0, 80) : '';
    if (!name) throw new Error('清单缺少名称');
    const capability = input.capability;
    if (!capability || typeof capability !== 'object' || Array.isArray(capability)) throw new Error('清单缺少 capability');
    const cap = typeof capability.cap === 'string' ? capability.cap.trim().slice(0, 120) : '';
    if (!cap) throw new Error('清单缺少能力标识');
    const type = ['sensor', 'actuator', 'interaction', 'host', 'compute'].includes(capability.type) ? capability.type : 'sensor';
    const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
    const out = {
        id,
        name,
        nameEn: text(input.nameEn, 80) || name,
        version: text(input.version, 32) || '0.0.0',
        category: text(input.category, 40) || '其它',
        categoryEn: text(input.categoryEn, 40),
        icon: safeIcon(text(input.icon, 32)),
        description: text(input.description, 1000),
        descriptionEn: text(input.descriptionEn, 1000),
        author: text(input.author, 80),
        authorEn: text(input.authorEn, 80),
        price: text(input.price, 40),
        model: text(input.model, 80),
        iface: text(input.iface, 120),
        homepage: text(input.homepage, 300),
        npmName: text(input.npmName, 120),
        installedFrom: text(input.installedFrom, 500),
        capability: {
            cap,
            type,
            events: stringList(capability.events, 'capability.events'),
            params: stringList(capability.params, 'capability.params'),
        },
    };
    if (typeof input.iconSvg === 'string' && input.iconSvg.length <= 20000) out.iconSvg = input.iconSvg;
    if (typeof input.uarts === 'number' && Number.isFinite(input.uarts)) out.uarts = Math.max(1, Math.min(6, Math.floor(input.uarts)));
    const fields = safeFields(input.fields);
    if (fields) out.fields = fields;
    if (Number.isInteger(Number(input.ddcpPluginId)) && Number(input.ddcpPluginId) > 0) out.ddcpPluginId = Number(input.ddcpPluginId);
    return out;
}

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml; charset=utf-8',
    '.png': 'image/png',
    '.json': 'application/json; charset=utf-8',
    '.woff2': 'font/woff2',
};

function createStandaloneServer({ rootDir, userDataDir }) {
    const builtinFile = path.join(rootDir, 'assets', 'plugins', 'builtin.json');
    const pluginDir = path.join(userDataDir, 'plugins');
    const token = crypto.randomBytes(24).toString('hex');

    const readBuiltin = () => {
        try {
            const raw = JSON.parse(fs.readFileSync(builtinFile, 'utf8'));
            return (Array.isArray(raw) ? raw : []).map((m) => toCatalogEntry(m, 'builtin'));
        } catch { return []; }
    };
    const readInstalled = () => {
        if (!fs.existsSync(pluginDir)) return [];
        const out = [];
        for (const name of fs.readdirSync(pluginDir)) {
            const file = path.join(pluginDir, name, 'aipi-plugin.json');
            if (!fs.existsSync(file)) continue;
            try {
                const m = JSON.parse(fs.readFileSync(file, 'utf8'));
                const normalized = normalizeManifest(m);
                const entry = toCatalogEntry(normalized, 'installed');
                if (entry.id && !builtinIds().has(entry.id)) out.push(entry);
            } catch { /* 单个坏清单不影响其它插件 */ }
        }
        return out;
    };
    const readAll = () => {
        const byId = new Map();
        for (const e of readBuiltin()) byId.set(e.id, e);
        for (const e of readInstalled()) { if (!byId.has(e.id)) byId.set(e.id, e); }
        return [...byId.values()];
    };
    const builtinIds = () => new Set(readBuiltin().map((p) => p.id));

    async function handleInstall(req, res) {
        const body = await readJsonBody(req);
        if (!body) { sendJson(res, 400, { ok: false, error: '请求体不是合法 JSON' }); return; }
        try {
            if (body.remove) {
                const id = String(body.remove).toLowerCase();
                if (builtinIds().has(id)) { sendJson(res, 400, { ok: false, error: '内置插件不能删除' }); return; }
                if (!isValidPluginId(id)) { sendJson(res, 400, { ok: false, error: '插件 id 不合法' }); return; }
                const target = path.join(pluginDir, id);
                if (!fs.existsSync(target)) { sendJson(res, 404, { ok: false, error: '没有这个插件' }); return; }
                fs.rmSync(target, { recursive: true, force: true });
                sendJson(res, 200, { ok: true, removed: id });
                return;
            }
            let manifest = body.manifest;
            if (!manifest && body.source) {
                try {
                    const got = await fetchManifestFromSource(body.source);
                    manifest = got.manifest;
                } catch (error) {
                    sendJson(res, 400, { ok: false, error: String(error.message || error) });
                    return;
                }
            }
            if (!manifest || !manifest.id) { sendJson(res, 400, { ok: false, error: '清单缺少 id' }); return; }
            let normalized;
            try { normalized = normalizeManifest(manifest); } catch (error) {
                sendJson(res, 400, { ok: false, error: String(error.message || error) });
                return;
            }
            if (builtinIds().has(normalized.id)) {
                sendJson(res, 400, { ok: false, error: '内置插件 id 不可覆盖；请使用不同的 id' });
                return;
            }
            const dir = path.join(pluginDir, normalized.id);
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, 'aipi-plugin.json'), JSON.stringify(normalized, null, 2), 'utf8');
            sendJson(res, 200, { ok: true, installed: toCatalogEntry(normalized, 'installed') });
        } catch (error) {
            sendJson(res, 500, { ok: false, error: String(error && error.message || error) });
        }
    }

    async function queryUpdates(res) {
        const list = readAll().filter((p) => p.npmName);
        const out = [];
        for (const p of list) {
            try {
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 4000);
                const r = await fetch('https://registry.npmjs.org/' + encodeURIComponent(p.npmName) + '/latest', { signal: ctrl.signal });
                clearTimeout(timer);
                if (!r.ok) { out.push({ id: p.id, current: p.version, latest: null, outdated: false }); continue; }
                const meta = await r.json();
                const latest = String((meta && meta.version) || '');
                out.push({ id: p.id, current: p.version, latest, outdated: !!latest && latest !== p.version });
            } catch {
                out.push({ id: p.id, current: p.version, latest: null, outdated: false });
            }
        }
        sendJson(res, 200, { ok: true, updates: out });
    }

    function serveFile(res, filePath, req) {
        let stat;
        try { stat = fs.statSync(filePath); } catch { stat = null; }
        if (!stat || !stat.isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('not found'); return; }
        res.writeHead(200, {
            'content-type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
        });
        if (req.method === 'HEAD') { res.end(); return; }
        const stream = fs.createReadStream(filePath);
        stream.on('error', () => { try { if (!res.headersSent) res.writeHead(500); res.end(); } catch { /* ignore */ } });
        stream.pipe(res);
    }

    const server = http.createServer(async (req, res) => {
        try {
            const url = new URL(req.url, 'http://127.0.0.1');
            const p = url.pathname;
            const localHost = '127.0.0.1:' + req.socket.localPort;
            if (String(req.headers.host || '') !== localHost) {
                res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }); res.end('forbidden host'); return;
            }
            const cookie = String(req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith('aipi_session='));
            const validSession = !!cookie && cookie.slice('aipi_session='.length) === token;

            if (p === '/' || p === '/index.html') {
                if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
                if (url.searchParams.get('token') === token) {
                    res.setHeader('set-cookie', 'aipi_session=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400');
                } else if (!validSession) {
                    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
                    res.end('请通过小安派工作台应用打开');
                    return;
                }
                serveFile(res, path.join(RENDERER_DIR, 'index.html'), req);
                return;
            }
            if (!validSession) {
                if (p.startsWith('/aipi-workbench/')) sendJson(res, 401, { ok: false, error: 'unauthorized' });
                else { res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }); res.end('forbidden'); }
                return;
            }
            if (p.startsWith('/aipi-workbench/') && req.method !== 'GET' && req.method !== 'HEAD') {
                if (String(req.headers.origin || '') !== 'http://' + localHost) {
                    sendJson(res, 403, { ok: false, error: 'forbidden origin' }); return;
                }
                if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
                    sendJson(res, 415, { ok: false, error: 'content-type must be application/json' }); return;
                }
            }
            if (p === '/lib/client.js') {
                if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
                serveFile(res, path.join(rootDir, 'lib', 'client.js'), req);
                return;
            }
            if (p === '/icon.svg') {
                serveFile(res, path.join(rootDir, 'icon.svg'), req);
                return;
            }
            if (p.startsWith('/renderer/')) {
                if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
                const rel = decodeURIComponent(p.slice('/renderer/'.length));
                const target = path.resolve(RENDERER_DIR, rel);
                if (target !== RENDERER_DIR && !target.startsWith(RENDERER_DIR + path.sep)) { res.writeHead(403); res.end('forbidden'); return; }
                serveFile(res, target, req);
                return;
            }

            if (p === '/aipi-workbench/plugins') {
                if (req.method !== 'GET') { sendJson(res, 405, { ok: false, error: 'method not allowed' }); return; }
                sendJson(res, 200, { ok: true, plugins: readAll(), dir: pluginDir });
                return;
            }
            if (p === '/aipi-workbench/plugins/install') {
                if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method not allowed' }); return; }
                await handleInstall(req, res);
                return;
            }
            if (p === '/aipi-workbench/plugins/updates') {
                if (req.method !== 'GET') { sendJson(res, 405, { ok: false, error: 'method not allowed' }); return; }
                await queryUpdates(res);
                return;
            }
            if (p === '/aipi-workbench/agent/poll') {
                if (req.method !== 'GET') { sendJson(res, 405, { ok: false, error: 'method not allowed' }); return; }
                // 独立版 S1 还没有连接 Agent/CLI；客户端会一直拿 []，无报错。
                sendJson(res, 200, []);
                return;
            }
            if (p === '/aipi-workbench/agent/result') {
                if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method not allowed' }); return; }
                await readJsonBody(req);
                sendJson(res, 200, { ok: true });
                return;
            }

            sendJson(res, 404, { ok: false, error: 'not found' });
        } catch (error) {
            try { sendJson(res, 500, { ok: false, error: String(error && error.message || error) }); } catch { /* response already sent */ }
        }
    });

    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            const port = typeof addr === 'object' && addr ? addr.port : 0;
            resolve({
                port,
                url: 'http://127.0.0.1:' + port + '/',
                token,
                close: () => new Promise((done) => { try { server.close(() => done()); } catch { done(); } }),
                _server: server,
            });
        });
    });
}

module.exports = { createStandaloneServer, toCatalogEntry };

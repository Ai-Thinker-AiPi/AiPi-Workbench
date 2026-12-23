'use strict';

/**
 * S4 packaged-win32 acceptance: launches the built portable EXE
 * (standalone/dist/AiPi-Workbench-win32-x64/AiPi-Workbench.exe) against a seeded isolated userData,
 * verifies it runs outside the dev entrypoint (resources/app), opens a project through the recent list,
 * updates it through the authorized session path (no test hooks in packaged build), uses mock AI chat,
 * and confirms test hooks are disabled. Run: node s4-test.cjs (after node build-dist.cjs).
 */
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');

const APP_DIR = __dirname;
const REPO_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(APP_DIR, 'dist');
const OUT = path.join(DIST_DIR, 'AiPi-Workbench-win32-x64');
const EXE = path.join(OUT, 'AiPi-Workbench.exe');
const SHOT = path.join(REPO_DIR, 'docs', 'standalone-electron', 'screenshots', 's4-packaged.png');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const check = (name, ok, detail = '') => { checks.push({ name, ok: !!ok, detail: String(detail) }); };
function countTree(dir) {
    let files = 0; let bytes = 0;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { const c = countTree(p); files += c.files; bytes += c.bytes; }
        else if (e.isFile()) { files += 1; bytes += fs.statSync(p).size; }
    }
    return { files, bytes };
}

async function freePort() {
    return new Promise((resolve, reject) => {
        const s = net.createServer(); s.on('error', reject);
        s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    });
}
function cleanEnv(extra) {
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
        if (/^DSH_/i.test(k) || k === 'ELECTRON_RUN_AS_NODE' || k === 'AIPI_WORKBENCH_USER_DATA') continue;
        env[k] = v;
    }
    return { ...env, ...extra };
}
async function waitUntil(fn, timeout = 6000, interval = 150) {
    const end = Date.now() + timeout;
    while (Date.now() < end) { try { if (await fn()) return true; } catch { /* retry */ } await sleep(interval); }
    return false;
}

async function launchPackaged(userData, extraEnv = {}) {
    const port = await freePort();
    const child = spawn(EXE, ['--no-sandbox', '--remote-debugging-port=' + port], {
        cwd: OUT, env: cleanEnv({ AIPI_WORKBENCH_USER_DATA: userData, ...extraEnv }), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false,
    });
    let out = ''; let err = '';
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.stderr.on('data', (d) => { err += d.toString(); });
    let version = null;
    for (let i = 0; i < 120 && !version; i += 1) {
        if (child.exitCode !== null) break;
        try { version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch { await sleep(250); }
    }
    if (!version) throw new Error('打包应用 CDP 未就绪: exit=' + child.exitCode + ' out=' + out.slice(-500) + ' err=' + err.slice(-600));
    let page = null;
    for (let i = 0; i < 60 && !page; i += 1) {
        try { page = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((t) => t.type === 'page'); } catch { /* retry */ }
        if (!page) await sleep(250);
    }
    if (!page) throw new Error('打包应用 page target 未出现');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    let seq = 0; const pending = new Map(); const consoleErrors = []; const exceptions = [];
    ws.addEventListener('message', (event) => {
        const m = JSON.parse(event.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push((m.params.args || []).map((a) => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ').slice(0, 500));
        if (m.method === 'Runtime.exceptionThrown') exceptions.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 600));
    });
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
    const send = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.result?.exceptionDetails) throw new Error('page eval: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
        return r.result?.result?.value;
    };
    await send('Runtime.enable');
    let ready = false;
    for (let i = 0; i < 100 && !ready; i += 1) { await sleep(250); try { ready = await ev('!!document.querySelector(".aipi-wb")'); } catch { ready = false; } }
    if (!ready) throw new Error('打包应用工作台 UI 未渲染: out=' + out.slice(-400) + ' err=' + err.slice(-400));
    return { child, ws, send, ev, consoleErrors, exceptions, getOut: () => out, getErr: () => err };
}

function killApp(app) {
    try { app.ws.close(); } catch { /* ignore */ }
    if (app.child && app.child.exitCode === null) spawnSync('taskkill', ['/PID', String(app.child.pid), '/T', '/F'], { stdio: 'ignore' });
}

(async () => {
    let app = null; let mock = null;
    const userData = fs.mkdtempSync(path.join(__dirname, '.smoke-s4-'));
    try {
        check('打包产物存在（AiPi-Workbench.exe）', fs.existsSync(EXE), EXE);
        const infoFile = path.join(DIST_DIR, 'BUILD-INFO.json');
        const buildInfo = JSON.parse(fs.readFileSync(infoFile, 'utf8'));
        check('BUILD-INFO 记录 Electron 44.11.5 / Product', buildInfo.electron === '44.11.5' && buildInfo.product === 'AiPi Workbench', JSON.stringify({ electron: buildInfo.electron, version: buildInfo.version, files: buildInfo.totalFiles, bytes: buildInfo.totalBytes }));
        const counted = countTree(OUT);
        check('BUILD-INFO totalFiles/totalBytes 等于产物实际总数（含元数据）', counted.files === buildInfo.totalFiles && counted.bytes === buildInfo.totalBytes, JSON.stringify(counted));
        const actualHash = crypto.createHash('sha256').update(fs.readFileSync(EXE)).digest('hex').toUpperCase();
        check('可执行文件 SHA-256 与 BUILD-INFO 一致', actualHash === buildInfo.executableSha256, actualHash);
        check('产物使用 resources/app（不再有 default_app.asar）', fs.existsSync(path.join(OUT, 'resources', 'app', 'standalone', 'main.cjs')) && !fs.existsSync(path.join(OUT, 'resources', 'default_app.asar')));
        const pkg = JSON.parse(fs.readFileSync(path.join(OUT, 'resources', 'app', 'package.json'), 'utf8'));
        check('resources/app/package.json main 指向 standalone/main.cjs', pkg.main === 'standalone/main.cjs');
        check('打包资源包含 lib/client.js、assets、icon', fs.existsSync(path.join(OUT, 'resources', 'app', 'lib', 'client.js')) && fs.existsSync(path.join(OUT, 'resources', 'app', 'assets', 'plugins', 'builtin.json')) && fs.existsSync(path.join(OUT, 'resources', 'app', 'icon.svg')));
        check('打包产物没有打包 node_modules（不依赖开发依赖）', !fs.existsSync(path.join(OUT, 'resources', 'app', 'node_modules')));
        const launcherPath = path.join(OUT, '启动小安派工作台.cmd');
        const launcherText = fs.existsSync(launcherPath) ? fs.readFileSync(launcherPath, 'utf8') : '';
        check('随产物提供带 --no-sandbox 的双击启动器（%~dp0 处理中文路径）', fs.existsSync(launcherPath) && /AiPi-Workbench\.exe"\s+--no-sandbox/.test(launcherText) && launcherText.includes('%~dp0'));

        // Seed project + session + recent (simulates a previous save; no TEST_HOOKS needed in packaged build).
        const recentPath = path.join(userData, 'recent.aipi');
        const project = {
            format: 'aipi-workbench-project', version: 1, meta: { name: 'recent' },
            host: { id: 'aipi-hub', uarts: 6 },
            nodes: [
                { uid: 'n1', pluginId: 'aipi-hub', x: 260, y: 120, rot: 0, uart: null, side: 'right' },
                { uid: 'n2', pluginId: 'axk-temp', x: 420, y: 120, rot: 0, uart: 1, side: 'right' },
            ],
            view: { mode: 'preview', leftWidth: 250, chatWidth: 340 },
            logic: { rules: [] }, device: { connected: false },
        };
        fs.writeFileSync(recentPath, JSON.stringify(project, null, 2), 'utf8');
        fs.writeFileSync(path.join(userData, 'session.json'), JSON.stringify({ path: recentPath, name: 'recent.aipi', fingerprint: null }, null, 2), 'utf8');
        fs.writeFileSync(path.join(userData, 'recent-files.json'), JSON.stringify([{ path: recentPath, name: 'recent.aipi' }], null, 2), 'utf8');
        const dshSentinel = path.join(userData, 'dsh-sentinel');
        const unusedTestSavePath = path.join(userData, 'should-not-use-test-save.aipi');

        app = await launchPackaged(userData, { DSH_HOME: dshSentinel, AIPI_WORKBENCH_TEST_SAVE_PATH: unusedTestSavePath });
        await sleep(700);
        check('打包应用启动并渲染 .aipi-wb', (await app.ev('document.querySelectorAll(".aipi-wb").length')) === 1);
        check('打包应用 page URL 是本地随机端口', /^http:\/\/127\.0\.0\.1:\d+\//.test(await app.ev('location.href')));
        const info = JSON.parse(await app.ev('window.aipiDesktop.getInfo().then(x=>JSON.stringify(x))'));
        check('getInfo：standalone=true，rootDir 在打包 resources/app 内', info.standalone === true && info.userDataDir === userData && /resources[\\/]app$/i.test(info.rootDir), JSON.stringify({ rootDir: info.rootDir, electron: info.electron }));
        const w2ports = JSON.parse(await app.ev('window.aipiDesktop.w2.listPorts().then(x=>JSON.stringify(x))'));
        check('打包应用 W2 串口枚举可用（serialport 已打包）', w2ports.ok === true && Array.isArray(w2ports.ports), JSON.stringify(w2ports).slice(0, 180));
        check('打包 UI：9 插件卡片 + Hub 内置 RGB 能力', (await app.ev('document.querySelectorAll(".aipi-card").length')) === 9);
        check('打包应用启动日志是 standalone host 且没有 DSH 路径', /\[aipi-workbench\] standalone host:/.test(app.getOut()) && !/DSH_HOME|\.dsh\\profiles|@deepseek-ai/.test(app.getOut()));
        check('DSH 哨兵目录未被创建（不读写 DSH）', !fs.existsSync(dshSentinel));
        const noHook = JSON.parse(await app.ev('window.aipiDesktop.closeWindow().then(x=>JSON.stringify(x))'));
        check('打包构建禁用了测试钩子 closeWindow（ok:false）', noHook.ok === false, JSON.stringify(noHook));
        const evilPath = path.join(userData, 'unauthorized.aipi');
        const unauth = JSON.parse(await app.ev(`window.aipiDesktop.saveProjectText({text:'x', path:${JSON.stringify(evilPath)}, suggestedName:'x'}).then(x=>JSON.stringify(x))`));
        check('打包构建未授权 path 被拒且不写文件', unauth.ok === false && !fs.existsSync(evilPath), JSON.stringify(unauth).slice(0, 160));

        // Session fallback loaded the seeded project (draft missing, session has text) → 2 nodes clean.
        check('打包应用启动通过 session 回退载入 recent.aipi（2 节点）', await waitUntil(async () => (await app.ev('document.querySelectorAll(".aipi-node").length')) === 2, 6000), await app.ev('document.querySelectorAll(".aipi-node").length'));
        check('载入后工程名 recent、无 dirty 且显示保存路径', (await app.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""')).trim() === 'recent' && (await app.ev('(document.querySelector(".aipi-saved-path")||{}).innerText || ""')).includes('recent.aipi'));

        // recent dropdown → switch to add a plugin → use recent list to reload → then save to authorized path without dialog
        const clickButton = (scope, text) => app.ev(`(() => { const root=document.querySelector(${JSON.stringify(scope)})||document; const b=[...root.querySelectorAll('button,a')].find(x=>(x.innerText||'').trim()===${JSON.stringify(text)} && x.getBoundingClientRect().width>0); if(!b) return false; b.click(); return true; })()`);
        await waitUntil(() => app.ev('!!document.querySelector("select.aipi-recent")'), 4000);
        await app.ev(`(() => { const c=[...document.querySelectorAll('.aipi-card')].find(x=>x.innerText.includes('灯 / 继电器')); if(!c) return false; c.click(); return true; })()`);
        await sleep(300); await clickButton('body', '放到画布'); await sleep(400);
        check('打包应用可把插件放到画布（2→3 节点）', (await app.ev('document.querySelectorAll(".aipi-node").length')) === 3);
        const pickRecent = await app.ev(`(() => { const s=document.querySelector('select.aipi-recent'); if(!s) return false; const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s, ${JSON.stringify(recentPath)}); s.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
        check('打包应用可从最近文件下拉重新打开 recent.aipi（3→2 节点）', pickRecent && await waitUntil(async () => (await app.ev('document.querySelectorAll(".aipi-node").length')) === 2, 5000), await app.ev('document.querySelectorAll(".aipi-node").length'));
        await app.ev(`(() => { const c=[...document.querySelectorAll('.aipi-card')].find(x=>x.innerText.includes('灯 / 继电器')); if(!c) return false; c.click(); return true; })()`);
        await sleep(300); await clickButton('body', '放到画布'); await sleep(400);
        check('再次到 3 节点并点击保存（走 session 授权路径）', (await app.ev('document.querySelectorAll(".aipi-node").length')) === 3 && await clickButton('.aipi-tool', '保存'));
        check('打包应用保存覆盖 recent.aipi 为 3 节点（无原生对话框）', await waitUntil(() => { try { const p=JSON.parse(fs.readFileSync(recentPath,'utf8')); return p.nodes.length === 3 && p.nodes.some((n)=>n.pluginId === 'axk-light'); } catch { return false; } }, 5000));

        // mock provider for packaged chat
        const mockServer = http.createServer((req, res) => {
            if (req.method !== 'POST' || !/\/chat\/completions$/.test(req.url)) { res.writeHead(404); res.end('no'); return; }
            let b = ''; req.on('data', (c) => { b += c; });
            req.on('end', () => {
                let j = {}; try { j = JSON.parse(b); } catch { /* ignore */ }
                const msgs = Array.isArray(j.messages) ? j.messages : [];
                const last = msgs.length ? msgs[msgs.length - 1].content : '';
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ model: j.model, choices: [{ message: { role: 'assistant', content: 'packaged mock reply: ' + last } }] }));
            });
        });
        await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
        mock = { server: mockServer, port: mockServer.address().port };
        const mockBase = 'http://127.0.0.1:' + mock.port + '/v1';
        const setv = JSON.parse(await app.ev(`window.aipiDesktop.chat.saveSettings({baseUrl:${JSON.stringify(mockBase)},model:'packaged-mock',apiKey:'packaged-test-key'}).then(x=>JSON.stringify(x))`));
        check('打包应用可保存 provider 设置（userData）', setv.ok === true);
        await app.ev(`(() => { const el=document.querySelector('.sa-chat-textarea'); const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set; set.call(el,'打包聊天测试'); el.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
        await app.ev(`(() => { const b=[...document.querySelectorAll('.sa-chat-compose button')].find(x=>(x.innerText||'').trim()==='发送'); if(!b) return false; b.click(); return true; })()`);
        check('打包应用独立聊天经主进程收到 mock 回复', await waitUntil(async () => (await app.ev('(document.querySelector(".sa-chat-msg.assistant .sa-chat-bubble")||{}).innerText || ""')).includes('packaged mock reply: 打包聊天测试'), 6000), await app.ev('(document.querySelectorAll(".sa-chat-msg.assistant .sa-chat-bubble")[0]||{}).innerText || ""'));
        check('打包聊天历史写入 userData/chat-state.json', await waitUntil(() => { try { const st=JSON.parse(fs.readFileSync(path.join(userData,'chat-state.json'),'utf8')); return st.sessions && st.sessions[0].messages.length === 2; } catch { return false; } }, 4000));
        check('打包应用 console error / 未捕获异常为空', app.consoleErrors.length === 0 && app.exceptions.length === 0, app.consoleErrors.concat(app.exceptions).join(' | ').slice(0, 500));
        check('打包态忽略 AIPI_WORKBENCH_TEST_SAVE_PATH（测试钩子未生效）', !fs.existsSync(unusedTestSavePath));

        const shot = await app.send('Page.captureScreenshot', { format: 'png' });
        fs.mkdirSync(path.dirname(SHOT), { recursive: true });
        fs.writeFileSync(SHOT, Buffer.from(shot.result.data, 'base64'));
        check('打包应用截图保存', fs.existsSync(SHOT) && fs.statSync(SHOT).size > 1000, SHOT);
    } catch (e) {
        check('s4 打包测试执行异常', false, e && e.stack ? e.stack.slice(0, 1500) : String(e));
    } finally {
        try { if (app) killApp(app); } catch { /* ignore */ }
        try { if (mock) await new Promise((r) => mock.server.close(() => r())); } catch { /* ignore */ }
        await sleep(500);
        const failed = checks.filter((c) => !c.ok);
        for (const c of checks) console.log((c.ok ? 'PASS ' : 'FAIL ') + c.name + (c.detail ? ' :: ' + c.detail : ''));
        console.log('SUMMARY ' + JSON.stringify({ total: checks.length, failed: failed.length, screenshot: fs.existsSync(SHOT) ? SHOT : null, userData }));
        try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 3 }); } catch { /* leave */ }
        process.exit(failed.length === 0 ? 0 : 1);
    }
})();

'use strict';

/**
 * S2 acceptance smoke: native .aipi save/open through Electron IPC, cross-restart autosave draft
 * (userData/autosave.aipi instead of random-port localStorage), window state file, single instance,
 * plugin manifest hardening and local HTTP request hardening.
 *
 * Run: node s2-test.cjs   (the test launcher needs --no-sandbox in this agent sandbox; product code does not)
 */
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const { spawn, spawnSync } = require('node:child_process');

const APP_DIR = __dirname;
const REPO_DIR = path.resolve(__dirname, '..');
const SHOT = path.join(REPO_DIR, 'docs', 'standalone-electron', 'screenshots', 's2-save-open.png');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const check = (name, ok, detail = '') => { checks.push({ name, ok: !!ok, detail: String(detail) }); };

async function freePort() {
    return new Promise((resolve, reject) => {
        const s = net.createServer();
        s.on('error', reject);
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

async function httpJson(url, options) {
    try {
        const r = await fetch(url, options);
        const text = await r.text();
        let json = null; try { json = JSON.parse(text); } catch { /* text */ }
        return { status: r.status, json, text };
    } catch (e) { return { status: 0, json: null, text: String(e.message || e) }; }
}

function rawHttp(port, path, headers) {
    return new Promise((resolve) => {
        const req = http.request({ host: '127.0.0.1', port, path, method: 'GET', headers }, (res) => {
            let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, text: b }));
        });
        req.on('error', (e) => resolve({ status: 0, text: String(e.message || e) }));
        req.end();
    });
}

async function launchApp(userData, extraEnv) {
    const port = await freePort();
    const electronPath = require('electron');
    const env = cleanEnv({
        AIPI_WORKBENCH_USER_DATA: userData,
        ...extraEnv,
    });
    const child = spawn(electronPath, ['--no-sandbox', '--remote-debugging-port=' + port, '.'], {
        cwd: APP_DIR, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false,
    });
    let out = ''; let err = '';
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.stderr.on('data', (d) => { err += d.toString(); });

    let version = null;
    for (let i = 0; i < 100 && !version; i += 1) {
        if (child.exitCode !== null) break;
        try { version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch { await sleep(250); }
    }
    if (!version) throw new Error('Electron CDP 未就绪: out=' + out.slice(-300) + ' err=' + err.slice(-500));
    let page = null;
    for (let i = 0; i < 60 && !page; i += 1) {
        try { page = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((t) => t.type === 'page'); } catch { /* retry */ }
        if (!page) await sleep(250);
    }
    if (!page) throw new Error('Electron 页面 target 未出现');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    let seq = 0; const pending = new Map();
    const consoleErrors = []; const exceptions = [];
    ws.addEventListener('message', (event) => {
        const m = JSON.parse(event.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push((m.params.args || []).map((a) => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ').slice(0, 400));
        if (m.method === 'Runtime.exceptionThrown') exceptions.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 600));
    });
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
    const send = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.result?.exceptionDetails) throw new Error('page eval: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
        return r.result?.result?.value;
    };
    await send('Runtime.enable'); await send('Network.enable');
    let ready = false;
    for (let i = 0; i < 80 && !ready; i += 1) {
        await sleep(250);
        try { ready = await ev('!!document.querySelector(".aipi-wb")'); } catch { ready = false; }
    }
    if (!ready) throw new Error('工作台 UI 未渲染: out=' + out.slice(-300));
    await sleep(700);
    return { child, port, getOut: () => out, getErr: () => err, ws, send, ev, consoleErrors, exceptions };
}

function killApp(app) {
    try { if (app.ws) app.ws.close(); } catch { /* ignore */ }
    if (app.child && app.child.exitCode === null) {
        if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(app.child.pid), '/T', '/F'], { stdio: 'ignore' });
        else app.child.kill('SIGKILL');
    }
}

async function waitUntil(fn, timeout = 6000, interval = 150) {
    const end = Date.now() + timeout;
    while (Date.now() < end) { try { if (await fn()) return true; } catch { /* retry */ } await sleep(interval); }
    return false;
}

async function measureToolbarLayout(app) {
    return JSON.parse(await app.ev(`JSON.stringify((() => {
        const rect = (sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
        };
        const wrap = rect('.aipi-proj-wrap');
        const path = rect('.aipi-saved-path');
        const name = rect('.aipi-proj-name');
        const right = rect('.aipi-tool-right');
        const overlapW = wrap && path ? Math.max(0, Math.min(wrap.right, path.right) - Math.max(wrap.x, path.x)) : -1;
        const overlapH = wrap && path ? Math.max(0, Math.min(wrap.bottom, path.bottom) - Math.max(wrap.y, path.y)) : -1;
        const overlapRightW = wrap && right ? Math.max(0, Math.min(wrap.right, right.right) - Math.max(wrap.x, right.x)) : -1;
        const overlapRightH = wrap && right ? Math.max(0, Math.min(wrap.bottom, right.bottom) - Math.max(wrap.y, right.y)) : -1;
        return {
            innerWidth, outerWidth, wrap, path, name, right,
            overlapW: +overlapW.toFixed(1), overlapH: +overlapH.toFixed(1),
            overlapArea: overlapW > 0 && overlapH > 0 ? +(overlapW * overlapH).toFixed(1) : 0,
            overlapRightW: +overlapRightW.toFixed(1), overlapRightH: +overlapRightH.toFixed(1),
            overlapRightArea: overlapRightW > 0 && overlapRightH > 0 ? +(overlapRightW * overlapRightH).toFixed(1) : 0,
        };
    })())`));
}

function toolbarLayoutOk(m) {
    return !!(m && m.wrap && m.path && m.name && m.right && m.wrap.w > 0 && m.name.w > 0 && m.path.w > 0 && m.right.w > 0
        && m.overlapArea === 0 && m.overlapRightArea === 0);
}

(async () => {
    const userData = fs.mkdtempSync(path.join(APP_DIR, '.smoke-s2-'));
    const savedFile = path.join(userData, 'roundtrip.aipi');
    const evilPath = path.join(APP_DIR, '.s2-unauthorized-' + process.pid + '.aipi');
    const testEnv = { AIPI_WORKBENCH_TEST_SAVE_PATH: savedFile, AIPI_WORKBENCH_TEST_OPEN_PATH: savedFile };
    let app = null; let app2 = null; let app3 = null;
    const raceApps = [];
    try {
        app = await launchApp(userData, testEnv);
        check('独立应用启动（userData 在隔离目录）', (await app.ev('window.aipiDesktop.getInfo().then(i=>i.userDataDir)')) === userData);

        // --- single instance: second launch with same userData must exit and not create a second window
        const port2 = await freePort();
        const second = spawn(require('electron'), ['--no-sandbox', '--remote-debugging-port=' + port2, '.'], {
            cwd: APP_DIR, env: cleanEnv({ AIPI_WORKBENCH_USER_DATA: userData }), stdio: 'ignore', windowsHide: true,
        });
        const secondExited = await waitUntil(() => second.exitCode !== null, 8000, 250);
        let secondCdp = false;
        try { secondCdp = !!(await (await fetch('http://127.0.0.1:' + port2 + '/json/version')).json()); } catch { secondCdp = false; }
        check('单实例：第二次启动很快退出且不开放第二窗口', secondExited && !secondCdp, `exited=${second.exitCode} cdp=${secondCdp}`);
        if (second.exitCode === null) { try { spawnSync('taskkill', ['/PID', String(second.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* ignore */ } }
        check('单实例：第一个实例仍存活且页面可交互', app.child.exitCode === null && (await app.ev('document.querySelectorAll(".aipi-wb").length')) === 1);

        const nodeCount = () => app.ev('document.querySelectorAll(".aipi-node").length');
        check('初始画布 4 个节点', (await nodeCount()) === 4, await nodeCount());
        await sleep(800); // launchApp 已在 .aipi-wb 出现后等 700ms；再等过 fitChat 布局稳定
        check('全新 userData 首次启动等待布局稳定后不误显示 dirty', !(await app.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""')).includes('•'), await app.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""'));
        // B8: 干净初始草稿（未保存过）关闭后重开必须仍 clean（空 meta.name 与显示名回退不能造成永久 dirty）
        check('初始草稿已由 autosave 防抖写出', await waitUntil(() => fs.existsSync(path.join(userData, 'autosave.aipi')), 3000));
        killApp(app); await sleep(300);
        app = await launchApp(userData, testEnv); await sleep(1000);
        const freshReopenName = await app.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""');
        check('B8 全新工程干净关闭后重开仍不 dirty（未命名草稿恢复）', !freshReopenName.includes('•'), freshReopenName);
        const unauthorized = JSON.parse(await app.ev(`window.aipiDesktop.saveProjectText({text:'EVIL', path:${JSON.stringify(evilPath)}, suggestedName:'x'}).then(x=>JSON.stringify(x))`));
        check('未授权 path 不能绕过保存对话框写任意文件', unauthorized.ok === false && !fs.existsSync(evilPath), JSON.stringify(unauthorized).slice(0, 160));

        // --- Save via toolbar (dialog stub writes savedFile)
        const clickText = (text) => app.ev(`(() => { const b=[...document.querySelectorAll('button,a')].find(x => (x.innerText||'').trim() === ${JSON.stringify(text)} && x.getBoundingClientRect().width > 0); if(!b) return false; b.click(); return true; })()`);
        check('点「保存」成功', await clickText('保存'));
        // 文件存在时异步 writeFile 可能尚未写完；等到内容可解析后再读，避免竞态误报。
        const firstSaveReadable = await waitUntil(() => {
            try {
                const j = JSON.parse(fs.readFileSync(savedFile, 'utf8'));
                return j.format === 'aipi-workbench-project' && Array.isArray(j.nodes) && j.nodes.length === 4;
            } catch { return false; }
        }, 5000);
        check('原生保存桩写出 .aipi 文件', firstSaveReadable, savedFile);
        let saved = null; try { saved = JSON.parse(fs.readFileSync(savedFile, 'utf8')); } catch { /* ignore */ }
        check('保存文件是合法 aipi 工程（4 节点）', !!saved && saved.format === 'aipi-workbench-project' && Array.isArray(saved.nodes) && saved.nodes.length === 4, saved ? `nodes=${saved.nodes.length}` : 'no json');
        check('保存后工程名是文件名而非完整路径', (await app.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""')).includes('roundtrip') && !(await app.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""')).includes('\\'));
        check('首次保存文件内 meta.name 也是 roundtrip（不滞后）', !!saved && saved.meta && saved.meta.name === 'roundtrip', saved && saved.meta && saved.meta.name);
        const cleanAfterSave = await waitUntil(async () => { const t = await app.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""'); return t.includes('roundtrip') && !t.includes('•'); }, 3000);
        check('保存后 dirty 指示清除', cleanAfterSave, await app.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""'));
        const savedPathShown = await app.ev('(document.querySelector(".aipi-saved-path")||{}).innerText || ""');
        check('工具栏显示已保存完整路径', savedPathShown.trim() === savedFile, savedPathShown);
        const recentInfo = JSON.parse(await app.ev('window.aipiDesktop.getRecentFiles().then(x=>JSON.stringify(x))'));
        check('最近文件记录含 roundtrip.aipi', Array.isArray(recentInfo) && recentInfo.some((f) => f.path === savedFile), JSON.stringify(recentInfo).slice(0, 180));
        check('最近文件下拉已出现', await waitUntil(() => app.ev('!!document.querySelector("select.aipi-recent")'), 3000));

        // --- add a plugin via card + 放到画布 → 5 nodes; wait autosave; save overwrites same file
        const added = await app.ev(`(() => { const c=[...document.querySelectorAll('.aipi-card')].find(x=>x.innerText.includes('温湿度模组')); if(!c) return false; c.click(); return true; })()`);
        await sleep(300);
        check('点插件卡片后出现「放到画布」', added && await clickText('放到画布'));
        await sleep(400);
        check('加到画布后 5 个节点', (await nodeCount()) === 5, await nodeCount());
        const draftFile = path.join(userData, 'autosave.aipi');
        check('自动保存草稿写入 userData/autosave.aipi（900ms 防抖）', await waitUntil(() => fs.existsSync(draftFile) && JSON.parse(fs.readFileSync(draftFile, 'utf8')).nodes.length === 5, 5000), draftFile);
        const draftBefore = fs.readFileSync(draftFile, 'utf8');
        check('草稿内容与画布一致（5 节点）', JSON.parse(draftBefore).nodes.length === 5);
        const nameAfterEdit = await app.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""');
        check('改画布后草稿已自动保存，但文件 dirty 标记仍在', nameAfterEdit.includes('•'), nameAfterEdit);
        check('自动保存草稿后磁盘 .aipi 仍是旧 4 节点（草稿≠已保存文件）', JSON.parse(fs.readFileSync(savedFile, 'utf8')).nodes.length === 4);
        check('再次点「保存」覆盖同一文件（无需新对话框）', await clickText('保存'));
        check('保存文件更新为 5 节点', await waitUntil(() => { try { return JSON.parse(fs.readFileSync(savedFile, 'utf8')).nodes.length === 5; } catch { return false; } }, 5000));
        const savedText = fs.readFileSync(savedFile, 'utf8');
        check('保存文件的 meta.name 是 roundtrip', JSON.parse(savedText).meta && JSON.parse(savedText).meta.name === 'roundtrip', JSON.parse(savedText).meta && JSON.parse(savedText).meta.name);
        const cleanAfterSecondSave = await waitUntil(async () => { const t = await app.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""'); return !t.includes('•'); }, 3000);
        check('第二次保存后 dirty 标记清除', cleanAfterSecondSave, await app.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""'));
        check('无 console error / 未捕获异常（第一次会话）', app.consoleErrors.length === 0 && app.exceptions.length === 0, app.consoleErrors.concat(app.exceptions).join(' | ').slice(0, 400));

        // --- close → reopen same userData with a NEW random port; draft must restore without any dialog
        killApp(app); await sleep(700);
        const wstate = path.join(userData, 'window-state.json');
        check('窗口状态文件已写（窗口/位置记忆的基础）', fs.existsSync(wstate), wstate);
        let wstateObj = null; try { wstateObj = JSON.parse(fs.readFileSync(wstate, 'utf8')); } catch { /* ignore */ }
        check('窗口状态含 width/height/maximized', !!wstateObj && Number.isFinite(wstateObj.width) && Number.isFinite(wstateObj.height) && typeof wstateObj.maximized === 'boolean', JSON.stringify(wstateObj || null));
        // Force a distinctive saved size/position so the next launch can prove restoration (not just file creation).
        try { fs.writeFileSync(wstate, JSON.stringify({ x: 180, y: 140, width: 1180, height: 760, maximized: false }), 'utf8'); } catch { /* ignore */ }

        app2 = await launchApp(userData, testEnv);
        const restoredBounds = await app2.ev('JSON.stringify({x:window.screenX,y:window.screenY,w:window.outerWidth,h:window.outerHeight})');
        let rb = null; try { rb = JSON.parse(restoredBounds); } catch { /* ignore */ }
        check('重启后恢复窗口大小/位置', !!rb && Math.abs(rb.w - 1180) <= 30 && Math.abs(rb.h - 760) <= 40 && Math.abs(rb.x - 180) <= 60 && Math.abs(rb.y - 140) <= 60, restoredBounds);
        const restored = await waitUntil(async () => (await app2.ev('document.querySelectorAll(".aipi-node").length')) === 5, 7000);
        check('重启后（新随机端口）草稿自动恢复为 5 节点', restored, await app2.ev('document.querySelectorAll(".aipi-node").length'));
        const cleanAfterRestore = await waitUntil(async () => {
            const t = await app2.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""');
            return t.includes('roundtrip') && !t.includes('•');
        }, 6000);
        check('重启后会话基线加载：工程名 roundtrip 且 dirty 清除', cleanAfterRestore, await app2.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""'));
        await waitUntil(() => app2.ev('!!document.querySelector(".aipi-recent")'), 3000);
        const toolbarLayout = JSON.parse(await app2.ev('JSON.stringify([...document.querySelectorAll(".aipi-tool .aipi-btn")].map(b=>({t:(b.innerText||"").trim(), top:Math.round(b.getBoundingClientRect().top), h:Math.round(b.getBoundingClientRect().height)})))'));
        const toolbarSpan = toolbarLayout.length ? Math.max(...toolbarLayout.map((x) => x.top)) - Math.min(...toolbarLayout.map((x) => x.top)) : 999;
        check('1180 宽窗口工具栏按钮保持单行（最近文件/路径控件不挤成竖排）', toolbarLayout.length >= 3 && toolbarSpan <= 3 && toolbarLayout.every((x) => x.h < 36), JSON.stringify(toolbarLayout).slice(0, 200));
        const layout1180 = await measureToolbarLayout(app2);
        check('B-03 1180 宽窗口工程名与保存路径可见矩形不相交', toolbarLayoutOk(layout1180), JSON.stringify(layout1180));
        // 对话栏允许向右拖宽的边界下，居中工程名也不能压到右侧控件。
        const chatDragStart = JSON.parse(await app2.ev(`(() => { const r=document.querySelector('.aipi-resizer.chat-rz').getBoundingClientRect(); return JSON.stringify({ x:r.x+r.width/2, y:r.y+r.height/2 }); })()`));
        await app2.ev(`document.querySelector('.aipi-resizer.chat-rz').dispatchEvent(new PointerEvent('pointerdown', { bubbles:true, pointerId:1, isPrimary:true, button:0, clientX:${chatDragStart.x}, clientY:${chatDragStart.y} })); true`);
        await sleep(150);
        await app2.ev(`window.dispatchEvent(new PointerEvent('pointermove', { bubbles:true, pointerId:1, isPrimary:true, buttons:1, clientX:20, clientY:300 })); true`);
        await sleep(250);
        await app2.ev(`window.dispatchEvent(new PointerEvent('pointerup', { bubbles:true, pointerId:1, isPrimary:true, clientX:20, clientY:300 })); true`);
        await sleep(300);
        const chatWidthAfterDrag = await app2.ev('document.querySelector(".aipi-col.chat").getBoundingClientRect().width');
        check('B-03 前置：1180 宽窗口对话栏已拖到允许的最宽位置', chatWidthAfterDrag > 400, chatWidthAfterDrag);
        const layout1180WideChat = await measureToolbarLayout(app2);
        check('B-03 1180 宽窗口对话栏拖到最宽后，工程名不与保存路径或右侧控件重叠', toolbarLayoutOk(layout1180WideChat), JSON.stringify(layout1180WideChat));
        // 对话栏最宽时把窗口缩到 1024：resize 必须把 chatW 夹回 fitChat 上限。
        // 只查几何会漏掉这个回归——chatW 仍是默认的 248 时，缩到 1024 也恰好不重叠。
        await app2.ev('window.resizeTo(1024, 760); true');
        await waitUntil(() => app2.ev('outerWidth === 1024'), 2500);
        const chatShrankOnResize = await waitUntil(async () => (await app2.ev('document.querySelector(".aipi-col.chat").getBoundingClientRect().width')) <= 221, 2500);
        await sleep(300);
        const layoutWideChatResized1024 = await measureToolbarLayout(app2);
        const chatWidthAfterShrink = await app2.ev('document.querySelector(".aipi-col.chat").getBoundingClientRect().width');
        check('B-03 对话栏拖到最宽后从 1180 缩到 1024：对话栏被夹回，工程名不与保存路径或右侧控件重叠', toolbarLayoutOk(layoutWideChatResized1024) && layoutWideChatResized1024.outerWidth === 1024 && chatShrankOnResize && chatWidthAfterShrink <= 221, JSON.stringify({ layout: layoutWideChatResized1024, chatWidthAfterShrink }));
        await app2.ev('window.resizeTo(1180, 760); true');
        await waitUntil(() => app2.ev('outerWidth === 1180'), 2500);
        await sleep(300);
        await app2.ev(`document.querySelector('.aipi-resizer.chat-rz').dispatchEvent(new MouseEvent('dblclick', { bubbles:true })); true`);
        await sleep(300);
        const clickText2 = (text) => app2.ev(`(() => { const b=[...document.querySelectorAll('button,a')].find(x => (x.innerText||'').trim() === ${JSON.stringify(text)} && x.getBoundingClientRect().width > 0); if(!b) return false; b.click(); return true; })()`);
        const beforeSavedAt = JSON.parse(fs.readFileSync(savedFile, 'utf8')).savedAt;
        check('重启后点「保存」仍覆盖会话里的同一已授权文件', await clickText2('保存'));
        check('重启后保存写入成功（文件 savedAt 更新）', await waitUntil(() => { try { return JSON.parse(fs.readFileSync(savedFile, 'utf8')).savedAt !== beforeSavedAt; } catch { return false; } }, 4000));

        // --- add another plugin → 6, then 从最近文件下拉选 roundtrip.aipi → back to 5
        await app2.ev(`(() => { const c=[...document.querySelectorAll('.aipi-card')].find(x=>x.innerText.includes('温湿度模组')); if(!c) return false; c.click(); return true; })()`);
        await sleep(300);
        await clickText2('放到画布'); await sleep(400);
        check('重启后再加插件到 6 节点', (await app2.ev('document.querySelectorAll(".aipi-node").length')) === 6);
        check('重启后编辑显示 dirty 标记（草稿保存不清 dirty）', (await app2.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""')).includes('•'));
        const recentPick = await app2.ev(`(() => { const s=document.querySelector('select.aipi-recent'); if(!s) return false; const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s, ${JSON.stringify(savedFile)}); s.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
        check('最近文件下拉可选并触发打开', recentPick);
        const loaded = await waitUntil(async () => (await app2.ev('document.querySelectorAll(".aipi-node").length')) === 5, 5000);
        check('从最近文件打开 savedFile 后回到 5 节点', loaded, await app2.ev('document.querySelectorAll(".aipi-node").length'));
        const nameAfterOpen = await app2.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""');
        check('打开后工程名 roundtrip 且不含路径', nameAfterOpen.includes('roundtrip') && !nameAfterOpen.includes('\\'), nameAfterOpen);
        check('无 console error / 未捕获异常（重启会话）', app2.consoleErrors.length === 0 && app2.exceptions.length === 0, app2.consoleErrors.concat(app2.exceptions).join(' | ').slice(0, 400));

        // --- plugin manifest hardening (page fetch carries the session cookie)
        const origin = await app2.ev('location.origin');
        const post = (body) => app2.ev(`fetch('/aipi-workbench/plugins/install',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(${JSON.stringify(body)})}).then(r=>r.json()).then(j=>JSON.stringify(j))`).then(JSON.parse);
        const shadow = await post({ manifest: { id: 'axk-radar', name: 'SHADOW', capability: { cap: 'x.y', type: 'sensor', events: [], params: [] } } });
        check('拒绝安装覆盖内置插件的同名 id', shadow.ok === false, JSON.stringify(shadow).slice(0, 140));
        const evilEvents = await post({ manifest: { id: 'bad-events', name: 'Bad', capability: { cap: 'x.y', type: 'sensor', events: [{ evil: true }], params: [] } } });
        check('拒绝 capability.events 含非字符串', evilEvents.ok === false, JSON.stringify(evilEvents).slice(0, 140));
        const reserved = await post({ manifest: { id: 'CON', name: 'Bad', capability: { cap: 'x.y', type: 'sensor', events: ['a'], params: [] } } });
        check('拒绝 Windows 保留名 / 尾部点 id', reserved.ok === false, JSON.stringify(reserved).slice(0, 140));
        for (const badId of ['CON.txt', 'con.foo', 'COM1.txt', 'aux.log']) {
            const r = await post({ manifest: { id: badId, name: 'Bad', capability: { cap: 'x.y', type: 'sensor', events: ['a'], params: [] } } });
            check('拒绝 Windows 保留名变体 ' + badId, r.ok === false, JSON.stringify(r).slice(0, 120));
        }
        const rmBuiltin = await post({ remove: 'axk-radar' });
        check('后端拒绝删除内置插件', rmBuiltin.ok === false, JSON.stringify(rmBuiltin).slice(0, 120));
        const stillBuiltin = JSON.parse(await app2.ev(`fetch('/aipi-workbench/plugins').then(r=>r.json()).then(j=>JSON.stringify({count:j.plugins.length, radar:j.plugins.find(p=>p.id==='axk-radar').name}))`));
        check('内置目录未被污染（9 个，雷达名字原样；板载 RGB 已内置）', stillBuiltin.count === 9 && stillBuiltin.radar === '雷达模组', JSON.stringify(stillBuiltin));
        const badIcon = await post({ manifest: { id: 'bad-icon', name: 'Bad icon', icon: '__proto__', capability: { cap: 'x.y', type: 'sensor', events: ['a'], params: [] } } });
        check('icon="__proto__" 被归一化为安全图标（不再白屏）', badIcon.ok === true && badIcon.installed && badIcon.installed.icon === 'relay', JSON.stringify(badIcon).slice(0, 180));
        await app2.send('Page.reload'); await sleep(700);
        const afterReload = await waitUntil(() => app2.ev('!!document.querySelector(".aipi-wb")'), 5000);
        check('安装带 __proto__ icon 的清单后重载页面不白屏', afterReload);
        const legacyDir = path.join(userData, 'plugins', 'legacybad'); fs.mkdirSync(legacyDir, { recursive: true });
        fs.writeFileSync(path.join(legacyDir, 'aipi-plugin.json'), JSON.stringify({ id: 'legacybad', name: 'Legacy Bad', icon: '__proto__', capability: { cap: 'legacy.test', type: 'sensor', events: [], params: [] } }), 'utf8');
        const listedLegacy = JSON.parse(await app2.ev(`fetch('/aipi-workbench/plugins').then(r=>r.json()).then(j=>JSON.stringify({count:j.plugins.length, legacy:(j.plugins.find(p=>p.id==='legacybad')||{}).icon||null}))`));
        check('旧/坏已装清单读取时也被规范化（icon 安全）', listedLegacy.legacy === 'relay', JSON.stringify(listedLegacy));
        await post({ remove: 'bad-icon' });
        await post({ remove: 'legacybad' });
        const afterCleanup = JSON.parse(await app2.ev(`fetch('/aipi-workbench/plugins').then(r=>r.json()).then(j=>JSON.stringify({count:j.plugins.length}))`));
        check('清理后插件回到 9 个', afterCleanup.count === 9, JSON.stringify(afterCleanup));

        // --- HTTP hardening: fetch session cookie from CDP, then use Node raw requests for forbidden headers.
        const cookieResp = await app2.send('Network.getAllCookies');
        const cookies = (cookieResp.result && cookieResp.result.cookies) || [];
        const session = cookies.find((c) => c.name === 'aipi_session' && c.value);
        check('页面获得了 HttpOnly 会话 cookie', !!session && session.httpOnly === true, session ? 'cookie ok' : 'missing');
        const cookieHeader = session ? 'aipi_session=' + session.value : '';
        const originUrl = new URL(origin);
        const hostNoCookie = await rawHttp(Number(originUrl.port), '/', {});
        check('无 token/cookie 打不开页面 (403)', hostNoCookie.status === 403, hostNoCookie.status);
        const apiNoCookie = await rawHttp(Number(originUrl.port), '/aipi-workbench/plugins', {});
        check('无 cookie 的 API 请求被拒 (401)', apiNoCookie.status === 401, apiNoCookie.status);
        const badHost = await rawHttp(Number(originUrl.port), '/aipi-workbench/plugins', { Host: 'evil.example', Cookie: cookieHeader });
        check('Host: evil.example 被拒 (403)', badHost.status === 403 && /forbidden host/.test(badHost.text), badHost.status + ' ' + badHost.text.slice(0, 40));
        const manifest = JSON.stringify({ manifest: { id: 'csrf-evil', name: 'x', capability: { cap: 'x.y', type: 'sensor', events: [], params: [] } } });
        const evilOrigin = await httpJson(origin + '/aipi-workbench/plugins/install', { method: 'POST', headers: { cookie: cookieHeader, origin: 'https://evil.example', 'content-type': 'application/json' }, body: manifest });
        check('Origin 为 https://evil.example 的 POST 被拒 (403)', evilOrigin.status === 403, 'status=' + evilOrigin.status);
        const textPlain = await httpJson(origin + '/aipi-workbench/plugins/install', { method: 'POST', headers: { cookie: cookieHeader, origin, 'content-type': 'text/plain' }, body: manifest });
        check('text/plain 的 POST 被拒 (415)', textPlain.status === 415, 'status=' + textPlain.status);
        const goodPost = await httpJson(origin + '/aipi-workbench/plugins/install', { method: 'POST', headers: { cookie: cookieHeader, origin, 'content-type': 'application/json' }, body: manifest });
        check('同源 JSON POST + cookie 可安装（加 csrf-evil 成功）', goodPost.status === 200 && !!goodPost.json && goodPost.json.ok === true, JSON.stringify(goodPost.json).slice(0, 160));
        const afterCsrf = JSON.parse(await app2.ev(`fetch('/aipi-workbench/plugins').then(r=>r.json()).then(j=>JSON.stringify({count:j.plugins.length, id:j.plugins.find(p=>p.id==='csrf-evil')?.id||null}))`));
        check('合法安装后列表 count=10 且 csrf-evil 在', afterCsrf.count === 10 && afterCsrf.id === 'csrf-evil', JSON.stringify(afterCsrf));
        await app2.ev(`fetch('/aipi-workbench/plugins/install',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({remove:'csrf-evil'})}).then(r=>r.json()).then(j=>JSON.stringify(j))`);

        // --- malformed .aipi rules.event object must be filtered, not white-screen (B5)
        const malformed = JSON.parse(savedText);
        malformed.logic = { rules: [
            { id: 'bad-rule', uart: 1, event: { evil: true }, then: [{ uart: 2, action: 'toggle', args: { nested: { boom: 1 } } }] },
            { id: 'good-rule', uart: 1, event: 'person_enter', then: [{ uart: 2, action: 'toggle', args: {} }] },
        ] };
        fs.writeFileSync(savedFile, JSON.stringify(malformed, null, 2), 'utf8');
        check('读取含非法 rule 的 .aipi：点「打开」(stub path) 成功派发', await clickText2('打开'));
        await sleep(800);
        check('非法 rule 不导致白屏，工作台仍渲染', await app2.ev('!!document.querySelector(".aipi-wb")'));
        check('读取坏 rule 后无 console error / 未捕获异常', app2.consoleErrors.length === 0 && app2.exceptions.length === 0, app2.consoleErrors.concat(app2.exceptions).join(' | ').slice(0, 500));

        const shot = await app2.send('Page.captureScreenshot', { format: 'png' });
        fs.mkdirSync(path.dirname(SHOT), { recursive: true });
        fs.writeFileSync(SHOT, Buffer.from(shot.result.data, 'base64'));
        check('S2 截图保存', true, SHOT);

        // B-03：最小支持宽度 1024 下重新启动，工程名不能压住保存路径；长工程名也只能在中间列内省略。
        try { if (app2) killApp(app2); } catch { /* ignore */ }
        app2 = null;
        fs.writeFileSync(wstate, JSON.stringify({ x: 180, y: 140, width: 1024, height: 760, maximized: false }), 'utf8');
        app3 = await launchApp(userData, testEnv);
        await waitUntil(() => app3.ev('!!document.querySelector(".aipi-saved-path")'), 3000);
        const layout1024 = await measureToolbarLayout(app3);
        check('B-03 1024 宽窗口工程名与保存路径可见矩形不相交', toolbarLayoutOk(layout1024) && layout1024.outerWidth === 1024, JSON.stringify(layout1024));
        await app3.ev(`(async () => {
            document.querySelector('.aipi-proj-wrap').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
            await new Promise((r) => setTimeout(r, 100));
            const input = document.querySelector('.aipi-proj-input');
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(input, '这是一个很长很长很长的工程名称用于测试窄窗口下是否与保存路径重叠');
            input.dispatchEvent(new Event('input', { bubbles: true }));
            await new Promise((r) => setTimeout(r, 100));
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            return true;
        })()`);
        await sleep(300);
        const layout1024Long = await measureToolbarLayout(app3);
        check('B-03 1024 宽窗口长工程名在中间列内省略，不压保存路径', toolbarLayoutOk(layout1024Long) && layout1024Long.outerWidth === 1024 && layout1024Long.name.scrollWidth > layout1024Long.name.clientWidth, JSON.stringify(layout1024Long));
        try { if (app3) killApp(app3); } catch { /* ignore */ }
        app3 = null;
        await sleep(300);

        // ===== 第二轮 gate 回归（R1 草稿缺失/损坏、R2 打开后 900ms 内退出、B6/R4 关闭确认放弃）=====
        try { if (app2) killApp(app2); } catch { /* ignore */ }
        app2 = null;
        const raceData = path.join(userData, 'race'); fs.mkdirSync(raceData, { recursive: true });
        const aFile = path.join(raceData, 'A.aipi'); const bFile = path.join(raceData, 'B.aipi');
        const raceEnv = { ...testEnv, AIPI_WORKBENCH_TEST_SAVE_PATH: aFile, AIPI_WORKBENCH_TEST_OPEN_PATH: bFile, AIPI_WORKBENCH_TEST_CLOSE_CHOICE: '1' };
        const clickIn = (a, text) => a.ev(`(() => { const b=[...document.querySelectorAll('button,a')].find(x => (x.innerText||'').trim() === ${JSON.stringify(text)} && x.getBoundingClientRect().width > 0); if(!b) return false; b.click(); return true; })()`);
        const addTemp = async (a) => {
            await a.ev(`(() => { const c=[...document.querySelectorAll('.aipi-card')].find(x=>x.innerText.includes('温湿度模组')); if(!c) return false; c.click(); return true; })()`);
            await sleep(300);
            await clickIn(a, '放到画布');
            await sleep(400);
        };
        const R1 = await launchApp(raceData, raceEnv); raceApps.push(R1);
        check('race：初启 A 保存 4 节点', await clickIn(R1, '保存') && await waitUntil(() => fs.existsSync(aFile) && JSON.parse(fs.readFileSync(aFile, 'utf8')).nodes.length === 4, 5000));
        await addTemp(R1);
        await clickIn(R1, '保存');
        check('race：A 保存为 5 节点', await waitUntil(() => { try { return JSON.parse(fs.readFileSync(aFile, 'utf8')).nodes.length === 5; } catch { return false; } }, 5000));
        const aObj = JSON.parse(fs.readFileSync(aFile, 'utf8'));
        const bObj4 = JSON.parse(JSON.stringify(aObj)); bObj4.nodes = bObj4.nodes.slice(0, 4); bObj4.meta.name = 'B';
        fs.writeFileSync(bFile, JSON.stringify(bObj4, null, 2), 'utf8');

        // R2: open B then kill immediately (well inside the 900ms draft debounce)
        await clickIn(R1, '打开'); await sleep(80);
        killApp(R1); await sleep(400);
        const draftR2 = JSON.parse(fs.readFileSync(path.join(raceData, 'autosave.aipi'), 'utf8'));
        check('R2 打开 B 后 80ms 内退出：草稿已立即 flush 为 B（4 节点）', draftR2.nodes.length === 4, 'nodes=' + draftR2.nodes.length);
        let sessR2 = null; try { sessR2 = JSON.parse(fs.readFileSync(path.join(raceData, 'session.json'), 'utf8')); } catch { /* ignore */ }
        check('R2 退出时 session 已指向 B.aipi', !!sessR2 && path.basename(sessR2.path) === 'B.aipi', sessR2 && sessR2.path);
        const R2 = await launchApp(raceData, raceEnv); raceApps.push(R2);
        const r2nodes = await waitUntil(async () => (await R2.ev('document.querySelectorAll(".aipi-node").length')) === 4, 6000);
        const r2name = await R2.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""');
        check('R2 重启后显示 B 的 4 节点（不被 A 旧草稿污染）', r2nodes && r2name.includes('B') && !r2name.includes('•'), r2name);
        check('R2 重启后保存路径为 B.aipi', ((await R2.ev('(document.querySelector(".aipi-saved-path")||{}).innerText || ""')) || '').includes('B.aipi'));

        // R1: draft missing → must fall back to session file content, not default canvas bound to B
        killApp(R2); await sleep(300);
        fs.rmSync(path.join(raceData, 'autosave.aipi'), { force: true });
        const R3 = await launchApp(raceData, raceEnv); raceApps.push(R3);
        await sleep(700);
        const r3nodes = await R3.ev('document.querySelectorAll(".aipi-node").length');
        const r3name = await R3.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""');
        check('R1 草稿缺失：重启回退到 session 文件 B 的 4 节点', r3nodes === 4 && r3name.includes('B'), r3nodes + ' ' + r3name);
        check('R1 草稿缺失：不以默认画布 dirty 状态绑定 B（不会覆盖真文件）', !r3name.includes('•'), r3name);
        killApp(R3); await sleep(300);
        fs.writeFileSync(path.join(raceData, 'autosave.aipi'), '{ not valid json', 'utf8');
        const R4 = await launchApp(raceData, raceEnv); raceApps.push(R4);
        await sleep(700);
        const r4nodes0 = await R4.ev('document.querySelectorAll(".aipi-node").length');
        const r4name0 = await R4.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""');
        check('R1 草稿损坏：重启同样回退到 B 文件 4 节点且不 dirty', r4nodes0 === 4 && r4name0.includes('B') && !r4name0.includes('•'), r4nodes0 + ' ' + r4name0);

        // B6/R4: dirty → window.close() → test choice=1 (discard) must really close; draft discarded; restart shows saved B again
        await addTemp(R4);
        check('R4 修改后为 5 节点并 dirty', (await R4.ev('document.querySelectorAll(".aipi-node").length')) === 5 && (await R4.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""')).includes('•'));
        await sleep(200);
        await R4.ev('window.aipiDesktop.closeWindow().catch(()=>{}); true');
        const r4exited = await waitUntil(() => R4.child.exitCode !== null, 6000);
        check('B6 关闭确认选「放弃更改并关闭」后窗口真的关闭、进程退出', r4exited, 'exitCode=' + R4.child.exitCode);
        {
            const dpath = path.join(raceData, 'autosave.aipi');
            let detail = 'missing';
            if (fs.existsSync(dpath)) { try { detail = 'nodes=' + JSON.parse(fs.readFileSync(dpath, 'utf8')).nodes.length; } catch { detail = 'exists-invalid'; } }
            check('R4 放弃更改时草稿被丢弃', !fs.existsSync(dpath), detail);
        }
        const R5 = await launchApp(raceData, raceEnv); raceApps.push(R5);
        await sleep(800);
        const r5nodes = await R5.ev('document.querySelectorAll(".aipi-node").length');
        const r5name = await R5.ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""');
        check('R4 重启后不恢复已放弃的 5 节点草稿：回到 B 的 4 节点', r5nodes === 4 && r5name.includes('B') && !r5name.includes('•'), r5nodes + ' ' + r5name);
    } catch (e) {
        check('s2 测试执行异常', false, e && e.stack ? e.stack.slice(0, 1200) : String(e));
    } finally {
        try { if (app) killApp(app); } catch { /* ignore */ }
        try { if (app2) killApp(app2); } catch { /* ignore */ }
        try { if (app3) killApp(app3); } catch { /* ignore */ }
        for (const a of raceApps) { try { killApp(a); } catch { /* ignore */ } }
        await sleep(500);
        const failed = checks.filter((c) => !c.ok);
        for (const c of checks) console.log((c.ok ? 'PASS ' : 'FAIL ') + c.name + (c.detail ? ' :: ' + c.detail : ''));
        console.log('SUMMARY ' + JSON.stringify({ total: checks.length, failed: failed.length, screenshot: fs.existsSync(SHOT) ? SHOT : null, userData }));
        try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 3 }); } catch { /* leave */ }
        try { fs.rmSync(evilPath, { force: true }); } catch { /* leave */ }
        process.exit(failed.length === 0 ? 0 : 1);
    }
})();

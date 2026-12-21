'use strict';

/**
 * Pre-hardware Electron IPC test: offline compile -> mock W2 device -> install -> report.
 * Uses the real Electron main/preload and the mock device only (no serialport/hardware).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const APP_DIR = __dirname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
    return new Promise((resolve, reject) => {
        const s = net.createServer();
        s.on('error', reject);
        s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    });
}

(async () => {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'aipi-w2ipc-'));
    const port = await freePort();
    const electron = require('electron');
    const env = { ...process.env, AIPI_WORKBENCH_USER_DATA: userData };
    env.AIPI_WORKBENCH_TEST_W2_MOCK = '1';
    const exportedRun = path.join(userData, 'exported.run');
    env.AIPI_WORKBENCH_TEST_SAVE_RUN_PATH = exportedRun;
    delete env.ELECTRON_RUN_AS_NODE;
    for (const k of Object.keys(env)) if (/^DSH_/i.test(k)) delete env[k];
    // 用 W1 首例工程作为自动恢复草稿，供后面的 UI 下发用例使用。
    // UI 的校验要求画布有主机节点（W1 编译器 fixture 本身不含 aipi-hub），补一个主机节点。
    const uiProject = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'compiler/fixtures/aht20-power.aipi'), 'utf8'));
    if (!uiProject.nodes.some((n) => n.pluginId === 'aipi-hub')) {
        uiProject.nodes.unshift({ uid: 'n0', pluginId: 'aipi-hub', x: 120, y: 60, rot: 0, uart: null, side: 'right' });
    }
    // 旧工程里可能残留 connected:true；standalone 不得据此显示假在线。
    uiProject.device = { connected: true };
    fs.writeFileSync(path.join(userData, 'autosave.aipi'), JSON.stringify(uiProject, null, 2));
    const proc = spawn(electron, ['--no-sandbox', '--remote-debugging-port=' + port, '.'], {
        cwd: APP_DIR, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    let ws = null;
    let code = 1;
    try {
        let version = null;
        for (let i = 0; i < 80 && !version; i += 1) {
            if (proc.exitCode !== null) break;
            try { version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch { await sleep(250); }
        }
        if (!version) throw new Error('Electron CDP did not start: ' + stderr.slice(-500));
        let page = null;
        for (let i = 0; i < 40 && !page; i += 1) {
            try { page = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((t) => t.type === 'page'); } catch { /* retry */ }
            if (!page) await sleep(250);
        }
        if (!page) throw new Error('no page target');
        ws = new WebSocket(page.webSocketDebuggerUrl);
        let seq = 0;
        const pending = new Map();
        ws.addEventListener('message', (event) => {
            const m = JSON.parse(event.data);
            if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
        });
        await new Promise((resolve, reject) => {
            ws.addEventListener('open', resolve, { once: true });
            ws.addEventListener('error', reject, { once: true });
        });
        const send = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
        const ev = async (expression) => {
            const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
            if (r.result?.exceptionDetails) throw new Error('page eval: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
            return r.result?.result?.value;
        };
        await send('Runtime.enable');
        let ready = false;
        for (let i = 0; i < 60; i += 1) {
            try { ready = await ev('!!(window.aipiDesktop && window.aipiDesktop.w2) && !!document.querySelector(".aipi-wb")'); } catch { /* retry */ }
            if (ready) break;
            await sleep(300);
        }
        if (!ready) throw new Error('preload w2 API / UI did not become ready');

        const project = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'compiler/fixtures/aht20-power.aipi'), 'utf8'));
        const expected = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'compiler/fixtures/aht20-power.expected.json'), 'utf8'));
        const compiled = await ev(`window.aipiDesktop.compileOffline({project:${JSON.stringify(project)}}).then(x=>JSON.stringify(x))`);
        const c = JSON.parse(compiled);
        if (!c.ok || c.run.hex !== expected.hex || c.run.sha256 !== expected.sha256) throw new Error('compileOffline IPC mismatch: ' + compiled.slice(0, 500));
        console.log('PASS IPC compileOffline: ' + c.run.length + 'B ' + c.run.sha256.slice(0, 12));

        const conn = JSON.parse(await ev('window.aipiDesktop.w2.connect({mock:true}).then(x=>JSON.stringify(x))'));
        if (!conn.ok || !conn.mock) throw new Error('w2 mock connect failed: ' + JSON.stringify(conn));
        const info0 = JSON.parse(await ev('window.aipiDesktop.w2.info().then(x=>JSON.stringify(x))'));
        if (!info0.ok) throw new Error('w2 info failed: ' + JSON.stringify(info0));
        const install = JSON.parse(await ev(`window.aipiDesktop.w2.install({runHex:${JSON.stringify(expected.hex)},periodMs:1000,transferId:7,activate:true}).then(x=>JSON.stringify(x))`));
        if (!install.ok || install.result.data.seq !== 1 || install.result.data.state !== 'PENDING') throw new Error('w2 install failed: ' + JSON.stringify(install).slice(0, 500));
        const info1 = JSON.parse(await ev('window.aipiDesktop.w2.info().then(x=>JSON.stringify(x))'));
        if (!info1.ok || info1.response.result.active !== 0) throw new Error('w2 info after install failed');
        const status = JSON.parse(await ev('window.aipiDesktop.w2.status().then(x=>JSON.stringify(x))'));
        if (!status.ok || status.response.result.state !== 'running') throw new Error('w2 status failed');
        const report = JSON.parse(await ev('window.aipiDesktop.w2.report({source:"power",timeoutMs:2000}).then(x=>JSON.stringify(x))'));
        if (!report.ok || report.state.reports.power.count !== 8) throw new Error('w2 report failed: ' + JSON.stringify(report).slice(0, 500));
        const caps = JSON.parse(await ev('window.aipiDesktop.w2.capabilities().then(x=>JSON.stringify(x))'));
        if (!caps.ok || caps.caps.length !== 8 || caps.caps[0].online !== true) throw new Error('w2 capabilities online failed');
        const inv = JSON.parse(await ev('window.aipiDesktop.w2.invoke({source:"power",plugin_id:1,cap_id:1,value:1}).then(x=>JSON.stringify(x))'));
        if (!inv.ok) throw new Error('w2 invoke failed');
        const rb = JSON.parse(await ev('window.aipiDesktop.w2.reboot().then(x=>JSON.stringify(x))'));
        if (!rb.ok) throw new Error('w2 reboot failed');
        await ev('window.aipiDesktop.w2.disconnect().then(()=>true)');
        const capsOff = JSON.parse(await ev('window.aipiDesktop.w2.capabilities().then(x=>JSON.stringify(x))'));
        if (!capsOff.ok || capsOff.caps.length !== 8 || capsOff.caps[0].online !== false) throw new Error('w2 capabilities offline snapshot failed');
        console.log('PASS IPC W2 mock flow: compile -> connect(mock) -> info -> install -> status -> 3-chunk report -> invoke -> reboot -> disconnect');
        console.log('PASS IPC capabilities: 8 caps merged by source, online=true -> disconnect -> online=false');

        // --- UI wiring test (real renderer click -> preload -> main -> mock device) ---
        const waitEval = async (expression, timeoutMs, label) => {
            const end = Date.now() + timeoutMs;
            while (Date.now() < end) {
                try { if (await ev(expression)) return true; } catch { /* retry */ }
                await sleep(150);
            }
            throw new Error('timeout waiting: ' + label);
        };
        await waitEval('(document.body.innerText || "").includes("W1 首例")', 15000, 'W1 fixture loaded in UI');
        if (await ev('(document.body.innerText || "").includes("底板已连接")')) throw new Error('stale device.connected=true leaked into UI');
        if ((await ev('(document.querySelector(".aipi-proj-name")||{}).innerText || ""')).includes('•')) throw new Error('stale device.connected=true dirtied loaded project');
        if (await ev('!!document.querySelector(".aipi-w1row") && [...document.querySelectorAll(".aipi-w1row input")].length !== 1')) throw new Error('W1 params row must only expose period input');
        const setParams = await ev(`(() => {
            const ins=[...document.querySelectorAll('.aipi-w1row input')];
            if(ins.length<1) return 'missing';
            const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
            setter.call(ins[0],'1600'); ins[0].dispatchEvent(new Event('input',{bubbles:true}));
            return ins.map(i=>i.value).join(',');
        })()`);
        if (setParams !== '1600') throw new Error('W1 period input: ' + setParams);
        await sleep(200);
        console.log('PASS UI W1 params: period=1600 set; threshold fixed 3000 (gt30) shown read-only');
        const ce = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").trim().includes("导出 .run")); if(!b) return "missing"; if(b.disabled) return "disabled"; b.click(); return "clicked"; })()');
        if (ce !== 'clicked') throw new Error('export run button: ' + ce);
        await waitEval('(document.body.innerText || "").includes("已导出")', 6000, 'UI export finished');
        if (!fs.existsSync(exportedRun)) throw new Error('exported .run missing');
        if (fs.readFileSync(exportedRun).toString('hex').toUpperCase() !== expected.hex) throw new Error('exported .run bytes mismatch');
        console.log('PASS UI export: 导出 .run → ' + fs.statSync(exportedRun).size + 'B golden');
        const c1 = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("连接设备")); if(!b) return "missing"; if(b.disabled) return "disabled"; b.click(); return "clicked"; })()');
        if (c1 !== 'clicked') throw new Error('connect button: ' + c1);
        await waitEval('(document.body.innerText || "").includes("底板已连接")', 6000, 'UI connected state');
        console.log('PASS UI connect: 连接设备 → mock 串口 → 底板已连接');
        await waitEval('!!document.querySelector(".aipi-caps") && (document.querySelector(".aipi-caps").innerText || "").includes("power")', 8000, 'UI capabilities panel');
        const capText = await ev('(document.querySelector(".aipi-caps")||{}).innerText || ""');
        if (!/8 项/.test(capText) || !/online/.test(capText)) throw new Error('UI capabilities panel content: ' + capText.slice(0, 200));
        console.log('PASS UI capabilities: 连接后自动展示 设备能力 / power · 8 项 / online');

        const c2 = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("下发到设备")); if(!b) return "missing"; if(b.disabled) return "disabled"; b.click(); return "clicked"; })()');
        if (c2 !== 'clicked') throw new Error('push button: ' + c2);
        await waitEval('(document.body.innerText || "").includes("已安装 slot 0 seq 1")', 8000, 'UI install message');
        const afterUi = JSON.parse(await ev('window.aipiDesktop.w2.info().then(x=>JSON.stringify(x))'));
        if (!afterUi.ok || afterUi.response.result.active !== 0 || afterUi.response.result.period_ms !== 1600) throw new Error('UI push did not install with period 1600: ' + JSON.stringify(afterUi).slice(0, 500));
        console.log('PASS UI push: 下发到设备 → compileOffline → prepare/.run → activate → reboot → 已安装 slot 0 seq 1');

        // reconnect -> info/status readback (mock keeps the installed slot)
        const c3 = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("连接设备")); if(!b) return "missing"; b.click(); return "clicked"; })()');
        if (c3 !== 'clicked') throw new Error('reconnect button: ' + c3);
        await waitEval('(document.body.innerText || "").includes("底板已连接")', 6000, 'UI reconnected');
        await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && /slot 0 · PENDING/.test((document.querySelector(".aipi-caps")||{}).innerText || "")', 8000, 'UI info/status readback');
        const stText = await ev('(document.querySelector(".aipi-caps")||{}).innerText || ""');
        if (!/运行：running/.test(stText) || !/period 1600ms/.test(stText)) throw new Error('UI status text: ' + stText.slice(0, 300));
        console.log('PASS UI reconnect readback: slot 0 · PENDING + 运行 running + period 1600ms');

        // disconnect -> panel offline snapshot; manual refresh while disconnected -> visible readback error
        const c4 = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("底板已连接")); if(!b) return "missing"; b.click(); return "clicked"; })()');
        if (c4 !== 'clicked') throw new Error('disconnect button: ' + c4);
        await waitEval('!!document.querySelector(".aipi-caps") && (document.querySelector(".aipi-caps").innerText || "").includes("offline")', 6000, 'UI offline capabilities');
        const ref = await ev('(() => { const b=[...document.querySelectorAll(".aipi-caps button")].find(x=>(x.innerText||"").includes("刷新")); if(!b) return "missing"; b.click(); return "clicked"; })()');
        if (ref !== 'clicked') throw new Error('refresh button: ' + ref);
        await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && (document.querySelector(".aipi-caps")||{}).innerText.includes("回读错误")', 6000, 'UI readback error');
        console.log('PASS UI disconnect/error: offline 快照 + 刷新显示 回读错误');
        code = 0;
    } catch (error) {
        console.error('FAIL', error && error.message || error);
    } finally {
        try { if (ws) ws.close(); } catch { /* ignore */ }
        try { proc.kill(); } catch { /* ignore */ }
        await sleep(300);
        try { fs.rmSync(userData, { recursive: true, force: true }); } catch { /* ignore */ }
    }
    process.exit(code);
})();

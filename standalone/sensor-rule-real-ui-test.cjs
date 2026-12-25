'use strict';

/**
 * Real-device Workbench UI test for AXK-RUN v3:
 * Seed the user's project (AHT20 temp > 31.0°C → onboard RGB red), connect real COM17,
 * click 下发到设备, assert hot reload succeeds and run.status faults=0 / runs increments.
 */
const fs = require('node:fs');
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
    const userData = fs.mkdtempSync(path.join(__dirname, '.real-v3-ui-'));
    const seed = {
        format: 'aipi-workbench-project', version: 1,
        meta: { name: 'real-v3-temp-rgb' },
        host: { id: 'aipi-hub', uarts: 6 },
        nodes: [
            { uid: 'n0', pluginId: 'aipi-hub', x: 600, y: 220, rot: 0, uart: null, side: 'right' },
            { uid: 'n1', pluginId: 'axk-temp', x: 300, y: 160, rot: 0, uart: 3, side: 'right', ddcpPluginId: 2 },
            { uid: 'n2', pluginId: 'axk-radar', x: 300, y: 420, rot: 0, uart: 1, side: 'right', ddcpPluginId: 4 },
            { uid: 'n3', pluginId: 'axk-light', x: 900, y: 420, rot: 0, uart: 2, side: 'right', ddcpPluginId: 3 },
        ],
        logic: { rules: [{
            id: 'r-temp', source: 'sensor', uart: 3, event: 'temp_change',
            condition: { anyOf: [{ allOf: [{ uart: 3, cap: 1, arg: 0, cmp: 'gt', value: 3100 }] }] },
            then: [{ target: 'builtin:onboard-rgb', action: 'led.set', args: { on: true, color: 'red' } }],
        }] },
        offline: { version: 1, periodMs: 1000 },
    };
    fs.writeFileSync(path.join(userData, 'autosave.aipi'), JSON.stringify(seed, null, 2));
    const port = await freePort();
    const electron = require('electron');
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
        if (/^DSH_/i.test(k) || k === 'ELECTRON_RUN_AS_NODE' || k === 'AIPI_WORKBENCH_USER_DATA' || k === 'AIPI_WORKBENCH_TEST_W2_MOCK') continue;
        env[k] = v;
    }
    env.AIPI_WORKBENCH_USER_DATA = userData;
    const proc = spawn(electron, ['--no-sandbox', '--remote-debugging-port=' + port, '.'], {
        cwd: APP_DIR, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    let ws = null;
    let code = 1;
    try {
        let page = null;
        for (let i = 0; i < 80 && !page; i += 1) {
            try { page = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((t) => t.type === 'page'); } catch { /* retry */ }
            if (!page) await sleep(250);
        }
        if (!page) throw new Error('no page target: ' + stderr.slice(-300));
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
        const send = (method, params = {}) => new Promise((resolve) => {
            const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
        });
        const ev = async (expression) => {
            const r = await Promise.race([
                send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }),
                new Promise((_, reject) => setTimeout(() => reject(new Error('CDP eval timeout')), 6000)),
            ]);
            if (r.result?.exceptionDetails) throw new Error('page eval: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
            return r.result?.result?.value;
        };
        const waitEval = async (expression, timeoutMs, label) => {
            const end = Date.now() + timeoutMs;
            while (Date.now() < end) {
                if (await ev(expression)) return true;
                await sleep(200);
            }
            throw new Error('timeout waiting: ' + label);
        };
        await send('Runtime.enable');
        await waitEval('!!document.querySelector(".aipi-wb")', 15000, 'UI ready');
        await sleep(700);
        const conn = await ev(`(() => {
            const b = [...document.querySelectorAll("button")].find((x) => (x.innerText || "").includes("连接设备"));
            if (!b) return "missing";
            if (b.disabled) return "disabled";
            b.click(); return "clicked";
        })()`);
        if (conn !== 'clicked') throw new Error('connect: ' + conn);
        await waitEval('(document.body.innerText || "").includes("底板已连接")', 15000, 'connected');
        await sleep(1800);
        const push = await ev(`(() => {
            const b = [...document.querySelectorAll("button")].find((x) => (x.innerText || "").includes("下发到设备"));
            if (!b) return "missing";
            if (b.disabled) return "disabled:" + (b.title || '') + '|rules=' + document.querySelectorAll('.aipi-lgroup').length + '|text=' + (document.body.innerText || '').slice(0, 350);
            b.click(); return "clicked";
        })()`);
        if (push !== 'clicked') throw new Error('push click: ' + push);
        await waitEval(`(() => {
            const el = document.querySelector(".aipi-deploy-result.ok");
            return !!el && /已热加载 slot/.test(el.innerText || "");
        })()`, 15000, 'hot reload success');
        const resultText = await ev('(document.querySelector(".aipi-deploy-result.ok") || {}).innerText || ""');
        await sleep(2500);
        const info = JSON.parse(await ev('window.aipiDesktop.w2.info().then((x) => JSON.stringify(x))'));
        const st = JSON.parse(await ev('window.aipiDesktop.w2.status().then((x) => JSON.stringify(x))'));
        const states = JSON.parse(await ev('window.aipiDesktop.w2.states({timeoutMs:1500}).then((x) => JSON.stringify(x))'));
        const status = st && st.ok && st.response.result;
        console.log('RESULT_TEXT ' + JSON.stringify(resultText));
        console.log('INFO ' + JSON.stringify(info && info.response && info.response.result));
        console.log('STATUS ' + JSON.stringify(status));
        console.log('CH3 ' + JSON.stringify(states && states.reports && states.reports.CH3));
        if (!status || status.state !== 'running' || status.faults !== 0 || status.runs < 1) {
            throw new Error('VM not healthy after real deploy: ' + JSON.stringify(status));
        }
        console.log('PASS real-device Workbench UI: AHT20 temp→RGB v3 下发 + 热加载 + faults=0 runs 增长');
        code = 0;
    } catch (error) {
        console.error('FAIL ' + (error && error.message || error));
        if (stderr) console.error(stderr.slice(-500));
    } finally {
        try { if (ws) ws.close(); } catch { /* ignore */ }
        try { proc.kill(); } catch { /* ignore */ }
        await sleep(300);
        try { fs.rmSync(userData, { recursive: true, force: true }); } catch { /* ignore */ }
    }
    process.exit(code);
})();

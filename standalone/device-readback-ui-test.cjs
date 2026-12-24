'use strict';

/** 真机 UI 验收：连接后 capability.report → 画布自动出现 CH2 雷达 / CH3 AHT20，并显示实时温湿度。 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const APP_DIR = __dirname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function freePort() {
    return new Promise((resolve, reject) => {
        const s = net.createServer(); s.on('error', reject);
        s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    });
}

(async () => {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'aipi-readback-'));
    const port = await freePort();
    const electron = require(path.join(APP_DIR, 'node_modules', 'electron'));
    const env = { ...process.env, AIPI_WORKBENCH_USER_DATA: userData };
    delete env.AIPI_WORKBENCH_TEST_W2_MOCK; delete env.ELECTRON_RUN_AS_NODE;
    for (const k of Object.keys(env)) if (/^DSH_/i.test(k)) delete env[k];
    const project = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'compiler/fixtures/onboard-rgb.aipi'), 'utf8'));
    fs.writeFileSync(path.join(userData, 'autosave.aipi'), JSON.stringify(project, null, 2));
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
        let seq = 0; const pending = new Map();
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
            while (Date.now() < end) { if (await ev(expression)) return true; await sleep(150); }
            throw new Error('timeout waiting: ' + label);
        };
        const shot = async (name) => {
            const r = await send('Page.captureScreenshot', { format: 'png' });
            const file = path.join('E:/saierda/docs/evidence/official-firmware', name);
            fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
            console.log('SHOT ' + file);
        };
        await send('Runtime.enable');
        await waitEval('!!document.querySelector(".aipi-wb")', 15000, 'UI ready');
        await sleep(700);
        const conn = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("连接设备")); if(!b) return "missing"; if(b.disabled) return "disabled"; b.click(); return "clicked"; })()');
        if (conn !== 'clicked') throw new Error('connect: ' + conn);
        await waitEval('(document.body.innerText || "").includes("底板已连接")', 12000, 'connected');
        await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("雷达模组"))', 20000, 'radar auto-added');
        await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("温湿度模组"))', 15000, 'AHT20 auto-added');
        await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("雷达模组") && x.innerText.includes("UART2") && x.innerText.includes("在线"))', 15000, 'radar UART2 online');
        await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("温湿度模组") && x.innerText.includes("UART3") && x.innerText.includes("在线"))', 15000, 'AHT20 UART3 online');
        await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && (document.querySelector(".aipi-caps")||{}).innerText.includes("设备：CH2") && (document.querySelector(".aipi-caps")||{}).innerText.includes("设备：CH3")', 15000, 'CH2/CH3 in device panel');
        await sleep(2200);
        console.log('CAPS_TEXT_MID ' + JSON.stringify(await ev('(document.querySelector(".aipi-caps")||{}).innerText||""')));
        console.log('STATES_MID ' + JSON.stringify(await ev('window.aipiDesktop.w2.states({timeoutMs:1500}).then(x=>x)')).slice(0, 1200));
        await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && /温度 [0-9]+\\.[0-9] °C/.test((document.querySelector(".aipi-caps")||{}).innerText || "")', 15000, 'live AHT20 temperature');
        await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && /距离 [0-9]+ cm/.test((document.querySelector(".aipi-caps")||{}).innerText || "")', 15000, 'live radar distance');
        const text = await ev('(document.querySelector(".aipi-caps")||{}).innerText||""');
        console.log('CAPS_TEXT ' + JSON.stringify(text));
        console.log('NODES ' + await ev('[...document.querySelectorAll(".aipi-node")].map(x=>x.innerText.replace(/\\n/g," ")).join(" | ")'));
        console.log('PASS UI readback: 连接后 CH2 雷达→UART2、CH3 温湿度→UART3 自动上画布并显示在线 + 实时温度/距离');
        await shot('device-readback-real-20261223.png');
        const errors = await ev('JSON.stringify((window.__AIPI_STANDALONE__&&window.__AIPI_STANDALONE__.errors)||[])');
        if (errors !== '[]') throw new Error('runtime errors: ' + errors);
        code = 0;
    } catch (error) {
        console.error('FAIL', error && error.message || error);
        if (stderr) console.error(stderr.slice(-500));
    } finally {
        try { if (ws) ws.close(); } catch { /* ignore */ }
        try { proc.kill(); } catch { /* ignore */ }
        await sleep(300);
        try { fs.rmSync(userData, { recursive: true, force: true }); } catch { /* ignore */ }
    }
    process.exit(code);
})();

'use strict';

/** 真机 UI 验收：自动读回 CH2 雷达/CH3 AHT20 → 画布自动接入 → 温度 RGB 规则下发（CMP）→ 改阈值再下发。 */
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
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'aipi-aht20rgb-'));
    const port = await freePort();
    const electron = require(path.join(APP_DIR, 'node_modules', 'electron'));
    const env = { ...process.env, AIPI_WORKBENCH_USER_DATA: userData };
    delete env.AIPI_WORKBENCH_TEST_W2_MOCK;
    delete env.ELECTRON_RUN_AS_NODE;
    for (const k of Object.keys(env)) if (/^DSH_/i.test(k)) delete env[k];
    const project = JSON.parse(fs.readFileSync(path.join(APP_DIR, '../demo-projects/aht20-rgb.aipi'), 'utf8'));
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
                await sleep(150);
            }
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
        await sleep(900);
        const body0 = await ev('document.body.innerText || ""');
        if (!body0.includes('温湿度模组') || !body0.includes('板载 RGB 灯')) throw new Error('demo nodes missing');
        if (!body0.includes('温度变化') || !body0.includes('设置板载灯') || !body0.includes('温控 RGB 参数')) {
            throw new Error('temp-led rule/params missing: ' + body0.slice(0, 600));
        }
        console.log('PASS UI demo: AHT20 温度变化 → 板载 RGB 灯; 温控 RGB 参数可见');

        const conn = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("连接设备")); if(!b) return "missing"; if(b.disabled) return "disabled"; b.click(); return "clicked"; })()');
        if (conn !== 'clicked') throw new Error('connect: ' + conn);
        await waitEval('(document.body.innerText || "").includes("底板已连接")', 12000, 'connected');
        await sleep(3500);
        console.log('EARLY_CAPS ' + JSON.stringify(await ev('(document.querySelector(".aipi-caps")||{}).innerText||""')));
        console.log('EARLY_SOURCES ' + JSON.stringify(await ev('window.aipiDesktop.w2.capabilities().then(x=>x.sources||x)')));
        console.log('EARLY_NODES ' + await ev('[...document.querySelectorAll(".aipi-node")].map(x=>x.innerText.replace(/\\n/g," ")).join(" | ")'));
        await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("温湿度模组"))', 8000, 'temp node');
        await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("雷达模组"))', 20000, 'radar auto-discovered');
        await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("雷达模组") && x.innerText.includes("UART2") && x.innerText.includes("在线"))', 15000, 'radar UART2 online');
        await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("温湿度模组") && x.innerText.includes("UART3") && x.innerText.includes("在线"))', 15000, 'AHT20 UART3 online');
        await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && /设备：CH2.*雷达/.test((document.querySelector(".aipi-caps")||{}).innerText || "")', 15000, 'CH2 radar in device panel');
        await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && (document.querySelector(".aipi-caps")||{}).innerText.includes("设备：CH3")', 15000, 'CH3 AHT20 in device panel');
        await sleep(2500);
        console.log('CAPS_TEXT ' + JSON.stringify(await ev('(document.querySelector(".aipi-caps")||{}).innerText||""')));
        console.log('STATES_API ' + await ev('typeof (window.aipiDesktop.w2.states)'));
        console.log('STATES_NOW ' + JSON.stringify(await ev('window.aipiDesktop.w2.states({timeoutMs:2000}).then(x=>x)')).slice(0, 1600));
        await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && /设备：CH3.*温湿度.*温度/.test((document.querySelector(".aipi-caps")||{}).innerText || "")', 15000, 'CH3 AHT20 + live temperature in device panel');
        console.log('CAPS_TEXT ' + JSON.stringify(await ev('(document.querySelector(".aipi-caps")||{}).innerText||""')));
        console.log('PASS UI readback: CH2 雷达自动上画布 UART2 在线；CH3 AHT20 自动对齐 UART3 在线；显示实时温度');
        await shot('aht20-rgb-real-discovered.png');

        const push1 = async (label) => {
            const t0 = Date.now();
            const c = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("下发到设备")); if(!b) return "missing"; if(b.disabled) return "disabled"; b.click(); return "clicked"; })()');
            if (c !== 'clicked') throw new Error(label + ' push: ' + c);
            await waitEval('(document.body.innerText || "").includes("已热加载 slot")', 12000, label + ' hot reload toast');
            await sleep(200);
            const out = { elapsedMs: Date.now() - t0, toast: await ev('(document.querySelector(".aipi-toast")||{}).innerText||""') };
            console.log(label + '_PUSH ' + JSON.stringify(out));
            return out;
        };
        await push1('cold');
        const info1 = JSON.parse(await ev('window.aipiDesktop.w2.info().then(x=>JSON.stringify(x))'));
        const st1 = JSON.parse(await ev('window.aipiDesktop.w2.status().then(x=>JSON.stringify(x))'));
        console.log('COLD_READBACK ' + JSON.stringify({ info: info1.response?.result, status: st1.response?.result }));
        await shot('aht20-rgb-real-cold.png');

        // 把阈值从 3300 改到 3000（当前温度约 3245，应走高温分支）
        const changed = await ev(`(() => {
            const labels=[...document.querySelectorAll('.aipi-w1row label')];
            const l=labels.find(x=>(x.innerText||'').includes('温度 > raw'));
            const inp=l && l.querySelector('input');
            if(!inp) return 'missing';
            const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
            set.call(inp,'3000');
            inp.dispatchEvent(new Event('input',{bubbles:true}));
            inp.dispatchEvent(new Event('change',{bubbles:true}));
            return 'set';
        })()`);
        if (changed !== 'set') throw new Error('threshold input: ' + changed);
        await sleep(300);
        await push1('hot');
        await sleep(1600);
        const info2 = JSON.parse(await ev('window.aipiDesktop.w2.info().then(x=>JSON.stringify(x))'));
        const st2 = JSON.parse(await ev('window.aipiDesktop.w2.status().then(x=>JSON.stringify(x))'));
        console.log('HOT_READBACK ' + JSON.stringify({ info: info2.response?.result, status: st2.response?.result }));
        if (!st2.response?.result || st2.response.result.faults !== 0 || st2.response.result.runs < 1) {
            throw new Error('hot branch VM fault: ' + JSON.stringify(st2.response?.result));
        }
        console.log('PASS UI temp-led: 阈值 3300→3000 热加载两次（CMP 高温/低温分支），runs/faults 正常');
        await shot('aht20-rgb-real-hot.png');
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

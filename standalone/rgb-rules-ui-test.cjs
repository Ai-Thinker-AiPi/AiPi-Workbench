'use strict';

/** 真机 UI 验收：内置 RGB（Hub 默认能力）+ 任意传感器规则 + AND/OR/NOT 编辑器 + 热加载。 */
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
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'aipi-rgbrules-'));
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
                new Promise((_, reject) => setTimeout(() => reject(new Error('CDP eval timeout')), 8000)),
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
        await sleep(800);
        const body0 = await ev('document.body.innerText || ""');
        if (!body0.includes('温湿度模组')) throw new Error('demo node missing');
        if (!body0.includes('板载 RGB · 内置')) throw new Error('Hub builtin RGB block missing');
        if (!body0.includes('规则引擎参数')) throw new Error('rule engine params missing: ' + body0.slice(0, 800));
        const cards = await ev('[...document.querySelectorAll(".aipi-card")].map(x=>(x.innerText||"").replace(/\\n/g," ")).join(" | ")');
        if (cards.includes('板载 RGB 灯')) throw new Error('onboard RGB still in left plugin palette: ' + cards);
        const groups0 = await ev('[...document.querySelectorAll(".aipi-lgroup")].map(x=>(x.innerText||"").replace(/\\n/g," | ")).join(" || ")');
        if (!/条件：温度 > 33\.0°C/.test(groups0) || !/温度 ≤ 33\.0°C/.test(groups0)) throw new Error('condition summaries missing: ' + groups0);
        if (!groups0.includes('设置板载 RGB')) throw new Error('builtin action label missing: ' + groups0);
        console.log('PASS UI builtin: 左侧无板载 RGB 插件；Hub 显示「板载 RGB · 内置」；2 条规则 + 温度条件摘要可见');

        const conn = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("连接设备")); if(!b) return "missing"; if(b.disabled) return "disabled"; b.click(); return "clicked"; })()');
        if (conn !== 'clicked') throw new Error('connect: ' + conn);
        await waitEval('(document.body.innerText || "").includes("底板已连接")', 12000, 'connected');
        await sleep(3000);
        await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("雷达模组") && x.innerText.includes("UART2") && x.innerText.includes("在线"))', 20000, 'radar UART2 online');
        await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("温湿度模组") && x.innerText.includes("UART3") && x.innerText.includes("在线"))', 20000, 'AHT20 UART3 online');
        console.log('CAPS_EARLY ' + JSON.stringify(await ev('(document.querySelector(".aipi-caps")||{}).innerText||""')));
        await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && /温度 3\\d\\.\\d °C/.test((document.querySelector(".aipi-caps")||{}).innerText || "")', 15000, 'live temperature');
        console.log('PASS UI readback: 温湿度 UART3 在线 + 实时温度；雷达 UART2 在线');

        const push = async (label) => {
            const t0 = Date.now();
            const c = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("下发到设备")); if(!b) return "missing"; if(b.disabled) return "disabled"; b.click(); return "clicked"; })()');
            if (c !== 'clicked') throw new Error(label + ' push: ' + c);
            try {
                await waitEval('(document.body.innerText || "").includes("已热加载 slot")', 12000, label + ' hot reload toast');
            } catch (e) {
                console.log('PUSH_TIMEOUT_TOAST ' + JSON.stringify(await ev('(document.querySelector(".aipi-toast")||{}).innerText||""')));
                console.log('PUSH_TIMEOUT_BODY ' + JSON.stringify(await ev('(document.body.innerText||"").slice(-900)')));
                throw e;
            }
            await sleep(250);
            console.log(label + '_PUSH ' + JSON.stringify({ elapsedMs: Date.now() - t0, toast: await ev('(document.querySelector(".aipi-toast")||{}).innerText||""') }));
        };
        await push('cold');
        await sleep(1600);
        let info = JSON.parse(await ev('window.aipiDesktop.w2.info().then(x=>JSON.stringify(x))'));
        let st = JSON.parse(await ev('window.aipiDesktop.w2.status().then(x=>JSON.stringify(x))'));
        console.log('COLD_READBACK ' + JSON.stringify({ info: info.response?.result, status: st.response?.result }));
        if (!st.response?.result || st.response.result.faults !== 0 || st.response.result.runs < 1) throw new Error('cold VM fault: ' + JSON.stringify(st.response?.result));
        await shot('rgb-rules-ui-cold.png');

        // 通过规则编辑器把第一条条件 3300 → 3000（当前约 31.5°C，将走高温红分支）。
        const edit = await ev(`(() => {
            const b=[...document.querySelectorAll('.aipi-ruleedit')].find(x=>(x.getAttribute('title')||'').includes('编辑规则'));
            if(!b) return 'no-edit';
            b.click(); return 'ok';
        })()`);
        if (edit !== 'ok') throw new Error('edit button: ' + edit);
        await waitEval('!!document.querySelector(".aipi-ruledraft")', 5000, 'rule draft');
        const draftText = await ev('(document.querySelector(".aipi-ruledraft")||{}).innerText||""');
        if (!draftText.includes('条件组') || !draftText.includes('内置：板载 RGB 灯')) throw new Error('editor missing condition builder: ' + draftText);
        const set = await ev(`(() => {
            const inputs=[...document.querySelectorAll('.aipi-ruledraft input[type=number]')].filter(x=>!x.closest('.aipi-w1row'));
            const inp=inputs[0]; if(!inp) return 'no-input';
            const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
            setter.call(inp,'3000');
            inp.dispatchEvent(new Event('input',{bubbles:true}));
            inp.dispatchEvent(new Event('change',{bubbles:true}));
            return String(inp.value);
        })()`);
        if (set !== '3000') throw new Error('edit condition value: ' + set);
        const saved = await ev(`(() => { const b=[...document.querySelectorAll('.aipi-ruledraft button')].find(x=>(x.innerText||'').trim()==='保存'); if(b) b.click(); return !!b; })()`);
        if (!saved) throw new Error('save rule button missing');
        await waitEval('!document.querySelector(".aipi-ruledraft")', 5000, 'draft closed');
        await sleep(250);
        const groups1 = await ev('[...document.querySelectorAll(".aipi-lgroup")].map(x=>(x.innerText||"").replace(/\\n/g," | ")).join(" || ")');
        if (!/条件：温度 > 30\.0°C/.test(groups1)) throw new Error('edited condition not saved: ' + groups1);
        await push('hot');
        await sleep(1600);
        info = JSON.parse(await ev('window.aipiDesktop.w2.info().then(x=>JSON.stringify(x))'));
        st = JSON.parse(await ev('window.aipiDesktop.w2.status().then(x=>JSON.stringify(x))'));
        console.log('HOT_READBACK ' + JSON.stringify({ info: info.response?.result, status: st.response?.result }));
        if (!st.response?.result || st.response.result.faults !== 0 || st.response.result.runs < 1) throw new Error('hot VM fault: ' + JSON.stringify(st.response?.result));
        await shot('rgb-rules-ui-hot.png');
        const errors = await ev('JSON.stringify((window.__AIPI_STANDALONE__&&window.__AIPI_STANDALONE__.errors)||[])');
        if (errors !== '[]') throw new Error('runtime errors: ' + errors);
        console.log('PASS UI rgb-rules: 内置能力 + 条件编辑（温度 3300→3000）+ 免复位热加载，runs 正常 faults=0');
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

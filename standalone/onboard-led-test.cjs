'use strict';

/**
 * 板载 WS2812 工作台端到端 UI 测试（P0）：
 * 打开 onboard-rgb 工程 → 改规则颜色 → 连接 → 画布节点在线 → 下发 → 回读。
 *
 * 默认走 mock（AIPI_WORKBENCH_TEST_W2_MOCK=1）；传 --real 走真实 COM17 与官方固件。
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const APP_DIR = __dirname;
const REAL = process.argv.includes('--real');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
    return new Promise((resolve, reject) => {
        const s = net.createServer();
        s.on('error', reject);
        s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    });
}

(async () => {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'aipi-onboardled-'));
    const port = await freePort();
    const electron = require(path.join(APP_DIR, 'node_modules', 'electron'));
    const env = { ...process.env, AIPI_WORKBENCH_USER_DATA: userData };
    if (!REAL) env.AIPI_WORKBENCH_TEST_W2_MOCK = '1';
    else delete env.AIPI_WORKBENCH_TEST_W2_MOCK;
    delete env.ELECTRON_RUN_AS_NODE;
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
            const r = await Promise.race([
                send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }),
                new Promise((_, reject) => setTimeout(() => reject(new Error('CDP eval timeout: ' + expression.slice(0, 80))), 6000)),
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
        await sleep(700);

        const nodeText = await ev('[...document.querySelectorAll(".aipi-node")].map(x=>x.innerText).join(" | ")');
        if (!nodeText.includes('板载 RGB 灯') || !nodeText.includes('板载离线')) throw new Error('initial LED node state: ' + nodeText);
        const logicText0 = await ev('document.querySelector(".aipi-logic-body").innerText');
        if (!logicText0.includes('周期触发') || !logicText0.includes('设置板载灯') || !logicText0.includes('color=red')) {
            throw new Error('initial LED rule text: ' + logicText0.slice(0, 600));
        }
        if (!logicText0.includes('板载 RGB 参数') || logicText0.includes('阈值 3000')) {
            throw new Error('LED parameter row not switched: ' + logicText0.slice(0, 400));
        }
        console.log('PASS UI onboard LED initial: 板载离线 + 周期触发→设置板载灯(color=red) + 板载 RGB 参数');

        // 用规则卡片上的编辑按钮把颜色改成绿色（画布写动作逻辑）
        const editClicked = await ev('(() => { const b=document.querySelector(".aipi-ruleedit"); if(!b) return "missing"; b.click(); return "clicked"; })()');
        if (editClicked !== 'clicked') throw new Error('rule edit button: ' + editClicked);
        await waitEval('!!document.querySelector(".aipi-ruledraft")', 4000, 'rule editor');
        const colorSet = await ev(`(() => {
            const sel=[...document.querySelectorAll('.aipi-ruledraft select')].find(x=>[...x.options].some(o=>o.value==='green'));
            if(!sel) return 'missing';
            const setter=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set;
            setter.call(sel,'green'); sel.dispatchEvent(new Event('change',{bubbles:true}));
            return sel.value;
        })()`);
        if (colorSet !== 'green') throw new Error('color select: ' + colorSet);
        await sleep(200);
        const saved = await ev(`(() => { const b=[...document.querySelectorAll('.aipi-ruledraft button')].find(x=>(x.innerText||'').trim()==='保存'); if(!b) return 'missing'; b.click(); return 'clicked'; })()`);
        if (saved !== 'clicked') throw new Error('save rule: ' + saved);
        await waitEval('document.querySelector(".aipi-logic-body").innerText.includes("color=green")', 4000, 'rule color saved');
        console.log('PASS UI rule edit: color red → green via rule editor');
        await shot(REAL ? 'onboard-rgb-real-edited.png' : 'onboard-rgb-mock-edited.png');

        const c1 = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("连接设备")); if(!b) return "missing"; if(b.disabled) return "disabled"; b.click(); return "clicked"; })()');
        if (c1 !== 'clicked') throw new Error('connect button: ' + c1);
        await waitEval('(document.body.innerText || "").includes("底板已连接")', 8000, 'connected');
        await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("板载在线"))', 8000, 'LED node online');
        console.log('PASS UI canvas state: 连接后节点显示 板载在线');
        await shot(REAL ? 'onboard-rgb-real-online.png' : 'onboard-rgb-mock-online.png');

        const tPush = Date.now();
        const c2 = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("下发到设备")); if(!b) return "missing"; if(b.disabled) return "disabled"; b.click(); return "clicked"; })()');
        if (c2 !== 'clicked') throw new Error('push button: ' + c2);
        try {
            await waitEval('/已(安装|热加载) slot/.test(document.body.innerText || "")', 12000, 'UI install/hot reload message');
        } catch (e) {
            console.error('DEBUG toast:', await ev('(document.querySelector(".aipi-toast")||{}).innerText||""'));
            console.error('DEBUG caps:', await ev('(document.querySelector(".aipi-caps")||{}).innerText||""'));
            console.error('DEBUG errors:', await ev('JSON.stringify((window.__AIPI_STANDALONE__&&window.__AIPI_STANDALONE__.errors)||[])'));
            try { await shot(REAL ? 'onboard-rgb-real-push-fail.png' : 'onboard-rgb-mock-push-fail.png'); } catch { /* ignore */ }
            throw e;
        }
        console.log('PASS UI push: 下发到设备 → compileOffline(onboard-led) → prepare/.run → activate → reload/reboot');
        if (REAL) {
            // 真机：支持 program.reload 则免重启生效；旧固件自动回退 reboot + 自动重连。两条路都等回读。
            await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && /slot \\d+ · (VALID|PENDING)/.test((document.querySelector(".aipi-caps")||{}).innerText || "")', 45000, 'hot reload or auto reconnect slot readback');
            await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && (document.querySelector(".aipi-caps")||{}).innerText.includes("运行：running")', 15000, 'hot reload or auto reconnect running readback');
            await waitEval('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("板载在线"))', 8000, 'hot reload or auto reconnect LED online');
            const outcome = { elapsedMs: Date.now() - tPush, toast: await ev('(document.querySelector(".aipi-toast")||{}).innerText||""') };
            console.log('PUSH_OUTCOME ' + JSON.stringify(outcome));
            if (process.argv.includes('--expect-hot') && outcome.elapsedMs > 3000) {
                throw new Error('expected hot reload <3000ms, took ' + outcome.elapsedMs + 'ms: ' + outcome.toast);
            }
            console.log(outcome.elapsedMs <= 3000
                ? 'PASS UI hot reload: 免重启生效并回读 VALID/running'
                : 'PASS UI auto reconnect: 设备重启后自动重连并回读 VALID/running');
        } else {
            await sleep(600);
            const c3 = await ev('(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.innerText||"").includes("连接设备")); if(!b) return "missing"; b.click(); return "clicked"; })()');
            if (c3 !== 'clicked') throw new Error('reconnect button: ' + c3);
            await waitEval('(document.body.innerText || "").includes("底板已连接")', 8000, 'reconnected');
            await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && /slot \\d+ · (VALID|PENDING)/.test((document.querySelector(".aipi-caps")||{}).innerText || "")', 12000, 'slot readback');
            await waitEval('(document.querySelector(".aipi-caps")||{}).innerText && (document.querySelector(".aipi-caps")||{}).innerText.includes("运行：running")', 12000, 'running readback');
        }
        if (!(await ev('[...document.querySelectorAll(".aipi-node")].some(x=>x.innerText.includes("板载在线"))'))) throw new Error('LED node not online after reconnect');
        const info = JSON.parse(await ev('window.aipiDesktop.w2.info().then(x=>JSON.stringify(x))'));
        const st = JSON.parse(await ev('window.aipiDesktop.w2.status().then(x=>JSON.stringify(x))'));
        console.log('READBACK ' + JSON.stringify({ info: info.response?.result, status: st.response?.result }));
        console.log('PASS UI reconnect readback: slot VALID/PENDING + 运行 running + 板载在线');
        await shot(REAL ? 'onboard-rgb-real-readback.png' : 'onboard-rgb-mock-readback.png');

        // 回归：点选连接线后按 Delete/Backspace 断开，不应抛运行时错误（历史上 onKey 里 const t 遮蔽了翻译函数 t）。
        const wireClicked = await ev(`(() => {
            const hit=document.querySelector('.aipi-wire-hit');
            if(!hit) return false;
            hit.dispatchEvent(new MouseEvent('click',{bubbles:true}));
            return true;
        })()`);
        if (!wireClicked) throw new Error('wire hit target missing');
        await sleep(150);
        await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',bubbles:true}))`);
        await waitEval(`(document.body.innerText||'').includes('已断开连接')`, 3000, 'wire delete toast');
        const runtimeErrors = await ev(`((window.__AIPI_STANDALONE__ && window.__AIPI_STANDALONE__.errors) || []).slice()`);
        if (runtimeErrors.length) throw new Error('runtime errors after wire delete: ' + JSON.stringify(runtimeErrors).slice(0, 500));
        const wireCount = await ev(`document.querySelectorAll('.aipi-wire:not(.tmp)').length`);
        if (wireCount !== 0) throw new Error('wire still drawn after Delete: ' + wireCount);
        console.log('PASS UI keyboard wire delete: 点选连接线 + Delete → 已断开连接，无运行时错误');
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

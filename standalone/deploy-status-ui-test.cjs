'use strict';

/**
 * Deploy-status / dialog / drawer regression (mock device only; no real serial port):
 * - fresh connection with editor rules must not pretend they are already deployed (pending badge);
 * - old-firmware fallback stays "pending readback" (covered by relay-readback-ui-test.cjs);
 * - with the mock reload extension, hot reload confirmation clears the pending badge;
 * - deploy dialog traps Tab, Escape closes it and returns focus;
 * - a closed AI drawer is inert / aria-hidden and not keyboard reachable.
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
function cleanEnv() {
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
        if (/^DSH_/i.test(k) || k === 'ELECTRON_RUN_AS_NODE' || k === 'AIPI_WORKBENCH_USER_DATA') continue;
        env[k] = v;
    }
    return env;
}

(async () => {
    const userData = fs.mkdtempSync(path.join(APP_DIR, '.deploy-status-'));
    fs.writeFileSync(path.join(userData, 'autosave.aipi'), JSON.stringify({
        format: 'aipi-workbench-project', version: 1, meta: { name: 'deploy-status-test' },
        host: { id: 'aipi-hub', uarts: 6 },
        nodes: [
            { uid: 'n0', pluginId: 'aipi-hub', x: 420, y: 180, rot: 0, uart: null, side: 'right' },
            { uid: 'n1', pluginId: 'axk-light', x: 80, y: 100, rot: 0, uart: 2, side: 'right', ddcpPluginId: 3 },
        ],
        logic: { rules: [{
            id: 'deploy-status-rule', source: 'tick', event: 'tick',
            then: [{ uart: 2, action: 'light.set', args: { on: true } }],
        }] },
        offline: { periodMs: 1000 },
        // 不写 view.chatHidden：新默认应为关闭（抽屉 inert / aria-hidden）。
    }, null, 2));
    const port = await freePort();
    const env = cleanEnv();
    env.AIPI_WORKBENCH_USER_DATA = userData;
    env.AIPI_WORKBENCH_TEST_W2_MOCK = '1';
    env.AIPI_WORKBENCH_TEST_W2_CH = '1';
    env.AIPI_WORKBENCH_TEST_W2_RELOAD = '1';
    const proc = spawn(require('electron'), ['--no-sandbox', '--remote-debugging-port=' + port, '.'], {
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
            const id = ++seq;
            pending.set(id, resolve);
            ws.send(JSON.stringify({ id, method, params }));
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
        await send('Runtime.enable');
        await waitEval('!!document.querySelector(".aipi-wb")', 15000, 'UI ready');
        await waitEval(`(document.querySelector('.aipi-lgroup') || {}).innerText?.includes('继电器')`, 8000, 'seeded rule restored');

        // 1) 初始规则未下发：徽标必须提示待确认；旧工程缺 view.chatHidden 时抽屉默认关闭。
        const initial = JSON.parse(await ev(`JSON.stringify({
            badge: (document.querySelector('.aipi-deploy-badge') || {}).innerText || '',
            closed: !!document.querySelector('#aipi-chat-drawer.closed'),
            inert: !!document.querySelector('#aipi-chat-drawer') && document.querySelector('#aipi-chat-drawer').inert === true,
            ariaHidden: (document.querySelector('#aipi-chat-drawer') || {}).getAttribute?.('aria-hidden') || '',
            expanded: (document.querySelector('.aipi-chat-toggle') || {}).getAttribute?.('aria-expanded') || '',
        })`));
        if (initial.badge !== '1') throw new Error('初始未下发规则应显示待确认徽标: ' + JSON.stringify(initial));
        if (!initial.closed || !initial.inert || initial.ariaHidden !== 'true' || initial.expanded !== 'false') {
            throw new Error('关闭抽屉未从键盘/辅助技术隐藏: ' + JSON.stringify(initial));
        }
        const opened = await ev(`(() => {
            const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('AI 助手'));
            if (!b) return 'missing';
            b.click(); return 'clicked';
        })()`);
        if (opened !== 'clicked') throw new Error('AI toggle: ' + opened);
        await waitEval(`(() => { const d = document.querySelector('#aipi-chat-drawer'); return !!d && !d.classList.contains('closed') && d.inert === false && d.getAttribute('aria-hidden') === 'false'; })()`, 5000, 'drawer open and interactive');
        await ev(`document.querySelector('.aipi-chat-toggle').click(); true`);
        await waitEval(`(() => { const d = document.querySelector('#aipi-chat-drawer'); return d.classList.contains('closed') && d.inert === true && d.getAttribute('aria-hidden') === 'true'; })()`, 5000, 'drawer closed and inert again');
        console.log('PASS drawer: closed → inert + aria-hidden; open → interactive; closed again');

        // 2) 未连接时点下发：明确报错；焦点陷阱生效，Escape 关闭并把焦点还给触发按钮。
        const openDialog = await ev(`(() => {
            const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('下发到设备'));
            if (!b) return 'missing';
            b.focus(); b.click();
            return 'clicked';
        })()`);
        if (openDialog !== 'clicked') throw new Error('open deploy dialog: ' + openDialog);
        await waitEval(`!!document.querySelector('.aipi-deploy-dialog') && (document.querySelector('.aipi-deploy-result.err') || {}).innerText?.includes('设备未连接')`, 5000, 'disconnected deploy error');
        const focus = JSON.parse(await ev(`JSON.stringify({
            inside: !!document.activeElement.closest('.aipi-deploy-dialog'),
            role: (document.querySelector('.aipi-deploy-dialog') || {}).getAttribute?.('role') || '',
        })`));
        if (!focus.inside || focus.role !== 'dialog') throw new Error('dialog did not take focus: ' + JSON.stringify(focus));
        const trap = JSON.parse(await ev(`(() => {
            const dlg = document.querySelector('.aipi-deploy-dialog');
            const els = [...dlg.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetWidth > 0 || el.offsetHeight > 0);
            const first = els[0], last = els[els.length - 1];
            last.focus();
            last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
            const forward = document.activeElement === first;
            first.focus();
            first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
            const backward = document.activeElement === last;
            return JSON.stringify({ count: els.length, forward, backward });
        })()`));
        if (trap.count < 2 || !trap.forward || !trap.backward) throw new Error('focus trap failed: ' + JSON.stringify(trap));
        await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); true`);
        await waitEval('!document.querySelector(".aipi-deploy-dialog")', 5000, 'Escape closes deploy dialog');
        const returned = await ev(`!!(document.activeElement && (document.activeElement.innerText || '').includes('下发到设备'))`);
        if (!returned) throw new Error('Escape 关闭后焦点没有回到下发按钮');
        await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true })); true`);
        await waitEval(`!!document.querySelector('.aipi-deploy-dialog') && (document.querySelector('.aipi-deploy-result.err') || {}).innerText?.includes('设备未连接')`, 5000, 'Ctrl+Enter starts deploy flow');
        await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); true`);
        await waitEval('!document.querySelector(".aipi-deploy-dialog")', 5000, 'Escape closes Ctrl+Enter dialog');
        console.log('PASS dialog: error is explicit, Tab is trapped, Ctrl+Enter starts deploy, Escape closes and restores focus');

        // 3) 连上“未安装任何程序”的模拟设备：不能因为连接成功就清掉待确认徽标。
        const connected = await ev(`(() => {
            const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('连接设备'));
            if (!b) return 'missing';
            b.click(); return 'clicked';
        })()`);
        if (connected !== 'clicked') throw new Error('connect: ' + connected);
        await waitEval(`(document.body.innerText || '').includes('底板已连接')`, 12000, 'mock connected');
        await waitEval(`(document.querySelector('.aipi-caps') || {}).innerText?.includes('CH2 · 继电器 · 在线')`, 15000, 'relay discovered');
        await waitEval(`(document.querySelector('.aipi-caps') || {}).innerText?.includes('未发现已安装槽位')`, 10000, 'empty program readback');
        const afterConnect = JSON.parse(await ev(`JSON.stringify({
            badge: (document.querySelector('.aipi-deploy-badge') || {}).innerText || '',
            program: ((document.querySelector('.aipi-caps') || {}).innerText || '').split('\\n').find((x) => x.includes('程序：')) || '',
        })`));
        if (afterConnect.badge !== '1') throw new Error('连接空设备不应清除待确认徽标: ' + JSON.stringify(afterConnect));
        console.log('PASS baseline: fresh connect leaves pending badge ({badge:1}) with ' + JSON.stringify(afterConnect.program));

        // 4) 模拟新固件热加载 + 回读确认成功：四步全完成，待确认徽标消失。
        const pushed = await ev(`(() => {
            const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('下发到设备'));
            if (!b) return 'missing';
            b.focus(); b.click();
            return 'clicked';
        })()`);
        if (pushed !== 'clicked') throw new Error('deploy click: ' + pushed);
        try {
            await waitEval(`(() => {
                const el = document.querySelector('.aipi-deploy-result.ok');
                return !!el && /已热加载 slot/.test(el.innerText || '') && !document.querySelector('.aipi-deploy-stepnow');
            })()`, 20000, 'hot reload confirmed');
        } catch (e) {
            console.error('DEPLOY_DEBUG ' + await ev(`JSON.stringify({
                cls: (document.querySelector('.aipi-deploy-result') || {}).className || '',
                text: (document.querySelector('.aipi-deploy-result') || {}).innerText || '',
                steps: [...document.querySelectorAll('.aipi-deploy-step .st')].map((x) => x.innerText),
                toast: (document.querySelector('.aipi-toast') || {}).innerText || '',
            })`));
            throw e;
        }
        const done = JSON.parse(await ev(`JSON.stringify({
            text: (document.querySelector('.aipi-deploy-result.ok') || {}).innerText || '',
            steps: [...document.querySelectorAll('.aipi-deploy-step .st')].map((x) => (x.innerText || '').trim()),
            badge: !!document.querySelector('.aipi-deploy-badge'),
            program: ((document.querySelector('.aipi-caps') || {}).innerText || '').split('\\n').find((x) => x.includes('程序：')) || '',
        })`));
        if (done.steps.join('|') !== '完成|完成|完成|完成') throw new Error('回读确认成功后步骤未全部完成: ' + JSON.stringify(done));
        if (done.badge) throw new Error('回读确认后待确认徽标未清除: ' + JSON.stringify(done));
        if (!/VALID/.test(done.program) || !/seq 1/.test(done.program)) throw new Error('设备回读不是新程序: ' + JSON.stringify(done));
        console.log('PASS deploy: hot reload + readback confirmed → baseline clears the badge; ' + JSON.stringify(done.program));
        console.log('DEPLOY_OK ' + JSON.stringify(done.text));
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

'use strict';

/**
 * Relay readback UI regression: mock W2 device reports aipi-relay on CH2; connecting must
 * auto-add the relay node (axk-light) on UART2 online and list it in the device panel.
 * Uses the mock device only (no serialport / no real hardware).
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

function cleanEnv() {
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
        if (/^DSH_/i.test(k) || k === 'ELECTRON_RUN_AS_NODE') continue;
        if (k === 'AIPI_WORKBENCH_USER_DATA') continue;
        env[k] = v;
    }
    return env;
}

(async () => {
    const userData = fs.mkdtempSync(path.join(__dirname, '.relay-readback-'));
    fs.writeFileSync(path.join(userData, 'autosave.aipi'), JSON.stringify({
        format: 'aipi-workbench-project',
        version: 1,
        meta: { name: 'relay-readback-test' },
        host: { id: 'aipi-hub', uarts: 6 },
        nodes: [{ uid: 'n0', pluginId: 'aipi-hub', x: 420, y: 180, rot: 0, uart: null, side: 'right' }],
        logic: { rules: [] },
    }, null, 2));
    const port = await freePort();
    const electron = require('electron');
    const env = cleanEnv();
    env.AIPI_WORKBENCH_USER_DATA = userData;
    env.AIPI_WORKBENCH_TEST_W2_MOCK = '1';
    env.AIPI_WORKBENCH_TEST_W2_CH = '1';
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
            try {
                page = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((t) => t.type === 'page');
            } catch { /* retry */ }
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
        await sleep(700);
        const clicked = await ev(`(() => {
            const b = [...document.querySelectorAll("button")].find((x) => (x.innerText || "").includes("连接设备"));
            if (!b) return "missing";
            if (b.disabled) return "disabled";
            b.click();
            return "clicked";
        })()`);
        if (clicked !== 'clicked') throw new Error('connect: ' + clicked);
        await waitEval('(document.body.innerText || "").includes("底板已连接")', 12000, 'connected');
        await waitEval(`[...document.querySelectorAll(".aipi-node")].some((x) => {
            const t = x.innerText || "";
            return t.includes("灯 / 继电器") && t.includes("UART2") && t.includes("在线");
        })`, 15000, 'relay node auto-added on UART2 online');
        await waitEval(`(document.querySelector(".aipi-caps") || {}).innerText?.includes("设备：CH2 · 继电器 · 在线")`, 15000, 'CH2 relay in device panel');
        const capsText = await ev('(document.querySelector(".aipi-caps") || {}).innerText || ""');
        const nodeText = await ev('[...document.querySelectorAll(".aipi-node")].map((x) => x.innerText.replace(/\\n/g, " ")).join(" | ")');
        if (!/继电器\s+0/.test(capsText)) throw new Error('relay live value missing: ' + capsText);
        console.log('PASS relay readback: CH2 aipi-relay → axk-light node UART2 online; live value 继电器 0');

        // 通用动作：新建规则 → 选择外接继电器作为执行器 → 保存 → 下发（AXK-RUN v3 显式通道）
        const add = await ev(`(() => {
            const b = [...document.querySelectorAll("button")].find((x) => (x.innerText || "").trim() === "＋ 规则");
            if (!b) return "missing";
            b.click(); return "clicked";
        })()`);
        if (add !== 'clicked') throw new Error('add rule: ' + add);
        await waitEval('!!document.querySelector(".aipi-ruledraft")', 5000, 'rule draft');
        const draft0 = JSON.parse(await ev(`JSON.stringify({
            groups: document.querySelectorAll('.rd-group').length,
            text: (document.querySelector('.aipi-ruledraft') || {}).innerText || '',
            preview: (document.querySelector('.rd-prev-text') || {}).innerText || '',
        })`));
        if (draft0.groups !== 0 || draft0.text.includes('组 1') || !draft0.preview.includes('有人靠近') || !draft0.preview.includes('就')) {
            throw new Error('empty draft should not show condition group: ' + JSON.stringify(draft0));
        }
        const addCond = await ev(`(() => {
            const b = [...document.querySelectorAll('.aipi-ruledraft button')].find((x) => (x.innerText || '').includes('添加条件'));
            if (!b) return 'missing';
            b.click(); return 'clicked';
        })()`);
        if (addCond !== 'clicked') throw new Error('add condition: ' + addCond);
        await sleep(200);
        const draft1 = JSON.parse(await ev(`JSON.stringify({
            groups: document.querySelectorAll('.rd-group').length,
            ors: document.querySelectorAll('.rd-or').length,
            text: (document.querySelector('.aipi-ruledraft') || {}).innerText || '',
            preview: (document.querySelector('.rd-prev-text') || {}).innerText || '',
        })`));
        if (draft1.groups !== 1 || draft1.ors !== 0 || draft1.text.includes('组 1') || !draft1.preview.includes('并且满足')) {
            throw new Error('single condition group UI unexpected: ' + JSON.stringify(draft1));
        }
        const addOr = await ev(`(() => {
            const b = [...document.querySelectorAll('.aipi-ruledraft button')].find((x) => (x.innerText || '').includes('添加“或”条件组'));
            if (!b) return 'missing';
            b.click(); return 'clicked';
        })()`);
        if (addOr !== 'clicked') throw new Error('add or group: ' + addOr);
        await sleep(200);
        const draft2 = JSON.parse(await ev(`JSON.stringify({
            groups: document.querySelectorAll('.rd-group').length,
            ors: [...document.querySelectorAll('.rd-or')].map((x) => (x.innerText || '').trim()).join('|'),
            preview: (document.querySelector('.rd-prev-text') || {}).innerText || '',
        })`));
        if (draft2.groups !== 2 || draft2.ors !== '或者' || !draft2.preview.includes('）或（')) {
            throw new Error('or group UI unexpected: ' + JSON.stringify(draft2));
        }
        try {
            const shot = await send('Page.captureScreenshot', { format: 'png' });
            const shotFile = path.join(os.tmpdir(), 'rule-editor-redesign-20261224.png');
            fs.writeFileSync(shotFile, Buffer.from(shot.result.data, 'base64'));
            console.log('SHOT ' + shotFile);
        } catch { /* screenshot optional */ }
        const targetSet = await ev(`(() => {
            const s = document.querySelector('.aipi-ruledraft select[aria-label="执行器"]');
            if (!s) return 'no-target-select';
            const opt = [...s.options].find((o) => (o.textContent || '').includes('UART2'));
            if (!opt) return 'no-uart2-option: ' + [...s.options].map((o) => o.textContent).join('|');
            const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
            setter.call(s, opt.value);
            s.dispatchEvent(new Event('change', { bubbles: true }));
            return opt.value;
        })()`);
        if (targetSet !== 'uart:2') throw new Error('select relay target: ' + targetSet);
        await sleep(250);
        const draftText = await ev('(document.querySelector(".aipi-ruledraft") || {}).innerText || ""');
        const previewText = await ev('(document.querySelector(".rd-prev-text") || {}).innerText || ""');
        if (!draftText.includes('外接执行器') || !draftText.includes('开') || !previewText.includes('打开 UART2')) {
            throw new Error('relay draft params/hint/preview missing: ' + JSON.stringify({ draftText, previewText }));
        }
        console.log('PASS rule editor: 空条件不显示假组；添加条件/或组按“当…满足…就…”展示，实时预览同步');
        const saved = await ev(`(() => {
            const b = [...document.querySelectorAll('.aipi-ruledraft button')].find((x) => (x.innerText || '').trim() === '保存');
            if (!b) return 'missing';
            b.click(); return 'clicked';
        })()`);
        if (saved !== 'clicked') throw new Error('save rule: ' + saved);
        await waitEval('!document.querySelector(".aipi-ruledraft")', 5000, 'rule draft closed');
        await waitEval(`[...document.querySelectorAll(".aipi-lgroup")].some((x) => {
            const t = x.innerText || "";
            return t.includes("开关灯 / 继电器") && t.includes("UART2");
        })`, 5000, 'relay action rule card');
        await sleep(1300);
        const auto = JSON.parse(fs.readFileSync(path.join(userData, 'autosave.aipi'), 'utf8'));
        const extRule = (auto.logic && auto.logic.rules || []).find((r) => r && Array.isArray(r.then) && r.then[0] && r.then[0].uart === 2);
        if (!extRule || extRule.then[0].action !== 'light.set' || extRule.then[0].args.on !== true) {
            throw new Error('external rule not persisted to autosave: ' + JSON.stringify(auto.logic));
        }
        console.log('PASS generic rule UI: 新建规则可选 UART2 继电器执行器 → 保存为外接执行器规则（可保存/导出 .run，autosave 已落盘）');
        const edit = await ev(`(() => {
            const b = [...document.querySelectorAll('.aipi-ruleedit')].find((x) => (x.getAttribute('title') || '').includes('编辑规则'));
            if (!b) return 'missing';
            b.click(); return 'clicked';
        })()`);
        if (edit !== 'clicked') throw new Error('edit external rule: ' + edit);
        await waitEval('!!document.querySelector(".aipi-ruledraft")', 5000, 'edit draft open');
        const editState = JSON.parse(await ev(`JSON.stringify({
            target: (document.querySelector('.aipi-ruledraft select.rd-target') || {}).value || '',
            text: (document.querySelector('.aipi-ruledraft') || {}).innerText || '',
        })`));
        if (editState.target !== 'uart:2' || !editState.text.includes('外接执行器')) throw new Error('edit external rule state: ' + JSON.stringify(editState));
        await ev(`(() => { const b = [...document.querySelectorAll('.aipi-ruledraft button')].find((x) => (x.innerText || '').trim() === '取消'); if (b) b.click(); return true; })()`);
        await waitEval('!document.querySelector(".aipi-ruledraft")', 5000, 'edit draft closed');
        console.log('PASS generic rule edit: 重新打开规则草稿保持 UART2 继电器执行器与外接参数');

        const preDeploy = JSON.parse(await ev(`JSON.stringify({
            badge: (document.querySelector('.aipi-deploy-badge') || {}).innerText || '',
        })`));
        if (preDeploy.badge !== '1') throw new Error('未下发规则应有待确认徽标: ' + JSON.stringify(preDeploy));

        const pushClick = await ev(`(() => {
            const b = [...document.querySelectorAll("button")].find((x) => (x.innerText || "").includes("下发到设备"));
            if (!b) return "missing";
            if (b.disabled) return "disabled";
            b.click(); return "clicked";
        })()`);
        if (pushClick !== 'clicked') throw new Error('push click: ' + pushClick);
        await waitEval(`(() => {
            const el = document.querySelector(".aipi-deploy-result.pending");
            return !!el && /程序已写入 slot/.test(el.innerText || "") && !document.querySelector(".aipi-deploy-stepnow");
        })()`, 12000, 'relay rule deploy pending readback confirmation');
        const deployState = JSON.parse(await ev(`JSON.stringify({
            text: (document.querySelector(".aipi-deploy-result.pending") || {}).innerText || "",
            ok: !!document.querySelector(".aipi-deploy-result.ok"),
            steps: [...document.querySelectorAll(".aipi-deploy-step .st")].map((x) => (x.innerText || "").trim()),
            badge: (document.querySelector(".aipi-deploy-badge") || {}).innerText || "",
        })`));
        if (deployState.ok || !/尚未确认成功/.test(deployState.text)) throw new Error('未确认回读却报成功: ' + JSON.stringify(deployState));
        if (deployState.steps.join('|') !== '完成|完成|等待重连|等待') throw new Error('回读未确认时步骤态不对: ' + JSON.stringify(deployState));
        if (deployState.badge !== '1') throw new Error('回读未确认时不应清除待确认徽标: ' + JSON.stringify(deployState));
        console.log('PASS deploy: 外接继电器规则可写入 AXK-RUN v3；未回读确认时停在 pending，不假报成功');
        const resultText = deployState.text;
        console.log('RESULT_TEXT ' + JSON.stringify(resultText));
        console.log('CAPS ' + JSON.stringify(capsText));
        console.log('NODES ' + nodeText);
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

'use strict';

/**
 * Rule-editor condition round-trip regression:
 * - an op:and condition with three children is shown as one AND group with three rows;
 * - saving without touching conditions preserves the original op-form structure (no silent data loss);
 * - after editing a displayed condition it is saved as the equivalent anyOf/allOf DNF.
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
    const userData = fs.mkdtempSync(path.join(APP_DIR, '.condition-editor-'));
    const originalCondition = {
        op: 'and',
        children: [
            { uart: 3, cap: 1, arg: 0, cmp: 'gt', value: 3000 },
            { uart: 3, cap: 1, arg: 0, cmp: 'gt', value: 3100 },
            { uart: 3, cap: 1, arg: 0, cmp: 'gt', value: 3200 },
        ],
    };
    fs.writeFileSync(path.join(userData, 'autosave.aipi'), JSON.stringify({
        format: 'aipi-workbench-project', version: 1, meta: { name: 'condition-editor-test' },
        host: { id: 'aipi-hub', uarts: 6 },
        nodes: [
            { uid: 'n0', pluginId: 'aipi-hub', x: 420, y: 180, rot: 0, uart: null, side: 'right' },
            { uid: 'n1', pluginId: 'axk-temp', x: 80, y: 100, rot: 0, uart: 3, side: 'right', ddcpPluginId: 2 },
        ],
        logic: { rules: [{
            id: 'three-term-rule', source: 'tick', event: 'tick', condition: originalCondition,
            then: [{ target: 'builtin:onboard-rgb', action: 'led.set', args: { on: true, color: 'red' } }],
        }] },
        offline: { periodMs: 1000 },
    }, null, 2));
    const port = await freePort();
    const env = cleanEnv();
    env.AIPI_WORKBENCH_USER_DATA = userData;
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
        const readRule = (id) => {
            const auto = JSON.parse(fs.readFileSync(path.join(userData, 'autosave.aipi'), 'utf8'));
            return ((auto.logic && auto.logic.rules) || []).find((r) => r && r.id === id);
        };
        await send('Runtime.enable');
        await waitEval('!!document.querySelector(".aipi-wb")', 15000, 'UI ready');
        await waitEval(`(document.querySelector('.aipi-lgroup') || {}).innerText?.includes('温度')`, 8000, 'rule restored');
        const card = await ev(`(document.querySelector('.aipi-lgroup') || {}).innerText || ''`);
        if ((card.match(/且/g) || []).length < 2 || !card.includes('32.0')) throw new Error('规则卡未展示三个条件: ' + JSON.stringify(card));

        const startEdit = await ev(`(() => {
            const b = document.querySelector('.aipi-ruleedit[title*="编辑规则"]');
            if (!b) return 'missing';
            b.click(); return 'clicked';
        })()`);
        if (startEdit !== 'clicked') throw new Error('edit rule: ' + startEdit);
        await waitEval('!!document.querySelector(".aipi-ruledraft")', 5000, 'rule draft');
        const draft = JSON.parse(await ev(`JSON.stringify({
            groups: document.querySelectorAll('.aipi-ruledraft .rd-group').length,
            rows: document.querySelectorAll('.aipi-ruledraft .rd-row').length,
            preview: (document.querySelector('.aipi-rd-prev-text') || document.querySelector('.rd-prev-text') || {}).innerText || '',
        })`));
        if (draft.groups !== 1 || draft.rows !== 3) throw new Error('op:and 三条件未展开成 1 组 3 行: ' + JSON.stringify(draft));
        const savedSame = await ev(`(() => {
            const b = [...document.querySelectorAll('.aipi-ruledraft button')].find((x) => (x.innerText || '').trim() === '保存');
            if (!b) return 'missing';
            b.click(); return 'clicked';
        })()`);
        if (savedSame !== 'clicked') throw new Error('save unchanged: ' + savedSame);
        await waitEval('!document.querySelector(".aipi-ruledraft")', 5000, 'draft closed after unchanged save');
        await sleep(1300);
        const same = readRule('three-term-rule');
        if (!same || JSON.stringify(same.condition) !== JSON.stringify(originalCondition)) {
            throw new Error('未改条件时 op:and 原结构被改写或丢失: ' + JSON.stringify(same && same.condition));
        }
        console.log('PASS condition editor: op:and ×3 is editable as 1 group / 3 rows; unchanged save preserves original structure');

        // 修改第二行阈值后保存 → 表单 DNF（anyOf.allOf）已包含 3 个叶子。
        await ev(`document.querySelector('.aipi-ruleedit[title*="编辑规则"]').click(); true`);
        await waitEval('!!document.querySelector(".aipi-ruledraft")', 5000, 'rule draft reopened');
        const changed = await ev(`(() => {
            const rows = document.querySelectorAll('.aipi-ruledraft .rd-row');
            if (rows.length !== 3) return 'row-count:' + rows.length;
            const input = rows[1].querySelector('input.rd-col-val');
            if (!input) return 'missing-input';
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(input, '31.5');
            input.dispatchEvent(new Event('input', { bubbles: true }));
            return 'changed';
        })()`);
        if (changed !== 'changed') throw new Error('edit condition row: ' + changed);
        await waitEval(`(document.querySelector('.rd-prev-text') || {}).innerText?.includes('31.5')`, 3000, 'preview shows edited threshold');
        await ev(`(() => { const b = [...document.querySelectorAll('.aipi-ruledraft button')].find((x) => (x.innerText || '').trim() === '保存'); b.click(); return true; })()`);
        await waitEval('!document.querySelector(".aipi-ruledraft")', 5000, 'draft closed after edited save');
        await sleep(1300);
        const edited = readRule('three-term-rule');
        const cond = edited && edited.condition;
        const leaves = cond && Array.isArray(cond.anyOf) && cond.anyOf[0] && cond.anyOf[0].allOf;
        if (!Array.isArray(leaves) || leaves.length !== 3 || leaves[1].value !== 3150) {
            throw new Error('编辑后的三条件未完整保存: ' + JSON.stringify(cond));
        }
        console.log('PASS condition editor: edited 3-condition rule saved with all leaves (value ' + leaves[1].value + ')');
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

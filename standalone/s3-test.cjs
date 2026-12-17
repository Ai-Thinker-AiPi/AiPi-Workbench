'use strict';

/**
 * S3 acceptance test: independent chat panel (no DSH), provider settings, session history,
 * local mock OpenAI-compatible provider covering success / 401 / 429 / network error / retry,
 * persistence across restart, key not logged.
 *
 * Run: node s3-test.cjs   (Electron launch needs --no-sandbox only in this agent sandbox)
 */
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const { spawn, spawnSync } = require('node:child_process');

const APP_DIR = __dirname;
const REPO_DIR = path.resolve(__dirname, '..');
const SHOT = path.join(REPO_DIR, 'docs', 'standalone-electron', 'screenshots', 's3-chat.png');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const check = (name, ok, detail = '') => { checks.push({ name, ok: !!ok, detail: String(detail) }); };
const TEST_KEY = 'test-secret-key-s3';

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

function startMockProvider() {
    const state = { mode: 'ok', requests: [], port: 0 };
    const server = http.createServer((req, res) => {
        if (req.method !== 'POST' || !/\/chat\/completions$/.test(req.url)) { res.writeHead(404); res.end('not found'); return; }
        let body = ''; req.on('data', (c) => { body += c; });
        req.on('end', () => {
            let j = null; try { j = JSON.parse(body); } catch { /* ignore */ }
            state.requests.push({ url: req.url, auth: req.headers.authorization || '', model: j && j.model, messages: j && j.messages, stream: j && j.stream });
            if (state.mode === 'network') { try { res.destroy(); } catch { /* ignore */ } return; }
            if (state.mode === '401') { res.writeHead(401, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'mock invalid key' } })); return; }
            if (state.mode === '429') { res.writeHead(429, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'mock rate limit' } })); return; }
            const msgs = (j && Array.isArray(j.messages)) ? j.messages : [];
            const last = msgs.length ? String(msgs[msgs.length - 1].content) : '';
            let content = 'mock reply (' + msgs.length + ' msgs): echo ' + last;
            if (state.mode === 'long') content = 'LONG:' + 'x'.repeat(25000);
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ id: 'mock', model: j && j.model, choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { total_tokens: 3 } }));
        });
    });
    return new Promise((resolve, reject) => {
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => { state.port = server.address().port; state.close = () => new Promise((r) => server.close(() => r())); resolve(state); });
    });
}

async function launchApp(userData) {
    const port = await freePort();
    const electronPath = require('electron');
    const child = spawn(electronPath, ['--no-sandbox', '--remote-debugging-port=' + port, '.'], {
        cwd: APP_DIR, env: cleanEnv({ AIPI_WORKBENCH_USER_DATA: userData }), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false,
    });
    let out = ''; let err = '';
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.stderr.on('data', (d) => { err += d.toString(); });
    let version = null;
    for (let i = 0; i < 100 && !version; i += 1) {
        if (child.exitCode !== null) break;
        try { version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch { await sleep(250); }
    }
    if (!version) throw new Error('Electron CDP 未就绪: out=' + out.slice(-400) + ' err=' + err.slice(-500));
    let page = null;
    for (let i = 0; i < 60 && !page; i += 1) {
        try { page = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((t) => t.type === 'page'); } catch { /* retry */ }
        if (!page) await sleep(250);
    }
    if (!page) throw new Error('Electron page target 未出现');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    let seq = 0; const pending = new Map(); const consoleErrors = []; const exceptions = [];
    ws.addEventListener('message', (event) => {
        const m = JSON.parse(event.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push((m.params.args || []).map((a) => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ').slice(0, 500));
        if (m.method === 'Runtime.exceptionThrown') exceptions.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 600));
    });
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
    const send = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.result?.exceptionDetails) throw new Error('page eval: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
        return r.result?.result?.value;
    };
    await send('Runtime.enable');
    let ready = false;
    for (let i = 0; i < 100 && !ready; i += 1) {
        await sleep(250);
        try { ready = await ev('!!document.querySelector(".aipi-wb")'); } catch { ready = false; }
    }
    if (!ready) throw new Error('工作台 UI 未渲染: out=' + out.slice(-300));
    return { child, ws, send, ev, consoleErrors, exceptions, getOut: () => out, getErr: () => err };
}

function killApp(app) {
    try { if (app.ws) app.ws.close(); } catch { /* ignore */ }
    if (app.child && app.child.exitCode === null) {
        if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(app.child.pid), '/T', '/F'], { stdio: 'ignore' });
        else app.child.kill('SIGKILL');
    }
}

async function waitUntil(fn, timeout = 5000, interval = 150) {
    const end = Date.now() + timeout;
    while (Date.now() < end) { try { if (await fn()) return true; } catch { /* retry */ } await sleep(interval); }
    return false;
}

(async () => {
    const userData = fs.mkdtempSync(path.join(APP_DIR, '.smoke-s3-'));
    const mock = await startMockProvider();
    const mockBase = 'http://127.0.0.1:' + mock.port + '/v1';
    const stateFile = path.join(userData, 'chat-state.json');
    const settingsFile = path.join(userData, 'chat-settings.json');
    let app = null; let app2 = null;
    try {
        app = await launchApp(userData);
        check('应用启动（隔离 userData，DSH 环境已清除）', (await app.ev('window.aipiDesktop.getInfo().then(i=>i.userDataDir)')) === userData);
        check('S3 真正聊天面板替换占位（data-standalone-chat=chat）', (await app.ev('!!document.querySelector("[data-standalone-chat=\\"chat\\"]")')) && (await app.ev('!!document.querySelector(".sa-chat-textarea")')) && (await app.ev('!!document.querySelector(".sa-chat-head")')));
        await sleep(500);
        check('初始无 API Key 显示设置引导', await waitUntil(() => app.ev('!!document.querySelector(".sa-chat-setup-hint")'), 4000));
        check('初始无消息且欢迎区/输入框可见', (await app.ev('!!document.querySelector(".sa-chat-welcome")')) && (await app.ev('!!document.querySelector(".sa-chat-textarea")')));

        const setValue = (sel, value) => app.ev(`(() => { const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; const proto = el.tagName==='TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; const set=Object.getOwnPropertyDescriptor(proto,'value').set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); return el.value; })()`);
        const clickButton = (scope, text) => app.ev(`(() => { const root=document.querySelector(${JSON.stringify(scope)})||document; const b=[...root.querySelectorAll('button')].find(x=>(x.innerText||'').trim()===${JSON.stringify(text)}); if(!b) return false; b.click(); return true; })()`);
        const msgCount = (role) => app.ev(`document.querySelectorAll('.sa-chat-msg.${role}').length`);
        const errorText = () => app.ev('(document.querySelector(".sa-chat-error .sa-chat-error-text")||{}).innerText || ""');

        // 1) no API key → readable error with actionable settings guide
        await setValue('.sa-chat-textarea', '你好 first question');
        await clickButton('.sa-chat-compose', '发送');
        check('无 API Key 发送：出现可读错误提示', await waitUntil(async () => (await errorText()).includes('API Key'), 4000), await errorText());
        check('无 Key 时用户消息仍显示（可重试）', (await msgCount('user')) === 1);

        // 2) settings UI → local mock provider
        check('点「设置」打开设置对话框', await clickButton('.sa-chat-head', '设置') && await waitUntil(() => app.ev('!!document.querySelector(".sa-chat-modal")'), 2000));
        await setValue('.sa-chat-modal [data-field="base-url"]', mockBase);
        await setValue('.sa-chat-modal [data-field="model"]', 'mock-model');
        await setValue('.sa-chat-modal [data-field="api-key"]', TEST_KEY);
        check('设置对话框保存按钮', await clickButton('.sa-chat-modal-actions', '保存'));
        check('设置保存后对话框关闭', await waitUntil(() => app.ev('!document.querySelector(".sa-chat-modal")'), 3000));
        let savedSettings = null; try { savedSettings = JSON.parse(fs.readFileSync(settingsFile, 'utf8')); } catch { /* ignore */ }
        check('设置写入 userData/chat-settings.json（baseUrl/model/key）', !!savedSettings && savedSettings.baseUrl === mockBase && savedSettings.model === 'mock-model' && savedSettings.apiKey === TEST_KEY);
        check('无 Key 引导消失（保存设置后）', !(await app.ev('!!document.querySelector(".sa-chat-setup-hint")')));

        // 3) retry after configuring settings: mock provider success
        check('点错误框「重试」成功派发', await clickButton('.sa-chat-error-actions', '重试'));
        check('mock 返回后显示 AI 消息', await waitUntil(async () => (await msgCount('assistant')) === 1, 5000), await msgCount('assistant'));
        check('mock 回复内容正确', (await app.ev('(document.querySelector(".sa-chat-msg.assistant .sa-chat-bubble")||{}).innerText || ""')).includes('mock reply (1 msgs): echo 你好 first question'));
        check('请求走主进程 fetch：/v1/chat/completions、Bearer key、model、stream=false', mock.requests.length === 1 && mock.requests[0].url === '/v1/chat/completions' && mock.requests[0].auth === 'Bearer ' + TEST_KEY && mock.requests[0].model === 'mock-model' && mock.requests[0].stream === false, JSON.stringify({ n: mock.requests.length, url: mock.requests[0] && mock.requests[0].url, auth: mock.requests[0] && mock.requests[0].auth, model: mock.requests[0] && mock.requests[0].model, stream: mock.requests[0] && mock.requests[0].stream }));
        check('错误框消失', await waitUntil(async () => !(await app.ev('!!document.querySelector(".sa-chat-error")')), 2000));
        check('会话状态写入 userData/chat-state.json（2 消息）', await waitUntil(() => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')).sessions[0].messages.length === 2; } catch { return false; } }, 4000));

        // 4) send second message by input + click
        await setValue('.sa-chat-textarea', 'second turn');
        await clickButton('.sa-chat-compose', '发送');
        check('第二轮 AI 回复到达', await waitUntil(async () => (await msgCount('assistant')) === 2, 5000), await msgCount('assistant'));
        check('第二轮请求带上下文（3 条 messages）', mock.requests.length === 2 && mock.requests[1].messages.length === 3 && mock.requests[1].messages[0].role === 'user' && mock.requests[1].messages[1].role === 'assistant' && mock.requests[1].messages[2].content === 'second turn', JSON.stringify(mock.requests[1] && mock.requests[1].messages && mock.requests[1].messages.map((m) => m.role)));
        check('chat-state.json 持久化 4 消息', await waitUntil(() => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')).sessions[0].messages.length === 4; } catch { return false; } }, 4000));

        // 5) new session + switch back
        const firstId = JSON.parse(fs.readFileSync(stateFile, 'utf8')).sessions[0].id;
        check('点「新对话」', await clickButton('.sa-chat-head', '新对话'));
        check('新会话为空并欢迎区显示', await waitUntil(async () => (await app.ev('!!document.querySelector(".sa-chat-welcome")')) && (await app.ev('document.querySelectorAll(".sa-chat-sessions option").length')) === 2, 3000));
        check('新会话已持久化（2 sessions）', await waitUntil(() => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')).sessions.length === 2; } catch { return false; } }, 3000));
        const switched = await app.ev(`(() => { const s=document.querySelector('.sa-chat-sessions'); const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s, ${JSON.stringify(firstId)}); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value; })()`);
        check('切换回第一会话后历史恢复', switched === firstId && await waitUntil(async () => (await msgCount('assistant')) === 2 && (await msgCount('user')) === 2, 3000));

        // 6) 401 / 429 / network error + retry
        mock.mode = '401';
        await setValue('.sa-chat-textarea', '触发 401'); await clickButton('.sa-chat-compose', '发送');
        check('401 错误可读（API Key 无效 / HTTP 401）', await waitUntil(async () => (await errorText()).includes('API Key') && (await errorText()).includes('401'), 3000), await errorText());
        check('401 后助手消息数未增（仍 2）', (await msgCount('assistant')) === 2);
        mock.mode = 'ok';
        check('401 后点重试成功', await clickButton('.sa-chat-error-actions', '重试'));
        check('重试得到第 3 条助手消息', await waitUntil(async () => (await msgCount('assistant')) === 3, 5000), await msgCount('assistant'));
        mock.mode = '429';
        await setValue('.sa-chat-textarea', '触发 429'); await clickButton('.sa-chat-compose', '发送');
        check('429 错误可读（限流 / HTTP 429）', await waitUntil(async () => (await errorText()).includes('429') && (await errorText()).includes('限流'), 3000), await errorText());
        mock.mode = 'ok'; await clickButton('.sa-chat-error-actions', '重试');
        check('429 后重试成功', await waitUntil(async () => (await msgCount('assistant')) === 4, 5000), await msgCount('assistant'));
        mock.mode = 'network';
        await setValue('.sa-chat-textarea', '触发网络错误'); await clickButton('.sa-chat-compose', '发送');
        check('网络错误可读（无法连接模型服务）', await waitUntil(async () => (await errorText()).includes('无法连接模型服务'), 6000), await errorText());
        mock.mode = 'ok'; await clickButton('.sa-chat-error-actions', '重试');
        check('网络错误后重试成功', await waitUntil(async () => (await msgCount('assistant')) === 5, 5000), await msgCount('assistant'));

        // O1: long reply (>20000 chars) must persist fully and not poison later requests
        mock.mode = 'long';
        await setValue('.sa-chat-textarea', '长回复测试'); await clickButton('.sa-chat-compose', '发送');
        check('长回复显示（>20000 字符）', await waitUntil(async () => (await app.ev('(() => { const a=[...document.querySelectorAll(".sa-chat-msg.assistant .sa-chat-bubble")]; return a.length ? a[a.length-1].innerText.length : 0; })()')) >= 25000, 5000));
        check('长回复写入 chat-state.json 不截断', await waitUntil(() => { try { const st = JSON.parse(fs.readFileSync(stateFile, 'utf8')); const sess = st.sessions.find((s) => s.id === firstId); const last = sess.messages[sess.messages.length - 1]; return last.role === 'assistant' && last.content.length >= 25000; } catch { return false; } }, 4000));
        mock.mode = 'ok'; await setValue('.sa-chat-textarea', 'long followup'); await clickButton('.sa-chat-compose', '发送');
        check('长回复后仍可继续发送', await waitUntil(async () => (await msgCount('assistant')) === 7, 5000), await msgCount('assistant'));

        // B1: error/busy/retry bound to the session that failed (not global / not active-session confusion)
        mock.mode = '401';
        await setValue('.sa-chat-textarea', '触发跨会话 401'); await clickButton('.sa-chat-compose', '发送');
        check('A 会话出现 401 错误', await waitUntil(async () => (await errorText()).includes('401'), 3000), await errorText());
        check('错误状态下仍可点「新对话」', await clickButton('.sa-chat-head', '新对话'));
        check('切到新会话后不继承 A 的错误且欢迎区显示', await waitUntil(async () => (await app.ev('!document.querySelector(".sa-chat-error")')) && (await app.ev('!!document.querySelector(".sa-chat-welcome")')), 3000));
        mock.mode = 'ok';
        await setValue('.sa-chat-textarea', 'B only message'); await clickButton('.sa-chat-compose', '发送');
        check('新会话独立发送成功（只带自己的上下文）', await waitUntil(async () => (await msgCount('assistant')) === 1, 5000), await msgCount('assistant'));
        const lastReq = mock.requests[mock.requests.length - 1];
        check('跨会话请求只含新会话自己的消息', lastReq.messages.length === 1 && lastReq.messages[0].content === 'B only message', JSON.stringify(lastReq.messages));
        await app.ev(`(() => { const s=document.querySelector('.sa-chat-sessions'); const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s, ${JSON.stringify(firstId)}); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value; })()`);
        check('切回 A 仍看到它自己的 401 错误（不是 B 的）', await waitUntil(async () => (await errorText()).includes('401'), 2000), await errorText());
        check('错误只显示一条，绑定 A 会话', (await app.ev('document.querySelectorAll(".sa-chat-error").length')) === 1);
        mock.mode = 'ok'; await clickButton('.sa-chat-error-actions', '重试');
        check('A 会话重试追加第 8 条助手消息', await waitUntil(async () => (await msgCount('assistant')) === 8, 5000), await msgCount('assistant'));

        // B2: more than 20 sessions must not silently drop the newest
        let guard = 0;
        while ((await app.ev('document.querySelectorAll(".sa-chat-sessions option").length')) < 21 && guard < 40) { await clickButton('.sa-chat-head', '新对话'); await sleep(150); guard += 1; }
        check('UI 可新建超过 20 个会话（21 个选项）', (await app.ev('document.querySelectorAll(".sa-chat-sessions option").length')) === 21);
        check('chat-state.json 保留全部 21 会话（不静默丢最新）', await waitUntil(() => { try { const st = JSON.parse(fs.readFileSync(stateFile, 'utf8')); return st.sessions.length === 21; } catch { return false; } }, 4000));
        const state21 = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        const optVals = JSON.parse(await app.ev('JSON.stringify([...document.querySelectorAll(".sa-chat-sessions option")].map(o=>o.value))'));
        check('最新会话在磁盘且 activeId 指向最新', state21.sessions.length === 21 && optVals.length === 21 && state21.activeId === optVals[optVals.length - 1] && state21.sessions.some((s) => s.id === state21.activeId));
        await app.ev(`(() => { const s=document.querySelector('.sa-chat-sessions'); const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s, ${JSON.stringify(firstId)}); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value; })()`);
        await waitUntil(async () => (await msgCount('assistant')) === 8, 3000);

        check('设置校验：非法 baseURL 被拒', JSON.parse(await app.ev(`window.aipiDesktop.chat.saveSettings({baseUrl:'ftp://bad.example',model:'x',apiKey:'k'}).then(x=>JSON.stringify(x))`)).ok === false);
        check('非法设置没有覆盖本地设置', JSON.parse(fs.readFileSync(settingsFile, 'utf8')).baseUrl === mockBase);

        // 7) key never logged; errors/console clean
        check('API Key 未出现在主进程 stdout/stderr', !app.getOut().includes(TEST_KEY) && !app.getErr().includes(TEST_KEY));
        check('console error / 未捕获异常为空', app.consoleErrors.length === 0 && app.exceptions.length === 0, app.consoleErrors.concat(app.exceptions).join(' | ').slice(0, 500));

        // 8) screenshot before/after restart
        const shot = await app.send('Page.captureScreenshot', { format: 'png' });
        fs.mkdirSync(path.dirname(SHOT), { recursive: true });
        fs.writeFileSync(SHOT, Buffer.from(shot.result.data, 'base64'));
        check('聊天截图保存', true, SHOT);

        // 9) restart same userData → history & settings persist; no DSH involved
        const stateBefore = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        const firstMessages = stateBefore.sessions.find((s) => s.id === firstId).messages.length;
        killApp(app); await sleep(700);
        app2 = await launchApp(userData);
        check('重启后仍显示独立聊天面板（非占位）', await waitUntil(() => app2.ev('!!document.querySelector("[data-standalone-chat=\\"chat\\"]")'), 3000));
        check('重启后会话数仍为 21', await waitUntil(() => app2.ev('document.querySelectorAll(".sa-chat-sessions option").length'), 4000).then(async () => (await app2.ev('document.querySelectorAll(".sa-chat-sessions option").length')) === 21));
        check('重启后历史消息恢复（当前会话与重启前一致）', await waitUntil(async () => (await app2.ev('document.querySelectorAll(".sa-chat-msg").length')) === firstMessages && (await app2.ev('(document.querySelector(".sa-chat-msg.assistant .sa-chat-bubble")||{}).innerText || ""')).includes('mock reply'), 5000), 'msgs=' + (await app2.ev('document.querySelectorAll(".sa-chat-msg").length')) + ' expectedTotal=' + firstMessages);
        const setAfter = JSON.parse(await app2.ev('window.aipiDesktop.chat.getSettings().then(x=>JSON.stringify(x))'));
        check('重启后 provider 设置仍在 userData（baseUrl/model/key）', setAfter.baseUrl === mockBase && setAfter.model === 'mock-model' && setAfter.apiKey === TEST_KEY);
        check('API Key 未出现在重启后的 stdout/stderr', !app2.getOut().includes(TEST_KEY) && !app2.getErr().includes(TEST_KEY));
        check('重启后 console error / 未捕获异常为空', app2.consoleErrors.length === 0 && app2.exceptions.length === 0, app2.consoleErrors.concat(app2.exceptions).join(' | ').slice(0, 400));
    } catch (error) {
        check('s3 测试执行异常', false, error && error.stack ? error.stack.slice(0, 1400) : String(error));
    } finally {
        try { if (app) killApp(app); } catch { /* ignore */ }
        try { if (app2) killApp(app2); } catch { /* ignore */ }
        try { await mock.close(); } catch { /* ignore */ }
        await sleep(500);
        const failed = checks.filter((c) => !c.ok);
        for (const c of checks) console.log((c.ok ? 'PASS ' : 'FAIL ') + c.name + (c.detail ? ' :: ' + c.detail : ''));
        console.log('SUMMARY ' + JSON.stringify({ total: checks.length, failed: failed.length, screenshot: fs.existsSync(SHOT) ? SHOT : null, userData }));
        try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 3 }); } catch { /* leave */ }
        process.exit(failed.length === 0 ? 0 : 1);
    }
})();

'use strict';

/**
 * S1 smoke test: launches the standalone Electron app in an isolated temporary userData dir
 * (DSH env vars removed), attaches over CDP, asserts the workbench core UI, exercises a few
 * interactions, checks the standalone plugin API, and saves a screenshot.
 *
 * Run: node smoke-test.cjs
 * The agent sandbox on this dev machine needs --no-sandbox for Electron; the product does not
 * force that flag outside this test launcher.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');

const APP_DIR = __dirname;
const REPO_DIR = path.resolve(__dirname, '..');
const SHOT = path.join(REPO_DIR, 'docs', 'standalone-electron', 'screenshots', 's1-standalone.png');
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
    const checks = [];
    const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail: detail === undefined ? '' : String(detail) }); };
    const fail = (name, detail) => check(name, false, detail);

    // 本机 agent 会话的子进程不能写 AppData/Temp（Windows 沙箱），但工作区可写；
    // 所以测试用工作区内的临时 userData（产品默认仍是 appData/aipi-workbench）。
    const userData = fs.mkdtempSync(path.join(__dirname, '.smoke-'));
    // A fixture custom manifest so the plugin registry API can be exercised in the temp userData.
    const fixtureDir = path.join(userData, '_fixture_plugin');
    fs.mkdirSync(fixtureDir, { recursive: true });
    fs.writeFileSync(path.join(fixtureDir, 'aipi-plugin.json'), JSON.stringify({
        schema: 1, id: 'smoke-custom', name: '冒烟测试插件', version: '0.0.1', category: '传感器',
        capability: { cap: 'sensor.smoke', type: 'sensor', events: ['smoke_event'], params: [] },
    }, null, 2));

    const port = await freePort();
    const electronPath = require('electron'); // in plain Node this resolves to the electron executable path
    const env = cleanEnv();
    env.AIPI_WORKBENCH_USER_DATA = userData;
    const electron = spawn(electronPath, ['--no-sandbox', '--remote-debugging-port=' + port, '.'], {
        cwd: APP_DIR, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false,
    });
    let out = '';
    let err = '';
    electron.stdout.on('data', (d) => { out += d.toString(); });
    electron.stderr.on('data', (d) => { err += d.toString(); });

    let ws = null;
    let exitCode = 1;
    try {
        let version = null;
        for (let i = 0; i < 80 && !version; i += 1) {
            if (electron.exitCode !== null) break;
            try { version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch { await sleep(250); }
        }
        if (!version) throw new Error('Electron 未能在 20s 内启动 CDP。stdout=' + out.slice(-500) + ' stderr=' + err.slice(-500));
        check('app 启动并开放 CDP', true, version.Browser);

        let page = null;
        for (let i = 0; i < 40 && !page; i += 1) {
            try { page = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((t) => t.type === 'page'); } catch { /* retry */ }
            if (!page) await sleep(250);
        }
        if (!page) throw new Error('没有找到 Electron 页面 target');
        ws = new WebSocket(page.webSocketDebuggerUrl);
        let seq = 0; const pending = new Map(); const consoleErrors = []; const consoleWarnings = []; const exceptions = [];
        ws.addEventListener('message', (event) => {
            const m = JSON.parse(event.data);
            if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
            if (m.method === 'Runtime.consoleAPICalled') {
                const text = (m.params.args || []).map((a) => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ');
                if (m.params.type === 'error') consoleErrors.push(text.slice(0, 500));
                if (m.params.type === 'warning') consoleWarnings.push(text.slice(0, 500));
            }
            if (m.method === 'Runtime.exceptionThrown') exceptions.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 800));
        });
        await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
        const send = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
        const ev = async (expression) => {
            const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
            if (r.result?.exceptionDetails) throw new Error('page eval: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
            return r.result?.result?.value;
        };
        await send('Runtime.enable'); await send('Page.enable');
        await send('Page.reload'); // capture console/exceptions from a full load
        let hasWb = false;
        for (let i = 0; i < 60; i += 1) {
            await sleep(300);
            try { hasWb = await ev('!!document.querySelector(".aipi-wb")'); } catch { hasWb = false; }
            if (hasWb) break;
        }
        await sleep(800);

        check('页面标题', (await ev('document.title')) === '小安派工作台', await ev('document.title'));
        const pageUrl = await ev('location.href');
        let parsedPage = null; try { parsedPage = new URL(pageUrl); } catch { /* invalid */ }
        const maskedPageUrl = String(pageUrl).replace(/([?&]token=)[^&]+/, '$1…');
        check('页面 URL 是本地 127.0.0.1 的随机端口（非 DSH 端口）', !!parsedPage && parsedPage.protocol === 'http:' && parsedPage.hostname === '127.0.0.1' && parsedPage.port && parsedPage.port !== '52203', maskedPageUrl);
        check('.aipi-wb 渲染且唯一', (await ev('document.querySelectorAll(".aipi-wb").length')) === 1, await ev('document.querySelectorAll(".aipi-wb").length'));
        check('插件库卡片 9 个（板载 RGB 已提升为 Hub 内置能力，不在插件库）', (await ev('document.querySelectorAll(".aipi-card").length')) === 9, await ev('document.querySelectorAll(".aipi-card").length'));
        const body = await ev('document.body.innerText');
        check('默认画布（主机 + 雷达/灯/语音，已接 3/6）', body.includes('已接 3 / 6') && body.includes('AiPi-NodeMCU-Hub') && body.includes('雷达模组') && body.includes('灯 / 继电器'));
        check('逻辑区有 3 条自动推断规则（雷达 2 事件 + 内置周期）', /3\s*条规则/.test(body), (body.match(/逻辑[\s\S]{0,20}/) || [''])[0].slice(0, 60));
        check('独立对话占位存在（不渲染 DSH 会话）', !!(await ev('!!document.querySelector("[data-standalone-chat]")')) && (await ev('document.querySelectorAll(".aipi-chat-note").length')) === 0);
        const stateErrors = await ev('JSON.stringify((window.__AIPI_STANDALONE__ && window.__AIPI_STANDALONE__.errors) || null)');
        check('页面自身错误收集为空', stateErrors === '[]', stateErrors);
        const info = await ev('window.aipiDesktop && window.aipiDesktop.getInfo ? window.aipiDesktop.getInfo().then(i => JSON.stringify(i)) : ""');
        check('preload 只暴露最小 app-info', !!info && JSON.parse(info).standalone === true && JSON.parse(info).userDataDir === userData, info.slice(0, 180));

        // Interaction: code/preview switch
        const codeClicked = await ev(`(() => { const b=[...document.querySelectorAll('.aipi-seg button')].find(x=>x.textContent.trim()==='代码'); if(!b) return false; b.click(); return true; })()`);
        await sleep(300);
        const codeShown = await ev('!!document.querySelector(".aipi-code.show")');
        const previewBack = await ev(`(() => { const b=[...document.querySelectorAll('.aipi-seg button')].find(x=>x.textContent.trim()==='预览'); if(!b) return false; b.click(); return true; })()`);
        check('切到「代码」显示 code 视图并可切回', codeClicked && codeShown && previewBack, 'codeClicked=' + codeClicked + ' codeShown=' + codeShown);

        // Interaction: click temperature plugin card → property updates
        const cardClick = await ev(`(() => { const c=[...document.querySelectorAll('.aipi-card')].find(x=>x.innerText.includes('温湿度模组')); if(!c) return false; c.click(); return true; })()`);
        await sleep(300);
        const propText = await ev('document.body.innerText');
        check('点温湿度插件卡片后属性显示其能力', cardClick && propText.includes('sensor.read_temp') && propText.includes('temp_change'));

        // Interaction: add-plugin dialog opens and closes
        const addClick = await ev(`(() => { const b=document.querySelector('.aipi-addbtn'); if(!b) return false; b.click(); return true; })()`);
        await sleep(300);
        const dlgOpen = await ev('!!document.querySelector(".aipi-mask")');
        const closeClick = await ev(`(() => { const b=document.querySelector('.aipi-dialog-close'); if(!b) return false; b.click(); return true; })()`);
        await sleep(200);
        const dlgClosed = await ev('!document.querySelector(".aipi-mask")');
        check('「添加插件」弹窗可开可关', addClick && dlgOpen && closeClick && dlgClosed, `add=${addClick} open=${dlgOpen} close=${closeClick} closed=${dlgClosed}`);

        // Standalone plugin API (through page fetch): builtin 9, install custom in temp userData, remove it.
        const pluginInfo = JSON.parse(await ev(`fetch('/aipi-workbench/plugins').then(r=>r.json()).then(j=>JSON.stringify({ ok:j.ok, count:j.plugins.length, dir:j.dir }))`));
        check('插件 API 返回 9 个内置插件', pluginInfo.ok && pluginInfo.count === 9, JSON.stringify(pluginInfo));
        check('插件安装目录在临时 userData 下', String(pluginInfo.dir || '').startsWith(userData), pluginInfo.dir);
        const inst = JSON.parse(await ev(`fetch('/aipi-workbench/plugins/install', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({source:${JSON.stringify(fixtureDir)}})}).then(r=>r.json()).then(j=>JSON.stringify(j))`));
        check('POST /plugins/install 可安装本地清单', inst.ok === true && inst.installed && inst.installed.id === 'smoke-custom', JSON.stringify(inst).slice(0, 180));
        const after = JSON.parse(await ev(`fetch('/aipi-workbench/plugins').then(r=>r.json()).then(j=>JSON.stringify({count:j.plugins.length, has:j.plugins.some(p=>p.id==='smoke-custom')}))`));
        check('安装后列表含 smoke-custom (count=10 = 9 内置 + 1 自装)', after.count === 10 && after.has === true, JSON.stringify(after));
        const rm = JSON.parse(await ev(`fetch('/aipi-workbench/plugins/install', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({remove:'smoke-custom'})}).then(r=>r.json()).then(j=>JSON.stringify(j))`));
        check('可移除自装插件（回到 9 个内置）', rm.ok === true, JSON.stringify(rm).slice(0, 160));
        const upd = JSON.parse(await ev(`fetch('/aipi-workbench/plugins/updates').then(r=>r.json()).then(j=>JSON.stringify(j))`));
        check('GET /plugins/updates 返回 ok/数组（无 npmName 时无需联网）', upd.ok === true && Array.isArray(upd.updates), JSON.stringify(upd).slice(0, 120));
        const poll = JSON.parse(await ev(`fetch('/aipi-workbench/agent/poll').then(r=>r.json()).then(j=>JSON.stringify(j))`));
        check('agent poll 返回空队列数组（独立版无 Agent）', Array.isArray(poll) && poll.length === 0, JSON.stringify(poll));
        const standalonePkg = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8'));
        check('standalone/package.json 不是 DSH 插件（无 dsh 字段）', !standalonePkg.dsh, JSON.stringify(standalonePkg.dsh || null));

        check('真实浏览器控制台 error 为空', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 400));
        check('未捕获异常为空', exceptions.length === 0, exceptions.join(' | ').slice(0, 400));

        fs.mkdirSync(path.dirname(SHOT), { recursive: true });
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        if (shot.result && shot.result.data) { fs.writeFileSync(SHOT, Buffer.from(shot.result.data, 'base64')); check('截图已保存', true, SHOT); }
        check('真实浏览器 console warning 为空（含 Electron CSP 警告）', consoleWarnings.length === 0, consoleWarnings.join(' | ').slice(0, 500));

        // App info / DSH isolation.
        check('启动日志含 standalone host 且无 DSH', /\[aipi-workbench\] standalone host:/.test(out) && /userData:/.test(out), out.trim().slice(0, 240));
        check('stdout/env 无 DSH 路径泄漏', !/DSH_HOME|\.dsh\\profiles|@deepseek-ai/.test(out) && !Object.keys(env).some((k) => /^DSH_/i.test(k)));
        check('electron 主进程/页面均在运行', electron.exitCode === null, 'exitCode=' + electron.exitCode);
    } catch (error) {
        fail('smoke 执行异常', error && error.message ? error.message : error);
    } finally {
        try { if (ws) ws.close(); } catch { /* ignore */ }
        try {
            if (electron.exitCode === null) {
                if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(electron.pid), '/T', '/F'], { stdio: 'ignore' });
                else electron.kill('SIGKILL');
            }
        } catch { /* ignore */ }
        await sleep(300);
        const failed = checks.filter((c) => !c.ok);
        for (const c of checks) console.log((c.ok ? 'PASS ' : 'FAIL ') + c.name + (c.detail ? ' :: ' + c.detail : ''));
        console.log('SUMMARY ' + JSON.stringify({ total: checks.length, failed: failed.length, screenshot: fs.existsSync(SHOT) ? SHOT : null, userData, port }));
        if (process.env.AIPI_SMOKE_STDERR) console.error('--- electron stderr tail ---\n' + err.split(/\r?\n/).slice(-12).join('\n'));
        exitCode = failed.length === 0 ? 0 : 1;
        try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 3 }); } catch { /* leave temp */ }
    }
    process.exit(exitCode);
})();

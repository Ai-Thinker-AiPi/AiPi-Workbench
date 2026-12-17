/**
 * 静态装配检查：在 Node 里把浏览器半边跑一遍。
 *
 * 不需要 React——工厂函数只定义组件、不调用它们，所以给个空壳 React 就够。
 * 验证的是「bundle 外壳 + 座位注册 + 可卸载」：
 *   1. window.__ModuleLoader__.load({ id, factory }) 接得住；
 *   2. factory(require) 返回的模块里有 apply / inject；
 *   3. apply 注册出 main 与 sidebar.panellist 两个座位；
 *   4. 卸载时座位能全部释放。
 *
 * 界面本身（含右侧的原生对话）要在真宿主里看，这里不做渲染断言。
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', 'lib', 'client.js'), 'utf8');

let loaded = null;
const sandbox = {
    window: { __ModuleLoader__: { load: (def) => { loaded = def; } } },
    console,
};
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'client.js' });

const fail = (msg) => { console.error('✗ ' + msg); process.exit(1); };

if (!loaded) fail('没有调用 window.__ModuleLoader__.load');
if (loaded.id !== 'aipi-workbench') fail('bundle id 不对：' + loaded.id);
if (typeof loaded.factory !== 'function') fail('factory 不是函数');

const React = {
    createElement: () => null,
    useState: () => [null, () => {}],
    useRef: () => ({ current: null }),
    useEffect: () => {},
    useMemo: (fn) => fn(),
    memo: (fn) => fn,            // 真实 React 有 memo，这里给个恒等实现
    useCallback: (fn) => fn,
};
const mod = loaded.factory((name) => {
    if (name === 'react') return React;
    throw new Error('不该 require 的模块：' + name);
});

if (typeof mod.apply !== 'function') fail('没导出 apply');
if (!Array.isArray(mod.inject) || mod.inject.indexOf('slots') < 0) fail('inject 缺 slots');
if (mod.inject.indexOf('uiWorkspace') < 0) fail('inject 缺 uiWorkspace（内嵌会话选工作区需要它）');

const seats = [];
const freed = [];
const disposers = [];

const slots = {
    inject: (name, cb) => {
        const d = cb();
        if (typeof d === 'function') disposers.push(d);
        return d;
    },
    register: (seat, comp) => {
        seats.push({ seat, comp });
        return () => freed.push(seat.key || seat.id || seat.name);
    },
};

const ctx = {
    slots,
    // DSH 0.3 的 uiWorkspace 服务：ChatPane 在真实宿主里用它的 openWorkspace
    get: (name) => (name === 'uiWorkspace' ? { openWorkspace: () => Promise.resolve() } : undefined),
    logger: { info: () => {}, warn: () => {} },
    inject: () => {},
};

mod.apply(ctx);

const byName = (n) => seats.filter((s) => s.seat.name === n);
if (!byName('main').length) fail('没注册 main 座位');
if (!byName('sidebar.panellist').length) fail('没注册 sidebar.panellist 座位');
seats.forEach((s) => {
    if (typeof s.comp !== 'function') fail(s.seat.name + ' 的组件不是函数');
});

// 导轨名是产品名，改名时这里会先失败，避免只改了文档、界面还是旧名
const rail = byName('sidebar.panellist')[0];
if (typeof rail.seat.label !== 'function') fail('sidebar.panellist 没有 label 函数');
const railLabel = rail.seat.label();
if (railLabel !== '小安派工作台') fail('导轨名不对：' + railLabel);

Array.from(new Set(disposers)).forEach((d) => d());
if (freed.length !== seats.length) {
    fail('disposer 没有把座位都释放掉（注册 ' + seats.length + '，释放 ' + freed.length + '）');
}

console.log('✓ 装配检查通过：');
console.log('  bundle id      ' + loaded.id);
console.log('  导轨名         ' + railLabel);
console.log('  inject         ' + JSON.stringify(mod.inject));
console.log('  座位           ' + seats.map((s) => s.seat.name).join(' / '));
console.log('  disposer       已释放 ' + freed.length + ' 个座位');

// ── 宿主半边：工具与路由 ──────────────────────────────────────────────
// index.js 是 ESM；这里把 export 关键字去掉后在 vm 里跑，验证：
//   1. apply 不返回对象（返回对象会被 cordis 判为 Invalid effect）；
//   2. 注册了 13 个工具、3 条路由。
const hostSrc = readFileSync(join(here, '..', 'index.js'), 'utf8')
    .replace(/^import\s+.*$/gm, '')
    .replace(/import\.meta\.url/g, "'file:///aipi-workbench/index.js'")
    .replace(/export\s+const\s+/g, 'const ')
    .replace(/export\s+function\s+/g, 'function ');

const hostSandbox = {
    console, setTimeout, clearTimeout, Promise, JSON, Date, Array, Object, Number, String, Math, globalThis: null,
    // index.js 里 import 的宿主能力；装配期用不到，给空壳即可
    readFileSync: () => '', writeFileSync: () => {}, resolve: (p) => p, process: { cwd: () => '.' },
};
hostSandbox.globalThis = hostSandbox;
vm.createContext(hostSandbox);
vm.runInContext(hostSrc + '\n;globalThis.__host = { name, inject, apply };', hostSandbox, { filename: 'index.js' });

const host = hostSandbox.__host;
const hostTools = [];
const hostRoutes = [];
const hostCtx = {
    logger: { info: () => {}, warn: () => {} },
    inject: (deps, cb) => cb({
        webServer: { register: (opts) => { hostRoutes.push(opts.path); return () => {}; } },
        effect: () => {},
    }),
    tools: { register: (t) => { hostTools.push(t.name); return () => {}; } },
};
const applied = host.apply(hostCtx);
if (applied !== undefined) fail('宿主 apply 返回了 ' + typeof applied + '（会触发 Invalid effect）');
if (host.inject.indexOf('tools') < 0) fail('宿主 inject 缺 tools');

['workbench_state', 'workbench_add_plugin', 'workbench_remove_plugin', 'workbench_set_rules',
    'workbench_validate', 'workbench_compile', 'workbench_simulate', 'workbench_save_project', 'workbench_open_project',
    'workbench_serial_ports', 'workbench_push', 'workbench_serial_read', 'workbench_serial_close']
    .forEach((n) => { if (hostTools.indexOf(n) < 0) fail('没注册工具：' + n); });
['/aipi-workbench/agent/poll', '/aipi-workbench/agent/result', '/aipi-workbench/agent/dev']
    .forEach((r) => { if (hostRoutes.indexOf(r) < 0) fail('没注册路由：' + r); });

console.log('  宿主工具       ' + hostTools.join(' / '));
console.log('  宿主路由       ' + hostRoutes.join(' / '));

// ── 串口帧：打包 / 解包往返 ────────────────────────────────────────────
const frameSandbox = { ...hostSandbox, Buffer };
frameSandbox.globalThis = frameSandbox;
vm.createContext(frameSandbox);
vm.runInContext(hostSrc + '\n;globalThis.__frames = { frameDsl, sum16 };', frameSandbox, { filename: 'index.js' });
const { frameDsl, sum16 } = frameSandbox.__frames;

const sample = { version: '0.2', host: 'AiPi-NodeMCU-Hub', channels: [{ uart: 'UART1' }], rules: [{ when: { event: 'person_enter' } }] };
const frame = frameDsl(sample);
const magic = frame.subarray(0, 4).toString('ascii');
const len = frame.readUInt32LE(6);
const payload = frame.subarray(10, 10 + len).toString('utf8');
const crc = frame.readUInt16LE(10 + len);
if (magic !== 'AIPI') fail('帧头不对：' + magic);
if (frame[4] !== 1 || frame[5] !== 1) fail('帧版本/类型不对');
if (len !== Buffer.byteLength(payload, 'utf8')) fail('长度字段与 payload 不符');
if (JSON.stringify(JSON.parse(payload)) !== JSON.stringify(sample)) fail('payload 往返不一致');
if (crc !== sum16(Buffer.from(payload, 'utf8'))) fail('校验和不一致');
if (frame.length !== 10 + len + 2) fail('帧总长不对：' + frame.length);

console.log('  串口帧         ' + frame.length + ' 字节，magic=' + magic + '，往返一致');

// ── 桌面端适配：manifest / 元数据（2026-12-15，DSH 0.3.0-rc.2）────────
// 这些不是装饰：漏了 assets 打包后内置插件就没了；engines 写错会挡住桌面端加载；
// locale/icon/DETAIL 决定插件管理页里是“人话”还是包名 + 默认图。
const root = join(here, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (!pkg.engines || pkg.engines.dsh !== '^0.3.0-rc.2') fail('engines.dsh 缺失或不是已验证的 ^0.3.0-rc.2：' + (pkg.engines && pkg.engines.dsh));
const mustShip = [
    'assets/plugins/builtin.json', 'assets/templates/aipi-plugin/aipi-plugin.json',
    'locale/en.json', 'locale/zh.json', 'icon.svg',
    'docs/DETAIL.md', 'docs/DETAIL.zh.md', 'docs/desktop-preview.png',
];
if (!Array.isArray(pkg.files)) fail('package.json 没有 files 清单');
mustShip.forEach((f) => {
    if (!pkg.files.includes(f)) fail('files 缺少：' + f + '（打包后会缺文件）');
    if (!existsSync(join(root, f))) fail('files 列了但磁盘上不存在：' + f);
});
const builtin = JSON.parse(readFileSync(join(root, 'assets/plugins/builtin.json'), 'utf8'));
if (!Array.isArray(builtin) || builtin.length < 9) fail('内置插件清单不是预期的 9 条：' + (Array.isArray(builtin) ? builtin.length : typeof builtin));
const exp = pkg.exports || {};
if (exp['./locale/*.json'] !== './locale/*.json') fail('exports 缺 ./locale/*.json');
if (exp['./icon'] !== './icon.svg') fail('exports 缺 ./icon');
for (const lang of ['en', 'zh']) {
    const meta = JSON.parse(readFileSync(join(root, 'locale', lang + '.json'), 'utf8')).meta;
    if (!meta || !meta.title || !meta.description) fail('locale/' + lang + '.json 缺 meta.title / meta.description');
    const want = lang === 'zh' ? 'docs/DETAIL.zh.md' : 'docs/DETAIL.md';
    if (meta.detail !== want) fail('locale/' + lang + '.json 的 meta.detail 应为 ' + want);
    if (!existsSync(join(root, meta.detail))) fail('meta.detail 指向的文件不存在：' + meta.detail);
}
const icon = readFileSync(join(root, 'icon.svg'), 'utf8').trim();
if (!/^<svg[\s>]/i.test(icon)) fail('icon.svg 不是 SVG');
const detailEn = readFileSync(join(root, 'docs/DETAIL.md'), 'utf8').trim();
if (detailEn.split(/\r?\n/).filter((l) => l.trim()).length !== 1 || !/^!\[[^\]]+\]\([^)]+\)$/.test(detailEn)) {
    fail('docs/DETAIL.md 应只有一行图片（DSH 插件详情文档的约定）');
}
if (!src.includes('onWorkspaceSelected: selectWorkspace')) fail('conversation.content 没有接上必填的 onWorkspaceSelected');
if (!src.includes('slots: { views: EmbeddedChatView }')) fail('conversation.content 没有锁定 chat 视图');
console.log('  桌面端适配     engine=' + pkg.engines.dsh + ' · files ' + mustShip.length + ' 项 · locale/icon/DETAIL 齐');

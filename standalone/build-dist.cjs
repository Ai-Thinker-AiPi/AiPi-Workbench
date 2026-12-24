'use strict';

/**
 * S4 Windows 便携打包（等价于 electron-packager 的目录产物，不依赖额外的打包器）：
 *   把已安装的 Electron 44.11.5 运行时 + 独立应用资源组装成
 *   standalone/dist/AiPi-Workbench-win32-x64/AiPi-Workbench.exe
 * 产物完全脱离仓库：resources/app 下复制 main/server/chat-host/preload/renderer，
 * 以及 lib/client.js、assets、icon.svg；不需要 node_modules，不需要 DSH。
 *
 * Run: node build-dist.cjs   (then test with node s4-test.cjs)
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const APP_DIR = __dirname;
const REPO_DIR = path.resolve(__dirname, '..');
const ELECTRON_DIST = path.join(APP_DIR, 'node_modules', 'electron', 'dist');
const DIST_ROOT = path.join(APP_DIR, 'dist');
const OUT = path.join(DIST_ROOT, 'AiPi-Workbench-win32-x64');
const EXE_NAME = 'AiPi-Workbench.exe';

function fail(msg) { console.error('[build-dist] ' + msg); process.exit(1); }
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase(); }
function copyFile(src, dst) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); }
function copyDir(src, dst) {
    fs.mkdirSync(dst, { recursive: true });
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, e.name); const d = path.join(dst, e.name);
        if (e.isDirectory()) copyDir(s, d);
        else if (e.isFile()) fs.copyFileSync(s, d);
    }
}
function countTree(dir) {
    let files = 0; let bytes = 0;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { const c = countTree(p); files += c.files; bytes += c.bytes; }
        else if (e.isFile()) { files += 1; bytes += fs.statSync(p).size; }
    }
    return { files, bytes };
}

// 打包 serialport 的运行时依赖闭包（optionalDependency；真实真机通道需要）。
// pnpm 的 node_modules 是符号链接树，不能整体拷；从 app 入口解析真实目录并按 name 平铺。
function copySerialportRuntime(destNodeModules) {
    const { createRequire } = require('node:module');
    const appReq = createRequire(path.join(APP_DIR, 'main.cjs'));
    const found = new Map();
    const walk = (name, fromReq) => {
        const req = fromReq || appReq;
        let dir = '';
        try { dir = fs.realpathSync(path.dirname(req.resolve(name + '/package.json'))); } catch { /* 包 exports 可能不导出 package.json */ }
        if (!dir) {
            try {
                let d = path.dirname(req.resolve(name));
                for (let i = 0; i < 10 && d; i += 1) {
                    const pj = path.join(d, 'package.json');
                    if (fs.existsSync(pj)) {
                        let p; try { p = JSON.parse(fs.readFileSync(pj, 'utf8')); } catch { break; }
                        if (p.name === name) { dir = fs.realpathSync(d); break; }
                    }
                    d = path.dirname(d);
                }
            } catch { return; }
        }
        if (!dir) return;
        if (found.has(dir)) return;
        let pkg;
        try { pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { return; }
        found.set(dir, pkg.name || name);
        const nextReq = createRequire(path.join(dir, 'package.json'));
        const deps = Object.assign({}, pkg.dependencies || {}, pkg.optionalDependencies || {});
        for (const dep of Object.keys(deps)) walk(dep, nextReq);
    };
    walk('serialport', appReq);
    for (const [dir, name] of found) copyDir(dir, path.join(destNodeModules, name));
    return found.size;
}

if (!fs.existsSync(path.join(ELECTRON_DIST, 'electron.exe'))) fail('未找到 Electron 运行时：' + path.join(ELECTRON_DIST, 'electron.exe') + '（先 pnpm install / node node_modules/electron/install.js）');
const pkg = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8'));

console.log('[build-dist] 清理并复制 Electron 运行时 → ' + OUT);
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(DIST_ROOT, { recursive: true });
copyDir(ELECTRON_DIST, OUT);

// 把主 exe 改名成产品名；保留不带 electron.exe 的单入口。
fs.renameSync(path.join(OUT, 'electron.exe'), path.join(OUT, EXE_NAME));
// 品牌图标 + 版本信息写入 exe（rcedit 是 devDependency；由 patch-exe-icon.cjs 动态 import ESM 包）。
const icoSource = path.join(APP_DIR, 'renderer', 'app-icon.ico');
if (!fs.existsSync(icoSource)) fail('缺少品牌图标 renderer/app-icon.ico（由用户提供的 SVG logo 生成）');
const patched = spawnSync(process.execPath, [path.join(APP_DIR, 'patch-exe-icon.cjs'), path.join(OUT, EXE_NAME), icoSource, pkg.version], { cwd: APP_DIR, stdio: 'inherit' });
if (patched.status !== 0) fail('rcedit 写入图标/版本信息失败');
const defaultAsar = path.join(OUT, 'resources', 'default_app.asar');
if (fs.existsSync(defaultAsar)) fs.rmSync(defaultAsar, { force: true });

const appDir = path.join(OUT, 'resources', 'app');
fs.mkdirSync(appDir, { recursive: true });

// 独立应用运行时入口
const runtimeFiles = [
    'main.cjs', 'preload.cjs', 'server.cjs', 'chat-host.cjs', 'launch.cjs',
    'offline-compile.cjs', 'w2-protocol.cjs', 'w2-device-host.cjs', 'w2-mock-device.cjs',
];
fs.mkdirSync(path.join(appDir, 'standalone'), { recursive: true });
for (const f of runtimeFiles) copyFile(path.join(APP_DIR, f), path.join(appDir, 'standalone', f));
// W1 离线编译依赖（纯 JS）：主进程 offline-compile.cjs require 它。
copyDir(path.join(APP_DIR, 'compiler'), path.join(appDir, 'standalone', 'compiler'));
copyDir(path.join(APP_DIR, 'renderer'), path.join(appDir, 'standalone', 'renderer'));
copyFile(path.join(APP_DIR, 'README.md'), path.join(appDir, 'standalone', 'README.md'));

// 复用的工作台 client / 插件清单 / 图标（main.cjs 的 ROOT_DIR = app 根）
copyFile(path.join(REPO_DIR, 'lib', 'client.js'), path.join(appDir, 'lib', 'client.js'));
copyDir(path.join(REPO_DIR, 'assets'), path.join(appDir, 'assets'));
copyFile(path.join(REPO_DIR, 'icon.svg'), path.join(appDir, 'icon.svg'));
if (fs.existsSync(path.join(REPO_DIR, 'LICENSE'))) copyFile(path.join(REPO_DIR, 'LICENSE'), path.join(appDir, 'LICENSE'));

fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify({
    name: 'aipi-workbench-app',
    productName: 'AiPi Workbench',
    version: pkg.version,
    description: '小安派工作台 · 独立 Electron 桌面应用',
    main: 'standalone/main.cjs',
    private: true,
}, null, 2), 'utf8');

// serialport 是 optionalDependency：没装也不应阻止打包（dev/测试可继续用 mock）。
try {
    const n = copySerialportRuntime(path.join(appDir, 'standalone', 'node_modules'));
    if (n > 0) console.log('[build-dist] bundled serialport packages: ' + n);
} catch (e) {
    console.warn('[build-dist] serialport 未打包（可选）：' + (e && e.message || e));
}

const electronVersion = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'node_modules', 'electron', 'package.json'), 'utf8')).version;
const exePath = path.join(OUT, EXE_NAME);
let info = {
    product: 'AiPi Workbench',
    version: pkg.version,
    electron: electronVersion,
    platform: process.platform,
    arch: process.arch,
    builtAt: new Date().toISOString(),
    executable: EXE_NAME,
    executableSha256: sha256(exePath),
    clientSha256: sha256(path.join(appDir, 'lib', 'client.js')),
    totalFiles: 0,
    totalBytes: 0,
    notes: 'Portable Windows x64 Electron directory; resources/app contains standalone runtime + lib/client.js + assets. No DSH dependency.',
};
fs.writeFileSync(path.join(OUT, 'README-portable.txt'), [
    'AiPi Workbench · 小安派工作台 独立 Electron 应用（Windows x64 便携版）',
    '',
    '启动：双击 AiPi-Workbench.exe（或命令行运行本文件所在目录的 AiPi-Workbench.exe）。',
    '如双击 AiPi-Workbench.exe 没有窗口（本机 Electron sandbox 会启动崩溃）：请双击同目录的 "启动小安派工作台.cmd"（它用 --no-sandbox 启动）。',
    '不需要安装 DSH，不需要 Node；除 AI 对话访问你在「设置」里填写的模型服务外，不需要联网。',
    '',
    '数据目录：默认 %APPDATA%\\aipi-workbench（草稿 autosave.aipi、chat-settings.json、chat-state.json、',
    'plugins/、session.json、recent-files.json、window-state.json）。',
    '本便携版保留 Electron 44.11.5 运行时；详见 BUILD-INFO.json 与 resources/app/standalone/README.md。',
    '本文件只描述便携版；旧 DSH 插件（legacy）不再参与运行。',
].join('\r\n'), 'utf8');
// 本机 / 一般 Windows 的“双击即可用”入口：给 Electron 加 --no-sandbox（仅 .cmd 内容用 ASCII，文件名可为中文；
// 用 %~dp0 处理中文路径；无需改产品默认沙箱标志）。不要依赖 UTF-8 中文内容在 cmd 代码页里的表现。
fs.writeFileSync(path.join(OUT, '启动小安派工作台.cmd'), [
    '@echo off',
    'setlocal',
    'cd /d "%~dp0"',
    'if not exist "%~dp0AiPi-Workbench.exe" exit /b 1',
    'start "" "%~dp0AiPi-Workbench.exe" --no-sandbox %*',
    'endlocal',
    '',
].join('\r\n'), 'ascii');

// 计数口径 = 整个产物目录（含 BUILD-INFO.json 与 README-portable.txt）。因为 BUILD-INFO 自身的大小随数字变化，
// 迭代到稳定值后再断言一次，避免再次出现“元数据写入前计数”的偏差。
const infoPath = path.join(OUT, 'BUILD-INFO.json');
fs.writeFileSync(infoPath, JSON.stringify(info, null, 2), 'utf8');
let stable = false;
for (let attempt = 0; attempt < 12; attempt += 1) {
    const c = countTree(OUT);
    info = { ...info, totalFiles: c.files, totalBytes: c.bytes };
    fs.writeFileSync(infoPath, JSON.stringify(info, null, 2), 'utf8');
    const again = countTree(OUT);
    if (again.files === c.files && again.bytes === c.bytes) { stable = true; break; }
}
const finalCount = countTree(OUT);
if (!stable || finalCount.files !== info.totalFiles || finalCount.bytes !== info.totalBytes) fail('BUILD-INFO 计数未收敛：' + JSON.stringify({ stable, finalCount, infoFiles: info.totalFiles, infoBytes: info.totalBytes }));
fs.writeFileSync(path.join(DIST_ROOT, 'BUILD-INFO.json'), JSON.stringify(info, null, 2), 'utf8');

console.log('[build-dist] 完成：' + exePath);
console.log('[build-dist] files=' + info.totalFiles + ' bytes=' + info.totalBytes + ' (' + (info.totalBytes / 1048576).toFixed(1) + ' MB)');
console.log('[build-dist] exe sha256=' + info.executableSha256);

'use strict';

/**
 * `npm run build:installer`: calls Inno Setup 6 ISCC.exe on installer.iss.
 * Requires `npm run build:dist` first (installer.iss packs dist/AiPi-Workbench-win32-x64).
 * ISCC is not an npm package: set ISCC env or install Inno Setup 6 normally.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const APP_DIR = __dirname;
const pkg = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8'));
const candidates = [
    process.env.ISCC ? path.resolve(process.env.ISCC) : '',
    process.env.ISCC_PATH ? path.resolve(process.env.ISCC_PATH) : '',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Inno Setup 6', 'ISCC.exe') : '',
    'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',
    'C:\\Program Files\\Inno Setup 6\\ISCC.exe',
].filter(Boolean);
const iscc = candidates.find((p) => fs.existsSync(p));
if (!iscc) {
    console.error('[build-installer] 找不到 Inno Setup 6 的 ISCC.exe。请安装 Inno Setup 6，或设环境变量 ISCC 指向 ISCC.exe。');
    process.exit(1);
}
const distSource = path.join(APP_DIR, 'dist', 'AiPi-Workbench-win32-x64', 'AiPi-Workbench.exe');
if (!fs.existsSync(distSource)) {
    console.error('[build-installer] 先运行 npm run build:dist（找不到 ' + distSource + '）');
    process.exit(1);
}
console.log('[build-installer] ISCC: ' + iscc);
console.log('[build-installer] compile: ' + path.join(APP_DIR, 'installer.iss'));
const r = spawnSync(iscc, [path.join(APP_DIR, 'installer.iss')], { cwd: APP_DIR, stdio: 'inherit' });
if (r.error) { console.error('[build-installer] ' + (r.error.message || r.error)); process.exit(1); }
if (r.status !== 0) process.exit(r.status || 1);
const out = path.join(APP_DIR, 'dist', 'installer', 'AiPi-Workbench-Setup-' + pkg.version + '.exe');
if (!fs.existsSync(out)) { console.error('[build-installer] 编译完成但没有找到输出：' + out); process.exit(1); }
const st = fs.statSync(out);
console.log('[build-installer] 完成：' + out + ' (' + st.size + ' bytes)');

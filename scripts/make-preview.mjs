/**
 * 生成「单文件界面预览页」：把 React UMD + 插件 client.js + 垫片内联进一个 HTML。
 *
 * 为什么不用 dsh-useful-tools 的 preview 工具：它要求 DSH 里能定位到 React UMD，
 * 而当前宿主只装了 react 18 的 UMD、react-dom 是 19（无 UMD）；这里改为直接读本地 UMD 文件，
 * 产物完全离线可用、双击即开。
 *
 * 用法：
 *   node scripts/make-preview.mjs [--umd <含 react.js / react-dom.js 的目录>] [--out <路径>]
 * 默认 UMD 目录：%TEMP%\aipi-umd（可用 UMD_DIR 环境变量覆盖）
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

const umdDir = resolve(argOf('--umd', process.env.UMD_DIR || join(process.env.TEMP || '/tmp', 'aipi-umd')));
const outPath = resolve(argOf('--out', join(root, 'docs', 'preview.html')));

const reactPath = join(umdDir, 'react.js');
const domPath = join(umdDir, 'react-dom.js');
for (const [label, p] of [['react.js', reactPath], ['react-dom.js', domPath]]) {
    if (!existsSync(p)) {
        console.error(`✗ 找不到 ${label}：${p}`);
        console.error('  先准备 React 18 的 UMD：npm i react@18.3.1 react-dom@18.3.1，');
        console.error('  再把 umd/react.production.min.js 与 umd/react-dom.production.min.js 复制成 react.js / react-dom.js');
        process.exit(1);
    }
}

const spec = (await import(pathToFileURL(join(root, 'assets', 'preview.spec.mjs')).href)).default;
const clientSrc = readFileSync(join(root, spec.client || 'lib/client.js'), 'utf8');
const reactSrc = readFileSync(reactPath, 'utf8');
const domSrc = readFileSync(domPath, 'utf8');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${spec.title || '小安派工作台 · 界面预览'}</title>
<style>
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;background:#151517;color:#e8eaf0;
  font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;overflow:hidden}
#root{height:100vh;width:100vw;overflow:hidden}
#preview-errors{position:fixed;left:12px;right:12px;top:12px;z-index:99999}
#preview-errors:empty{display:none}
#preview-errors .pe-item{background:#3a1518;border:1px solid #b3261e;border-left:4px solid #ff5449;
  color:#ffd7d3;border-radius:6px;padding:10px 14px;margin:0 0 10px;white-space:pre-wrap;
  font:12.5px/1.6 ui-monospace,Menlo,monospace;max-height:220px;overflow:auto}
#preview-errors .pe-title{color:#ff8a80;font-weight:600;display:block;margin-bottom:4px}
${spec.css || ''}
</style>
</head>
<body>
<div id="preview-errors"></div>
<div id="root"></div>
<script>${reactSrc}</script>
<script>${domSrc}</script>
<script>${spec.harness || ''}</script>
<script>
(function () {
  var box = document.getElementById('preview-errors');
  function render(title, detail) {
    var item = document.createElement('div');
    item.className = 'pe-item';
    var head = document.createElement('span');
    head.className = 'pe-title';
    head.textContent = '[' + title + ']';
    item.appendChild(head);
    item.appendChild(document.createTextNode(String(detail == null ? '' : detail)));
    box.appendChild(item);
    while (box.childElementCount > 20) box.removeChild(box.firstChild);
  }
  window.addEventListener('error', function (e) { render('运行时错误', (e && e.message) || ''); });
  window.addEventListener('unhandledrejection', function (e) { render('未处理的拒绝', (e && e.reason && (e.reason.stack || e.reason.message)) || ''); });
  window.__previewError = render;
})();
</script>
<script>${clientSrc}</script>
<script>${spec.post || ''}</script>
</body>
</html>
`;

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, html, 'utf8');
console.log('✓ ' + outPath);
console.log('  ' + (html.length / 1024 / 1024).toFixed(2) + ' MB（单文件，离线可用）');

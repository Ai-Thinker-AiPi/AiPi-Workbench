(function () {
    'use strict';
    var state = { def: null, seats: [], errors: [] };
    window.__AIPI_STANDALONE__ = state;

    function report(title, detail) {
        var text = String(detail == null ? '' : detail);
        state.errors.push(title + ': ' + text);
        var box = document.getElementById('standalone-errors');
        if (box) {
            var item = document.createElement('div');
            item.className = 'se-item';
            item.textContent = '[' + title + '] ' + text;
            box.appendChild(item);
            while (box.childElementCount > 10) box.removeChild(box.firstChild);
        }
        try { console.error('[aipi-standalone] ' + title, detail); } catch (e) { /* ignore */ }
    }
    window.__AIPI_STANDALONE_REPORT__ = report;

    window.addEventListener('error', function (event) {
        var err = event && event.error;
        report('运行时错误', (err && (err.stack || err.message)) || (event && event.message) || 'unknown');
    });
    window.addEventListener('unhandledrejection', function (event) {
        var reason = event && event.reason;
        report('未处理的 Promise 拒绝', (reason && (reason.stack || reason.message)) || String(reason));
    });

    // lib/client.js 仍是按 DSH 客户端契约写的浏览器 bundle。独立版由本文件在脚本执行前
    // 提供最小的模块加载出口；真正的启动/渲染在 start.js。
    window.__ModuleLoader__ = {
        load: function (def) { state.def = def; },
    };
})();

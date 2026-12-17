(function () {
    'use strict';
    var state = window.__AIPI_STANDALONE__;
    var report = window.__AIPI_STANDALONE_REPORT__ || function (title, detail) { console.error(title, detail); };
    var React = window.React;
    var ReactDOM = window.ReactDOM;
    if (!state || !state.def) { report('启动失败', 'lib/client.js 没有通过 __ModuleLoader__ 提供模块定义'); return; }
    if (!React || !ReactDOM) { report('启动失败', 'React / ReactDOM 资产没有加载'); return; }

    var ctx = {
        slots: {
            inject: function (name, callback) { return callback && callback(); },
            register: function (def, component) {
                state.seats.push({ def: def || {}, comp: component });
                return function () {};
            },
        },
        // 独立版没有 DSH 的 workspace 服务；工作台的独立对话不渲染 DSH 会话，所以不需要它。
        get: function () { return undefined; },
        logger: console,
        inject: function () {},
        effect: function () {},
        on: function () {},
    };

    var mod;
    try {
        mod = state.def.factory(function (name) {
            if (name === 'react') return React;
            throw new Error('独立版未提供该模块：' + name);
        });
        mod.apply(ctx);
    } catch (error) {
        report('工作台启动失败', (error && (error.stack || error.message)) || error);
        return;
    }

    var mainSeat = null;
    for (var i = 0; i < state.seats.length; i += 1) {
        if (state.seats[i].def && state.seats[i].def.name === 'main') { mainSeat = state.seats[i]; break; }
    }
    if (!mainSeat) { report('启动失败', '没有捕获到 main 座位'); return; }

    // S3：独立 AI 对话面板（renderer/chat.js）；加载失败时给出可见兜底而不是白屏。
    var StandaloneChat = window.__AIPI_STANDALONE_CHAT__;
    if (typeof StandaloneChat !== 'function') {
        StandaloneChat = function () {
            return React.createElement('div', { className: 'sa-chat', 'data-standalone-chat': 'error' }, 'AI 对话模块加载失败');
        };
    }

    var props = {
        renderFactorySlot: function (name) {
            if (name === 'conversation.content') return React.createElement(StandaloneChat);
            return null;
        },
        renderSlot: function () { return null; },
    };

    try {
        var root = ReactDOM.createRoot(document.getElementById('root'));
        root.render(React.createElement(mainSeat.comp, props));
        state.mounted = true;
    } catch (error) {
        report('渲染失败', (error && (error.stack || error.message)) || error);
    }
})();

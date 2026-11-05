/**
 * 单文件预览页的垫片（供 `preview gen` 使用）。
 *
 * 目标：双击 assets/preview.html 就能看到与真实 DSH 里一致的工作台界面，
 * 不需要启动宿主。做法是 mock 掉宿主的三个面：
 *   1. window.__ModuleLoader__.load —— 捕获插件工厂，先不执行；
 *   2. require('react') —— 指向页面里内联的 React UMD；
 *   3. ctx.slots —— 只实现 inject/register，把座位组件收集起来。
 *
 * 真实环境里会话是 DSH 原生组件，这里用一个静态占位块代替（明确标注是预览）。
 */
export default {
    title: '小安派工作台 · 界面预览',

    // 页面铺满：真实环境里工作台占满主区域，预览页不能只给一小块
    css: `
      /* 预览页没有 DSH 主题变量，这里补一套与深色 DSH 等价的取值，
         保证单文件打开时的观感与真实环境一致 */
      :root {
        --dsw-alias-bg-base: #151517;
        --dsw-alias-bg-layer-1: #1c1e23;
        --dsw-alias-bg-layer-2: #232324;
        --dsw-alias-border-l2: #2b2e34;
        --dsw-alias-border-l3: #33363c;
        --dsw-alias-border-l4: #3c4047;
        --dsw-alias-label-primary: #e8eaf0;
        --dsw-alias-label-secondary: #b9bec8;
        --dsw-alias-label-tertiary: #8b8f98;
        --dsw-alias-label-caption: #6f747d;
        --dsw-alias-label-dimmed: #5c6169;
        --dsw-alias-label-primary-foreground: #0f1012;
        --dsw-alias-link: #6aa2ff;
        --dsw-alias-interactive-bg-hover: rgba(255, 255, 255, 0.07);
        --dsw-alias-interactive-bg-hover-danger: rgba(255, 92, 92, 0.14);
        --dsw-alias-button-primary-fill: #e8eaf0;
        --dsw-alias-button-primary-hover: #ffffff;
        --dsw-alias-button-info-fill: #2f6feb;
        --dsw-alias-state-business-primary: #6aa2ff;
        --panel: #232324;
        --canvas: #1a1b1e;
        --node: #1f2126;
        --line: #33363c;
        --nline: #3c4047;
        --grid: #26282e;
        --muted: #8b8f98;
        --acc: #5b8cff;
        --acc-soft: rgba(91, 140, 255, 0.16);
        --ok: #46b36a;
        --danger: #e5534b;
        --danger-soft: rgba(229, 83, 75, 0.16);
        --dsw-static-red-400: #ff6b62;
        --dsw-static-green-400: #52c07a;
      }
      html, body { height: 100%; }
      body { margin: 0; padding: 0; background: #151517; overflow: hidden; }
      #root { height: 100vh; width: 100vw; overflow: hidden; }
      #preview-errors:empty { display: none; }
      #preview-errors { position: fixed; left: 12px; right: 12px; top: 12px; z-index: 99999; }
      .aipi-preview-chat { display: flex; flex-direction: column; height: 100%; }
      .aipi-preview-chat .mock-title {
        font: 500 13px/1 -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif;
        color: #8b8f98; padding: 14px 16px 0;
      }
      .aipi-preview-chat .mock-body {
        flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 10px; color: #c9ccd4;
        font: 13px/1.7 -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif;
      }
      .aipi-preview-chat .mock-body b { font-size: 16px; color: #e8eaf0; }
      .aipi-preview-chat .mock-body span { color: #7d818a; font-size: 12px; }
      .aipi-preview-chat .mock-input {
        margin: 0 14px 14px; height: 44px; border-radius: 12px; border: 1px solid #2c2f36;
        background: #1c1e23; color: #6a6f78; font: 12px/44px -apple-system, sans-serif;
        padding: 0 14px;
      }
    `,

    // 垫片：在 client.js 之前执行
    harness: String.raw`
      window.__AIPI_PREVIEW__ = { seats: [], def: null, errors: [] };
      window.__previewError = function (err) {
        window.__AIPI_PREVIEW__.errors.push(String((err && err.stack) || err));
      };
      window.__ModuleLoader__ = {
        load: function (def) { window.__AIPI_PREVIEW__.def = def; }
      };
      window.require = function (name) {
        if (name === 'react') return window.React;
        throw new Error('预览页未提供该模块：' + name);
      };
    `,

    // client.js 之后执行：跑插件的 apply，把 main 座位渲染出来
    post: String.raw`
      (function () {
        var state = window.__AIPI_PREVIEW__;
        if (!state.def) {
          window.__previewError(new Error('client.js 没有调用 __ModuleLoader__.load'));
          return;
        }
        var React = window.React;
        var h = React.createElement;

        var seats = state.seats;
        var ctx = {
          slots: {
            inject: function (name, cb) { try { return cb && cb(); } catch (e) { window.__previewError(e); } },
            register: function (def, comp) {
              seats.push({ def: def || {}, comp: comp });
              return function () {};
            }
          },
          logger: { info: function () {}, warn: function () {}, error: function () {} },
          inject: function () {},
          effect: function () {},
          on: function () {}
        };

        var mod;
        try {
          mod = state.def.factory(window.require);
          mod.apply(ctx);
        } catch (e) {
          window.__previewError(e);
          return;
        }

        var main = seats.filter(function (s) { return s.def && s.def.name === 'main'; })[0] || seats[0];
        if (!main) {
          window.__previewError(new Error('没有捕获到 main 座位'));
          return;
        }

        // 会话占位：真实环境里这块是 DSH 原生会话，这里只做静态示意
        var props = {
          renderFactorySlot: function () {
            return h('div', { className: 'aipi-preview-chat' },
              h('div', { className: 'mock-title' }, '会话'),
              h('div', { className: 'mock-body' },
                h('b', null, '探索未至之境'),
                h('span', null, '此处为 DSH 原生会话，预览页以占位代替'),
                h('span', null, '真实环境中可直接对话，让 AI 帮你搭画布')
              ),
              h('div', { className: 'mock-input' }, '发消息或创建任务，/ 调用指令，@ 文件或对话')
            );
          },
          renderSlot: function () { return null; }
        };

        try {
          window.ReactDOM.createRoot(document.getElementById('root')).render(h(main.comp, props));
        } catch (e) {
          window.__previewError(e);
        }
      })();
    `,

    client: 'lib/client.js',
    output: 'assets/preview.html'
};

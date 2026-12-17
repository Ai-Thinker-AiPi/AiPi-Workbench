(function () {
    'use strict';
    var React = window.React;
    if (!React) return;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;

    function makeSession(title) {
        return {
            id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
            title: title || '新对话',
            messages: [],
        };
    }

    function errorText(error) { return (error && (error.message || String(error))) || '未知错误'; }

    /**
     * 独立 AI 对话面板（S3）：不调用 DSH conversation.content，只通过 preload 的 aipiDesktop.chat。
     * 设置/历史都在 userData；发起请求在主进程（渲染层无 Node，不接触 API Key 以外的网络配置）。
     */
    function StandaloneChat() {
        var api = window.aipiDesktop && window.aipiDesktop.chat;
        var sessionsState = useState([]); var sessions = sessionsState[0]; var setSessions = sessionsState[1];
        var activeState = useState(null); var activeId = activeState[0]; var setActiveId = activeState[1];
        var readyState = useState(false); var ready = readyState[0]; var setReady = readyState[1];
        var settingsState = useState({ baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', apiKey: '' });
        var settings = settingsState[0]; var setSettings = settingsState[1];
        var settingsReadyState = useState(false); var settingsReady = settingsReadyState[0]; var setSettingsReady = settingsReadyState[1];
        var showState = useState(false); var showSettings = showState[0]; var setShowSettings = showState[1];
        var formState = useState({ baseUrl: '', model: '', apiKey: '' }); var form = formState[0]; var setForm = formState[1];
        var settingsErrorState = useState(''); var settingsError = settingsErrorState[0]; var setSettingsError = settingsErrorState[1];
        // 请求状态按会话隔离：切到别的会话时，不把自己的错误/等待状态带过去，也不会把错误重试串到另一个会话。
        var requestsState = useState({}); var requests = requestsState[0]; var setRequests = requestsState[1];
        var fatalState = useState(''); var fatal = fatalState[0]; var setFatal = fatalState[1];
        var inputState = useState(''); var input = inputState[0]; var setInput = inputState[1];
        var listRef = useRef(null);

        var active = null;
        for (var i = 0; i < sessions.length; i += 1) { if (sessions[i].id === activeId) { active = sessions[i]; break; } }
        if (!active && sessions.length) active = sessions[0];
        var messages = (active && active.messages) || [];
        var activeRequest = (active && requests[active.id]) || {};
        var busy = !!activeRequest.busy;
        var error = activeRequest.error || fatal || '';

        useEffect(function () {
            var cancelled = false;
            (async function () {
                if (!api) { if (!cancelled) { setReady(true); setSettingsReady(true); setFatal('独立对话接口不可用（preload 没有 aipiDesktop.chat）'); } return; }
                try {
                    var st = await api.loadState();
                    var list = st && Array.isArray(st.sessions) ? st.sessions.slice() : [];
                    var id = st && st.activeId && list.some(function (s) { return s.id === st.activeId; }) ? st.activeId : (list[0] && list[0].id) || null;
                    if (!list.length) { var fresh = makeSession(); list = [fresh]; id = fresh.id; }
                    if (!cancelled) { setSessions(list); setActiveId(id); setReady(true); }
                } catch (e) {
                    if (!cancelled) { var s = makeSession(); setSessions([s]); setActiveId(s.id); setReady(true); }
                }
                try {
                    var se = await api.getSettings();
                    if (!cancelled && se && typeof se === 'object') setSettings({ baseUrl: se.baseUrl || '', model: se.model || '', apiKey: se.apiKey || '' });
                } catch (e) { /* settings load failure leaves defaults */ }
                finally { if (!cancelled) setSettingsReady(true); }
            })();
            return function () { cancelled = true; };
        }, []);

        useEffect(function () {
            if (!ready || !api) return;
            try {
                var p = api.saveState({ activeId: activeId, sessions: sessions });
                if (p && typeof p.catch === 'function') p.catch(function () {});
            } catch (e) { /* persistence is best-effort */ }
        }, [ready, sessions, activeId]);

        useEffect(function () {
            var el = listRef.current;
            if (el) el.scrollTop = el.scrollHeight;
        }, [messages.length, busy, activeId]);

        async function requestReply(sessionId, msgs) {
            if (!api) return;
            setRequests(function (prev) { return Object.assign({}, prev, { [sessionId]: { busy: true, error: '' } }); });
            try {
                var res = await api.send(msgs.map(function (m) { return { role: m.role, content: m.content }; }));
                if (!res || !res.ok) {
                    setRequests(function (prev) { return Object.assign({}, prev, { [sessionId]: { busy: false, error: (res && res.error) || '请求失败' } }); });
                    return;
                }
                var reply = { role: 'assistant', content: String(res.content || ''), at: new Date().toISOString() };
                setSessions(function (prev) {
                    return prev.map(function (s) { return s.id === sessionId ? Object.assign({}, s, { messages: (s.messages || []).concat([reply]) }) : s; });
                });
                setRequests(function (prev) { return Object.assign({}, prev, { [sessionId]: { busy: false, error: '' } }); });
            } catch (e) {
                setRequests(function (prev) { return Object.assign({}, prev, { [sessionId]: { busy: false, error: '请求失败：' + errorText(e) } }); });
            }
        }

        function sendMessage() {
            var text = String(input || '').trim();
            if (!text || busy || !active) return;
            setInput('');
            var userMsg = { role: 'user', content: text, at: new Date().toISOString() };
            var sid = active.id;
            var nextMsgs = messages.concat([userMsg]);
            var title = active.title;
            if (!title || title === '新对话') title = text.replace(/\s+/g, ' ').slice(0, 24);
            setSessions(function (prev) {
                return prev.map(function (s) { return s.id === sid ? Object.assign({}, s, { title: title, messages: nextMsgs }) : s; });
            });
            requestReply(sid, nextMsgs);
        }

        function retry() {
            if (busy || !active || !messages.length) return;
            requestReply(active.id, messages);
        }

        function newChat() {
            if (sessions.length >= 200) { setFatal('会话数量已达上限 200，请先删除旧会话（当前版本暂无删除入口）。'); return; }
            setFatal('');
            var s = makeSession();
            setSessions(function (prev) { return prev.concat([s]); });
            setActiveId(s.id); setInput('');
        }

        function openSettings() {
            setForm({ baseUrl: settings.baseUrl || '', model: settings.model || '', apiKey: settings.apiKey || '' });
            setSettingsError(''); setShowSettings(true);
        }

        function saveSettingsClick() {
            if (!api) return;
            setSettingsError('');
            Promise.resolve(api.saveSettings({ baseUrl: form.baseUrl, model: form.model, apiKey: form.apiKey })).then(function (res) {
                if (!res || !res.ok) { setSettingsError((res && res.error) || '保存失败'); return; }
                setSettings(res.settings || form);
                setShowSettings(false);
            }).catch(function (e) { setSettingsError(errorText(e)); });
        }

        var header = h('div', { className: 'sa-chat-head' },
            h('div', { className: 'sa-chat-brand', title: '小安派 AI 助手' },
                h('img', { className: 'sa-chat-logo', src: '/renderer/brand-logo.svg', alt: '小安派工作台' })),
            h('select', {
                className: 'sa-chat-sessions', 'aria-label': '会话列表', value: activeId || '',
                onChange: function (e) { setActiveId(e.target.value); setInput(''); },
            }, sessions.map(function (s) { return h('option', { key: s.id, value: s.id }, s.title || '新对话'); })),
            h('button', { type: 'button', className: 'sa-chat-btn', onClick: newChat }, '新对话'),
            h('button', { type: 'button', className: 'sa-chat-btn', onClick: openSettings }, '设置')
        );

        var body;
        if (!ready) {
            body = h('div', { className: 'sa-chat-body sa-chat-loading' }, '加载对话…');
        } else if (!messages.length) {
            body = h('div', { className: 'sa-chat-body sa-chat-welcome' },
                h('img', { className: 'sa-chat-welcome-logo', src: '/renderer/brand-logo.svg', alt: '小安派工作台' }),
                h('h2', { className: 'sa-chat-welcome-title' }, '小安派 AI 助手'),
                h('p', { className: 'sa-chat-welcome-copy' }, '独立对话面板：使用你自己的模型 API Key（默认 DeepSeek，任何 OpenAI 兼容 /chat/completions 接口都可以）。'),
                h('p', { className: 'sa-chat-welcome-copy' }, '对话历史只保存在本机应用数据目录；不会读取 DSH 的账号或会话。'),
                settingsReady && !settings.apiKey ? h('div', { className: 'sa-chat-setup-hint' },
                    h('span', {}, '还没有配置 API Key，请先打开设置填入模型服务信息。'),
                    h('button', { type: 'button', className: 'sa-chat-btn primary', onClick: openSettings }, '打开设置')
                ) : null
            );
        } else {
            body = h('div', { className: 'sa-chat-body sa-chat-messages', ref: listRef },
                messages.map(function (m, idx) {
                    return h('div', { key: String(idx) + '-' + m.role, className: 'sa-chat-msg ' + m.role, 'data-role': m.role },
                        h('div', { className: 'sa-chat-role' }, m.role === 'user' ? '你' : 'AI'),
                        h('div', { className: 'sa-chat-bubble' }, m.content)
                    );
                })
            );
        }

        var errorBox = error ? h('div', { className: 'sa-chat-error', role: 'alert' },
            h('div', { className: 'sa-chat-error-text' }, error),
            h('div', { className: 'sa-chat-error-actions' },
                h('button', { type: 'button', className: 'sa-chat-btn primary', onClick: retry, disabled: busy }, '重试'),
                h('button', { type: 'button', className: 'sa-chat-btn', onClick: openSettings }, '打开设置')
            )
        ) : null;

        var composer = h('div', { className: 'sa-chat-compose' },
            h('textarea', {
                className: 'sa-chat-textarea', rows: 2,
                placeholder: '输入消息，Enter 发送，Shift+Enter 换行',
                'aria-label': '对话输入', value: input,
                onChange: function (e) { setInput(e.target.value); },
                onKeyDown: function (e) {
                    if (e.key === 'Enter' && !e.shiftKey) {
                        if (e.nativeEvent && e.nativeEvent.isComposing) return;
                        e.preventDefault(); sendMessage();
                    }
                },
            }),
            h('button', { type: 'button', className: 'sa-chat-send', onClick: sendMessage, disabled: busy || !String(input || '').trim() }, busy ? '发送中…' : '发送')
        );

        var modal = !showSettings ? null : h('div', {
            className: 'sa-chat-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'AI 服务设置',
            onClick: function (e) { if (e.target === e.currentTarget) setShowSettings(false); },
        }, h('div', { className: 'sa-chat-modal-card' },
            h('h3', { className: 'sa-chat-modal-title' }, 'AI 服务设置'),
            h('p', { className: 'sa-chat-modal-note' }, '支持 OpenAI 兼容的 /chat/completions 接口（默认 DeepSeek）。API Key 只保存在本机应用数据目录，不写日志。'),
            h('label', { className: 'sa-chat-field' }, h('span', {}, '接口地址（baseURL）'),
                h('input', { type: 'text', 'data-field': 'base-url', value: form.baseUrl, placeholder: 'https://api.deepseek.com', onChange: function (e) { setForm(Object.assign({}, form, { baseUrl: e.target.value })); } })),
            h('label', { className: 'sa-chat-field' }, h('span', {}, '模型'),
                h('input', { type: 'text', 'data-field': 'model', value: form.model, placeholder: 'deepseek-chat', onChange: function (e) { setForm(Object.assign({}, form, { model: e.target.value })); } })),
            h('label', { className: 'sa-chat-field' }, h('span', {}, 'API Key'),
                h('input', { type: 'password', 'data-field': 'api-key', value: form.apiKey, placeholder: 'sk-…', autoComplete: 'off', onChange: function (e) { setForm(Object.assign({}, form, { apiKey: e.target.value })); } })),
            settingsError ? h('div', { className: 'sa-chat-settings-error', role: 'alert' }, settingsError) : null,
            h('div', { className: 'sa-chat-modal-actions' },
                h('button', { type: 'button', className: 'sa-chat-btn', onClick: function () { setShowSettings(false); } }, '取消'),
                h('button', { type: 'button', className: 'sa-chat-btn primary', onClick: saveSettingsClick }, '保存')
            )
        ));

        return h('div', { className: 'sa-chat', 'data-standalone-chat': 'chat' },
            header, body, errorBox,
            busy ? h('div', { className: 'sa-chat-busy' }, '正在等待模型回复…') : null,
            composer, modal
        );
    }

    window.__AIPI_STANDALONE_CHAT__ = StandaloneChat;
})();

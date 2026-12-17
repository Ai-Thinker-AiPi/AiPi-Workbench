'use strict';

/**
 * S3 独立对话宿主：provider 设置 / 会话历史持久化 / 非流式 OpenAI 兼容 /chat/completions 请求。
 *
 * 只由主进程调用；API Key 只存在 userData/chat-settings.json，不写日志、不发给渲染层以外。
 * 渲染层仅通过 preload 的 window.aipiDesktop.chat.* 调用。
 */
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_SETTINGS = Object.freeze({ baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', apiKey: '' });
const MAX_MESSAGES_SENT = 50;
const MAX_MESSAGE_LEN = 100000;
const MAX_TOTAL_LEN = 300000;
const MAX_STORED_MESSAGES = 200;
const MAX_CONTENT_LEN = 100000;
const REQUEST_TIMEOUT_MS = 60000;

function createChatHost({ userDataDir }) {
    const settingsPath = path.join(userDataDir, 'chat-settings.json');
    const statePath = path.join(userDataDir, 'chat-state.json');

    function readJson(file, fallback) {
        try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
    }
    function writeJson(file, value) {
        const tmp = file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
        fs.renameSync(tmp, file);
    }

    function normalizeSettings(raw) {
        const s = raw && typeof raw === 'object' ? raw : {};
        const out = { ...DEFAULT_SETTINGS };
        if (typeof s.baseUrl === 'string' && s.baseUrl.trim()) out.baseUrl = s.baseUrl.trim().slice(0, 300);
        if (typeof s.model === 'string' && s.model.trim()) out.model = s.model.trim().slice(0, 120);
        if (typeof s.apiKey === 'string') out.apiKey = s.apiKey.trim().slice(0, 500);
        return out;
    }

    function loadSettings() { return normalizeSettings(readJson(settingsPath, null)); }
    function getSettings() { return loadSettings(); }

    function saveSettings(input) {
        if (!input || typeof input !== 'object') return { ok: false, error: '设置格式不正确' };
        const baseUrl = typeof input.baseUrl === 'string' ? input.baseUrl.trim() : '';
        const model = typeof input.model === 'string' ? input.model.trim() : '';
        const apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
        if (!baseUrl) return { ok: false, error: '请填写接口地址（baseURL）' };
        let u;
        try { u = new URL(baseUrl); } catch { return { ok: false, error: '接口地址不是合法 URL（需要 http:// 或 https:// 开头）' }; }
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, error: '接口地址只能使用 http:// 或 https://' };
        const isLoopback = u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1' || u.hostname === '[::1]';
        if (u.protocol === 'http:' && !isLoopback) return { ok: false, error: '非本机接口地址必须使用 https://（避免 API Key 明文传输）' };
        if (baseUrl.length > 300) return { ok: false, error: '接口地址太长' };
        if (!model) return { ok: false, error: '请填写模型名（如 deepseek-chat）' };
        if (model.length > 120) return { ok: false, error: '模型名太长' };
        if (apiKey.length > 500) return { ok: false, error: 'API Key 太长' };
        const saved = { baseUrl, model, apiKey };
        try { writeJson(settingsPath, saved); } catch (error) { return { ok: false, error: '保存设置失败：' + String(error.message || error) }; }
        return { ok: true, settings: saved };
    }

    function cleanMessage(m) {
        if (!m || typeof m !== 'object') return null;
        const role = m.role;
        if (role !== 'user' && role !== 'assistant' && role !== 'system') return null;
        if (typeof m.content !== 'string') return null;
        const content = m.content.length > MAX_CONTENT_LEN ? m.content.slice(0, MAX_CONTENT_LEN) : m.content;
        if (!content.trim()) return null;
        const out = { role, content };
        if (typeof m.at === 'string') out.at = m.at.slice(0, 40);
        return out;
    }

    function normalizeState(raw) {
        const s = raw && typeof raw === 'object' ? raw : {};
        // 新会话 append 在末尾：保留最近 200 个，避免超过上限后最新会话被丢弃。
        const list = Array.isArray(s.sessions) ? s.sessions.slice(-200) : [];
        const sessions = [];
        for (const item of list) {
            if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id) continue;
            const messages = (Array.isArray(item.messages) ? item.messages : [])
                .slice(-MAX_STORED_MESSAGES)
                .map(cleanMessage)
                .filter(Boolean);
            sessions.push({
                id: item.id.slice(0, 80),
                title: (typeof item.title === 'string' && item.title ? item.title : '新对话').slice(0, 80),
                messages,
            });
        }
        let activeId = typeof s.activeId === 'string' ? s.activeId : null;
        if (!sessions.some((x) => x.id === activeId)) activeId = sessions.length ? sessions[0].id : null;
        return { activeId, sessions };
    }

    function loadState() { return normalizeState(readJson(statePath, null)); }
    function saveState(state) {
        try {
            const clean = normalizeState(state);
            writeJson(statePath, clean);
            return { ok: true };
        } catch (error) { return { ok: false, error: String(error.message || error) }; }
    }

    function endpointFor(baseUrl) {
        try {
            const u = new URL(String(baseUrl));
            if (!/\/chat\/completions\/?$/i.test(u.pathname)) {
                u.pathname = u.pathname.replace(/\/+$/, '') + '/chat/completions';
            }
            return u.toString();
        } catch {
            return String(baseUrl).replace(/\/+$/, '') + '/chat/completions';
        }
    }

    function sanitizeForSend(messages) {
        if (!Array.isArray(messages)) return { error: '消息格式不正确' };
        const clean = [];
        let total = 0;
        for (const m of messages.slice(-MAX_MESSAGES_SENT)) {
            if (!m || typeof m !== 'object') continue;
            if (m.role !== 'user' && m.role !== 'assistant' && m.role !== 'system') continue;
            if (typeof m.content !== 'string' || !m.content.trim()) continue;
            if (m.content.length > MAX_MESSAGE_LEN) return { error: '单条消息过长（最多 ' + MAX_MESSAGE_LEN + ' 字符）' };
            total += m.content.length;
            if (total > MAX_TOTAL_LEN) return { error: '对话内容过长（最多 ' + MAX_TOTAL_LEN + ' 字符），请新建对话' };
            clean.push({ role: m.role, content: m.content });
        }
        if (!clean.length) return { error: '没有可发送的消息' };
        return { messages: clean };
    }

    async function send(messages) {
        const settings = loadSettings();
        if (!settings.apiKey) {
            return { ok: false, code: 'NO_API_KEY', error: '还没有配置 API Key。请点右上角「设置」填入 DeepSeek（或 OpenAI 兼容）的 API Key。' };
        }
        const prepared = sanitizeForSend(messages);
        if (prepared.error) return { ok: false, code: 'BAD_MESSAGES', error: prepared.error };

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        let response;
        try {
            response = await fetch(endpointFor(settings.baseUrl), {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: 'Bearer ' + settings.apiKey,
                },
                body: JSON.stringify({ model: settings.model, messages: prepared.messages, stream: false }),
                signal: controller.signal,
                redirect: 'manual',
            });
        } catch (error) {
            clearTimeout(timer);
            const aborted = error && (error.name === 'AbortError' || /abort/i.test(String(error.message || '')));
            return { ok: false, code: aborted ? 'TIMEOUT' : 'NETWORK', error: aborted ? '请求超时（超过 ' + Math.round(REQUEST_TIMEOUT_MS / 1000) + ' 秒没有回复），请检查网络或稍后重试。' : '无法连接模型服务：' + String((error && error.message) || error) };
        }
        let raw = '';
        try { raw = await response.text(); } catch (error) {
            clearTimeout(timer);
            const aborted = error && (error.name === 'AbortError' || /abort/i.test(String(error.message || '')));
            return { ok: false, code: aborted ? 'TIMEOUT' : 'NETWORK', error: aborted ? '请求超时（超过 ' + Math.round(REQUEST_TIMEOUT_MS / 1000) + ' 秒没有回复），请检查网络或稍后重试。' : '读取模型响应失败：' + String((error && error.message) || error) };
        }
        clearTimeout(timer);
        let data = null;
        try { data = JSON.parse(raw); } catch { /* plain text */ }
        if (!response.ok) {
            let detail = '';
            if (data && data.error) detail = typeof data.error === 'string' ? data.error : String(data.error.message || '');
            if (!detail) detail = raw.slice(0, 300);
            let message;
            if (response.status === 401 || response.status === 403) message = 'API Key 无效或无权限（HTTP ' + response.status + '）' + (detail ? '：' + detail : '');
            else if (response.status === 429) message = '请求被限流（HTTP 429），请稍后重试' + (detail ? '：' + detail : '');
            else if (response.status >= 500) message = '模型服务暂时不可用（HTTP ' + response.status + '）' + (detail ? '：' + detail : '');
            else message = '请求失败（HTTP ' + response.status + '）' + (detail ? '：' + detail : '');
            return { ok: false, status: response.status, code: 'HTTP_' + response.status, error: message };
        }
        let content = '';
        if (data && Array.isArray(data.choices) && data.choices[0]) {
            const c = data.choices[0];
            if (c.message && typeof c.message.content === 'string') content = c.message.content;
            else if (typeof c.text === 'string') content = c.text;
        }
        if (!content.trim()) return { ok: false, code: 'EMPTY', error: '模型返回了空内容' };
        return { ok: true, content, model: (data && typeof data.model === 'string' && data.model) || settings.model };
    }

    return { getSettings, saveSettings, loadState, saveState, send };
}

module.exports = { createChatHost };

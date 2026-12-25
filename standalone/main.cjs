'use strict';

/**
 * 小安派工作台 · 独立 Electron 应用主进程（S2）
 *
 * 不加载 DSH、不读取 DSH profile；只在 127.0.0.1 随机端口起本地宿主服务，
 * 用会话 token（cookie）保护页面/接口，并用启用 contextIsolation / 禁 nodeIntegration 的
 * BrowserWindow 打开界面。数据（draft / plugins / window-state / session / recent）都在自有 userData 目录。
 */
const { app, BrowserWindow, shell, ipcMain, dialog, session, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { createStandaloneServer } = require('./server.cjs');
const { createChatHost } = require('./chat-host.cjs');
const { compileOffline } = require('./offline-compile.cjs');
const { createW2DeviceHost } = require('./w2-device-host.cjs');

const ROOT_DIR = path.resolve(__dirname, '..');
let mainWindow = null;
let host = null;
let chatHost = null;
let w2Host = null;
let windowStateTimer = null;
let rendererDirty = false;
let forceClose = false;
let discardDraftOnClose = false;
// 测试钩子只在不打包（开发/自动化）时可用；正式打包产物忽略这些环境变量。
const TEST_HOOKS = !app.isPackaged;
const authorizedWritePaths = new Set();
const normalizePathKey = (p) => { try { return path.resolve(String(p)).toLowerCase(); } catch { return ''; } };

app.setName('AiPi Workbench');
try { app.setAppUserModelId('com.aipi.workbench'); } catch { /* Windows taskbar grouping */ }
// 独立数据目录：不复用 DSH 的任何路径；测试可用 AIPI_WORKBENCH_USER_DATA 指向工作区/临时目录。
const userDataDir = process.env.AIPI_WORKBENCH_USER_DATA
    ? path.resolve(process.env.AIPI_WORKBENCH_USER_DATA)
    : path.join(app.getPath('appData'), 'aipi-workbench');
try { fs.mkdirSync(userDataDir, { recursive: true }); } catch (error) { console.error('[aipi-workbench] cannot create userData:', error); }
app.setPath('userData', userDataDir);

const draftPath = path.join(userDataDir, 'autosave.aipi');
const windowStatePath = path.join(userDataDir, 'window-state.json');
const sessionPath = path.join(userDataDir, 'session.json');
const recentPath = path.join(userDataDir, 'recent-files.json');

function readWindowState() {
    try {
        const s = JSON.parse(fs.readFileSync(windowStatePath, 'utf8'));
        if (!s || typeof s !== 'object') return null;
        return s;
    } catch { return null; }
}

function saveWindowState(win) {
    if (!win || win.isDestroyed()) return;
    try {
        const b = win.getNormalBounds ? win.getNormalBounds() : win.getBounds();
        fs.writeFileSync(windowStatePath, JSON.stringify({ ...b, maximized: win.isMaximized() }), 'utf8');
    } catch { /* window state is best-effort */ }
}

function scheduleWindowState() {
    clearTimeout(windowStateTimer);
    windowStateTimer = setTimeout(() => saveWindowState(mainWindow), 400);
}

function readJsonFile(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function readRecent() {
    const raw = readJsonFile(recentPath, []);
    if (!Array.isArray(raw)) return [];
    return raw.filter((x) => x && typeof x.path === 'string' && typeof x.name === 'string').slice(0, 8);
}

function addRecent(filePath) {
    try {
        const abs = path.resolve(filePath);
        const rest = readRecent().filter((x) => normalizePathKey(x.path) !== normalizePathKey(abs));
        rest.unshift({ path: abs, name: path.basename(abs) });
        fs.writeFileSync(recentPath, JSON.stringify(rest.slice(0, 8), null, 2), 'utf8');
    } catch { /* recent list is best-effort */ }
}

function loadSessionData() {
    const s = readJsonFile(sessionPath, null);
    if (!s || typeof s !== 'object' || typeof s.path !== 'string' || !s.path) return null;
    const abs = path.resolve(s.path);
    if (!fs.existsSync(abs)) return null;
    return {
        path: abs,
        name: typeof s.name === 'string' && s.name ? s.name : path.basename(abs),
        fingerprint: typeof s.fingerprint === 'string' ? s.fingerprint : null,
    };
}

function createWindow() {
    discardDraftOnClose = false;
    forceClose = false;
    rendererDirty = false;
    const defaults = { width: 1440, height: 900 };
    const saved = readWindowState() || {};
    const opts = {
        ...defaults,
        minWidth: 1024,
        minHeight: 680,
        show: false,
        backgroundColor: '#151517',
        title: '小安派工作台',
        icon: path.join(__dirname, 'renderer', 'app-icon.png'),
        autoHideMenuBar: true,
        webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    };
    if (Number.isFinite(saved.width) && saved.width >= 1024) opts.width = Math.round(saved.width);
    if (Number.isFinite(saved.height) && saved.height >= 680) opts.height = Math.round(saved.height);
    if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
        const visible = screen.getAllDisplays().some((d) => {
            const a = d.workArea;
            return saved.x + opts.width > a.x + 80 && saved.x < a.x + a.width - 80
                && saved.y + opts.height > a.y + 80 && saved.y < a.y + a.height - 80;
        });
        if (visible) { opts.x = Math.round(saved.x); opts.y = Math.round(saved.y); }
    }

    mainWindow = new BrowserWindow(opts);
    if (saved.maximized) mainWindow.maximize();
    mainWindow.once('ready-to-show', () => { if (mainWindow) mainWindow.show(); });
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
        return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (event, url) => {
        if (!host || !url.startsWith(host.url)) event.preventDefault();
    });
    mainWindow.webContents.on('will-prevent-unload', (event) => {
        // 渲染层因 dirty 挂着 beforeunload；用户已确认“丢弃草稿并关闭”时放行卸载。
        if (forceClose) event.preventDefault();
    });
    mainWindow.on('resize', scheduleWindowState);
    mainWindow.on('move', scheduleWindowState);
    mainWindow.on('close', (event) => {
        saveWindowState(mainWindow);
        // 有未写入 .aipi 文件的更改时给一次原生确认；只有 autosave 草稿，没有其它副本。
        if (!forceClose && rendererDirty) {
            event.preventDefault();
            const testChoice = TEST_HOOKS && process.env.AIPI_WORKBENCH_TEST_CLOSE_CHOICE !== undefined
                ? (process.env.AIPI_WORKBENCH_TEST_CLOSE_CHOICE === '1' ? 1 : 0) : null;
            const choice = testChoice !== null ? testChoice : dialog.showMessageBoxSync(mainWindow, {
                type: 'warning',
                title: '未保存的更改',
                message: '当前工程有尚未保存到 .aipi 文件的更改',
                detail: '自动保存的草稿只在应用数据目录里，尚未写入 .aipi 文件。\n选择“丢弃草稿并关闭”会删除这份草稿且无法恢复；若要保留，请取消后先点“保存”。',
                buttons: ['取消', '丢弃草稿并关闭'],
                defaultId: 0,
                cancelId: 0,
                noLink: true,
            });
            if (choice === 1) {
                discardDraftOnClose = true;
                try { if (fs.existsSync(draftPath)) fs.unlinkSync(draftPath); } catch { /* ignore */ }
                rendererDirty = false;
                forceClose = true;
                mainWindow.close();
            }
        }
    });
    mainWindow.on('closed', () => {
        if (discardDraftOnClose) {
            try { if (fs.existsSync(draftPath)) fs.unlinkSync(draftPath); } catch { /* ignore */ }
        }
        mainWindow = null; rendererDirty = false;
    });
    mainWindow.loadURL(host.url + '?token=' + encodeURIComponent(host.token));
}

function registerIpc() {
    ipcMain.handle('aipi-workbench:app-info', () => ({
        name: 'AiPi Workbench',
        version: app.getVersion(),
        electron: process.versions.electron,
        platform: process.platform,
        userDataDir,
        rootDir: ROOT_DIR,
        standalone: true,
        pid: process.pid,
    }));

    // 自动保存草稿：同步 IPC，供 lib/client.js 的 standalone 分支在挂载时同步读取；
    // 避免随机端口导致 localStorage origin 变化、重启后 autosave 丢失。
    ipcMain.on('aipi-workbench:draft-read', (event) => {
        try { event.returnValue = fs.readFileSync(draftPath, 'utf8'); } catch { event.returnValue = ''; }
    });
    ipcMain.on('aipi-workbench:draft-write', (event, text) => {
        try {
            if (discardDraftOnClose) { event.returnValue = false; return; }
            if (typeof text !== 'string' || text.length > 5 * 1024 * 1024) throw new Error('bad draft');
            fs.writeFileSync(draftPath, text, 'utf8');
            event.returnValue = true;
        } catch { event.returnValue = false; }
    });
    ipcMain.on('aipi-workbench:draft-clear', (event) => {
        try { if (fs.existsSync(draftPath)) fs.unlinkSync(draftPath); } catch { /* ignore */ }
        event.returnValue = true;
    });
    ipcMain.on('aipi-workbench:dirty-changed', (event, value) => {
        if (mainWindow && event.sender === mainWindow.webContents) rendererDirty = !!value;
    });
    ipcMain.handle('aipi-workbench:close-window', (event) => {
        if (!TEST_HOOKS) return { ok: false, error: 'only available in unpackaged test builds' };
        if (!mainWindow || event.sender !== mainWindow.webContents) return { ok: false };
        mainWindow.close();
        return { ok: true };
    });

    // S3 独立 AI 对话：设置/历史只落自有 userData；网络请求在主进程发出（渲染层无 Node）。
    ipcMain.handle('aipi-workbench:chat-get-settings', () => chatHost.getSettings());
    ipcMain.handle('aipi-workbench:chat-save-settings', (_event, input) => chatHost.saveSettings(input));
    ipcMain.handle('aipi-workbench:chat-load-state', () => chatHost.loadState());
    ipcMain.handle('aipi-workbench:chat-save-state', (_event, state) => chatHost.saveState(state));
    ipcMain.handle('aipi-workbench:chat-send', (_event, messages) => chatHost.send(messages));

    // 上次显式保存/打开的文件路径 + baseline 指纹（不含 savedAt），重启后恢复文件绑定与 dirty 基线。
    ipcMain.handle('aipi-workbench:session-load', async () => {
        try {
            const s = loadSessionData();
            if (!s) return { ok: true, session: null };
            authorizedWritePaths.add(normalizePathKey(s.path));
            let text = '';
            try { text = await fs.promises.readFile(s.path, 'utf8'); } catch { return { ok: true, session: null }; }
            if (text.length > 5 * 1024 * 1024) return { ok: true, session: null };
            return { ok: true, session: { ...s, text } };
        } catch { return { ok: true, session: null }; }
    });
    ipcMain.handle('aipi-workbench:session-save', (_event, value) => {
        try {
            const s = value && typeof value === 'object' ? value : {};
            const abs = typeof s.path === 'string' && s.path ? path.resolve(s.path) : '';
            if (!abs) { try { if (fs.existsSync(sessionPath)) fs.unlinkSync(sessionPath); } catch { /* ignore */ } return { ok: true, cleared: true }; }
            if (!authorizedWritePaths.has(normalizePathKey(abs))) return { ok: false, error: '未授权的会话文件路径' };
            const clean = {
                path: abs,
                name: typeof s.name === 'string' ? s.name : path.basename(abs),
                fingerprint: typeof s.fingerprint === 'string' ? s.fingerprint.slice(0, 2 * 1024 * 1024) : null,
            };
            fs.writeFileSync(sessionPath, JSON.stringify(clean, null, 2), 'utf8');
            return { ok: true };
        } catch (error) { return { ok: false, error: String(error && error.message || error) }; }
    });
    ipcMain.handle('aipi-workbench:recent-list', () => readRecent());

    ipcMain.handle('aipi-workbench:save-project', async (_event, payload) => {
        try {
            const p = payload && typeof payload === 'object' ? payload : {};
            const given = typeof p.path === 'string' && p.path ? path.resolve(p.path) : '';
            const needDialog = !!p.saveAs || !given;
            let target = given;
            if (!needDialog && !authorizedWritePaths.has(normalizePathKey(given))) {
                return { ok: false, error: '未授权的文件路径：只能覆盖经保存/打开对话框授权过的文件' };
            }
            if (needDialog) {
                const testPath = TEST_HOOKS ? (process.env.AIPI_WORKBENCH_TEST_SAVE_PATH || '') : '';
                if (testPath) {
                    target = testPath;
                } else {
                    const suggested = String(p.suggestedName || '未命名工程').replace(/[\\/:*?"<>|]/g, '_');
                    const d = await dialog.showSaveDialog(mainWindow, {
                        title: '保存工程',
                        defaultPath: path.join(app.getPath('documents'), suggested.toLowerCase().endsWith('.aipi') ? suggested : suggested + '.aipi'),
                        filters: [{ name: '小安派工作台工程 (*.aipi)', extensions: ['aipi'] }],
                        properties: ['createDirectory', 'showOverwriteConfirmation'],
                    });
                    if (d.canceled || !d.filePath) return { canceled: true };
                    target = d.filePath;
                }
                if (!/\.aipi$/i.test(target)) target += '.aipi';
            }
            const abs = path.resolve(target);
            const name = path.basename(abs);
            // 文件内 meta.name 与最终文件名一致（首次保存/另存为后不再滞后一次）。
            let outText = String(p.text || '');
            try {
                const obj = JSON.parse(outText);
                if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
                    if (!obj.meta || typeof obj.meta !== 'object') obj.meta = {};
                    obj.meta.name = name.replace(/\.aipi$/i, '');
                    outText = JSON.stringify(obj, null, 2);
                }
            } catch { /* non-JSON text: keep as-is */ }
            await fs.promises.mkdir(path.dirname(abs), { recursive: true });
            await fs.promises.writeFile(abs, outText, 'utf8');
            authorizedWritePaths.add(normalizePathKey(abs));
            addRecent(abs);
            return { ok: true, path: abs, name, text: outText };
        } catch (error) { return { ok: false, error: String(error && error.message || error) }; }
    });

    ipcMain.handle('aipi-workbench:open-project', async () => {
        try {
            let target = TEST_HOOKS ? (process.env.AIPI_WORKBENCH_TEST_OPEN_PATH || '') : '';
            if (!target) {
                const d = await dialog.showOpenDialog(mainWindow, {
                    title: '打开工程',
                    properties: ['openFile'],
                    filters: [
                        { name: '小安派工作台工程 (*.aipi)', extensions: ['aipi', 'json'] },
                    ],
                });
                if (d.canceled || !d.filePaths || !d.filePaths[0]) return { canceled: true };
                target = d.filePaths[0];
            }
            const abs = path.resolve(target);
            const text = await fs.promises.readFile(abs, 'utf8');
            authorizedWritePaths.add(normalizePathKey(abs));
            addRecent(abs);
            return { ok: true, path: abs, name: path.basename(abs), text };
        } catch (error) { return { ok: false, error: String(error && error.message || error) }; }
    });

    ipcMain.handle('aipi-workbench:recent-open', async (_event, target) => {
        try {
            const entry = readRecent().find((x) => normalizePathKey(x.path) === normalizePathKey(target));
            if (!entry) return { ok: false, error: '不在最近文件列表里' };
            const abs = path.resolve(entry.path);
            const text = await fs.promises.readFile(abs, 'utf8');
            authorizedWritePaths.add(normalizePathKey(abs));
            addRecent(abs); // move to top
            return { ok: true, path: abs, name: path.basename(abs), text };
        } catch (error) { return { ok: false, error: String(error && error.message || error) }; }
    });

    // W1/W2 离线运行文件编译：项目 + 可选 plan -> AXK-RUN v2 .run（不写盘、不连设备）。
    ipcMain.handle('aipi-workbench:compile-offline', async (_event, payload) => compileOffline(payload || {}));

    // 把编译结果以 .run 文件保存下来（真正写盘经用户保存对话框；测试环境可用独立钩子）。
    ipcMain.handle('aipi-workbench:save-runfile', async (_event, payload) => {
        try {
            const p = payload && typeof payload === 'object' ? payload : {};
            if (typeof p.base64 !== 'string' || !p.base64) return { ok: false, error: '缺少 base64 运行文件数据' };
            const bytes = Buffer.from(p.base64, 'base64');
            if (bytes.length === 0 || bytes.length > 4096) return { ok: false, error: '运行文件长度必须在 1..4096 字节' };
            let target = TEST_HOOKS ? (process.env.AIPI_WORKBENCH_TEST_SAVE_RUN_PATH || '') : '';
            if (!target) {
                const suggested = String(p.suggestedName || 'program').replace(/[\\/:*?"<>|]/g, '_');
                const d = await dialog.showSaveDialog(mainWindow, {
                    title: '保存离线运行文件',
                    defaultPath: path.join(app.getPath('documents'), /\.run$/i.test(suggested) ? suggested : suggested + '.run'),
                    filters: [{ name: 'AXK-RUN v2 运行文件 (*.run)', extensions: ['run'] }],
                    properties: ['createDirectory', 'showOverwriteConfirmation'],
                });
                if (d.canceled || !d.filePath) return { canceled: true };
                target = d.filePath;
            }
            if (!/\.run$/i.test(target)) target += '.run';
            const abs = path.resolve(target);
            await fs.promises.mkdir(path.dirname(abs), { recursive: true });
            await fs.promises.writeFile(abs, bytes);
            return { ok: true, path: abs, name: path.basename(abs), length: bytes.length };
        } catch (error) { return { ok: false, error: String(error && error.message || error) }; }
    });

    // W2 设备通道（Electron 主进程）：串口或开发/测试 mock；渲染层只看到结果对象。
    ipcMain.handle('aipi-workbench:w2-list-ports', async () => {
        // 仅未打包测试：让 UI 能用 mock 端口跑无硬件端到端；正式包不会暴露。
        if (TEST_HOOKS && process.env.AIPI_WORKBENCH_TEST_W2_MOCK === '1') {
            return { ok: true, ports: [{ path: 'mock', friendlyName: 'W2 mock device', manufacturer: 'AiPi-Workbench test' }] };
        }
        return w2Host.listPorts();
    });
    ipcMain.handle('aipi-workbench:w2-connect', async (_event, options) => w2Host.connect(options || {}));
    ipcMain.handle('aipi-workbench:w2-disconnect', async () => w2Host.disconnect());
    ipcMain.handle('aipi-workbench:w2-state', () => w2Host.state());
    ipcMain.handle('aipi-workbench:w2-info', async () => w2Host.info());
    ipcMain.handle('aipi-workbench:w2-status', async () => w2Host.status());
    ipcMain.handle('aipi-workbench:w2-install', async (_event, payload) => w2Host.install(payload || {}));
    ipcMain.handle('aipi-workbench:w2-activate', async (_event, p) => w2Host.activate(
        Number(p && p.slot), Number(p && p.seq), Number(p && p.crc)));
    ipcMain.handle('aipi-workbench:w2-reboot', async () => w2Host.reboot());
    ipcMain.handle('aipi-workbench:w2-reload', async (_event, p) => w2Host.reload(p || {}));
    ipcMain.handle('aipi-workbench:w2-report', async (_event, p) => w2Host.report(p || {}));
    ipcMain.handle('aipi-workbench:w2-states', async (_event, p) => w2Host.requestStates(p || {}));
    ipcMain.handle('aipi-workbench:w2-invoke', async (_event, p) => w2Host.invoke(p || {}));
    ipcMain.handle('aipi-workbench:w2-capabilities', async () => w2Host.capabilities());
}

const hasLock = app.requestSingleInstanceLock();
if (!hasLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
        }
    });

    app.whenReady().then(async () => {
        chatHost = createChatHost({ userDataDir });
        w2Host = createW2DeviceHost({ allowMock: TEST_HOOKS });
        registerIpc();
        try {
            session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
            session.defaultSession.setPermissionCheckHandler(() => false);
        } catch { /* permission media APIs unavailable */ }
        try {
            host = await createStandaloneServer({ rootDir: ROOT_DIR, userDataDir });
            console.log('[aipi-workbench] standalone host:', host.url, 'userData:', userDataDir);
            const previousSession = loadSessionData();
            if (previousSession) authorizedWritePaths.add(normalizePathKey(previousSession.path));
            createWindow();
        } catch (error) {
            console.error('[aipi-workbench] failed to start standalone host:', error);
            app.quit();
        }
    });

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0 && host) createWindow();
    });

    app.on('window-all-closed', () => {
        app.quit();
    });

    app.on('before-quit', () => {
        clearTimeout(windowStateTimer);
        if (mainWindow) saveWindowState(mainWindow);
    });

    app.on('will-quit', () => {
        if (host) {
            const h = host;
            host = null;
            h.close().catch(() => {});
        }
    });
}

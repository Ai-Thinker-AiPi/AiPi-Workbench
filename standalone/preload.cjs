'use strict';

/**
 * 独立应用预加载：只暴露最小的应用信息、草稿读写与受控文件对话框 IPC，
 * 不暴露 Node / ipcRenderer / 任意文件系统访问。
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aipiDesktop', Object.freeze({
    isStandalone: true,
    platform: process.platform,
    getInfo: () => ipcRenderer.invoke('aipi-workbench:app-info'),
    // W1/W2 离线运行文件：项目(+可选 plan)->.run 的数据结构与保存对话框；不连设备。
    compileOffline: (payload) => ipcRenderer.invoke('aipi-workbench:compile-offline', payload || {}),
    saveRunfile: (payload) => ipcRenderer.invoke('aipi-workbench:save-runfile', payload || {}),
    // W2 设备通道：串口或开发 mock；渲染层不接触 Node/serialport。
    w2: Object.freeze({
        listPorts: () => ipcRenderer.invoke('aipi-workbench:w2-list-ports'),
        connect: (options) => ipcRenderer.invoke('aipi-workbench:w2-connect', options || {}),
        disconnect: () => ipcRenderer.invoke('aipi-workbench:w2-disconnect'),
        state: () => ipcRenderer.invoke('aipi-workbench:w2-state'),
        info: () => ipcRenderer.invoke('aipi-workbench:w2-info'),
        status: () => ipcRenderer.invoke('aipi-workbench:w2-status'),
        install: (payload) => ipcRenderer.invoke('aipi-workbench:w2-install', payload || {}),
        activate: (payload) => ipcRenderer.invoke('aipi-workbench:w2-activate', payload || {}),
    reboot: () => ipcRenderer.invoke('aipi-workbench:w2-reboot'),
    reload: (params) => ipcRenderer.invoke('aipi-workbench:w2-reload', params || {}),
        report: (options) => ipcRenderer.invoke('aipi-workbench:w2-report', options || {}),
        states: (options) => ipcRenderer.invoke('aipi-workbench:w2-states', options || {}),
        invoke: (params) => ipcRenderer.invoke('aipi-workbench:w2-invoke', params || {}),
        capabilities: () => ipcRenderer.invoke('aipi-workbench:w2-capabilities'),
    }),
    // 自动保存草稿：同步小文本，存在 userData/autosave.aipi（不靠随机端口的 localStorage）。
    readDraft: () => ipcRenderer.sendSync('aipi-workbench:draft-read'),
    writeDraft: (text) => ipcRenderer.sendSync('aipi-workbench:draft-write', String(text)),
    clearDraft: () => ipcRenderer.sendSync('aipi-workbench:draft-clear'),
    // 原生对话框由主进程弹出；path 只用于覆盖「经对话框授权过」的同一文件（主进程有授权清单，未授权的 path 会被拒）。
    saveProjectText: (payload) => ipcRenderer.invoke('aipi-workbench:save-project', payload || {}),
    openProjectFile: () => ipcRenderer.invoke('aipi-workbench:open-project'),
    loadSession: () => ipcRenderer.invoke('aipi-workbench:session-load'),
    saveSession: (session) => ipcRenderer.invoke('aipi-workbench:session-save', session || {}),
    getRecentFiles: () => ipcRenderer.invoke('aipi-workbench:recent-list'),
    openRecentFile: (target) => ipcRenderer.invoke('aipi-workbench:recent-open', target),
    setDirty: (value) => ipcRenderer.send('aipi-workbench:dirty-changed', !!value),
    // 走主进程 BrowserWindow.close() 的测试入口（仅未打包的测试钩子会接受；产品窗口仍用系统关闭按钮）。
    closeWindow: () => ipcRenderer.invoke('aipi-workbench:close-window'),
    // S3 独立 AI 对话（设置/历史在 userData；发送由主进程完成，渲染层不接触 Node）。
    chat: Object.freeze({
        getSettings: () => ipcRenderer.invoke('aipi-workbench:chat-get-settings'),
        saveSettings: (input) => ipcRenderer.invoke('aipi-workbench:chat-save-settings', input || {}),
        loadState: () => ipcRenderer.invoke('aipi-workbench:chat-load-state'),
        saveState: (state) => ipcRenderer.invoke('aipi-workbench:chat-save-state', state || {}),
        send: (messages) => ipcRenderer.invoke('aipi-workbench:chat-send', messages || []),
    }),
}));

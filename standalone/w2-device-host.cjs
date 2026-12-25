'use strict';

/**
 * Workbench Electron-main W2 device host.
 * Owns one optional serial (or mock) transport, a W2Client and last known state.
 * Must stay transport-agnostic enough to test with MockDevice (no hardware).
 */
const { W2Client, ReportAssembler } = require('./w2-protocol.cjs');
const { crc32 } = require('./compiler/axk-runfile.cjs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadSerial() {
    try {
        const mod = await import('serialport');
        return mod.default || mod;
    } catch (error) {
        return null;
    }
}

class W2DeviceHost {
    constructor({ allowMock = false, loadSerialImpl = loadSerial } = {}) {
        this.allowMock = allowMock;
        this.loadSerialImpl = loadSerialImpl;
        this.transport = null;
        this.client = null;
        this.portPath = '';
        this.mock = false;
        this.mockDevice = null;
        this.lastInfo = null;
        this.lastStatus = null;
        this.lastReports = new Map();
        this.lastStates = new Map();
        this.lastError = '';
    }

    async listPorts() {
        try {
            const mod = await this.loadSerialImpl();
            if (!mod || !mod.SerialPort) {
                return { ok: false, error: 'serialport 不可用（未安装或加载失败）', ports: [] };
            }
            const ports = await mod.SerialPort.list();
            return { ok: true, ports };
        } catch (error) {
            return { ok: false, error: String((error && error.message) || error), ports: [] };
        }
    }

    async connect(options = {}) {
        await this.disconnect();
        const opts = options && typeof options === 'object' ? options : {};
        let transport;
        if (opts.mock || (this.allowMock && opts.path === 'mock')) {
            if (!this.allowMock) return { ok: false, error: 'mock device 只在未打包的开发/测试模式可用' };
            const { MockDevice } = require('./w2-mock-device.cjs');
            // mock 设备跨重连保留已安装槽位，用来验证“重启后重连回读 info/status”。
            if (!this.mockDevice || opts.fresh) this.mockDevice = new MockDevice();
            transport = this.mockDevice;
            this.mock = true;
            this.portPath = 'mock';
        } else {
            const path = String(opts.path || '').trim();
            if (!path) return { ok: false, error: '缺少串口路径' };
            const mod = await this.loadSerialImpl();
            if (!mod || !mod.SerialPort) return { ok: false, error: 'serialport 不可用（未安装或加载失败）' };
            const br = Number.isFinite(Number(opts.baudRate)) ? Number(opts.baudRate) : 115200;
            try {
                transport = await new Promise((resolve, reject) => {
                    const p = new mod.SerialPort({ path, baudRate: br }, (err) => (err ? reject(err) : resolve(p)));
                });
            } catch (error) {
                return { ok: false, error: String((error && error.message) || error) };
            }
            this.mock = false;
            this.portPath = path;
        }
        const write = (buf) => new Promise((resolve, reject) => {
            try {
                transport.write(buf, (err) => (err ? reject(err) : resolve()));
            } catch (error) { reject(error); }
        });
        const client = new W2Client({ write, timeoutMs: Number(opts.timeoutMs) || 3000 });
        transport.on('data', (chunk) => client.handleIncoming(chunk));
        const drop = (reason) => {
            if (this.transport !== transport) return;
            if (this.client) { try { this.lastReports = new Map(this.client.reports.reports); } catch { /* ignore */ } }
            this.lastError = reason || '设备连接已关闭';
            this.transport = null;
            this.client = null;
            this.mock = false;
            this.portPath = '';
        };
        // 拔线/复位时串口会 close/error；不再让 isConnected()/state() 一直停在 true。
        transport.on('close', () => drop('设备连接已关闭'));
        transport.on('error', (err) => drop('串口错误：' + ((err && err.message) || err)));
        this.transport = transport;
        this.client = client;
        this.lastInfo = null;
        this.lastStatus = null;
        this.lastError = '';
        return { ok: true, path: this.portPath, mock: this.mock };
    }

    async disconnect() {
        if (!this.transport) return { ok: true, connected: false };
        // 断开后保留最近一次完整报告，按 source 标为 offline；重连并收到新报告前不冒充 online。
        if (this.client) this.lastReports = new Map(this.client.reports.reports);
        const t = this.transport;
        this.transport = null;
        this.client = null;
        this.mock = false;
        this.portPath = '';
        try {
            if (typeof t.close === 'function') {
                // 设备复位时 USB-CDC 可能立刻消失，serialport 的 close 回调不一定会回来；
                // 不让 UI 因等待关闭而卡在“下发中”。
                await new Promise((resolve) => {
                    let settled = false;
                    const finish = () => {
                        if (settled) return;
                        settled = true;
                        clearTimeout(timer);
                        resolve();
                    };
                    const timer = setTimeout(finish, 600);
                    try {
                        t.close(() => finish());
                    } catch {
                        finish();
                    }
                });
            } else if (typeof t.removeAllListeners === 'function') {
                t.removeAllListeners();
            }
        } catch { /* best-effort */ }
        return { ok: true, connected: false };
    }

    isConnected() { return !!this.client; }

    state() {
        const reports = {};
        const view = this.client ? this.client.reports.reports : this.lastReports;
        for (const [source, v] of view) {
            reports[source] = {
                reportId: v.reportId, bytes: v.bytes, count: v.report && v.report.count,
                online: this.isConnected(),
            };
        }
        return {
            connected: this.isConnected(),
            mock: this.mock,
            path: this.portPath,
            reports,
            lastInfo: this.lastInfo,
            lastStatus: this.lastStatus,
            lastError: this.lastError,
        };
    }

    /**
     * Host-side capability aggregation: complete reports replace same source atomically;
     * disconnected sources keep last report but are marked online=false (offline snapshot).
     * Primary identity exposed per cap: (source, plugin_id, cap_id).
     */
    capabilities() {
        const view = this.client ? this.client.reports.reports : this.lastReports;
        const sources = {};
        const caps = [];
        const online = this.isConnected();
        for (const [source, v] of view) {
            const list = Array.isArray(v.report && v.report.caps) ? v.report.caps : [];
            const plugin = (v.report && v.report.plugin && typeof v.report.plugin === 'object') ? v.report.plugin : null;
            const display = (v.report && v.report.display && typeof v.report.display === 'object') ? v.report.display : null;
            sources[source] = { online, reportId: v.reportId, bytes: v.bytes, count: list.length, plugin, display };
            for (const cap of list) {
                if (!cap || typeof cap !== 'object') continue;
                caps.push({ ...cap, source, online });
            }
        }
        return { ok: true, connected: online, sources, caps };
    }

    /** 当前已收到的 state.report（CH1..CH6 动态值），不发起请求。 */
    states() {
        const view = this.client ? this.client.stateReports.reports : this.lastStates;
        const reports = {};
        for (const [source, v] of view) reports[source] = v.report;
        return { ok: true, connected: this.isConnected(), reports };
    }

    /** 发 state.request 并等 CH1..CH6 报告到齐（旧固件不支持时 ok:false，可忽略）。 */
    async requestStates(options = {}) {
        if (!this.client) return { ok: false, step: 'states', error: '未连接设备（先 w2.connect）' };
        const r = await this._request('states', 'state.request', {}, options.timeoutMs || 1500);
        if (!r.ok) return r;
        const wanted = ['CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6'];
        const deadline = Date.now() + (Number(options.timeoutMs) || 1500);
        while (Date.now() < deadline) {
            const reps = this.client && this.client.stateReports.reports;
            if (reps && wanted.every((s) => reps.has(s))) break;
            await sleep(50);
        }
        if (this.client) this.lastStates = new Map(this.client.stateReports.reports);
        return { ok: true, response: r.response, ...this.states() };
    }

    _fail(step, error) {
        this.lastError = String((error && error.message) || error);
        return { ok: false, step, error: this.lastError };
    }

    async _request(step, op, params, timeoutMs) {
        if (!this.client) return { ok: false, step, error: '未连接设备（先 w2.connect）' };
        try {
            const r = await this.client.request(op, params, timeoutMs);
            if (!r.ok) {
                this.lastError = (r.error && r.error.code) || 'DEVICE_ERROR';
                return { ok: false, step, response: r, error: this.lastError };
            }
            return { ok: true, response: r };
        } catch (error) {
            return this._fail(step, error);
        }
    }

    async info() {
        const r = await this._request('info', 'program.info');
        if (r.ok) this.lastInfo = r.response.result;
        return r;
    }

    async hello() {
        return this._request('hello', 'hello');
    }

    async status() {
        const r = await this._request('status', 'run.status');
        if (r.ok) this.lastStatus = r.response.result;
        return r;
    }

    async activate(slot, seq, crc32) {
        // 官方 host-control（aipi-os beta-v0.0.37 / master 8645617+）用 crc32 字段。
        return this._request('activate', 'program.activate', { slot, seq, crc32 });
    }

    async reboot() {
        return this._request('reboot', 'device.reboot');
    }

    async reload(params) {
        // 官方 6dc9f0c+：program.reload，可带 slot/seq/crc32 做 active PENDING 身份校验；旧固件回 UNSUPPORTED_OP。
        return this._request('reload', 'program.reload', params && typeof params === 'object' ? params : undefined);
    }

    // 可选扩展：正式 host-control 目前不含 cap.invoke；设备返回 UNSUPPORTED_OP 时按失败处理。
    async invoke(params) {
        return this._request('invoke', 'cap.invoke', params);
    }

    // 可选扩展：正式 host-control 目前不含 capability.report.request。
    async report(options = {}) {
        if (!this.client) return { ok: false, step: 'report', error: '未连接设备（先 w2.connect）' };
        const opts = options || {};
        const before = new Map();
        for (const [src, v] of this.client.reports.reports) before.set(src, v.reportId);
        const r = await this._request('report', 'capability.report.request', opts.source ? { source: opts.source } : undefined,
            opts.timeoutMs || 5000);
        if (!r.ok) return r;
        const timeout = Number(opts.timeoutMs) || 5000;
        const deadline = Date.now() + timeout;
        const wanted = opts.source ? [opts.source] : ['power', 'CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6'];
        while (Date.now() < deadline) {
            const all = wanted.every((s) => {
                const cur = this.client.reports.reports.get(s);
                return cur && cur.reportId !== (before.get(s) || 0);
            });
            if (all) break;
            await sleep(50);
        }
        if (this.client) this.lastReports = new Map(this.client.reports.reports);
        return { ok: true, response: r.response, state: this.state() };
    }

    async install(payload = {}) {
        if (!this.client) return { ok: false, step: 'install', error: '未连接设备（先 w2.connect）' };
        let run;
        try {
            if (typeof payload.runBase64 === 'string') run = Buffer.from(payload.runBase64, 'base64');
            else if (typeof payload.runHex === 'string') run = Buffer.from(payload.runHex, 'hex');
            else return { ok: false, step: 'install', error: '缺少 runBase64/runHex' };
        } catch (error) { return this._fail('install', error); }
        if (!run.length || run.length > 4096) return { ok: false, step: 'install', error: '运行文件长度必须在 1..4096 字节' };
        const periodMs = Number.isInteger(Number(payload.periodMs)) ? Number(payload.periodMs) : 1000;
        const transferId = Number.isInteger(Number(payload.transferId)) ? Number(payload.transferId) : 7;
        const runfileVersion = [2, 3].indexOf(Number(payload.runfileVersion)) >= 0 ? Number(payload.runfileVersion) : 2;
        const crc = crc32(run);
        const prep = await this._request('prepare', 'program.prepare', {
            transfer_id: transferId, file_len: run.length, file_crc32: crc,
            runfile_version: runfileVersion, period_ms: periodMs,
        });
        if (!prep.ok) return prep;
        let res;
        try { res = await this.client.sendRun(run, transferId); } catch (error) { return this._fail('sendRun', error); }
        if (!res.data || !res.data.ok) {
            this.lastError = (res.data && res.data.error && res.data.error.code) || 'INSTALL_FAILED';
            return { ok: false, step: 'program.result', event: res, error: this.lastError };
        }
        // 正式协议：program.result 成功时，程序标识在 data.result 下
        // {transfer_id, ok:true, result:{slot,seq,len,crc32,state,needs_reboot}}。
        const installed = res.data.result || res.data;
        let act = null;
        if (payload.activate !== false) {
            act = await this._request('activate', 'program.activate', {
                slot: installed.slot, seq: installed.seq, crc32: installed.crc32,
            });
            if (!act.ok) return act;
        }
        return { ok: true, prepare: prep.response, result: res, activate: act ? act.response : null };
    }
}

function createW2DeviceHost(options) {
    return new W2DeviceHost(options);
}

module.exports = { W2DeviceHost, createW2DeviceHost };

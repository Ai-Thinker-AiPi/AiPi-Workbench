'use strict';

/**
 * In-memory W2 device for Workbench development / pre-hardware tests.
 * Speaks the same axk_link frames and 0x02 JSON / 0x01 .run payloads as firmware.
 */
const { EventEmitter } = require('node:events');
const P = require('./w2-protocol.cjs');
const { crc32 } = require('./compiler/axk-runfile.cjs');

function reportText() {
    return Buffer.from(JSON.stringify({
        type: 'axk.cap.report', ver: 1,
        plugin: { name: 'power', version: '0.2.15' },
        caps: Array.from({ length: 8 }, (_, i) => ({
            plugin_id: 1, cap_id: i + 1, name: 'power.cap' + (i + 1),
            kind: i < 6 ? 'actuator' : 'control', valid: 1,
        })),
        count: 8,
        pad: 'mock-report-'.repeat(400),
    }));
}

function channelReport(plugin, display) {
    return Buffer.from(JSON.stringify({
        type: 'axk.cap.report', ver: 1,
        plugin: plugin || { name: null, version: null },
        caps: [], count: 0,
        ...(display ? { display } : {}),
    }));
}

const FIELD = (key, label, cap, arg, unit, scale, precision, summary) =>
    ({ key, label, cap, arg, unit, scale: String(scale || 1), precision: precision || 0, summary });

function richReports() {
    return {
        power: reportText(),
        CH1: channelReport({ name: 'aipi-rd03', version: '0.1.0' },
            { ver: 1, title: '毫米波雷达', fields: [
                FIELD('D', '距离', 1, 0, 'cm', 1, 0, true),
                FIELD('P', '有人', 1, 1, '', 1, 0, true),
            ] }),
        CH2: channelReport({ name: 'aipi-relay', version: '0.1.0' },
            { ver: 1, title: '继电器', fields: [
                FIELD('R', '继电器', 1, 9, '', 1, 0, true),
                FIELD('S', '状态', 2, 1, '', 1, 0, false),
            ] }),
        CH3: channelReport({ name: 'aipi-aht20', version: '0.1.0' },
            { ver: 1, title: '温湿度', fields: [
                FIELD('T', '温度', 1, 0, '°C', 0.01, 1, true),
                FIELD('H', '湿度', 1, 1, '%', 0.01, 1, true),
            ] }),
        CH4: channelReport(null, null),
        CH5: channelReport(null, null),
        CH6: channelReport(null, null),
    };
}

function richStates(now) {
    const field = (cap, arg, raw) => ({ cap, arg, raw, valid: 1, ts_ms: now, stale: 0 });
    const state = (pluginId, fields) => Buffer.from(JSON.stringify({
        ver: 1, plugin_id: pluginId, seq: 1, boot_id: 1, ts_ms: now, fields,
    }));
    return {
        CH1: state(4, [field(1, 0, 350), field(1, 1, 1)]),
        CH2: state(3, [field(1, 9, 0), field(2, 1, 0)]),
        CH3: state(2, [field(1, 0, 3050), field(1, 1, 4200)]),
        CH4: state(0, []),
        CH5: state(0, []),
        CH6: state(0, []),
    };
}

class MockDevice extends EventEmitter {
    constructor() {
        super();
        this.stream = new P.LinkStream();
        this.prepared = null;
        this.installed = false;
        this.calls = 0;
        this.report = reportText();
        this.reportSent = false;
        // Test-only richer device mode (relay + sensors on CH1..CH3) for UI discovery tests.
        this.rich = process.env.AIPI_WORKBENCH_TEST_W2_CH === '1';
        this.richReports = this.rich ? richReports() : null;
        this.reportRid = 0;
        // 官方 host-control 形状：active=-1 表示无可用槽；两个槽始终在 slots 里。
        this.active = -1;
        this.slots = [
            { slot: 0, state: 'EMPTY', seq: 0, tries: 0, len: 0, crc32: 0 },
            { slot: 1, state: 'EMPTY', seq: 0, tries: 0, len: 0, crc32: 0 },
        ];
    }

    write(buf) {
        for (const t of this.stream.push(buf)) this.handle(t);
        return true;
    }

    send(obj) {
        this.emit('data', P.encodeTransfer(0x6000, P.jsonPayload(obj)));
    }

    ack(id, result) {
        this.send({ axk_host: 1, id, ok: true, result: result || {} });
    }

    error(id, code) {
        this.send({ axk_host: 1, id, ok: false, error: { code: code || 'BAD_REQUEST' } });
    }

    sendReport(source) {
        const rid = 1;
        const total = Math.ceil(this.report.length / 2048);
        for (let seq = 0; seq < total; seq += 1) {
            const chunk = this.report.subarray(seq * 2048, (seq + 1) * 2048);
            this.send({
                axk_host: 1, event: 'capability.report',
                data: {
                    type: 'axk.cap.report', ver: 1, report_id: rid, source,
                    seq, total, offset: seq * 2048, total_len: this.report.length,
                    chunk: chunk.toString('base64'),
                },
            });
        }
    }

    sendFragments(event, type, source, buf) {
        const rid = ++this.reportRid;
        const total = Math.ceil(buf.length / 2048);
        for (let seq = 0; seq < total; seq += 1) {
            const chunk = buf.subarray(seq * 2048, (seq + 1) * 2048);
            this.send({
                axk_host: 1, event,
                data: {
                    type, ver: 1, report_id: rid, source,
                    seq, total, offset: seq * 2048, total_len: buf.length,
                    chunk: chunk.toString('base64'),
                },
            });
        }
    }

    sendRichReports(source) {
        const sources = source ? [source] : Object.keys(this.richReports);
        sources.forEach((s) => {
            const buf = this.richReports[s];
            if (buf) this.sendFragments('capability.report', 'axk.cap.report', s, buf);
        });
    }

    sendRichStates() {
        const states = richStates(Date.now());
        Object.keys(states).forEach((s) => {
            this.sendFragments('state.report', 'axk.state.report', s, states[s]);
        });
    }

    handle(t) {
        if (t.payload[0] === 0x01) {
            const run = t.payload.subarray(1);
            const p = this.prepared;
            if (!p || run.length !== p.file_len || crc32(run) !== p.file_crc32) {
                this.send({ axk_host: 1, id: 0, event: 'program.result', data: {
                    ok: false, transfer_id: p ? p.transfer_id : 0,
                    error: { code: 'CRC_MISMATCH', message: 'file crc32 mismatch' },
                } });
                return;
            }
            this.installed = true;
            this.active = 0;
            this.slots[0] = { slot: 0, state: 'PENDING', seq: 1, tries: 0, len: run.length,
                crc32: p.file_crc32 };
            this.send({ axk_host: 1, id: 0, event: 'program.result', data: {
                ok: true, transfer_id: p.transfer_id,
                result: { slot: 0, seq: 1, len: run.length, crc32: p.file_crc32,
                    state: 'PENDING', needs_reboot: true },
            } });
            return;
        }
        if (t.payload[0] !== 0x02) return;
        let msg;
        try { msg = JSON.parse(t.payload.subarray(1).toString('utf8')); } catch { return; }
        const id = msg.id;
        const p = msg.params || {};
        switch (msg.op) {
        case 'hello':
            this.ack(id, { protocol_version: 1, max_json: 4096 });
            break;
        case 'program.info':
            this.ack(id, { active: this.active, slots: this.slots });
            // 测试用可选扩展：每次 info 后主动推一份能力报告，供能力面板 UI 测试；
            // 正式 host-control 没有 capability.report，不依赖这条路径。
            if (this.rich) this.sendRichReports();
            else this.sendReport('power');
            break;
        case 'program.prepare':
            this.prepared = p;
            this.ack(id, { accepted: true });
            break;
        case 'program.activate':
            if (!this.installed) { this.error(id, 'NO_ACTIVE_PROGRAM'); break; }
            if (p.slot !== 0 || p.seq !== 1 || p.crc32 !== this.prepared.file_crc32) {
                this.error(id, 'BAD_REQUEST'); break;
            }
            this.ack(id, { accepted: true });
            break;
        case 'program.reload':
            // 测试专用的新固件能力：只有显式开启时才返回成功，默认仍按旧固件回 UNSUPPORTED_OP。
            if (process.env.AIPI_WORKBENCH_TEST_W2_RELOAD !== '1') { this.error(id, 'UNSUPPORTED_OP'); break; }
            {
                const slot = (this.slots || []).filter((s) => s && Number(s.slot) === Number(p.slot))[0];
                if (!slot || slot.state !== 'PENDING' || Number(slot.seq) !== Number(p.seq)
                    || (p.crc32 !== undefined && slot.crc32 !== p.crc32)) {
                    this.error(id, 'BAD_REQUEST'); break;
                }
                slot.state = 'VALID';
                this.active = slot.slot;
                this.ack(id, { reloaded: true, slot: slot.slot, seq: slot.seq });
            }
            break;
        case 'run.status':
            this.ack(id, { state: this.installed ? 'running' : 'idle', uptime_ms: 0,
                runs: this.installed ? 2 : 0, faults: 0, last_diag: 0 });
            break;
        case 'device.reboot':
            this.ack(id, { rebooting: true });
            break;
        case 'cap.invoke':
            this.calls += 1;
            this.ack(id, { value: Number(p.value) });
            break;
        case 'capability.report.request':
            this.ack(id, { accepted: true });
            if (this.rich) this.sendRichReports(p.source);
            else this.sendReport(p.source || 'power');
            break;
        case 'state.request':
            if (!this.rich) { this.error(id, 'BAD_REQUEST'); break; }
            this.ack(id, { accepted: true });
            this.sendRichStates();
            break;
        default:
            this.error(id, 'BAD_REQUEST');
        }
    }
}

module.exports = { MockDevice, reportText };

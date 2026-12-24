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

class MockDevice extends EventEmitter {
    constructor() {
        super();
        this.stream = new P.LinkStream();
        this.prepared = null;
        this.installed = false;
        this.calls = 0;
        this.report = reportText();
        this.reportSent = false;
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
            this.sendReport('power');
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
            this.sendReport(p.source || 'power');
            break;
        default:
            this.error(id, 'BAD_REQUEST');
        }
    }
}

module.exports = { MockDevice, reportText };

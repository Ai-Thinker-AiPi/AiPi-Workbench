'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const P = require('./w2-protocol.cjs');
const { crc32 } = require('./compiler/axk-runfile.cjs');

const GOLDEN = JSON.parse(fs.readFileSync(path.join(__dirname, 'compiler/fixtures/aht20-power.expected.json'), 'utf8'));
const RUN = Buffer.from(GOLDEN.hex, 'hex');

function sha(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

function testCodec() {
    const vectors = [
        [7, Buffer.from('hello'), 269, '8b6f015815352f892f59e0004fa2c7f9829374b3b015d22c410e57d1ea558084'],
        [4660, Buffer.from(Array.from({ length: 200 }, (_, i) => i)), 402, '9d10be683e719401b6940c96a15d1c16d770796210553942e3dd6f3c8b042a3c'],
        [11, Buffer.alloc(0), 136, 'ed7729da2b08ff6bce55b3fb51d83d4fe4e5b5303786721e6c3cc1334ec53ecd'],
    ];
    for (const [xid, payload, size, digest] of vectors) {
        const b = P.encodeTransfer(xid, payload);
        assert.equal(b.length, size);
        assert.equal(sha(b), digest);
        const s = new P.LinkStream();
        const got = [];
        for (let i = 0; i < b.length; i += 17) got.push(...s.push(b.subarray(i, i + 17)));
        assert.equal(got.length, 1);
        assert.equal(got[0].xferId, xid);
        assert.deepEqual(got[0].payload, payload);
    }
    console.log('PASS codec: 3 reference vectors + chunked parse');
}

function testReportAssembler() {
    const raw = Buffer.from(JSON.stringify({
        type: 'axk.cap.report', ver: 1, plugin: { name: 'power' },
        caps: Array.from({ length: 8 }, (_, i) => ({ plugin_id: 1, cap_id: i + 1 })),
        count: 8, pad: 'x'.repeat(4500),
    }));
    const chunks = [];
    for (let i = 0; i < raw.length; i += 2048) chunks.push(raw.subarray(i, i + 2048));
    const a = new P.ReportAssembler();
    for (const seq of [2, 0, 1, 0]) {
        a.feed({
            axk_host: 1, event: 'capability.report',
            data: {
                type: 'axk.cap.report', ver: 1, report_id: 7, source: 'power', seq,
                total: chunks.length, offset: seq * 2048, total_len: raw.length,
                chunk: chunks[seq].toString('base64'),
            },
        });
    }
    assert.equal(a.reports.has('power'), true);
    assert.equal(a.reports.get('power').bytes, raw.length);
    assert.equal(a.reports.get('power').report.count, 8);
    const huge = new P.ReportAssembler();
    assert.equal(huge.feed({
        axk_host: 1, event: 'capability.report',
        data: { type: 'axk.cap.report', ver: 1, report_id: 1, source: 'power', seq: 0,
            total: 1, offset: 0, total_len: 1000000000, chunk: 'AA==' },
    }), false);
    assert.equal(huge.errors.includes('report too large'), true);
    console.log('PASS report assembler: out-of-order/duplicate reassembly');
}

class FakeDevice {
    constructor(client) {
        this.client = client;
        this.stream = new P.LinkStream();
        this.prepared = null;
        this.reportText = Buffer.from(JSON.stringify({
            type: 'axk.cap.report', ver: 1, plugin: { name: 'power' },
            caps: Array.from({ length: 8 }, (_, i) => ({ plugin_id: 1, cap_id: i + 1 })),
            count: 8, pad: 'y'.repeat(4500),
        }));
    }

    write(buf) {
        for (const t of this.stream.push(buf)) this.handle(t);
        return buf.length;
    }

    send(obj) {
        this.client.handleIncoming(P.encodeTransfer(0x6000, P.jsonPayload(obj)));
    }

    reportEvents(source) {
        const rid = 1;
        const total = Math.ceil(this.reportText.length / 2048);
        for (let seq = 0; seq < total; seq += 1) {
            const chunk = this.reportText.subarray(seq * 2048, (seq + 1) * 2048);
            this.send({
                axk_host: 1, event: 'capability.report',
                data: {
                    type: 'axk.cap.report', ver: 1, report_id: rid, source, seq, total,
                    offset: seq * 2048, total_len: this.reportText.length,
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
                this.send({ axk_host: 1, id: 0, event: 'program.result', data: { ok: false, transfer_id: p ? p.transfer_id : 0, error: { code: 'CRC_MISMATCH' } } });
                return;
            }
            this.send({ axk_host: 1, id: 0, event: 'program.result', data: {
                ok: true, transfer_id: p.transfer_id,
                result: { slot: 0, seq: 1, len: run.length, crc32: p.file_crc32,
                    state: 'PENDING', needs_reboot: true },
            } });
            return;
        }
        if (t.payload[0] !== 0x02) return;
        const msg = JSON.parse(t.payload.subarray(1).toString('utf8'));
        const id = msg.id;
        if (msg.op === 'program.info') {
            this.send({ axk_host: 1, id, ok: true, result: { active: -1, slots: [] } });
        } else if (msg.op === 'program.prepare') {
            this.prepared = msg.params;
            this.send({ axk_host: 1, id, ok: true, result: { accepted: true } });
        } else if (msg.op === 'program.activate') {
            if (msg.params && msg.params.slot === 0 && msg.params.seq === 1 && msg.params.crc32 === this.prepared.file_crc32) {
                this.send({ axk_host: 1, id, ok: true, result: { accepted: true } });
            } else {
                this.send({ axk_host: 1, id, ok: false, error: { code: 'BAD_REQUEST' } });
            }
        } else if (msg.op === 'capability.report.request') {
            this.send({ axk_host: 1, id, ok: true, result: { accepted: true } });
            this.reportEvents('power');
        } else if (msg.op === 'device.reboot') {
            this.send({ axk_host: 1, id, ok: true, result: { accepted: true, rebooting: true } });
        } else {
            this.send({ axk_host: 1, id, ok: false, error: { code: 'BAD_REQUEST' } });
        }
    }
}

async function testClientFlow2() {
    let device;
    const client = new P.W2Client({ write: (b) => device.write(b), timeoutMs: 1000 });
    device = new FakeDevice(client);
    const info0 = await client.request('program.info');
    assert.equal(info0.ok, true);
    const params = {
        transfer_id: 7, file_len: RUN.length, file_crc32: crc32(RUN),
        runfile_version: 2, period_ms: 1000,
    };
    const prep = await client.request('program.prepare', params);
    assert.equal(prep.ok, true);
    const res = await client.sendRun(RUN, 7);
    assert.equal(res.data.ok, true);
    assert.equal(res.data.result.seq, 1);
    assert.equal(res.data.result.crc32, params.file_crc32);
    const act = await client.request('program.activate', { slot: 0, seq: 1, crc32: params.file_crc32 });
    assert.equal(act.result.accepted, true);
    const rep = await client.request('capability.report.request', { source: 'power' });
    assert.equal(rep.ok, true);
    assert.equal(client.reports.reports.has('power'), true);
    const repo = client.reports.reports.get('power');
    assert.equal(repo.report.count, 8);
    assert.equal(repo.bytes, device.reportText.length);
    const rb = await client.request('device.reboot');
    assert.equal(rb.result.rebooting, true);
    console.log('PASS W2 node client: prepare -> run -> result -> activate -> 3-chunk report -> reboot (fake device)');
}

(async () => {
    testCodec();
    testReportAssembler();
    await testClientFlow2();
    console.log('W2 node protocol tests: all passed');
})().catch((err) => {
    console.error(err);
    process.exit(1);
});

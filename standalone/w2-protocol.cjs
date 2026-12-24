'use strict';

/**
 * W2 host-control protocol core (pure Node, no serial dependency).
 * Compatible with AiPi-OS axk_link framing and W2 firmware host-control.
 *
 * This module is the Workbench-side equivalent of standalone/tools/w2_host.py;
 * it is intentionally transport-agnostic so Electron main can feed SerialPort bytes.
 */

const crypto = require('node:crypto');

const SOH = 0x01;
const STX = 0x02;
const EOT = 0x04;
const PAD = 0x1a;
const BLK_SHORT = 128;
const BLK_LONG = 1024;
const LEN_HDR = 2;
const SHORT_MAX = 882;
const XFER_MAGIC0 = 0xa9;
const XFER_MAGIC1 = 0x4c;
const XFER_VER = 1;
const XFER_HDR_LEN = 13;
const EOT_LEN = 3;

function crc16Xmodem(buf) {
    let crc = 0;
    for (let i = 0; i < buf.length; i += 1) {
        crc ^= buf[i] << 8;
        for (let bit = 0; bit < 8; bit += 1) {
            crc = (crc & 0x8000) ? (((crc << 1) ^ 0x1021) & 0xffff) : ((crc << 1) & 0xffff);
        }
    }
    return crc;
}

function blockFor(rest) {
    return rest > SHORT_MAX ? BLK_LONG : BLK_SHORT;
}

function countBlocks(totalLen) {
    let n = 0;
    let rest = totalLen;
    while (rest > 0) {
        const take = Math.min(rest, blockFor(rest) - LEN_HDR);
        rest -= take;
        n += 1;
    }
    return n;
}

function buildDataFrame(blk, payload, block) {
    const body = Buffer.alloc(block, PAD);
    body.writeUInt16BE(payload.length, 0);
    payload.copy(body, LEN_HDR);
    const head = Buffer.from([block === BLK_SHORT ? SOH : STX, blk & 0xff, (~blk) & 0xff]);
    const tail = Buffer.alloc(2);
    tail.writeUInt16BE(crc16Xmodem(body), 0);
    return Buffer.concat([head, body, tail]);
}

function encodeTransfer(xferId, payload) {
    const id = xferId & 0xffff;
    const meta = Buffer.alloc(XFER_HDR_LEN);
    meta[0] = XFER_MAGIC0;
    meta[1] = XFER_MAGIC1;
    meta[2] = XFER_VER;
    meta.writeUInt16BE(id, 3);
    meta.writeUInt32BE(payload.length, 5);
    meta.writeUInt16BE(countBlocks(payload.length), 9);
    meta.writeUInt16BE(crc16Xmodem(meta.subarray(0, 11)), 11);
    const parts = [buildDataFrame(1, meta, BLK_SHORT)];
    let blk = 2;
    let off = 0;
    while (off < payload.length) {
        const block = blockFor(payload.length - off);
        const take = Math.min(payload.length - off, block - LEN_HDR);
        parts.push(buildDataFrame(blk, payload.subarray(off, off + take), block));
        off += take;
        blk = blk === 255 ? 1 : blk + 1;
    }
    const eot = Buffer.from([EOT]);
    const tail = Buffer.alloc(EOT_LEN);
    tail[0] = EOT;
    tail.writeUInt16BE(crc16Xmodem(eot), 1);
    parts.push(tail);
    return Buffer.concat(parts);
}

class LinkStream {
    constructor() {
        this.buf = Buffer.alloc(0);
        this.active = null;
        this.corrupt = 0;
    }

    push(chunk) {
        this.buf = Buffer.concat([this.buf, chunk]);
        const out = [];
        let i = 0;
        const buf = this.buf;
        while (i < buf.length) {
            const b = buf[i];
            if (b === EOT) {
                if (i + EOT_LEN > buf.length) break;
                if (buf.readUInt16BE(i + 1) !== crc16Xmodem(Buffer.from([EOT]))) {
                    i += 1;
                    this.corrupt += 1;
                    continue;
                }
                i += EOT_LEN;
                if (this.active) {
                    const a = this.active;
                    if (a.parts.reduce((n, x) => n + x.length, 0) === a.totalLen) {
                        out.push({ xferId: a.xferId, payload: Buffer.concat(a.parts) });
                    } else {
                        this.corrupt += 1;
                    }
                }
                this.active = null;
                continue;
            }
            if (b !== SOH && b !== STX) {
                i += 1;
                continue;
            }
            const block = b === SOH ? BLK_SHORT : BLK_LONG;
            const need = 1 + 2 + block + 2;
            if (i + need > buf.length) break;
            const blk = buf[i + 1];
            const nblk = buf[i + 2];
            const body = buf.subarray(i + 3, i + 3 + block);
            const crc = buf.readUInt16BE(i + 3 + block);
            if (((blk ^ nblk) & 0xff) !== 0xff || blk === 0 || crc !== crc16Xmodem(body)) {
                i += 1;
                this.corrupt += 1;
                continue;
            }
            const plen = body.readUInt16BE(0);
            if (plen > block - LEN_HDR) {
                i += 1;
                this.corrupt += 1;
                continue;
            }
            const payload = Buffer.from(body.subarray(LEN_HDR, LEN_HDR + plen));
            i += need;
            if (blk === 1 && plen === XFER_HDR_LEN && payload[0] === XFER_MAGIC0 &&
                payload[1] === XFER_MAGIC1 && payload[2] === XFER_VER &&
                payload.readUInt16BE(11) === crc16Xmodem(payload.subarray(0, 11))) {
                this.active = {
                    xferId: payload.readUInt16BE(3),
                    totalLen: payload.readUInt32BE(5),
                    totalBlocks: payload.readUInt16BE(9),
                    parts: [],
                };
            } else if (this.active) {
                this.active.parts.push(payload);
            }
        }
        this.buf = Buffer.from(buf.subarray(i));
        return out;
    }
}

function jsonPayload(obj) {
    return Buffer.concat([Buffer.from([0x02]), Buffer.from(JSON.stringify(obj), 'utf8')]);
}

function runPayload(run) {
    return Buffer.concat([Buffer.from([0x01]), run]);
}

class ReportAssembler {
    constructor() {
        this.parts = new Map();
        this.reports = new Map();
        this.errors = [];
    }

    feed(msg) {
        if (!msg || (msg.event !== 'capability.report' && msg.event !== 'state.report')) return false;
        const d = msg.data;
        const wantType = msg.event === 'state.report' ? 'axk.state.report' : 'axk.cap.report';
        if (!d || d.type !== wantType || d.ver !== 1) return false;
        const seq = Number(d.seq);
        const total = Number(d.total);
        const offset = Number(d.offset);
        const totalLen = Number(d.total_len);
        if (!Number.isInteger(seq) || !Number.isInteger(total) || !Number.isInteger(offset) ||
            !Number.isInteger(totalLen) || total <= 0 || seq < 0 || seq >= total ||
            offset < 0 || totalLen <= 0 || !d.source || !d.chunk) return false;
        // Firmware report buffer is 16 KiB; cap defensively so a hostile/broken header
        // cannot make the host allocate an arbitrarily large buffer.
        if (totalLen > 65536 || total > 256) {
            this.errors.push('report too large');
            return false;
        }
        let raw;
        try {
            raw = Buffer.from(String(d.chunk), 'base64');
        } catch {
            this.errors.push('bad base64');
            return false;
        }
        if (offset + raw.length > totalLen) {
            this.errors.push('chunk bounds');
            return false;
        }
        const key = d.source + '\u0000' + d.report_id;
        let st = this.parts.get(key);
        if (!st) {
            st = { total, totalLen, chunks: new Map() };
            this.parts.set(key, st);
        }
        if (st.total !== total || st.totalLen !== totalLen) {
            this.parts.delete(key);
            this.errors.push('total mismatch');
            return false;
        }
        if (!st.chunks.has(seq)) st.chunks.set(seq, { offset, raw });
        if (st.chunks.size === total) {
            const blob = Buffer.alloc(totalLen);
            for (let i = 0; i < total; i += 1) {
                const c = st.chunks.get(i);
                if (!c) return false;
                c.raw.copy(blob, c.offset);
            }
            let parsed;
            try {
                parsed = JSON.parse(blob.toString('utf8'));
            } catch {
                this.errors.push('report is not valid JSON');
                this.parts.delete(key);
                return false;
            }
            this.reports.set(d.source, { report: parsed, reportId: d.report_id, bytes: totalLen });
            this.parts.delete(key);
            return true;
        }
        return false;
    }
}

class W2Client {
    constructor({ write, timeoutMs = 3000 } = {}) {
        if (typeof write !== 'function') throw new TypeError('W2Client needs write(buffer)');
        this.write = write;
        this.timeoutMs = timeoutMs;
        this.stream = new LinkStream();
        this.nextReq = 1;
        this.nextXfer = 0x2000;
        this.pending = new Map();
        this.eventWaiters = [];
        this.events = [];
        this.reports = new ReportAssembler();
        this.stateReports = new ReportAssembler();
    }

    handleIncoming(chunk) {
        const transfers = this.stream.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        for (const t of transfers) {
            if (!t.payload.length || t.payload[0] !== 0x02) continue;
            let msg;
            try {
                msg = JSON.parse(t.payload.subarray(1).toString('utf8'));
            } catch {
                continue;
            }
            this.events.push(msg);
            if (msg.event) {
                if (msg.event === 'capability.report') this.reports.feed(msg);
                else if (msg.event === 'state.report') this.stateReports.feed(msg);
                this._resolveWaiter(msg);
            } else if (Object.prototype.hasOwnProperty.call(msg, 'id')) {
                const p = this.pending.get(msg.id);
                if (p) {
                    this.pending.delete(msg.id);
                    clearTimeout(p.timer);
                    p.resolve(msg);
                }
            }
        }
    }

    _resolveWaiter(msg) {
        for (let i = 0; i < this.eventWaiters.length; i += 1) {
            const w = this.eventWaiters[i];
            if (w.predicate(msg)) {
                this.eventWaiters.splice(i, 1);
                clearTimeout(w.timer);
                w.resolve(msg);
                return;
            }
        }
    }

    _nextXferId() {
        const id = this.nextXfer;
        this.nextXfer = (this.nextXfer + 1) & 0xffff;
        if (this.nextXfer === 0 || this.nextXfer === 0x6000) this.nextXfer = 0x2000;
        return id;
    }

    async _write(buffer) {
        await this.write(buffer);
    }

    request(op, params, timeoutMs = this.timeoutMs) {
        const id = this.nextReq;
        this.nextReq += 1;
        const msg = { axk_host: 1, id, op };
        if (params !== undefined) msg.params = params;
        const xferId = this._nextXferId();
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pending.delete(id);
                reject(new Error('W2 request timeout: ' + op + ' (id=' + id + ')'));
            }, timeoutMs);
            this.pending.set(id, { resolve, reject, timer });
            Promise.resolve(this._write(encodeTransfer(xferId, jsonPayload(msg)))).catch((err) => {
                clearTimeout(timer);
                this.pending.delete(id);
                reject(err);
            });
        });
    }

    sendRun(run, transferId, timeoutMs = this.timeoutMs) {
        return new Promise((resolve, reject) => {
            const waiter = {
                predicate: (m) => m.event === 'program.result' && m.data &&
                    Number(m.data.transfer_id) === Number(transferId),
                resolve,
                timer: null,
            };
            waiter.timer = setTimeout(() => {
                const idx = this.eventWaiters.indexOf(waiter);
                if (idx >= 0) this.eventWaiters.splice(idx, 1);
                reject(new Error('W2 program.result timeout (transfer_id=' + transferId + ')'));
            }, timeoutMs);
            this.eventWaiters.push(waiter);
            Promise.resolve(this._write(encodeTransfer(transferId & 0xffff, runPayload(run)))).catch((err) => {
                clearTimeout(waiter.timer);
                const idx = this.eventWaiters.indexOf(waiter);
                if (idx >= 0) this.eventWaiters.splice(idx, 1);
                reject(err);
            });
        });
    }

    sha256Hex(buffer) {
        return crypto.createHash('sha256').update(buffer).digest('hex');
    }
}

module.exports = {
    SOH, STX, EOT, PAD, BLK_SHORT, BLK_LONG,
    crc16Xmodem, countBlocks, encodeTransfer,
    LinkStream, jsonPayload, runPayload, ReportAssembler, W2Client,
};

'use strict';

/**
 * AXK-RUN v2 编码器（W1，纯 Node CommonJS）。
 *
 * 口径来源：AiPi-OS docs/runfile-v1.md、tools/runfile/axk_runfile.py。
 * - 只用 CBOR 主类型 0/1/3/4/5；确定长度、最小编码；
 * - 顶层 map 固定顺序 v -> code -> caps；v=2 时末尾追加 4 字节大端 CRC32；
 * - 本模块不依赖 Python / Electron，可在主进程、CLI、测试中复用。
 */

const AXK_IR_MAX = 256;
const AXK_PROG_CAP_MAX = 32;
const AXK_RUNFILE_MAX = 4096;
const AXK_CAP_NAME_LEN = 24;
const AXK_VAR_MAX = 32;
const AXK_OP_LIMIT = 10;

class CompileError extends Error {
    constructor(code, message, detail) {
        super(message || code);
        this.name = 'CompileError';
        this.code = code;
        if (detail !== undefined) this.detail = detail;
    }
}

function crc32(buf) {
    if (!Buffer.isBuffer(buf)) throw new TypeError('crc32 expects Buffer');
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
        crc ^= buf[i];
        for (let bit = 0; bit < 8; bit += 1) {
            crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
        }
    }
    return (~crc) >>> 0;
}

function isUint(value, max) {
    return Number.isInteger(value) && value >= 0 && value <= max;
}

function head(major, value) {
    if (!Number.isInteger(value) || value < 0) {
        throw new CompileError('CBOR_INT_INVALID', 'CBOR 头值必须是非负整数', { value });
    }
    if (value < 24) return Buffer.from([(major << 5) | value]);
    if (value < 0x100) return Buffer.from([(major << 5) | 24, value]);
    if (value < 0x10000) {
        const b = Buffer.alloc(3);
        b[0] = (major << 5) | 25;
        b.writeUInt16BE(value, 1);
        return b;
    }
    if (value < 0x100000000) {
        const b = Buffer.alloc(5);
        b[0] = (major << 5) | 26;
        b.writeUInt32BE(value, 1);
        return b;
    }
    throw new CompileError('CBOR_INT_OUT_OF_RANGE', 'CBOR 头值超出 32 位', { value });
}

function encodeUnsigned(value, label) {
    if (!Number.isInteger(value) || value < 0) {
        throw new CompileError('CBOR_INT_INVALID', (label || '整数') + ' 必须是非负整数', { value });
    }
    return head(0, value);
}

function encodeSignedInt(value, label) {
    if (!Number.isInteger(value) || value < -32768 || value > 32767) {
        throw new CompileError('CBOR_INT_OUT_OF_RANGE', (label || '整数') + ' 必须在 int16 内', { value });
    }
    return value >= 0 ? head(0, value) : head(1, -1 - value);
}

function encodeText(text, label) {
    if (typeof text !== 'string') {
        throw new CompileError('CBOR_TEXT_INVALID', (label || '文本') + ' 必须是字符串', { text });
    }
    if (text.indexOf('\0') !== -1) {
        throw new CompileError('CBOR_TEXT_INVALID', (label || '文本') + ' 不得含 NUL', { text });
    }
    return Buffer.concat([head(3, Buffer.byteLength(text, 'utf8')), Buffer.from(text, 'utf8')]);
}

function encodeArray(items) {
    return Buffer.concat([head(4, items.length)].concat(items));
}

/** 与 C 侧 axk_prog_validate 对齐的解码期校验。 */
function validateProgram(program) {
    if (!program || typeof program !== 'object') {
        throw new CompileError('PROGRAM_INVALID', '程序必须是对象');
    }
    if (program.version !== 2 && program.version !== 3) {
        throw new CompileError('VERSION_UNSUPPORTED', '只支持 AXK-RUN v2 / v3', { version: program.version });
    }
    const capsElems = program.version === 3 ? 4 : 3;
    if (!Array.isArray(program.code) || program.code.length === 0 || program.code.length > AXK_IR_MAX) {
        throw new CompileError('INSTRUCTION_COUNT_INVALID', '指令条数必须为 1..256', { count: program.code && program.code.length });
    }
    if (!Array.isArray(program.caps) || program.caps.length > AXK_PROG_CAP_MAX) {
        throw new CompileError('CAP_COUNT_INVALID', '能力引用数必须为 0..32', { count: program.caps && program.caps.length });
    }

    const capRefs = new Set();
    for (let i = 0; i < program.caps.length; i += 1) {
        const cap = program.caps[i];
        if (!Array.isArray(cap) || cap.length !== capsElems) {
            throw new CompileError('CAP_FORMAT_INVALID', program.version === 3
                ? 'v3 caps[' + i + '] 必须是 [plugin_id, cap_id, name, channel]'
                : 'caps[' + i + '] 必须是 [plugin_id, cap_id, name]');
        }
        const [pid, cid, name, channel] = cap;
        if (!isUint(pid, 0xff) || !isUint(cid, 0xff)) {
            throw new CompileError('CAP_ID_INVALID', 'caps[' + i + '] 的 plugin_id/cap_id 必须在 0..255');
        }
        if (program.version === 3 && !isUint(channel, 7)) {
            throw new CompileError('CAP_CHANNEL_INVALID', 'v3 caps[' + i + '] 的 channel 必须在 0..7', { channel });
        }
        if (typeof name !== 'string') {
            throw new CompileError('CAP_NAME_INVALID', 'caps[' + i + '] 的 name 必须是字符串');
        }
        const nameBytes = Buffer.byteLength(name, 'utf8');
        if (nameBytes < 1 || nameBytes > AXK_CAP_NAME_LEN - 1 || name.indexOf('\0') !== -1) {
            throw new CompileError('CAP_NAME_INVALID', 'caps[' + i + '] 的 name 必须是 1..23 字节且不含 NUL');
        }
        const key = program.version === 3 ? (pid + ':' + cid + ':' + channel) : (pid + ':' + cid);
        if (capRefs.has(key)) {
            throw new CompileError('CAP_DUPLICATE', '能力引用重复：(' + key + ')');
        }
        capRefs.add(key);
    }

    const capCount = program.caps.length;
    for (let i = 0; i < program.code.length; i += 1) {
        const ins = program.code[i];
        if (!Array.isArray(ins) || ins.length !== 3) {
            throw new CompileError('INSTRUCTION_FORMAT_INVALID', 'code[' + i + '] 必须是 [op, a, arg]');
        }
        const [op, a, arg] = ins;
        if (!isUint(op, AXK_OP_LIMIT - 1)) {
            throw new CompileError('OPCODE_INVALID', 'code[' + i + '] 非法操作码', { op });
        }
        if (!isUint(a, 0xff)) {
            throw new CompileError('OPERAND_INVALID', 'code[' + i + '] 的 a 越界', { a });
        }
        if (!Number.isInteger(arg) || arg < -32768 || arg > 32767) {
            throw new CompileError('OPERAND_INVALID', 'code[' + i + '] 的 arg 必须在 int16 内', { arg });
        }
        if (op === 2 || op === 3 || op === 4) {
            if (a >= capCount) throw new CompileError('CAP_INDEX_OUT_OF_RANGE', 'code[' + i + '] 的能力下标越界', { a, capCount });
        } else if (op === 5 || op === 6) {
            if (a >= AXK_VAR_MAX) throw new CompileError('VAR_INDEX_OUT_OF_RANGE', 'code[' + i + '] 的变量下标越界', { a });
        } else if (op === 7 || op === 8) {
            if (arg < 0 || arg >= program.code.length) {
                throw new CompileError('JUMP_TARGET_OUT_OF_RANGE', 'code[' + i + '] 的跳转目标越界', { arg });
            }
        } else if (op === 9) {
            // AXK_OP_CMP：a 必须为 0；arg = 比较方式 0..5（EQ/NE/LT/LE/GT/GE）
            if (a !== 0) throw new CompileError('OPERAND_INVALID', 'code[' + i + '] 的 CMP a 必须为 0', { a });
            if (arg < 0 || arg > 5) {
                throw new CompileError('CMP_MODE_INVALID', 'code[' + i + '] 的 CMP 比较方式必须是 0..5', { arg });
            }
        }
    }
    return true;
}

/** 把 {version:2|3, code, caps} 编成确定的 AXK-RUN v2/v3 字节（CRC 规则相同）。 */
function encodeRunfile(program) {
    validateProgram(program);
    const codeItems = program.code.map((ins, i) => {
        const [op, a, arg] = ins;
        return encodeArray([
            encodeUnsigned(op, 'code[' + i + '].op'),
            encodeUnsigned(a, 'code[' + i + '].a'),
            encodeSignedInt(arg, 'code[' + i + '].arg'),
        ]);
    });
    const capItems = program.caps.map((cap, i) => {
        const [pid, cid, name, channel] = cap;
        const parts = [
            encodeUnsigned(pid, 'caps[' + i + '].plugin_id'),
            encodeUnsigned(cid, 'caps[' + i + '].cap_id'),
            encodeText(name, 'caps[' + i + '].name'),
        ];
        if (program.version === 3) parts.push(encodeUnsigned(channel, 'caps[' + i + '].channel'));
        return encodeArray(parts);
    });
    const body = Buffer.concat([
        head(5, 3),
        encodeText('v'), encodeUnsigned(program.version, 'v'),
        encodeText('code'), encodeArray(codeItems),
        encodeText('caps'), encodeArray(capItems),
    ]);
    const out = Buffer.concat([body, Buffer.from([0, 0, 0, 0])]);
    out.writeUInt32BE(crc32(body), body.length);
    if (out.length > AXK_RUNFILE_MAX) {
        throw new CompileError('RUNFILE_TOO_LARGE', '运行文件超过 4096 字节', { length: out.length });
    }
    return out;
}

function sha256(buf) {
    return require('node:crypto').createHash('sha256').update(buf).digest('hex');
}

/** 仅用于自测：校验 v2 尾部 CRC 是否覆盖前面的全部字节。 */
function hasValidV2Trailer(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 5) return false;
    return buf.readUInt32BE(buf.length - 4) === crc32(buf.subarray(0, buf.length - 4));
}

module.exports = {
    AXK_IR_MAX,
    AXK_PROG_CAP_MAX,
    AXK_RUNFILE_MAX,
    AXK_CAP_NAME_LEN,
    AXK_VAR_MAX,
    CompileError,
    crc32,
    validateProgram,
    encodeRunfile,
    hasValidV2Trailer,
    sha256,
};

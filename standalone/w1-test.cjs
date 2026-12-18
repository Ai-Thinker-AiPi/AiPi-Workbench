'use strict';

/**
 * W1（方案 A）主机侧编译回归。
 * 运行：在 standalone/ 下执行 `node w1-test.cjs`。
 * 依据：W1-IMPLEMENTATION-SCOPE-A-20261218.md / W1 规格草案 / W0 最终答复。
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { compileProject, CompileError } = require('./compiler/compile-project.cjs');
const {
    encodeRunfile,
    validateProgram,
    crc32,
    hasValidV2Trailer,
    sha256,
} = require('./compiler/axk-runfile.cjs');

const FIX = path.join(__dirname, 'compiler', 'fixtures');
const project = JSON.parse(fs.readFileSync(path.join(FIX, 'aht20-power.aipi'), 'utf8'));
const plan = JSON.parse(fs.readFileSync(path.join(FIX, 'aht20-power.plan.json'), 'utf8'));
const expected = JSON.parse(fs.readFileSync(path.join(FIX, 'aht20-power.expected.json'), 'utf8'));

let passed = 0;
let failed = 0;
const failures = [];
function test(name, fn) {
    try {
        fn();
        passed += 1;
        console.log('PASS ' + name);
    } catch (error) {
        failed += 1;
        failures.push({ name, error });
        console.error('FAIL ' + name + ' :: ' + (error && error.stack ? error.stack : error));
    }
}
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function expectCode(fn, code) {
    let seen = null;
    try { fn(); } catch (error) { seen = error; }
    assert.ok(seen, '应当抛出 ' + code);
    assert.ok(seen instanceof CompileError, '应抛 CompileError，实际 ' + (seen && seen.name));
    assert.equal(seen.code, code, '错误码不符：' + (seen.code || '') + ' / ' + seen.message);
}

const result = compileProject(project, plan);
const bytes = result.bytes;
const hex = bytes.toString('hex').toUpperCase();

// AC-W1-01：AHT20 温度 raw -> gt30 -> Power CH1=1；黄金字节来自 AiPi-OS 参考编码器。
test('AC-W1-01 首例编译为参考编码器同字节的 AXK-RUN v2', () => {
    assert.deepEqual(result.program, {
        version: 2,
        code: expected.code,
        caps: expected.caps,
    });
    assert.equal(bytes.length, expected.length);
    assert.equal(hex, expected.hex);
    assert.equal(sha256(bytes), expected.sha256);
    assert.equal(hasValidV2Trailer(bytes), true);
    assert.equal(bytes.readUInt32BE(bytes.length - 4), crc32(bytes.subarray(0, bytes.length - 4)));
    assert.deepEqual(validateProgram(result.program), true);
});

test('AC-W1-01b 首例语义顺序为 READ -> COMPUTE -> JZT -> LOAD -> CALL -> HALT', () => {
    assert.deepEqual(result.program.code.map((x) => x[0]), [2, 3, 8, 1, 4, 0]);
    assert.equal(result.program.code[2][2], 5, 'JZT 应跳到 HALT');
    assert.equal(result.program.code[4][1], 2, 'CALL 指向第 3 个能力 power.ch1');
    assert.deepEqual(result.sidecar.caps.map((c) => [c.plugin_id, c.cap_id, c.name]),
        [[2, 1, 'aht20.temp'], [0, 16, 'gt30'], [1, 1, 'power.ch1']]);
    assert.equal(result.sidecar.period_ms, 1000);
    assert.equal(result.sidecar.byte_length, 79);
});

// AC-W1-02：与布局/会话/位置/对象 key 顺序无关的确定性。
test('AC-W1-02 工程布局/视图/savedAt/键顺序改变，.run 不变', () => {
    const changed = {
        device: { connected: true },
        logic: {
            rules: [{
                then: [{
                    args: { on: true },
                    action: 'light.set',
                    uart: 2,
                }],
                event: 'temp_change',
                uart: 1,
                id: 'r1',
            }],
        },
        nodes: [
            { side: 'right', uart: 2, rot: 45, y: 999, x: 888, pluginId: 'axk-light', uid: 'n999' },
            { side: 'left', uart: 1, rot: 180, y: 1, x: 2, pluginId: 'axk-temp', uid: 'n000' },
        ],
        view: { mode: 'edit', leftWidth: 300, chatWidth: 400 },
        host: { uarts: 6, id: 'aipi-hub' },
        meta: { name: '改名后的工程' },
        savedAt: '2030-01-01T00:00:00.000Z',
        version: 1,
        format: 'aipi-workbench-project',
        junk: { shouldBeIgnored: ['x', 1, true] },
    };
    const changedPlan = {
        action: { value: 1, name: 'power.ch1', cap_id: 1, plugin_id: 1 },
        compare: { compute: { name: 'gt30', cap_id: 16, plugin_id: 0 }, threshold_raw: 3000, operator: 'gt' },
        sensor: { name: 'aht20.temp', cap_id: 1, plugin_id: 2 },
        period_ms: 1000,
        rule_id: 'r1',
    };
    const again = compileProject(changed, changedPlan);
    assert.equal(again.bytes.equals(bytes), true);
    assert.deepEqual(again.sidecar, result.sidecar);
});

test('AC-W1-02b 周期只进 sidecar，不改变 .run 字节', () => {
    const p2 = clone(plan);
    p2.period_ms = 2500;
    const r2 = compileProject(project, p2);
    assert.equal(r2.bytes.equals(bytes), true);
    assert.equal(r2.sidecar.period_ms, 2500);
    assert.notDeepEqual(r2.sidecar, result.sidecar);
});

// AC-W1-03：不支持的工程/输入必须在输出前拒绝。
test('AC-W1-03 未找到规则 / 多规则 / 多动作 / 非 true 动作被拒绝', () => {
    const p2 = clone(plan); p2.rule_id = 'nope';
    expectCode(() => compileProject(project, p2), 'RULE_NOT_FOUND');

    const pr2 = clone(project); pr2.logic.rules.push(clone(pr2.logic.rules[0]));
    expectCode(() => compileProject(pr2, plan), 'UNSUPPORTED_RULE_COUNT');

    const pa2 = clone(project); pa2.logic.rules[0].then.push(clone(pa2.logic.rules[0].then[0]));
    expectCode(() => compileProject(pa2, plan), 'UNSUPPORTED_ACTION_COUNT');

    const pf = clone(project); pf.logic.rules[0].then[0].args.on = false;
    expectCode(() => compileProject(pf, plan), 'UNSUPPORTED_ACTION');

    const pv = clone(plan); pv.action.value = 0;
    expectCode(() => compileProject(project, pv), 'UNSUPPORTED_ACTION_VALUE');

    const po = clone(plan); po.compare.operator = 'lt';
    expectCode(() => compileProject(project, po), 'UNSUPPORTED_OPERATOR');

    const pn = clone(project); pn.nodes.forEach((n) => { if (n.uart === 2) n.uart = 9; });
    expectCode(() => compileProject(pn, plan), 'NODE_NOT_FOUND');

    const pp = clone(plan); pp.period_ms = 0;
    expectCode(() => compileProject(project, pp), 'INVALID_VALUE');

    const pc = clone(plan); delete pc.compare.compute;
    expectCode(() => compileProject(project, pc), 'INVALID_INPUT');
});

test('AC-W1-04 编码器拒绝超限/非法字节能产生合法 .run 的输入', () => {
    const many = { version: 2, code: Array.from({ length: 257 }, () => [0, 0, 0]), caps: [] };
    expectCode(() => encodeRunfile(many), 'INSTRUCTION_COUNT_INVALID');

    const caps33 = Array.from({ length: 33 }, (_, i) => [1, i, 'c' + i]);
    expectCode(() => encodeRunfile({ version: 2, code: [[0, 0, 0]], caps: caps33 }), 'CAP_COUNT_INVALID');

    expectCode(() => encodeRunfile({ version: 2, code: [[9, 0, 0]], caps: [] }), 'OPCODE_INVALID');
    expectCode(() => encodeRunfile({ version: 2, code: [[2, 0, 0]], caps: [] }), 'CAP_INDEX_OUT_OF_RANGE');
    expectCode(() => encodeRunfile({ version: 2, code: [[7, 0, 99]], caps: [] }), 'JUMP_TARGET_OUT_OF_RANGE');
    expectCode(() => encodeRunfile({ version: 2, code: [[7, 0, -1]], caps: [] }), 'JUMP_TARGET_OUT_OF_RANGE');
    expectCode(() => encodeRunfile({ version: 2, code: [[1, 0, 32768]], caps: [] }), 'OPERAND_INVALID');
    expectCode(() => encodeRunfile({ version: 2, code: [[0, 0, 0]], caps: [[1, 1, '']] }), 'CAP_NAME_INVALID');
    expectCode(() => encodeRunfile({ version: 2, code: [[0, 0, 0]], caps: [[1, 1, 'x'.repeat(24)]] }), 'CAP_NAME_INVALID');
    expectCode(() => encodeRunfile({ version: 2, code: [[0, 0, 0]], caps: [[1, 1, 'a\u0000b']] }), 'CAP_NAME_INVALID');
    expectCode(() => encodeRunfile({ version: 2, code: [[0, 0, 0]], caps: [[1, 1, 'a'], [1, 1, 'b']] }), 'CAP_DUPLICATE');
    expectCode(() => encodeRunfile({ version: 1, code: [[0, 0, 0]], caps: [] }), 'VERSION_UNSUPPORTED');
    expectCode(() => encodeRunfile({ version: 2, code: [], caps: [] }), 'INSTRUCTION_COUNT_INVALID');
});

test('AC-W1-04b 负整数/整数头边界/UTF-8 名称与 sidecar 整文件 CRC', () => {
    const boundary = {
        version: 2,
        code: [
            [1, 0, -1], [1, 0, -24], [1, 0, -25], [1, 0, -256],
            [1, 0, -257], [1, 0, -32768], [1, 0, 24], [1, 0, 25],
            [1, 0, 32767], [0, 0, 0],
        ],
        caps: [[1, 1, '温度']],
    };
    const b = encodeRunfile(boundary);
    assert.equal(b.toString('hex').toUpperCase(),
        'A361760264636F64658A8301002083010037830100381883010038FF830100390100830100397FFF83010018188301001819830100197FFF8300000064636170738183010166E6B8A9E5BAA6EA53C55C');
    assert.equal(hasValidV2Trailer(b), true);
    assert.equal(result.sidecar.file_crc32, crc32(bytes));

    expectCode(() => encodeRunfile({ version: 2, code: [[5, 32, 0]], caps: [] }), 'VAR_INDEX_OUT_OF_RANGE');
    expectCode(() => encodeRunfile({ version: 2, code: [[1, 256, 0]], caps: [] }), 'OPERAND_INVALID');
    const pv = clone(plan); pv.compare.threshold_raw = 32768;
    expectCode(() => compileProject(project, pv), 'INVALID_VALUE');
    const pver = clone(project); pver.version = 2;
    expectCode(() => compileProject(pver, plan), 'PROJECT_VERSION_UNSUPPORTED');
});

// AC-W1-05：v2 CRC 覆盖整个 CBOR 主体；改一位必须被我们的校验发现。
test('AC-W1-05 修改 .run 任意一位会破坏 v2 尾部 CRC', () => {
    assert.equal(hasValidV2Trailer(bytes), true);
    for (const index of [0, 10, 15, bytes.length - 5, bytes.length - 1]) {
        const bad = Buffer.from(bytes);
        bad[index] ^= 0x01;
        assert.equal(hasValidV2Trailer(bad), false, '改 byte[' + index + '] 后仍被当成有效 CRC');
    }
    const body = bytes.subarray(0, bytes.length - 4);
    assert.equal(bytes.readUInt32BE(bytes.length - 4), crc32(body));
    // 尾部 CRC 字节本身不参与计算
    assert.notEqual(crc32(bytes), bytes.readUInt32BE(bytes.length - 4));
});

// AC-W1-06：使用 W0 答复中的真实能力数值。
test('AC-W1-06 绑定来自 W0 实测：AHT20 2.1、Power 1.1', () => {
    assert.deepEqual([plan.sensor.plugin_id, plan.sensor.cap_id], [2, 1]);
    assert.deepEqual([plan.action.plugin_id, plan.action.cap_id], [1, 1]);
    assert.equal(plan.action.value, 1);
    assert.deepEqual([plan.compare.compute.plugin_id, plan.compare.compute.cap_id], [0, 16]);
    assert.equal(result.sidecar.caps[0].name, 'aht20.temp');
    assert.equal(result.sidecar.caps[2].name, 'power.ch1');
});

test('CLI 从 .aipi + plan 写出与黄金字节相同的 .run', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aipi-w1-'));
    const outPath = path.join(outDir, 'aht20-power.run');
    const r = spawnSync(process.execPath, [
        path.join(__dirname, 'compiler', 'cli.cjs'),
        path.join(FIX, 'aht20-power.aipi'),
        path.join(FIX, 'aht20-power.plan.json'),
        '--out', outPath,
    ], { encoding: 'utf8' });
    try {
        assert.equal(r.status, 0, r.stderr || r.stdout);
        assert.equal(fs.readFileSync(outPath).toString('hex').toUpperCase(), expected.hex);
        const summary = JSON.parse(r.stdout);
        assert.equal(summary.ok, true);
        assert.equal(summary.sha256, expected.sha256);
        assert.equal(summary.bytes, expected.length);
        assert.equal(summary.file_crc32, crc32(bytes));
        assert.equal(summary.rule_id, 'r1');
        assert.equal(summary.compare.threshold_raw, 3000);
    } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
    }
    // --out 不得覆盖输入工程或计划
    const guardDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aipi-w1-guard-'));
    const guardProject = path.join(guardDir, 'p.aipi');
    fs.writeFileSync(guardProject, fs.readFileSync(path.join(FIX, 'aht20-power.aipi')));
    const guard = spawnSync(process.execPath, [
        path.join(__dirname, 'compiler', 'cli.cjs'),
        guardProject, path.join(FIX, 'aht20-power.plan.json'), '--out', guardProject,
    ], { encoding: 'utf8' });
    try {
        assert.notEqual(guard.status, 0);
        assert.match(guard.stderr, /不得覆盖输入/);
        assert.equal(JSON.parse(fs.readFileSync(guardProject, 'utf8')).format, 'aipi-workbench-project');
    } finally {
        fs.rmSync(guardDir, { recursive: true, force: true });
    }
    // 失败输入不能留下输出文件
    const badDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aipi-w1-bad-'));
    const badOut = path.join(badDir, 'should-not-exist.run');
    const badPlan = path.join(badDir, 'bad.plan.json');
    const p = clone(plan); p.compare.operator = 'lt';
    fs.writeFileSync(badPlan, JSON.stringify(p), 'utf8');
    const bad = spawnSync(process.execPath, [
        path.join(__dirname, 'compiler', 'cli.cjs'),
        path.join(FIX, 'aht20-power.aipi'), badPlan, '--out', badOut,
    ], { encoding: 'utf8' });
    try {
        assert.notEqual(bad.status, 0);
        assert.equal(fs.existsSync(badOut), false);
        assert.match(bad.stderr, /UNSUPPORTED_OPERATOR/);
    } finally {
        fs.rmSync(badDir, { recursive: true, force: true });
    }
});

console.log('');
console.log('W1 test: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) {
    for (const f of failures) console.error(' - ' + f.name + ': ' + (f.error.message || f.error));
    process.exit(1);
}

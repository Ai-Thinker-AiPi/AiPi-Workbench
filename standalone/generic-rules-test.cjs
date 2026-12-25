'use strict';

/** 通用规则编译测试：任意触发 → 执行器（内置 RGB / 外接继电器），最后匹配覆盖与错误路径。 */
const { compileRgbRules, BUILTIN_RGB_TARGET, ACTION_BINDINGS } = require('./compiler/compile-rgb-rules.cjs');
const { compileOffline } = require('./offline-compile.cjs');

let pass = 0;
let fail = 0;
function check(cond, label) {
    if (cond) { pass += 1; console.log('PASS ' + label); }
    else { fail += 1; console.log('FAIL ' + label); }
}
const clone = (x) => JSON.parse(JSON.stringify(x));
const u16 = (v) => v & 0xffff;

function runProgram(program, values) {
    const code = program.code; const caps = program.caps;
    const vars = new Array(32).fill(0); const stack = [];
    const out = { fill: null, power: null, calls: [] };
    const pop = () => stack.pop();
    function callCap(idx, input) {
        const [pid, cid] = caps[idx];
        out.calls.push({ pid, cid, input });
        if (pid === 0 && cid === 21) { out.fill = u16(input); return 0; }
        if (pid === 0 && cid === 20) { out.power = input ? 1 : 0; return 0; }
        const key = pid + ':' + cid + ':' + input;
        return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : 0;
    }
    let pc = 0; let steps = 0;
    while (pc < code.length && steps < 10000) {
        steps += 1;
        const [op, a, arg] = code[pc];
        if (op === 0) break;
        if (op === 1) { stack.push(arg); pc += 1; continue; }
        if (op === 2) { stack.push(callCap(a, 0)); pc += 1; continue; }
        if (op === 3) { const v = pop(); stack.push(callCap(a, v)); pc += 1; continue; }
        if (op === 4) { const v = pop(); callCap(a, v); pc += 1; continue; }
        if (op === 5) { vars[a] = pop(); pc += 1; continue; }
        if (op === 6) { stack.push(vars[a]); pc += 1; continue; }
        if (op === 7) { pc = arg; continue; }
        if (op === 8) { if (pop() === 0) pc = arg; else pc += 1; continue; }
        if (op === 9) {
            const rhs = pop(); const lhs = pop();
            const res = [lhs === rhs, lhs !== rhs, lhs < rhs, lhs <= rhs, lhs > rhs, lhs >= rhs][arg];
            stack.push(res ? 1 : 0); pc += 1; continue;
        }
        throw new Error('unknown op ' + op);
    }
    if (steps >= 10000) throw new Error('VM step limit');
    return out;
}

function leaf(uart, cap, arg, cmp, value, not) {
    return { uart, cap, arg, cmp, value, ...(not ? { not: true } : {}) };
}
function projectWith(rules, nodes) {
    return {
        format: 'aipi-workbench-project', version: 1,
        nodes: nodes || [
            { uid: 'h', pluginId: 'aipi-hub', uart: null },
            { uid: 't', pluginId: 'axk-temp', uart: 3, ddcpPluginId: 2 },
            { uid: 'l', pluginId: 'axk-light', uart: 2, ddcpPluginId: 3 },
        ],
        logic: { rules },
        offline: { periodMs: 1000 },
    };
}
function relayRule(id, args) {
    return {
        id, source: 'tick', event: 'tick',
        then: [{ uart: 2, action: 'light.set', args: args || { on: true } }],
    };
}
function expectCode(fn, code, label) {
    try { fn(); check(false, label + ' (expected ' + code + ')'); }
    catch (e) { check(e && e.code === code, label + ' => ' + code + ' (got ' + (e && e.code) + ')'); }
}
function actionCalls(out) { return out.calls.filter((c) => !(c.pid === 2 && c.cid === 1)); }

check(!!ACTION_BINDINGS['axk-light'] && ACTION_BINDINGS['axk-light'].pluginId === 3, 'ACTIONS: axk-light → aipi-relay plugin 3 cap 1 binding');

// 1) 传感器条件 → 外接继电器（aipi-relay 3.1 写 0/1）
const relayCond = projectWith([{
    id: 'hot-relay', source: 'sensor', uart: 3, event: 'temp_change',
    condition: { anyOf: [{ allOf: [leaf(3, 1, 0, 'gt', 3300)] }] },
    then: [{ uart: 2, action: 'light.set', args: { on: true } }],
}]);
const rc = compileRgbRules(relayCond);
check(rc.program.version === 3 && rc.sidecar.runfile_version === 3 && rc.sidecar.compiler === 'rules/4' && rc.sidecar.execute_mode === 'all-matching-in-order', 'relay: emits AXK-RUN v3 (rules/4, all-matching-in-order)');
check(rc.sidecar.format === 'aipi-rules-compile-result', 'relay: sidecar format ok');
check(rc.sidecar.caps.some((c) => c.plugin_id === 2 && c.cap_id === 1 && c.channel === 3), 'relay: caps contains AHT20 READ (2,1,ch3)');
check(rc.sidecar.caps.some((c) => c.plugin_id === 3 && c.cap_id === 1 && c.name === 'relay.onoff' && c.channel === 2), 'relay: caps contains relay action (3,1,ch2)');
check(rc.sidecar.rules[0].action.plugin_id === 3 && rc.sidecar.rules[0].action.cap_id === 1 && rc.sidecar.rules[0].action.value === 1, 'relay: action metadata plugin 3 cap 1 value 1');
let o = runProgram(rc.program, { '2:1:0': 3400 });
check(actionCalls(o).length === 1 && actionCalls(o)[0].pid === 3 && actionCalls(o)[0].cid === 1 && actionCalls(o)[0].input === 1, 'relay: temp 3400 → CALL 3.1 input 1');
o = runProgram(rc.program, { '2:1:0': 3000 });
check(actionCalls(o).length === 0, 'relay: temp 3000 → no action call');

// 2) 关继电器编码为 0
const off = compileRgbRules(projectWith([relayRule('off', { on: false })]));
o = runProgram(off.program, {});
check(actionCalls(o).length === 1 && actionCalls(o)[0].input === 0, 'relay: on=false → CALL 3.1 input 0');

// 3) 离线下发编译 dispatch（source:'tick' / 外接目标）
const offRes = compileOffline({ project: projectWith([relayRule('tick-relay')]) });
check(offRes.ok && offRes.plan.mode === 'rules' && offRes.run.length > 0 && offRes.run.caps === undefined, 'compileOffline: external relay rule dispatches to rules compiler');
check(offRes.ok && offRes.run.runfileVersion === 3 && offRes.run.sidecar.caps.some((c) => c.plugin_id === 3 && c.cap_id === 1 && c.channel === 2), 'compileOffline: exported v3 .run carries relay 3.1 channel 2');
check(offRes.ok && offRes.run.base64 && Buffer.from(offRes.run.base64, 'base64').equals(Buffer.from(offRes.run.hex, 'hex')), 'compileOffline: external .run base64/hex consistent');

// 4) 多规则混合目标：所有命中规则按顺序执行（不同执行器同时生效）
const mixed = projectWith([
    relayRule('tick-relay'),
    {
        id: 'hot-rgb', source: 'tick', event: 'tick',
        condition: { anyOf: [{ allOf: [leaf(3, 1, 0, 'gt', 3300)] }] },
        then: [{ target: BUILTIN_RGB_TARGET, action: 'led.set', args: { on: true, color: 'red' } }],
    },
]);
const mc = compileRgbRules(mixed);
o = runProgram(mc.program, { '2:1:0': 3400 });
const relayCalls = (out) => out.calls.filter((c) => c.pid === 3 && c.cid === 1);
check(o.fill === 0xF800 && o.power === 1 && relayCalls(o).length === 1 && relayCalls(o)[0].input === 1,
    'mixed: both rules match at 3400 → relay CALL + RGB both execute');
o = runProgram(mc.program, { '2:1:0': 3000 });
check(o.fill === null && o.power === null && relayCalls(o).length === 1 && relayCalls(o)[0].input === 1,
    'mixed: only relay rule matches at 3000 → only relay CALL');
// 同执行器多规则按顺序执行，后写覆盖先写
const sameTarget = projectWith([
    { id: 'r1', source: 'tick', event: 'tick', then: [{ target: BUILTIN_RGB_TARGET, action: 'led.set', args: { on: true, color: 'red' } }] },
    { id: 'r2', source: 'tick', event: 'tick', then: [{ target: BUILTIN_RGB_TARGET, action: 'led.set', args: { on: true, color: 'green' } }] },
]);
o = runProgram(compileRgbRules(sameTarget).program, {});
check(o.fill === 0x07E0, 'same target: last rule write wins (red→green)');

// 5) 错误路径：未绑定能力的执行器 / 目标通道缺失 / 动作名不匹配
const servo = projectWith([{
    id: 'servo', source: 'tick', event: 'tick',
    then: [{ uart: 4, action: 'servo.set_angle', args: { angle: 90 } }],
}], [
    { uid: 'h', pluginId: 'aipi-hub', uart: null },
    { uid: 's', pluginId: 'axk-servo', uart: 4 },
]);
expectCode(() => compileRgbRules(servo), 'ACTION_CAPABILITY_UNMAPPED', 'servo (unmapped) rejected at compile');
const missing = projectWith([{ id: 'x', source: 'tick', event: 'tick', then: [{ uart: 5, action: 'light.set', args: { on: true } }] }]);
expectCode(() => compileRgbRules(missing), 'ACTION_TARGET_MISSING', 'missing action target rejected');
const badAction = projectWith([{ id: 'x', source: 'tick', event: 'tick', then: [{ uart: 2, action: 'relay.set', args: { on: true } }] }]);
expectCode(() => compileRgbRules(badAction), 'UNSUPPORTED_ACTION', 'wrong action name rejected');
const badOffline = compileOffline({ project: missing });
check(badOffline.ok === false && badOffline.error.code === 'ACTION_TARGET_MISSING', 'compileOffline: external compile error mapped to {ok:false, code}');

// 5) v3 caps 必须带 channel 且 0..7；同 plugin/cap 不同 channel 可共存
const multiCh = projectWith([
    { id: 'ch1', source: 'tick', event: 'tick', then: [{ uart: 1, action: 'light.set', args: { on: true } }] },
    { id: 'ch2', source: 'tick', event: 'tick', then: [{ uart: 2, action: 'light.set', args: { on: false } }] },
], [
    { uid: 'h', pluginId: 'aipi-hub', uart: null },
    { uid: 'a', pluginId: 'axk-light', uart: 1, ddcpPluginId: 3 },
    { uid: 'b', pluginId: 'axk-light', uart: 2, ddcpPluginId: 3 },
]);
const mch = compileRgbRules(multiCh);
check(mch.program.version === 3 && mch.program.caps.length === 2
    && mch.program.caps[0][3] === 1 && mch.program.caps[1][3] === 2,
    'v3: same plugin/cap on CH1 and CH2 keeps distinct channel caps');
const { validateProgram, encodeRunfile } = require('./compiler/axk-runfile.cjs');
let v3bad = false;
try { encodeRunfile({ version: 3, code: [[0, 0, 0]], caps: [[3, 1, 'relay.onoff', 8]] }); }
catch (e) { v3bad = e && e.code === 'CAP_CHANNEL_INVALID'; }
check(v3bad, 'v3: channel > 7 rejected');
let v3short = false;
try { encodeRunfile({ version: 3, code: [[0, 0, 0]], caps: [[3, 1, 'relay.onoff']] }); }
catch (e) { v3short = e && e.code === 'CAP_FORMAT_INVALID'; }
check(v3short, 'v3: 3-element caps rejected');

// 6) N 元条件：AND 组超过两个条件时不能丢条件，OR 的第三组也必须参与判断。
const threeAnd = compileRgbRules(projectWith([{
    id: 'three-and', source: 'tick', event: 'tick',
    condition: { anyOf: [{ allOf: [leaf(3, 1, 0, 'gt', 3000), leaf(3, 1, 0, 'gt', 3100), leaf(3, 1, 0, 'gt', 3200)] }] },
    then: [{ uart: 2, action: 'light.set', args: { on: true } }],
}]));
o = runProgram(threeAnd.program, { '2:1:0': 3250 });
check(actionCalls(o).length === 1, '3-term AND: all true → action');
o = runProgram(threeAnd.program, { '2:1:0': 3150 });
check(actionCalls(o).length === 0, '3-term AND: third condition blocks at 3150 (no silent truncation)');

const threeOr = compileRgbRules(projectWith([{
    id: 'three-or', source: 'tick', event: 'tick',
    condition: { anyOf: [
        { allOf: [leaf(3, 1, 0, 'gt', 4000)] },
        { allOf: [leaf(3, 1, 0, 'gt', 4500)] },
        { allOf: [leaf(3, 1, 0, 'gt', 3000)] },
    ] },
    then: [{ uart: 2, action: 'light.set', args: { on: true } }],
}]));
o = runProgram(threeOr.program, { '2:1:0': 3500 });
check(actionCalls(o).length === 1, '3-group OR: third group alone matches at 3500');
o = runProgram(threeOr.program, { '2:1:0': 2900 });
check(actionCalls(o).length === 0, '3-group OR: all false → no action');

const nestedAnd = compileRgbRules(projectWith([{
    id: 'nested-and', source: 'tick', event: 'tick',
    condition: { op: 'and', children: [
        leaf(3, 1, 0, 'gt', 3000), leaf(3, 1, 0, 'gt', 3100), leaf(3, 1, 0, 'gt', 3200),
    ] },
    then: [{ uart: 2, action: 'light.set', args: { on: true } }],
}]));
o = runProgram(nestedAnd.program, { '2:1:0': 3150 });
check(actionCalls(o).length === 0, 'op:and with 3 children: third child is evaluated');

const nestedOr = compileRgbRules(projectWith([{
    id: 'nested-or', source: 'tick', event: 'tick',
    condition: { op: 'or', children: [
        leaf(3, 1, 0, 'gt', 4000), leaf(3, 1, 0, 'gt', 4500), leaf(3, 1, 0, 'gt', 3000),
    ] },
    then: [{ uart: 2, action: 'light.set', args: { on: true } }],
}]));
o = runProgram(nestedOr.program, { '2:1:0': 3500 });
check(actionCalls(o).length === 1, 'op:or with 3 children: third child alone matches');

console.log('generic-rules test: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

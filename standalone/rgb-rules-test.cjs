'use strict';

/** 通用传感器/周期 → 内置 RGB 规则编译器测试（含 AND/OR/NOT、多规则后覆盖、arg>0 字段）。 */
const fs = require('node:fs');
const path = require('node:path');
const { compileRgbRules, BUILTIN_RGB_TARGET } = require('./compiler/compile-rgb-rules.cjs');

let pass = 0; let fail = 0;
function check(cond, label) { if (cond) { pass += 1; console.log('PASS ' + label); } else { fail += 1; console.log('FAIL ' + label); } }
const clone = (x) => JSON.parse(JSON.stringify(x));
const COLORS = { red: 0xF800, green: 0x07E0, blue: 0x001F, white: 0xFFFF, yellow: 0xFFE0, cyan: 0x07FF, magenta: 0xF81F };
const u16 = (v) => v & 0xffff;

function runProgram(program, values) {
    const code = program.code; const caps = program.caps;
    const vars = new Array(32).fill(0); const stack = [];
    const out = { fill: null, power: null };
    const pop = () => stack.pop();
    function callCap(idx, input) {
        const [pid, cid] = caps[idx];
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

function rule(id, source, event, cond, color, uart) {
    return {
        id, source, event, ...(uart ? { uart } : {}),
        ...(cond ? { condition: cond } : {}),
        then: [{ target: BUILTIN_RGB_TARGET, action: 'led.set', args: { on: true, color } }],
    };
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
            { uid: 'r', pluginId: 'axk-radar', uart: 2, ddcpPluginId: 4 },
        ],
        logic: { rules },
        offline: { periodMs: 1000 },
    };
}
function compile(project) { return compileRgbRules(project); }
function expectCode(fn, code, label) {
    try { fn(); check(false, label + ' (expected ' + code + ')'); }
    catch (e) { check(e && e.code === code, label + ' => ' + code + ' (got ' + (e && e.code) + ')'); }
}

// 1) 两个演示工程
const aht = JSON.parse(fs.readFileSync(path.join(__dirname, '../demo-projects/aht20-rgb.aipi'), 'utf8'));
const ra = JSON.parse(fs.readFileSync(path.join(__dirname, '../demo-projects/radar-rgb.aipi'), 'utf8'));
const pa = compile(aht).program; const pr = compile(ra).program;
let o = runProgram(pa, { '2:1:0': 3200 });
check(o.fill === COLORS.blue && o.power === 1, 'AHT20 3200 (<=3300) → blue');
o = runProgram(pa, { '2:1:0': 3400 });
check(o.fill === COLORS.red && o.power === 1, 'AHT20 3400 (>3300) → red');

o = runProgram(pr, { '4:1:0': 120, '4:1:1': 1 });
check(o.fill === COLORS.yellow, 'radar 有人 120cm → yellow');
o = runProgram(pr, { '4:1:0': 80, '4:1:1': 1 });
check(o.fill === COLORS.red, 'radar 有人 80cm (AND) → red');
o = runProgram(pr, { '4:1:0': 50, '4:1:1': 1 });
check(o.fill === COLORS.red, 'radar 50cm (OR group 2) → red');
o = runProgram(pr, { '4:1:0': 80, '4:1:1': 0 });
check(o.fill === COLORS.blue, 'radar 无人 → blue');
o = runProgram(pr, { '4:1:0': 120, '4:1:1': 0 });
check(o.fill === COLORS.blue, 'radar 无人 120cm → blue');

// 2) AND/OR/NOT 组合 + arg>0
const p1 = projectWith([
    rule('both', 'tick', 'tick', { anyOf: [
        { allOf: [leaf(2, 1, 1, 'eq', 1), leaf(2, 1, 0, 'lt', 100)] },
        { allOf: [leaf(3, 1, 0, 'gt', 3300)] },
    ] }, 'red'),
]);
const pp1 = compile(p1).program;
check(runProgram(pp1, { '4:1:0': 80, '4:1:1': 1, '2:1:0': 3000 }).fill === COLORS.red, 'AND group + arg1 presence → red');
check(runProgram(pp1, { '4:1:0': 180, '4:1:1': 1, '2:1:0': 3000 }).fill === null, 'AND false + OR false → no action');
check(runProgram(pp1, { '4:1:0': 180, '4:1:1': 0, '2:1:0': 3400 }).fill === COLORS.red, 'OR group temp>3300 → red');

const p2 = projectWith([rule('not', 'tick', 'tick', { anyOf: [{ allOf: [leaf(3, 1, 0, 'gt', 3300, true)] }] }, 'blue')]);
const pp2 = compile(p2).program;
check(runProgram(pp2, { '2:1:0': 3000 }).fill === COLORS.blue, 'NOT (temp>3300) → true at 3000');
check(runProgram(pp2, { '2:1:0': 3400 }).fill === null, 'NOT (temp>3300) → false at 3400');

// 3) 多规则：最后一条命中覆盖
const p3 = projectWith([
    rule('base', 'tick', 'tick', { anyOf: [{ allOf: [leaf(3, 1, 0, 'gt', 3000)] }] }, 'red'),
    rule('override', 'tick', 'tick', { anyOf: [{ allOf: [leaf(3, 1, 0, 'gt', 3200)] }] }, 'green'),
]);
const pp3 = compile(p3).program;
check(runProgram(pp3, { '2:1:0': 3300 }).fill === COLORS.green, 'last matching rule wins (3300 → green)');
check(runProgram(pp3, { '2:1:0': 3100 }).fill === COLORS.red, 'only base matches (3100 → red)');
check(runProgram(pp3, { '2:1:0': 2900 }).fill === null, 'no match → no write');

// 4) 错误路径
expectCode(() => compile(projectWith([])), 'PROJECT_RULES_MISSING', 'empty rules rejected');
const badTarget = projectWith([rule('x', 'tick', 'tick', null, 'red')]);
badTarget.logic.rules[0].then[0].target = 'uart:2'; expectCode(() => compile(badTarget), 'UNSUPPORTED_TARGET', 'non-builtin target rejected');
const badCond = projectWith([rule('x', 'tick', 'tick', { anyOf: [{ allOf: [leaf(3, 1, 0, 'wat', 1)] }] }, 'red')]);
expectCode(() => compile(badCond), 'CONDITION_CMP_INVALID', 'bad cmp rejected');
const badColor = projectWith([rule('x', 'tick', 'tick', null, 'pink')]); expectCode(() => compile(badColor), 'INVALID_LED_COLOR', 'bad color rejected');
const nine = projectWith(Array.from({ length: 9 }, (_, i) => rule('r' + i, 'tick', 'tick', null, 'red')));
expectCode(() => compile(nine), 'UNSUPPORTED_RULE_COUNT', '>8 rules rejected');

console.log('rgb-rules test: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

'use strict';

/**
 * 通用「任意传感器/周期规则 → 内置板载 RGB」编译器。
 *
 * 规则位于 project.logic.rules（按数组顺序评估，最后一条命中的规则生效）：
 *   {
 *     id, source:'sensor'|'tick', uart, event,
 *     condition?: { anyOf:[ { allOf:[ {uart,cap,arg,cmp,value,not?} ] } ] }
 *                 或 {op:'and'|'or'|'not', children:[...]},
 *     then:[ { target:'builtin:onboard-rgb', action:'led.set', args:{on,color} } ]
 *   }
 *
 * 条件用 CMP + JZT/JMP 组合（AND/OR/NOT 短路），不新增 VM 操作码；
 * 非 0 arg 字段用 LOAD arg + COMPUTE 读取（VM COMPUTE 会把能力返回值压栈）。
 * 动作结果写入 VAR0(matched)/VAR1(rgb565)/VAR2(on)，全部规则评估完后一次性写灯。
 */

const { CompileError, encodeRunfile, sha256, crc32 } = require('./axk-runfile.cjs');
const { LED_COLORS } = require('./compile-led.cjs');

const COMPILER_VERSION = 'rgb-rules/1';
const MAX_RULES = 8;
const DEFAULT_PERIOD_MS = 1000;
const BUILTIN_RGB_TARGET = 'builtin:onboard-rgb';
const CMP_MODES = Object.freeze({ eq: 0, ne: 1, lt: 2, le: 3, gt: 4, ge: 5 });
const KNOWN_PLUGIN_IDS = Object.freeze({ 'axk-temp': 2, 'axk-radar': 4 });

function requireObject(value, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new CompileError('INVALID_INPUT', label + ' 必须是对象');
    }
    return value;
}

function toInt16(value) {
    return ((value & 0xffff) >= 0x8000) ? (value & 0xffff) - 0x10000 : (value & 0xffff);
}

function pluginIdOfNode(node) {
    if (!node) return 0;
    if (Number.isInteger(node.ddcpPluginId) && node.ddcpPluginId > 0 && node.ddcpPluginId < 256) return node.ddcpPluginId;
    return KNOWN_PLUGIN_IDS[node.pluginId] || 0;
}

function normalizeLeaf(raw, nodes, label) {
    requireObject(raw, label);
    const uart = Number(raw.uart);
    const node = nodes.filter((n) => n && String(n.uart) === String(uart))[0];
    if (!node || !uart || !pluginIdOfNode(node)) {
        throw new CompileError('CONDITION_SENSOR_UNKNOWN', label + ' 的传感器通道未绑定到已知 DDCP 传感器', { uart: raw.uart });
    }
    const pluginId = pluginIdOfNode(node);
    const cap = raw.cap !== undefined ? raw.cap : (raw.field && raw.field.cap);
    const arg = raw.arg !== undefined ? raw.arg : (raw.field && raw.field.arg);
    if (!Number.isInteger(cap) || cap < 0 || cap > 255 || !Number.isInteger(arg) || arg < 0 || arg > 255) {
        throw new CompileError('CONDITION_FIELD_INVALID', label + ' 的字段 cap/arg 非法');
    }
    const cmp = raw.cmp || raw.operator;
    if (!(cmp in CMP_MODES)) {
        throw new CompileError('CONDITION_CMP_INVALID', label + ' 的比较方式必须是 eq/ne/lt/le/gt/ge', { cmp });
    }
    if (!Number.isInteger(raw.value) || raw.value < -32768 || raw.value > 32767) {
        throw new CompileError('CONDITION_VALUE_INVALID', label + ' 的比较值必须是 int16');
    }
    return {
        kind: 'leaf', uart, pluginId, cap, arg,
        cmp: CMP_MODES[cmp], value: raw.value, not: raw.not === true,
    };
}

function exprFromCondition(cond, nodes, label) {
    if (cond === undefined || cond === null) return null;
    requireObject(cond, label);
    if (Array.isArray(cond.anyOf)) {
        const groups = cond.anyOf.map((g, gi) => {
            const all = Array.isArray(g && g.allOf) ? g.allOf : (Array.isArray(g) ? g : [g]);
            const leaves = all.map((x, xi) => normalizeLeaf(x, nodes, label + '.anyOf[' + gi + '][' + xi + ']'));
            return leaves.length === 1 ? leaves[0] : { kind: 'and', children: leaves };
        });
        if (!groups.length) return null;
        return groups.length === 1 ? groups[0] : { kind: 'or', children: groups };
    }
    if (Array.isArray(cond.allOf)) {
        const leaves = cond.allOf.map((x, i) => normalizeLeaf(x, nodes, label + '.allOf[' + i + ']'));
        if (!leaves.length) return null;
        return leaves.length === 1 ? leaves[0] : { kind: 'and', children: leaves };
    }
    if (cond.op === 'and' || cond.op === 'or') {
        const children = (Array.isArray(cond.children) ? cond.children : []).map((c, i) =>
            exprFromCondition(c, nodes, label + '.' + cond.op + '[' + i + ']')).filter(Boolean);
        if (!children.length) return null;
        return children.length === 1 ? children[0] : { kind: cond.op, children };
    }
    if (cond.op === 'not') {
        const children = (Array.isArray(cond.children) ? cond.children : []).map((c, i) =>
            exprFromCondition(c, nodes, label + '.not[' + i + ']')).filter(Boolean);
        if (children.length !== 1) throw new CompileError('CONDITION_NOT_INVALID', label + ' 的 NOT 需要且只能 1 个子条件');
        return { kind: 'not', child: children[0] };
    }
    return normalizeLeaf(cond, nodes, label);
}

/** 事件本身的隐式条件：radar person_enter/leave → presence(1) == 1/0。 */
function eventPredicate(rule, nodes, ruleIndex) {
    if (rule.source === 'tick') return null;
    if (rule.event === 'person_enter' || rule.event === 'person_leave') {
        const uart = Number(rule.uart);
        const node = nodes.filter((n) => n && String(n.uart) === String(uart))[0];
        if (!node) return null;
        if (rule.event === 'person_enter') {
            return normalizeLeaf({ uart, cap: 1, arg: 1, cmp: 'eq', value: 1 }, nodes, 'rule[' + ruleIndex + '].event');
        }
        return normalizeLeaf({ uart, cap: 1, arg: 1, cmp: 'eq', value: 0 }, nodes, 'rule[' + ruleIndex + '].event');
    }
    return null;
}

function normalizeRule(rule, index, nodes) {
    requireObject(rule, 'rule[' + index + ']');
    const source = rule.source === 'tick' ? 'tick' : 'sensor';
    let uart = null;
    if (source === 'sensor') {
        uart = Number(rule.uart);
        const src = nodes.filter((n) => n && String(n.uart) === String(uart))[0];
        if (!src) throw new CompileError('RULE_SOURCE_MISSING', 'rule[' + index + '] 的触发通道不存在', { uart: rule.uart });
        if (!rule.event || typeof rule.event !== 'string') throw new CompileError('RULE_EVENT_MISSING', 'rule[' + index + '] 缺少触发事件');
    } else if (rule.event && rule.event !== 'tick') {
        throw new CompileError('RULE_EVENT_INVALID', 'rule[' + index + '] 的 tick 触发事件必须为 tick');
    }
    const thens = Array.isArray(rule.then) ? rule.then : [];
    if (thens.length !== 1) throw new CompileError('UNSUPPORTED_ACTION_COUNT', '每个规则需要且只能 1 个动作', { count: thens.length });
    const action = requireObject(thens[0], 'rule[' + index + '].then[0]');
    if (action.target !== BUILTIN_RGB_TARGET || action.action !== 'led.set') {
        throw new CompileError('UNSUPPORTED_TARGET', '本版规则动作目标必须是内置板载 RGB（led.set）', { target: action.target, action: action.action });
    }
    const args = (action.args && typeof action.args === 'object') ? action.args : {};
    const on = args.on !== false;
    const color = typeof args.color === 'string' && args.color ? args.color : 'red';
    if (on && !LED_COLORS[color]) throw new CompileError('INVALID_LED_COLOR', '不支持的颜色：' + color, { color });
    const eventExpr = eventPredicate({ source, uart, event: rule.event }, nodes, index);
    const userExpr = exprFromCondition(rule.condition, nodes, 'rule[' + index + '].condition');
    let expr = eventExpr && userExpr ? { kind: 'and', children: [eventExpr, userExpr] } : (eventExpr || userExpr);
    return {
        id: rule.id,
        source, uart, event: source === 'tick' ? 'tick' : rule.event,
        expr, on, color,
        rgb565: on ? LED_COLORS[color].rgb565 : 0,
    };
}

function validateProject(project, options = {}) {
    requireObject(project, 'project');
    if (project.format !== 'aipi-workbench-project') throw new CompileError('PROJECT_FORMAT_UNSUPPORTED', '不是 aipi-workbench-project 工程');
    const nodes = Array.isArray(project.nodes) ? project.nodes : [];
    const rules = project.logic && Array.isArray(project.logic.rules) ? project.logic.rules : [];
    if (!rules.length) throw new CompileError('PROJECT_RULES_MISSING', '工程至少需要 1 条“传感器/周期 → 板载 RGB”规则');
    if (rules.length > MAX_RULES) throw new CompileError('UNSUPPORTED_RULE_COUNT', '最多支持 ' + MAX_RULES + ' 条规则', { count: rules.length });
    const offline = project.offline && typeof project.offline === 'object' ? project.offline : {};
    const periodMs = options.periodMs !== undefined ? options.periodMs : offline.periodMs;
    requireInt(periodMs === undefined ? DEFAULT_PERIOD_MS : periodMs, 1, 600000, 'periodMs');
    const normalized = rules.map((r, i) => normalizeRule(r, i, nodes));
    return { rules: normalized, period_ms: periodMs === undefined ? DEFAULT_PERIOD_MS : periodMs, nodes };
}

function requireInt(value, min, max, label) {
    if (!Number.isInteger(value) || value < min || value > max) {
        throw new CompileError('INVALID_VALUE', label + ' 必须是 ' + min + '..' + max + ' 的整数', { value });
    }
    return value;
}

function compileRgbRules(project, options = {}) {
    const { rules, period_ms: periodMs } = validateProject(project, options);
    const caps = [
        [0, 21, 'led.fill'],
        [0, 20, 'led.power'],
    ];
    const capIndex = new Map();
    const capKey = (pid, cid) => pid + ':' + cid;
    capIndex.set(capKey(0, 21), 0);
    capIndex.set(capKey(0, 20), 1);
    function sensorCap(pid, cid, uart) {
        const key = capKey(pid, cid);
        if (capIndex.has(key)) return capIndex.get(key);
        const name = (pid === 2 && cid === 1) ? 'aht20.temp' : (pid === 4 && cid === 1 ? 'rd03.radar' : ('sensor' + uart + '_' + pid + '_' + cid));
        const idx = caps.length;
        caps.push([pid, cid, name.slice(0, 23)]);
        capIndex.set(key, idx);
        return idx;
    }

    const code = [];
    const labels = new Map();
    const pending = [];
    let uid = 0;
    const emit = (op, a = 0, arg = 0) => { code.push([op, a, arg]); return code.length - 1; };
    const mark = (name) => { labels.set(name, code.length); };
    const jump = (op, name) => { const idx = emit(op, 0, 0); pending.push({ idx, name }); };
    const newLabel = (prefix) => prefix + '_' + (++uid);
    const emitCmp = (mode) => { emit(9, 0, mode); };
    const emitNot = () => { emit(1, 0, 0); emitCmp(0); };
    function emitLeaf(leaf) {
        const idx = sensorCap(leaf.pluginId, leaf.cap, leaf.uart);
        if (leaf.arg === 0) emit(2, idx, 0);        // READ（in=0）
        else { emit(1, 0, leaf.arg); emit(3, idx, 0); } // LOAD arg; COMPUTE（in=arg）
        emit(1, 0, leaf.value);
        emitCmp(leaf.cmp);
        if (leaf.not) emitNot();
    }
    function emitBool(expr) {
        if (expr.kind === 'leaf') { emitLeaf(expr); return; }
        if (expr.kind === 'not') { emitBool(expr.child); emitNot(); return; }
        if (expr.kind === 'and') {
            const lFalse = newLabel('and_false');
            const lEnd = newLabel('and_end');
            emitBool(expr.children[0]);
            jump(8, lFalse);
            emitBool(expr.children[1]);
            jump(7, lEnd);
            mark(lFalse);
            emit(1, 0, 0);
            mark(lEnd);
            return;
        }
        if (expr.kind === 'or') {
            const lTry = newLabel('or_try');
            const lEnd = newLabel('or_end');
            emitBool(expr.children[0]);
            jump(8, lTry);
            emit(1, 0, 1);
            jump(7, lEnd);
            mark(lTry);
            emitBool(expr.children[1]);
            mark(lEnd);
            return;
        }
        throw new CompileError('CONDITION_INVALID', '未知条件节点');
    }

    // VAR0=matched, VAR1=rgb565, VAR2=on
    emit(1, 0, 0); emit(5, 0, 0);
    emit(1, 0, 0); emit(5, 1, 0);
    emit(1, 0, 0); emit(5, 2, 0);
    rules.forEach((rule) => {
        const lSkip = newLabel('rule_skip');
        if (rule.expr) {
            emitBool(rule.expr);
            jump(8, lSkip);
        }
        emit(1, 0, toInt16(rule.rgb565)); emit(5, 1, 0);
        emit(1, 0, rule.on ? 1 : 0); emit(5, 2, 0);
        emit(1, 0, 1); emit(5, 0, 0);
        if (rule.expr) mark(lSkip);
    });
    const lEnd = newLabel('end');
    emit(6, 0, 0);        // LOADVAR 0
    jump(8, lEnd);        // no rule matched
    emit(6, 1, 0); emit(4, 0, 0);  // LOADVAR 1; CALL led.fill
    emit(6, 2, 0); emit(4, 1, 0);  // LOADVAR 2; CALL led.power
    mark(lEnd);
    emit(0, 0, 0);
    for (const p of pending) {
        if (!labels.has(p.name)) throw new CompileError('JUMP_PATCH_FAILED', '内部跳转标签缺失：' + p.name);
        code[p.idx][2] = labels.get(p.name);
    }
    const program = { version: 2, code, caps };
    const bytes = encodeRunfile(program);
    const sidecar = {
        format: 'aipi-rgb-rules-compile-result',
        version: 1,
        compiler: COMPILER_VERSION,
        period_ms: periodMs,
        rule_count: rules.length,
        rules: rules.map((r) => ({ id: r.id, source: r.source, uart: r.uart, event: r.event, on: r.on, color: r.color })),
        caps: caps.map(([plugin_id, cap_id, name]) => ({ plugin_id, cap_id, name })),
        byte_length: bytes.length,
        file_crc32: crc32(bytes),
        sha256: sha256(bytes),
    };
    return { bytes, program, sidecar };
}

module.exports = {
    COMPILER_VERSION,
    BUILTIN_RGB_TARGET,
    CMP_MODES,
    MAX_RULES,
    compileRgbRules,
    validateProject,
};

'use strict';

/**
 * 通用「任意传感器/周期触发 → 任意执行器」规则编译器。
 *
 * 规则位于 project.logic.rules（按数组顺序逐条评估；所有命中的动作依次执行，
 * 同一执行器后写覆盖先写，不同执行器同时生效）：
 *   {
 *     id, source:'sensor'|'tick', uart, event,
 *     condition?: { anyOf:[ { allOf:[ {uart,cap,arg,cmp,value,not?} ] } ] }
 *                 或 {op:'and'|'or'|'not', children:[...]},
 *     then:[
 *       { target:'builtin:onboard-rgb', action:'led.set', args:{on,color} }
 *       | { uart: 2, action:'light.set', args:{on:true} }   // 画布上的外接执行器节点
 *     ]
 *   }
 *
 * 条件用 CMP + JZT/JMP 组合（AND/OR/NOT 短路），不新增 VM 操作码；
 * 非 0 arg 字段用 LOAD arg + COMPUTE 读取（VM COMPUTE 会把能力返回值压栈）。
 * 动作目标可以是内置板载 RGB，也可以是已登记执行器能力绑定的画布节点；
 * 多条规则按列表顺序逐条评估：所有命中的动作都会依次执行；同一执行器的后执行覆盖先执行，
 * 不同执行器互不覆盖（例如继电器 + 板载 RGB 会同时动作）。
 */

const { CompileError, encodeRunfile, sha256, crc32 } = require('./axk-runfile.cjs');
const { LED_COLORS } = require('./compile-led.cjs');

const COMPILER_VERSION = 'rules/4';
const MAX_RULES = 8;
const DEFAULT_PERIOD_MS = 1000;
const BUILTIN_RGB_TARGET = 'builtin:onboard-rgb';
const CMP_MODES = Object.freeze({ eq: 0, ne: 1, lt: 2, le: 3, gt: 4, ge: 5 });
const KNOWN_PLUGIN_IDS = Object.freeze({ 'axk-temp': 2, 'axk-radar': 4 });

/**
 * 外接执行器 → DDCP 动作能力绑定。
 *
 * 只有登记了明确 (plugin_id, cap_id, 入参编码) 的执行器才编译成可执行 CALL；
 * 未登记的执行器仍可保存/编辑规则，但编译时明确报 ACTION_CAPABILITY_UNMAPPED，
 * 不编造协议。当前已确认：aipi-relay（plugin_id=3）cap 3.1 on/off，value=0/1；
 * 节点带 ddcpPluginId 时优先用节点的实际插件号。
 */
const ACTION_BINDINGS = Object.freeze({
    'axk-light': Object.freeze({
        action: 'light.set',
        label: '开关灯 / 继电器',
        pluginId: 3,
        capId: 1,
        capName: 'relay.onoff',
        encode: (args) => (args && args.on === false ? 0 : 1),
    }),
});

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

/** 规则动作 → 统一的动作描述（内置 RGB 或外接执行器 CALL）。 */
function normalizeAction(rawAction, nodes, index) {
    const action = requireObject(rawAction, 'rule[' + index + '].then[0]');
    const args = (action.args && typeof action.args === 'object' && !Array.isArray(action.args)) ? action.args : {};

    if (action.target === BUILTIN_RGB_TARGET) {
        if (action.action !== 'led.set') {
            throw new CompileError('UNSUPPORTED_ACTION', '内置 RGB 动作只支持 led.set', { action: action.action });
        }
        const on = args.on !== false;
        const color = typeof args.color === 'string' && args.color ? args.color : 'red';
        if (on && !LED_COLORS[color]) throw new CompileError('INVALID_LED_COLOR', '不支持的颜色：' + color, { color });
        return {
            kind: 'rgb',
            target: BUILTIN_RGB_TARGET,
            action: 'led.set',
            args: { on, color },
            on,
            color,
            rgb565: on ? LED_COLORS[color].rgb565 : 0,
        };
    }

    if (action.target) {
        throw new CompileError('UNSUPPORTED_TARGET', '不支持的规则动作目标：' + action.target, { target: action.target });
    }

    const uart = Number(action.uart);
    if (!Number.isInteger(uart) || uart < 1 || uart > 6) {
        throw new CompileError('ACTION_TARGET_MISSING', 'rule[' + index + '] 的动作缺少有效的执行器通道（uart）', { uart: action.uart });
    }
    const node = nodes.filter((n) => n && String(n.uart) === String(uart))[0];
    if (!node) {
        throw new CompileError('ACTION_TARGET_MISSING', 'rule[' + index + '] 的动作目标通道不存在', { uart });
    }
    const binding = ACTION_BINDINGS[node.pluginId];
    if (!binding) {
        throw new CompileError('ACTION_CAPABILITY_UNMAPPED',
            '执行器尚未绑定 DDCP 动作能力：' + (node.pluginId || 'unknown') + '（规则可保存，暂无法编译为可执行 .run）',
            { uart, pluginId: node.pluginId, action: action.action });
    }
    if (action.action !== binding.action) {
        throw new CompileError('UNSUPPORTED_ACTION',
            '执行器 ' + node.pluginId + ' 只支持动作 ' + binding.action,
            { action: action.action, expected: binding.action });
    }
    const value = binding.encode(args);
    if (!Number.isInteger(value) || value < -32768 || value > 32767) {
        throw new CompileError('ACTION_VALUE_INVALID', '执行器动作值必须是 int16', { value });
    }
    const nodePluginId = Number(node.ddcpPluginId);
    const pluginId = (Number.isInteger(nodePluginId) && nodePluginId > 0 && nodePluginId < 256)
        ? nodePluginId : binding.pluginId;
    return {
        kind: 'cap',
        target: 'UART' + uart,
        uart,
        nodePluginId: node.pluginId,
        action: binding.action,
        args,
        pluginId,
        capId: binding.capId,
        capName: binding.capName,
        value,
    };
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
    const action = normalizeAction(thens[0], nodes, index);
    const eventExpr = eventPredicate({ source, uart, event: rule.event }, nodes, index);
    const userExpr = exprFromCondition(rule.condition, nodes, 'rule[' + index + '].condition');
    const expr = eventExpr && userExpr ? { kind: 'and', children: [eventExpr, userExpr] } : (eventExpr || userExpr);
    return {
        id: rule.id,
        source,
        uart,
        event: source === 'tick' ? 'tick' : rule.event,
        expr,
        action,
    };
}

function validateProject(project, options = {}) {
    requireObject(project, 'project');
    if (project.format !== 'aipi-workbench-project') throw new CompileError('PROJECT_FORMAT_UNSUPPORTED', '不是 aipi-workbench-project 工程');
    const nodes = Array.isArray(project.nodes) ? project.nodes : [];
    const rules = project.logic && Array.isArray(project.logic.rules) ? project.logic.rules : [];
    if (!rules.length) throw new CompileError('PROJECT_RULES_MISSING', '工程至少需要 1 条“触发源 → 执行器”规则');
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
    const caps = [];
    const capIndex = new Map();
    // AXK-RUN v3：caps = [plugin_id, cap_id, name, channel]；channel 0=本地/未指定，1..6=CH1..CH6，7=Power。
    const capKey = (pid, cid, channel) => pid + ':' + cid + ':' + channel;
    function ensureCap(pid, cid, name, channel) {
        const ch = Number.isInteger(Number(channel)) && Number(channel) >= 0 && Number(channel) <= 7 ? Number(channel) : 0;
        const key = capKey(pid, cid, ch);
        if (capIndex.has(key)) return capIndex.get(key);
        const idx = caps.length;
        caps.push([pid, cid, String(name || ('cap' + pid + '_' + cid)).slice(0, 23), ch]);
        capIndex.set(key, idx);
        return idx;
    }
    function sensorCap(pid, cid, uart) {
        const name = (pid === 2 && cid === 1) ? 'aht20.temp' : (pid === 4 && cid === 1 ? 'rd03.radar' : ('sensor' + uart + '_' + pid + '_' + cid));
        return ensureCap(pid, cid, name, Number(uart) || 0);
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
            if (!Array.isArray(expr.children) || !expr.children.length) {
                throw new CompileError('CONDITION_INVALID', 'AND 条件缺少子条件');
            }
            if (expr.children.length === 1) { emitBool(expr.children[0]); return; }
            const lFalse = newLabel('and_false');
            const lEnd = newLabel('and_end');
            emitBool(expr.children[0]);
            for (let i = 1; i < expr.children.length; i += 1) {
                jump(8, lFalse);
                emitBool(expr.children[i]);
            }
            jump(7, lEnd);
            mark(lFalse);
            emit(1, 0, 0);
            mark(lEnd);
            return;
        }
        if (expr.kind === 'or') {
            if (!Array.isArray(expr.children) || !expr.children.length) {
                throw new CompileError('CONDITION_INVALID', 'OR 条件缺少子条件');
            }
            const lEnd = newLabel('or_end');
            emitBool(expr.children[0]);
            for (let i = 1; i < expr.children.length; i += 1) {
                const lTry = newLabel('or_try');
                jump(8, lTry);
                emit(1, 0, 1);
                jump(7, lEnd);
                mark(lTry);
                emitBool(expr.children[i]);
            }
            mark(lEnd);
            return;
        }
        throw new CompileError('CONDITION_INVALID', '未知条件节点');
    }

    // 逐条评估：命中的规则立即执行动作；同一执行器后执行覆盖先执行，不同执行器同时生效。
    rules.forEach((rule) => {
        const lSkip = newLabel('rule_skip');
        if (rule.expr) {
            emitBool(rule.expr);
            jump(8, lSkip);             // 条件不满足 → 跳过本规则动作
        }
        const action = rule.action;
        if (action.kind === 'rgb') {
            const fillIdx = ensureCap(0, 21, 'led.fill', 0);
            const powerIdx = ensureCap(0, 20, 'led.power', 0);
            emit(1, 0, toInt16(action.rgb565)); emit(4, fillIdx, 0);   // CALL led.fill
            emit(1, 0, action.on ? 1 : 0); emit(4, powerIdx, 0);       // CALL led.power
        } else {
            const actIdx = ensureCap(action.pluginId, action.capId, action.capName, action.uart);
            emit(1, 0, toInt16(action.value)); emit(4, actIdx, 0);     // CALL executor cap
        }
        if (rule.expr) mark(lSkip);
    });
    emit(0, 0, 0);
    for (const p of pending) {
        if (!labels.has(p.name)) throw new CompileError('JUMP_PATCH_FAILED', '内部跳转标签缺失：' + p.name);
        code[p.idx][2] = labels.get(p.name);
    }
    const program = { version: 3, code, caps };
    const bytes = encodeRunfile(program);
    const sidecar = {
        format: 'aipi-rules-compile-result',
        version: 1,
        compiler: COMPILER_VERSION,
        runfile_version: 3,
        execute_mode: 'all-matching-in-order',
        period_ms: periodMs,
        rule_count: rules.length,
        rules: rules.map((r) => ({
            id: r.id,
            source: r.source,
            uart: r.uart,
            event: r.event,
            action: r.action.kind === 'rgb'
                ? {
                    target: BUILTIN_RGB_TARGET, action: 'led.set', args: r.action.args,
                    on: r.action.on, color: r.action.color,
                }
                : {
                    target: r.action.target, uart: r.action.uart, action: r.action.action,
                    args: r.action.args, plugin_id: r.action.pluginId, cap_id: r.action.capId,
                    value: r.action.value,
                },
        })),
        caps: caps.map(([plugin_id, cap_id, name, channel]) => ({ plugin_id, cap_id, name, channel })),
        byte_length: bytes.length,
        file_crc32: crc32(bytes),
        sha256: sha256(bytes),
    };
    return { bytes, program, sidecar };
}

module.exports = {
    COMPILER_VERSION,
    BUILTIN_RGB_TARGET,
    ACTION_BINDINGS,
    CMP_MODES,
    MAX_RULES,
    compileRgbRules,
    compileRules: compileRgbRules,
    validateProject,
};

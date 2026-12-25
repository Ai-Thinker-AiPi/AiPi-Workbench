'use strict';

/**
 * Workbench-side W1 compiler bridge: .aipi project (+ optional explicit W1 plan) -> AXK-RUN v2 .run.
 *
 * W1 only supports the AHT20 temperature -> local COMPUTE gt30 -> Power CH1 scenario.
 * To keep the first Workbench integration usable without a new rule-threshold UI, a
 * project containing the known 'axk-temp' + 'axk-light' nodes can derive the W1 plan:
 *   sensor = (2,1,"aht20.temp"), compute = (0,16,"gt30"), action = (1,1,"power.ch1")
 * Threshold/period can be overridden via options.{thresholdRaw, periodMs}; an explicit
 * plan still wins and is validated by the compiler.
 */
const { compileProject, CompileError } = require('./compiler/compile-project.cjs');
const { compileLedProject, buildLedPlan, LED_COLORS } = require('./compiler/compile-led.cjs');
const { compileTempLedProject, buildTempLedPlan } = require('./compiler/compile-temp-led.cjs');
const { compileRgbRules, BUILTIN_RGB_TARGET } = require('./compiler/compile-rgb-rules.cjs');

const W1_DEFAULTS = Object.freeze({
    thresholdRaw: 3000,
    periodMs: 1000,
    sensor: Object.freeze({ plugin_id: 2, cap_id: 1, name: 'aht20.temp' }),
    compute: Object.freeze({ plugin_id: 0, cap_id: 16, name: 'gt30' }),
    action: Object.freeze({ plugin_id: 1, cap_id: 1, name: 'power.ch1' }),
});

const SENSOR_NODE_IDS = new Set(['axk-temp']);
const ACTION_NODE_IDS = new Set(['axk-light']);

function fail(code, message, detail) {
    return { ok: false, error: { code, message, ...(detail === undefined ? {} : { detail }) } };
}

/**
 * Derive the W1 plan from a .aipi project (first/only rule, known node plugin IDs).
 * Returns a plain plan object; caller gets compiler diagnostics for rule/shape errors.
 */
function buildW1Plan(project, options = {}) {
    if (!project || typeof project !== 'object' || Array.isArray(project)) {
        throw new CompileError('INVALID_INPUT', 'project 必须是对象');
    }
    const rules = project.logic && Array.isArray(project.logic.rules) ? project.logic.rules : [];
    if (rules.length !== 1) {
        throw new CompileError('UNSUPPORTED_RULE_COUNT', 'W1 派生计划要求恰好 1 条规则', { count: rules.length });
    }
    const rule = rules[0] || {};
    const thens = Array.isArray(rule.then) ? rule.then : [];
    if (thens.length !== 1) {
        throw new CompileError('UNSUPPORTED_ACTION_COUNT', 'W1 派生计划要求恰好 1 个动作', { count: thens.length });
    }
    const nodes = Array.isArray(project.nodes) ? project.nodes : [];
    const byUart = (uart) => nodes.find((n) => n && n.uart === uart);
    const sensorNode = byUart(rule.uart);
    const actionNode = byUart(thens[0].uart);
    if (!sensorNode || !SENSOR_NODE_IDS.has(sensorNode.pluginId)) {
        throw new CompileError('W1_CAPABILITY_UNMAPPED', 'W1 派生计划只支持 AHT20 温度节点（axk-temp）作为触发源',
            { pluginId: sensorNode ? sensorNode.pluginId : null });
    }
    if (!actionNode || !ACTION_NODE_IDS.has(actionNode.pluginId)) {
        throw new CompileError('W1_CAPABILITY_UNMAPPED', 'W1 派生计划只支持 Power 灯/继电器节点（axk-light）作为动作目标',
            { pluginId: actionNode ? actionNode.pluginId : null });
    }
    // 工程可选持久化 offline 参数（UI 输入）；显式 options 优先级最高。
    const saved = project.offline && typeof project.offline === 'object' ? project.offline : {};
    const thresholdRaw = options.thresholdRaw !== undefined ? options.thresholdRaw
        : (saved.thresholdRaw !== undefined ? saved.thresholdRaw : W1_DEFAULTS.thresholdRaw);
    const periodMs = options.periodMs !== undefined ? options.periodMs
        : (saved.periodMs !== undefined ? saved.periodMs : W1_DEFAULTS.periodMs);
    return {
        rule_id: rule.id,
        period_ms: periodMs,
        sensor: { ...W1_DEFAULTS.sensor },
        compare: {
            operator: 'gt',
            threshold_raw: thresholdRaw,
            compute: { ...W1_DEFAULTS.compute },
        },
        action: { ...W1_DEFAULTS.action, value: 1 },
    };
}

/**
 * Compile a project to .run for W1. Synchronous; safe to call from Electron IPC.
 *
 * @param {{project: object, plan?: object, thresholdRaw?: number, periodMs?: number}} payload
 * @returns {{ok: true, plan: object, run: {hex, base64, length, crc32, sha256, sidecar}}
 *          | {ok: false, error: {code: string, message: string, detail?: any}}}
 */
function compileOffline(payload) {
    const p = payload && typeof payload === 'object' ? payload : {};
    try {
        const project = p.project;
        const nodes = project && Array.isArray(project.nodes) ? project.nodes : [];
        const rules = project && project.logic && Array.isArray(project.logic.rules) ? project.logic.rules : [];
        // 新版：任意传感器/周期 → 任意执行器（condition 表达式/多规则/内置 RGB 或外接执行器）；
        // 优先于旧 LED/W1 编译器。新规则带 source 字段，旧夹具没有 source 仍走原 legacy 分支。
        const usesGenericRules = rules.some((r) => r && (r.source === 'sensor' || r.source === 'tick'
            || (Array.isArray(r.then) && r.then.some((t) => t && t.target === BUILTIN_RGB_TARGET))));
        if (usesGenericRules) {
            const result = compileRgbRules(project, { periodMs: p.periodMs });
            const bytes = result.bytes;
            return {
                ok: true,
                plan: { mode: 'rules', period_ms: result.sidecar.period_ms, rule_count: result.sidecar.rules.length },
                run: {
                    hex: bytes.toString('hex').toUpperCase(),
                    base64: bytes.toString('base64'),
                    length: bytes.length,
                    crc32: result.sidecar.file_crc32,
                    sha256: result.sidecar.sha256,
                    runfileVersion: result.program && result.program.version ? result.program.version : 2,
                    sidecar: result.sidecar,
                },
            };
        }
        const ledNode = nodes.some((n) => n && n.pluginId === 'axk-ws2812');
        // 编译模式由“规则动作的目标/动作”决定，而不是画布上有没有 LED 节点：
        // W1 工程里多插一个板载 RGB 节点，不应把 W1 规则劫持到 LED 编译器。
        const ruleTargetsLed = rules.some((r) => r && Array.isArray(r.then) && r.then.some((t) => {
            const target = nodes.filter((n) => n && String(n.uart) === String(t.uart))[0];
            return t.action === 'led.set' || (target && target.pluginId === 'axk-ws2812');
        }));
        // 温控 RGB：1 条 temp_change → led.set（axk-temp → axk-ws2812），走 AHT20 温度 + CMP 编译器。
        const tempLedRule = rules.length === 1 && !!(rules[0] && Array.isArray(rules[0].then) && rules[0].then.length === 1 &&
            (() => {
                const r = rules[0];
                const t = r.then[0];
                const dst = nodes.filter((n) => n && String(n.uart) === String(t.uart))[0];
                return dst && dst.pluginId === 'axk-ws2812' && t.action === 'led.set' && r.event === 'temp_change';
            })());
        const ledExplicit = !!(p.plan && p.plan.mode === 'onboard-led');
        const tempExplicit = !!(p.plan && p.plan.mode === 'temp-led');
        if (tempExplicit || (!ledExplicit && !(p.plan && typeof p.plan === 'object') && tempLedRule)) {
            const plan = tempExplicit ? p.plan : buildTempLedPlan(project, {
                thresholdRaw: p.thresholdRaw, periodMs: p.periodMs, lowColor: p.lowColor,
            });
            const result = compileTempLedProject(project, plan);
            const bytes = result.bytes;
            return {
                ok: true,
                plan,
                run: {
                    hex: bytes.toString('hex').toUpperCase(),
                    base64: bytes.toString('base64'),
                    length: bytes.length,
                    crc32: result.sidecar.file_crc32,
                    sha256: result.sidecar.sha256,
                    runfileVersion: result.program && result.program.version ? result.program.version : 2,
                    sidecar: result.sidecar,
                },
            };
        }
        const w1Explicit = !!(p.plan && typeof p.plan === 'object' && p.plan.mode !== 'onboard-led');
        const ledMode = ledExplicit || (!w1Explicit && (ruleTargetsLed || (rules.length === 0 && ledNode)));
        if (ledMode) {
            const plan = ledExplicit ? p.plan : buildLedPlan(project, { periodMs: p.periodMs });
            const result = compileLedProject(project, plan);
            const bytes = result.bytes;
            return {
                ok: true,
                plan,
                run: {
                    hex: bytes.toString('hex').toUpperCase(),
                    base64: bytes.toString('base64'),
                    length: bytes.length,
                    crc32: result.sidecar.file_crc32,
                    sha256: result.sidecar.sha256,
                    runfileVersion: result.program && result.program.version ? result.program.version : 2,
                    sidecar: result.sidecar,
                },
            };
        }
        const plan = p.plan && typeof p.plan === 'object'
            ? p.plan
            : buildW1Plan(project, { thresholdRaw: p.thresholdRaw, periodMs: p.periodMs });
        const result = compileProject(project, plan);
        const bytes = result.bytes;
        return {
            ok: true,
            plan,
            run: {
                hex: bytes.toString('hex').toUpperCase(),
                base64: bytes.toString('base64'),
                length: bytes.length,
                crc32: result.sidecar.file_crc32,
                sha256: result.sidecar.sha256,
                sidecar: result.sidecar,
            },
        };
    } catch (error) {
        if (error instanceof CompileError) {
            return fail(error.code, error.message, error.detail);
        }
        return fail('INTERNAL', String((error && error.message) || error));
    }
}

module.exports = { compileOffline, buildW1Plan, buildLedPlan, buildTempLedPlan, LED_COLORS, W1_DEFAULTS };

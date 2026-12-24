'use strict';

/**
 * 板载 WS2812 本地能力编译器（P0）：工程规则 → AXK-RUN v2 .run。
 *
 * 语义：
 *   周期触发 → 板载 RGB 灯（on/color）→ led.fill(RGB565) → led.power(1) → HALT
 * 关灯：
 *   周期触发 → 板载 RGB 灯（on=false）→ led.power(0) → HALT
 *
 * 仅使用官方固件 core-test 的本地能力（plugin 0: led.power=20, led.fill=21）；
 * 不是 DDCP，也不涉及 AHT20/Power/通用比较。
 */
const { CompileError, encodeRunfile, sha256, crc32 } = require('./axk-runfile.cjs');

const COMPILER_VERSION = 'onboard-led/1';
const LED_COLORS = Object.freeze({
    red: { rgb565: 0xF800, label: '红' },
    green: { rgb565: 0x07E0, label: '绿' },
    blue: { rgb565: 0x001F, label: '蓝' },
    white: { rgb565: 0xFFFF, label: '白' },
    yellow: { rgb565: 0xFFE0, label: '黄' },
    cyan: { rgb565: 0x07FF, label: '青' },
    magenta: { rgb565: 0xF81F, label: '紫' },
});

function requireObject(value, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new CompileError('INVALID_INPUT', label + ' 必须是对象');
    }
    return value;
}

function toInt16(value) {
    const v = value & 0xffff;
    return v > 0x7fff ? v - 0x10000 : v;
}

/**
 * 从工程规则派生板载灯编译计划。UI 的规则模型仍是 event → action：
 * 板载 RGB 节点提供 tick 事件（周期触发）与 led.set 动作；这里只接受这个本地语义。
 */
function buildLedPlan(project, options = {}) {
    requireObject(project, 'project');
    if (project.format !== 'aipi-workbench-project') {
        throw new CompileError('PROJECT_FORMAT_UNSUPPORTED', '不是 aipi-workbench-project 工程');
    }
    if (project.version !== 1) {
        throw new CompileError('PROJECT_VERSION_UNSUPPORTED', '只支持 .aipi version 1');
    }
    if (!Array.isArray(project.nodes) || project.nodes.length === 0) {
        throw new CompileError('PROJECT_NODES_MISSING', '工程缺少 nodes');
    }
    const rules = project.logic && Array.isArray(project.logic.rules) ? project.logic.rules : [];
    if (!rules.length) {
        throw new CompileError('PROJECT_RULES_MISSING', '工程缺少 logic.rules；请先把规则固化为可编辑规则');
    }
    if (rules.length !== 1) {
        throw new CompileError('UNSUPPORTED_RULE_COUNT', '板载 RGB 演示只支持 1 条规则', { count: rules.length });
    }
    const rule = requireObject(rules[0], 'rule');
    if (!Array.isArray(rule.then) || rule.then.length !== 1) {
        throw new CompileError('UNSUPPORTED_ACTION_COUNT', '板载 RGB 规则只支持 1 个动作');
    }
    const then = requireObject(rule.then[0], 'rule.then[0]');
    const target = project.nodes.filter((n) => n && n.uart === then.uart)[0];
    if (!target || target.pluginId !== 'axk-ws2812') {
        throw new CompileError('LED_TARGET_REQUIRED', '规则动作必须指向“板载 RGB 灯”节点（axk-ws2812）',
            { action: then.action, uart: then.uart });
    }
    if (then.action !== 'led.set') {
        throw new CompileError('UNSUPPORTED_ACTION', '板载 RGB 规则只支持 led.set 动作', { action: then.action });
    }
    if (rule.event !== 'tick' || String(rule.uart) !== String(then.uart)) {
        throw new CompileError('UNSUPPORTED_TRIGGER', '板载 RGB 演示只支持“板载 RGB 灯 · 周期触发（tick）→ 设置板载灯”');
    }
    const args = (then.args && typeof then.args === 'object' && !Array.isArray(then.args)) ? then.args : {};
    if (args.on !== undefined && typeof args.on !== 'boolean') {
        throw new CompileError('INVALID_VALUE', 'rule.then[0].args.on 必须是布尔值');
    }
    const on = args.on !== false;
    const color = typeof args.color === 'string' && args.color ? args.color : 'red';
    if (!LED_COLORS[color]) {
        throw new CompileError('INVALID_LED_COLOR', '不支持的 LED 颜色：' + color,
            { color, allowed: Object.keys(LED_COLORS) });
    }
    const offline = project.offline && typeof project.offline === 'object' ? project.offline : {};
    const chosenPeriod = options.periodMs !== undefined ? options.periodMs : offline.periodMs;
    const periodMs = chosenPeriod === undefined ? 1000 : chosenPeriod;
    if (!Number.isInteger(periodMs) || periodMs < 1 || periodMs > 600000) {
        throw new CompileError('INVALID_VALUE', 'periodMs 必须是 1..600000 的整数', { value: periodMs });
    }
    return {
        mode: 'onboard-led',
        rule_id: rule.id,
        period_ms: periodMs,
        action: {
            on,
            color,
            rgb565: on ? LED_COLORS[color].rgb565 : 0,
        },
    };
}

function compileLedProject(project, plan) {
    requireObject(project, 'project');
    requireObject(plan, 'plan');
    if (plan.mode !== 'onboard-led') {
        throw new CompileError('INVALID_INPUT', 'plan.mode 必须是 onboard-led');
    }
    const action = requireObject(plan.action, 'plan.action');
    if (!Number.isInteger(plan.period_ms) || plan.period_ms < 1 || plan.period_ms > 600000) {
        throw new CompileError('INVALID_VALUE', 'plan.period_ms 必须是 1..600000 的整数');
    }
    const on = action.on !== false;
    const color = action.color || 'red';
    if (!LED_COLORS[color]) {
        throw new CompileError('INVALID_LED_COLOR', '不支持的 LED 颜色：' + color);
    }
    const rgb565 = on ? LED_COLORS[color].rgb565 : 0;
    const program = on
        ? {
            version: 2,
            code: [
                [1, 0, toInt16(rgb565)],    // LOAD RGB565
                [4, 0, 0],                  // CALL led.fill
                [1, 0, 1],                  // LOAD 1
                [4, 1, 0],                  // CALL led.power
                [0, 0, 0],                  // HALT
            ],
            caps: [[0, 21, 'led.fill'], [0, 20, 'led.power']],
        }
        : {
            version: 2,
            code: [
                [1, 0, 0],                  // LOAD 0
                [4, 0, 0],                  // CALL led.power
                [0, 0, 0],                  // HALT
            ],
            caps: [[0, 20, 'led.power']],
        };
    const bytes = encodeRunfile(program);
    const sidecar = {
        format: 'aipi-onboard-led-compile-result',
        version: 1,
        compiler: COMPILER_VERSION,
        mode: 'onboard-led',
        rule_id: plan.rule_id,
        period_ms: plan.period_ms,
        action: { on, color, rgb565 },
        caps: program.caps.map(([plugin_id, cap_id, name]) => ({ plugin_id, cap_id, name })),
        byte_length: bytes.length,
        file_crc32: crc32(bytes),
        sha256: sha256(bytes),
    };
    return { bytes, program, sidecar };
}

module.exports = {
    COMPILER_VERSION,
    LED_COLORS,
    buildLedPlan,
    compileLedProject,
};

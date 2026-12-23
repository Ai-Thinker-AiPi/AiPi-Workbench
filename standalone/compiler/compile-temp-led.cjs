'use strict';

/**
 * AHT20 温度 → 板载 RGB 灯 的双态温控编译器（AXK-RUN v2，CMP 0x09）。
 *
 * 语义：
 *   READ aht20.temp（raw = 0.01°C）→ LOAD threshold_raw → CMP GT →
 *     高温：led.fill(高温色) + led.power(1)
 *     低温：led.fill(低温色) + led.power(1)；lowColor='off' 时只 led.power(0)
 *
 * 触发事件为 temp_change；阈值/低温色/周期沿用工程 offline 参数，
 * 高温色沿用规则的 led.set args.color。需要官方固件带 CMP（beta-v0.0.40+）
 * 且运行态把 AHT20 READ 路由到 CH DDCP。
 */

const { CompileError, encodeRunfile, sha256, crc32 } = require('./axk-runfile.cjs');
const { LED_COLORS } = require('./compile-led.cjs');

const COMPILER_VERSION = 'temp-led/1';
const DEFAULT_THRESHOLD_RAW = 3000;
const DEFAULT_PERIOD_MS = 1000;
const DEFAULT_HIGH_COLOR = 'red';
const DEFAULT_LOW_COLOR = 'blue';

function requireObject(value, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new CompileError('INVALID_INPUT', label + ' 必须是对象');
    }
    return value;
}

function requireInt(value, min, max, label) {
    if (!Number.isInteger(value) || value < min || value > max) {
        throw new CompileError('INVALID_VALUE', label + ' 必须是 ' + min + '..' + max + ' 的整数', { value });
    }
    return value;
}

function toInt16(value) {
    return ((value & 0xffff) >= 0x8000) ? (value & 0xffff) - 0x10000 : (value & 0xffff);
}

function colorOf(name, label) {
    if (name === 'off') return { on: false, color: 'off', rgb565: 0 };
    if (!LED_COLORS[name]) {
        throw new CompileError('INVALID_LED_COLOR', label + ' 不支持的颜色：' + name,
            { color: name, allowed: Object.keys(LED_COLORS).concat(['off']) });
    }
    return { on: true, color: name, rgb565: LED_COLORS[name].rgb565 };
}

/**
 * 从工程与 offline 参数派生温控计划。
 *
 * @param {object} project .aipi
 * @param {{thresholdRaw?: number, periodMs?: number, lowColor?: string}} options
 * @returns {object} plan（mode='temp-led'）
 */
function buildTempLedPlan(project, options = {}) {
    requireObject(project, 'project');
    const rules = project.logic && Array.isArray(project.logic.rules) ? project.logic.rules : [];
    if (rules.length !== 1) {
        throw new CompileError('UNSUPPORTED_RULE_COUNT', '温控 RGB 只支持恰好 1 条规则', { count: rules.length });
    }
    const rule = requireObject(rules[0], 'rule');
    if (!Array.isArray(rule.then) || rule.then.length !== 1) {
        throw new CompileError('UNSUPPORTED_ACTION_COUNT', '温控 RGB 只支持 1 条规则、1 个动作', { count: rule.then && rule.then.length });
    }
    const then = requireObject(rule.then[0], 'rule.then[0]');
    const nodes = Array.isArray(project.nodes) ? project.nodes : [];
    const byUart = (uart) => nodes.filter((n) => n && String(n.uart) === String(uart))[0];
    const sensorNode = byUart(rule.uart);
    const targetNode = byUart(then.uart);
    if (!sensorNode || sensorNode.pluginId !== 'axk-temp') {
        throw new CompileError('TEMP_LED_SENSOR_REQUIRED', '温控 RGB 的触发源必须是温湿度模块（axk-temp）',
            { pluginId: sensorNode ? sensorNode.pluginId : null });
    }
    if (!targetNode || targetNode.pluginId !== 'axk-ws2812') {
        throw new CompileError('TEMP_LED_TARGET_REQUIRED', '温控 RGB 的动作目标必须是板载 RGB 灯（axk-ws2812）',
            { pluginId: targetNode ? targetNode.pluginId : null });
    }
    if (then.action !== 'led.set') {
        throw new CompileError('UNSUPPORTED_ACTION', '温控 RGB 只支持 led.set 动作', { action: then.action });
    }
    if (rule.event !== 'temp_change') {
        throw new CompileError('UNSUPPORTED_TRIGGER', '温控 RGB 触发必须是温湿度模块的温度变化（temp_change）', { event: rule.event });
    }
    const args = (then.args && typeof then.args === 'object' && !Array.isArray(then.args)) ? then.args : {};
    const highOn = args.on !== false;
    const highColor = typeof args.color === 'string' && args.color ? args.color : DEFAULT_HIGH_COLOR;
    const high = highOn ? colorOf(highColor, '高温颜色') : { on: false, color: 'off', rgb565: 0 };
    const offline = (project.offline && typeof project.offline === 'object') ? project.offline : {};
    const thresholdRaw = options.thresholdRaw !== undefined ? options.thresholdRaw
        : (offline.thresholdRaw !== undefined ? offline.thresholdRaw : DEFAULT_THRESHOLD_RAW);
    requireInt(thresholdRaw, 0, 32767, 'thresholdRaw');
    const periodMs = options.periodMs !== undefined ? options.periodMs
        : (offline.periodMs !== undefined ? offline.periodMs : DEFAULT_PERIOD_MS);
    requireInt(periodMs, 1, 600000, 'periodMs');
    const lowColor = options.lowColor !== undefined ? options.lowColor
        : (offline.lowColor !== undefined ? offline.lowColor : DEFAULT_LOW_COLOR);
    if (typeof lowColor !== 'string') {
        throw new CompileError('INVALID_VALUE', 'lowColor 必须是颜色名或 off');
    }
    const low = (offline.lowOn === false) ? { on: false, color: 'off', rgb565: 0 } : colorOf(lowColor, '低温颜色');
    return {
        mode: 'temp-led',
        rule_id: rule.id,
        period_ms: periodMs,
        threshold_raw: thresholdRaw,
        sensor: { plugin_id: 2, cap_id: 1, name: 'aht20.temp' },
        high,
        low,
    };
}

function colorBlock(color) {
    // led.fill = cap index 1；led.power = cap index 2；值都是 int16（RGB565 按 uint16 位模式传）
    if (!color.on) {
        return [[1, 0, 0], [4, 2, 0]];
    }
    return [[1, 0, toInt16(color.rgb565)], [4, 1, 0], [1, 0, 1], [4, 2, 0]];
}

/**
 * @param {object} project .aipi
 * @param {object} plan buildTempLedPlan 的输出
 * @returns {{bytes: Buffer, program: object, sidecar: object}}
 */
function compileTempLedProject(project, plan) {
    requireObject(project, 'project');
    requireObject(plan, 'plan');
    if (plan.mode !== 'temp-led') {
        throw new CompileError('INVALID_INPUT', 'plan.mode 必须是 temp-led');
    }
    requireInt(plan.period_ms, 1, 600000, 'plan.period_ms');
    requireInt(plan.threshold_raw, 0, 32767, 'plan.threshold_raw');
    const high = requireObject(plan.high, 'plan.high');
    const low = requireObject(plan.low, 'plan.low');
    if ((high.on && !LED_COLORS[high.color]) || (low.on && !LED_COLORS[low.color])) {
        throw new CompileError('INVALID_LED_COLOR', '温控 RGB 颜色不合法');
    }
    const caps = [
        [2, 1, 'aht20.temp'],
        [0, 21, 'led.fill'],
        [0, 20, 'led.power'],
    ];
    const hot = colorBlock(high);
    const cold = colorBlock(low);
    const code = [
        [2, 0, 0],                   // READ aht20.temp（raw，0.01°C）
        [1, 0, plan.threshold_raw],  // LOAD threshold
        [9, 0, 4],                   // CMP GT：栈顶 = temp > threshold
        [8, 0, 0],                   // JZT cold（arg 下面回填）
        ...hot,
        [0, 0, 0],                   // HALT（高温分支）
    ];
    code[3][2] = code.length;        // 低温分支入口
    code.push(...cold, [0, 0, 0]);
    const program = { version: 2, code, caps };
    const bytes = encodeRunfile(program);
    const sidecar = {
        format: 'aipi-temp-led-compile-result',
        version: 1,
        compiler: COMPILER_VERSION,
        mode: 'temp-led',
        rule_id: plan.rule_id,
        period_ms: plan.period_ms,
        threshold_raw: plan.threshold_raw,
        high,
        low,
        caps: caps.map(([plugin_id, cap_id, name]) => ({ plugin_id, cap_id, name })),
        byte_length: bytes.length,
        file_crc32: crc32(bytes),
        sha256: sha256(bytes),
    };
    return { bytes, program, sidecar };
}

module.exports = {
    COMPILER_VERSION,
    DEFAULT_THRESHOLD_RAW,
    DEFAULT_LOW_COLOR,
    buildTempLedPlan,
    compileTempLedProject,
};

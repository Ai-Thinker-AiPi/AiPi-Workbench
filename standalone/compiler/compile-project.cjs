'use strict';

/**
 * W1 编译器（方案 A）：.aipi 工程 + 明确的能力/阈值部署计划 -> AXK-RUN v2 .run。
 *
 * 首期唯一支持的语义（2026-12-18 产品负责人接受）：
 *   AHT20 温度 raw -> 本地 COMPUTE gt30（raw > threshold_raw） -> Power CH1 = 1
 *
 * 说明：.aipi 的现有规则模型只有 event -> then action，没有数值阈值。
 * 因此 W1 把阈值、真实能力 ID、调度周期放在显式 `plan` 输入里；不篡改 .aipi，
 * 也不在编译器中猜 `uart == plugin_id`。UI 上的阈值规则模型是后续工作。
 */

const {
    CompileError,
    encodeRunfile,
    sha256,
    crc32,
} = require('./axk-runfile.cjs');

const OPERATOR_GT = 'gt';
const COMPILER_VERSION = 'w1-aht20-power/1';

function requireObject(value, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new CompileError('INVALID_INPUT', label + ' 必须是对象');
    }
    return value;
}

function requireIntegerInRange(value, min, max, label) {
    if (!Number.isInteger(value) || value < min || value > max) {
        throw new CompileError('INVALID_VALUE', label + ' 必须是 ' + min + '..' + max + ' 的整数', { value });
    }
    return value;
}

function normalizeCap(cap, label) {
    requireObject(cap, label);
    const pluginId = requireIntegerInRange(cap.plugin_id, 0, 255, label + '.plugin_id');
    const capId = requireIntegerInRange(cap.cap_id, 0, 255, label + '.cap_id');
    if (typeof cap.name !== 'string' || cap.name.length === 0) {
        throw new CompileError('INVALID_VALUE', label + '.name 必须是非空字符串');
    }
    if (Buffer.byteLength(cap.name, 'utf8') > 23 || cap.name.indexOf('\0') !== -1) {
        throw new CompileError('INVALID_VALUE', label + '.name 必须是 1..23 字节且不含 NUL');
    }
    return { plugin_id: pluginId, cap_id: capId, name: cap.name };
}

function validateProjectAndPlan(project, plan) {
    requireObject(project, 'project');
    requireObject(plan, 'plan');
    if (project.format !== 'aipi-workbench-project') {
        throw new CompileError('PROJECT_FORMAT_UNSUPPORTED', '不是 aipi-workbench-project 工程');
    }
    if (project.version !== 1) {
        throw new CompileError('PROJECT_VERSION_UNSUPPORTED', '只支持 .aipi version 1');
    }
    if (!project.logic || !Array.isArray(project.logic.rules)) {
        throw new CompileError('PROJECT_RULES_MISSING', '工程缺少 logic.rules');
    }
    if (project.logic.rules.length !== 1) {
        throw new CompileError('UNSUPPORTED_RULE_COUNT', 'W1 只支持恰好 1 条规则', { count: project.logic.rules.length });
    }
    const rule = project.logic.rules[0];
    requireObject(rule, 'rule');
    if (typeof plan.rule_id !== 'string' || plan.rule_id !== rule.id) {
        throw new CompileError('RULE_NOT_FOUND', 'plan.rule_id 必须指向工程中现有的唯一规则', { rule_id: plan.rule_id });
    }
    if (!Array.isArray(rule.then) || rule.then.length !== 1) {
        throw new CompileError('UNSUPPORTED_ACTION_COUNT', 'W1 只支持 1 条规则且恰好 1 个动作');
    }
    const actionRule = rule.then[0];
    requireObject(actionRule, 'rule.then[0]');
    if (!actionRule.args || actionRule.args.on !== true) {
        throw new CompileError('UNSUPPORTED_ACTION', 'W1 首期只支持 then.args.on === true 的开启动作为例');
    }
    if (!Array.isArray(project.nodes) || project.nodes.length === 0) {
        throw new CompileError('PROJECT_NODES_MISSING', '工程缺少 nodes');
    }
    const nodeByUart = new Map(project.nodes.filter((n) => n && n.uart !== null && n.uart !== undefined).map((n) => [n.uart, n]));
    if (!nodeByUart.has(rule.uart) || !nodeByUart.has(actionRule.uart)) {
        throw new CompileError('NODE_NOT_FOUND', '规则的 uart 必须指向工程中存在的节点', { sourceUart: rule.uart, actionUart: actionRule.uart });
    }
    requireIntegerInRange(plan.period_ms, 1, 0x7fffffff, 'plan.period_ms');

    const sensor = normalizeCap(plan.sensor, 'plan.sensor');
    const compute = normalizeCap(plan.compare && plan.compare.compute, 'plan.compare.compute');
    const action = normalizeCap(plan.action, 'plan.action');
    const compare = requireObject(plan.compare, 'plan.compare');
    if (compare.operator !== OPERATOR_GT) {
        throw new CompileError('UNSUPPORTED_OPERATOR', 'W1 只支持 gt 阈值比较');
    }
    requireIntegerInRange(compare.threshold_raw, 0, 32767, 'plan.compare.threshold_raw');
    if (plan.action.value !== 1) {
        throw new CompileError('UNSUPPORTED_ACTION_VALUE', 'W1 动作值只支持 1（on=true）');
    }
    return { rule, ruleAction: actionRule, sensor, compute, action, compare };
}

/**
 * @param {object} project 已解析的 .aipi JSON
 * @param {object} plan 部署/能力计划：rule_id, period_ms, sensor, compare, action
 * @returns {{bytes: Buffer, program: object, sidecar: object}}
 */
function compileProject(project, plan) {
    const { rule, sensor, compute, action, compare } = validateProjectAndPlan(project, plan);
    const program = {
        version: 2,
        code: [
            [2, 0, 0],                  // READ 0：AHT20 温度 raw（VM READ 固定 in=0）
            [3, 1, 0],                  // COMPUTE 1：gt30(raw) -> 0/1
            [8, 0, 0],                  // JZT → HALT（下标在下方按 code.length 计算）
            [1, 0, 1],                  // LOAD 1：动作值
            [4, 2, 0],                  // CALL 2：power.ch1=1
            [0, 0, 0],                  // HALT
        ],
        caps: [
            [sensor.plugin_id, sensor.cap_id, sensor.name],
            [compute.plugin_id, compute.cap_id, compute.name],
            [action.plugin_id, action.cap_id, action.name],
        ],
    };
    program.code[2][2] = program.code.length - 1; // JZT 到末尾 HALT

    const bytes = encodeRunfile(program);
    const sidecar = {
        format: 'aipi-w1-compile-result',
        version: 1,
        compiler: COMPILER_VERSION,
        rule_id: rule.id,
        period_ms: plan.period_ms,
        compare: { operator: compare.operator, threshold_raw: compare.threshold_raw },
        caps: program.caps.map(([plugin_id, cap_id, name]) => ({ plugin_id, cap_id, name })),
        byte_length: bytes.length,
        file_crc32: crc32(bytes),
        sha256: sha256(bytes),
    };
    return { bytes, program, sidecar };
}

module.exports = {
    COMPILER_VERSION,
    compileProject,
    CompileError,
};

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { compileOffline, buildW1Plan, buildLedPlan } = require('./offline-compile.cjs');

const FIX = path.join(__dirname, 'compiler/fixtures');
const project = JSON.parse(fs.readFileSync(path.join(FIX, 'aht20-power.aipi'), 'utf8'));
const plan = JSON.parse(fs.readFileSync(path.join(FIX, 'aht20-power.plan.json'), 'utf8'));
const expected = JSON.parse(fs.readFileSync(path.join(FIX, 'aht20-power.expected.json'), 'utf8'));

// 1) explicit plan: byte-for-byte golden
let r = compileOffline({ project, plan });
assert.equal(r.ok, true, JSON.stringify(r));
assert.equal(r.run.length, expected.length);
assert.equal(r.run.hex, expected.hex);
assert.equal(r.run.sha256, expected.sha256);
assert.equal(r.run.crc32, 776584795);
assert.deepEqual(Buffer.from(r.run.base64, 'base64'), Buffer.from(expected.hex, 'hex'));

// 2) derive W1 plan from the fixture project; defaults must reproduce the same golden
const derived = buildW1Plan(project);
assert.deepEqual(derived, plan);
r = compileOffline({ project });
assert.equal(r.ok, true, JSON.stringify(r));
assert.equal(r.run.hex, expected.hex);

// 2b) project.offline saved by the Workbench UI overrides defaults
const withOffline = JSON.parse(JSON.stringify(project));
withOffline.offline = { version: 1, thresholdRaw: 3100, periodMs: 1600 };
r = compileOffline({ project: withOffline });
assert.equal(r.ok, true);
assert.equal(r.plan.compare.threshold_raw, 3100);
assert.equal(r.plan.period_ms, 1600);
assert.equal(r.run.hex, expected.hex);

// 3) options override threshold/period
r = compileOffline({ project, thresholdRaw: 3100, periodMs: 1500 });
assert.equal(r.ok, true);
assert.equal(r.plan.compare.threshold_raw, 3100);
assert.equal(r.plan.period_ms, 1500);
assert.equal(r.run.length, expected.length); // threshold is in plan/sidecar only, not .run
assert.equal(r.run.hex, expected.hex);

// 4) non-W1 node -> explicit error
const bad = JSON.parse(JSON.stringify(project));
bad.nodes[0].pluginId = 'axk-radar';
r = compileOffline({ project: bad });
assert.equal(r.ok, false);
assert.equal(r.error.code, 'W1_CAPABILITY_UNMAPPED');

// 5) invalid explicit plan -> compiler error, not a throw
r = compileOffline({ project, plan: { ...plan, period_ms: 0 } });
assert.equal(r.ok, false);
assert.equal(r.error.code, 'INVALID_VALUE');

// 6) 板载 WS2812 本地能力（P0）：tick -> led.set；不是 DDCP、不使用 gt30
const ledProject = JSON.parse(fs.readFileSync(path.join(FIX, 'onboard-rgb.aipi'), 'utf8'));
const ledPlan = buildLedPlan(ledProject);
assert.equal(ledPlan.mode, 'onboard-led');
assert.deepEqual(ledPlan.action, { on: true, color: 'red', rgb565: 0xF800 });
r = compileOffline({ project: ledProject });
assert.equal(r.ok, true, JSON.stringify(r));
assert.equal(r.run.length, 67);
assert.equal(r.run.crc32, 2642657317);
assert.equal(r.plan.period_ms, 1000);
assert.deepEqual(r.run.sidecar.caps, [
    { plugin_id: 0, cap_id: 21, name: 'led.fill' },
    { plugin_id: 0, cap_id: 20, name: 'led.power' },
]);

const ledGreen = JSON.parse(JSON.stringify(ledProject));
ledGreen.logic.rules[0].then[0].args.color = 'green';
r = compileOffline({ project: ledGreen });
assert.equal(r.ok, true);
assert.equal(r.plan.action.rgb565, 0x07E0);
assert.equal(r.run.length, 67);
assert.notEqual(r.run.crc32, 2642657317);

const ledOff = JSON.parse(JSON.stringify(ledProject));
ledOff.logic.rules[0].then[0].args.on = false;
ledOff.offline.periodMs = 1600;
r = compileOffline({ project: ledOff });
assert.equal(r.ok, true);
assert.equal(r.plan.action.on, false);
assert.equal(r.plan.period_ms, 1600);
assert.equal(r.run.length, 45);
assert.deepEqual(r.run.sidecar.caps, [{ plugin_id: 0, cap_id: 20, name: 'led.power' }]);

const ledBadColor = JSON.parse(JSON.stringify(ledProject));
ledBadColor.logic.rules[0].then[0].args.color = 'black';
r = compileOffline({ project: ledBadColor });
assert.equal(r.ok, false);
assert.equal(r.error.code, 'INVALID_LED_COLOR');

const ledBadAction = JSON.parse(JSON.stringify(ledProject));
ledBadAction.logic.rules[0].then[0].action = 'light.set';
r = compileOffline({ project: ledBadAction });
assert.equal(r.ok, false);
assert.equal(r.error.code, 'UNSUPPORTED_ACTION');

const ledBadTrigger = JSON.parse(JSON.stringify(ledProject));
ledBadTrigger.logic.rules[0].event = 'temp_change';
r = compileOffline({ project: ledBadTrigger });
assert.equal(r.ok, false);
assert.equal(r.error.code, 'TEMP_LED_SENSOR_REQUIRED');

const ledNoRule = JSON.parse(JSON.stringify(ledProject));
ledNoRule.logic.rules = [];
r = compileOffline({ project: ledNoRule });
assert.equal(r.ok, false);
assert.equal(r.error.code, 'PROJECT_RULES_MISSING');

// 7) 混合工程：W1 工程里多插一个板载 RGB 节点，不能被 LED 编译器劫持
const mixed = JSON.parse(JSON.stringify(project));
mixed.nodes.push({ uid: 'led-extra', pluginId: 'axk-ws2812', x: 0, y: 0, rot: 0, uart: 3, side: 'right' });
r = compileOffline({ project: mixed });
assert.equal(r.ok, true, JSON.stringify(r));
assert.equal(r.run.hex, expected.hex);
assert.equal(r.plan.compare.operator, 'gt');
r = compileOffline({ project: mixed, plan });
assert.equal(r.ok, true, JSON.stringify(r));
assert.equal(r.run.hex, expected.hex);

// 8) 板载灯工程里多 1 条规则：明确报错（UI 校验应提前拦截）
const ledTwoRules = JSON.parse(JSON.stringify(ledProject));
ledTwoRules.logic.rules.push({ ...ledTwoRules.logic.rules[0], id: 'r2' });
r = compileOffline({ project: ledTwoRules });
assert.equal(r.ok, false);
assert.equal(r.error.code, 'UNSUPPORTED_RULE_COUNT');

console.log('PASS offline compile: explicit plan golden, derived plan, overrides, error paths');
console.log('PASS onboard LED compile: red/green/off bytes, period, caps, error paths');
console.log('PASS compile dispatch: mixed W1+LED node follows rule target; LED two rules rejected');

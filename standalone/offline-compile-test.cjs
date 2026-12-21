'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { compileOffline, buildW1Plan } = require('./offline-compile.cjs');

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
assert.equal(r.run.crc32, 2647509794);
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

console.log('PASS offline compile: explicit plan golden, derived plan, overrides, error paths');

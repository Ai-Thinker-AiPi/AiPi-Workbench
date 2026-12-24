'use strict';

/** AHT20 温度 → 板载 RGB 灯（CMP 温控）编译回归。 */
const fs = require('node:fs');
const path = require('node:path');
const { compileOffline } = require('./offline-compile.cjs');
const { buildTempLedPlan, compileTempLedProject } = require('./compiler/compile-temp-led.cjs');
const { encodeRunfile } = require('./compiler/axk-runfile.cjs');

const FIX = path.join(__dirname, 'compiler/fixtures');
let pass = 0;
let fail = 0;
function check(cond, label) {
    if (cond) { pass += 1; console.log('PASS ' + label); }
    else { fail += 1; console.log('FAIL ' + label); }
}
function clone(x) { return JSON.parse(JSON.stringify(x)); }
function expectCode(fn, code, label) {
    try {
        const r = fn();
        if (r && r.ok === false && r.error && r.error.code === code) check(true, label + ' => ' + code);
        else check(false, label + ' (expected ' + code + ', got ' + JSON.stringify(r && r.error) + ')');
    } catch (e) {
        check(e && e.code === code, label + ' => ' + code + ' (got ' + (e && e.code) + ')');
    }
}

const project = JSON.parse(fs.readFileSync(path.join(__dirname, 'compiler/fixtures/aht20-temp-led.aipi'), 'utf8'));
const r = compileOffline({ project });
check(r.ok && r.plan.mode === 'temp-led', 'demo project compiles in temp-led mode');
if (r.ok) {
    check(r.plan.threshold_raw === 3300 && r.plan.low.color === 'blue' && r.plan.high.color === 'red', 'threshold/high/low colors from project');
    check(r.run.length === 120 && r.run.crc32 === 4266045331, 'golden bytes (120B, crc 4266045331)');
    check(r.run.sidecar.caps.map((c) => c.plugin_id + '.' + c.cap_id).join(',') === '2.1,0.21,0.20', 'caps: AHT20 + led.fill + led.power');
}

const plan = buildTempLedPlan(project);
const comp = compileTempLedProject(project, plan);
const code = comp.program.code;
check(code[0][0] === 2 && code[0][1] === 0, 'READ sensor cap 0 (aht20.temp)');
check(code[1][0] === 1 && code[1][2] === 3300, 'LOAD threshold_raw');
check(code[2][0] === 9 && code[2][1] === 0 && code[2][2] === 4, 'CMP GT (0x09, mode 4)');
check(code[3][0] === 8 && code[3][2] > 3 && code[code[3][2]][0] === 1, 'JZT jumps to cold branch');
check(code.some((x) => x[0] === 4 && x[1] === 1) && code.some((x) => x[0] === 4 && x[1] === 2), 'both led.fill and led.power calls');
check(code.filter((x) => x[0] === 0).length === 2, 'two HALT endpoints (hot/cold)');

const lowOff = clone(project); lowOff.offline.lowColor = 'off';
const ro = compileOffline({ project: lowOff });
check(ro.ok && ro.plan.low.on === false && ro.run.sidecar.low.on === false, 'lowColor=off compiles low branch as off');
const highBlue = clone(project); highBlue.logic.rules[0].then[0].args.color = 'green';
const rb = compileOffline({ project: highBlue });
check(rb.ok && rb.plan.high.color === 'green' && rb.run.crc32 !== r.run.crc32, 'high color editable');
const th = clone(project); th.offline.thresholdRaw = 3000;
const rt = compileOffline({ project: th });
check(rt.ok && rt.plan.threshold_raw === 3000 && rt.run.crc32 !== r.run.crc32, 'threshold override changes bytes');

const noTemp = clone(project); noTemp.nodes = noTemp.nodes.filter((n) => n.pluginId !== 'axk-temp');
expectCode(() => compileOffline({ project: noTemp }), 'TEMP_LED_SENSOR_REQUIRED', 'temp rule without temp node rejected');
const badColor = clone(project); badColor.logic.rules[0].then[0].args.color = 'pink';
expectCode(() => compileOffline({ project: badColor }), 'INVALID_LED_COLOR', 'bad high color rejected');
const badLow = clone(project); badLow.offline.lowColor = 'pink';
expectCode(() => compileOffline({ project: badLow }), 'INVALID_LED_COLOR', 'bad low color rejected');
const twoActions = clone(project); twoActions.logic.rules[0].then.push({ uart: 1, action: 'led.set', args: { on: true, color: 'blue' } });
expectCode(() => compileOffline({ project: twoActions }), 'UNSUPPORTED_ACTION_COUNT', 'two actions rejected');
const badEvent = clone(project); badEvent.logic.rules[0].event = 'tick';
expectCode(() => compileOffline({ project: badEvent }), 'UNSUPPORTED_TRIGGER', 'non-temp_change trigger rejected');
expectCode(() => encodeRunfile({ version: 2, code: [[9, 0, 6]], caps: [] }), 'CMP_MODE_INVALID', 'CMP mode 6 rejected');
expectCode(() => encodeRunfile({ version: 2, code: [[9, 1, 4]], caps: [] }), 'OPERAND_INVALID', 'CMP with a!=0 rejected');

console.log('temp-led test: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

'use strict';

/** 真机：内置 RGB + 雷达字段（arg0 距离 / arg1 有人，COMPUTE 读 arg1）+ AND/OR/多规则。 */
const fs = require('node:fs');
const path = require('node:path');
const { compileOffline } = require('./offline-compile.cjs');
const { W2DeviceHost } = require('./w2-device-host.cjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
    const project = JSON.parse(fs.readFileSync(path.join(__dirname, '../demo-projects/radar-rgb.aipi'), 'utf8'));
    const c = compileOffline({ project });
    if (!c.ok) throw new Error('compile: ' + JSON.stringify(c.error));
    console.log('COMPILE', c.plan, c.run.length, 'B', c.run.sidecar.caps.map((x) => x.name).join(','));
    const host = new W2DeviceHost();
    try {
        const con = await host.connect({ path: 'COM17', baudRate: 115200 });
        console.log('connect', con.ok, con.error || '');
        if (!con.ok) process.exit(1);
        const inst = await host.install({ runHex: c.run.hex, periodMs: c.plan.period_ms, transferId: 91, activate: true });
        if (!inst.ok) throw new Error('install: ' + inst.error);
        const r = inst.result.data.result;
        console.log('install', JSON.stringify(r));
        const rl = await host.reload({ slot: r.slot, seq: r.seq, crc32: r.crc32 });
        console.log('reload', rl.ok, rl.error || '');
        if (!rl.ok) throw new Error('reload failed');
        await sleep(2600);
        const s = await host.status();
        console.log('status', JSON.stringify(s.response && s.response.result));
        const st = s.response && s.response.result;
        if (!st || st.faults !== 0 || st.runs < 2) throw new Error('radar rule VM not healthy: ' + JSON.stringify(st));
        console.log('PASS radar-rgb: 雷达 有人+距离（arg1 通过 LOAD+COMPUTE）条件规则真机运行，runs=' + st.runs + ' faults=0');
    } finally {
        try { await host.disconnect(); } catch { /* ignore */ }
    }
})().catch((e) => { console.error('FAIL', e && e.stack || e); process.exit(1); });

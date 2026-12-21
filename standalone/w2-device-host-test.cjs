'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createW2DeviceHost } = require('./w2-device-host.cjs');

const GOLDEN = JSON.parse(fs.readFileSync(path.join(__dirname, 'compiler/fixtures/aht20-power.expected.json'), 'utf8'));

(async () => {
    // mock only allowed when explicitly enabled (dev/test)
    const denied = createW2DeviceHost({ allowMock: false });
    assert.equal((await denied.connect({ mock: true })).ok, false);

    const host = createW2DeviceHost({ allowMock: true });
    assert.equal((await host.connect({ mock: true })).ok, true);
    assert.equal(host.state().mock, true);
    let r = await host.info();
    assert.equal(r.ok, true);
    r = await host.install({ runHex: GOLDEN.hex, periodMs: 1000, transferId: 7, activate: true });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.result.data.seq, 1);
    assert.equal(r.result.data.state, 'PENDING');
    r = await host.info();
    assert.equal(r.ok, true);
    assert.equal(host.state().lastInfo.active, 0);
    r = await host.status();
    assert.equal(r.ok, true);
    assert.equal(host.state().lastStatus.state, 'running');

    r = await host.report({ source: 'power', timeoutMs: 2000 });
    assert.equal(r.ok, true, JSON.stringify(r));
    const state = host.state();
    assert.equal(state.reports.power.count, 8);
    assert.ok(state.reports.power.bytes > 4500);

    r = await host.invoke({ source: 'power', plugin_id: 1, cap_id: 1, value: 1 });
    assert.equal(r.ok, true);
    assert.equal(r.response.result.value, 1);
    r = await host.reboot();
    assert.equal(r.ok, true);
    assert.equal((await host.disconnect()).ok, true);
    assert.equal(host.isConnected(), false);
    console.log('PASS W2 device host + mock: connect → info → install(PENDING) → status → 3-chunk report → invoke → reboot → disconnect');
})().catch((e) => { console.error(e); process.exit(1); });

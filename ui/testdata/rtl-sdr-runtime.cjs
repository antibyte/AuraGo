'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../js/desktop/apps/rtl-sdr-runtime.js'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const tuning = { frequency_hz: 105200000 };
const failure = status => { throw Object.assign(Error('offline'), { status }); };

async function fixture() {
    let now = 0, id = 0, poll;
    const calls = [], events = {}, mock = {};
    const window = { addEventListener(name, fn) { events[name] = fn; } };
    const element = () => ({ children: [], dataset: {}, append(child) { this.children.push(child); }, addEventListener() {}, setAttribute() {} });
    class Audio {
        pause() {}
        load() {}
        removeAttribute() {}
        addEventListener() {}
        async play() {}
    }
    vm.runInNewContext(source, {
        window, document: { body: element(), createElement: element }, navigator: {}, Audio,
        crypto: { randomUUID: () => 'client-' + ++id }, localStorage: { getItem() {} },
        Date: { now: () => now }, AbortSignal, setTimeout, clearTimeout,
        setInterval(fn, delay) { assert.equal(delay, 2000); poll = fn; return 1; },
        clearInterval() { poll = null; }
    });
    const runtime = window.RTLSDRRuntime;
    await runtime.init({
        t: key => key,
        async api(url, opts) {
            const route = url.split('/').pop();
            calls.push({ route, ...opts, ...JSON.parse(opts.body || '{}') });
            if (mock[route]) return mock[route]();
            if (route === 'state') return { config: { enabled: true }, state: {} };
        }
    });
    await runtime.tune(tuning);
    return {
        runtime, events, mock, calls: name => calls.filter(c => c.route === name),
        async tick(ms = 2000) { now += ms; poll(); await flush(); }
    };
}

async function check() {
    // All checks run with the app window closed and no state subscribers.
    const live = await fixture();
    live.mock.heartbeat = () => failure(503);
    await live.tick(10000);
    assert.ok(live.runtime.playing);
    assert.equal(live.calls('stop').length, 0);
    delete live.mock.heartbeat;
    await live.tick();
    assert.equal(live.calls('heartbeat').length, 2);
    assert.ok(live.runtime.playing);
    live.mock.heartbeat = () => failure();
    await live.tick(10000);
    assert.ok(live.runtime.playing);
    await live.tick();
    assert.equal(live.runtime.playing, false);
    assert.equal(live.calls('stop').length, 1);
    assert.equal(live.calls('stop')[0].client, live.calls('tune')[0].client);
    await live.runtime.tune(tuning);
    assert.notEqual(live.calls('tune')[1].client, live.calls('stop')[0].client);
    live.events.pagehide();
    assert.equal(live.calls('stop')[1].keepalive, true);
    assert.equal(live.calls('stop')[1].client, live.calls('tune')[1].client);
    assert.equal(live.runtime.playing, false);

    const expired = await fixture();
    expired.mock.heartbeat = () => failure(404);
    await expired.tick(10000);
    assert.equal(expired.runtime.playing, false);
    assert.equal(expired.calls('stop').length, 0);

    const stale = await fixture();
    let reject;
    stale.mock.heartbeat = () => new Promise((_, no) => { reject = no; });
    await stale.tick(10000);
    await stale.tick();
    assert.equal(stale.calls('heartbeat').length, 1);
    await stale.runtime.tune({ frequency_hz: 103000000 });
    reject(Object.assign(Error('old lease'), { status: 403 }));
    await flush();
    assert.ok(stale.runtime.playing);
    assert.equal(stale.calls('stop').length, 0);

    const stalled = await fixture();
    stalled.mock.state = () => new Promise(() => {});
    await stalled.tick();
    await stalled.tick(10000);
    assert.equal(stalled.calls('heartbeat').length, 1);
    assert.ok(stalled.runtime.playing);
}
check().catch(err => { console.error(err); process.exitCode = 1; });

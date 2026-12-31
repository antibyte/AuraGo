#!/usr/bin/env node
// Runs the pure parts of the CYD Creator flash modules (plan 5) in Node: Web Serial support detection and
// error classification, the single-owner connection manager with a fake port (reader loop, DTR/RTS reset,
// owner handoff flasher → monitor), the monitor's ring buffer, line splitter, backtrace parser and attach
// cap, and the flasher's baud fallback, chip check, SHA-256 image check, MD5 and runFlash with a fake esptool.
// Coordinator decisions: D1 install modes (keep settings / full install / automatic by board record) and
// D2 desktop serial policy gating (virtual_desktop.serial_browser_enabled, read-only desktop), plus a
// flash aborted because its window closed. Devices/transfer: the rollback hint of a stored last_error and
// the sentences of a refused ZIP import (CYD_IMPORT_INVALID details.reason).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash, webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const apps = path.join(here, '..', 'ui', 'js', 'desktop', 'apps');
const store = new Map();
const sandbox = {
    window: { I18N: {}, SYSTEM_LANG: 'de' },
    console, JSON, Math, Date, Number, String, Array, Object, Set, Map, Promise, Error, RegExp, Uint8Array, Uint32Array, Intl,
    TextDecoder, TextEncoder, crypto: webcrypto, structuredClone, atob, Response, Headers, FormData, Blob,
    setTimeout, clearTimeout, setInterval, clearInterval, encodeURIComponent, fetch: null,
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) }
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const file of ['cyd-creator-core.js', 'cyd-creator-ui.js', 'cyd-creator-api.js', 'cyd-creator-serial.js', 'firmware-md5.js', 'cyd-creator-flasher.js', 'cyd-creator-monitor.js', 'cyd-creator-devices.js', 'cyd-creator-transfer.js']) {
    const full = path.join(apps, file);
    vm.runInContext(fs.readFileSync(full, 'utf8'), sandbox, { filename: full });
}
const P = sandbox.window.CYDCreatorParts;

let failures = 0;
function check(name, cond, detail) {
    if (cond) { console.log('ok   ' + name); return; }
    failures++;
    console.log('FAIL ' + name + (detail ? ' — ' + detail : ''));
}
function eq(name, got, want) {
    check(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want));
}
async function rejects(name, promise, code) {
    try {
        await promise;
        check(name, false, 'resolved');
    } catch (err) {
        eq(name, err && err.code, code);
    }
}
const tick = () => new Promise(resolve => setImmediate(resolve));

// ── fake Web Serial ──
class FakePort {
    constructor() {
        this.opened = false;
        this.signals = [];
        this.log = [];
        this.controller = null;
        this.readable = null;
        this.failOpen = null;
    }
    async open(options) {
        if (this.failOpen) throw this.failOpen;
        if (this.opened) { const e = new Error('The port is already open.'); e.name = 'InvalidStateError'; throw e; }
        this.opened = true;
        this.baud = options.baudRate;
        this.log.push('open ' + options.baudRate);
        this.readable = new ReadableStream({ start: c => { this.controller = c; } });
    }
    async close() {
        if (this.readable && this.readable.locked) throw new Error('Cannot close a locked stream');
        this.opened = false;
        this.readable = null;
        this.log.push('close');
    }
    async setSignals(s) { this.signals.push(s); }
    feed(text) { this.controller.enqueue(new TextEncoder().encode(text)); }
}
function fakeSerial(port) {
    const listeners = {};
    return {
        port,
        cancelled: false,
        async requestPort() {
            if (this.cancelled) { const e = new Error('No port selected by the user.'); e.name = 'NotFoundError'; throw e; }
            return port;
        },
        addEventListener(type, fn) { listeners[type] = fn; },
        fire(type, target) { if (listeners[type]) listeners[type]({ target }); }
    };
}
const okEnv = serial => ({ isSecureContext: true, serial, top: 1, self: 1, policy: { allowsFeature: () => true } });

// ── support and classify ──
{
    const serial = fakeSerial(new FakePort());
    eq('support needs a secure context', P.serial.support(Object.assign(okEnv(serial), { isSecureContext: false })).reason, 'insecure');
    eq('support needs navigator.serial', P.serial.support(Object.assign(okEnv(null))).reason, 'unsupported');
    eq('support refuses a framed page', P.serial.support(Object.assign(okEnv(serial), { top: 1, self: 2 })).reason, 'framed');
    eq('support honours Permissions-Policy', P.serial.support(Object.assign(okEnv(serial), { policy: { allowsFeature: f => f !== 'serial' } })).reason, 'policy');
    eq('support accepts the top-level secure desktop', P.serial.support(okEnv(serial)), { ok: true, reason: '' });
    const named = (name, message) => Object.assign(new Error(message), { name });
    eq('classify: port already open', P.serial.classify(named('InvalidStateError', 'The port is already open.')), 'CYD_FLASH_PORT_BUSY');
    eq('classify: port used elsewhere', P.serial.classify(named('NetworkError', 'Failed to open serial port.')), 'CYD_FLASH_PORT_BUSY');
    eq('classify: board unplugged', P.serial.classify(named('NetworkError', 'The device has been lost.')), 'CYD_FLASH_DISCONNECTED');
    eq('classify: unknown', P.serial.classify(new Error('Timeout')), '');
}

// ── D2: the desktop serial policy gates flashing and the monitor ──
{
    const serial = fakeSerial(new FakePort());
    const env = desktop => Object.assign(okEnv(serial), { desktop });
    eq('D2: the desktop serial switch off disables flashing and the monitor', P.serial.support(env({ serial: false, readonly: false })).reason, 'disabled');
    eq('D2: an unknown desktop policy counts as off', P.serial.support(env({ serial: null, readonly: null })).reason, 'disabled');
    eq('D2: a read-only desktop disables flashing and the monitor', P.serial.support(env({ serial: true, readonly: true })).reason, 'readonly');
    eq('D2: the switch on allows the top-level secure desktop', P.serial.support(env({ serial: true, readonly: false })), { ok: true, reason: '' });
    try {
        await P.serial.createManager(env({ serial: false, readonly: false })).request();
        check('D2: a disabled desktop cannot open the port chooser', false, 'resolved');
    } catch (err) {
        eq('D2: a disabled desktop cannot open the port chooser', [err.code, err.details && err.details.reason], ['CYD_SERIAL_UNSUPPORTED', 'disabled']);
    }
    const lazy = env({ serial: null, readonly: null });
    lazy.loadPolicy = async () => { lazy.desktop = { serial: true, readonly: false }; };
    check('D2: an unknown policy is loaded before the chooser opens', (await P.serial.createManager(lazy).request()) === serial.port);
    const flipping = env({ serial: true, readonly: false });
    const gated = P.serial.createManager(flipping);
    await gated.request();
    flipping.desktop = { serial: true, readonly: true };
    await rejects('D2: a desktop turned read-only refuses the port to the monitor', gated.acquire('monitor', { revocable: true }), 'CYD_SERIAL_UNSUPPORTED');
    const seen = [];
    const off = P.serial.manager.on(type => seen.push(type));
    P.serial.policy.apply({ serial_browser_enabled: true, readonly: false });
    eq('D2: an aurago:desktop-policy event sets the switch', P.serial.policy.state(), { serial: true, readonly: false });
    P.serial.policy.apply({ serial_browser_enabled: false, serial_host_enabled: false });
    eq('D2: a lost desktop socket turns serial off and keeps read-only', P.serial.policy.state(), { serial: false, readonly: false });
    eq('D2: the page manager announces policy changes', seen, ['policy', 'policy']);
    off();
}

// ── manager: request, reader, reset, handoff ──
{
    const port = new FakePort();
    const serial = fakeSerial(port);
    const manager = P.serial.createManager(okEnv(serial));
    await rejects('unsupported browsers cannot request a port', P.serial.createManager(okEnv(null)).request(), 'CYD_SERIAL_UNSUPPORTED');
    serial.cancelled = true;
    eq('a closed chooser returns null', await manager.request(), null);
    serial.cancelled = false;
    check('request remembers the port', (await manager.request()) === port && manager.hasPort());

    let revoked = 0;
    const monitor = await manager.acquire('monitor', { revocable: true, onRevoke: async () => { revoked++; } });
    await monitor.open(115200);
    const chunks = [];
    let ended = null;
    monitor.startReader(chunk => chunks.push(new TextDecoder().decode(chunk)), (err, stopped) => { ended = { err, stopped }; });
    port.feed('boot\r\n');
    await tick(); await tick();
    eq('the reader loop delivers chunks', chunks, ['boot\r\n']);
    await monitor.reset();
    eq('reset pulses RTS with DTR released', port.signals, [{ dataTerminalReady: false, requestToSend: true }, { dataTerminalReady: false, requestToSend: false }]);
    eq('the monitor owns the port', manager.owner(), 'monitor');

    const flasher = await manager.acquire('flasher', { revocable: false });
    eq('a flash revokes the monitor first', [revoked, manager.owner(), port.opened], [1, 'flasher', false]);
    check('the revoked reader ended as stopped', ended && ended.stopped === true && !ended.err, JSON.stringify(ended));
    await rejects('nobody takes the port during a flash', manager.acquire('monitor', { revocable: true }), 'CYD_FLASH_PORT_BUSY');
    check('the flasher gets the raw port for esptool', flasher.port === port);
    await flasher.release();
    eq('released: no owner', manager.owner(), '');
    const again = await manager.acquire('monitor', { revocable: true });
    await again.open(115200);
    eq('the monitor takes the port back after the flash (handoff)', [manager.owner(), port.baud], ['monitor', 115200]);
    let lost = null;
    manager.on((type, p) => { if (type === 'disconnect') lost = p; });
    serial.fire('disconnect', port);
    check('a lost port is announced', lost === port);
    port.failOpen = Object.assign(new Error('Failed to open serial port.'), { name: 'NetworkError' });
    await again.release();
    const busy = await manager.acquire('monitor', { revocable: true });
    await rejects('a port held by another program is busy', busy.open(115200), 'CYD_FLASH_PORT_BUSY');
    await busy.release();
}

// ── a lease closes the port also when it is released while the port is still opening ──
{
    // GatedPort holds open() and close() until the test lets them finish.
    class GatedPort extends FakePort {
        constructor() { super(); this.opens = 0; this.gates = {}; }
        hold(name) {
            let release;
            this.gates[name] = new Promise(resolve => { release = resolve; });
            return () => { delete this.gates[name]; release(); };
        }
        async open(options) { this.opens++; if (this.gates.open) await this.gates.open; return super.open(options); }
        async close() { if (this.gates.close) await this.gates.close; return super.close(); }
    }
    const gatedManager = async () => {
        const port = new GatedPort();
        const manager = P.serial.createManager(okEnv(fakeSerial(port)));
        await manager.request();
        return { port, manager };
    };
    const outcome = promise => promise.then(() => 'ok', err => (err && err.code) || err.name);
    const unhandled = [];
    const onUnhandled = err => unhandled.push(err);
    process.on('unhandledRejection', onUnhandled);
    {
        const { port, manager } = await gatedManager();
        const lease = await manager.acquire('monitor', { revocable: true });
        const finish = port.hold('open');
        const opening = outcome(lease.open(115200));
        const joined = outcome(lease.open(115200));
        const releasing = lease.release();
        await tick();
        finish();
        await releasing;
        eq('release during a pending open closes the port, open rejects typed',
            [await opening, await joined, port.opens, port.log, lease.opened, port.opened, manager.owner()],
            ['CYD_FLASH_DISCONNECTED', 'CYD_FLASH_DISCONNECTED', 1, ['open 115200', 'close'], false, false, '']);
        eq('a released lease refuses to open without touching the port', [await outcome(lease.open(115200)), port.opens], ['CYD_FLASH_DISCONNECTED', 1]);
    }
    {
        const { port, manager } = await gatedManager();
        const lease = await manager.acquire('monitor', { revocable: true });
        await lease.open(115200);
        const finish = port.hold('close');
        const done = [];
        const first = lease.release().then(() => done.push('first'));
        const second = lease.release().then(() => done.push('second'));
        let flasher = null;
        const acquiring = manager.acquire('flasher', {}).then(l => { flasher = l; }, err => { flasher = err; });
        await tick();
        eq('a second release and a new owner wait while the port is closing', [done, flasher, manager.owner()], [[], null, 'monitor']);
        finish();
        await Promise.all([first, second, acquiring]);
        await flasher.open(921600);
        eq('flasher takes over after the running release', [done, manager.owner(), port.log], [['first', 'second'], 'flasher', ['open 115200', 'close', 'open 921600']]);
        await flasher.release();
        const monitor = await manager.acquire('monitor', { revocable: true });
        const slow = port.hold('close');
        await monitor.open(115200);
        const releasing = monitor.release();
        const again = manager.acquire('monitor', { revocable: true });
        slow();
        await releasing;
        check('the same owner gets a new lease, not the one being released', (await again) !== monitor && (await again).active);
    }
    {
        const { port, manager } = await gatedManager();
        const lease = await manager.acquire('monitor', { revocable: true });
        const finish = port.hold('open');
        port.failOpen = Object.assign(new Error('Failed to open serial port.'), { name: 'NetworkError' });
        const opening = outcome(lease.open(115200));
        const closing = lease.close();
        finish();
        await closing;
        await tick();
        eq('a pending open that fails: close settles, nothing is open or unhandled',
            [await opening, lease.opened, port.log, unhandled.length], ['CYD_FLASH_PORT_BUSY', false, [], 0]);
    }
    {
        const { port, manager } = await gatedManager();
        const monitor = await manager.acquire('monitor', { revocable: true });
        const finish = port.hold('open');
        const opening = outcome(monitor.open(115200));
        const taking = manager.acquire('flasher', {});
        await tick();
        finish();
        const flasher = await taking;
        eq('a flash that starts while the monitor opens gets a closed port', [await opening, await outcome(flasher.open(460800)), manager.owner()], ['CYD_FLASH_DISCONNECTED', 'ok', 'flasher']);
    }
    process.off('unhandledRejection', onUnhandled);
}

// ── monitor helpers ──
{
    const ring = P.monitor.createRing(5000);
    for (let i = 1; i <= 5003; i++) ring.push({ id: i });
    eq('the ring keeps 5000 lines', [ring.size(), ring.dropped(), ring.all()[0].id, ring.all()[4999].id], [5000, 3, 4, 5003]);
    ring.clear();
    eq('clear empties the ring', [ring.size(), ring.dropped()], [0, 0]);

    const split = P.monitor.createLineSplitter();
    const enc = new TextEncoder();
    const umlaut = enc.encode('Grüße\n');
    eq('lines split on CRLF and LF', split.push(enc.encode('abc\r\nde')), ['abc']);
    eq('a split line joins the next chunk', split.push(enc.encode('f\n')), ['def']);
    eq('a multi-byte character may be cut between chunks', [...split.push(umlaut.slice(0, 3)), ...split.push(umlaut.slice(3))], ['Grüße']);
    split.push(enc.encode('prompt> '));
    eq('flush returns the partial line', [split.pending(), split.flush(), split.pending()], [true, 'prompt> ', false]);

    const esp32 = 'Backtrace: 0x400d1234:0x3ffb1f50 0x400d5678:0x3ffb1f70 0x40088e2d:0x3ffb1f90 |<-CORRUPTED';
    eq('backtrace PCs of an ESP32 panic', P.monitor.parseBacktrace(esp32), ['0x400d1234', '0x400d5678', '0x40088e2d']);
    eq('backtrace of an ESP32-S3 panic', P.monitor.parseBacktrace('Backtrace: 0x42002A3C:0x3FC9A0E0 0x4037A1B2:0x3FC9A100'), ['0x42002a3c', '0x4037a1b2']);
    eq('other lines have no backtrace', [P.monitor.parseBacktrace('Guru Meditation Error'), P.monitor.parseBacktrace('Backtrace: none')], [[], []]);

    const lines = Array.from({ length: 800 }, (_, i) => 'line ' + i + ' ' + 'x'.repeat(30));
    const text = P.monitor.attachText(lines);
    check('attach keeps at most 16 KiB', new TextEncoder().encode(text).length <= 16384, String(text.length));
    check('attach keeps the newest lines from a line start', text.endsWith(lines[799]) && /^line \d+ x/.test(text));
    eq('short logs are attached whole', P.monitor.attachText(['a', 'b']), 'a\nb');
}

// ── flasher helpers ──
{
    eq('baud fallback 921600 → 460800 → 115200 → none', [P.flasher.nextBaud(921600), P.flasher.nextBaud(460800), P.flasher.nextBaud(115200), P.flasher.nextBaud(9600)], [460800, 115200, 0, 0]);
    eq('chip names are compared normalized', [P.flasher.chipMatches('ESP32', 'esp32'), P.flasher.chipMatches('ESP32-S3', 'esp32s3'), P.flasher.chipMatches('ESP32-S3', 'esp32'), P.flasher.chipMatches('', '')], [true, true, false, false]);
    const random = new Uint8Array(1 << 20);
    for (let i = 0; i < random.length; i += 65536) webcrypto.getRandomValues(random.subarray(i, i + 65536));
    for (const sample of [new Uint8Array(0), new TextEncoder().encode('abc'), new Uint8Array(55), new Uint8Array(64), random]) {
        eq('md5 of ' + sample.length + ' bytes matches node:crypto', P.flasher.md5Hex(sample), createHash('md5').update(sample).digest('hex'));
    }
    const image = new TextEncoder().encode('merged image');
    const sha = createHash('sha256').update(image).digest('hex');
    eq('sha256Hex matches node:crypto', await P.flasher.sha256Hex(image), sha);
    eq('verifyImage accepts matching hashes', await P.flasher.verifyImage(image, sha, sha.toUpperCase()), sha);
    await rejects('verifyImage refuses a wrong record hash', P.flasher.verifyImage(image, 'ab'.repeat(32), sha), 'IMAGE_CHECK');
    await rejects('verifyImage refuses a wrong header', P.flasher.verifyImage(image, sha, '00'), 'IMAGE_CHECK');
    await rejects('verifyImage refuses without any hash', P.flasher.verifyImage(image, '', ''), 'IMAGE_CHECK');
    eq('base64 config blob decodes', Array.from(P.flasher.base64Bytes('QUdDQw==')), [65, 71, 67, 67]);
    P.flasher.rememberFlashed('ccp_1', 'ccb_9');
    eq('the flashed build is remembered per project', [P.flasher.lastFlashed('ccp_1'), P.flasher.lastFlashed('ccp_2')], ['ccb_9', '']);
}

// ── runFlash with a fake esptool ──
function fakeEsptool(plan) {
    const calls = { attempts: [], disconnects: 0, after: [], files: null, progress: [] };
    class Transport { constructor(port) { this.port = port; } async disconnect() { calls.disconnects++; } }
    class ESPLoader {
        constructor(o) {
            this.o = o;
            this.chip = { CHIP_NAME: plan.chip || 'ESP32', readMac: async () => plan.mac || 'aa:bb:cc:dd:ee:ff' };
            calls.attempts.push(o.baudrate);
        }
        async main() {
            if (plan.mainError) throw plan.mainError;
            return 'ESP32-D0WD-V3 (revision v3.1)';
        }
        async flashMd5sum(addr, size) {
            calls.md5sum = [addr, size];
            if (plan.md5sumError) throw plan.md5sumError;
            return plan.partTable ? createHash('md5').update(plan.partTable).digest('hex').toUpperCase() : 'ffffffffffffffffffffffffffffffff';
        }
        async writeFlash(options) {
            calls.files = options.fileArray.map(f => [f.address, f.data.length]);
            calls.data = options.fileArray.map(f => f.data);
            calls.md5 = typeof options.calculateMD5Hash === 'function';
            calls.writes = (calls.writes || 0) + 1;
            if (plan.failAt && plan.failAt.includes(this.o.baudrate)) throw new Error('Timeout waiting for packet header');
            options.fileArray.forEach((f, i) => { options.reportProgress(i, 0, 10); options.reportProgress(i, 5, 10); options.reportProgress(i, 10, 10); });
            if (plan.failAfter) throw new Error('MD5 of file does not match data in flash!');
        }
        async after(mode) { calls.after.push(mode); }
    }
    return { module: { Transport, ESPLoader }, calls };
}
async function flashWith(plan, extra) {
    const port = new FakePort();
    const manager = P.serial.createManager(okEnv(fakeSerial(port)));
    await manager.request();
    const fake = fakeEsptool(plan);
    const progress = [];
    const run = P.flasher.runFlash(Object.assign({
        manager, load: async () => fake.module, image: new Uint8Array(1000), blob: new Uint8Array(4096), blobOffset: 0x3D0000,
        configOffset: 0x3D0000, chip: 'esp32', monitor: true, onProgress: f => progress.push(f), onLog: () => {}
    }, extra || {}));
    return { run, fake, progress, manager };
}
{
    const ok = await flashWith({});
    const result = await ok.run;
    eq('a flash writes the image at 0x0 and the blob at config_offset', ok.fake.calls.files, [[0, 1000], [0x3D0000, 4096]]);
    eq('the first attempt runs at 921600 baud with the ROM at 115200', [result.baud, ok.fake.calls.attempts], [921600, [921600]]);
    check('esptool verifies with MD5', ok.fake.calls.md5 === true);
    check('progress grows to 100 %', ok.progress.every((v, i) => i === 0 || v >= ok.progress[i - 1]) && ok.progress[ok.progress.length - 1] === 1, JSON.stringify(ok.progress));
    eq('with the monitor on, esptool leaves the reset to the monitor', ok.fake.calls.after, ['no_reset_stub']);
    eq('the flasher released the port', ok.manager.owner(), '');

    const plain = await flashWith({}, { monitor: false, blob: null });
    await plain.run;
    eq('without the monitor esptool hard-resets; without a link the config partition is erased', [plain.fake.calls.after, plain.fake.calls.files], [['hard_reset'], [[0, 1000], [0x3D0000, 4096]]]);
    check('I4: the erased config partition is 4 KiB 0xFF', plain.fake.calls.data[1].every(b => b === 0xff));

    const fallback = await flashWith({ failAt: [921600] });
    eq('a failed write falls back to 460800 baud', [(await fallback.run).baud, fallback.fake.calls.attempts, fallback.fake.calls.disconnects], [460800, [921600, 460800], 2]);

    const broken = await flashWith({ failAt: [921600, 460800, 115200] });
    try { await broken.run; check('three failed rates fail the flash', false); } catch (err) {
        eq('three failed rates fail the flash', [broken.fake.calls.attempts, /Timeout/.test(err.message), broken.manager.owner()], [[921600, 460800, 115200], true, '']);
    }

    const wrong = await flashWith({ chip: 'ESP32-S3' });
    await rejects('a wrong chip stops at once', wrong.run, 'CYD_FLASH_WRONG_CHIP');
    eq('a wrong chip does not retry', wrong.fake.calls.attempts, [921600]);

    const changed = await flashWith({}, { checkBoard() { throw Object.assign(new Error('board changed'), { code: 'FLASH_ABORTED' }); } });
    await rejects('a board change during connection stops the flash', changed.run, 'FLASH_ABORTED');
    eq('a board change never writes or retries', [changed.fake.calls.files, changed.fake.calls.attempts, changed.manager.owner()], [null, [921600], '']);

    const unplugged = await flashWith({ mainError: Object.assign(new Error('The device has been lost.'), { name: 'NetworkError' }) });
    await rejects('an unplugged board stops at once', unplugged.run, 'CYD_FLASH_DISCONNECTED');
    eq('an unplugged board does not retry', unplugged.fake.calls.attempts, [921600]);

    // The monitor holds the port: the flash takes it over and gives it back afterwards.
    const port = new FakePort();
    const manager = P.serial.createManager(okEnv(fakeSerial(port)));
    await manager.request();
    let paused = false;
    const mon = await manager.acquire('monitor', { revocable: true, onRevoke: async () => { paused = true; } });
    await mon.open(115200);
    const fake = fakeEsptool({});
    await P.flasher.runFlash({ manager, load: async () => fake.module, image: new Uint8Array(10), configOffset: 0x3D0000, chip: 'esp32', monitor: true });
    const back = await manager.acquire('monitor', { revocable: true });
    await back.open(115200);
    eq('owner handoff monitor → flasher → monitor', [paused, manager.owner(), port.log], [true, 'monitor', ['open 115200', 'close', 'open 115200']]);
}

// ── D1: install modes ──
// merged.bin with a recognisable partition table at 0x8000 (the auto check compares its MD5 with the board's).
const partTable = Uint8Array.from({ length: 0xC00 }, (_, i) => (i * 7 + 3) & 0xff);
const mergedImage = new Uint8Array(0x9000);
mergedImage.set(partTable, 0x8000);
{
    const keep = await flashWith({ mac: 'AA:BB:CC:DD:EE:01', partTable }, { mode: 'keep', image: mergedImage, app: new Uint8Array(700) });
    const result = await keep.run;
    eq('explicit keep checks the partition table before writing', keep.fake.calls.md5sum, [0x8000, 0xC00]);
    eq('D1 keep settings: the app at 0x10000, otadata erased at 0xE000, then the blob', keep.fake.calls.files, [[0x10000, 700], [0xE000, 0x2000], [0x3D0000, 4096]]);
    const otadata = keep.fake.calls.data[1];
    check('D1 keep settings: the otadata entry is a Uint8Array of 8 KiB 0xFF', otadata instanceof Uint8Array && otadata.length === 8192 && otadata.every(b => b === 0xff));
    check('D1 every fileArray entry is a Uint8Array (esptool-js 0.7.0)', keep.fake.calls.data.every(d => d instanceof Uint8Array));
    eq('D1 the result names the mode and the board MAC', [result.mode, result.mac], ['keep', 'aa:bb:cc:dd:ee:01']);
    await rejects('D1 keep settings needs firmware.bin', (await flashWith({ partTable }, { mode: 'keep', image: mergedImage, app: null })).run, 'FLASH_FAILED');
    for (const [label, plan, image] of [
        ['different', {}, mergedImage],
        ['unreadable', { md5sumError: new Error('timeout') }, mergedImage],
        ['truncated', { partTable }, mergedImage.slice(0, 0x8001)]
    ]) {
        let prepared = false;
        const attempt = await flashWith(plan, { mode: 'keep', image, app: new Uint8Array(700), onMode: () => { prepared = true; } });
        await rejects('keep refuses a ' + label + ' table', attempt.run, 'PARTITION_MISMATCH');
        eq('no write, erase, retry or retained port on ' + label, [attempt.fake.calls.files, prepared, attempt.fake.calls.attempts, attempt.manager.owner()], [null, false, [921600], '']);
    }

    P.flasher.rememberBoard('ccp_1', { mac: 'AA:BB:CC:DD:EE:01', chip: 'ESP32', board: 'esp32-2432s028r', device: 'ccd_1' });
    const known = info => P.flasher.knownBoard('ccp_1', { mac: info.mac, chip: 'esp32', board: 'esp32-2432s028r' });
    eq('D1 a board record matches project, MAC, chip and board profile', [
        known({ mac: 'aa:bb:cc:dd:ee:01' }),
        known({ mac: 'aa:bb:cc:dd:ee:02' }),
        P.flasher.knownBoard('ccp_1', { mac: 'aa:bb:cc:dd:ee:01', chip: 'esp32s3', board: 'esp32-2432s028r' }),
        P.flasher.knownBoard('ccp_1', { mac: 'aa:bb:cc:dd:ee:01', chip: 'esp32', board: 'esp32-3248s035c' }),
        P.flasher.knownBoard('ccp_2', { mac: 'aa:bb:cc:dd:ee:01', chip: 'esp32', board: 'esp32-2432s028r' }),
        P.flasher.knownBoard('ccp_1', { mac: '', chip: 'esp32', board: 'esp32-2432s028r' })
    ], [true, false, false, false, false, false]);

    const chosen = [];
    const autoKnown = await flashWith({ mac: 'aa:bb:cc:dd:ee:01', failAt: [921600], partTable }, { mode: 'auto', image: mergedImage, app: new Uint8Array(700), isKnownBoard: known, onMode: m => chosen.push(m) });
    await autoKnown.run;
    eq('D1 automatic keeps the settings of a board this project flashed, decided once across retries', [chosen, autoKnown.fake.calls.files[0], autoKnown.fake.calls.attempts], [['keep'], [0x10000, 700], [921600, 460800]]);
    eq('I1 automatic reads the partition table MD5 from 0x8000 (3 KiB)', autoKnown.fake.calls.md5sum, [0x8000, 0xC00]);
    const autoNew = await flashWith({ mac: 'aa:bb:cc:dd:ee:02', partTable }, { mode: 'auto', image: mergedImage, app: new Uint8Array(700), isKnownBoard: known });
    eq('D1 automatic does a full install on a board new to the project', [(await autoNew.run).mode, autoNew.fake.calls.files], ['full', [[0, 0x9000], [0x3D0000, 4096]]]);
    const forcedFull = await flashWith({ mac: 'aa:bb:cc:dd:ee:01', partTable }, { mode: 'full', image: mergedImage, app: new Uint8Array(700), isKnownBoard: known });
    eq('D1 the user can force a full install on a known board', (await forcedFull.run).mode, 'full');

    // I1: a record that outlived the layout (another tool, a failed full install) must not keep the settings.
    const otherTable = Uint8Array.from(partTable, b => b ^ 0x55);
    const foreign = await flashWith({ mac: 'aa:bb:cc:dd:ee:01', partTable: otherTable }, { mode: 'auto', image: mergedImage, app: new Uint8Array(700), isKnownBoard: known });
    eq('I1 automatic falls back to a full install when the partition table on the board differs', [(await foreign.run).mode, foreign.fake.calls.files[0]], ['full', [0, 0x9000]]);
    const unreadable = await flashWith({ mac: 'aa:bb:cc:dd:ee:01', md5sumError: new Error('timeout') }, { mode: 'auto', image: mergedImage, app: new Uint8Array(700), isKnownBoard: known });
    eq('I1 an unreadable partition table counts as different', (await unreadable.run).mode, 'full');
    const shortImage = await flashWith({ mac: 'aa:bb:cc:dd:ee:01', partTable }, { mode: 'auto', app: new Uint8Array(700), isKnownBoard: known });
    eq('I1 a merged.bin without a partition table counts as different', (await shortImage.run).mode, 'full');

    // I1 + device rows: a full write drops the board from every project's records first; the earlier
    // device of this project is revoked only after the new flash succeeded.
    P.flasher.rememberBoard('ccp_r', { mac: 'aa:bb:cc:dd:ee:07', chip: 'esp32', board: 'b1', device: 'ccd_old' });
    P.flasher.rememberBoard('ccp_s', { mac: 'aa:bb:cc:dd:ee:07', chip: 'esp32', board: 'b1', device: 'ccd_s' });
    eq('I1 a keep write leaves the records and reports the earlier device', [P.flasher.prepareWrite('ccp_r', 'keep', 'aa:bb:cc:dd:ee:07'), P.flasher.knownBoard('ccp_r', { mac: 'aa:bb:cc:dd:ee:07', chip: 'esp32', board: 'b1' })], ['ccd_old', true]);
    const previous = P.flasher.prepareWrite('ccp_r', 'full', 'aa:bb:cc:dd:ee:07');
    eq('I1 a full write forgets the board in every project before it starts', [previous,
        P.flasher.knownBoard('ccp_r', { mac: 'aa:bb:cc:dd:ee:07', chip: 'esp32', board: 'b1' }),
        P.flasher.knownBoard('ccp_s', { mac: 'aa:bb:cc:dd:ee:07', chip: 'esp32', board: 'b1' })], ['ccd_old', false, false]);
    const revoked = [];
    const revoke = async id => { revoked.push(id); };
    const recorded = P.flasher.recordFlash({ projectId: 'ccp_r', buildId: 'ccb_2', result: { mac: 'aa:bb:cc:dd:ee:07' }, chip: 'esp32', board: 'b1', device: 'ccd_new', previousDevice: previous, revoke });
    await tick();
    eq('device rows: a successful flash re-adds the record and revokes the earlier device', [recorded, revoked, P.flasher.boardRecord('ccp_r', 'AA:BB:CC:DD:EE:07').device, P.flasher.lastFlashed('ccp_r')], ['ccd_old', ['ccd_old'], 'ccd_new', 'ccb_2']);
    revoked.length = 0;
    P.flasher.recordFlash({ projectId: 'ccp_r', buildId: 'ccb_3', result: { mac: 'aa:bb:cc:dd:ee:07' }, chip: 'esp32', board: 'b1', device: 'ccd_new', previousDevice: 'ccd_new', revoke });
    await tick();
    eq('device rows: the device just written is never revoked', revoked, []);
    const failedMode = [];
    const failing = await flashWith({ mac: 'aa:bb:cc:dd:ee:08', failAt: [921600, 460800, 115200] }, { onMode: (m, info) => failedMode.push(P.flasher.prepareWrite('ccp_r', m, info.mac)) });
    try { await failing.run; } catch (_) { /* expected */ }
    eq('device rows: a failed flash records nothing (no revoke path runs)', [failedMode.length, P.flasher.boardRecord('ccp_r', 'aa:bb:cc:dd:ee:08')], [1, null]);
}

// ── I4: the config partition always gets rewritten, and only at a valid offset ──
{
    const enc = new TextEncoder();
    const linked = new Uint8Array(4096);
    linked.set(enc.encode('...' + '/api/cyd-creator/device/heartbeat' + '\0'), 1000);
    eq('I4 the build image tells whether it has the AuraGo link', [P.flasher.hasLink(linked), P.flasher.hasLink(new Uint8Array(4096)), P.flasher.hasLink(enc.encode('/api/cyd-creator/device/heartbea')), P.flasher.hasLink(null)], [true, false, false, false]);
    await rejects('I4 a blob without a config offset is refused (0 would hit the bootloader)', (await flashWith({}, { blobOffset: 0 })).run, 'FLASH_FAILED');
    await rejects('I4 an erase without the board config offset is refused', (await flashWith({}, { blob: null, configOffset: undefined })).run, 'FLASH_FAILED');
    const zero = await flashWith({}, { blob: null, configOffset: 0 });
    await rejects('I4 a zero board config offset is refused before anything is written', zero.run, 'FLASH_FAILED');
    eq('…nothing was written', zero.fake.calls.files, null);
    const keepErase = await flashWith({ partTable }, { mode: 'keep', image: mergedImage, app: new Uint8Array(700), blob: null, configOffset: 0xC90000 });
    await keepErase.run;
    eq('I4 keep settings without a link erases the config partition too', keepErase.fake.calls.files, [[0x10000, 700], [0xE000, 0x2000], [0xC90000, 4096]]);
}

// ── I2/I3: a window closed mid-flash, and the board never stays in the flasher stub ──
{
    let closed = false;
    const torn = await flashWith({}, {
        aborted: () => closed,
        onProgress: (fraction, phase) => { if (phase === 'write' && fraction > 0) closed = true; }
    });
    const tornResult = await torn.run;
    eq('I3 closing the window mid-write finishes the write, hard-resets and frees the port', [tornResult.after, torn.fake.calls.files.length, torn.fake.calls.after, torn.manager.owner()], ['hard_reset', 2, ['hard_reset'], '']);
    let closedLate = false;
    const retry = await flashWith({ failAt: [921600] }, {
        aborted: () => closedLate,
        onProgress: (fraction, phase) => { if (phase === 'write') closedLate = true; }
    });
    eq('I3 a started write is completed at the next baud rate even after the window closed', [(await retry.run).baud, retry.fake.calls.writes], [460800, 2]);
    const early = await flashWith({}, { aborted: () => true });
    await rejects('a flash whose window is already gone never connects', early.run, 'FLASH_ABORTED');
    eq('…and releases the port without an attempt', [early.fake.calls.attempts, early.manager.owner()], [[], '']);
    let afterConnect = false;
    const beforeWrite = await flashWith({}, { aborted: () => afterConnect, onProgress: (f, phase) => { if (phase === 'connect') afterConnect = true; } });
    await rejects('a window closed before the first write stops the flash', beforeWrite.run, 'FLASH_ABORTED');
    eq('…without writing anything', beforeWrite.fake.calls.files, null);

    const late = await flashWith({ failAfter: true, failAt: [] });
    try { await late.run; check('I3 a failure after the blob transfer reports blobWritten', false, 'resolved'); } catch (err) {
        check('I3 a failure after the blob transfer reports blobWritten (the device is kept)', err.blobWritten === true, JSON.stringify(err.blobWritten));
    }
    const before = await flashWith({ failAt: [921600, 460800, 115200] });
    try { await before.run; } catch (err) {
        check('I3 a failure before the transfer does not report blobWritten (the device is revoked)', err.blobWritten === false, JSON.stringify(err.blobWritten));
    }

    // I2: the hand-off resets the board whenever the monitor cannot take over.
    const handOffWith = async (opts) => {
        const port = new FakePort();
        const manager = P.serial.createManager(okEnv(fakeSerial(port)));
        await manager.request();
        const how = await P.flasher.handOff(Object.assign({ result: { after: 'no_reset_stub' }, aborted: () => false, manager }, opts));
        return [how, port.signals.length, port.opened, manager.owner()];
    };
    const monitorOk = { connect: async () => true };
    const dock = { show() {} };
    eq('I2 the monitor takes the board over when it can', await handOffWith({ monitor: monitorOk, dock }), ['monitor', 0, false, '']);
    eq('I2 no monitor: one RTS reset through a short lease', await handOffWith({ monitor: null, dock }), ['reset', 3, false, '']);
    eq('I2 the monitor failed to connect: one RTS reset', await handOffWith({ monitor: { connect: async () => false }, dock }), ['reset', 3, false, '']);
    eq('I2 the window closed after the write: one RTS reset, the monitor is not touched', await handOffWith({ monitor: { connect: async () => { throw new Error('touched'); } }, dock, aborted: () => true }), ['reset', 3, false, '']);
    eq('I2 a hard-reset flash needs no hand-off', await handOffWith({ result: { after: 'hard_reset' }, monitor: null, dock: null }), ['', 0, false, '']);
}

// ── devices: the rollback hint; transfer: a refused ZIP import names its reason ──
{
    const words = {
        'cyd_creator.devices.error_rolled_back': 'Rolled back.',
        'cyd_creator.devices.rollback_hint': 'Same build again needs a restart.',
        'cyd_creator.devices.error_failed': 'Failed: {{reason}}',
        'cyd_creator.transfer.importing': 'Importing {{name}}',
        'cyd_creator.transfer.limit_asset_bytes': 'Images over {{size}}.',
        'cyd_creator.transfer.limit_app_files': 'Too many source files.',
        'cyd_creator.error.CYD_IMPORT_INVALID': 'Not an export.',
        'cyd_creator.error.CYD_TEMPLATE_TOO_NEW': 'Too new.'
    };
    Object.assign(sandbox.window.I18N, words);
    const t = P.i18n({});
    eq('a rollback explains that re-picking the failed build waits for a restart',
        P.devices.errorText(t, 'rolled_back: rolled back from ccb_2'), 'Rolled back. (rolled back from ccb_2) Same build again needs a restart.');
    eq('a rollback without detail still carries the hint', P.devices.errorText(t, 'rolled_back'), 'Rolled back. Same build again needs a restart.');
    eq('a failed download has no rollback hint', P.devices.errorText(t, 'failed: http 404'), 'Failed: http 404');

    const notes = [];
    const inst = { t, readonly: false, notify: (kind, text) => notes.push([kind, text]) };
    const realImport = P.api.importZip;
    const realPick = P.transfer.pickFile;
    P.transfer.pickFile = async () => ({ name: 'wetter.zip' });
    const refuse = async details => {
        P.api.importZip = async () => { throw new P.api.ApiError(422, 'CYD_IMPORT_INVALID', 'refused', details); };
        notes.length = 0;
        const result = await P.transfer.importZip(inst);
        return [result, notes.at(-1)];
    };
    eq('import: images over the asset budget name the limit', await refuse({ reason: 'asset', limit: 'asset_bytes', max: 16 * 1024 * 1024, path: 'assets/big.png' }),
        [null, ['error', 'Images over 16 MiB.']]);
    eq('import: too many source files use the src/app limit sentence', await refuse({ reason: 'app_files', limit: 64 }), [null, ['error', 'Too many source files.']]);
    eq('import: a letter-case clash names the path', await refuse({ reason: 'app_files', path: 'src/app/Lib/a.cpp', existing: 'src/app/lib' }),
        [null, ['error', 'Not an export. (src/app/Lib/a.cpp)']]);
    eq('import: an unknown board names the board', await refuse({ reason: 'board', board: 'esp32-foo' }), [null, ['error', 'Not an export. (esp32-foo)']]);
    eq('import: not a ZIP shows the generic sentence', await refuse({ reason: 'not_zip' }), [null, ['error', 'Not an export.']]);
    P.api.importZip = async () => { throw new P.api.ApiError(422, 'CYD_TEMPLATE_TOO_NEW', 'too new', {}); };
    await rejects('import: other refusals reach the caller', P.transfer.importZip(inst), 'CYD_TEMPLATE_TOO_NEW');
    P.api.importZip = async file => ({ id: 'ccp_9', name: file.name });
    eq('import: a good archive returns the new project', [await P.transfer.importZip(inst), notes.at(-1)], [{ id: 'ccp_9', name: 'wetter.zip' }, ['info', 'Importing wetter.zip']]);
    await rejects('import: read-only users cannot import', P.transfer.importZip(Object.assign({}, inst, { readonly: true })), 'CYD_READONLY');
    P.api.importZip = realImport;
    P.transfer.pickFile = realPick;
    Object.keys(words).forEach(key => delete sandbox.window.I18N[key]);
}

if (failures) {
    console.log(failures + ' check(s) failed');
    process.exit(1);
}
console.log('all CYD Creator flash checks passed');

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { board } from '../ui/testdata/espsdr-fixture.mjs';
import '../ui/js/vendor/espsdr/radio.js';
import '../ui/js/vendor/espsdr/transport.js';
import '../ui/js/desktop/apps/firmware-md5.js';

const ui = new URL('../ui/', import.meta.url);
const read = path => readFile(new URL(path, ui));
for (const part of ['firmware', 'profiles', 'transports', 'esp', 'session']) {
    await import('../ui/js/desktop/apps/turboflash/' + part + '.js');
}
for (const part of ['firmware', 'scope']) await import('../ui/js/desktop/apps/espsdr/' + part + '.js');
const { ESPReceiver: R, ESPDesktop: E, AuraTurboFlash: TF } = globalThis;
const profiles = TF.profiles.filter(p => p.driver === 'esp');
const driver = TF.openESP;
const workerCode = (await read('js/desktop/apps/espsdr/dsp-worker.js')).toString();
const deviceError = code => e => e.code === code;

globalThis.AuraLazyAssets = { versionedURL: path => path };
Object.defineProperty(globalThis.navigator, 'serial', { value: new EventTarget() });
Object.defineProperty(globalThis.navigator, 'usb', { value: new EventTarget() });
Object.defineProperty(globalThis, 'isSecureContext', { value: true });
let corrupt = '';
globalThis.fetch = async path => {
    assert.ok(path.startsWith('/js/vendor/espsdr/firmware/'));
    const bytes = await read(path.slice(1));
    if (corrupt && path.endsWith(corrupt)) bytes[300] ^= 0x80;
    return new Response(bytes);
};

function processFrame(data) {
    let output;
    const self = { location: { search: '?v=1' }, postMessage: value => { output = value; }, ESPReceiver: R };
    runInNewContext(workerCode, { self, importScripts: path => assert.equal(path, '/js/vendor/espsdr/radio.js?v=1') });
    self.onmessage({ data });
    return output;
}

test('all burst profiles negotiate, tune and release. Signed IQ8 and packed IQ10 retain positive frequency', async () => {
    assert.equal(profiles.length, 10);
    for (const profile of profiles) {
        const radio = new R.BurstSerialRadio();
        const port = board(profile.title.split('-').at(-1), false);
        await radio.connect({ port });
        try {
            assert.equal(radio.deviceName, profile.title);
            assert.equal(radio.canStreamSpectrum, false);
            await assert.rejects(radio.setGpio(3, '1'), /Invalid GPIO/);
            await radio.setGpio(2, '1');
            assert.equal(radio.gpioPins[0].state, '1');
            for (const bits of [8, 10]) {
                const config = { frequency: 2442, gainMode: 'HARDWARE', gain: 40, rate: 80000000, fft: 1024, bits };
                const result = await radio.capture(config);
                const { bins } = processFrame({ ...result, config });
                assert.equal(R.argmax(bins), 640);
                assert.ok(Math.abs(bins[640] + 6) < 0.1);
            }
        } finally {
            await radio.close();
        }
        assert.equal(port.commands.at(-1), 'RELEASE');
        assert.equal(port.closed, true);
    }
});

test('fragmented chip spectra, CRC errors, stop recovery, correct bin order and channel centers', () => {
    const decoder = new R.SpectrumDecoder(1024);
    const frame = board().frame();
    const wrong = frame.slice();
    wrong[200]++;
    decoder.feed(wrong);
    decoder.feed(frame.slice(0, 343));
    const [valid] = decoder.feed(frame.slice(343));
    assert.equal(decoder.crcErrors, 1);
    valid.bins.fill(0);
    valid.bins[1024 - 128] = 100;
    const result = processFrame({ config: {}, bytes: valid.bins, header: valid.header, n: 1024 });
    assert.equal(R.argmax(result.bins), 640);
    assert.ok(Math.abs(result.bins[640] + 34.3) < 0.01);
    const stop = new TextEncoder().encode('SPECEND 0 0 0 0 0 0 0 0 0 0 0 0\n');
    assert.equal(decoder.feed(stop)[0].status, 0);
    assert.deepEqual(E.channels(false).at(-1), [14, 2484]);
    assert.deepEqual(E.channels(true).find(([n]) => n === 100), [100, 5500]);
});

test('WebUSB claims only Espressif CDC and cancels outstanding reads on close', async () => {
    assert.throws(() => new ESPNativeUSBPort({ vendorId: 0x1a86 }));
    const claimed = [];
    function iface(n, cls, endpoints = []) {
        const alternate = { alternateSetting: 0, interfaceClass: cls, interfaceSubclass: 2, endpoints };
        return { interfaceNumber: n, alternate, alternates: [alternate] };
    }
    const ends = ['in','out'].map(direction => ({ direction, type: 'bulk', endpointNumber: 1, packetSize: 64 }));
    const pending = [];
    const usb = {
        vendorId: 0x303a, productId: 0x1001, configuration: { interfaces: [iface(0, 255), iface(1, 2), iface(2, 10, ends)] },
        async open() {}, async claimInterface(n) { claimed.push(n); },
        async controlTransferOut({ index }) { assert.equal(index, 1); return { status: 'ok' }; },
        transferIn() { return new Promise(resolve => pending.push(resolve)); },
        async transferOut(end, bytes) { return { status: 'ok', bytesWritten: bytes.length }; },
        async close() { for (const resolve of pending) resolve({ status: 'stall' }); }
    };
    const port = new ESPNativeUSBPort(usb);
    await port.open({ baudRate: 2000000 });
    assert.deepEqual(claimed, [1,2]);
    const reader = port.readable.getReader();
    const waiting = reader.read();
    await reader.cancel();
    assert.equal((await waiting).done, true);
    assert.equal(port.readable, null);
    await port.close();
});

// Exercise the production TurboFlash path with a RAM-backed ROM and stub.
async function install(target, overrides = {}) {
    const state = { writes: 0, reset: false, confirmed: false, cleanup: false };
    const memory = new Uint8Array(4 * 1048576).fill(0x5a);
    const controller = new AbortController();
    class Transport {
        connect() {} write() {} setDTR() {} setRTS() {} setSignals() {} changeBaudrate() {}
        setDeviceLostCallback() {} flushInput() {}
        disconnect() { state.cleanup = true; }
    }
    class ESPLoader {
        chip = { CHIP_NAME: overrides.chip || target.title, getCrystalFreq: () => overrides.crystal || 26 };
        async detectChip() {}
        async readReg() { return 0; }
        async getSecurityInfo() { return { parsedFlags: { SECURE_BOOT_EN: overrides.secure }, flashCryptCnt: 0 }; }
        async runStub() { this.IS_STUB = true; }
        async changeBaud() { state.baud = true; }
        async detectFlashSize() { return '4MB'; }
        flashSizeBytes() { return overrides.capacity || memory.length; }
        async readFlash(address, length) { return memory.slice(address, address + length); }
        async writeFlash({ fileArray, eraseAll }) {
            assert.equal(eraseAll, false);
            assert.equal(state.confirmed, true);
            state.writes++;
            for (const file of fileArray) memory.set(file.data, file.address);
            if (overrides.interrupt) controller.abort(new TF.FlashError('disconnected'));
        }
        async flashMd5sum(address, size) {
            return overrides.mismatch ? 'bad' : AuraFirmwareMD5(memory.slice(address, address + size));
        }
        async after() { state.reset = true; }
    }
    TF.openESP = (...args) => driver(...args, async () => ({ Transport, ESPLoader }));
    corrupt = overrides.corrupt || '';
    try {
        const usb = !!overrides.usb;
        const port = usb ? new ESPNativeUSBPort({ vendorId: 0x303a }) : { getInfo: () => ({ usbVendorId: 0x10c4 }) };
        await E.install(port, usb ? 'usb' : 'serial', {
            signal: controller.signal, progress() {}, stop: code => controller.abort(new TF.FlashError(code)),
            authorize: () => state.confirmed && overrides.revoked ? 'serial_off' : '',
            consent(variant) {
                assert.equal(target.title, variant.chip);
                assert.equal(variant.parts.length, 3);
                if (overrides.cancel) return false;
                state.confirmed = true;
                return true;
            }
        });
        assert.equal(state.writes, 1);
        assert.equal(state.reset, true);
        assert.equal(!!state.baud, !usb);
        const variant = (await E.catalog()).variants[target.espChip.toLowerCase()];
        for (const { name, size, offset, md5 } of variant.parts) {
            assert.equal(AuraFirmwareMD5(memory.slice(offset, offset + size)), md5, name);
            assert.equal(memory[offset + size], 0x5a, 'preserve adjacent bytes');
        }
    } catch (error) {
        assert.equal(state.writes, overrides.interrupt || overrides.mismatch ? 1 : 0);
        assert.equal(state.reset, false);
        throw error;
    } finally {
        TF.openESP = driver;
        corrupt = '';
        assert.equal(state.cleanup, true);
    }
}

test('ten verified multi-part images through TurboFlash, including the native USB path', async () => {
    assert.equal(Object.keys((await E.catalog()).variants).length, 10);
    for (const profile of profiles) await install(profile);
    await install(profiles.find(p => p.title === 'ESP32-S3'), { usb: true });
});

test('reject unsafe flash jobs before mutation, never retry uncertain writes', async () => {
    const c2 = profiles.find(p => p.title === 'ESP32-C2');
    const s2 = profiles.find(p => p.title === 'ESP32-S2');
    for (const [options, code] of [
        [{ chip: 'ESP32-P4' }, 'wrong_chip'], [{ crystal: 40 }, 'crystal'], [{ secure: true }, 'protected'],
        [{ capacity: 1048576 }, 'small'], [{ corrupt: 'manifest.json' }, 'integrity'],
        [{ corrupt: '2-esp_sdr.bin' }, 'integrity'], [{ cancel: true }, 'cancelled'],
        [{ revoked: true }, 'serial_off'], [{ usb: true }, 'wrong_chip'],
        [{ interrupt: true }, 'disconnected'], [{ mismatch: true }, 'verify']
    ]) await assert.rejects(install(c2, options), deviceError(code));
    await assert.rejects(install(s2, { capacity: 2097152 }), deviceError('small'));
});

test('opening ESPSDR first still allows a late-loaded TurboFlash AVR driver to flash and verify', async () => {
    const { unoDevice } = await import('../ui/testdata/turboflash-serial-fixture.mjs');
    await import('../ui/js/desktop/apps/turboflash/avr.js');
    const uno = unoDevice(), controller = new AbortController();
    const profile = TF.profiles.find(p => p.id === 'uno');
    const bytes = new Uint8Array([5, 6, 7]);
    await TF.flash({
        profile, device: uno.port, navigator, signal: controller.signal, progress() {}, authorize: () => '',
        stop: code => controller.abort(new TF.FlashError(code)),
        plan: TF.planFirmware(profile, [{ address: 0, bytes }])
    });
    assert.equal(uno.writes, 1);
    assert.deepEqual(uno.bytes.slice(0, 3), bytes);
});

test('all ESPSDR languages have the full key set and localized instructions', async () => {
    const dir = new URL('lang/espsdr/', ui);
    const files = await readdir(dir);
    assert.equal(files.length, 16);
    const en = JSON.parse(await readFile(new URL('en.json', dir)));
    for (const file of files) {
        const dict = JSON.parse(await readFile(new URL(file, dir)));
        assert.deepEqual(Object.keys(dict), Object.keys(en));
        if (file !== 'en.json') assert.notEqual(dict['espsdr.replace'], en['espsdr.replace']);
        assert.ok(Object.values(dict).every(s => s.trim()));
    }
});

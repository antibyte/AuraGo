import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { serialDevice, unoDevice } from '../ui/testdata/turboflash-serial-fixture.mjs';
import '../ui/js/desktop/apps/firmware-md5.js';

for (const name of ['firmware', 'profiles', 'transports', 'avr', 'updi', 'stm32-rom', 'swd', 'esp', 'session']) {
    await import('../ui/js/desktop/apps/turboflash/' + name + '.js');
}
const TF = globalThis.AuraTurboFlash;
const profile = id => TF.profiles.find(candidate => candidate.id === id);
const codes = code => error => error.code === code;
const image = (address, bytes) => ({ address, bytes: Uint8Array.from(bytes) });
const signature = [0x1e, 0x95, 0x0f];

function run(id, device, parts, extras = {}) {
    const selected = profile(id);
    const controller = new AbortController();
    return TF.flash({
        profile: selected, device, plan: TF.planFirmware(selected, parts), signal: controller.signal,
        stop: code => controller.abort(new TF.FlashError(code)),
        progress() {}, authorize: () => '',
        navigator: { [selected.transport]: new EventTarget() },
        ...extras
    });
}

function usbDevice(vendorId, productId, alternate, handle) {
    const device = {
        vendorId, productId, closes: 0,
        configuration: { interfaces: [{ interfaceNumber: 0, alternates: [alternate] }] },
        async open() {},
        async close() { this.closes++; },
        async claimInterface(number) { assert.equal(number, 0); },
        async selectAlternateInterface(number, setting) { assert.equal(number, 0); assert.equal(setting, 0); },
        async controlTransferIn(setup, length) {
            const bytes = Uint8Array.from(handle(setup, length));
            return { status: 'ok', data: new DataView(bytes.buffer) };
        },
        async controlTransferOut(setup, bytes) {
            handle(setup, bytes);
            return { status: 'ok', bytesWritten: bytes.length };
        }
    };
    return device;
}

test('Intel HEX handles extended addresses, rejects corrupt data and never targets reserved flash', () => {
    assert.deepEqual(TF.parseHEX(':020000040800F2\n:0400100001020304E2\n:00000001FF'),
        [image(0x08000010, [1, 2, 3, 4])]);
    assert.throws(() => TF.parseHEX(':0400100001020304EF\n:00000001FF'), codes('hex'));
    assert.throws(() => TF.parseHEX(':0400100001020304E2'), codes('hex'));
    assert.throws(() => TF.planFirmware(profile('uno'), [image(32256, [1])]), codes('range'));
    assert.throws(() => TF.planFirmware(profile('uno'), [image(0, [1, 2]), image(1, [9])]), codes('overlap'));
    const header = new Uint8Array(24);
    header.set([0xe9, 1]);
    header[12] = 9;
    assert.throws(() => TF.checkESPImages(profile('esp32-c3'), [image(0, header)]), codes('wrong_image'));
});

test('hardware grants are independent and require a secure writable top-level Desktop', () => {
    const environment = { navigator: { serial: {}, usb: {} }, document: {}, isSecureContext: true };
    environment.top = environment;
    const policy = { enabled: true, serial_browser_enabled: true };
    assert.equal(TF.availability(profile('uno'), policy, environment), '');
    assert.equal(TF.availability(profile('f103-stlink'), policy, environment), 'usb_off');
    assert.equal(TF.availability(profile('uno'), { ...policy, readonly: true }, environment), 'readonly');
    assert.equal(TF.availability(profile('uno'), policy, { ...environment, top: null }), 'secure');
});

test('STK500v1 preserves untouched page bytes, reads back and releases the port', async () => {
    const uno = unoDevice();
    const phases = [];
    await run('uno', uno.port, [image(4, [1, 2, 3])], { progress: stage => phases.push(stage) });
    assert.equal(uno.writes, 1);
    assert.equal(uno.port.closes, 1);
    assert.deepEqual([...uno.bytes.subarray(2, 9)], [0xa6, 0xa6, 1, 2, 3, 0xa6, 0xa6]);
    assert.ok(phases.includes('verify'));
});

test('wrong chip and denied policy prevent writes, verification failure reports modified flash', async () => {
    const wrong = unoDevice({ signature: [1, 2, 3] });
    await assert.rejects(run('uno', wrong.port, [image(0, [1])]), codes('wrong_chip'));
    assert.equal(wrong.writes, 0);
    assert.equal(wrong.port.closes, 1);
    await assert.rejects(run('uno', wrong.port, [image(0, [1])], { authorize: () => 'serial_off' }), codes('serial_off'));
    assert.equal(wrong.port.opens, 1);
    const corrupt = unoDevice({ corrupt: true });
    await assert.rejects(run('uno', corrupt.port, [image(0, [1])]), error =>
        error.code === 'verify' && error.modified && !error.verified);
    assert.equal(corrupt.port.closes, 1);
});

test('aborting in a write records interruption and the next job can acquire the port', async () => {
    const controller = new AbortController();
    const interrupted = unoDevice({ onWrite: () => controller.abort(new TF.FlashError('serial_off')) });
    await assert.rejects(run('uno', interrupted.port, [image(0, [1])], { signal: controller.signal }),
        error => error.code === 'serial_off' && error.modified);
    assert.equal(interrupted.port.closes, 1);
    const next = unoDevice();
    await run('uno', next.port, [image(0, [8])]);
    assert.equal(next.bytes[0], 8);
});

test('STK500v2 frames carry the Mega2560 word address beyond the low bank', async () => {
    const memory = new Uint8Array(262144).fill(255);
    let position;
    const port = serialDevice(packet => {
        assert.equal(packet[0], 0x1b);
        assert.equal(packet.reduce((x, byte) => x ^ byte, 0), 0);
        const [command, ...data] = packet.slice(5, -1);
        let response = [];
        if (command === 0x1b) response = [[0x1e, 0x98, 1][data[3]], 0];
        if (command === 0x06) {
            assert.equal(data[0], 0x80);
            position = (data[1] * 65536 + data[2] * 256 + data[3]) * 2;
        }
        if (command === 0x13) memory.set(data.slice(9), position);
        if (command === 0x14) response = [...memory.slice(position, position + 256), 0];
        return TF.stk2Frame(packet[1], [command, 0, ...response]);
    });
    await run('mega', port, [image(0x22000, [0x31, 0x27])]);
    assert.equal(memory[0x22001], 0x27);
    assert.equal(memory[0x2001], 255);
});

test('AVR109 uses the bootloader port and its flash block protocol', async () => {
    const flash = new Uint8Array(128).fill(255);
    let requested = 0;
    const boot = serialDevice(([command, hi, lo, memory, ...data]) => {
        if (command === 0x73) return [0x87, 0x95, 0x1e];
        if (command === 0x62) return [0x59, 0, 128];
        if (command === 0x67) return flash;
        if (command === 0x42) {
            assert.deepEqual([hi, lo, memory], [0, 128, 0x46]);
            flash.set(data);
        }
        return [13];
    }, { usbVendorId: 0x2341, usbProductId: 0x0036 });
    const runtime = serialDevice(() => [], { usbVendorId: 0x2341, usbProductId: 0x8036 });
    await run('leonardo', runtime, [image(0, [9, 4])], {
        pickBootloader: async () => { requested++; return boot; }
    });
    // The test simulates the distinct USB identity returned by the browser.
    assert.equal(requested, 1);
    assert.equal(runtime.closes, 1);
    assert.equal(boot.closes, 1);
    assert.deepEqual([...flash.slice(0, 2)], [9, 4]);
});

test('USBasp requires separate chip erase consent and verifies ISP flash', async () => {
    const flash = new Uint8Array(32768).fill(0);
    let erases = 0;
    const device = usbDevice(0x16c0, 0x05dc, { interfaceClass: 255 }, (setup, body) => {
        switch (setup.request) {
            case 1:
            case 2:
            case 9:
                return [];
            case 10:
            case 5:
                return [0];
            case 3:
                if (setup.value === 0x80ac) { flash.fill(255); erases++; }
                return [0, 0, 0, signature[setup.index] || 0];
            case 4:
                return flash.slice(setup.value, setup.value + body);
            case 6:
                assert.equal(setup.index, 0x0380);
                flash.set(body, setup.value);
                return [];
            default:
                throw new Error('Unknown USBasp request');
        }
    });
    await assert.rejects(run('328p-isp', device, [image(0, [5])]), codes('erase_consent'));
    assert.equal(erases, 0);
    await run('328p-isp', device, [image(0, [5])], { confirmedErase: true });
    assert.equal(erases, 1);
    assert.equal(flash[0], 5);
    assert.equal(flash[1024], 255);
    assert.equal(device.closes, 1);
});

test('STM32 DFU checks the profile geometry, erases one sector, uploads data and manifests the download', async () => {
    const start = 0x08000000;
    const flash = new Uint8Array(16384).fill(37);
    let address = start;
    let state = 2;
    let erases = 0;
    let manifested = 0;
    const alternate = {
        interfaceClass: 0xfe, interfaceSubclass: 1, interfaceProtocol: 2, alternateSetting: 0,
        interfaceName: '@Internal Flash /0x08000000/04*016Kg,01*064Kg,03*128Kg'
    };
    const device = usbDevice(0x0483, 0xdf11, alternate, ({ request, value }, data) => {
        if (request === 3) {
            if (state === 6) state = 7;
            else if (state === 7) state = 8;
            return [0, 0, 0, 0, state, 0];
        }
        if (request === 2) { state = 9; return flash.slice(address - start, address - start + data); }
        if (request === 6) { state = 2; return []; }
        if (request !== 1) throw new Error('Unexpected DFU request');
        if (value === 0 && data.length === 0) {
            manifested++;
            state = 6;
            return [];
        }
        state = 5;
        if (value === 2) flash.set(data, address - start);
        else {
            const target = new DataView(data.buffer).getUint32(1, true);
            if (data[0] === 0x21) address = target;
            else if (data[0] === 0x41) { assert.equal(target, start); flash.fill(255); erases++; }
            else throw new Error('Invalid DfuSe command');
        }
        return [];
    });
    const result = await run('f411-dfu', device, [image(start + 3, [0xab])]);
    assert.equal(result.manualReset, true);
    assert.equal(erases, 1);
    assert.equal(manifested, 1);
    assert.deepEqual([...flash.slice(2, 5)], [37, 0xab, 37]);
    alternate.interfaceName = '@Internal Flash /0x08000000/01*016Kg';
    await assert.rejects(run('f411-dfu', device, [image(start, [1])]), codes('layout'));
    assert.equal(erases, 1);
    assert.equal(manifested, 1);
});

test('ESP adapter checks protection, preserves image parameters and verifies the device MD5', async () => {
    let writes = 0;
    let stubStarted = 0;
    let corruption = false;
    let secure = false;
    let chip = 'ESP32-C3';
    let loaderOptions;
    const cleanup = [];
    class Transport {
        connect() {}
        write() {}
        setDTR() {}
        setRTS() {}
        setSignals() {}
        changeBaudrate() {}
        setDeviceLostCallback() {}
        disconnect() {}
    }
    class ESPLoader {
        constructor(options) { loaderOptions = options; }
        chip = { CHIP_NAME: chip };
        async detectChip() {}
        async getSecurityInfo() { return { flashCryptCnt: secure ? 1 : 0, parsedFlags: {} }; }
        async runStub() { this.IS_STUB = true; stubStarted++; }
        async detectFlashSize() { return '4MB'; }
        flashSizeBytes(size) { assert.equal(size, '4MB'); return 4 * 1024 * 1024; }
        async writeFlash(options) {
            writes++;
            assert.equal(options.flashSize, 'keep');
            assert.equal(options.eraseAll, false);
            assert.equal(options.fileArray[0].address, 0x10000);
            this.bytes = options.fileArray[0].data;
        }
        async flashMd5sum(address, size) {
            assert.equal(address, 0x10000);
            assert.equal(size, 4096);
            return corruption ? 'corrupted' : globalThis.AuraFirmwareMD5(this.bytes);
        }
    }
    const job = { check() {}, writing() {}, defer: fn => cleanup.push(fn) };
    const load = async () => ({ Transport, ESPLoader });
    const selected = profile('esp32-c3');
    const pages = [image(0x10000, new Uint8Array(4096).fill(17))];
    const adapter = await TF.openESP(selected, {}, job, load);
    assert.equal(loaderOptions.baudrate, 460800);
    assert.equal(loaderOptions.romBaudrate, 115200);
    assert.ok(TF.espWriteTimeout(16 * 1024 * 1024) > 400000);
    assert.ok(TF.espWriteTimeout(1024 * 1024) >= 120000);
    assert.equal(adapter.capacity, 4 * 1024 * 1024);
    await adapter.program(pages, () => {});
    await adapter.verify(pages, () => {});
    corruption = true;
    await assert.rejects(adapter.verify(pages, () => {}), codes('verify'));
    secure = true;
    await assert.rejects(TF.openESP(selected, {}, job, load), codes('protected'));
    chip = 'ESP32-S3';
    await assert.rejects(TF.openESP(selected, {}, job, load), codes('wrong_chip'));
    assert.equal(stubStarted, 1);
    assert.equal(writes, 1);
});

test('STM32 UART checks the chip and its capacity, then writes and reads back one page', async () => {
    const start = 0x08000000;
    const flash = new Uint8Array(1024).fill(91);
    const commands = [0, 2, 0x11, 0x21, 0x31, 0x44];
    let active;
    let address;
    let erases = 0;
    const port = serialDevice(bytes => {
        if (bytes.length === 1 && bytes[0] === 0x7f) return [0x79];
        assert.equal(bytes.reduce((sum, byte) => sum ^ byte, 0), active === 'length' || !active ? 255 : 0);
        if (!active) {
            if (bytes[0] === 0) return [0x79, commands.length, 0x31, ...commands, 0x79];
            if (bytes[0] === 2) return [0x79, 1, 4, 0x10, 0x79];
            active = bytes[0] === 0x44 ? 'erase' : bytes[0];
            return [0x79];
        }
        if (active === 'erase') {
            assert.deepEqual(bytes, [0, 0, 0, 0, 0]);
            flash.fill(255);
            erases++;
            active = null;
        } else if (active === 'length') {
            const data = address === 0x1ffff7e0 ? [64, 0] : flash.slice(address - start, address - start + bytes[0] + 1);
            active = null;
            return [0x79, ...data];
        } else if (active === 'write') {
            flash.set(bytes.slice(1, -1), address - start);
            active = null;
        } else {
            address = bytes.slice(0, 4).reduce((sum, byte) => sum * 256 + byte, 0);
            active = { 0x11: 'length', 0x31: 'write' }[active] || null;
        }
        return [0x79];
    });
    await run('f103-uart', port, [image(start + 32, [8, 41])]);
    assert.deepEqual([...flash.slice(31, 35)], [91, 8, 41, 91]);
    assert.equal(erases, 1);
    assert.equal(port.closes, 1);
});

test('SerialUPDI uses the ATtiny1616 signature row and commits only an NVM page', async () => {
    const flash = new Uint8Array(64).fill(97);
    const buffer = new Uint8Array(64);
    let pointer, repeat, pending, entry;
    let writes = 0;
    const port = serialDevice(bytes => {
        const [sync, op, lo, hi] = bytes;
        let response = [];
        if (pending === 'command') {
            if (sync === 4) buffer.fill(255);
            else if (sync === 3) { flash.set(buffer); writes++; }
            else throw new Error('Unexpected UPDI NVM command');
            pending = null;
            response = [0x40];
        } else if (pending === 'words') {
            buffer.set(bytes, pointer - 0x8000);
            pointer += 2;
            if (--repeat === 0) pending = null;
            response = [0x40];
        } else if (sync === 0) {
            assert.equal(bytes.length, 1);
        } else {
            assert.equal(sync, 0x55);
            switch (op) {
                case 0x80: response = [0x20]; break;
                case 0x87: response = [0x10]; break;
                case 0x8b: response = [entry ? 8 : 0]; break;
                case 0xc8: if (lo === 0) entry = true; break;
                case 0xc2:
                case 0xc3:
                case 0xe0: break;
                case 0x69: pointer = lo + hi * 256; response = [0x40]; break;
                case 0xa0: repeat = lo + 1; break;
                case 0x24: response = pointer === 0x1100 ? [0x1e, 0x94, 0x21] : flash.slice(0, repeat); break;
                case 0x04: assert.equal(lo + hi * 256, 0x1002); response = [0]; break;
                case 0x44: assert.equal(lo + hi * 256, 0x1000); pending = 'command'; response = [0x40]; break;
                case 0x65:
                    buffer.set([lo, hi], pointer - 0x8000);
                    pointer += 2;
                    repeat--;
                    pending = 'words';
                    response = [0x40];
                    break;
                default: throw new Error('Unexpected UPDI instruction');
            }
        }
        return [...bytes, ...response];
    });
    await run('tiny1616-updi', port, [image(1, [9, 6])]);
    assert.deepEqual([...flash.slice(0, 4)], [97, 9, 6, 97]);
    assert.equal(writes, 1);
    assert.equal(port.closes, 1);
});

function swdTarget() {
    const start = 0x08000000;
    const flash = new Uint8Array(1024).fill(255);
    const words = new Map([
        [0x1ffff7e0, 64], [0xe0042000, 0x410], [0x40022020, 0xffffffff], [0x40022010, 0x80]
    ]);
    function read(address, size) {
        if (address >= start && address < start + flash.length) return flash.slice(address - start, address - start + size);
        const data = new Uint8Array(4);
        new DataView(data.buffer).setUint32(0, words.get(address) || 0, true);
        return data;
    }
    return {
        flash, read,
        write(address, bytes) {
            if (address >= start && address < start + flash.length) {
                assert.equal(words.get(0x40022010), 1);
                assert.equal(bytes.length, 2);
                flash.set(bytes, address - start);
                return;
            }
            const value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true);
            if (address === 0xe000edf0) words.set(address, (value & 2) ? 0x20003 : 1);
            else if (address === 0x40022010 && value === 0x42) {
                assert.equal(words.get(0x40022014), start);
                flash.fill(255);
            } else if (address === 0x40022004 && value === 0xcdef89ab) words.set(0x40022010, 0);
            else if (address !== 0x4002200c) words.set(address, value);
        }
    };
}

function bulkFixture(vendor, product, name, exchange) {
    const alt = {
        alternateSetting: 0, interfaceClass: 255, interfaceSubclass: 255, interfaceName: name,
        endpoints: [{ type: 'bulk', direction: 'in', endpointNumber: 1 }, { type: 'bulk', direction: 'out', endpointNumber: 2 }]
    };
    const device = usbDevice(vendor, product, alt, () => { throw new Error('Expected bulk USB'); });
    let reply;
    device.transferOut = async (endpoint, data) => {
        assert.equal(endpoint, 2);
        reply = exchange(data);
        return { status: 'ok', bytesWritten: data.length };
    };
    device.transferIn = async (endpoint, size) => {
        assert.equal(endpoint, 1);
        assert.ok(reply.length <= size);
        const data = Uint8Array.from(reply);
        reply = null;
        return { status: 'ok', data: new DataView(data.buffer) };
    };
    return device;
}

test('ST-LINK V3 writes the shared F103 flash controller through SWD', async () => {
    const target = swdTarget();
    let pendingWrite;
    const probe = bulkFixture(0x0483, 0x374e, 'ST-LINK Debug', data => {
        if (pendingWrite !== undefined) {
            target.write(pendingWrite, data);
            pendingWrite = undefined;
            return [];
        }
        assert.equal(data.length, 16);
        if (data[0] === 0xf1) return [0x30, 0, 0, 0, 0, 0];
        if (data[0] === 0xf5) return [1, 0];
        assert.equal(data[0], 0xf2);
        const view = new DataView(data.buffer);
        const address = view.getUint32(2, true);
        if (data[1] === 0x07) return target.read(address, view.getUint16(6, true));
        if ([0x08, 0x48].includes(data[1])) { pendingWrite = address; return []; }
        if (data[1] === 0x3e) return [0x80, ...Array(11).fill(0)];
        return [0x80, 0];
    });
    await run('f103-stlink', probe, [image(0x08000000, [0x4a, 0x71])]);
    assert.deepEqual([...target.flash.slice(0, 3)], [0x4a, 0x71, 255]);
    assert.equal(probe.closes, 1);
});

test('CMSIS-DAP v2 uses bulk transfers for the same F103 flash controller', async () => {
    const target = swdTarget();
    let tar, accessSize;
    const probe = bulkFixture(0x2e8a, 0x000c, 'CMSIS-DAP v2 Interface', packet => {
        const [command, index, count] = packet;
        if (command === 2) return [2, 1];
        if (command === 6) {
            assert.equal(packet[4], 0x0f);
            const bytes = target.read(tar, count * 4);
            return [6, count, 0, 1, ...bytes];
        }
        if (command !== 5) return [command, 0];
        assert.equal(index, 0);
        const reply = [5, count, 1];
        for (let cursor = 3; cursor < packet.length;) {
            const op = packet[cursor++];
            if (op === 2) reply.push(0x77, 0x14, 0xa0, 0x2b);
            else if (op === 6) reply.push(0, 0, 0, 0xa0);
            else if (op === 0x0f) reply.push(...target.read(tar, 4));
            else {
                const bytes = packet.subarray(cursor, cursor + 4);
                const word = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true);
                cursor += 4;
                if (op === 1) accessSize = word & 7;
                if (op === 5) tar = word;
                if (op === 0x0d) target.write(tar, accessSize === 1 ? bytes.subarray(tar & 2, (tar & 2) + 2) : bytes);
            }
        }
        return reply;
    });
    await run('f103-cmsis', probe, [image(0x08000002, [0x71, 0xc4])]);
    assert.deepEqual([...target.flash.slice(0, 4)], [255, 255, 0x71, 0xc4]);
    assert.equal(probe.closes, 1);
});

test('all 16 localizations match the English keys and provide the USB settings', async () => {
    const dir = new URL('../ui/lang/turboflash/', import.meta.url);
    const files = await readdir(dir);
    assert.equal(files.length, 16);
    const load = async (parent, name) => JSON.parse(await readFile(new URL(name, parent), 'utf8'));
    const en = await load(dir, 'en.json');
    const config = new URL('../ui/lang/config/virtual_computers/', import.meta.url);
    for (const file of files) {
        const translations = await load(dir, file);
        assert.deepEqual(Object.keys(translations).sort(), Object.keys(en).sort(), file);
        assert.ok(Object.values(translations).every(value => value.trim()));
        if (file !== 'en.json') assert.notEqual(translations['turboflash.intro'], en['turboflash.intro']);
        const settings = await load(config, file);
        assert.ok(settings['config.virtual_desktop.usb_browser_label']);
        assert.ok(settings['help.virtual_desktop.usb_browser_enabled']);
    }
});

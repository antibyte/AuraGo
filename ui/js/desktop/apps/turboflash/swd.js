(function () {
    'use strict';

    const TF = globalThis.AuraTurboFlash;
    const { FlashError, delay, openUSB } = TF;
    const word = value => [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, value >>> 24];
    const uint32 = (bytes, index = 0) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(index, true);

    async function bulkChannel(usb, matches) {
        for (const iface of usb.interfaces) {
            for (const alt of iface.alternates) {
                if (!matches(alt)) continue;
                const input = alt.endpoints.find(ep => ep.type === 'bulk' && ep.direction === 'in');
                const output = alt.endpoints.find(ep => ep.type === 'bulk' && ep.direction === 'out');
                if (!input || !output) continue;
                await usb.claim(iface.interfaceNumber, alt.alternateSetting);
                return {
                    receive: (length, exact) => usb.read(input.endpointNumber, length, exact),
                    send: bytes => usb.send(output.endpointNumber, Uint8Array.from(bytes))
                };
            }
        }
        throw new FlashError('access');
    }

    async function stlink(usb) {
        // The debug interface is separate from the mass-storage, UART and trace interfaces.
        const channel = await bulkChannel(usb, alt => alt.interfaceClass === 0xff && alt.interfaceSubclass === 0xff);
        async function command(data, length, payload) {
            const packet = new Uint8Array(16);
            packet.set(data);
            await channel.send(packet);
            if (payload) await channel.send(payload);
            if (length) return channel.receive(length);
        }
        async function checked(data, length) {
            const reply = await command(data, length);
            if (reply[0] !== 0x80) throw new FlashError('refused');
            return reply;
        }
        const version = await command([0xf1], 6);
        const major = version[0] >> 4;
        const debugVersion = ((version[0] & 15) << 2) | (version[1] >> 6);
        if (!(major === 3 || (major === 2 && debugVersion >= 26))) throw new FlashError('probe_firmware');
        const [mode] = await command([0xf5], 2);
        if (mode === 0) throw new FlashError('probe_firmware');
        await checked([0xf2, 0x30, 0xa3], 2);
        async function writeMemory(commandByte, address, bytes) {
            await command([0xf2, commandByte, ...word(address), bytes.length, bytes.length >> 8], 0, bytes);
            await checked([0xf2, 0x3e], 12);
        }
        async function read(address, size) {
            const data = await command([0xf2, 0x07, ...word(address), size & 255, size >> 8], size);
            await checked([0xf2, 0x3e], 12);
            return data;
        }
        return {
            read,
            async readWord(address) { return uint32(await read(address, 4)); },
            writeWord: (address, value) => writeMemory(0x08, address, word(value)),
            writeHalf: (address, value) => writeMemory(0x48, address, [value & 255, value >> 8]),
            disconnect: () => command([0xf2, 0x21], 0)
        };
    }

    async function cmsis(usb, job) {
        const channel = await bulkChannel(usb, alt => alt.interfaceClass === 0xff && alt.interfaceName?.includes('CMSIS-DAP'));
        async function request(command, data = []) {
            await channel.send([command, ...data]);
            const reply = await channel.receive(64, false);
            if (reply.length < 2 || reply[0] !== command) throw new FlashError('protocol');
            return reply;
        }
        async function status(command, data) {
            if ((await request(command, data))[1] !== 0) throw new FlashError('refused');
        }
        async function transfer(operations) {
            const payload = [];
            for (const [command, value] of operations) {
                payload.push(command);
                if (!(command & 2)) payload.push(...word(value));
            }
            const reply = await request(5, [0, operations.length, ...payload]);
            if (reply[1] !== operations.length || reply[2] !== 1) throw new FlashError('refused');
            return reply.subarray(3);
        }
        const sequence = (bits, bytes) => status(0x12, [bits, ...bytes]);
        if ((await request(2, [1]))[1] !== 1) throw new FlashError('connect');
        await status(0x11, word(1000000));
        await status(4, [0, 100, 0, 0, 0]);
        await status(0x13, [0]);
        await sequence(56, Array(7).fill(255));
        await sequence(16, [0x9e, 0xe7]);
        await sequence(64, [...Array(7).fill(255), 0]);
        const dp = await transfer([[2]]);
        if (!uint32(dp)) throw new FlashError('connect');
        await transfer([[0, 0x1e], [8, 0], [4, 0x50000000]]);
        const deadline = performance.now() + 1000;
        for (;;) {
            const power = uint32(await transfer([[6]]));
            if (((power & 0xa0000000) >>> 0) === 0xa0000000) break;
            if (performance.now() > deadline) throw new FlashError('connect');
            await delay(12, job.signal);
        }

        async function access(address, size, requestCode, value) {
            return transfer([[1, 0x23000050 | size], [5, address], [requestCode, value]]);
        }
        async function read(address, size) {
            const data = new Uint8Array(size);
            for (let offset = 0; offset < size;) {
                const target = address + offset;
                const count = Math.min(15, (1024 - (target % 1024)) / 4, (size - offset) / 4);
                await transfer([[1, 0x23000052], [5, target]]);
                const reply = await request(6, [0, count, 0, 0x0f]);
                if (reply[1] !== count || reply[2] !== 0 || reply[3] !== 1 || reply.length < 4 + count * 4) {
                    throw new FlashError('read');
                }
                data.set(reply.subarray(4, 4 + count * 4), offset);
                offset += count * 4;
            }
            return data;
        }
        return {
            read,
            async readWord(address) { return uint32(await access(address, 2, 0x0f)); },
            writeWord: (address, value) => access(address, 2, 0x0d, value),
            writeHalf: (address, value) => access(address, 1, 0x0d, value << ((address & 2) * 8)),
            disconnect: () => status(3)
        };
    }

    async function openSWD(profile, device, job) {
        const usb = await openUSB(device, job.signal);
        job.defer(usb.close);
        const probe = profile.probe === 'stlink' ? await stlink(usb) : await cmsis(usb, job);
        job.defer(() => probe.disconnect());
        const { read, readWord, writeWord, writeHalf } = probe;
        const flashSize = (await readWord(0x1ffff7e0)) & 0xffff;
        if (((await readWord(0xe0042000)) & 0xfff) !== profile.targetID || flashSize * 1024 !== profile.size) {
            throw new FlashError('wrong_chip');
        }
        const dhcsr = 0xe000edf0;
        const flash = 0x40022000;
        const status = flash + 0x0c;
        const control = flash + 0x10;
        const protection = flash + 0x20;
        const originalDebug = (await readWord(dhcsr)) & 3;
        let halted = false;
        let unlocked = false;
        async function ready() {
            const deadline = performance.now() + 1200;
            for (;;) {
                const value = await readWord(status);
                if (value & 0x14) throw new FlashError('refused');
                if (!(value & 1)) return;
                if (performance.now() > deadline) throw new FlashError('timeout');
                await delay(1, job.signal);
            }
        }
        async function begin() {
            if (unlocked) return;
            // This profile deliberately requires the F103's default writable target.
            if (((await readWord(protection)) >>> 0) !== 0xffffffff || ((await readWord(flash + 0x1c)) & 2)) {
                throw new FlashError('protected');
            }
            await writeWord(dhcsr, 0xa05f0003);
            halted = true;
            if (!((await readWord(dhcsr)) & 0x20000)) throw new FlashError('connect');
            await ready();
            if ((await readWord(control)) & 0x80) {
                await writeWord(flash + 4, 0x45670123);
                await writeWord(flash + 4, 0xcdef89ab);
            }
            if ((await readWord(control)) & 0x80) throw new FlashError('protected');
            unlocked = true;
        }
        job.defer(async () => {
            if (unlocked) await writeWord(control, 0x80);
            if (halted && !job.mutated) await writeWord(dhcsr, 0xa05f0000 | originalDebug);
        });
        return {
            read,
            async write(address, bytes) {
                await begin();
                await writeWord(status, 0x34);
                await writeWord(control, 2);
                await writeWord(flash + 0x14, address);
                job.writing();
                await writeWord(control, 0x42);
                await ready();
                await writeWord(status, 0x20);
                await writeWord(control, 1);
                for (let offset = 0; offset < bytes.length; offset += 2) {
                    const value = bytes[offset] | (bytes[offset + 1] << 8);
                    if (value === 65535) continue;
                    job.check();
                    await writeHalf(address + offset, value);
                    await ready();
                }
                await writeWord(control, 0);
            },
            async finish() {
                await writeWord(control, 0x80);
                unlocked = false;
                await writeWord(dhcsr, 0xa05f0001);
                await writeWord(0xe000ed0c, 0x05fa0004);
                halted = false;
            }
        };
    }

    TF.openSWD = openSWD;
})();

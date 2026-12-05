(function () {
    'use strict';

    const TF = globalThis.AuraTurboFlash;
    const { FlashError, delay, openSerial, openUSB, serialReset, sameBytes } = TF;

    function expectSignature(bytes, profile) {
        if (!sameBytes(bytes, profile.signature)) throw new FlashError('wrong_chip');
    }

    async function sync(attempt, signal) {
        for (let i = 0; i < 7; i++) {
            try {
                return await attempt();
            } catch (error) {
                if (!['timeout', 'protocol'].includes(error.code) || i === 6) throw error;
                await delay(20, signal);
            }
        }
    }

    async function stk1(profile, device, job) {
        const link = await openSerial(device, { baudRate: profile.baudRate }, job.signal);
        job.defer(link.close);
        async function command(data, length = 0, timeout = 1200) {
            await link.send([...data, 0x20]);
            if ((await link.read(1, timeout))[0] !== 0x14) throw new FlashError('protocol');
            const result = await link.read(length, timeout);
            if ((await link.read(1, timeout))[0] !== 0x10) throw new FlashError('protocol');
            return result;
        }
        async function address(byteAddress) {
            const words = byteAddress / 2;
            await command([0x55, words & 255, words >> 8]);
        }
        await serialReset(link, job.signal);
        await sync(() => command([0x30], 0, 130), job.signal);
        await command([0x50]);
        expectSignature(await command([0x75], 3), profile);
        return {
            async read(start, length) {
                await address(start);
                return command([0x74, length >> 8, length & 255, 0x46], length);
            },
            async write(start, data) {
                await address(start);
                job.writing();
                await command([0x64, data.length >> 8, data.length & 255, 0x46, ...data]);
            },
            finish: () => command([0x51])
        };
    }

    function stk2Frame(sequence, data) {
        const frame = Uint8Array.from([0x1b, sequence, data.length >> 8, data.length & 255, 0x0e, ...data, 0]);
        frame[frame.length - 1] = frame.reduce((sum, byte) => sum ^ byte, 0);
        return frame;
    }

    async function stk2(profile, device, job) {
        const link = await openSerial(device, { baudRate: profile.baudRate }, job.signal);
        job.defer(link.close);
        let sequence = 1;
        async function command(data, timeout = 1200) {
            const sent = sequence;
            await link.send(stk2Frame(sent, data));
            const header = await link.read(5, timeout);
            const size = header[2] * 256 + header[3];
            if (header[0] !== 0x1b || header[1] !== sent || header[4] !== 0x0e || size < 2 || size > 520) {
                throw new FlashError('protocol');
            }
            const reply = await link.read(size + 1, timeout);
            if (reply.reduce((sum, byte) => sum ^ byte, header.reduce((sum, byte) => sum ^ byte, 0)) ||
                reply[0] !== data[0] || reply[1] !== 0) throw new FlashError('protocol');
            sequence = (sequence + 1) & 255;
            return reply.subarray(2, -1);
        }
        async function address(byteAddress) {
            const words = byteAddress / 2;
            await command([0x06, 0x80, (words >> 16) & 255, (words >> 8) & 255, words & 255]);
        }
        await serialReset(link, job.signal);
        await sync(() => command([0x01], 160), job.signal);
        await command([0x10, 200, 100, 25, 32, 0, 0x53, 3, 0xac, 0x53, 0, 0]);
        const signature = [];
        for (let i = 0; i < 3; i++) {
            const reply = await command([0x1b, 4, 0x30, 0, i, 0]);
            if (reply.length !== 2 || reply[1] !== 0) throw new FlashError('protocol');
            signature.push(reply[0]);
        }
        expectSignature(signature, profile);
        return {
            async read(start, length) {
                await address(start);
                const reply = await command([0x14, length >> 8, length & 255, 0x20]);
                if (reply.length !== length + 1 || reply[length] !== 0) throw new FlashError('read');
                return reply.subarray(0, length);
            },
            async write(start, data) {
                await address(start);
                job.writing();
                await command([0x13, data.length >> 8, data.length & 255, 0xc1, 10, 0x40, 0x4c, 0x20, 0xff, 0xff, ...data]);
            },
            finish: () => command([0x11, 1, 1])
        };
    }

    async function avr109(profile, device, job) {
        const port = await job.bootPort(profile, device);
        const link = await openSerial(port, { baudRate: profile.baudRate }, job.signal);
        job.defer(link.close);
        async function ack(data) {
            await link.send(data);
            if ((await link.read(1))[0] !== 13) throw new FlashError('protocol');
        }
        async function address(start) {
            const word = start / 2;
            await ack([0x41, word >> 8, word & 255]);
        }
        await link.send([0x73]);
        expectSignature((await link.read(3)).reverse(), profile);
        await ack([0x50]);
        await link.send([0x62]);
        const block = await link.read(3);
        if (block[0] !== 0x59 || block[1] * 256 + block[2] < profile.page) throw new FlashError('protocol');
        return {
            async read(start, length) {
                await address(start);
                await link.send([0x67, length >> 8, length & 255, 0x46]);
                return link.read(length);
            },
            async write(start, data) {
                await address(start);
                job.writing();
                await ack([0x42, data.length >> 8, data.length & 255, 0x46, ...data]);
            },
            async finish() {
                await ack([0x4c]);
                await ack([0x45]);
            }
        };
    }

    async function usbasp(profile, device, job) {
        const usb = await openUSB(device, job.signal);
        job.defer(usb.close);
        const iface = usb.interfaces.find(item => item.alternates.some(alt => alt.interfaceClass === 0xff || alt.interfaceClass === 0));
        if (!iface) throw new FlashError('access');
        await usb.claim(iface.interfaceNumber);
        const setup = (request, value = 0, index = 0) => ({ requestType: 'vendor', recipient: 'device', request, value, index });
        const read = (command, size, value, index) => usb.controlIn(setup(command, value, index), size);
        const address = value => usb.controlIn(setup(9, value), 4, undefined, false);
        const release = () => TF.bounded(() => device.controlTransferIn(setup(2), 4), null, 650);
        job.defer(release);
        // Use the firmware's standard slow ISP rate for factory-clocked AVR parts.
        if ((await read(10, 1, 8))[0] !== 0) throw new FlashError('protocol');
        await usb.controlIn(setup(1), 4, undefined, false);
        await delay(100, job.signal);
        if ((await read(5, 1))[0] !== 0) throw new FlashError('connect');
        const signature = [];
        for (let index = 0; index < 3; index++) signature.push((await read(3, 4, 0x30, index))[3]);
        expectSignature(signature, profile);
        return {
            async read(start, length) {
                await address(start);
                return read(4, length, start);
            },
            async eraseAll() {
                job.writing();
                await read(3, 4, 0x80ac);
                await delay(45, job.signal);
                if ((await read(5, 1))[0] !== 0) throw new FlashError('connect');
                const confirm = [];
                for (let index = 0; index < 3; index++) confirm.push((await read(3, 4, 0x30, index))[3]);
                expectSignature(confirm, profile);
            },
            async write(start, bytes) {
                await address(start);
                job.writing();
                await usb.controlOut(setup(6, start, (3 << 8) | profile.page), bytes);
            }
        };
    }

    Object.assign(TF, { stk2Frame, avrDrivers: { stk1, stk2, avr109, usbasp } });
})();

(function () {
    'use strict';

    const TF = globalThis.AuraTurboFlash;
    const { FlashError, delay, openSerial, sameBytes } = TF;
    const flashBase = 0x8000;
    const nvmControl = 0x1000;

    function updiLink(link) {
        async function send(data) {
            await link.send(data);
            if (!sameBytes(await link.read(data.length, 450), data)) throw new FlashError('protocol');
        }
        async function ack() {
            if ((await link.read(1, 450))[0] !== 0x40) throw new FlashError('protocol');
        }
        async function setPointer(address) {
            await send([0x55, 0x69, address & 255, address >> 8]);
            await ack();
        }
        return {
            send,
            setControl: (reg, value) => send([0x55, 0xc0 | reg, value]),
            async getControl(reg) {
                await send([0x55, 0x80 | reg]);
                return (await link.read(1, 450))[0];
            },
            async getByte(address) {
                await send([0x55, 0x04, address & 255, address >> 8]);
                return (await link.read(1, 450))[0];
            },
            async setByte(address, value) {
                await send([0x55, 0x44, address & 255, address >> 8]);
                await ack();
                await send([value]);
                await ack();
            },
            async read(address, size) {
                await setPointer(address);
                await send([0x55, 0xa0, size - 1]);
                await send([0x55, 0x24]);
                return link.read(size);
            },
            async writeWords(address, bytes) {
                await setPointer(address);
                await send([0x55, 0xa0, bytes.length / 2 - 1]);
                await send([0x55, 0x65, bytes[0], bytes[1]]);
                await ack();
                for (let offset = 2; offset < bytes.length; offset += 2) {
                    await send(bytes.subarray(offset, offset + 2));
                    await ack();
                }
            }
        };
    }

    async function initialize(device, job) {
        const options = { baudRate: 115200, parity: 'even', stopBits: 2 };
        async function open(attemptBreak) {
            const serial = await openSerial(device, options, job.signal);
            const link = updiLink(serial);
            try {
                if (attemptBreak) await link.send([0]);
                await link.setControl(3, 0x08);
                await link.setControl(2, 0x80);
                if ((await link.getControl(0)) === 0) throw new FlashError('connect');
                return { link, close: serial.close };
            } catch (error) {
                await serial.close().catch(() => {});
                throw error;
            }
        }
        try {
            return await open(true);
        } catch (error) {
            if (!['connect', 'protocol', 'timeout'].includes(error.code)) throw error;
            const slow = await openSerial(device, { baudRate: 300, parity: 'even', stopBits: 1 }, job.signal);
            try {
                await slow.send([0]);
                await delay(55, job.signal);
                await slow.send([0]);
                await delay(55, job.signal);
            } finally {
                await slow.close();
            }
            return open(false);
        }
    }

    async function openUPDI(profile, device, job) {
        const { link, close } = await initialize(device, job);
        job.defer(close);
        const status = await link.getControl(0x0b);
        if (!(status & 8)) {
            await link.setControl(8, 0x59);
            try {
                const key = Uint8Array.from('NVMProg ', char => char.charCodeAt(0)).reverse();
                await link.send([0x55, 0xe0, ...key]);
                if (!((await link.getControl(7)) & 0x10)) throw new FlashError('protected');
            } finally {
                await link.setControl(8, 0);
            }
        }
        const deadline = performance.now() + 550;
        let state;
        do {
            state = await link.getControl(0x0b);
            if ((state & 9) === 8) break;
            if (performance.now() > deadline) throw new FlashError('protected');
            await delay(10, job.signal);
        } while (true);

        if (!sameBytes(await link.read(0x1100, 3), profile.signature)) throw new FlashError('wrong_chip');

        async function ready() {
            const deadline = performance.now() + 600;
            for (;;) {
                const state = await link.getByte(nvmControl + 2);
                if (state & 4) throw new FlashError('protocol');
                if (!(state & 3)) return;
                if (performance.now() > deadline) throw new FlashError('timeout');
                await delay(2, job.signal);
            }
        }
        return {
            read: (address, size) => link.read(flashBase + address, size),
            async write(address, bytes) {
                await ready();
                await link.setByte(nvmControl, 0x04);
                await ready();
                await link.writeWords(flashBase + address, bytes);
                job.writing();
                await link.setByte(nvmControl, 0x03);
                await ready();
            },
            async finish() {
                await link.setControl(8, 0x59);
                await link.setControl(8, 0);
                await link.setControl(3, 0x0c);
            }
        };
    }

    TF.openUPDI = openUPDI;
})();

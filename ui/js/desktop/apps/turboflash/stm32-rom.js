(function () {
    'use strict';

    const TF = globalThis.AuraTurboFlash;
    const { FlashError, delay, openSerial, openUSB, sameBytes } = TF;
    const dfuBlockSize = 1024;
    const stmAddress = address => [address >>> 24, (address >>> 16) & 255, (address >>> 8) & 255, address & 255];
    const xor = data => data.reduce((sum, byte) => sum ^ byte, 0);

    async function openUART(profile, device, job) {
        const link = await openSerial(device, { baudRate: 115200, parity: 'even' }, job.signal);
        job.defer(link.close);
        async function ack(ms) {
            const [reply] = await link.read(1, ms);
            if (reply !== 0x79) throw new FlashError(reply === 0x1f ? 'refused' : 'protocol');
        }
        async function command(byte) {
            await link.send([byte, byte ^ 255]);
            await ack();
        }
        async function payload(bytes, ms) {
            await link.send([...bytes, xor(bytes)]);
            await ack(ms);
        }
        await link.send([0x7f]);
        await ack();
        await command(0x00);
        const [count] = await link.read(1);
        const commands = (await link.read(count + 1)).subarray(1);
        await ack();
        await command(0x02);
        const [idLength] = await link.read(1);
        if (idLength !== 1) throw new FlashError('protocol');
        const [high, low] = await link.read(2);
        await ack();
        if (high * 256 + low !== profile.targetID) throw new FlashError('wrong_chip');
        const extended = commands.includes(0x44);
        if (!commands.includes(0x11) || !commands.includes(0x31) || (!extended && !commands.includes(0x43))) {
            throw new FlashError('protected');
        }
        async function readBlock(address, count) {
            await command(0x11);
            await payload(stmAddress(address));
            const size = count - 1;
            await link.send([size, size ^ 255]);
            await ack();
            return link.read(count);
        }
        const [sizeLow, sizeHigh] = await readBlock(0x1ffff7e0, 2);
        if ((sizeLow + 256 * sizeHigh) * 1024 !== profile.size) throw new FlashError('wrong_chip');
        return {
            async read(address, count) {
                const data = new Uint8Array(count);
                for (let offset = 0; offset < count; offset += 256) {
                    data.set(await readBlock(address + offset, Math.min(256, count - offset)), offset);
                }
                return data;
            },
            async write(address, data) {
                const page = (address - profile.start) / profile.page;
                job.writing();
                await command(extended ? 0x44 : 0x43);
                await payload(extended ? [0, 0, page >> 8, page & 255] : [0, page], 15000);
                for (let offset = 0; offset < data.length; offset += 256) {
                    const bytes = data.subarray(offset, offset + 256);
                    await command(0x31);
                    await payload(stmAddress(address + offset));
                    await payload([bytes.length - 1, ...bytes], 5000);
                }
            },
            async finish() {
                if (!commands.includes(0x21)) return;
                await command(0x21);
                await payload(stmAddress(profile.start));
            }
        };
    }

    function dfuSectors(name, expectedStart) {
        const match = /^@Internal Flash\s*\/0x([a-f0-9]+)\s*\/(.+)$/i.exec(name || '');
        if (!match || Number.parseInt(match[1], 16) !== expectedStart) return [];
        const sectors = [];
        for (const item of match[2].split(',')) {
            const sector = /^\s*(\d{1,3})\s*\*\s*(\d{1,4})\s*([bkm])g\s*$/i.exec(item);
            if (!sector || sectors.length + Number(sector[1]) > 128) return [];
            const unit = { b: 1, k: 1024, m: 1048576 }[sector[3].toLowerCase()];
            sectors.push(...Array(Number(sector[1])).fill(Number(sector[2]) * unit));
        }
        return sectors;
    }

    async function openDFU(profile, device, job) {
        const usb = await openUSB(device, job.signal);
        job.defer(usb.close);
        let selected;
        for (const iface of usb.interfaces) {
            const alt = iface.alternates.find(alt => alt.interfaceClass === 0xfe &&
                alt.interfaceSubclass === 1 && alt.interfaceProtocol === 2 &&
                sameBytes(dfuSectors(alt.interfaceName, profile.start), profile.sectors));
            if (alt) {
                selected = { number: iface.interfaceNumber, setting: alt.alternateSetting };
                break;
            }
        }
        if (!selected) throw new FlashError('layout');
        await usb.claim(selected.number, selected.setting);
        const setup = (request, value = 0) => ({ requestType: 'class', recipient: 'interface', request, value, index: selected.number });
        const getStatus = () => usb.controlIn(setup(3), 6);
        const abort = () => usb.controlOut(setup(6));
        async function idle() {
            const [status, , , , state] = await getStatus();
            if (state === 10) await usb.controlOut(setup(4));
            else if (status !== 0) throw new FlashError('protocol');
            if (state === 5 || state === 9) await abort();
            if (![2, 5, 9, 10].includes(state)) throw new FlashError('protocol');
        }
        async function download(block, data) {
            await usb.controlOut(setup(1, block), Uint8Array.from(data));
            const deadline = performance.now() + 30000;
            for (;;) {
                const [status, lo, mid, hi, state] = await getStatus();
                if (status !== 0) throw new FlashError('refused');
                if (state === 5) return;
                if (state !== 3 && state !== 4) throw new FlashError('protocol');
                const pause = Math.max(1, lo + mid * 256 + hi * 65536);
                if (performance.now() + pause > deadline) throw new FlashError('timeout');
                await delay(pause, job.signal);
            }
        }
        async function address(op, start) {
            await download(0, [op, ...stmAddress(start).reverse()]);
        }
        async function manifest() {
            // The zero-length DFU_DNLOAD ends the download and triggers
            // manifestation; dfu-util sends the same completion packet.
            await usb.controlOut(setup(1, 0), new Uint8Array());
            const deadline = performance.now() + 30000;
            for (;;) {
                const [status, , , , state] = await getStatus();
                if (state === 10) {
                    await usb.controlOut(setup(4));
                    throw new FlashError('refused');
                }
                if (status !== 0) throw new FlashError('refused');
                if (state === 2 || state === 7 || state === 8) return;
                if (state !== 3 && state !== 4 && state !== 5 && state !== 6) throw new FlashError('protocol');
                if (performance.now() > deadline) throw new FlashError('timeout');
                await delay(20, job.signal);
            }
        }
        await idle();
        return {
            async read(start, length) {
                const output = new Uint8Array(length);
                for (let offset = 0; offset < length; offset += dfuBlockSize) {
                    await address(0x21, start + offset);
                    await abort();
                    output.set(await usb.controlIn(setup(2, 2), Math.min(dfuBlockSize, length - offset)), offset);
                    await abort();
                }
                return output;
            },
            async write(start, data) {
                job.writing();
                await address(0x41, start);
                for (let offset = 0; offset < data.length; offset += dfuBlockSize) {
                    await address(0x21, start + offset);
                    await download(2, data.subarray(offset, offset + dfuBlockSize));
                }
            },
            finish: manifest,
            manualReset: true
        };
    }

    Object.assign(TF, { openUART, openDFU, dfuSectors });
})();

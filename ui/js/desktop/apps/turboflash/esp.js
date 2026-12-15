(function () {
    'use strict';

    const TF = globalThis.AuraTurboFlash;
    const { FlashError, bounded, mergeSegments } = TF;
    const esptoolURL = '/js/vendor/esptool-js/esptool-js.min.mjs';
    const stubBaudrate = 460800;
    const romBaudrate = 115200;
    // Conservative compressed throughput at the stub baud rate; the timeout
    // has to grow with the image instead of capping a 16 MiB profile at 4 min.
    const writeBytesPerSecond = 40000;

    function espWriteTimeout(bytes) {
        return Math.max(120000, 60000 + Math.ceil(bytes / writeBytesPerSecond) * 1000);
    }

    function checkESPImages(profile, segments) {
        for (const { address, bytes } of segments) {
            const header = address === 0 && profile.imageID === 0 && bytes[0] === 255 ? 4096 : 0;
            if (bytes.length < header + 24 || bytes[header] !== 0xe9 || bytes[header + 1] < 1 || bytes[header + 1] > 16) continue;
            const chip = bytes[header + 12] | (bytes[header + 13] << 8);
            if (chip !== profile.imageID) throw new FlashError('wrong_image');
        }
    }

    async function unlockedESP(loader, profile) {
        let cryptCount;
        if (profile.imageID === 0) {
            const efuse = 0x3ff5a000;
            cryptCount = ((await loader.readReg(efuse)) >>> 20) & 0x7f;
            if ((await loader.readReg(efuse + 0x18)) & 0x30) throw new FlashError('protected');
        } else {
            const security = await loader.getSecurityInfo();
            if (security.parsedFlags.SECURE_BOOT_EN || security.parsedFlags.SECURE_DOWNLOAD_ENABLE) {
                throw new FlashError('protected');
            }
            cryptCount = security.flashCryptCnt;
        }
        let parity = 0;
        while (cryptCount) {
            parity ^= cryptCount & 1;
            cryptCount >>>= 1;
        }
        if (parity) throw new FlashError('protected');
    }

    async function openESP(profile, device, job, load = () => import(window.AuraLazyAssets.versionedURL(esptoolURL))) {
        const esptool = await bounded(load, job.signal, 15000);
        const transport = new esptool.Transport(device, false);
        job.defer(() => transport.disconnect());
        for (const name of ['connect', 'write', 'setDTR', 'setRTS', 'setSignals', 'changeBaudrate']) {
            const original = transport[name].bind(transport);
            transport[name] = (...args) => {
                job.check();
                return original(...args);
            };
        }
        transport.setDeviceLostCallback(() => job.stop('disconnected'));
        const loader = new esptool.ESPLoader({ transport, baudrate: stubBaudrate, romBaudrate });
        await bounded(() => loader.detectChip(), job.signal, 35000);
        const chip = String(loader.chip?.CHIP_NAME || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
        if (profile.detectESP) profile = TF.profiles.find(p => p.driver === 'esp' && p.espChip === chip);
        if (!profile || chip !== profile.espChip) throw new FlashError('wrong_chip');
        if (loader.secureDownloadMode) throw new FlashError('protected');
        await bounded(() => unlockedESP(loader, profile), job.signal, 5000);
        // The C2 ROM clock must be measured before the RAM stub changes the UART.
        const crystal = chip === 'ESP32C2'
            ? await bounded(() => loader.chip.getCrystalFreq(loader), job.signal, 5000) : null;
        await bounded(async () => {
            await loader.chip.postConnect?.(loader);
            await loader.runStub();
        }, job.signal, 15000);
        if (!loader.IS_STUB) throw new FlashError('protected');
        // detectChip + runStub (instead of main) lets us enforce the protection
        // checks before loading code. Run main's UART speed negotiation explicitly.
        if (device.getInfo && device.getInfo().usbVendorId !== 0x303a) {
            await bounded(() => loader.changeBaud(), job.signal, 35000);
            if (!loader.IS_STUB || loader.secureDownloadMode) throw new FlashError('protected');
        }
        const sizeName = await bounded(() => loader.detectFlashSize(), job.signal, 5000);
        const capacity = loader.flashSizeBytes(sizeName || '');
        if (!Number.isSafeInteger(capacity) || capacity < profile.page) throw new FlashError('capacity');
        return {
            profile, crystal,
            capacity,
            read: async (address, size) => {
                const bytes = await bounded(() => loader.readFlash(address, size), job.signal, 12000);
                transport.flushInput();
                return bytes;
            },
            async program(pages, progress) {
                const files = mergeSegments(pages);
                const bytes = files.reduce((total, file) => total + file.bytes.length, 0);
                job.writing();
                await bounded(() => loader.writeFlash({
                    fileArray: files.map(({ address, bytes }) => ({ address, data: bytes })),
                    flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep', eraseAll: false, compress: true,
                    reportProgress: (index, written, total) => {
                        job.check();
                        const fraction = Math.min(1, written / Math.max(1, total));
                        progress(index + fraction, files.length);
                    }
                }), job.signal, espWriteTimeout(bytes));
            },
            async verify(pages, progress) {
                const files = mergeSegments(pages);
                for (const [index, { address, bytes }] of files.entries()) {
                    job.check();
                    const actual = await bounded(() => loader.flashMd5sum(address, bytes.length), job.signal, 90000);
                    if (actual.toLowerCase() !== globalThis.AuraFirmwareMD5(bytes)) throw new FlashError('verify');
                    progress(index + 1, files.length);
                }
            },
            finish: () => bounded(() => loader.after('hard_reset'), job.signal, 8000)
        };
    }

    Object.assign(TF, { openESP, checkESPImages, espWriteTimeout });
})();

(function () {
    'use strict';

    const TF = globalThis.AuraTurboFlash;
    const { FlashError, avr109BootPort, check, bounded, openSerial, preparePages, sameBytes } = TF;
    let active = false;

    function availability(profile, policy, environment = window) {
        if (policy.enabled !== true) return 'unavailable';
        if (policy.readonly === true) return 'readonly';
        const { navigator, document, isSecureContext, top } = environment;
        if (!isSecureContext || top !== environment) return 'secure';
        const api = navigator[profile.transport];
        const feature = document.permissionsPolicy || document.featurePolicy;
        if (!api || (feature?.allowsFeature && !feature.allowsFeature(profile.transport))) return 'unsupported';
        const grant = profile.transport === 'serial' ? policy.serial_browser_enabled : policy.usb_browser_enabled;
        return grant === true ? '' : profile.transport === 'serial' ? 'serial_off' : 'usb_off';
    }

    function requestDevice(profile, navigator) {
        return profile.transport === 'serial' ? navigator.serial.requestPort()
            : navigator.usb.requestDevice({ filters: profile.filters });
    }

    function normalizeError(error) {
        if (error instanceof FlashError) return error;
        const code = {
            NotFoundError: 'no_device', NotAllowedError: 'access', SecurityError: 'access',
            NetworkError: 'busy_port', InvalidStateError: 'busy_port', AbortError: 'cancelled'
        }[error?.name] || 'communication';
        return new FlashError(code);
    }

    async function bootTouch(profile, port, signal) {
        const { usbVendorId, usbProductId } = port.getInfo();
        if (![0x2341, 0x2a03].includes(usbVendorId) || !profile.bootPIDs.some(id => (id | 0x8000) === usbProductId)) {
            throw new FlashError('wrong_chip');
        }
        const serial = await openSerial(port, { baudRate: 1200 }, signal);
        try {
            await serial.signals({ dataTerminalReady: true });
            await serial.signals({ dataTerminalReady: false }).catch(error => {
                if (!['NetworkError', 'InvalidStateError'].includes(error.name)) throw error;
            });
        } finally {
            await serial.close().catch(error => {
                if (!['NetworkError', 'InvalidStateError'].includes(error.name)) throw error;
            });
        }
    }

    async function runFlash(options) {
        const { profile, device, signal, progress, authorize, pickBootloader, navigator, stop } = options;
        let { plan } = options;
        // The receiver loads just the ESP modules. Other drivers can arrive later.
        const drivers = {
            ...TF.avrDrivers, updi: TF.openUPDI, 'stm-uart': TF.openUART, dfu: TF.openDFU, swd: TF.openSWD, esp: TF.openESP
        };
        const detectESP = profile.driver === 'esp' && profile.detectESP === true;
        const cleanup = [];
        let selected = profile.driver === 'avr109' ? null : detectESP && profile.transport === 'usb' ? device.device : device;
        let changed = false;
        let verified = false;
        let adapter;
        let failure;
        const job = {
            signal, stop,
            defer: callback => cleanup.unshift(callback),
            get mutated() { return changed; },
            check() {
                check(signal);
                const reason = authorize();
                if (reason) throw new FlashError(reason);
            },
            writing() {
                job.check();
                changed = true;
            },
            async bootPort(profile, port) {
                if (!avr109BootPort(profile, port)) {
                    const touch = () => bootTouch(profile, port, signal);
                    await touch();
                    port = await bounded(() => pickBootloader(profile, touch), signal, 45000);
                    if (!avr109BootPort(profile, port)) throw new FlashError('wrong_chip');
                }
                selected = port;
                return port;
            }
        };
        function disconnected(event) {
            if (selected === (event.port || event.device || event.target) && !verified) stop('disconnected');
        }
        const api = navigator[profile.transport];
        api?.addEventListener('disconnect', disconnected);
        try {
            job.check();
            if (profile.eraseChip && options.confirmedErase !== true) throw new FlashError('erase_consent');
            if (detectESP && profile.transport === 'usb' && selected?.vendorId !== 0x303a) throw new FlashError('wrong_chip');
            if (profile.driver === 'esp' && !detectESP) TF.checkESPImages(profile, plan.segments);
            if (profile.transport === 'usb' && !detectESP && !profile.filters.some(filter =>
                filter.vendorId === device.vendorId && filter.productId === device.productId)) throw new FlashError('wrong_chip');
            progress('detect');
            adapter = await drivers[profile.driver](profile, device, job);
            job.check();
            if (detectESP) {
                // Keep the lock and the exact device open across preview and consent.
                const { profile: target, crystal, capacity } = adapter;
                const images = await bounded(() => options.confirmImages({ target, crystal, capacity }), signal, 180000);
                job.check();
                if (!images) throw new FlashError('cancelled');
                TF.checkESPImages(target, images);
                plan = TF.planFirmware(target, images);
            }
            if (adapter.capacity && plan.pages.some(page => page.address + page.size > adapter.capacity)) {
                throw new FlashError('range');
            }
            progress('prepare');
            const pages = await preparePages(plan, adapter.read, profile.eraseChip, job.check);
            progress('write', 0, pages.length);
            if (adapter.eraseAll) await adapter.eraseAll();
            if (adapter.program) {
                await adapter.program(pages, (done, total) => progress('write', done, total));
            } else {
                for (const [index, page] of pages.entries()) {
                    job.check();
                    await adapter.write(page.address, page.bytes);
                    progress('write', index + 1, pages.length);
                }
            }
            progress('verify', 0, pages.length);
            if (adapter.verify) {
                await adapter.verify(pages, (done, total) => progress('verify', done, total));
            } else {
                for (const [index, page] of pages.entries()) {
                    job.check();
                    if (!sameBytes(await adapter.read(page.address, page.bytes.length), page.bytes)) throw new FlashError('verify');
                    progress('verify', index + 1, pages.length);
                }
            }
            job.check();
            verified = true;
            if (adapter.finish) await adapter.finish();
        } catch (error) {
            failure = normalizeError(signal.aborted ? signal.reason : error);
            failure.modified = changed;
            failure.verified = verified;
        } finally {
            api?.removeEventListener('disconnect', disconnected);
            for (const release of cleanup) {
                try {
                    await bounded(release, null, 6500);
                } catch {
                    // Closing still proceeds when a probe has already been unplugged.
                }
            }
        }
        if (failure) throw failure;
        return { manualReset: adapter.manualReset === true };
    }

    async function flash(options) {
        async function run() {
            if (active) throw new FlashError('busy_job');
            active = true;
            try {
                return await runFlash(options);
            } finally {
                active = false;
            }
        }
        if (!options.navigator.locks) return run();
        return options.navigator.locks.request('aurago-turboflash', { ifAvailable: true }, lock => {
            if (!lock) throw new FlashError('busy_job');
            return run();
        });
    }

    Object.assign(TF, { availability, requestDevice, normalizeError, flash });
})();

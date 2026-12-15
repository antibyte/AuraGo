// Trusted local firmware. The same TurboFlash job holds the port from ROM detection to reset.
(() => {
    'use strict';
    const TF = globalThis.AuraTurboFlash;
    const asset = path => globalThis.AuraLazyAssets.versionedURL('/js/vendor/espsdr/' + path);
    const manifestHash = '93c4289a78dadc6180122ac1fae7878acb6d4bc7f0f2e0f968376f3cf5aaaaf9';
    const MB = 1024 * 1024;

    async function checked(path, expected, size, signal) {
        const response = await fetch(asset('firmware/' + path), { signal, mode: 'same-origin', redirect: 'error' });
        if (!response.ok) throw new TF.FlashError('integrity');
        const data = new Uint8Array(await response.arrayBuffer());
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
        if ((size && data.length !== size) ||
            Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') !== expected) {
            throw new TF.FlashError('integrity');
        }
        return data;
    }

    async function catalog(signal) {
        const bytes = await checked('manifest.json', manifestHash, 0, signal);
        return JSON.parse(new TextDecoder().decode(bytes));
    }

    async function firmware({ target, capacity, crystal }, signal) {
        const key = target.espChip.toLowerCase();
        const variant = (await catalog(signal)).variants[key];
        if (!variant || variant.target !== key || variant.chip !== target.title || variant.application ||
            variant.parts.length !== 3) throw new TF.FlashError('wrong_chip');
        if (variant.xtal_mhz && variant.xtal_mhz !== crystal) throw new TF.FlashError('crystal');
        if (!Number.isSafeInteger(capacity) || capacity < parseInt(variant.flash_size, 10) * MB) {
            throw new TF.FlashError('small');
        }
        const images = await Promise.all(variant.parts.map(async (part, index) => {
            const bytes = await checked(key + '/' + part.name, part.sha256, part.size, signal);
            if (index !== 1 && (bytes[0] !== 0xe9 || new DataView(bytes.buffer).getUint16(12, true) !== target.imageID)) {
                throw new TF.FlashError('wrong_image');
            }
            return { address: part.offset, bytes };
        }));
        TF.planFirmware(target, images);
        return { variant, images };
    }

    function choose(transport) {
        if (transport === 'usb') {
            return navigator.usb.requestDevice({ filters: [{ vendorId: 0x303a }] })
                .then(device => new globalThis.ESPNativeUSBPort(device));
        }
        return navigator.serial.requestPort();
    }

    function install(device, transport, { signal, stop, authorize, progress, consent }) {
        return TF.flash({
            device, signal, stop, authorize, navigator, progress,
            profile: { driver: 'esp', detectESP: true, transport },
            async confirmImages(info) {
                if (transport === 'usb' && ['ESP32', 'ESP32C2'].includes(info.target.espChip)) {
                    throw new TF.FlashError('wrong_chip');
                }
                const { images, variant } = await firmware(info, signal);
                TF.check(signal);
                return await consent(variant, info.capacity / MB) ? images : null;
            }
        });
    }

    globalThis.ESPDesktop = { asset, choose, catalog, firmware, install };
})();

(function () {
    'use strict';

    const TF = globalThis.AuraTurboFlash;
    const chip328 = [0x1e, 0x95, 0x0f];
    const chip32u4 = [0x1e, 0x95, 0x87];
    const f103 = { targetID: 0x410, start: 0x08000000, size: 65536, page: 1024, formats: ['hex', 'bin'], artwork: 'f103' };
    const usbasp = [{ vendorId: 0x16c0, productId: 0x05dc }];
    const dfu = [{ vendorId: 0x0483, productId: 0xdf11, classCode: 0xfe, subclassCode: 1, protocolCode: 2 }];
    const stlink = [0x3748, 0x374b, 0x3752, 0x374e, 0x374f, 0x3753, 0x3754]
        .map(productId => ({ vendorId: 0x0483, productId }));
    const cmsis = [{ vendorId: 0x2e8a, productId: 0x000c }];
    const boot328 = { family: 'AVR', transport: 'serial', driver: 'stk1', signature: chip328, page: 128, hint: 'avr_boot' };
    const isp = { family: 'AVR', transport: 'usb', driver: 'usbasp', filters: usbasp, eraseChip: true, hint: 'avr_isp' };
    const esp = { family: 'ESP32', transport: 'serial', driver: 'esp', start: 0, size: 16 * 1024 * 1024, page: 4096, formats: ['bin'], hint: 'esp_boot' };
    const f103SWD = { ...f103, family: 'STM32', transport: 'usb', driver: 'swd', hint: 'stm_swd' };

    const profiles = [
        { ...boot328, id: 'uno', title: 'Arduino Uno R3', size: 32256, baudRate: 115200 },
        { ...boot328, id: 'nano', title: 'Arduino Nano (Optiboot)', size: 30720, baudRate: 115200 },
        { ...boot328, id: 'nano-old', title: 'Arduino Nano (ATmegaBOOT)', size: 30720, baudRate: 57600, artwork: 'nano' },
        { ...boot328, id: 'mega', title: 'Arduino Mega 2560', driver: 'stk2', signature: [0x1e, 0x98, 0x01], size: 253952, page: 256, baudRate: 115200 },
        { id: 'leonardo', title: 'Arduino Leonardo', family: 'AVR', driver: 'avr109', transport: 'serial', signature: chip32u4, size: 28672, page: 128, baudRate: 57600, hint: 'avr_native', bootPIDs: [0x0036] },
        { id: 'micro', title: 'Arduino Micro', family: 'AVR', driver: 'avr109', transport: 'serial', signature: chip32u4, size: 28672, page: 128, baudRate: 57600, hint: 'avr_native', bootPIDs: [0x0037, 0x0237] },
        { ...isp, id: '328p-isp', title: 'ATmega328P · USBasp', signature: chip328, size: 32768, page: 128 },
        { ...isp, id: 'tiny85-isp', title: 'ATtiny85 · USBasp', signature: [0x1e, 0x93, 0x0b], size: 8192, page: 64 },
        { id: 'tiny1616-updi', title: 'ATtiny1616 · SerialUPDI', family: 'AVR', driver: 'updi', transport: 'serial', signature: [0x1e, 0x94, 0x21], size: 16384, page: 64, hint: 'avr_updi' },
        { ...esp, id: 'esp32', title: 'ESP32', espChip: 'ESP32', imageID: 0 },
        { ...esp, id: 'esp32-s2', title: 'ESP32-S2', espChip: 'ESP32S2', imageID: 2 },
        { ...esp, id: 'esp32-s3', title: 'ESP32-S3', espChip: 'ESP32S3', imageID: 9 },
        { ...esp, id: 'esp32-c2', title: 'ESP32-C2', espChip: 'ESP32C2', imageID: 12, artwork: 'esp32-c3' },
        { ...esp, id: 'esp32-c3', title: 'ESP32-C3', espChip: 'ESP32C3', imageID: 5 },
        { ...esp, id: 'esp32-c5', title: 'ESP32-C5', espChip: 'ESP32C5', imageID: 23, artwork: 'esp32-c6' },
        { ...esp, id: 'esp32-c6', title: 'ESP32-C6', espChip: 'ESP32C6', imageID: 13 },
        { ...esp, id: 'esp32-c61', title: 'ESP32-C61', espChip: 'ESP32C61', imageID: 20, artwork: 'esp32-c6' },
        { ...esp, id: 'esp32-h2', title: 'ESP32-H2', espChip: 'ESP32H2', imageID: 16, artwork: 'esp32-c6' },
        { ...esp, id: 'esp32-s31', title: 'ESP32-S31', espChip: 'ESP32S31', imageID: 32, artwork: 'esp32-s3' },
        { ...f103, id: 'f103-uart', title: 'STM32F103C8 · UART', family: 'STM32', driver: 'stm-uart', transport: 'serial', hint: 'stm_uart' },
        { id: 'f411-dfu', title: 'STM32F411CE · USB-DFU', family: 'STM32', driver: 'dfu', transport: 'usb', start: 0x08000000, size: 512 * 1024,
            sectors: [16384, 16384, 16384, 16384, 65536, 131072, 131072, 131072], formats: ['hex', 'bin'], filters: dfu, hint: 'stm_dfu' },
        { ...f103SWD, id: 'f103-stlink', title: 'STM32F103C8 · ST-LINK', probe: 'stlink', filters: stlink },
        { ...f103SWD, id: 'f103-cmsis', title: 'STM32F103C8 · CMSIS-DAP v2', probe: 'cmsis', filters: cmsis }
    ].map(profile => Object.freeze({ start: 0, formats: ['hex'], artwork: profile.id, ...profile }));

    function avr109BootPort(profile, port) {
        const { usbVendorId, usbProductId } = port.getInfo();
        return [0x2341, 0x2a03].includes(usbVendorId) && profile.bootPIDs.includes(usbProductId);
    }

    Object.assign(TF, { profiles: Object.freeze(profiles), avr109BootPort });
})();

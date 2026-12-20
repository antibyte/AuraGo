// Deterministic protocol-6 burst device. The spectrum is synthetic test data only.
export function board(family = 'C5', spectrum = true, options = {}) {
    const commands = [];
    let incoming, timer, frequency = 2412, tick = 0;
    const push = value => incoming.enqueue(typeof value === 'string' ? new TextEncoder().encode(value + '\n') : value);
    function frame() {
        const bytes = new Uint8Array(1056);
        bytes.set([83, 80, 67, 49]);
        const data = new DataView(bytes.buffer);
        data.setUint32(4, ++tick, true);
        data.setBigUint64(8, BigInt(tick * 40960), true);
        data.setUint32(16, 40960, true);
        data.setUint16(20, 4, true);
        bytes[26] = 10;
        bytes[27] = 2;
        for (let i = 0; i < 1024; i++) {
            const x = (i + 512) % 1024 - 512;
            const channel = Math.exp(-((x / 128) ** 8));
            bytes[i + 28] = 9 + Math.abs(7 * Math.sin(i * 35.1 + tick) + 10 * Math.cos(i * 2.9 + tick / 12))
                + channel * (tick % 47 < 40 ? 79 : 13) + (x === -54 || x === 55 ? 38 : 0);
        }
        data.setUint32(1052, ESPReceiver.crc32(bytes.subarray(0, 1052)), true);
        return bytes;
    }
    function reply(command) {
        commands.push(command);
        const [key, a] = command.split(' ');
        switch (key) {
        case 'SYNC': return push(command);
        case 'INFO': return push(family + 'SDR 6 burst 4096');
        case 'CAPS': return push('CAPS SERIALLEASE' + (options.noGain ? '' : ' HWAGC GAIN') + (options.legacyTune ? '' : ' TUNEEXT') +
            ' RXLIMITS GPIO VERSION UARTBAUD' + (spectrum ? ' SPEC SPECN SPECCAPS' : ''));
        case 'VERSION?': return push('VERSION ' + JSON.stringify({
            revision: 'abcdeff', build_date: '2026-10-17', build_timestamp: '2026-10-17T14:00:00Z',
            profile: family === 'ESP32' ? 'esp32' : 'esp32' + family.toLowerCase()
        }));
        case 'TRANSPORT?': return push('TRANSPORT USB 0');
        case 'RANGE?': return push('RANGE 100 6000 1');
        case 'LIMITS?': return push('LIMITS {"gain":' + (options.noGain ? '[0,0,1]' : '[0,80,1]') +
            ',"bandwidth":[13,54,1,20],"rates":[80000000,40000000],"bits":[8,10]}');
        case 'GPIO?': return push('GPIO 2:Z 9:0');
        case 'GPIO': return push('OK ' + command);
        case 'SPECINFO?': return push('SPECINFO {"continuous":true,"transports":["USB"],"profiles":[[80000000,0,1024,1,1],[40000000,1,1024,1,1]]}');
        case 'FREQ': frequency = +a; return push('OK');
        case 'GAIN?': return push('GAIN HARDWARE 40');
        case 'SPEC':
            push('SPEC 1024 ' + (command.split(' ')[5] === '1' ? 40000000 : 80000000) + ' 0 ' + frequency);
            timer = setInterval(() => push(frame()), 14);
            return;
        case '':
            // A board that never acknowledges the stop command keeps streaming.
            if (options.ignoreStop) return;
            clearInterval(timer);
            return push('SPECEND 0 0 0 0 0 0 0 0 0 0 0 0');
        case 'CAP16':
        case 'CAP20': {
            const bits = key === 'CAP16' ? 8 : 10, bytes = new Uint8Array(+a * bits / 4);
            for (let j = 0; j < +a * 2; j++) {
                const phase = Math.floor(j / 2) * Math.PI / 4;
                const sample = Math.round(2 ** (bits - 2) * (j % 2 ? -Math.sin(phase) : Math.cos(phase)));
                for (let k = 0; k < bits; k++) {
                    const bit = j * bits + k;
                    bytes[bit >> 3] |= (sample >> k & 1) << (bit % 8);
                }
            }
            push('DATA ' + a + ' ' + ESPReceiver.crc32(bytes).toString(16) + ' 1000');
            push(bytes);
            return new Promise(resolve => setTimeout(resolve, 12));
        }
        default: return push('OK');
        }
    }
    return {
        commands, frame, closed: true,
        getInfo() { return { usbVendorId: 0x303a, usbProductId: 0x1001 }; },
        async open() {
            this.closed = false;
            this.readable = new ReadableStream({ start(c) { incoming = c; }, cancel() { clearInterval(timer); } });
            this.writable = new WritableStream({ write(bytes) { return reply(new TextDecoder().decode(bytes).replace(/^\n?(.+)\n$/s, '$1').trim()); } });
        },
        async setSignals() {},
        async close() { clearInterval(timer); this.closed = true; }
    };
}

// Expose the same protocol as a native CDC interface, including packet fragmentation.
export function usbDevice(port) {
    function iface(n, cls, endpoints = []) {
        const alternate = { alternateSetting: 0, interfaceClass: cls, interfaceSubclass: 2, endpoints };
        return { interfaceNumber: n, alternate, alternates: [alternate] };
    }
    const ends = ['in', 'out'].map(direction => ({ direction, type: 'bulk', endpointNumber: 1, packetSize: 64 }));
    let reader, writer, remainder, queue;
    return {
        vendorId: 0x303a, productId: 0x1001, configuration: { interfaces: [iface(0, 2), iface(1, 10, ends)] },
        async open() {
            await port.open();
            reader = port.readable.getReader();
            writer = port.writable.getWriter();
            remainder = new Uint8Array();
            queue = Promise.resolve();
        },
        async claimInterface() {},
        async controlTransferOut() { return { status: 'ok' }; },
        transferIn(endpoint, length) {
            queue = queue.then(async () => {
                if (!remainder.length) {
                    const { value, done } = await reader.read();
                    if (done) return { status: 'stall' };
                    remainder = value;
                }
                const bytes = remainder.slice(0, length);
                remainder = remainder.subarray(length);
                return { status: 'ok', data: new DataView(bytes.buffer) };
            });
            return queue;
        },
        async transferOut(endpoint, bytes) {
            await writer.write(bytes);
            return { status: 'ok', bytesWritten: bytes.length };
        },
        async close() {
            await reader.cancel();
            await queue;
            reader.releaseLock();
            writer.releaseLock();
            await port.close();
        }
    };
}

(function () {
    'use strict';

    const TF = globalThis.AuraTurboFlash;
    const { FlashError } = TF;

    function check(signal) {
        if (signal?.aborted) throw signal.reason || new FlashError('cancelled');
    }

    function bounded(operation, signal, ms = 2500) {
        check(signal);
        let timer;
        let stop;
        return new Promise((resolve, reject) => {
            stop = () => reject(signal.reason || new FlashError('cancelled'));
            timer = setTimeout(() => reject(new FlashError('timeout')), ms);
            signal?.addEventListener('abort', stop, { once: true });
            Promise.resolve().then(() => {
                check(signal);
                return operation();
            }).then(resolve, reject);
        }).finally(() => {
            clearTimeout(timer);
            signal?.removeEventListener('abort', stop);
        });
    }

    function delay(ms, signal) {
        let timer;
        return bounded(() => new Promise(resolve => { timer = setTimeout(resolve, ms); }), signal, ms + 1000)
            .finally(() => clearTimeout(timer));
    }

    async function acquire(device, open, signal) {
        let opening;
        try {
            await bounded(() => (opening = open()), signal);
        } catch (error) {
            if (opening) opening.then(() => device.close()).catch(() => {});
            throw error;
        }
    }

    async function openSerial(port, options, signal) {
        await acquire(port, () => port.open(options), signal);
        let reader;
        let writer;
        try {
            reader = port.readable.getReader();
            writer = port.writable.getWriter();
        } catch (error) {
            reader?.releaseLock();
            await port.close().catch(() => {});
            throw error;
        }
        let buffer = new Uint8Array();
        let pending;
        let closed = false;
        function pull() {
            if (pending) return pending;
            pending = reader.read().then(({ done, value }) => {
                if (done) throw new FlashError('disconnected');
                buffer = value;
            }).finally(() => { pending = null; });
            return pending;
        }
        return {
            async read(length, ms = 1500) {
                const deadline = performance.now() + ms;
                const bytes = new Uint8Array(length);
                for (let offset = 0; offset < length;) {
                    check(signal);
                    if (!buffer.length) await bounded(pull, signal, Math.max(1, deadline - performance.now()));
                    const count = Math.min(buffer.length, length - offset);
                    bytes.set(buffer.subarray(0, count), offset);
                    buffer = buffer.subarray(count);
                    offset += count;
                }
                return bytes;
            },
            send: data => bounded(() => writer.write(Uint8Array.from(data)), signal),
            signals: values => bounded(() => port.setSignals(values), signal),
            discard() { buffer = new Uint8Array(); },
            async close() {
                if (closed) return;
                closed = true;
                await Promise.allSettled([reader.cancel(), writer.abort()]);
                reader.releaseLock();
                writer.releaseLock();
                await port.close();
            }
        };
    }

    function usbData(result, length) {
        if (result.status !== 'ok' || (result.data?.byteLength ?? 0) !== length) throw new FlashError('protocol');
        if (length === 0) return new Uint8Array();
        return new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength);
    }

    async function openUSB(device, signal) {
        await acquire(device, () => device.open(), signal);
        try {
            if (!device.configuration) {
                await bounded(() => device.selectConfiguration(device.configurations[0].configurationValue), signal);
            }
        } catch (error) {
            await device.close().catch(() => {});
            throw error;
        }
        return {
            device,
            interfaces: device.configuration.interfaces,
            async claim(number, alternate) {
                await bounded(() => device.claimInterface(number), signal);
                if (alternate !== undefined) await bounded(() => device.selectAlternateInterface(number, alternate), signal);
            },
            async controlIn(setup, length, ms, exact = true) {
                const result = await bounded(() => device.controlTransferIn(setup, length), signal, ms);
                return usbData(result, exact ? length : (result.data?.byteLength ?? 0));
            },
            async controlOut(setup, data = new Uint8Array(), ms) {
                const result = await bounded(() => device.controlTransferOut(setup, data), signal, ms);
                if (result.status !== 'ok' || result.bytesWritten !== data.length) throw new FlashError('protocol');
            },
            async read(endpoint, length, exact = true) {
                const result = await bounded(() => device.transferIn(endpoint, length), signal);
                return usbData(result, exact ? length : (result.data?.byteLength ?? 0));
            },
            async send(endpoint, data) {
                const result = await bounded(() => device.transferOut(endpoint, data), signal);
                if (result.status !== 'ok' || result.bytesWritten !== data.length) throw new FlashError('protocol');
            },
            close: () => device.close()
        };
    }

    async function serialReset(link, signal) {
        await link.signals({ dataTerminalReady: false, requestToSend: false });
        await delay(50, signal);
        await link.signals({ dataTerminalReady: true, requestToSend: true });
        await delay(50, signal);
        link.discard();
    }

    Object.assign(TF, { check, bounded, delay, openSerial, openUSB, serialReset });
})();

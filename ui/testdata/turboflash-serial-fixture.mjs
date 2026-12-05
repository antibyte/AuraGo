export function serialDevice(respond, info = {}) {
    let input;
    return {
        opens: 0,
        closes: 0,
        getInfo: () => info,
        async open() {
            this.opens++;
            this.readable = new ReadableStream({ start(controller) { input = controller; } });
            this.writable = new WritableStream({
                async write(bytes) {
                    const reply = await respond([...bytes]);
                    if (reply?.length) input.enqueue(Uint8Array.from(reply));
                }
            });
        },
        async setSignals() {},
        async close() {
            this.closes++;
            this.readable = this.writable = null;
        }
    };
}

export function unoDevice({ signature = [0x1e, 0x95, 0x0f], corrupt = false, onWrite = () => {} } = {}) {
    const bytes = new Uint8Array(32768).fill(0xa6);
    let address = 0;
    let writes = 0;
    const port = serialDevice(([command, ...parameters]) => {
        if (parameters.pop() !== 0x20) throw new Error('Bad STK500 terminator');
        let response = [];
        switch (command) {
            case 0x30:
            case 0x50:
            case 0x51:
                break;
            case 0x75:
                response = signature;
                break;
            case 0x55:
                address = (parameters[0] + parameters[1] * 256) * 2;
                break;
            case 0x74:
                response = [...bytes.slice(address, address + parameters[0] * 256 + parameters[1])];
                if (corrupt && writes) response[0] ^= 255;
                break;
            case 0x64:
                if (parameters[2] !== 0x46 || parameters[0] * 256 + parameters[1] !== 128) throw new Error('Bad AVR page');
                bytes.set(parameters.slice(3), address);
                writes++;
                onWrite();
                break;
            default:
                throw new Error('Unexpected STK500 command');
        }
        return [0x14, ...response, 0x10];
    });
    return { port, bytes, get writes() { return writes; } };
}

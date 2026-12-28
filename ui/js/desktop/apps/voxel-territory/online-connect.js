import { identify, ruleVersion, serverInfo } from './online-profile.js';
import { orderedUpdates, protocol } from './online-wire.js';

const encoder = new TextEncoder();
const deadline = (p, ms) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('timeout')), ms);
    p.then(resolve, reject).finally(() => clearTimeout(timer));
});

const compact = typeof DecompressionStream === 'function';
async function decode(data) {
    if (data[0] !== 123) {
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
        data = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    if (data.length > 262144) throw Error('oversize');
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
}

// Each reliable side stream carries a sequence of length-prefixed messages.
// Read across arbitrary transport boundaries without recopying the prefix.
async function sideStream(stream, receive) {
    const reader = stream.getReader();
    let chunk = new Uint8Array(0);
    async function read(length) {
        const bytes = new Uint8Array(length);
        for (let at = 0; at < length;) {
            if (!chunk.length) {
                const { done, value } = await reader.read();
                if (done) throw Error('offline');
                chunk = value;
            }
            const n = Math.min(chunk.length, length - at);
            bytes.set(chunk.subarray(0, n), at);
            at += n;
            chunk = chunk.subarray(n);
        }
        return bytes;
    }
    for (;;) {
        const size = new DataView((await read(4)).buffer).getUint32(0);
        if (!size || size > 262144) throw Error('oversize');
        receive(await decode(await read(size)));
    }
}

async function webTransport(server, received, failed) {
    const session = new WebTransport(server + '/v1/wt');
    session.closed.then(failed, failed);
    try {
        await deadline(session.ready, 2200);
        const stream = await deadline(session.createBidirectionalStream(), 1500);
        const reliable = stream.writable.getWriter();
        const fast = session.datagrams.writable.getWriter();
        const send = (msg, datagram = false) => {
            const data = JSON.stringify(msg);
            if (datagram) {
                if (fast.desiredSize > 0) fast.write(encoder.encode(data)).catch(failed);
            } else reliable.write(encoder.encode(data + '\n')).catch(failed);
        };
        async function read(reader, packets) {
            const decoder = new TextDecoder('utf-8', { fatal: true });
            let rest = '';
            for (;;) {
                const { done, value } = await reader.read();
                if (done) return failed();
                if (packets) received(value);
                else {
                    rest += decoder.decode(value, { stream: true });
                    if (rest.length > 512 * 1024) throw Error('oversize');
                    let i;
                    while ((i = rest.indexOf('\n')) >= 0) {
                        received(JSON.parse(rest.slice(0, i)));
                        rest = rest.slice(i + 1);
                    }
                }
            }
        }
        async function listen() {
            const streams = session.incomingUnidirectionalStreams.getReader();
            for (;;) {
                const { done, value } = await streams.read();
                if (done) return;
                sideStream(value, received).catch(failed);
            }
        }
        listen().catch(failed);
        read(stream.readable.getReader(), false).catch(failed);
        read(session.datagrams.readable.getReader(), true).catch(failed);
        return { type: 'WebTransport', send, close: () => session.close() };
    } catch (e) {
        session.close();
        throw e;
    }
}

async function webSocket(server, received, failed) {
    const socket = new WebSocket(server.replace(/^http/, 'ws') + '/v1/ws');
    socket.binaryType = 'arraybuffer';
    try {
        await deadline(new Promise((resolve, reject) => {
            socket.onopen = resolve;
            socket.onerror = socket.onclose = reject;
        }), 4000);
        socket.onclose = socket.onerror = failed;
        let terrain = Promise.resolve();
        socket.onmessage = event => {
            try {
                if (typeof event.data === 'string') received(JSON.parse(event.data));
                else if (new DataView(event.data).getUint32(0) === 0xffffffff) {
                    terrain = terrain.then(() => decode(new Uint8Array(event.data, 4))).then(received).catch(failed);
                } else received(new Uint8Array(event.data));
            } catch (error) { failed(error); }
        };
        return {
            type: 'WebSocket', close: () => socket.close(),
            send(msg, fast) {
                if (socket.readyState !== 1 || (fast && socket.bufferedAmount > 8192)) return;
                if (socket.bufferedAmount > 262144) return failed();
                socket.send(JSON.stringify(msg));
            },
        };
    } catch (e) {
        socket.close();
        throw e;
    }
}

// One endpoint, two transports. After a failed handshake discard that ticket
// and listener together so its late close cannot tear down the new session.
export async function connect(options, onMessage, onClose) {
    const { server, role, team, play } = options;
    const info = await deadline(serverInfo(server), 4000);
    const transports = info.webtransport && globalThis.WebTransport && !options.tcp
        ? [webTransport, webSocket] : [webSocket];
    for (const transport of transports) {
        let active = true, joined = false, channel;
        let resolve, reject;
        const welcomed = new Promise((yes, no) => { resolve = yes; reject = no; });
        welcomed.catch(() => {});
        const failed = () => {
            if (!active) return;
            active = false;
            if (joined) onClose();
            else {
                reject(Error('offline'));
                channel?.close();
            }
        };
        const dispatch = orderedUpdates(m => onMessage(m, channel), m => channel.send(m));
        const receive = m => {
            if (!active) return;
            if (m.k === 'ping') {
                channel.send({ k: 'pong', n: m.n });
                if (joined) onMessage(m, channel);
                return;
            }
            if (!joined) {
                if (m.k === 'error') return reject(Error(m.code));
                if (m.k !== 'welcome') return;
                joined = true;
                resolve();
            }
            dispatch(m);
        };
        try {
            const { ticket } = await deadline(identify(server), 5000);
            channel = await transport(server, receive, failed);
            if (!active) throw Error('offline');
            channel.send({ k: 'join', protocol, version: ruleVersion, checksum: info.checksum,
                world: info.world, ticket, role, team, play, compact });
            await deadline(welcomed, 3000);
            return {
                type: channel.type, send: channel.send,
                close() {
                    active = false;
                    try { channel.close(); } catch { /* Already closed by the browser. */ }
                },
            };
        } catch (e) {
            active = false;
            channel?.close();
            if (transport === webSocket || ['invalid', 'key', 'busy', 'version', 'replaced'].includes(e.message)) throw e;
        }
    }
}

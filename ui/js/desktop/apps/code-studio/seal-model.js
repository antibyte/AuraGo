/* How text is locked before the browser keeps it. Everybody who opens the browser can read what lies in its storages, also when
   nobody is signed in. So Code Studio stores what somebody typed, and the names of files, only locked with a key that the
   server hands out after signing in. sealing.js asks for the key; this file only has the functions. They get WebCrypto from
   outside (crypto: { subtle, getRandomValues }), so they run in the bundle (window.CodeStudioSealModel) and under node.

     importKey(crypto, { key, id })            the key for the other functions. Nobody can read it out of the browser again
     nameOf(crypto, key, about)                a name for a record that says nothing, and the same one every time
     seal(crypto, key, about, text)            { iv, data }: AES-256-GCM with a random iv of its own
     open(crypto, key, about, { iv, data })    the text, or null: another key, another place, or damaged

   about is a list of strings: what the text is and where it belongs. It is not stored with it and has to be the same again. So
   nobody can put one record in the place of another.

   WebCrypto answers later, and a page that is being left has no later. For that moment a pad is made beforehand: random bytes
   from AES-CTR, whose seed is locked as above. A note is text plus pad, with a check over everything (Poly1305, put together
   as in RFC 8439), which needs nothing but a few sums. No byte of a pad is used twice.

     makePad(crypto, key, room)                a pad for room bytes
     note(pad, about, text, at)                the note as a string for localStorage, '' when the pad has no room for it
     noteHead(value)                           { key, at, size } without opening it, or null when it is no note
     openNote(crypto, key, about, value)       the text, or null */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioSealModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const KEY_BYTES = 32;
    const IV_BYTES = 12;
    const BLOCK = 16;

    const bytesOf = text => new TextEncoder().encode(text);
    const aboutBytes = about => bytesOf(JSON.stringify(about));
    const randomBytes = (crypto, count) => crypto.getRandomValues(new Uint8Array(count));

    function toBase64(bytes) {
        let text = '';
        for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(at, at + 0x8000));
        return btoa(text);
    }

    function fromBase64(text) {
        const raw = atob(text);
        const bytes = new Uint8Array(raw.length);
        for (let at = 0; at < raw.length; at += 1) bytes[at] = raw.charCodeAt(at);
        return bytes;
    }

    /* ---- Without haste ---- */

    async function importKey({ subtle }, { key, id }) {
        const bytes = fromBase64(String(key || ''));
        if (bytes.length !== KEY_BYTES || !/^[0-9a-f]{8,64}$/.test(id)) throw new TypeError('This is no key for drafts');
        const [texts, root] = await Promise.all([
            subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']), subtle.importKey('raw', bytes, 'HKDF', false, ['deriveKey'])
        ]);
        bytes.fill(0);
        const names = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(KEY_BYTES), info: bytesOf('names of records') }, root,
            { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']);
        return { id, texts, names };
    }

    async function nameOf({ subtle }, key, about) {
        const print = new Uint8Array(await subtle.sign('HMAC', key.names, aboutBytes(about)));
        return Array.from(print.subarray(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
    }

    async function lock(crypto, key, about, bytes) {
        const iv = randomBytes(crypto, IV_BYTES);
        return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aboutBytes(about) }, key.texts, bytes) };
    }

    function unlock({ subtle }, key, about, { iv, data }) { return subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aboutBytes(about) }, key.texts, data); }

    function seal(crypto, key, about, text) { return lock(crypto, key, about, bytesOf(text)); }

    async function open(crypto, key, about, sealed) {
        try { return new TextDecoder().decode(await unlock(crypto, key, about, sealed)); } catch (_) { return null; }
    }

    /* ---- In the last moment ---- */

    const PAD_ABOUT = ['pad'];

    async function streamOf({ subtle }, seed, from, length) {
        const counter = new Uint8Array(BLOCK);
        new DataView(counter.buffer).setUint32(BLOCK - 4, from / BLOCK);
        const key = await subtle.importKey('raw', seed, 'AES-CTR', false, ['encrypt']);
        return new Uint8Array(await subtle.encrypt({ name: 'AES-CTR', counter, length: 32 }, key, new Uint8Array(length)));
    }

    async function makePad(crypto, key, room) {
        const seed = randomBytes(crypto, KEY_BYTES);
        const [stream, locked] = await Promise.all([streamOf(crypto, seed, 0, Math.ceil(room / BLOCK) * BLOCK), lock(crypto, key, PAD_ABOUT, seed)]);
        seed.fill(0);
        return { key: key.id, iv: toBase64(locked.iv), seed: toBase64(new Uint8Array(locked.data)), stream, at: 0 };
    }

    function add(bytes, stream, from) { for (let at = 0; at < bytes.length; at += 1) bytes[at] ^= stream[from + at]; }

    const upTo = (size, step) => Math.ceil(size / step) * step;

    // Room for the check, for the text, and up to the next block.
    const roomFor = bytes => KEY_BYTES + upTo(bytes, BLOCK);

    function note(pad, about, text, at) {
        const data = bytesOf(text);
        const from = pad.at;
        if (from + roomFor(data.length) > pad.stream.length) return '';
        pad.at = from + roomFor(data.length);
        add(data, pad.stream, from + KEY_BYTES);
        const check = poly1305(pad.stream.subarray(from, from + KEY_BYTES), checked([...about, at], data));
        pad.stream.fill(0, from, pad.at);
        return JSON.stringify({ v: 1, key: pad.key, at, iv: pad.iv, seed: pad.seed, from, check: toBase64(check), data: toBase64(data) });
    }

    function parseNote(value) {
        let item = null;
        try { item = JSON.parse(value); } catch (_) { /* not ours */ }
        const isNote = !!item && item.v === 1 && ['key', 'iv', 'seed', 'check', 'data'].every(name => typeof item[name] === 'string')
            && Number.isFinite(item.at) && Number.isInteger(item.from) && item.from >= 0 && item.from % BLOCK === 0;
        return isNote ? item : null;
    }

    function noteHead(value) {
        const item = parseNote(value);
        return item && { key: item.key, at: item.at, size: Math.floor(item.data.length * 3 / 4) };
    }

    async function openNote(crypto, key, about, value) {
        const item = parseNote(value);
        if (!item || item.key !== key.id) return null;
        try {
            const data = fromBase64(item.data);
            const seed = new Uint8Array(await unlock(crypto, key, PAD_ABOUT, { iv: fromBase64(item.iv), data: fromBase64(item.seed) }));
            const stream = await streamOf(crypto, seed, item.from, KEY_BYTES + data.length);
            seed.fill(0);
            const check = poly1305(stream.subarray(0, KEY_BYTES), checked([...about, item.at], data));
            if (toBase64(check) !== item.check) return null;
            add(data, stream, KEY_BYTES);
            return new TextDecoder().decode(data);
        } catch (_) {
            return null;
        }
    }

    // What the check covers: what the note is about, the locked text, and how long both are.
    function checked(about, data) {
        const head = aboutBytes(about);
        const [first, second] = [upTo(head.length, BLOCK), upTo(data.length, BLOCK)];
        const all = new Uint8Array(first + second + BLOCK);
        all.set(head);
        all.set(data, first);
        const sizes = new DataView(all.buffer, first + second);
        sizes.setUint32(0, head.length, true);
        sizes.setUint32(8, data.length, true);
        return all;
    }

    function poly1305(key, message) {
        const most = (1n << 130n) - 5n;
        const words = new DataView(key.buffer, key.byteOffset, KEY_BYTES);
        const number = (view, at) => view.getBigUint64(at, true) | (view.getBigUint64(at + 8, true) << 64n);
        const factor = number(words, 0) & 0x0ffffffc0ffffffc0ffffffc0fffffffn;
        const text = new DataView(message.buffer, message.byteOffset, message.length);
        let sum = 0n;
        let at = 0;
        for (; at + BLOCK <= message.length; at += BLOCK) sum = (sum + number(text, at) + (1n << 128n)) * factor % most;
        if (at < message.length) {
            const last = new Uint8Array(BLOCK + 1);
            last.set(message.subarray(at));
            last[message.length - at] = 1;
            sum = (sum + number(new DataView(last.buffer), 0)) * factor % most;
        }
        const tag = new Uint8Array(BLOCK);
        const result = new DataView(tag.buffer);
        sum = (sum + number(words, BLOCK)) & ((1n << 128n) - 1n);
        result.setBigUint64(0, sum & 0xffffffffffffffffn, true);
        result.setBigUint64(8, sum >> 64n, true);
        return tag;
    }

    return { importKey, nameOf, seal, open, makePad, roomFor, note, noteHead, openNote, poly1305 };
});

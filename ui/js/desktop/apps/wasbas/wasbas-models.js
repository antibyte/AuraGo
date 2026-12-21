/* WasBas parent model source and model line (AI and media plan 2, §4.9, §9). The sandboxed runner never fetches a
   model or the engine: this module does it in the parent page and hands over verified bytes.
   - createModelSource({api, t, status}) → {start(imports, runId, post), stop()}. start() runs on the first
     wb:ai-status of a run: it posts wb:ai-engine (the pinned cactus.wasm from the page's own origin), then for each
     required model it reads the server list, asks once per session before a download (status.ask), downloads only
     through POST /api/wasbas/models/download, polls the server, reads GET /api/wasbas/models/file, checks the bytes
     against the catalogue checksum and posts wb:ai-model with a copy. wb:ai-progress follows the loaded bytes.
     Nothing from the runner selects a URL: a model is named by the catalogue only.
   - Model modes (option mode): 'host' (default) is the flow above; with backend: true the exported app's own server
     serves GET /wb/models/<name> and nothing is asked. 'embed' decodes base64 from the page elements #wb-engine and
     #wb-model-<name>: no question, no cache. 'remote' asks once (name, size, huggingface.co) and then fetches only
     the pinned URL built from the catalogue, with a bounded read.
   - Cache API: host and remote keep verified bytes in CacheStorage ('wasbas-models-v1'), found by trial (caches.open
     inside try). The cache of a page is shared with every other page of its origin and any of them can write into
     it, so a hit is never trusted: size and SHA-256 are checked before use, and a bad hit is deleted and fetched again.
     The note wasbas.models.no_cache appears only when the trial fails.
   - Bound: the session Map keeps the engine and the models of the current run only; start() drops the others.
   - Stopping a run aborts every network read of the source (AbortController, one signal for all reads).
   - createModelStatus(root, node, t) → {show(state, info), ask(name, size, key) → Promise<boolean>, note(key),
     clear()}: a status chip (role="status") next to the run status and the consent bar with two buttons.
   Publishes WasBasIDE.createModelSource, createModelStatus and modelsUtil. */
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};

    function deepFreeze(value) {
        if (value && typeof value === 'object') {
            Object.freeze(value);
            for (const key of Object.keys(value)) deepFreeze(value[key]);
        }
        return value;
    }

    // MODELS-BEGIN
    const MODELS = deepFreeze({
        "engine": {
            "version": "4.2.2",
            "revision": "d5ad8824d2f5305114f9b2eceb1e7c682b4edfc1",
            "files": {
                "cactus.js": { "size": 62319, "sha256": "5c86183d227d5a4a82f7cc80079fff3d85543841c7086a357953218a4a7f0912" },
                "cactus.wasm": { "size": 1409412, "sha256": "97e7cd983709da956bd9a9baf53ca452d4c82c78a128ca04ec5676310e554b39" }
            }
        },
        "models": {
            "needle3": { "repo": "Cactus-Compute/needle3", "revision": "c95d25b4efa1e9601e785d92438e4ade0dbddbf8", "file": "needle3.cact", "size": 35335380, "sha256": "c9d915eca282ed42d1a09b143b592adb4cc6744ffe2d294adf5cfc5548170c38", "license": "apache-2.0" },
            "whistle": { "repo": "Cactus-Compute/whistle", "revision": "88cb00eeb8928ddbcd410b491584f938ba030b07", "file": "whistle.cact", "size": 16919407, "sha256": "b6e02f048568ac5d01a2042556c658061e699acbc0aa2a1439f52f3d461dffeb", "license": "apache-2.0" },
            "mirage": { "repo": "Cactus-Compute/mirage", "revision": "3d03cee88c0acbe4e71b94b567ab14e6e55f40c9", "file": "mirage.cact", "size": 21611043, "sha256": "4249a0f7515272ff76b9414bec17d7e7daf84b15b66c7fb4f17fce1e66f9f237", "license": "apache-2.0" }
        }
    });
    // MODELS-END

    const LIST_URL = '/api/wasbas/models';
    const DOWNLOAD_URL = '/api/wasbas/models/download';
    const FILE_URL = '/api/wasbas/models/file?name=';
    const WASM_URL = '/js/vendor/wasbas/cactus.wasm';
    const POLL_MS = 500;
    const MAX_MISSING_POLLS = 6;
    const SERVER_REASONS = { network: 'network', checksum: 'checksum', io: 'failed' };
    const CACHE_NAME = 'wasbas-models-v1';
    const CACHE_KEY = 'https://wasbas-models.invalid/';
    const REMOTE_HOSTS = 'https://huggingface.co https://*.huggingface.co https://*.hf.co';
    const NATIVE_MAX = 128 * 1048576;
    const PAGE_OVERHEAD = 4 * 1048576;
    const ENGINE_BYTES = 1409412; // the pinned size of cactus.wasm, for the export size estimate
    const ASK_KEYS = ['wasbas.models.ask', 'wasbas.models.remote_notice'];
    const B64_STEP = 4 << 20; // characters per atob call (a multiple of 4)

    // remoteURL(name) → the one URL a remote model is fetched from, built from the catalogue only.
    function remoteURL(name, catalog) {
        const m = (catalog || MODELS).models[name];
        if (!m) return '';
        return 'https://huggingface.co/' + m.repo.split('/').map(encodeURIComponent).join('/') + '/resolve/' +
            encodeURIComponent(m.revision) + '/' + encodeURIComponent(m.file);
    }

    // decodeBase64(text, size) → Uint8Array of exactly size bytes, or null. The element's content is never trusted:
    // the text length must be what size implies (no line breaks), a bad character fails, and the result is allocated
    // from size, never from the text length.
    function decodeBase64(text, size) {
        if (typeof text !== 'string' || !Number.isInteger(size) || size < 0) return null;
        const s = text.trim();
        if (s.length !== 4 * Math.ceil(size / 3)) return null;
        try {
            if (typeof Uint8Array.fromBase64 === 'function') {
                const out = Uint8Array.fromBase64(s, { lastChunkHandling: 'strict' });
                if (out.length !== size) return null;
                return out.byteOffset === 0 && out.buffer.byteLength === size ? out : out.slice();
            }
            const out = new Uint8Array(size);
            let at = 0;
            for (let i = 0; i < s.length; i += B64_STEP) {
                const bin = atob(s.slice(i, i + B64_STEP));
                if (at + bin.length > size) return null;
                for (let j = 0; j < bin.length; j++) out[at + j] = bin.charCodeAt(j);
                at += bin.length;
            }
            return at === size ? out : null;
        } catch (err) {
            return null;
        }
    }

    // toBase64(bytes) → Promise<string> (standard alphabet, padded).
    function toBase64(bytes) {
        const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        if (typeof view.toBase64 === 'function') return Promise.resolve(view.toBase64());
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).slice(String(reader.result).indexOf(',') + 1));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(new Blob([view]));
        });
    }

    const MODES = { html: ['embed', 'remote'], backend: ['embed', 'remote'], native: ['embed'], install: ['host'] };
    function modelModes(kind) {
        return (MODES[kind] || []).slice();
    }
    function modelSize(names, catalog) {
        let sum = 0;
        for (const n of names) sum += (catalog || MODELS).models[n].size;
        return sum;
    }
    function embedEstimate(names, assetBytes) {
        return Math.ceil((modelSize(names) + ENGINE_BYTES) * 4 / 3) + Math.ceil((assetBytes || 0) * 4 / 3) + PAGE_OVERHEAD;
    }

    // readBounded(res, size, onBytes) → {bytes: ArrayBuffer} | {reason}: reads into a buffer allocated from size and
    // stops as soon as more than size bytes arrive ('checksum'); fewer end with 'network'.
    async function readBounded(res, size, onBytes) {
        const body = res && res.body;
        if (!body || typeof body.getReader !== 'function') {
            // Without a stream the whole body is held in memory: the announced length is checked first, and a body
            // without a usable length is refused. arrayBuffer() decodes a compressed body first, so any
            // content-encoding other than identity is refused, as is an answer that is missing altogether.
            const headers = res && res.headers && typeof res.headers.get === 'function' ? res.headers : null;
            if (!headers) return { reason: 'network' };
            const coding = headers.get('content-encoding');
            if (coding && String(coding).trim().toLowerCase() !== 'identity') return { reason: 'network' };
            const head = headers.get('content-length');
            const announced = head !== null && /^\d+$/.test(String(head).trim()) ? Number(head) : -1;
            if (announced < 0) return { reason: 'network' };
            if (announced > size) return { reason: 'checksum' };
            const buf = await res.arrayBuffer();
            if (buf.byteLength > size) return { reason: 'checksum' };
            if (buf.byteLength < size) return { reason: 'network' };
            if (onBytes) onBytes(size);
            return { bytes: buf };
        }
        const reader = body.getReader();
        const out = new Uint8Array(size);
        let at = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (at + value.length > size) {
                try { reader.cancel().catch(() => {}); } catch (err) { /* the answer is already known */ }
                return { reason: 'checksum' };
            }
            out.set(value, at);
            at += value.length;
            if (onBytes) onBytes(at);
        }
        return at < size ? { reason: 'network' } : { bytes: out.buffer };
    }

    function fill(text, vars) {
        let out = String(text);
        for (const [name, value] of Object.entries(vars || {})) out = out.split('{' + name + '}').join(String(value));
        return out;
    }

    // requiredModels names the models that a program's host imports need (V3), in catalogue order: complete and embed
    // need needle3, transcribe whistle, describe mirage.
    const MODEL_OF = { 'wb_ai.complete': 'needle3', 'wb_ai.embed': 'needle3', 'wb_ai.transcribe': 'whistle', 'wb_ai.describe': 'mirage' };
    function requiredModels(imports) {
        const need = new Set((Array.isArray(imports) ? imports : []).map(name => MODEL_OF[name]));
        return Object.keys(MODELS.models).filter(name => need.has(name));
    }

    // Pure-JS SHA-256 for pages without crypto.subtle (plain HTTP on the LAN is not a secure context). It hashes in
    // chunks and yields to the event loop between them, so the page stays responsive on a 35 MB model.
    const K256 = new Uint32Array([
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ]);
    const SHA_CHUNK = 1 << 19; // bytes hashed between two yields (a multiple of 64)

    function sha256Blocks(h, bytes, start, end, w) {
        for (let off = start; off < end; off += 64) {
            for (let i = 0; i < 16; i++) {
                const j = off + i * 4;
                w[i] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
            }
            for (let i = 16; i < 64; i++) {
                const a = w[i - 15], b = w[i - 2];
                const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
                const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
                w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
            }
            let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
            for (let i = 0; i < 64; i++) {
                const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
                const t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
                const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
                const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
                hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
            }
            h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
            h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
        }
    }

    // sha256Hex(buffer, pause) → lower-case hex digest; pause() is awaited between chunks (default: a macrotask).
    async function sha256Hex(buffer, pause) {
        const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer.buffer || buffer, buffer.byteOffset || 0, buffer.byteLength);
        const yieldNow = pause || (() => new Promise(resolve => setTimeout(resolve, 0)));
        const h = new Int32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
        const w = new Int32Array(64);
        const full = bytes.length - (bytes.length % 64);
        for (let at = 0; at < full; at += SHA_CHUNK) {
            sha256Blocks(h, bytes, at, Math.min(at + SHA_CHUNK, full), w);
            if (at + SHA_CHUNK < full) await yieldNow();
        }
        const rest = bytes.length - full;
        const tail = new Uint8Array(rest + 9 <= 64 ? 64 : 128);
        tail.set(bytes.subarray(full));
        tail[rest] = 0x80;
        const bits = bytes.length * 8;
        const view = new DataView(tail.buffer);
        view.setUint32(tail.length - 8, Math.floor(bits / 4294967296));
        view.setUint32(tail.length - 4, bits >>> 0);
        sha256Blocks(h, tail, 0, tail.length, w);
        let hex = '';
        for (const word of h) hex += (word >>> 0).toString(16).padStart(8, '0');
        return hex;
    }

    // verify resolves true when the SHA-256 of buffer is sha (lower-case hex). Without crypto.subtle (or with
    // subtle === 'js', for tests) the pure-JS hash runs.
    async function verify(buffer, sha, subtle) {
        const engine = subtle === 'js' ? null : subtle || (globalThis.crypto && globalThis.crypto.subtle);
        if (!engine) return (await sha256Hex(buffer)) === sha;
        const digest = new Uint8Array(await engine.digest('SHA-256', buffer));
        let hex = '';
        for (const b of digest) hex += b.toString(16).padStart(2, '0');
        return hex === sha;
    }

    // A throw from verify (a rejected digest) counts as a failed check for that model, never as a failure of the run.
    async function verified(buffer, sha, subtle) {
        try {
            return await verify(buffer, sha, subtle);
        } catch (err) {
            return false;
        }
    }

    // getBytes → {bytes} | {reason} | null: it reads at most size bytes (the pinned size); more is 'checksum', fewer or an
    // unusable body is 'network', a failed request is null.
    async function getBytes(doFetch, url, signal, size) {
        const res = await doFetch(url, { credentials: 'same-origin', cache: 'no-store', signal });
        if (!res || res.status !== 200) return null;
        return readBounded(res, size);
    }

    // askOnce asks the user once per attempt: the question of a model is shared by the callers of one run, a yes covers
    // one attempt (the caller clears it when the attempt ends) and a decline holds for the run.
    function askOnce(asked, status, name, size, key, own) {
        let q = asked.get(name);
        if (!q) {
            q = { yes: false };
            q.promise = Promise.resolve().then(() => (key ? status.ask(name, size, key) : status.ask(name, size))).then(v => (q.yes = !!v), () => false);
            asked.set(name, q);
        }
        own.q = q;
        return q;
    }

    // serverModel: the AuraGo host flow for one model (list, ask, POST download, poll, and with bytes: true the GET and
    // the check). It resolves {ok: true, bytes?} or {ok: false, reason, line}; reason null means the run moved on
    // (stopped or replaced) and nothing is to be reported. Every network read carries o.signal.
    async function serverModel(o) {
        const { api, status, name, signal } = o;
        const catalog = o.catalog || MODELS;
        const model = catalog.models[name];
        const doFetch = o.fetch || ((...args) => globalThis.fetch(...args));
        const delay = o.delay || (ms => new Promise(resolve => setTimeout(resolve, ms)));
        const live = o.live || (() => true);
        const progress = o.progress || (() => {});
        const seen = o.visible || (() => {});
        const asked = o.asked || new Map();
        const own = o.own || {};
        const pollMs = o.pollMs === undefined ? POLL_MS : o.pollMs;
        const stale = { ok: false, reason: null };
        const bad = (reason, line) => ({ ok: false, reason, line });
        const list = async () => {
            const body = await api(LIST_URL, { signal });
            const entries = {};
            if (body && Array.isArray(body.models)) for (const e of body.models) if (e && typeof e.name === 'string') entries[e.name] = e;
            return { entries, downloads: !!(body && body.downloads) };
        };
        let missingPolls = 0;
        let started = false;
        let ready = false;
        while (!ready) {
            if (!live()) return stale;
            let info;
            try {
                info = await list();
            } catch (err) {
                return bad('network');
            }
            if (!live()) return stale;
            const entry = info.entries[name] || { state: 'missing' };
            if (entry.state === 'ready' || entry.state === 'downloading') seen();
            if (entry.state === 'ready') {
                ready = true;
            } else if (entry.state === 'downloading') {
                started = true;
                progress(Math.min(Number(entry.loaded) || 0, model.size));
                await delay(pollMs);
            } else if (started && entry.state === 'failed') {
                return bad(SERVER_REASONS[entry.reason] || 'failed');
            } else if (started && entry.state === 'missing' && ++missingPolls >= MAX_MISSING_POLLS) {
                return bad('failed');
            } else if (started) {
                await delay(pollMs);
            } else {
                if (!info.downloads) return bad('offline', 'offline');
                const q = askOnce(asked, status, name, model.size, null, own);
                const yes = await q.promise;
                if (!live()) return stale;
                if (!yes) {
                    // A decline holds for this run only: the next run asks again.
                    if (asked.get(name) === q) asked.delete(name);
                    return bad('declined', 'declined');
                }
                seen();
                if (o.ready) o.ready();
                try {
                    await api(DOWNLOAD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }), signal });
                } catch (err) {
                    return bad('missing');
                }
                started = true;
            }
        }
        if (!live()) return stale;
        if (!o.bytes) return { ok: true };
        let got;
        try {
            got = await getBytes(doFetch, FILE_URL + encodeURIComponent(name), signal, model.size);
        } catch (err) {
            got = null;
        }
        if (!live()) return stale;
        if (!got || got.reason === 'network') return bad('network');
        const bytes = got.bytes;
        if (!bytes || bytes.byteLength !== model.size || !await verified(bytes, model.sha256, o.subtle)) return bad('checksum');
        return { ok: true, bytes };
    }

    function createModelSource(options) {
        const o = options || {};
        const { api, t, status } = o;
        const catalog = o.catalog || MODELS;
        const mode = o.mode === 'embed' || o.mode === 'remote' ? o.mode : 'host';
        const backend = !!o.backend;
        const page = o.page || null;
        const doFetch = o.fetch || ((...args) => globalThis.fetch(...args));
        const delay = o.delay || (ms => new Promise(resolve => setTimeout(resolve, ms)));
        const subtle = o.subtle;
        const cache = new Map(); // verified bytes for the session: 'engine' and the models of the current run
        const asked = new Map(); // model name → {promise, yes}: the question of the attempt in progress; a yes covers that attempt only
        const dropAsked = () => asked.clear();
        let current = null;
        let storePromise = null; // the CacheStorage trial, made once

        // The cache is found by trial, never inferred from the page address.
        function openCache() {
            if (!storePromise) {
                storePromise = (async () => {
                    try {
                        const ct = o.caches || globalThis.caches;
                        return ct ? (await ct.open(CACHE_NAME)) || null : null;
                    } catch (err) {
                        return null;
                    }
                })();
            }
            return storePromise;
        }

        // A hit is never trusted: any page of the same origin can write into this cache. It must have the pinned size
        // and SHA-256; a bad one is deleted and counts as a miss.
        async function fromCache(store, model) {
            if (!store) return null;
            const key = CACHE_KEY + model.sha256;
            let bytes = null;
            try {
                const res = await store.match(key);
                if (!res) return null;
                const got = await readBounded(res, model.size);
                bytes = got.bytes || null;
            } catch (err) {
                bytes = null;
            }
            if (bytes && bytes.byteLength === model.size && await verified(bytes, model.sha256, subtle)) return bytes;
            try { await store.delete(key); } catch (err) { /* the entry stays; it is checked again next time */ }
            return null;
        }
        async function toCache(store, model, bytes) {
            if (!store) return;
            try {
                await store.put(CACHE_KEY + model.sha256, new Response(bytes.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
            } catch (err) { /* a full or refused cache is not an error */ }
        }

        async function run(job, required) {
            const { runId, post, abort } = job;
            const signal = abort.signal;
            const live = () => current === job;
            const sizes = {};
            const loaded = {};
            let total = 0;
            for (const name of required) {
                sizes[name] = catalog.models[name].size;
                loaded[name] = 0;
                total += sizes[name];
            }
            let lastPosted = -1;
            let visible = false; // the line stays empty until the user has answered the download question
            const report = () => {
                if (!live()) return;
                let sum = 0;
                for (const name of required) sum += Math.min(loaded[name], sizes[name]);
                if (sum === lastPosted) return;
                lastPosted = sum;
                post({ type: 'wb:ai-progress', loaded: sum, total });
                if (visible) status.show('progress', { percent: total > 0 ? Math.floor(100 * sum / total) : 100 });
            };
            const fail = (name, reason, line) => {
                if (!live()) return;
                asked.delete(name); // consent covers one attempt: a failed one asks again next run
                post({ type: 'wb:ai-model', name, error: reason });
                status.show(line || 'failed', { name });
            };
            const pageText = id => {
                const el = page && typeof page.getElementById === 'function' ? page.getElementById(id) : null;
                return el ? el.textContent : null;
            };

            // 1. The engine bytes, in every mode (H1): the page element when there is one, else the page's own origin.
            try {
                if (!cache.has('engine')) {
                    const pin = catalog.engine.files['cactus.wasm'];
                    let bytes;
                    if (page && pageText('wb-engine') !== null) {
                        const view = decodeBase64(pageText('wb-engine'), pin.size);
                        bytes = view ? view.buffer : null;
                    } else {
                        const got = await getBytes(doFetch, WASM_URL, signal, pin.size);
                        bytes = got && got.bytes ? got.bytes : null;
                    }
                    if (!bytes || bytes.byteLength !== pin.size || !await verify(bytes, pin.sha256, subtle)) throw new Error('engine');
                    cache.set('engine', bytes);
                }
            } catch (err) {
                for (const name of required) fail(name, 'failed');
                return;
            }
            if (!live()) return;
            post({ type: 'wb:ai-engine', wasm: cache.get('engine').slice(0) }, undefined, true);
            report();

            // The remote download: only the pinned URL of the catalogue, a simple CORS request, a bounded read.
            const remoteModel = async (name, own) => {
                const model = catalog.models[name];
                const q = askOnce(asked, status, name, model.size, 'wasbas.models.remote_notice', own);
                const yes = await q.promise;
                if (!live()) return { ok: false, reason: null };
                if (!yes) {
                    if (asked.get(name) === q) asked.delete(name);
                    return { ok: false, reason: 'declined', line: 'declined' };
                }
                visible = true;
                report();
                const offline = () => (typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'network');
                let res;
                try {
                    res = await doFetch(remoteURL(name, catalog), { mode: 'cors', credentials: 'omit', redirect: 'follow', referrerPolicy: 'no-referrer', signal });
                } catch (err) {
                    return { ok: false, reason: offline(), line: 'remote_offline' };
                }
                if (!live()) return { ok: false, reason: null };
                if (!res || res.status !== 200) return { ok: false, reason: 'network', line: 'remote_offline' };
                let got;
                try {
                    got = await readBounded(res, model.size, n => { loaded[name] = n; report(); });
                } catch (err) {
                    return { ok: false, reason: live() ? offline() : null, line: 'remote_offline' };
                }
                if (!live()) return { ok: false, reason: null };
                if (!got.bytes) return { ok: false, reason: got.reason, line: got.reason === 'network' ? 'remote_offline' : undefined };
                if (!await verified(got.bytes, model.sha256, subtle)) return { ok: false, reason: 'checksum' };
                return { ok: true, bytes: got.bytes };
            };
            // The portable server of an exported app serves its pack models itself; nothing is asked.
            const backendModel = async name => {
                const model = catalog.models[name];
                let res;
                try {
                    res = await doFetch('/wb/models/' + encodeURIComponent(name), { credentials: 'same-origin', cache: 'no-store', signal });
                } catch (err) {
                    return { ok: false, reason: 'network' };
                }
                if (!live()) return { ok: false, reason: null };
                if (!res || res.status !== 200) return { ok: false, reason: 'missing' };
                let got;
                try {
                    got = await readBounded(res, model.size, n => { loaded[name] = n; report(); });
                } catch (err) {
                    return { ok: false, reason: 'network' };
                }
                if (!live()) return { ok: false, reason: null };
                if (!got.bytes) return { ok: false, reason: got.reason };
                if (!await verified(got.bytes, model.sha256, subtle)) return { ok: false, reason: 'checksum' };
                return { ok: true, bytes: got.bytes };
            };
            // 2. The models, one after the other: a question is awaited before the next model starts, so two
            // questions never overlap (ask() would clear the open one). A failed model does not stop the others:
            // each model answers its own jobs (V3).
            const attempt = async (name, own) => {
                if (!live()) return;
                const model = catalog.models[name];
                if (mode === 'embed') {
                    // The bytes are in the page: decoded on every run, checked, never kept in the session Map.
                    const view = decodeBase64(pageText('wb-model-' + name), model.size);
                    if (!view) return fail(name, 'missing');
                    const buf = view.buffer;
                    if (!await verified(buf, model.sha256, subtle)) return fail(name, 'checksum');
                    if (!live()) return;
                    loaded[name] = sizes[name];
                    post({ type: 'wb:ai-model', name, bytes: buf }, undefined, true);
                    report();
                    return;
                }
                let bytes = cache.get(name);
                if (bytes) visible = true;
                let store = null;
                if (!bytes) {
                    store = await openCache();
                    if (!live()) return;
                    bytes = await fromCache(store, model);
                    if (!live()) return;
                    if (bytes) {
                        visible = true;
                        cache.set(name, bytes);
                    }
                }
                if (!bytes) {
                    let got;
                    if (mode === 'remote') {
                        got = await remoteModel(name, own);
                    } else if (backend) {
                        got = await backendModel(name);
                    } else {
                        got = await serverModel({
                            api, status, name, signal, catalog, fetch: doFetch, delay, subtle, pollMs: o.pollMs, bytes: true,
                            asked, own, live, visible: () => { visible = true; }, ready: report,
                            progress: n => { loaded[name] = n; report(); },
                        });
                    }
                    if (!live()) return;
                    if (!got.ok) {
                        if (got.reason) fail(name, got.reason, got.line);
                        return;
                    }
                    bytes = got.bytes;
                    cache.set(name, bytes);
                    await toCache(store, model, bytes);
                    if (!live()) return;
                    if (!store && (mode === 'remote' || backend) && status.note) status.note('wasbas.models.no_cache');
                }
                loaded[name] = sizes[name];
                post({ type: 'wb:ai-model', name, bytes: bytes.slice(0) }, undefined, true);
                report();
            };
            // The yes covers one attempt: it ends with the attempt, whether it finished, failed or was stopped (S3).
            for (const name of required) {
                const own = { q: null };
                try {
                    await attempt(name, own);
                } finally {
                    if (own.q && asked.get(name) === own.q) asked.delete(name);
                }
            }
        }

        return {
            // start(imports, runId, post): post(msg, transferList) posts to the runner of this run.
            start(imports, runId, post) {
                const required = requiredModels(imports);
                const job = { runId, abort: new AbortController(), post: (msg, transfer, own) => post(msg, own ? [msg.wasm || msg.bytes] : transfer) };
                if (current) current.abort.abort();
                current = job;
                dropAsked();
                // The bound (G10): the session keeps the engine and the models of this run only.
                for (const key of [...cache.keys()]) if (key !== 'engine' && !required.includes(key)) cache.delete(key);
                if (required.length === 0) return Promise.resolve();
                return run(job, required).catch(() => {
                    if (current === job) for (const name of required) job.post({ type: 'wb:ai-model', name, error: 'failed' });
                });
            },
            stop() {
                if (current) current.abort.abort();
                current = null;
                dropAsked();
            },
            held() {
                return [...cache.keys()];
            },
        };
    }

    function createModelStatus(root, node, t) {
        const tr = (key, vars) => fill(t(key, vars), vars);
        const chip = document.createElement('span');
        chip.className = 'wb-model-status';
        chip.setAttribute('role', 'status');
        chip.hidden = true;
        if (node && node.parentNode) node.parentNode.insertBefore(chip, node.nextSibling);
        let state = '';
        const problems = new Map(); // model name → 'failed' | 'offline' | 'remote_offline' | 'declined': what the line must keep naming this run
        let bar = null;
        let pending = null; // resolves the open question
        let noteText = ''; // a short remark after the chip text (no_cache); the next clear() drops it
        let last = ['', null]; // the latest show() call, so note() can redraw the line

        // One model's state never hides another model's failure: every failed, offline or declined model stays named
        // until the run ends, in catalogue order. The first reason for a model is the specific one and stays.
        function problemLines() {
            const lines = [];
            for (const name of Object.keys(MODELS.models).concat('phonon')) {
                if (problems.has(name)) lines.push(tr('wasbas.models.' + problems.get(name), { name }));
            }
            return lines;
        }
        function show(next, info) {
            const i = info || {};
            const bad = next === 'failed' || next === 'offline' || next === 'remote_offline' || next === 'declined';
            last = [next, info];
            if (bad && (Object.prototype.hasOwnProperty.call(MODELS.models, i.name) || i.name === 'phonon') && !problems.has(i.name)) problems.set(i.name, next);
            let text = '';
            let lines = [];
            if (problems.size > 0) {
                const reasons = new Set(problems.values());
                state = reasons.has('failed') ? 'failed' : reasons.has('offline') ? 'offline' : reasons.has('remote_offline') ? 'remote_offline' : 'declined';
                lines = problemLines();
                text = lines.join(' ');
            } else {
                state = next;
                if (next === 'progress') text = tr(i.saved ? 'wasbas.models.checking' : 'wasbas.models.progress', { percent: i.percent });
                else if (next === 'working') text = tr('wasbas.models.working');
                else if (next === 'ready') text = tr('wasbas.models.ready');
                else if (bad) text = tr('wasbas.models.' + next, { name: i.name });
                else state = '';
                if (i.backend) text += ' · ' + i.backend;
            }
            if (noteText) {
                text = text ? text + ' \u00b7 ' + noteText : noteText;
                if (lines.length) lines = lines.concat(noteText);
            }
            chip.textContent = text;
            chip.title = lines.length > 1 ? lines.join('\n') : text;
            chip.hidden = !text;
            chip.dataset.state = state;
            // The thin bar under a progress line follows this custom property (no layout change).
            if (chip.style) {
                if (state === 'progress') chip.style.setProperty('--wb-model-pct', Math.max(0, Math.min(100, Number(i.percent) || 0)) + '%');
                else chip.style.removeProperty('--wb-model-pct');
            }
        }
        // clear(keepProblems): a new question keeps the models already named; only a new run drops them.
        function clear(keepProblems) {
            if (bar) {
                bar.remove();
                bar = null;
            }
            if (pending) {
                const settle = pending;
                pending = null;
                settle(false); // a cleared question counts as "not in this run"
            }
            state = '';
            if (!keepProblems) problems.clear();
            noteText = '';
            last = ['', null];
            chip.textContent = '';
            chip.title = '';
            chip.hidden = true;
            delete chip.dataset.state;
            if (chip.style) chip.style.removeProperty('--wb-model-pct');
            if (keepProblems && problems.size > 0) show('', null);
        }
        function note(key) {
            noteText = tr(key);
            show(last[0], last[1]);
        }
        function ask(name, size, key, source) {
            clear(true);
            return new Promise(resolve => {
                pending = resolve;
                const el = bar = document.createElement('div');
                el.className = 'wb-consent';
                el.dataset.kind = 'models';
                el.setAttribute('role', 'alertdialog');
                const text = document.createElement('p');
                text.className = 'wb-consent-text';
                text.id = 'wb-consent-models-text';
                text.textContent = tr(ASK_KEYS.includes(key) ? key : ASK_KEYS[0], { name, size: Math.round(size / 1048576) + ' MB' });
                if (source === 'local') text.textContent = tr('wasbas.models.local_gguf');
                el.setAttribute('aria-labelledby', text.id);
                const yes = document.createElement('button');
                yes.type = 'button';
                yes.className = 'wb-btn wb-consent-btn';
                yes.dataset.act = 'allow';
                yes.textContent = tr('wasbas.models.download');
                const no = document.createElement('button');
                no.type = 'button';
                no.className = 'wb-btn wb-consent-btn';
                no.dataset.act = 'deny';
                no.textContent = tr('wasbas.models.not_now');
                el.append(text);
                if (source !== 'local') el.append(yes);
                if (source === 'local' || source === 'auto') {
                    const input = document.createElement('input');
                    input.type = 'file';
                    input.accept = '.gguf';
                    input.hidden = true;
                    input.addEventListener('change', () => { if (input.files[0]) answer(input.files[0]); });
                    const local = document.createElement('button');
                    local.type = 'button';
                    local.className = 'wb-btn wb-consent-btn';
                    local.textContent = tr('wasbas.models.open_gguf');
                    local.addEventListener('click', event => { if (event.isTrusted) input.click(); });
                    el.append(local, input);
                }
                el.append(no);
                const answer = value => {
                    if (bar !== el) return;
                    el.remove();
                    bar = null;
                    pending = null;
                    const frame = root.querySelector('.wb-runner-frame');
                    if (frame && typeof frame.focus === 'function') frame.focus();
                    resolve(value);
                };
                // Only a real click or key of the user agrees to a download (a script cannot click for them).
                el.addEventListener('click', event => {
                    if (!event.isTrusted) return;
                    const act = event.target instanceof Element ? event.target.closest('[data-act]') : null;
                    if (act && el.contains(act)) answer(act.dataset.act === 'allow');
                });
                el.addEventListener('keydown', event => {
                    if (event.key !== 'Escape' || !event.isTrusted) return;
                    event.preventDefault();
                    event.stopPropagation();
                    answer(false);
                });
                (root.querySelector('.wb-runner-pane') || root).appendChild(el);
                no.focus(); // the declining button gets the focus: a stray key must not agree to a download
            });
        }
        return { show, ask, note, clear };
    }

    IDE.createModelSource = createModelSource;
    IDE.createModelStatus = createModelStatus;
    IDE.modelsUtil = {
        MODELS, requiredModels, verify, sha256Hex, REMOTE_HOSTS, NATIVE_MAX, remoteURL, decodeBase64, toBase64,
        modelModes, modelSize, embedEstimate, serverModel, readBounded,
    };
})();

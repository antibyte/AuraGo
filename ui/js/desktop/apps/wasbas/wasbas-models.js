/* WasBas parent model source and model line (AI and media plan 2, §4.9, §9). The sandboxed runner never fetches a
   model or the engine: this module does it in the parent page and hands over verified bytes.
   - createModelSource({api, t, status}) → {start(imports, runId, post), stop()}. start() runs on the first
     wb:ai-status of a run: it posts wb:ai-engine (the pinned cactus.wasm from the page's own origin), then for each
     required model it reads the server list, asks once per session before a download (status.ask), downloads only
     through POST /api/wasbas/models/download, polls the server, reads GET /api/wasbas/models/file, checks the bytes
     against the catalogue checksum and posts wb:ai-model with a copy. wb:ai-progress follows the loaded bytes.
     Nothing from the runner selects a URL: a model is named by the catalogue only.
   - createModelStatus(root, node, t) → {show(state, info), ask(name, size) → Promise<boolean>, clear()}: a status
     chip (role="status") next to the run status and the consent bar with two buttons.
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

    function createModelSource(options) {
        const o = options || {};
        const { api, t, status } = o;
        const doFetch = o.fetch || ((...args) => globalThis.fetch(...args));
        const delay = o.delay || (ms => new Promise(resolve => setTimeout(resolve, ms)));
        const subtle = o.subtle;
        const cache = new Map(); // verified bytes for the session: 'engine' and the model names
        const asked = new Map(); // model name → {promise, yes}: the question of the attempt in progress; a yes covers that attempt only
        const dropAsked = () => asked.clear();
        let current = null;

        async function getBytes(url) {
            const res = await doFetch(url, { credentials: 'same-origin', cache: 'no-store' });
            if (!res || res.status !== 200) return null;
            return res.arrayBuffer();
        }

        async function listModels() {
            const body = await api(LIST_URL);
            const entries = {};
            if (body && Array.isArray(body.models)) for (const e of body.models) if (e && typeof e.name === 'string') entries[e.name] = e;
            return { entries, downloads: !!(body && body.downloads) };
        }

        async function run(job, required) {
            const { runId, post } = job;
            const live = () => current === job;
            const sizes = {};
            const loaded = {};
            let total = 0;
            for (const name of required) {
                sizes[name] = MODELS.models[name].size;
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

            // 1. The engine bytes, in every mode (H1).
            try {
                if (!cache.has('engine')) {
                    const bytes = await getBytes(WASM_URL);
                    const pin = MODELS.engine.files['cactus.wasm'];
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

            // 2. The models, one after the other: a question is awaited before the next model starts, so two
            // questions never overlap (ask() would clear the open one). A failed model does not stop the others:
            // each model answers its own jobs (V3).
            const attempt = async (name, own) => {
                if (!live()) return;
                const model = MODELS.models[name];
                let bytes = cache.get(name);
                if (bytes) visible = true;
                if (!bytes) {
                    let missingPolls = 0;
                    let started = false;
                    let result = null;
                    while (!result) {
                        if (!live()) return;
                        let info;
                        try {
                            info = await listModels();
                        } catch (err) {
                            return fail(name, 'network');
                        }
                        if (!live()) return;
                        const entry = info.entries[name] || { state: 'missing' };
                        if (entry.state === 'ready' || entry.state === 'downloading') visible = true;
                        if (entry.state === 'ready') {
                            result = { ready: true };
                        } else if (entry.state === 'downloading') {
                            started = true;
                            loaded[name] = Math.min(Number(entry.loaded) || 0, sizes[name]);
                            report();
                            await delay(o.pollMs === undefined ? POLL_MS : o.pollMs);
                        } else if (started && entry.state === 'failed') {
                            return fail(name, SERVER_REASONS[entry.reason] || 'failed');
                        } else if (started && entry.state === 'missing' && ++missingPolls >= MAX_MISSING_POLLS) {
                            return fail(name, 'failed');
                        } else if (started) {
                            await delay(o.pollMs === undefined ? POLL_MS : o.pollMs);
                        } else {
                            if (!info.downloads) return fail(name, 'offline', 'offline');
                            let q = asked.get(name);
                            if (!q) {
                                q = { yes: false };
                                q.promise = Promise.resolve().then(() => status.ask(name, sizes[name])).then(v => (q.yes = !!v), () => false);
                                asked.set(name, q);
                            }
                            own.q = q;
                            const yes = await q.promise;
                            if (!live()) return;
                            if (!yes) {
                                // A decline holds for this run only: the next run asks again.
                                if (asked.get(name) === q) asked.delete(name);
                                return fail(name, 'declined', 'declined');
                            }
                            visible = true;
                            report();
                            try {
                                await api(DOWNLOAD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
                            } catch (err) {
                                return fail(name, 'missing');
                            }
                            started = true;
                        }
                    }
                    if (!live()) return;
                    try {
                        bytes = await getBytes(FILE_URL + encodeURIComponent(name));
                    } catch (err) {
                        bytes = null;
                    }
                    if (!live()) return;
                    if (!bytes) return fail(name, 'network');
                    if (bytes.byteLength !== model.size || !await verify(bytes, model.sha256, subtle)) return fail(name, 'checksum');
                    cache.set(name, bytes);
                }
                if (!live()) return;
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
                const job = { runId, post: (msg, transfer, own) => post(msg, own ? [msg.wasm || msg.bytes] : transfer) };
                current = job;
                dropAsked();
                if (required.length === 0) return Promise.resolve();
                return run(job, required).catch(() => {
                    if (current === job) for (const name of required) job.post({ type: 'wb:ai-model', name, error: 'failed' });
                });
            },
            stop() {
                current = null;
                dropAsked();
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
        const problems = new Map(); // model name → 'failed' | 'offline' | 'declined': what the line must keep naming this run
        let bar = null;
        let pending = null; // resolves the open question

        // One model's state never hides another model's failure: every failed, offline or declined model stays named
        // until the run ends, in catalogue order. The first reason for a model is the specific one and stays.
        function problemLines() {
            const lines = [];
            for (const name of Object.keys(MODELS.models)) {
                if (problems.has(name)) lines.push(tr('wasbas.models.' + problems.get(name), { name }));
            }
            return lines;
        }
        function show(next, info) {
            const i = info || {};
            const bad = next === 'failed' || next === 'offline' || next === 'declined';
            if (bad && Object.prototype.hasOwnProperty.call(MODELS.models, i.name) && !problems.has(i.name)) problems.set(i.name, next);
            let text = '';
            let lines = [];
            if (problems.size > 0) {
                const reasons = new Set(problems.values());
                state = reasons.has('failed') ? 'failed' : reasons.has('offline') ? 'offline' : 'declined';
                lines = problemLines();
                text = lines.join(' ');
            } else {
                state = next;
                if (next === 'progress') text = tr('wasbas.models.progress', { percent: i.percent });
                else if (next === 'working') text = tr('wasbas.models.working');
                else if (next === 'ready') text = tr('wasbas.models.ready');
                else if (bad) text = tr('wasbas.models.' + next, { name: i.name });
                else state = '';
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
        function clear() {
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
            problems.clear();
            chip.textContent = '';
            chip.title = '';
            chip.hidden = true;
            delete chip.dataset.state;
            if (chip.style) chip.style.removeProperty('--wb-model-pct');
        }
        function ask(name, size) {
            clear();
            return new Promise(resolve => {
                pending = resolve;
                const el = bar = document.createElement('div');
                el.className = 'wb-consent';
                el.dataset.kind = 'models';
                el.setAttribute('role', 'alertdialog');
                const text = document.createElement('p');
                text.className = 'wb-consent-text';
                text.id = 'wb-consent-models-text';
                text.textContent = tr('wasbas.models.ask', { name, size: Math.round(size / 1048576) + ' MB' });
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
                el.append(text, yes, no);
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
        return { show, ask, clear };
    }

    IDE.createModelSource = createModelSource;
    IDE.createModelStatus = createModelStatus;
    IDE.modelsUtil = { MODELS, requiredModels, verify, sha256Hex };
})();

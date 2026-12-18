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

    // requiredModels names the models that a program's host imports need (H12): text jobs need needle3.
    function requiredModels(imports) {
        const list = Array.isArray(imports) ? imports : [];
        return list.some(name => name === 'wb_ai.complete' || name === 'wb_ai.embed') ? ['needle3'] : [];
    }

    // verify resolves true when the SHA-256 of buffer is sha (lower-case hex).
    async function verify(buffer, sha, subtle) {
        const engine = subtle || (globalThis.crypto && globalThis.crypto.subtle);
        if (!engine) return false;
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
        const asked = new Map(); // model name → {promise, yes}: one question per model and run; only "Download" outlives a run
        const dropPending = () => { for (const [name, q] of asked) if (!q.yes) asked.delete(name); };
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

            // 2. The models, one after the other.
            for (const name of required) {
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
            }
        }

        return {
            // start(imports, runId, post): post(msg, transferList) posts to the runner of this run.
            start(imports, runId, post) {
                const required = requiredModels(imports);
                const job = { runId, post: (msg, transfer, own) => post(msg, own ? [msg.wasm || msg.bytes] : transfer) };
                current = job;
                dropPending();
                if (required.length === 0) return Promise.resolve();
                return run(job, required).catch(() => {
                    if (current === job) for (const name of required) job.post({ type: 'wb:ai-model', name, error: 'failed' });
                });
            },
            stop() {
                current = null;
                dropPending();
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
        let bar = null;
        let pending = null; // resolves the open question

        function show(next, info) {
            const i = info || {};
            if (next === 'failed' && (state === 'offline' || state === 'declined' || state === 'failed')) return;
            state = next;
            let text = '';
            if (next === 'progress') text = tr('wasbas.models.progress', { percent: i.percent });
            else if (next === 'working') text = tr('wasbas.models.working');
            else if (next === 'ready') text = tr('wasbas.models.ready');
            else if (next === 'failed' || next === 'offline') text = tr('wasbas.models.' + next, { name: i.name });
            else if (next === 'declined') text = tr('wasbas.models.declined');
            else state = '';
            chip.textContent = text;
            chip.title = text;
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
    IDE.modelsUtil = { MODELS, requiredModels, verify };
})();

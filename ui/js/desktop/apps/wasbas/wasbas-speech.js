// WasBas speech source (speech P2b, spec 4.7): the parent side of the narrator. A run that imports wb_tts sends
// wb:tts-status. On the first one this module reads GET /api/wasbas/speech, then fetches the installed voices, the
// engine variant this browser runs and the three Phonon model files. Every file is checked against its pinned size
// and SHA-256 (IDE.modelsUtil, with the pure-JS fallback where crypto.subtle is missing) and kept in CacheStorage by
// SHA-256 where the page has it; a hit is checked again. The runner gets wb:tts-voices first (small), then
// wb:tts-engine, wb:tts-model (or wb:tts-model {error}) and wb:tts-progress. The model line shows the name phonon.
// The IDE keeps no master copy. wasbas-run.js imports this file on demand; it publishes WasBasIDE.createSpeechSource
// and WasBasIDE.speechUtil. Speech P3 (exports, spec 5 and 6) adds WasBasIDE.speechExport: the speech part of the
// export dialog, the files an export carries, and boot(), which runs in an exported page (this file is inlined
// there). An exported page keeps one master copy of each embedded file and checks every file against data.speech.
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

    // The pins of the engine modules and the notice file. Copies: the SPEECH block of scripts/build-wasbas-vendor.mjs
    // and internal/wasbas/speech/catalog.go (EngineInfo); internal/wasbas/speech/mirror_test.go keeps them equal.
    // SPEECH-BEGIN
    const SPEECH = deepFreeze({
        "files": {
            "wasbas-speech.wasm": { "size": 3934422, "sha256": "6428cac3022263a742122a0b0c637ecad0f4d797b9c6e7b1a6f71dc4031f5462" },
            "wasbas-speech-relaxed.wasm": { "size": 3955152, "sha256": "5f3352d57ddee80b9b80b75b95695454e4c8111a4118fbc3f0e57044ef4b66d3" },
            "wasbas-speech-LICENSES.txt": { "size": 296537, "sha256": "e42dc05032ec1a2da96277fa19f57bc5b9c6f3dd8b538b3deefbde9c95a8d2ad" }
        }
    });
    // SPEECH-END

    const NAME = 'phonon';
    const STATUS_URL = '/api/wasbas/speech';
    const FILE_URL = '/api/wasbas/speech/file?';
    const VENDOR_URL = '/js/vendor/wasbas/';
    const CACHE_NAME = 'wasbas-speech-v1';
    const CACHE_KEY = 'https://wasbas-speech.invalid/';
    const MODEL_FILES = ['model.q8.gguf', 'tokenizer.json', 'config.json']; // wb:tts-model weights, tokenizer, config
    const LANGUAGES = ['en', 'fr', 'de', 'es', 'pt'];
    const VOICES_MAX = 200;
    const FILE_MAX = 128 * 1048576;
    const VOICE_MAX = 8 * 1048576;
    // Exports (speech P3): the backend route of the app's server, the readers' URLs and the dialog's limits.
    const WB_URL = '/wb/speech/';
    const RUNTIME_URL = '/js/wasbas/runtime/';
    const SELF_URL = '/js/desktop/apps/wasbas/wasbas-speech.js';
    const LICENCE_URL = 'https://creativecommons.org/licenses/by-nc/4.0/';
    const ENGINE_FILES = ['wasbas-speech.wasm', 'wasbas-speech-relaxed.wasm'];
    const ENGINE_BYTES = ENGINE_FILES.reduce((n, name) => n + SPEECH.files[name].size, 0);
    const EXPORT_VOICES_MAX = 32; // wbapp.MaxSpeechVoices
    const ARCHIVE_MAX = 232 * 1048576; // wbapp.MaxArchive
    const PAGE_OVERHEAD = 4 * 1048576; // wasbas-models.js PAGE_OVERHEAD
    const mb = n => Math.round(n / 1048576) + ' MB';
    let pageDefaults = null; // set by boot() in an exported page
    // A module whose one function runs i8x16.relaxed_swizzle: it validates only where Relaxed SIMD is on.
    const RELAXED_PROBE = new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0,
        10, 16, 1, 14, 0, 65, 0, 253, 15, 65, 0, 253, 15, 253, 128, 2, 26, 11
    ]);

    // engineName picks the module this browser runs: relaxed with Relaxed SIMD, plain with SIMD, '' without SIMD.
    function engineName() {
        if (typeof IDE.supportsSIMD !== 'function' || !IDE.supportsSIMD()) return '';
        try {
            if (WebAssembly.validate(RELAXED_PROBE)) return 'wasbas-speech-relaxed.wasm';
        } catch {
            // No Relaxed SIMD.
        }
        return 'wasbas-speech.wasm';
    }

    function isPin(f, max) {
        return !!f && Number.isSafeInteger(f.size) && f.size > 0 && f.size <= max && typeof f.sha256 === 'string' && /^[0-9a-f]{64}$/.test(f.sha256);
    }

    // checkStatus keeps the parts of the server answer this module uses, or returns null.
    function checkStatus(body) {
        if (!body || typeof body !== 'object' || !Array.isArray(body.files) || !Array.isArray(body.voices)) return null;
        const files = {};
        for (const f of body.files) {
            if (f && MODEL_FILES.includes(f.name) && isPin(f, FILE_MAX)) files[f.name] = { size: f.size, sha256: f.sha256 };
        }
        if (MODEL_FILES.some(name => !files[name])) return null;
        const voices = body.voices.filter(v => v && typeof v.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v.id) &&
            typeof v.name === 'string' && v.name.length > 0 && v.name.length <= 64 && LANGUAGES.includes(v.language) &&
            isPin(v, VOICE_MAX)).slice(0, VOICES_MAX);
        return { ready: body.state === 'ready', files, voices };
    }

    // createSpeechSource({status, fetch, caches, subtle, payload, backend, page}) → {start(runId, post), stop()}. status
    // is the model line of createModelStatus; fetch, caches and subtle are test seams. In an exported page (speech P3)
    // boot() sets payload (data.speech, used instead of the status route), page (its wb-speech-* elements) and backend
    // (the files that are not in the page come from /wb/speech/ of the app's server) for every source.
    function createSpeechSource(options) {
        const o = Object.assign({}, pageDefaults, options);
        const status = o.status || { show() {} };
        const doFetch = o.fetch || ((...args) => globalThis.fetch(...args));
        const subtle = o.subtle;
        let current = null;
        let storePromise = null;
        const payload = o.payload || null;
        // One master copy per embedded file (spec 4.7): decoded on first use, its element emptied, a copy per run.
        const master = new Map();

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
        async function verified(bytes, sha) {
            try {
                return await IDE.modelsUtil.verify(bytes, sha, subtle);
            } catch (err) {
                return false;
            }
        }
        // A hit is never trusted: any page of the same origin can write into this cache. It must have the pinned size
        // and SHA-256; a bad one is deleted and counts as a miss.
        async function fromCache(store, pin) {
            if (!store) return null;
            const key = CACHE_KEY + pin.sha256;
            let bytes = null;
            try {
                const res = await store.match(key);
                if (!res) return null;
                const got = await IDE.modelsUtil.readBounded(res, pin.size);
                bytes = got.bytes || null;
            } catch (err) {
                bytes = null;
            }
            if (bytes && bytes.byteLength === pin.size && await verified(bytes, pin.sha256)) return bytes;
            try { await store.delete(key); } catch (err) { /* the entry stays; it is checked again next time */ }
            return null;
        }
        async function toCache(store, pin, bytes) {
            if (!store) return;
            try {
                await store.put(CACHE_KEY + pin.sha256, new Response(bytes.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
            } catch (err) { /* a full or refused cache is not an error */ }
        }
        // fromPage(id, pin) → a copy of an embedded file, null when its element is bad (length, base64, size or
        // SHA-256), or undefined when the page does not hold it. The element is emptied when it is first read; the
        // map keeps the promise, so a second run that starts meanwhile waits for the same decode.
        async function fromPage(id, pin) {
            if (!payload || !o.page) return undefined;
            if (!master.has(id)) {
                const el = o.page.getElementById(id);
                if (!el) return undefined;
                const text = el.textContent;
                el.textContent = '';
                master.set(id, (async () => {
                    const bytes = IDE.modelsUtil.decodeBase64(text, pin.size);
                    return bytes && await verified(bytes.buffer, pin.sha256) ? bytes.buffer : null;
                })());
            }
            const kept = await master.get(id);
            return kept ? kept.slice(0) : null;
        }

        async function run(job) {
            const { post } = job;
            const signal = job.abort.signal;
            const live = () => current === job;
            const fail = reason => {
                if (!live()) return;
                post({ type: 'wb:tts-model', error: reason });
                status.show('failed', { name: NAME });
            };
            const engine = engineName();
            if (!engine) return fail('unsupported');
            let info = null;
            try {
                if (payload) info = checkStatus({ state: 'ready', files: payload.files, voices: payload.voices });
                else {
                    const res = await doFetch(STATUS_URL, { credentials: 'same-origin', cache: 'no-store', signal });
                    info = res && res.status === 200 ? checkStatus(await res.json()) : null;
                }
            } catch (err) {
                info = null;
            }
            if (!live()) return;
            if (!info || !info.ready || info.voices.length === 0) return fail('missing');
            const enginePin = SPEECH.files[engine];
            const total = info.voices.reduce((n, v) => n + v.size, 0) + enginePin.size + MODEL_FILES.reduce((n, name) => n + info.files[name].size, 0);
            let done = 0;
            let lastPercent = -1;
            const report = now => {
                if (!live()) return;
                post({ type: 'wb:tts-progress', loaded: now, total });
                const percent = total > 0 ? Math.floor(100 * now / total) : 100;
                if (percent !== lastPercent) {
                    lastPercent = percent;
                    status.show('progress', { percent });
                }
            };
            const store = await openCache();
            // one reads one pinned file: the cache first, else the route with a bounded read. null after a failure
            // (already reported) or when the run has ended.
            // In an exported page the files come from its elements first; url is '' where the page must hold them.
            const voiceURL = v => !payload ? FILE_URL + 'voice=' + encodeURIComponent(v.id) :
                o.backend ? WB_URL + 'voices/' + encodeURIComponent(v.id) + '.safetensors' : '';
            const fileURL = name => !payload ? FILE_URL + 'name=' + encodeURIComponent(name) :
                o.backend ? WB_URL + encodeURIComponent(name) : '';
            const one = async (url, pin, id) => {
                if (!live()) return null;
                const kept = await fromPage(id, pin);
                if (!live()) return null;
                if (kept === null || (kept === undefined && !url)) {
                    fail(kept === null ? 'checksum' : 'missing');
                    return null;
                }
                let bytes = kept || await fromCache(store, pin);
                if (!live()) return null;
                if (!bytes) {
                    let res;
                    try {
                        res = await doFetch(url, { credentials: 'same-origin', cache: 'no-store', signal });
                    } catch (err) {
                        fail('failed');
                        return null;
                    }
                    if (!live()) return null;
                    if (!res || res.status !== 200) {
                        fail(res && res.status === 404 ? 'missing' : 'failed');
                        return null;
                    }
                    const base = done;
                    let got;
                    try {
                        got = await IDE.modelsUtil.readBounded(res, pin.size, n => report(base + n));
                    } catch (err) {
                        fail('failed');
                        return null;
                    }
                    if (!live()) return null;
                    if (!got.bytes) {
                        fail(got.reason === 'checksum' ? 'checksum' : 'failed');
                        return null;
                    }
                    if (!await verified(got.bytes, pin.sha256)) {
                        fail('checksum');
                        return null;
                    }
                    if (!live()) return null;
                    bytes = got.bytes;
                    await toCache(store, pin, bytes);
                    if (!live()) return null;
                }
                done += pin.size;
                report(done);
                return bytes;
            };
            const files = [];
            for (const v of info.voices) {
                const bytes = await one(voiceURL(v), v, 'wb-speech-voice-' + v.id);
                if (!bytes) return;
                files.push(bytes);
            }
            post({ type: 'wb:tts-voices', voices: info.voices.map(v => ({ name: v.name, language: v.language })), files }, files);
            const wasm = await one(payload ? '' : VENDOR_URL + engine, enginePin, 'wb-speech-' + engine);
            if (!wasm) return;
            post({ type: 'wb:tts-engine', wasm, variant: engine === 'wasbas-speech.wasm' ? 'plain' : 'relaxed' }, [wasm]);
            const model = [];
            for (const name of MODEL_FILES) {
                const bytes = await one(fileURL(name), info.files[name], 'wb-speech-' + name);
                if (!bytes) return;
                model.push(bytes);
            }
            post({ type: 'wb:tts-model', weights: model[0], tokenizer: model[1], config: model[2] }, model);
        }

        return {
            // start(runId, post): post(msg, transfer) posts to the runner of that run.
            start(runId, post) {
                if (current) current.abort.abort();
                const job = { runId, post, abort: new AbortController() };
                current = job;
                return run(job).catch(() => {
                    if (current !== job) return;
                    post({ type: 'wb:tts-model', error: 'failed' });
                    status.show('failed', { name: NAME });
                });
            },
            stop() {
                if (current) current.abort.abort();
                current = null;
            },
        };
    }

    // budget(kind, models, embedModels, assetBytes, dataBytes) → {size, max, blocked}. size estimates the page (html,
    // native: everything base64) or the server package (backend: the page with the engines, plus the raw model and
    // speech entries); max is 128 MiB for native, 232 MiB for backend and 0 (no cap) for html.
    function budget(kind, models, embedModels, assetBytes, dataBytes) {
        const util = IDE.modelsUtil;
        const cactus = models.length > 0 && embedModels;
        const engines = Math.ceil(ENGINE_BYTES * 4 / 3);
        const assets = Math.ceil((assetBytes || 0) * 4 / 3);
        let size;
        if (kind === 'backend') size = assets + PAGE_OVERHEAD + engines + (cactus ? util.modelSize(models) : 0) + dataBytes;
        else size = (cactus ? util.embedEstimate(models, assetBytes) : assets + PAGE_OVERHEAD) + engines + Math.ceil(dataBytes * 4 / 3);
        const max = kind === 'native' ? util.NATIVE_MAX : kind === 'backend' ? ARCHIVE_MAX : 0;
        return { size, max, blocked: max > 0 && size > max };
    }

    // exportAssets({text, bytes, subtle}) reads what every page with speech carries (spec 5): the worker script
    // (tts-worker.js), this file (the page side), the notice and both engine variants as base64 (the page picks one at
    // run time). The notice and the engines are checked against SPEECH; text(url) and bytes(url) are the exporter's
    // readers.
    async function exportAssets(o) {
        const pinned = async name => {
            const buf = await o.bytes(VENDOR_URL + name);
            const pin = SPEECH.files[name];
            if (buf.byteLength !== pin.size || !await IDE.modelsUtil.verify(buf, pin.sha256, o.subtle)) throw new Error(name);
            return buf;
        };
        const [worker, script, notice, ...engines] = await Promise.all([o.text(RUNTIME_URL + 'tts-worker.js'), o.text(SELF_URL),
            pinned('wasbas-speech-LICENSES.txt'), ...ENGINE_FILES.map(name => pinned(name))]);
        const elements = {};
        for (let i = 0; i < ENGINE_FILES.length; i++) {
            elements['wb-speech-' + ENGINE_FILES[i]] = await IDE.modelsUtil.toBase64(new Uint8Array(engines[i]));
        }
        return { worker, script, licenses: new TextDecoder().decode(notice), elements };
    }

    // collect(info, ids, {backend, signal, fetch, subtle, progress, t}) → {payload, elements}. info is a checkStatus
    // answer, ids the ticked voices. payload becomes data.speech: mode embed (the page holds every file) or host (the
    // server reads the files itself and packs them; only the engines are in the page). For embed every file is read
    // from this AuraGo server, checked against its pin and turned into base64.
    async function collect(info, ids, o) {
        const voices = info.voices.filter(v => ids.includes(v.id));
        if (!voices.length || voices.length > EXPORT_VOICES_MAX) throw new Error(o.t('wasbas.export.speech_missing'));
        const payload = {
            mode: o.backend ? 'host' : 'embed',
            files: MODEL_FILES.map(name => ({ name, size: info.files[name].size, sha256: info.files[name].sha256 })),
            voices: voices.map(v => ({ id: v.id, name: v.name, language: v.language, size: v.size, sha256: v.sha256 })),
        };
        const elements = {};
        if (o.backend) return { payload, elements };
        const doFetch = o.fetch || ((...args) => globalThis.fetch(...args));
        const list = voices.map(v => [FILE_URL + 'voice=' + encodeURIComponent(v.id), v, 'wb-speech-voice-' + v.id])
            .concat(MODEL_FILES.map(name => [FILE_URL + 'name=' + encodeURIComponent(name), info.files[name], 'wb-speech-' + name]));
        const total = list.reduce((n, item) => n + item[1].size, 0);
        let done = 0;
        for (const [url, pin, id] of list) {
            const res = await doFetch(url, { credentials: 'same-origin', cache: 'no-store', signal: o.signal });
            if (!res || res.status !== 200) {
                throw new Error(res && res.status === 404 ? o.t('wasbas.export.speech_missing') : o.t('wasbas.models.failed', { name: NAME }));
            }
            const base = done;
            const got = await IDE.modelsUtil.readBounded(res, pin.size, n => o.progress && o.progress(base + n, total));
            if (!got.bytes || !await IDE.modelsUtil.verify(got.bytes, pin.sha256, o.subtle)) {
                throw new Error(o.t('wasbas.models.failed', { name: NAME }));
            }
            elements[id] = await IDE.modelsUtil.toBase64(new Uint8Array(got.bytes));
            done += pin.size;
        }
        return { payload, elements };
    }

    // createExportPart({anchor, t, esc, api, onChange}) adds the speech part of the export dialog after anchor (the
    // models fieldset): the installed voices (the bundled ones ticked; 1 to 32), the licence notice, the size line and
    // a note. load(signal) reads GET /api/wasbas/speech once. update(kind, models, embedModels, assetBytes) shows the
    // totals and returns true while the export must wait or is too big. collect(o) reads the ticked voices' files.
    function createExportPart(o) {
        const t = o.t;
        const box = document.createElement('fieldset');
        box.dataset.wb = 'speech';
        box.hidden = true;
        box.innerHTML = '<legend>' + o.esc(t('wasbas.export.speech')) + '</legend><div class="wb-asset-list"></div>' +
            '<p data-wb="speech-notice"></p><p data-wb="speech-size"></p><p data-wb="speech-note"></p>';
        o.anchor.after(box);
        const list = box.querySelector('.wb-asset-list');
        const size = box.querySelector('[data-wb="speech-size"]');
        const note = box.querySelector('[data-wb="speech-note"]');
        const link = document.createElement('a');
        link.href = LICENCE_URL;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = LICENCE_URL.replace('https://', '').replace(/\/$/, '');
        box.querySelector('[data-wb="speech-notice"]').append(t('wasbas.export.speech_notice') + ' ', link);
        let info = null;
        let loading = null;
        let loaded = false;
        const boxes = () => [...list.querySelectorAll('input')];
        const ids = () => boxes().filter(b => b.checked).map(b => b.value);
        // At least one voice stays ticked and at most EXPORT_VOICES_MAX are.
        function limit() {
            const n = ids().length;
            for (const b of boxes()) b.disabled = b.checked ? n <= 1 : n >= EXPORT_VOICES_MAX;
        }
        function row(v) {
            const label = document.createElement('label');
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.value = v.id;
            input.checked = v.bundled === true;
            const kib = document.createElement('small');
            kib.textContent = Math.ceil(v.size / 1024).toLocaleString() + ' KiB';
            label.append(input, v.name + ' · ' + v.language, kib);
            return label;
        }
        function load(signal) {
            loading ||= Promise.resolve().then(() => o.api(STATUS_URL, { signal })).then(body => checkStatus(body), () => null).then(got => {
                info = got && got.ready && got.voices.length ? got : null;
                loaded = true;
                list.replaceChildren(...(info ? info.voices.map(row) : []));
                const all = boxes();
                if (all.length && !ids().length) all[0].checked = true;
                all.filter(b => b.checked).slice(EXPORT_VOICES_MAX).forEach(b => { b.checked = false; });
                limit();
                return info;
            });
            return loading;
        }
        list.onchange = () => {
            limit();
            o.onChange();
        };
        function update(kind, models, embedModels, assetBytes) {
            box.hidden = false;
            note.dataset.error = 'false';
            if (!info) {
                size.textContent = '';
                note.textContent = loaded ? t('wasbas.export.speech_missing') : t('wasbas.run.loading');
                note.dataset.error = String(loaded);
                return true;
            }
            const chosen = info.voices.filter(v => ids().includes(v.id));
            const data = chosen.reduce((n, v) => n + v.size, 0) + MODEL_FILES.reduce((n, name) => n + info.files[name].size, 0);
            const b = budget(kind, models, embedModels, assetBytes, data);
            size.textContent = t('wasbas.export.speech_size', { count: chosen.length, size: mb(data + ENGINE_BYTES) });
            if (b.blocked) {
                note.textContent = kind === 'native' ? t('wasbas.export.models_too_big', { size: mb(b.size) }) + ' ' + t('wasbas.export.speech_hint') :
                    t('wasbas.export.speech_too_big_backend', { size: mb(b.size) });
                note.dataset.error = 'true';
            } else note.textContent = t('wasbas.export.models_total', { size: mb(b.size) });
            return b.blocked;
        }
        return {
            box, load, update, ids,
            hide() { box.hidden = true; },
            note: () => note.textContent || t('wasbas.export.speech_missing'),
            async collect(c) {
                const got = await load(c.signal);
                if (!got) throw new Error(t('wasbas.export.speech_missing'));
                return collect(got, ids(), { ...c, t });
            },
        };
    }

    // exportLabels(t) → the texts boot() shows in an exported page.
    function exportLabels(t) {
        return { credit: t('wasbas.speech.credit'), licences: t('wasbas.speech.licences'), close: t('desktop.close') };
    }

    // showCredit(doc, labels) shows the Phonon credit of an exported app (spec 6): a line before the nav (in the header,
    // or in the details panel of a native app), a Licences button in the nav and a dialog with data.licenses, read
    // from the package element when it first opens. The page's stylesheet stays unchanged, so the styles are inline.
    function showCredit(doc, labels) {
        const nav = doc.querySelector('nav');
        if (!nav || doc.getElementById('licences')) return;
        const credit = doc.createElement('small');
        credit.textContent = labels.credit;
        credit.style.cssText = 'color: #abbcd2; font-size: .78rem; overflow-wrap: anywhere; padding: 0 .8rem;';
        nav.before(credit);
        const open = doc.createElement('button');
        open.id = 'licences';
        open.type = 'button';
        open.textContent = labels.licences;
        nav.append(open);
        const dialog = doc.createElement('dialog');
        dialog.style.cssText = 'width: min(46rem, 92vw); max-height: 86vh; padding: 0; border: 1px solid #3a485e; border-radius: .6rem; background: #141a25; color: #edf2fb;';
        const text = doc.createElement('pre');
        text.style.cssText = 'margin: 0; padding: 1rem; max-height: 72vh; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: .8rem/1.45 ui-monospace, monospace;';
        const close = doc.createElement('button');
        close.type = 'button';
        close.textContent = labels.close;
        close.style.cssText = 'margin: .6rem 1rem;';
        close.onclick = () => dialog.close();
        dialog.append(text, close);
        doc.body.append(dialog);
        open.onclick = () => {
            if (!text.textContent) {
                try {
                    text.textContent = String(JSON.parse(doc.getElementById('package').textContent).licenses || '');
                } catch (err) {
                    text.textContent = '';
                }
            }
            dialog.showModal();
        };
    }

    // boot(doc, init) runs once in an exported page with speech, after the toolbar and before the player
    // (standalone.js, which stays unchanged). init is {speech, backend, labels} from the exporter. Every speech source
    // of the page then reads data.speech, the page's wb-speech-* elements and, with a backend, /wb/speech/.
    function boot(doc, init) {
        pageDefaults = { payload: init.speech, backend: init.backend === true, page: doc };
        showCredit(doc, init.labels);
    }

    IDE.createSpeechSource = createSpeechSource;
    IDE.speechUtil = { SPEECH, engineName, checkStatus };
    IDE.speechExport = { createPart: createExportPart, assets: exportAssets, collect, budget, labels: exportLabels, boot };
})();

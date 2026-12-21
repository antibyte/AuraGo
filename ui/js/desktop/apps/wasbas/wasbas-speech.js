// WasBas speech source (speech P2b, spec 4.7): the parent side of the narrator. A run that imports wb_tts sends
// wb:tts-status. On the first one this module reads GET /api/wasbas/speech, then fetches the installed voices, the
// engine variant this browser runs and the three Phonon model files. Every file is checked against its pinned size
// and SHA-256 (IDE.modelsUtil, with the pure-JS fallback where crypto.subtle is missing) and kept in CacheStorage by
// SHA-256 where the page has it; a hit is checked again. The runner gets wb:tts-voices first (small), then
// wb:tts-engine, wb:tts-model (or wb:tts-model {error}) and wb:tts-progress. The model line shows the name phonon.
// The IDE keeps no master copy. wasbas-run.js imports this file on demand; it publishes WasBasIDE.createSpeechSource
// and WasBasIDE.speechUtil.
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

    // createSpeechSource({status, fetch, caches, subtle}) → {start(runId, post), stop()}. status is the model line of
    // createModelStatus; fetch, caches and subtle are test seams.
    function createSpeechSource(options) {
        const o = options || {};
        const status = o.status || { show() {} };
        const doFetch = o.fetch || ((...args) => globalThis.fetch(...args));
        const subtle = o.subtle;
        let current = null;
        let storePromise = null;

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
                const res = await doFetch(STATUS_URL, { credentials: 'same-origin', cache: 'no-store', signal });
                info = res && res.status === 200 ? checkStatus(await res.json()) : null;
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
            const one = async (url, pin) => {
                if (!live()) return null;
                let bytes = await fromCache(store, pin);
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
                const bytes = await one(FILE_URL + 'voice=' + encodeURIComponent(v.id), v);
                if (!bytes) return;
                files.push(bytes);
            }
            post({ type: 'wb:tts-voices', voices: info.voices.map(v => ({ name: v.name, language: v.language })), files }, files);
            const wasm = await one(VENDOR_URL + engine, enginePin);
            if (!wasm) return;
            post({ type: 'wb:tts-engine', wasm, variant: engine === 'wasbas-speech.wasm' ? 'plain' : 'relaxed' }, [wasm]);
            const model = [];
            for (const name of MODEL_FILES) {
                const bytes = await one(FILE_URL + 'name=' + encodeURIComponent(name), info.files[name]);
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

    IDE.createSpeechSource = createSpeechSource;
    IDE.speechUtil = { SPEECH, engineName, checkStatus };
})();

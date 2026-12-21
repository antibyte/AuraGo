// Trusted parent of a WasBas run. The program can request the pinned model or a picker, never a URL or path.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const vendor = '/js/vendor/wasbas/';
    const model = 'LFM3-1.7B-Q4_K_M.gguf';
    const bytes = 1099627808;
    const embedded = document.getElementById('wb-llm-wasm');
    const fail = code => { throw new Error(code); };
    const stalled = new Error('inference timeout');

    // Bound inactivity, not the length of a reply. Give a cancelled completion a short chance to
    // free its own slot before the caller discards the worker. Never time out the user's choice.
    async function watch(signal, idleMs, run, cancelMs = 0) {
        signal.throwIfAborted();
        let timer, reject, active = true;
        const deadline = new Promise((_, no) => { reject = no; });
        function arm(ms) {
            clearTimeout(timer);
            timer = setTimeout(() => reject(stalled), ms);
        }
        const pulse = (ms = idleMs) => { if (active && !signal.aborted) arm(ms); };
        const abort = () => cancelMs ? arm(cancelMs) : reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
        try {
            pulse();
            return await Promise.race([run(pulse), deadline]);
        } finally {
            active = false;
            clearTimeout(timer);
            signal.removeEventListener('abort', abort);
        }
    }

    // The model this page has verified. A Blob is immutable, so later runs use it without hashing or asking.
    let checked = null;

    // One IndexedDB transaction as a promise. It stores the 1.1 GB Blob without the Cache API's secure-context
    // limit, so plain HTTP and file:// pages keep it too.
    function store(mode, run) {
        return new Promise((resolve, reject) => {
            const open = indexedDB.open('wasbas-gguf', 1);
            let db, tx, finished = false;
            const timer = setTimeout(() => {
                try { tx?.abort(); } catch { /* transaction already finished */ }
                finish(stalled);
            }, mode === 'readonly' ? 10000 : 60000);
            function finish(error, result) {
                finished = true;
                clearTimeout(timer);
                db?.close();
                if (error) reject(error);
                else resolve(result);
            }
            open.onupgradeneeded = () => open.result.createObjectStore('models');
            open.onblocked = () => finish(stalled);
            open.onerror = () => finish(open.error);
            open.onsuccess = () => {
                db = open.result;
                if (finished) return db.close();
                try {
                    tx = db.transaction('models', mode);
                    const request = run(tx.objectStore('models'));
                    tx.oncomplete = () => finish(null, request.result);
                    tx.onabort = () => finish(tx.error || stalled);
                } catch (e) { // a throw inside a callback would otherwise leave the promise pending
                    finish(e);
                }
            };
        });
    }

    // Earlier versions kept the model in the Cache API: move it over once.
    const oldCache = 'wasbas-gguf-v1';
    async function savedModel() {
        try {
            const blob = await store('readonly', models => models.get(model));
            if (blob instanceof Blob) return blob;
        } catch { /* no usable store */ }
        try {
            if (!globalThis.caches || !await caches.has(oldCache)) return null;
            const hit = (await (await caches.open(oldCache)).matchAll())[0];
            const blob = hit && await hit.blob();
            if (!blob) return null;
            if (await saveModel(blob)) await caches.delete(oldCache);
            return blob;
        } catch { return null; }
    }
    const saveModel = blob => store('readwrite', models => models.put(blob, model)).then(() => true, () => false);
    async function dropModel() {
        await store('readwrite', models => models.delete(model)).catch(() => {});
        await globalThis.caches?.delete(oldCache).catch(() => {});
    }

    // On plain HTTP there is no native digest. Give each worker a disjoint set of blocks and
    // accept the original immutable Blob only after every worker has verified its share.
    async function verifySaved(signal, progress, blob) {
        const lanes = globalThis.crypto?.subtle ? 1 :
            Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
        if (lanes === 1) return download(signal, progress, blob);
        const group = new AbortController();
        const stop = () => group.abort();
        signal.addEventListener('abort', stop, { once: true });
        const ratios = Array(lanes).fill(0);
        try {
            await Promise.all(ratios.map((_, lane) => download(group.signal, ratio => {
                ratios[lane] = ratio;
                progress(ratios.reduce((sum, r) => sum + r, 0) / lanes);
            }, blob, { lane, lanes })));
            return blob;
        } finally {
            signal.removeEventListener('abort', stop);
            stop();
        }
    }

    function download(signal, progress, saved, share) {
        return new Promise((resolve, reject) => {
            const url = embedded && URL.createObjectURL(new Blob([IDE.llmDownloadSource],
                { type: 'text/javascript' }));
            let worker, timer, finished = false;
            const pulse = () => {
                clearTimeout(timer);
                timer = setTimeout(() => finish('network'), saved ? 30000 : 120000);
            };
            function finish(error, blob) {
                if (finished) return;
                finished = true;
                clearTimeout(timer);
                worker?.terminate();
                if (url) URL.revokeObjectURL(url);
                signal.removeEventListener('abort', abort);
                if (error) reject(new Error(error));
                else resolve(blob);
            }
            const abort = () => finish('cancelled');
            try {
                worker = new Worker(url || vendor + 'gguf-download.iife.js');
                signal.addEventListener('abort', abort, { once: true });
                worker.onerror = worker.onmessageerror = () => finish('network');
                worker.onmessage = ({ data }) => {
                    if (finished) return;
                    if (Number.isInteger(data?.percent)) {
                        pulse();
                        progress(data.percent * 0.009);
                    } else if (share && data?.verified === share.lane) finish('');
                    else if (!share && data?.blob instanceof Blob && data.blob.size === bytes) finish('', data.blob);
                    else finish(data?.error || 'checksum');
                };
                pulse();
                worker.postMessage(share ? { blob: saved, ...share } : saved || 'download');
            } catch { finish('network'); }
        });
    }

    async function checkFile(file) {
        if (!(file instanceof Blob) || !/\.gguf$/i.test(file.name) || file.size < 24 || file.size > 2 ** 31) fail('invalid GGUF');
        const header = new DataView(await file.slice(0, 8).arrayBuffer());
        if (header.getUint32(0) !== 0x47475546 || ![2, 3].includes(header.getUint32(4, true))) fail('invalid GGUF');
        return file;
    }

    async function hardwareGPU(signal) {
        if (!navigator.gpu || !WebAssembly.Suspending) return false;
        try {
            const adapter = await watch(signal, 5000, () => navigator.gpu.requestAdapter());
            return !!adapter && !(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter);
        } catch { return false; }
    }

    IDE.createLLM = function (line, reply) {
        let engine, backend = '', controller, loading = false, wasmURL, selected;
        let pending = Promise.resolve();
        let tokenBias;

        function stopWorker() {
            if (engine) engine.exit().catch(() => {});
            engine = null;
            tokenBias = undefined;
        }
        function release() {
            stopWorker();
            selected = null;
            backend = '';
            if (wasmURL) URL.revokeObjectURL(wasmURL);
            wasmURL = null;
        }
        function dispose() {
            controller?.abort();
            controller = null;
            release();
            line.clear();
        }

        async function load(msg, signal) {
            release();
            let lastProgress = -1;
            const progress = (ratio, saved) => {
                if (signal.aborted || ratio <= lastProgress) return;
                lastProgress = ratio;
                line.show('progress', { percent: Math.floor(ratio * 100), saved });
                reply(msg.id, { progress: ratio });
            };
            const remote = msg.value !== 'local';
            let blob = remote ? checked : null;
            if (!blob && remote) {
                const saved = await watch(signal, 30000, savedModel).catch(() => null);
                signal.throwIfAborted();
                if (saved) {
                    progress(0, true);
                    try {
                        blob = await verifySaved(signal, ratio => progress(ratio, true), saved);
                        signal.throwIfAborted();
                        checked = blob;
                    } catch (e) {
                        signal.throwIfAborted();
                        if (e.message !== 'checksum') throw e;
                        await watch(signal, 10000, dropModel).catch(() => {}); // damaged or replaced copy
                    }
                    signal.throwIfAborted();
                }
            }
            if (!blob) {
                const file = await line.ask(model, bytes, 'wasbas.models.remote_notice', msg.value);
                signal.throwIfAborted();
                if (!file) fail('declined');
                progress(0);
                if (file === true && remote) {
                    blob = await download(signal, progress);
                    signal.throwIfAborted();
                    checked = blob;
                    // Persistence can overlap model initialization. Closing this run must not touch the next line.
                    saveModel(blob).then(saved => {
                        if (!saved && !signal.aborted && selected === blob) line.note?.('wasbas.models.no_cache');
                    });
                } else blob = await watch(signal, 10000, () => checkFile(file));
                signal.throwIfAborted();
            }
            selected = blob;
            progress(0.91);
            const [gpu] = await watch(signal, 30000, () => Promise.all([
                hardwareGPU(signal), embedded ? null : import('/js/vendor/wasbas/wllama.iife.js')
            ]));
            signal.throwIfAborted();
            if (embedded) {
                const data = IDE.modelsUtil.decodeBase64(embedded.textContent, 10126184);
                if (!data) fail('load failed');
                wasmURL = URL.createObjectURL(new Blob([data], { type: 'application/wasm' }));
            }
            await startWorker(signal, gpu, progress);
        }

        async function startWorker(signal, useGPU, progress) {
            const threads = globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined'
                ? Math.min(6, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2))) : 1;
            // GPU, threaded CPU when the host already permits it, then portable single-thread WASM.
            const attempts = [1];
            if (threads > 1) attempts.unshift(threads);
            if (useGPU) attempts.unshift(0);
            for (const cores of attempts) {
                signal.throwIfAborted();
                const gpu = cores === 0;
                let instance, offloaded = false;
                const observe = (...values) => {
                    if (engine !== instance || signal.aborted) return;
                    const message = values.join(' ');
                    if (/offloaded [1-9]\d*\/\d+ layers to GPU/.test(message)) offloaded = true;
                    if (message.includes('load_tensors:')) progress?.(0.93);
                    else if (message.includes('llama_context:')) progress?.(0.98);
                };
                // Do not log prompts, completions or metadata from local files.
                const logger = { log: observe, warn: observe, debug: observe, error: observe };
                // We load Blobs only. wllama's optional URL cache would otherwise require OPFS even
                // during construction and prevent local inference on plain HTTP.
                instance = new globalThis.WasBasWllama({ default: wasmURL || vendor + 'wllama.wasm' },
                    { logger, cacheManager: Object.freeze({}) });
                instance.setCompat(null); // no CDN scripts, including on browsers without JSPI
                engine = instance;
                try {
                    tokenBias = await watch(signal, gpu ? 45000 : 90000, async pulse => {
                        await instance.loadModel([selected], {
                            n_ctx: 2048, n_threads: cores || 1, reasoning: false, jinja: true,
                            n_parallel: 1, n_batch: 256, n_ubatch: gpu ? 256 : 128,
                            n_ctx_checkpoints: 8, warmup: false, n_gpu_layers: gpu ? 9999 : 0, rpc_workers: 0
                        });
                        // exit() during file inspection can precede creation of the actual worker.
                        if (engine !== instance) return instance.exit();
                        pulse();
                        if (instance.getLoadedContextInfo().metadata['general.architecture'] !== 'lfm3') return;
                        // Suppress only dedicated LFM3 thinking delimiters, never shared word pieces.
                        const bias = [];
                        for (const tag of ['<think>', '</think>']) {
                            const ids = await instance.tokenize(tag, { addSpecial: false, parseSpecial: true });
                            signal.throwIfAborted();
                            if (ids.length === 1) bias.push([ids[0], false]);
                        }
                        return bias;
                    });
                    signal.throwIfAborted();
                    backend = gpu && offloaded ? 'WebGPU' : 'WASM';
                    return;
                } catch {
                    stopWorker();
                    signal.throwIfAborted();
                    if (cores === 1) {
                        if (checked === selected) checked = null;
                        release();
                        fail('load failed');
                    }
                    progress?.(0.95);
                }
            }
        }

        async function generate(msg, signal) {
            if (!selected || !backend) fail('not loaded');
            const messages = [];
            if (msg.instruction) messages.push({ role: 'system', content: msg.instruction });
            messages.push({ role: 'user', content: msg.value });
            // A cancellation that could not drain its worker keeps the selected Blob for the next prompt.
            if (!engine) await startWorker(signal, backend === 'WebGPU');
            let length = 0, visible = false;
            for (;;) {
                const instance = engine;
                const gpu = backend === 'WebGPU';
                line.show('working', { backend });
                try {
                    // Await wllama's completion including its slot cleanup. Progress reports keep long
                    // CPU prefills alive but can delay the first token of short GPU prompts.
                    await watch(signal, gpu ? 30000 : 90000, pulse => instance.createChatCompletion({
                        messages, stream: true, max_tokens: msg.tokens, temperature: msg.temperature,
                        cache_prompt: true, return_progress: !gpu || msg.value.length + (msg.instruction?.length || 0) > 512,
                        abortSignal: signal,
                        chat_template_kwargs: { enable_thinking: false }, logit_bias: tokenBias,
                        ...(msg.json ? { response_format: { type: 'json_object' } } : {}),
                        onData(chunk) {
                            if (signal.aborted || engine !== instance) return;
                            const delta = chunk.choices?.[0]?.delta?.content;
                            if (!delta) {
                                if (chunk.prompt_progress || chunk.choices?.[0]?.delta?.reasoning_content) pulse();
                                return;
                            }
                            pulse(gpu ? 12000 : 30000);
                            length += delta.length;
                            if (length > 65536) fail('output limit');
                            if (delta.trim()) visible = true;
                            reply(msg.id, { delta });
                        }
                    }), 1500);
                    if (!visible) fail('empty response');
                    return;
                } catch (e) {
                    if (e !== stalled && e?.name !== 'RuntimeError' && e?.type !== 'model_not_loaded') throw e;
                    stopWorker();
                    signal.throwIfAborted();
                    // Only replay a lost GPU request before streaming anything. Preserve partial text.
                    if (!gpu || length) {
                        release();
                        throw e;
                    }
                    await startWorker(signal, false);
                    reply(msg.id, { backend });
                }
            }
        }

        async function execute(msg, signal) {
            if (signal.aborted) return;
            let error = '';
            try {
                if (msg.op === 'load') await load(msg, signal);
                else await generate(msg, signal);
            } catch (e) {
                if (signal.aborted) return;
                if (msg.op === 'load') release();
                const known = ['declined', 'network', 'checksum', 'invalid GGUF', 'not loaded', 'output limit', 'empty response'];
                error = e === stalled ? 'timeout' : known.includes(e?.message) ? e.message :
                    msg.op === 'load' ? 'load failed' : 'generation failed';
            }
            if (signal.aborted) return;
            controller = null;
            loading = false;
            line.show(error ? error === 'declined' ? 'declined' : 'failed' : 'ready', { name: model, backend });
            reply(msg.id, { done: true, backend, error });
        }

        function request(msg) {
            if (msg.op === 'unload' || (msg.op === 'cancel' && loading)) return dispose();
            if (msg.op === 'cancel') {
                controller?.abort();
                controller = null;
                if (backend) line.show('ready', { backend });
                return;
            }
            if (controller) return reply(msg.id, { done: true, error: 'busy' });
            loading = msg.op === 'load';
            controller = new AbortController();
            const { signal } = controller;
            const run = () => execute(msg, signal);
            pending = pending.then(run, run);
        }
        return { request, dispose };
    };
})();

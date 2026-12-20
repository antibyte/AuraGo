// Trusted parent of a WasBas run. The program can request the pinned model or a picker, never a URL or path.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const vendor = '/js/vendor/wasbas/';
    const model = 'LFM3-1.7B-Q4_K_M.gguf';
    const bytes = 1099627808;
    const embedded = document.getElementById('wb-llm-wasm');
    const fail = code => { throw new Error(code); };

    function download(signal, progress) {
        return new Promise((resolve, reject) => {
            const url = embedded && URL.createObjectURL(new Blob([IDE.llmDownloadSource],
                { type: 'text/javascript' }));
            let worker;
            function finish(error, blob) {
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
                worker.onerror = () => finish('network');
                worker.onmessage = ({ data }) => {
                    if (Number.isInteger(data.percent)) progress(data.percent * 0.009);
                    else if (data.blob instanceof Blob && data.blob.size === bytes) finish('', data.blob);
                    else finish(data.error || 'checksum');
                };
                worker.postMessage('download');
            } catch { finish('network'); }
        });
    }

    async function checkFile(file) {
        if (!(file instanceof Blob) || !/\.gguf$/i.test(file.name) || file.size < 24 || file.size > 2 ** 31) fail('invalid GGUF');
        const header = new DataView(await file.slice(0, 8).arrayBuffer());
        if (header.getUint32(0) !== 0x47475546 || ![2, 3].includes(header.getUint32(4, true))) fail('invalid GGUF');
        return file;
    }

    IDE.createLLM = function (line, reply) {
        let engine, backend = '', controller, loading = false, wasmURL;
        let pending = Promise.resolve();
        let tokenBias;

        function release() {
            if (engine) engine.exit().catch(() => {});
            engine = null;
            tokenBias = undefined;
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
            const file = await line.ask(model, bytes, 'wasbas.models.remote_notice', msg.value);
            signal.throwIfAborted();
            if (!file) fail('declined');
            const progress = ratio => {
                if (signal.aborted) return;
                line.show('progress', { percent: Math.floor(ratio * 100) });
                reply(msg.id, { progress: ratio });
            };
            progress(0);
            const blob = file === true && msg.value !== 'local' ? await download(signal, progress) : await checkFile(file);
            signal.throwIfAborted();
            progress(0.91);
            if (!embedded) await import('/js/vendor/wasbas/wllama.iife.js');
            signal.throwIfAborted();
            if (embedded) {
                const data = IDE.modelsUtil.decodeBase64(embedded.textContent, 10126184);
                if (!data) fail('load failed');
                wasmURL = URL.createObjectURL(new Blob([data], { type: 'application/wasm' }));
            }
            const useGPU = !!navigator.gpu && !!WebAssembly.Suspending;
            for (const gpu of useGPU ? [true, false] : [false]) {
                let offloaded = false;
                const observe = (...values) => {
                    if (/offloaded [1-9]\d*\/\d+ layers to GPU/.test(values.join(' '))) offloaded = true;
                };
                // Do not log prompts, completions or metadata from local files.
                const logger = { log: observe, warn: observe, debug: observe, error: observe };
                const instance = new globalThis.WasBasWllama({ default: wasmURL || vendor + 'wllama.wasm' }, { logger });
                instance.setCompat(null); // no CDN scripts, including on browsers without JSPI
                engine = instance;
                try {
                    await instance.loadModel([blob], {
                        n_ctx: 2048, n_threads: 1, reasoning: false, jinja: true, n_batch: 256, n_ubatch: 128,
                        n_gpu_layers: gpu ? 9999 : 0, rpc_workers: 0
                    });
                    signal.throwIfAborted();
                    // LFM3 can still emit its thinking delimiters with thinking disabled. Only
                    // suppress dedicated tokens from the loaded vocabulary, never shared word pieces.
                    if (instance.getLoadedContextInfo().metadata['general.architecture'] === 'lfm3') {
                        const bias = [];
                        for (const tag of ['<think>', '</think>']) {
                            const ids = await instance.tokenize(tag, { addSpecial: false, parseSpecial: true });
                            signal.throwIfAborted();
                            if (ids.length === 1) bias.push([ids[0], false]);
                        }
                        tokenBias = bias;
                    }
                    backend = offloaded ? 'WebGPU' : 'WASM';
                    return;
                } catch {
                    await instance.exit().catch(() => {});
                    signal.throwIfAborted();
                    if (!gpu) fail('load failed');
                    progress(0.95);
                }
            }
        }

        async function generate(msg, signal) {
            if (!engine || !backend) fail('not loaded');
            line.show('working', { backend });
            const messages = [];
            if (msg.instruction) messages.push({ role: 'system', content: msg.instruction });
            messages.push({ role: 'user', content: msg.value });
            const stream = await engine.createChatCompletion({
                messages, stream: true, max_tokens: msg.tokens, temperature: msg.temperature,
                chat_template_kwargs: { enable_thinking: false }, logit_bias: tokenBias, abortSignal: signal,
                ...(msg.json ? { response_format: { type: 'json_object' } } : {})
            });
            let text = '';
            for await (const chunk of stream) {
                signal.throwIfAborted();
                const delta = chunk.choices[0]?.delta?.content;
                if (!delta) continue;
                if (text.length + delta.length > 65536) fail('output limit');
                text += delta;
                reply(msg.id, { text });
            }
            if (!text.trim()) fail('empty response');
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
                error = known.includes(e.message) ? e.message : msg.op === 'load' ? 'load failed' : 'generation failed';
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
            // A cancelled iterator must release llama.cpp's slot before the next request.
            pending = pending.then(() => execute(msg, signal));
        }
        return { request, dispose };
    };
})();

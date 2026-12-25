// Generated drafts stay outside the project until a successful build. Visual
// tests are a separate operation on a preview the user has already started.
(function () {
    'use strict';

    const path = 'src/main.bas';
    let nextListID = 0;

    // The desktop JSON API consumes response bodies. Read this POST directly
    // for the server's one-JSON-object-per-event stream, including split UTF-8.
    async function generate(request, signal, progress) {
        const response = await fetch('/api/wasbas/generate', {
            method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
            headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
            body: JSON.stringify(request)
        });
        if (!response.ok) {
            const err = new Error('generation failed');
            err.status = response.status;
            err.body = await response.json().catch(() => null);
            throw err;
        }
        if (!response.headers.get('Content-Type')?.startsWith('text/event-stream')) return response.json();
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        // A terminal draft can carry several binary files. Join fragments
        // once per line instead of rescanning every accumulated byte.
        const pending = [];
        try {
            for (;;) {
                const { done, value } = await reader.read();
                if (done) throw Object.assign(new Error('missing result'), { body: { error: 'incomplete' } });
                const lines = decoder.decode(value, { stream: true }).split('\n');
                for (let i = 0; i < lines.length; i++) {
                    pending.push(lines[i]);
                    if (i === lines.length - 1) break;
                    const line = pending.join('');
                    pending.length = 0;
                    if (!line.startsWith('data: ')) continue;
                    const event = JSON.parse(line.slice(6));
                    if (event.type === 'error') throw Object.assign(new Error('generation failed'), { body: event });
                    if (event.type === 'done') return event.draft;
                    if (!signal.aborted) progress(event);
                }
            }
        } finally {
            await reader.cancel().catch(() => {});
        }
    }

    window.WasBasIDE.createAgent = function ({ root, api, t, esc, state, openSource, runner }) {
        const buttons = root.querySelectorAll('[data-wb="generate"], [data-wb="generate-start"]');
        if (!buttons.length) return;
        const text = key => t('wasbas.agent.' + key);
        const cancel = esc(t('wasbas.export.cancel'));
        const dialog = document.createElement('dialog');
        dialog.className = 'wb-agent';
        dialog.setAttribute('aria-label', text('create'));
        dialog.innerHTML = '<form>' +
            '<h2>' + esc(text('create')) + '</h2>' +
            '<div class="wb-agent-route">' +
            '<label class="wb-export-name">' + esc(text('provider')) + '<select data-agent="provider" disabled></select></label>' +
            '<label class="wb-export-name">' + esc(text('model')) +
            '<input type="text" data-agent="model" dir="ltr" autocomplete="off" spellcheck="false" maxlength="256" disabled></label>' +
            '<datalist></datalist></div>' +
            '<label class="wb-export-name"><span data-agent="description">' + esc(text('description')) + '</span>' +
            '<textarea rows="5" data-agent="prompt" maxlength="4000" required placeholder="' + esc(text('example')) + '"></textarea></label>' +
            (window.AuraDictation ? '<div style="justify-self:end">' + window.AuraDictation.buttonMarkup({ target: '[data-agent="prompt"]', scope: 'form' }) + '</div>' : '') +
            '<div class="wb-agent-options">' +
            '<label class="wb-agent-consent"><input type="checkbox" data-agent="gui">' + esc(text('useGui')) + '</label>' +
            '<label class="wb-agent-consent"><input type="checkbox" data-agent="assets" disabled>' + esc(text('useAssets')) + '</label>' +
            '<small data-agent="unavailable" hidden>' + esc(t('wasbas.assets.unavailable')) + '</small>' +
            '<small>' + esc(text('toolCalls')) + '</small></div>' +
            '<p data-agent="privacy" hidden>' + esc(text('testHint')) + '</p>' +
            '<p data-agent="status" role="status" aria-live="polite" hidden></p>' +
            '<div class="wb-actions">' +
            '<button type="button" class="wb-btn" data-agent="cancel">' + cancel + '</button>' +
            '<button type="submit" class="wb-btn" data-variant="primary" data-agent="submit" disabled>' + esc(text('generate')) + '</button>' +
            '</div></form>';
        const part = name => dialog.querySelector('[data-agent="' + name + '"]');
        const provider = part('provider');
        const model = part('model');
        const suggestions = dialog.querySelector('datalist');
        suggestions.id = 'wb-agent-models-' + (++nextListID);
        model.setAttribute('list', suggestions.id);
        const prompt = part('prompt');
        const submit = part('submit');
        const status = part('status');
        let controller = null;
        let ready = false;
        let routes;
        let testing = false, target = '', vision = false, probeTimer, probeSeq = 0;
        let testPanel, testController;
        const testButton = root.querySelector('[data-wb="test-preview"]');
        const selected = () => ({ provider_id:provider.value || routes.default_provider || '', model:model.value.trim() || model.placeholder });
        const review = (body, signal) => api('/api/wasbas/preview', { method:'POST', signal,
            headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) });

        function probe() {
            vision = false;
            update();
            if (!testing || !ready || !controller) return;
            const seq = ++probeSeq, { signal } = controller;
            clearTimeout(probeTimer);
            status.hidden = true;
            probeTimer = setTimeout(async () => {
                let issue;
                try {
                    const info = await review({ ...selected(), probe:true }, signal);
                    if (signal.aborted || seq !== probeSeq) return;
                    const route = selected();
                    vision = info.image === true && info.provider_id === route.provider_id && info.model === route.model;
                    if (!vision) issue = 'testUnsupported';
                    else if (!target || target !== runner.previewId()) issue = 'testRun';
                } catch (err) {
                    if (signal.aborted || seq !== probeSeq) return;
                    issue = failure(err);
                }
                status.hidden = !issue;
                status.textContent = issue ? text(issue) : '';
                update();
            }, 200);
        }

        function updateRoute() {
            const selected = routes.providers.find(p => p.id === (provider.value || routes.default_provider));
            model.value = provider.value ? selected?.model || '' : routes.default_model || '';
            model.placeholder = selected?.model || routes.default_model || '';
            model.disabled = !selected;
            suggestions.replaceChildren(...(selected?.models || []).map(id => new Option(id, id)));
            probe();
        }

        provider.onchange = updateRoute;
        model.oninput = probe;
        model.onfocus = () => model.select();
        let file = null;
        let editor = null;
        let activityTimer;

        function update() {
            submit.disabled = !ready || !prompt.value.trim() || (!model.value.trim() && !model.placeholder) ||
                (testing && (!vision || !target || target !== runner.previewId()));
        }

        function clearPreview() {
            clearInterval(activityTimer);
            editor?.destroy();
            editor = null;
            file?.remove();
            file = null;
            delete root.dataset.agentLive;
        }

        function close() {
            clearTimeout(probeTimer);
            controller?.abort();
            controller = null;
            clearPreview();
            dialog.close();
            dialog.remove();
            prompt.value = '';
            ready = false;
            provider.disabled = model.disabled = true;
        }

        function showPrompt(error) {
            clearPreview();
            status.textContent = error ? text(error) : '';
            status.hidden = !error;
            status.dataset.error = String(!!error);
            update();
            if (!dialog.open) {
                root.appendChild(dialog);
                dialog.showModal();
            }
            prompt.focus();
        }

        function failure(err) {
            const code = err.body?.error;
            if (code === 'invalid_model') return 'invalidModel';
            if (code === 'gui_mismatch') return 'guiMismatch';
            if (code === 'assets_mismatch') return 'assetsMismatch';
            if (code === 'assets_unavailable' || code === 'assets_missing') return 'assetsMissing';
            if (code === 'asset_failed') return 'assetFailed';
            if (code === 'withheld') return 'withheld';
            if (code === 'budget_blocked' || code === 'budget_unavailable') return 'budget';
            if (code === 'invalid_output') return 'invalid';
            if (code === 'output_limit') return 'outputLimit';
            if (code === 'context_limit') return 'contextLimit';
            if (code === 'incomplete') return 'incomplete';
            if (code === 'stream_idle') return 'stalled';
            if (code === 'cancelled' || err.status === 504) return 'timeout';
            if (code === 'rate_limit') return 'rateLimit';
            if (code === 'busy') return 'busy';
            if (err.status === 401 || err.status === 403 || err.status === 503) return 'unavailable';
            return 'failed';
        }

        async function open(test = false) {
            if (controller || state.disposed) return;
            dismissTest();
            testing = test === true;
            target = testing && state.lastRunKey ? runner.previewId() : '';
            vision = false;
            const title = text(testing ? 'test' : 'create');
            dialog.querySelector('h2').textContent = title;
            dialog.setAttribute('aria-label', title);
            dialog.querySelector('.wb-agent-options').hidden = testing;
            part('privacy').hidden = !testing;
            part('description').textContent = text(testing ? 'testGoal' : 'description');
            prompt.placeholder = testing ? '' : text('example');
            prompt.value = testing ? text('testExample') : '';
            submit.textContent = text(testing ? 'test' : 'generate');
            controller = new AbortController();
            const { signal } = controller;
            part('assets').disabled = true;
            part('unavailable').hidden = true;
            showPrompt();
            try {
                const info = await api('/api/wasbas/generate/options', { method: 'POST', signal,
                    headers: { 'Content-Type': 'application/json' }, body: '{}' });
                if (signal.aborted) return;
                routes = info;
                part('assets').disabled = !info.library;
                if (!info.library) part('assets').checked = false;
                part('unavailable').hidden = !!info.library;
                const current = provider.value;
                const previousModel = model.value;
                provider.replaceChildren();
                if (info.default_model) {
                    const main = info.providers.find(p => p.id === info.default_provider);
                    provider.add(new Option([text('automatic'), main?.name || info.default_provider].filter(Boolean).join(' · '), ''));
                }
                for (const p of info.providers) provider.add(new Option(p.name || p.id, p.id));
                ready = provider.options.length > 0;
                provider.disabled = !ready;
                if (current && info.providers.some(p => p.id === current)) provider.value = current;
                updateRoute();
                if (provider.value === current && previousModel) { model.value = previousModel; probe(); }
                if (!ready) showPrompt('unavailable');
            } catch (err) {
                if (!signal.aborted) showPrompt(failure(err));
            }
        }

        function dismissTest() {
            testController?.abort();
            testController = null;
            testPanel?.remove();
            testPanel = null;
        }

        // A fresh channel per test. Only this window's current preview can reply.
        function capture(port, actions, signal) {
            return new Promise((resolve, reject) => {
                const abort = () => finish();
                const timer = setTimeout(abort, 12000);
                function finish(shot) {
                    clearTimeout(timer);
                    signal.removeEventListener('abort', abort);
                    port.onmessage = null;
                    const jpeg = shot?.image;
                    if (typeof jpeg !== 'string' || !jpeg.startsWith('data:image/jpeg;base64,') || jpeg.length > 1500000) {
                        reject(new Error('preview unavailable'));
                        return;
                    }
                    resolve(shot);
                }
                signal.addEventListener('abort', abort, { once:true });
                port.onmessage = event => finish(event.data);
                port.postMessage({ actions });
            });
        }

        async function testPreview() {
            const id = target, token = state.token;
            const request = { ...selected(), prompt:prompt.value.trim(), history:[] };
            close();
            const test = testController = new AbortController();
            const { signal } = test;
            const { port1:port, port2 } = new MessageChannel();
            const panel = testPanel = document.createElement('section');
            panel.className = 'wb-test-panel';
            panel.innerHTML = '<img alt="" hidden><div><strong></strong><p role="status"></p></div><button class="wb-btn" type="button"></button>';
            const report = panel.querySelector('p'), button = panel.querySelector('button'), thumb = panel.querySelector('img');
            button.textContent = t('wasbas.toolbar.stop');
            button.onclick = dismissTest;
            root.querySelector('.wb-stage').append(panel);
            const active = () => !signal.aborted && !state.disposed && state.token === token &&
                runner.previewId() === id && panel.getClientRects().length > 0;
            const guard = setInterval(() => { if (!active()) test.abort(); }, 150);
            signal.addEventListener('abort', () => {
                port.postMessage({ stop:true });
                port.close();
                clearInterval(guard);
            }, { once:true });
            try {
                if (!runner.openPreview(id, test, port2)) throw new Error('stale preview');
                for (let step=1, actions=[]; step<=6 && active(); step++) {
                    panel.querySelector('strong').textContent = request.model + ' · ' + step + '/6';
                    if (step === 1) report.textContent = text('working');
                    const shot = await capture(port, actions, signal);
                    if (!active()) break;
                    thumb.src = shot.image;
                    thumb.hidden = false;
                    const result = await review({ ...request, image:shot.image, finished:shot.finished === true }, signal);
                    if (!active()) break;
                    report.textContent = result.summary;
                    if (!result.actions.length || shot.finished || step === 6) break;
                    actions = result.actions;
                    request.history.push(actions);
                }
            } catch (err) {
                const reason = failure(err);
                report.textContent = text(reason === 'failed' ? 'testFailed' : reason);
            } finally {
                if (signal.aborted || !active()) panel.remove();
                test.abort();
                button.textContent = t('wasbas.form.close');
                panel.dataset.done = 'true';
            }
        }

        function showFile() {
            dialog.close();
            dialog.remove();
            file = document.createElement('section');
            file.className = 'wb-agent-file';
            file.setAttribute('aria-label', path);
            file.innerHTML = '<div class="wb-tabs-row">' +
                '<span class="wb-tab" role="tab" aria-selected="true" data-agent="path">' + path + '</span>' +
                '<select data-agent="files" aria-label="' + esc(t('wasbas.export.name')) + '" hidden></select>' +
                '<span data-agent="activity" role="status"><i aria-hidden="true"></i>' + esc(text('working')) +
                '<span data-agent="phase"></span><span data-agent="elapsed" aria-hidden="true"></span></span><span class="wb-fill"></span>' +
                '<button type="button" class="wb-btn" data-agent="cancel">' + cancel + '</button></div>' +
                '<div class="wb-editor-host" data-agent="source" dir="ltr"></div>' +
                '<div data-agent="result" hidden><div role="status">' + esc(text('ready')) + '</div>' +
                '<label class="wb-agent-consent" data-agent="risk" hidden><input type="checkbox" data-agent="review"><span>' +
                esc(text('risk')) + '<code data-agent="imports"></code></span></label>' +
                '<div class="wb-actions"><button type="button" class="wb-btn" data-agent="back">' + esc(text('back')) + '</button>' +
                '<button type="button" class="wb-btn" data-variant="primary" data-agent="submit" disabled>' + esc(text('open')) + '</button></div></div>';
            root.dataset.agentLive = 'true';
            root.appendChild(file);
            const find = name => file.querySelector('[data-agent="' + name + '"]');
            if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
                find('activity').querySelector('i').animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }],
                    { duration: 800, iterations: Infinity });
            }
            find('cancel').onclick = close;
            find('cancel').focus();
            return find;
        }

        dialog.querySelector('form').onsubmit = async event => {
            event.preventDefault();
            if (!dialog.open || submit.disabled || !controller) return;
            if (testing) return testPreview();
            const { signal } = controller;
            const token = state.token;
            const request = {
                prompt: prompt.value.trim(),
                use_gui: part('gui').checked,
                use_assets: !!routes.library && part('assets').checked
            };
            if (provider.value) request.provider_id = provider.value;
            const selectedModel = model.value.trim();
            const configured = provider.value ? routes.providers.find(p => p.id === provider.value)?.model : routes.default_model;
            if (selectedModel && selectedModel !== configured) request.model = selectedModel;
            const find = showFile();
            function displayFile(name, source) {
                find('path').textContent = name;
                file.setAttribute('aria-label', name);
                editor.setText(source, name);
            }
            const started = performance.now();
            const phase = find('phase'), elapsed = find('elapsed');
            let lastOutput = 0, writing = false, retry = false;
            function setPhase(label) {
                const message = retry ? text('retry') + ' · ' + label : label;
                if (phase.textContent !== message) phase.textContent = message;
            }
            function tick() {
                const now = performance.now(), seconds = Math.floor((now - started) / 1000);
                elapsed.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
                if (lastOutput && now - lastOutput > 15000) setPhase(text('waiting'));
            }
            setPhase(text('waiting'));
            tick();
            activityTimer = setInterval(tick, 1000);
            try {
                const preview = await window.WasBasIDE.createEditor(find('source'), { t, readonly: true, preview: true });
                if (signal.aborted) { preview.destroy(); return; }
                editor = preview;
                editor.setText('', path);
                const draft = await generate(request, signal, event => {
                    if (event.type === 'file') {
                        displayFile(event.path, event.text || '');
                        lastOutput = performance.now();
                        setPhase(text('writing'));
                    } else if (event.type === 'activity' || event.type === 'delta') {
                        lastOutput = performance.now();
                        if (event.type === 'delta') {
                            if (!writing) displayFile(path, '');
                            writing = true;
                            editor.appendPreview(event.text);
                        }
                        setPhase(text(writing ? 'writing' : 'active'));
                    } else {
                        lastOutput = 0;
                        if (event.type === 'searching') setPhase(text('searching'));
                        if (event.type === 'checking') setPhase(t('wasbas.editor.checking'));
                        if (event.type === 'writing' || event.type === 'retry') {
                            writing = false;
                            if (!retry && event.type === 'retry') displayFile(path, '');
                            retry = event.type === 'retry';
                            setPhase(text('waiting'));
                        }
                    }
                });
                if (signal.aborted) return;
                clearInterval(activityTimer);
                if (!draft?.source || !Array.isArray(draft.review)) throw new Error('invalid draft');
                const files = draft.files || [{ path, text: draft.source }];
                const picker = find('files');
                if (files.length > 1) {
                    for (const item of files) picker.add(new Option(item.path, item.path));
                    picker.onchange = () => {
                        const item = files[picker.selectedIndex];
                        if (item) displayFile(item.path, item.text);
                    };
                    find('path').hidden = true;
                    picker.hidden = false;
                }
                displayFile(path, draft.source);
                find('activity').hidden = true;
                const review = find('review');
                const accept = find('submit');
                const flagged = draft.review.length > 0;
                find('risk').hidden = !flagged;
                find('imports').textContent = draft.review.join(' · ');
                accept.disabled = flagged;
                review.onchange = () => { accept.disabled = !review.checked; };
                find('back').onclick = () => showPrompt();
                async function adopt() {
                    if (accept.disabled || signal.aborted) return;
                    accept.disabled = true;
                    try {
                        const opened = await openSource({ title: text('title'), files, assets: draft.assets }, true);
                        if (signal.aborted) return;
                        if (opened) close();
                        else accept.disabled = false;
                    } catch (err) {
                        if (!signal.aborted) showPrompt(failure(err));
                    }
                }
                accept.onclick = adopt;
                find('result').hidden = false;
                // Never replace a project opened during generation or dismiss
                // unsaved work as a side effect of a model response.
                if (!flagged && token === state.token && state.buffers.every(buf => buf.text === buf.saved)) {
                    await adopt();
                }
            } catch (err) {
                if (!signal.aborted) showPrompt(failure(err));
            }
        };

        // Keep IDE and project shortcuts out of both the dialog and live file.
        function guard(event) {
            if (!controller) return;
            if (file && event.key === 'Escape') {
                event.preventDefault();
                close();
            }
            if (event.key === 'F5' || (event.ctrlKey || event.metaKey) && /^[ps]$/i.test(event.key)) event.preventDefault();
            event.stopImmediatePropagation();
        }
        root.addEventListener('keydown', guard, true);
        prompt.oninput = update;
        part('cancel').onclick = close;
        dialog.oncancel = event => { event.preventDefault(); close(); };
        for (const button of buttons) button.onclick = () => open();
        if (testButton) testButton.onclick = () => open(true);
        return { dismissTest, dispose() {
            dismissTest();
            close();
            root.removeEventListener('keydown', guard, true);
        } };
    };
})();

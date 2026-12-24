// The prompt is the only project input. Preview text stays outside the editable
// project, live checker, persistence and runner until the server confirms a build.
(function () {
    'use strict';

    const path = 'src/main.bas';

    // The desktop JSON API consumes response bodies. Read this POST directly
    // for the server's one-JSON-object-per-event stream, including split UTF-8.
    async function generate(prompt, signal, progress) {
        const response = await fetch('/api/wasbas/generate', {
            method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
            headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
            body: JSON.stringify({ prompt })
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
        let pending = '';
        try {
            for (;;) {
                const { done, value } = await reader.read();
                if (done) throw Object.assign(new Error('missing result'), { body: { error: 'incomplete' } });
                const lines = (pending + decoder.decode(value, { stream: true })).split('\n');
                pending = lines.pop();
                for (const line of lines) {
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

    window.WasBasIDE.createAgent = function ({ root, api, t, esc, state, openSource }) {
        const buttons = root.querySelectorAll('[data-wb="generate"], [data-wb="generate-start"]');
        if (!buttons.length) return;
        const text = key => t('wasbas.agent.' + key);
        const cancel = esc(t('wasbas.export.cancel'));
        const dialog = document.createElement('dialog');
        dialog.className = 'wb-agent';
        dialog.setAttribute('aria-label', text('create'));
        dialog.innerHTML = '<form>' +
            '<h2>' + esc(text('create')) + '</h2>' +
            '<label class="wb-export-name">' + esc(text('description')) +
            '<textarea rows="5" data-agent="prompt" maxlength="4000" required placeholder="' + esc(text('example')) + '"></textarea></label>' +
            (window.AuraDictation ? '<div style="justify-self:end">' + window.AuraDictation.buttonMarkup({ target: '[data-agent="prompt"]', scope: 'form' }) + '</div>' : '') +
            '<p data-agent="status" role="status" aria-live="polite" hidden></p>' +
            '<div class="wb-actions">' +
            '<button type="button" class="wb-btn" data-agent="cancel">' + cancel + '</button>' +
            '<button type="submit" class="wb-btn" data-variant="primary" data-agent="submit" disabled>' + esc(text('generate')) + '</button>' +
            '</div></form>';
        const part = name => dialog.querySelector('[data-agent="' + name + '"]');
        const prompt = part('prompt');
        const submit = part('submit');
        const status = part('status');
        let controller = null;
        let ready = false;
        let file = null;
        let editor = null;

        function update() {
            submit.disabled = !ready || !prompt.value.trim();
        }

        function clearPreview() {
            editor?.destroy();
            editor = null;
            file?.remove();
            file = null;
            delete root.dataset.agentLive;
        }

        function close() {
            controller?.abort();
            controller = null;
            clearPreview();
            dialog.close();
            dialog.remove();
            prompt.value = '';
            ready = false;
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
            if (code === 'withheld') return 'withheld';
            if (code === 'budget_blocked' || code === 'budget_unavailable') return 'budget';
            if (code === 'invalid_output') return 'invalid';
            if (code === 'output_limit') return 'outputLimit';
            if (code === 'context_limit') return 'contextLimit';
            if (code === 'incomplete') return 'incomplete';
            if (code === 'cancelled' || err.status === 504) return 'timeout';
            if (code === 'rate_limit') return 'rateLimit';
            if (code === 'busy') return 'busy';
            if (err.status === 401 || err.status === 403 || err.status === 503) return 'unavailable';
            return 'failed';
        }

        async function open() {
            if (controller || state.disposed) return;
            controller = new AbortController();
            const { signal } = controller;
            showPrompt();
            try {
                const info = await api('/api/wasbas/host/info', { method: 'POST', signal,
                    headers: { 'Content-Type': 'application/json' }, body: '{}' });
                if (signal.aborted) return;
                ready = info.capabilities?.includes('agent') === true;
                if (!ready) showPrompt('unavailable');
                update();
            } catch (err) {
                if (!signal.aborted) showPrompt(failure(err));
            }
        }

        function showFile() {
            dialog.close();
            dialog.remove();
            file = document.createElement('section');
            file.className = 'wb-agent-file';
            file.setAttribute('aria-label', path);
            file.innerHTML = '<div class="wb-tabs-row">' +
                '<span class="wb-tab" role="tab" aria-selected="true">' + path + '</span>' +
                '<span data-agent="activity" role="status"><i aria-hidden="true"></i>' + esc(text('working')) +
                '<span data-agent="phase"></span></span><span class="wb-fill"></span>' +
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
            find('cancel').onclick = close;
            find('cancel').focus();
            return find;
        }

        dialog.querySelector('form').onsubmit = async event => {
            event.preventDefault();
            if (!dialog.open || submit.disabled || !controller) return;
            const { signal } = controller;
            const token = state.token;
            const description = prompt.value.trim();
            const find = showFile();
            try {
                const preview = await window.WasBasIDE.createEditor(find('source'), { t, readonly: true, preview: true });
                if (signal.aborted) { preview.destroy(); return; }
                editor = preview;
                editor.setText('', path);
                const draft = await generate(description, signal, event => {
                    if (event.type === 'retry') {
                        editor.setText('', path);
                        find('phase').textContent = text('retry');
                    } else if (event.type === 'checking') {
                        find('phase').textContent = t('wasbas.editor.checking');
                    } else if (event.type === 'delta') {
                        editor.appendPreview(event.text);
                    }
                });
                if (signal.aborted) return;
                if (!draft?.source || !Array.isArray(draft.review)) throw new Error('invalid draft');
                editor.setText(draft.source, path);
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
                        const opened = await openSource({ title: text('title'), files: [{ path, text: draft.source }] }, true);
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
        for (const button of buttons) button.onclick = open;
        return { dispose() {
            close();
            root.removeEventListener('keydown', guard, true);
        } };
    };
})();

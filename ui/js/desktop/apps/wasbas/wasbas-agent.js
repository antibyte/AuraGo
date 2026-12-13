// The agent sends one new, unsaved program to the existing preview workflow.
// Project buffers, gallery assets, host tokens and tool grants never enter a request.
(function () {
    'use strict';

    window.WasBasIDE.createAgent = function ({ root, api, t, esc, state, openSource }) {
        const buttons = root.querySelectorAll('[data-wb="generate"], [data-wb="generate-start"]');
        if (!buttons.length) return;
        const text = key => t('wasbas.agent.' + key);
        const dialog = document.createElement('dialog');
        dialog.className = 'wb-agent';
        dialog.setAttribute('aria-label', text('create'));
        dialog.innerHTML = '<form>' +
            '<h2>' + esc(text('create')) + '</h2>' +
            '<div class="wb-agent-step" data-agent="setup">' +
            '<label class="wb-export-name">' + esc(text('description')) +
            '<textarea rows="5" data-agent="prompt" maxlength="4000" required placeholder="' + esc(text('example')) + '"></textarea></label>' +
            '<label class="wb-agent-consent"><input type="checkbox" data-agent="cost"><span>' + esc(text('cost')) + '</span></label></div>' +
            '<div class="wb-agent-step" data-agent="result" hidden>' +
            '<label class="wb-export-name">src/main.bas<textarea data-agent="source" rows="14" readonly spellcheck="false" dir="ltr"></textarea></label>' +
            '<label class="wb-agent-consent" data-agent="risk" hidden><input type="checkbox" data-agent="review"><span>' +
            esc(text('risk')) + '<code data-agent="imports"></code></span></label></div>' +
            '<p data-agent="status" role="status" aria-live="polite"></p>' +
            '<div class="wb-actions">' +
            '<button type="button" class="wb-btn" data-agent="cancel">' + esc(t('wasbas.export.cancel')) + '</button>' +
            '<button type="button" class="wb-btn" data-agent="back" hidden>' + esc(text('back')) + '</button>' +
            '<button type="submit" class="wb-btn" data-variant="primary" data-agent="submit" disabled></button>' +
            '</div></form>';
        const part = name => dialog.querySelector('[data-agent="' + name + '"]');
        const prompt = part('prompt');
        const cost = part('cost');
        const review = part('review');
        const submit = part('submit');
        const status = part('status');
        let controller = null;
        let draft = null;
        let ready = false;
        let pending = false;
        let applying = false;

        function update() {
            part('setup').hidden = !!draft;
            part('result').hidden = part('back').hidden = !draft;
            prompt.disabled = !!draft || pending;
            cost.disabled = pending || !ready;
            submit.textContent = text(draft ? 'open' : 'generate');
            submit.disabled = pending || !ready || (draft
                ? draft.review.length > 0 && !review.checked
                : !cost.checked || !prompt.value.trim());
        }

        function message(key, error = false) {
            status.textContent = key ? text(key) : '';
            status.hidden = !key;
            status.dataset.error = String(error);
        }

        function resetDraft() {
            draft = null;
            part('source').value = part('imports').textContent = '';
            review.checked = cost.checked = false;
            message('');
            update();
        }

        function close() {
            controller?.abort();
            controller = null;
            dialog.close();
            dialog.remove();
            prompt.value = '';
            ready = pending = false;
            resetDraft();
        }

        function failure(err) {
            const code = err.body?.error;
            if (code === 'withheld') return 'withheld';
            if (code === 'budget_blocked' || code === 'budget_unavailable') return 'budget';
            if (code === 'invalid_output') return 'invalid';
            if (code === 'busy') return 'busy';
            if (err.status === 401 || err.status === 403 || err.status === 503) return 'unavailable';
            return 'failed';
        }

        function post(path, body, signal) {
            return api('/api/wasbas/' + path, { method: 'POST', signal,
                headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        }

        async function open() {
            if (controller || applying || state.disposed) return;
            controller = new AbortController();
            const { signal } = controller;
            resetDraft();
            root.appendChild(dialog);
            dialog.showModal();
            prompt.focus();
            try {
                const info = await post('host/info', {}, signal);
                if (signal.aborted) return;
                ready = info.capabilities?.includes('agent') === true;
                if (!ready) message('unavailable', true);
                update();
            } catch (err) {
                if (!signal.aborted) message(failure(err), true);
            }
        }

        async function accept() {
            // The desktop discard prompt must be able to take focus above this dialog.
            applying = true;
            dialog.close();
            try {
                const accepted = await openSource({ title: text('title'), files: [{ path: 'src/main.bas', text: draft.source }] }, true);
                if (state.disposed) return;
                if (accepted) close();
                else dialog.showModal();
            } finally {
                applying = false;
            }
        }

        dialog.querySelector('form').onsubmit = async event => {
            event.preventDefault();
            if (!dialog.open || submit.disabled || !controller) return;
            if (draft) return accept();
            const { signal } = controller;
            const description = prompt.value.trim();
            pending = true;
            cost.checked = false;
            message('working');
            update();
            try {
                const result = await post('generate', { prompt: description, confirm_cost: true }, signal);
                if (signal.aborted) return;
                if (!result.source || !Array.isArray(result.review)) throw new Error('invalid draft');
                draft = result;
                part('source').value = draft.source;
                part('source').setSelectionRange(0, 0);
                part('source').scrollTop = 0;
                part('risk').hidden = !draft.review.length;
                part('imports').textContent = draft.review.join(' · ');
                message('ready');
            } catch (err) {
                if (!signal.aborted) message(failure(err), true);
            } finally {
                if (!signal.aborted) {
                    pending = false;
                    update();
                    (draft ? part('source') : prompt).focus();
                }
            }
        };

        // Don't route F5, Save or palette shortcuts into the project behind the modal.
        function guard(event) {
            if (!dialog.open || !dialog.contains(event.target)) return;
            if (event.key === 'F5' || (event.ctrlKey || event.metaKey) && /^[ps]$/i.test(event.key)) event.preventDefault();
            event.stopImmediatePropagation();
        }
        root.addEventListener('keydown', guard, true);
        prompt.oninput = cost.onchange = review.onchange = update;
        part('cancel').onclick = close;
        part('back').onclick = () => { resetDraft(); prompt.focus(); };
        dialog.oncancel = event => { event.preventDefault(); close(); };
        for (const button of buttons) button.onclick = open;
        return { dispose() {
            close();
            root.removeEventListener('keydown', guard, true);
        } };
    };
})();

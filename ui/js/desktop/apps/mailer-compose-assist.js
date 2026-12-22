// Mailer composer: writing help.
(function () {
    'use strict';

    const esc = value => window.MailerViews.esc(value);
    const t = (ctx, key, values) => window.MailerViews.t(ctx, key, values);
    let deps = {};
    const editingLocked = inst => deps.editingLocked(inst);
    const save = inst => deps.save(inst);
    const changed = inst => deps.changed(inst);
    const errorText = (inst, error) => deps.errorText(inst, error);
    const setStatus = (inst, message, isError) => deps.setStatus(inst, message, isError);

    function connect(next) { deps = next; }

    function micMarkup(inst) {
        if (!window.AuraDictation) return '';
        return `<span data-assist-instruction-mic>${window.AuraDictation.buttonMarkup({ target: '[data-assist-instruction]', scope: '[data-assist-panel]', className: 'vd-mailer-dictate', disabled: !!inst.readonly })}</span>`;
    }

    function providerRows(ctx) {
        const stateRows = Array.isArray(ctx?.state?.providers) ? ctx.state.providers : [];
        const passedRows = Array.isArray(ctx?.providers) ? ctx.providers : [];
        return stateRows.length ? stateRows : passedRows.length ? passedRows : stateRows;
    }

    function defaultProviderLabel(ctx) {
        const id = ctx.state?.default_provider_id || '';
        const provider = providerRows(ctx).find(item => item.id === id);
        return provider ? `${t(ctx, 'provider_default')} · ${provider.name || provider.id} · ${provider.model || provider.type || ''}` : t(ctx, 'provider_default');
    }

    function assistPreviewHTML(html) {
        if (!window.DOMPurify) return '';
        const safe = window.DOMPurify.sanitize(String(html || ''), { ALLOWED_TAGS: ['p', 'div', 'span', 'a', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'u', 's', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td'], ALLOWED_ATTR: ['href', 'title', 'colspan', 'rowspan'], ALLOW_DATA_ATTR: false });
        const output = document.createElement('template');
        output.innerHTML = safe;
        for (const link of output.content.querySelectorAll('a[href]')) { link.setAttribute('target', '_blank'); link.setAttribute('rel', 'noopener noreferrer'); }
        return output.innerHTML;
    }

    function syncAssistFields(inst) {
        const translate = inst.host.querySelector('[data-assist-action]').value === 'translate';
        inst.host.querySelector('[data-assist-language-wrap]').hidden = !translate;
        inst.host.querySelector('[data-assist-instruction-wrap]').hidden = translate;
        const mic = inst.host.querySelector('[data-assist-instruction-mic]');
        if (mic) mic.hidden = translate; // the instruction field is hidden for translate
    }

    function syncAssistReview(inst) {
        const body = String(inst.markdown ? inst.markdown() : inst.draft.text || '');
        const context = inst.host.querySelector('[data-assist-context]').value;
        inst.host.querySelector('[data-assist-body-review]').textContent = body || t(inst.ctx, 'assist_empty_body');
        inst.host.querySelector('[data-assist-context-review]').textContent = context || t(inst.ctx, 'assist_no_context');
        const provider = inst.host.querySelector('[data-assist-provider]');
        const label = provider.selectedOptions[0]?.textContent || defaultProviderLabel(inst.ctx);
        const guardian = inst.ctx.state?.assist_guardian;
        const transfer = `${t(inst.ctx, 'assist_transfer_provider')}: ${label}`;
        const guardianLabel = guardian ? `LLM Guardian · ${guardian.name || guardian.id || ''}${guardian.model ? ` · ${guardian.model}` : ''}` : '';
        inst.host.querySelector('[data-assist-provider-review]').textContent = [transfer, guardianLabel].filter(Boolean).join(' · ');
    }

    async function runAssist(inst) {
        if (editingLocked(inst) || inst.preserveHTML) return;
        try { await save(inst); } catch (error) { setStatus(inst, errorText(inst, error), true); return; }
        const markdown = inst.markdown ? inst.markdown() : '';
        const context = inst.host.querySelector('[data-assist-context]').value;
        const bytes = value => new TextEncoder().encode(String(value || '')).length;
        if (bytes(markdown) > 32768 || bytes(context) > 32768) { inst.host.querySelector('[data-assist-status]').textContent = t(inst.ctx, 'assist_too_large'); return; }
        syncAssistReview(inst);
        cancelAssist(inst);
        const controller = new AbortController();
        inst.assistController = controller;
        const generation = inst.editGeneration;
        const revision = Number(inst.draft.revision || 0);
        const request = {
            action: inst.host.querySelector('[data-assist-action]').value,
            draft_id: inst.draft.id || '',
            revision,
            provider_id: inst.host.querySelector('[data-assist-provider]').value,
            context,
            assist_policy: inst.ctx.state?.assist_policy || '',
            instruction: inst.host.querySelector('[data-assist-instruction]').value,
            language: inst.host.querySelector('[data-assist-language]').value,
            text: markdown
        };
        inst.host.querySelector('[data-assist-run]').disabled = true;
        inst.host.querySelector('[data-assist-status]').textContent = t(inst.ctx, 'assist_working');
        try {
            const result = await inst.api.assist(Object.assign(request, { signal: controller.signal }));
            if (inst.disposed || controller.signal.aborted || editingLocked(inst)) return;
            const preview = result.preview || result;
            const providerId = result.provider_id || request.provider_id || inst.ctx.state?.default_provider_id || '';
            const providerConfig = providerRows(inst.ctx).find(item => item.id === providerId);
            inst.assistPreview = { generation, revision, preview, provider: providerId, model: result.model || providerConfig?.model || '' };
            const node = inst.host.querySelector('[data-assist-preview-content]');
            const providerName = providerConfig?.name || inst.assistPreview.provider || t(inst.ctx, 'provider_default');
            const providerModel = inst.assistPreview.model ? ` · ${inst.assistPreview.model}` : '';
            node.innerHTML = `<p>${esc(t(inst.ctx, 'assist_preview_from'))} ${esc(providerName)}${esc(providerModel)}</p><div>${preview.html ? (window.DOMPurify ? assistPreviewHTML(preview.html) : esc(preview.text || '')) : `<pre>${esc(preview.text || '')}</pre>`}</div>`;
            inst.host.querySelector('[data-assist-preview]').hidden = false;
            inst.host.querySelector('[data-assist-status]').textContent = t(inst.ctx, 'assist_ready');
        } catch (error) {
            if (error.name !== 'AbortError') inst.host.querySelector('[data-assist-status]').textContent = errorText(inst, error);
        } finally { if (!inst.disposed) inst.host.querySelector('[data-assist-run]').disabled = editingLocked(inst); }
    }

    function cancelAssist(inst) {
        if (inst.assistController) inst.assistController.abort();
        inst.assistController = null;
    }

    function discardAssist(inst) {
        if (editingLocked(inst)) return;
        inst.assistPreview = null;
        inst.host.querySelector('[data-assist-preview]').hidden = true;
        inst.host.querySelector('[data-assist-status]').textContent = t(inst.ctx, 'assist_discarded');
    }

    function applyAssist(inst) {
        if (editingLocked(inst)) return;
        const state = inst.assistPreview;
        if (!state) return;
        if (state.generation !== inst.editGeneration || state.revision !== Number(inst.draft.revision || 0)) {
            discardAssist(inst);
            inst.host.querySelector('[data-assist-status]').textContent = t(inst.ctx, 'assist_stale');
            return;
        }
        const text = String(state.preview.text || '');
        if (inst.setMarkdown) { inst.bodyChanged = true; inst.setMarkdown(text); }
        changed(inst);
        discardAssist(inst);
        inst.host.querySelector('[data-assist-context]').value = '';
    }

    window.MailerComposeAssist = { connect, micMarkup, providerRows, defaultProviderLabel, syncFields: syncAssistFields, syncReview: syncAssistReview, run: runAssist, cancel: cancelAssist, discard: discardAssist, apply: applyAssist };
})();

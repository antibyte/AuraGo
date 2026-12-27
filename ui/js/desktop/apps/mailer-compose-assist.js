// Mailer composer: writing help and dictation. What goes to the provider is always named before it goes.
(function () {
    'use strict';

    const esc = value => window.MailerViews.esc(value);
    const t = (ctx, key, values) => window.MailerViews.t(ctx, key, values);
    const icon = (name, size = 18) => window.MailerIcons.icon(name, size);
    const $ = (inst, selector) => inst.host.querySelector(selector);

    let deps = {};
    const editingLocked = inst => deps.editingLocked(inst);

    function connect(next) { deps = next; }

    const TASKS = [['shorten', 'assist2_shorten'], ['friendlier', 'assist2_friendlier'], ['formal', 'assist2_formal'], ['rewrite', 'assist2_improve'],
        ['translate', 'assist2_translate'], ['draft', 'assist2_bullets'], ['reply', 'assist2_reply'], ['summarize', 'assist2_summarize']];
    const TONES = { friendlier: 'Make the tone friendlier and warmer.', formal: 'Make the tone more factual and to the point.' };
    const FROM_NOTES = 'Write a complete email from these notes, in the language of the notes.';
    const MAX_BYTES = 32768;

    function providerRows(ctx) {
        const stateRows = Array.isArray(ctx?.state?.providers) ? ctx.state.providers : [];
        const passedRows = Array.isArray(ctx?.providers) ? ctx.providers : [];
        return stateRows.length ? stateRows : passedRows.length ? passedRows : stateRows;
    }

    const providerById = (ctx, id) => providerRows(ctx).find(item => item.id === id);
    const providerLine = provider => `${provider.name || provider.id}${provider.model || provider.type ? ` (${provider.model || provider.type})` : ''}`;

    function defaultProviderLabel(ctx) {
        const provider = providerById(ctx, ctx.state?.default_provider_id || '');
        return provider ? `${t(ctx, 'provider_default')} · ${providerLine(provider)}` : t(ctx, 'provider_default');
    }

    // --- Markup -------------------------------------------------------------

    function dictateButton(inst, target, scope, className) {
        return window.AuraDictation.buttonMarkup({ target, scope, className, disabled: !!inst.readonly });
    }

    // Dictation needs a text field; the words are moved on from there into the mail.
    function bodyMicMarkup(inst) {
        if (!window.AuraDictation) return '';
        return `<span class="vd-mailer-body-mic" data-body-mic>${dictateButton(inst, '[data-dictation-sink]', '[data-compose-root]', 'vd-mailer-tool vd-mailer-dictate')}</span>`;
    }

    function defaultLanguage() {
        return /^en/i.test(document.documentElement.lang || '') ? 'Deutsch' : 'English';
    }

    function markup(inst) {
        const { ctx } = inst;
        const off = inst.readonly ? 'disabled' : '';
        const mic = window.AuraDictation ? `<span data-assist-instruction-mic>${dictateButton(inst, '[data-assist-instruction]', '[data-assist-panel]', 'vd-mailer-tool vd-mailer-dictate')}</span>` : '';
        const providers = providerRows(ctx).map(provider => `<option value="${esc(provider.id)}">${esc(providerLine(provider))}</option>`).join('');
        return `<aside class="vd-mailer-assist" data-assist-panel hidden aria-label="${esc(t(ctx, 'assist'))}">
            <header>${icon('sparkle')}<h3>${esc(t(ctx, 'assist'))}</h3><button type="button" class="vd-mailer-tool" data-assist-close aria-label="${esc(t(ctx, 'close'))}" title="${esc(t(ctx, 'close'))} (Esc)">${icon('close', 17)}</button></header>
            <div class="vd-mailer-assist-scroll">
                <div class="vd-mailer-tasks" role="group" aria-label="${esc(t(ctx, 'assist_action'))}">${TASKS.map(([task, key]) => `<button type="button" data-assist-task="${task}" aria-pressed="false" ${off}>${esc(t(ctx, key))}</button>`).join('')}</div>
                <label class="vd-mailer-assist-language" data-assist-language-wrap hidden><span>${esc(t(ctx, 'assist2_language'))}</span><input data-assist-language maxlength="80" value="${defaultLanguage()}" ${off}></label>
                <div class="vd-mailer-ask"><textarea data-assist-instruction rows="2" maxlength="600" placeholder="${esc(t(ctx, 'assist2_ask'))}" aria-label="${esc(t(ctx, 'assist_instruction'))}" ${off}></textarea>
                    <div>${mic}<button type="button" class="vd-mailer-tool" data-assist-run aria-label="${esc(t(ctx, 'assist2_run'))}" title="${esc(t(ctx, 'assist2_run'))} (Enter)" ${off}>${icon('enter', 17)}</button></div></div>
                <div class="vd-mailer-assist-state"><span data-assist-status role="status" aria-live="polite"></span><button type="button" class="vd-mailer-button" data-assist-cancel hidden>${esc(t(ctx, 'cancel'))}</button></div>
                <div class="vd-mailer-result" data-assist-preview hidden><div data-assist-preview-content></div>
                    <footer><button type="button" class="vd-mailer-button vd-mailer-primary" data-assist-apply>${esc(t(ctx, 'assist2_apply'))}</button><button type="button" class="vd-mailer-button" data-assist-discard>${esc(t(ctx, 'discard'))}</button></footer></div>
                <details class="vd-mailer-assist-details"><summary>${icon('chevronRight', 16)}<span>${esc(t(ctx, 'assist2_details'))}</span></summary>
                    <label><span>${esc(t(ctx, 'provider'))}</span><select data-assist-provider ${off}><option value="">${esc(defaultProviderLabel(ctx))}</option>${providers}</select></label>
                    <label><span>${esc(t(ctx, 'assist_context'))}</span><textarea data-assist-context rows="3" maxlength="6000" ${off}></textarea></label>
                    <b>${esc(t(ctx, 'assist_body_sent'))}</b><pre data-assist-body-review></pre>
                    <b>${esc(t(ctx, 'assist_context_sent'))}</b><pre data-assist-context-review></pre>
                </details>
            </div>
            <p class="vd-mailer-goes">${icon('shield', 16)}<span data-assist-provider-review></span></p>
        </aside>`;
    }

    // --- What is sent and where it goes back --------------------------------

    // Marked words, whole marked paragraphs, or the whole mail.
    function assistSource(inst) {
        const written = inst.markdown ? String(inst.markdown() || '') : String(inst.draft.text || '');
        const clean = text => window.MailerComposeLines.plain(text).replace(/\n{3,}/g, '\n\n').trim();
        // The signature below "--" is not part of the letter: it is neither sent nor overwritten.
        const cut = written.search(/^\\?--[ \t]*\\?$/m);
        const all = cut < 0 ? { kind: 'all', text: clean(written), tail: '' } : { kind: 'all', text: clean(written.slice(0, cut)), tail: written.slice(cut) };
        const view = inst.editorView;
        if (!view || view.state.selection.empty) return all;
        const { state } = view, { $from, $to } = state.selection, { paragraph } = state.schema.nodes;
        if ($from.depth !== 1 || $to.depth !== 1 || $from.parent.type !== paragraph || $to.parent.type !== paragraph) return all;
        if ($from.sameParent($to)) return { kind: 'words', from: $from.pos, to: $to.pos, text: state.doc.textBetween($from.pos, $to.pos, ' ', '\n') };
        const from = $from.before(1), to = $to.after(1);
        let plain = true;
        state.doc.nodesBetween(from, to, (node, position, parent) => { if (parent === state.doc && node.type !== paragraph) plain = false; });
        return plain ? { kind: 'paragraphs', from, to, text: state.doc.textBetween(from, to, '\n', '\n') } : all;
    }

    function applyTo(inst, source, text) {
        if (source.kind === 'all') { inst.setMarkdown?.(source.tail ? String(text).trim() + '\n\n' + source.tail : text); return; }
        const { state } = inst.editorView, { paragraph } = state.schema.nodes;
        const parts = String(text).replace(/\r/g, '').trim().replace(/\n{3,}/g, '\n\n').split('\n').map(line => line.trim());
        if (!parts[0]) return;
        inst.editorView.dispatch(source.kind === 'words' ? state.tr.insertText(parts.filter(Boolean).join(' '), source.from, source.to)
            : state.tr.replaceWith(source.from, source.to, parts.map(part => paragraph.create(null, part ? state.schema.text(part) : null))));
    }

    // The marked words stay marked on screen while the focus is in the panel.
    const marks = window.CSS?.highlights && window.Highlight ? new window.Highlight() : null;
    function paintMarked(inst, source) {
        if (!marks) return;
        if (inst.markedRange) { marks.delete(inst.markedRange); inst.markedRange = null; }
        if (!source || source.kind === 'all') return;
        try {
            const view = inst.editorView, range = document.createRange();
            const start = view.domAtPos(source.from), end = view.domAtPos(source.to);
            range.setStart(start.node, start.offset);
            range.setEnd(end.node, end.offset);
            marks.add(inst.markedRange = range);
            window.CSS.highlights.set('vd-mailer-marked', marks);
        } catch (_) { /* a position inside a picture has no text range */ }
    }

    function syncReview(inst) {
        const panel = $(inst, '[data-assist-panel]');
        if (!panel) return;
        const source = assistSource(inst);
        const context = panel.querySelector('[data-assist-context]').value;
        // Answering and summing up need something that was received.
        for (const task of ['reply', 'summarize']) panel.querySelector(`[data-assist-task="${task}"]`).hidden = !context.trim();
        panel.querySelector('[data-assist-body-review]').textContent = source.text.trim() ? source.text : t(inst.ctx, 'assist_empty_body');
        panel.querySelector('[data-assist-context-review]').textContent = context || t(inst.ctx, 'assist_no_context');
        const chosen = panel.querySelector('[data-assist-provider]').value || inst.ctx.state?.default_provider_id || '';
        const provider = providerById(inst.ctx, chosen);
        const named = provider ? `<b>${esc(provider.name || provider.id)}</b>${provider.model || provider.type ? ` (${esc(provider.model || provider.type)})` : ''}`
            : `<b>${esc(t(inst.ctx, 'provider_default'))}</b>`;
        const sentence = (key, value) => esc(t(inst.ctx, key, { provider: '\u0001' })).replace('\u0001', () => value);
        const parts = [sentence(source.kind === 'all' ? 'assist2_goes_all' : 'assist2_goes_marked', named)];
        if (context.trim()) parts.push(esc(t(inst.ctx, 'assist2_goes_context')));
        const guardian = inst.ctx.state?.assist_guardian;
        if (guardian) parts.push(sentence('assist2_goes_guard', esc(providerLine(guardian))));
        parts.push(esc(t(inst.ctx, 'assist2_goes_not')));
        panel.querySelector('[data-assist-provider-review]').innerHTML = parts.join(' ');
        paintMarked(inst, panel.hidden ? null : source);
    }

    // --- Panel --------------------------------------------------------------

    function open(inst, focus = true) {
        const panel = $(inst, '[data-assist-panel]');
        if (editingLocked(inst) || inst.preserveHTML) return;
        panel.hidden = false;
        $(inst, '[data-compose-root]').classList.add('has-assist');
        $(inst, '[data-assist-open]').setAttribute('aria-expanded', 'true');
        syncReview(inst);
        if (focus) panel.querySelector('[data-assist-task]').focus({ preventScroll: true });
    }

    function close(inst) {
        const panel = $(inst, '[data-assist-panel]');
        if (!panel || panel.hidden) return false;
        const owned = panel.contains(document.activeElement);
        cancel(inst);            // leaving the panel also leaves a running request
        panel.hidden = true;
        $(inst, '[data-compose-root]').classList.remove('has-assist');
        const opener = $(inst, '[data-assist-open]');
        opener.setAttribute('aria-expanded', 'false');
        paintMarked(inst, null);
        if (owned) (opener.offsetParent ? opener : inst.editorView || opener).focus();
        return true;
    }

    const status = (inst, text) => { $(inst, '[data-assist-status]').textContent = text; };

    function busy(inst, on) {
        const panel = $(inst, '[data-assist-panel]');
        const stop = panel.querySelector('[data-assist-cancel]'), focused = document.activeElement;
        // A button that is switched off or hidden drops the focus, and Esc with it: hand it on.
        const moves = on ? panel.contains(focused) && focused.matches('[data-assist-run], [data-assist-task]') : focused === stop;
        panel.classList.toggle('is-working', on);
        stop.hidden = !on;
        panel.querySelectorAll('[data-assist-run], [data-assist-task]').forEach(button => { button.disabled = on || editingLocked(inst); });
        if (moves) (on ? stop : panel.querySelector('[data-assist-task]')).focus({ preventScroll: true });
    }

    function pressTask(inst, task) {
        inst.assistTask = task;
        $(inst, '[data-assist-panel]').querySelectorAll('[data-assist-task]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.assistTask === task)));
        $(inst, '[data-assist-language-wrap]').hidden = task !== 'translate';
    }

    // Without a task the free instruction counts, else the last task is repeated.
    async function run(inst, task) {
        if (editingLocked(inst) || inst.preserveHTML || inst.assistController) return;
        const panel = $(inst, '[data-assist-panel]');
        const typed = panel.querySelector('[data-assist-instruction]').value.trim();
        if (task) pressTask(inst, task);
        try { await deps.save(inst); } catch (error) { deps.setStatus(inst, deps.errorText(inst, error), true); return; }
        if (inst.disposed || inst.assistController) return;
        const source = assistSource(inst);
        const context = panel.querySelector('[data-assist-context]').value;
        const chosen = task || (typed ? (source.text.trim() || context.trim() ? 'rewrite' : 'draft') : inst.assistTask || 'rewrite');
        const action = TONES[chosen] ? 'tone' : chosen;
        const instruction = [TONES[chosen], typed].filter(Boolean).join(' ') || (action === 'draft' ? FROM_NOTES : '');
        const language = action === 'translate' ? panel.querySelector('[data-assist-language]').value.trim() || defaultLanguage() : '';
        if (action !== 'draft' && !(source.text + context).trim() || action === 'draft' && !(source.text.trim() || typed)) { status(inst, t(inst.ctx, 'assist2_need_text')); return; }
        const bytes = value => new TextEncoder().encode(String(value || '')).length;
        if (bytes(source.text) > MAX_BYTES || bytes(context) > MAX_BYTES || (inst.ctx.state?.assist_guardian && bytes(source.text) + bytes(context) + 1 > inst.ctx.state.assist_scan_bytes)) { status(inst, t(inst.ctx, 'assist_too_large')); return; }
        syncReview(inst);
        discardPreview(inst);
        const controller = new AbortController();
        inst.assistController = controller;
        const generation = inst.editGeneration;
        const revision = Number(inst.draft.revision || 0);
        const request = {
            action, draft_id: inst.draft.id || '', revision,
            provider_id: panel.querySelector('[data-assist-provider]').value,
            context, assist_policy: inst.ctx.state?.assist_policy || '',
            instruction, language, text: source.text
        };
        busy(inst, true);
        status(inst, t(inst.ctx, 'assist_working'));
        try {
            const result = await inst.api.assist(Object.assign(request, { signal: controller.signal }));
            if (inst.disposed || controller.signal.aborted || editingLocked(inst)) return;
            const preview = result.preview || result;
            const providerId = result.provider_id || request.provider_id || inst.ctx.state?.default_provider_id || '';
            const provider = providerById(inst.ctx, providerId);
            const model = result.model || provider?.model || '';
            inst.assistPreview = { generation, revision, preview, source };
            showPreview(inst, source, String(preview.text || ''), action, `${provider?.name || providerId || t(inst.ctx, 'provider_default')}${model ? ` · ${model}` : ''}`);
            status(inst, '');
        } catch (error) {
            if (error.name !== 'AbortError' && !inst.disposed) {
                status(inst, error.status === 422 ? t(inst.ctx, 'assist2_refused') : deps.errorText(inst, error));
            }
        } finally {
            if (inst.assistController === controller) inst.assistController = null;
            if (!inst.disposed) busy(inst, false);
        }
    }

    // Word by word: what goes is struck through above, what is new is tinted below.
    function diff(before, after) {
        const a = before.split(/(\s+)/), b = after.split(/(\s+)/);
        const plain = [esc(before), esc(after)];
        if (a.length * b.length > 4000000) return plain;
        const width = b.length + 1, table = new Uint16Array((a.length + 1) * width);
        for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
            table[i * width + j] = a[i] === b[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
        }
        const left = [], right = [];
        let i = 0, j = 0;
        while (i < a.length || j < b.length) {
            if (i < a.length && j < b.length && a[i] === b[j]) { left.push([0, a[i++]]); right.push([0, b[j++]]); }
            else if (j >= b.length || i < a.length && table[(i + 1) * width + j] >= table[i * width + j + 1]) left.push([1, a[i++]]);
            else right.push([1, b[j++]]);
        }
        const join = (parts, tag) => {
            let html = '', run = '', changed = 0;
            const flush = () => { if (run) html += changed ? `<${tag}>${esc(run)}</${tag}>` : esc(run); run = ''; };
            for (let index = 0; index < parts.length; index++) {
                let [mark, text] = parts[index];
                // A space between two changed words belongs to the change.
                if (!mark && /^\s+$/.test(text) && changed && parts[index + 1]?.[0]) mark = 1;
                if (mark !== changed) { flush(); changed = mark; }
                run += text;
            }
            flush();
            return html;
        };
        return [join(left, 'del'), join(right, 'ins')];
    }

    function showPreview(inst, source, text, action, by) {
        const compare = source.text.trim() && !['summarize', 'translate', 'draft', 'reply'].includes(action);
        const [before, after] = compare ? diff(source.text.trim(), text.trim()) : ['', esc(text.trim())];
        $(inst, '[data-assist-preview-content]').innerHTML = (compare ? `<div class="is-before"><h4>${esc(t(inst.ctx, 'assist2_before'))}</h4><p>${before}</p></div>` : '')
            + `<div class="is-after"><h4>${esc(t(inst.ctx, compare ? 'assist2_after' : 'assist2_proposal'))}</h4><p>${after}</p><small>${esc(t(inst.ctx, 'assist_preview_from'))} ${esc(by)}</small></div>`;
        const card = $(inst, '[data-assist-preview]');
        card.hidden = false;
        card.scrollIntoView({ block: 'nearest' });
        $(inst, '[data-assist-apply]').disabled = false;
    }

    function cancel(inst) {
        if (!inst.assistController) return;
        inst.assistController.abort();
        inst.assistController = null;
        if (!inst.disposed) { busy(inst, false); status(inst, ''); }
    }

    function discardPreview(inst) {
        inst.assistPreview = null;
        const card = $(inst, '[data-assist-preview]');
        if (card) card.hidden = true;
    }

    function discard(inst) {
        if (editingLocked(inst)) return;
        discardPreview(inst);
        status(inst, t(inst.ctx, 'assist_discarded'));
    }

    function apply(inst) {
        if (editingLocked(inst)) return;
        const state = inst.assistPreview;
        if (!state) return;
                if (state.generation !== inst.editGeneration || state.revision !== Number(inst.draft.revision || 0)) {
            discard(inst);
            status(inst, t(inst.ctx, 'assist_stale'));
            return;
        }
        const text = String(state.preview.text || '');
        if (inst.setMarkdown) {
            inst.bodyChanged = true;
            applyTo(inst, state.source, text);
        }
        deps.changed(inst);
        discardPreview(inst);
        status(inst, t(inst.ctx, 'assist2_applied'));
        $(inst, '[data-assist-context]').value = '';
        syncReview(inst);
    }

    // --- Dictation into the mail --------------------------------------------

    function dictated(inst, sink) {
        const start = sink.dataset.read ? Number(sink.dataset.read) : 0;
        let text = sink.value.slice(start);
        sink.dataset.read = String(sink.value.length);
        if (!text.trim() || editingLocked(inst) || inst.preserveHTML) return;
        const view = inst.editorView;
        if (view) {
            const { from } = view.state.selection;
            const before = view.state.doc.textBetween(Math.max(0, from - 1), from);
            if (before && !/\s/.test(before) && !/^[\s.,;:!?]/.test(text)) text = ' ' + text;
            if (!before) text = text.replace(/^\s+/, '');
            view.dispatch(view.state.tr.insertText(text).scrollIntoView());
        } else {
            const field = $(inst, '[data-body-fallback]');
            field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
            field.dispatchEvent(new Event('input', { bubbles: true }));
        }
    }

    // --- Events, delegated from the composer form ---------------------------

    function click(inst, event) {
        const target = event.target;
        const task = target.closest('[data-assist-task]');
        if (target.closest('[data-assist-open]')) { if (!close(inst)) open(inst); }
        else if (target.closest('[data-format-assist]')) open(inst);
        else if (target.closest('[data-assist-close]')) close(inst);
        else if (task) run(inst, task.dataset.assistTask);
        else if (target.closest('[data-assist-run]')) run(inst);
        else if (target.closest('[data-assist-cancel]')) cancel(inst);
        else if (target.closest('[data-assist-discard]')) discard(inst);
        else if (target.closest('[data-assist-apply]')) apply(inst);
        else {
            if (target.closest('[data-body-mic]')) {
                const sink = $(inst, '[data-dictation-sink]');
                if (target.closest('button').dataset.state === 'idle') { sink.value = ''; sink.dataset.read = '0'; }
            }
            return false;
        }
        return true;
    }

    function input(inst, event) {
        if (event.target.matches('[data-dictation-sink]')) { dictated(inst, event.target); return true; }
        if (event.target.matches('[data-assist-context]')) { syncReview(inst); return true; }
        if (event.target.matches('[data-assist-provider]')) { syncReview(inst); return true; }
        return !!event.target.closest('[data-assist-panel]');
    }

    function keydown(inst, event) {
        if (!event.target.closest('[data-assist-panel]')) return false;
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(inst); }
        else if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.target.matches('[data-assist-instruction], [data-assist-language]')) {
            event.preventDefault();
            event.stopPropagation();
            run(inst, event.target.matches('[data-assist-language]') ? 'translate' : undefined);
        }
        return true;
    }

    function dispose(inst) {
        cancel(inst);
        paintMarked(inst, null);
    }

    window.MailerComposeAssist = { connect, markup, bodyMicMarkup, providerRows, assistSource, applyTo, syncReview, open, close, run, cancel, discard, apply, click, input, keydown, dispose };
})();

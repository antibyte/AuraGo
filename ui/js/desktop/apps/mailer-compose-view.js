// Mailer composer: markup, recipients, attachments and input binding.
(function () {
    'use strict';

    const esc = value => window.MailerViews.esc(value);
    const t = (ctx, key, values) => window.MailerViews.t(ctx, key, values);
    let deps = {};
    const editingLocked = inst => deps.editingLocked(inst);
    const syncSendButton = inst => deps.syncSendButton(inst);

    function connect(next) { deps = next; }

    function markup(inst, options) {
        const { ctx, draft, readonly } = inst;
        const accounts = ctx.state.accounts || [];
        const providerRows = window.MailerComposeAssist.providerRows;
        const defaultProviderLabel = window.MailerComposeAssist.defaultProviderLabel;
        const composeTitle = options.replyType === 'forward' ? t(ctx, 'forward') : options.replyType ? t(ctx, 'reply') : t(ctx, 'compose');
        return `<section class="vd-mailer-compose" aria-label="${esc(composeTitle)}">
            <header class="vd-mailer-compose-head"><div><p class="vd-mailer-eyebrow">${esc(composeTitle)}</p><h2>${esc(t(ctx, 'compose_title'))}</h2></div>
                <span class="vd-mailer-save-state" data-save-state role="status" aria-live="polite">${esc(t(ctx, draft.id ? 'draft_saved' : 'draft_unsaved'))}</span></header>
            <form class="vd-mailer-compose-form" data-compose-form novalidate>
                <label class="vd-mailer-compose-row"><span>${esc(t(ctx, 'from'))}</span><select name="account_id" data-account ${inst.readonly ? 'disabled' : ''}>${accounts.map(item => `<option value="${esc(item.id)}" ${item.id === inst.accountId ? 'selected' : ''}>${esc(item.name || item.address)} · ${esc(item.address)}</option>`).join('')}</select></label>
                <div class="vd-mailer-compose-snippets"><label><span>${esc(t(ctx, 'insert_template'))}</span><select data-insert-template ${inst.readonly || inst.preserveHTML ? 'disabled' : ''}><option value="">${esc(t(ctx, 'choose_template'))}</option></select></label><label><span>${esc(t(ctx, 'insert_signature'))}</span><select data-insert-signature ${inst.readonly || inst.preserveHTML ? 'disabled' : ''}><option value="">${esc(t(ctx, 'choose_signature'))}</option></select></label></div>
                ${recipientGroup('to', t(ctx, 'to'), inst.recipients.to, ctx)}
                <div class="vd-mailer-recipient-tools"><button class="vd-mailer-text-button" type="button" data-add-copy="cc" ${inst.readonly ? 'disabled' : ''} ${draft.cc?.length ? 'hidden' : ''}>${esc(t(ctx, 'show_cc'))}</button><button class="vd-mailer-text-button" type="button" data-add-copy="bcc" ${inst.readonly ? 'disabled' : ''} ${draft.bcc?.length ? 'hidden' : ''}>${esc(t(ctx, 'show_bcc'))}</button></div>
                <div data-copy-row="cc" ${draft.cc?.length ? '' : 'hidden'}>${recipientGroup('cc', t(ctx, 'cc'), inst.recipients.cc, ctx)}</div>
                <div data-copy-row="bcc" ${draft.bcc?.length ? '' : 'hidden'}>${recipientGroup('bcc', t(ctx, 'bcc'), inst.recipients.bcc, ctx)}</div>
                <label class="vd-mailer-compose-row"><span>${esc(t(ctx, 'subject'))}</span><input name="subject" data-subject maxlength="998" value="${esc(draft.subject)}" ${inst.readonly ? 'readonly' : ''} autocomplete="off"></label>
                <div class="vd-mailer-compose-toolbar"><div class="vd-mailer-compose-toolbar-left"><button type="button" class="vd-mailer-button" data-attach ${inst.readonly ? 'disabled' : ''}>${esc(t(ctx, 'attach_file'))}</button><input type="file" data-file-input multiple hidden data-vd-picker="mailer" data-vd-picker-title="${esc(t(ctx, 'attach_file'))}" data-vd-picker-path="Documents">
                    <button type="button" class="vd-mailer-button" data-stickers-open aria-expanded="false" ${inst.readonly || inst.preserveHTML ? 'disabled' : ''}>${esc(ctx.t('stickers.title'))}</button>
                    <label class="vd-mailer-schedule"><span>${esc(t(ctx, 'send_at'))}</span><input type="datetime-local" data-send-at ${inst.readonly ? 'disabled' : ''}></label></div>
                    <button type="button" class="vd-mailer-button vd-mailer-assist-open" data-assist-open ${inst.readonly || inst.preserveHTML ? 'disabled' : ''}>${esc(t(ctx, 'assist'))}</button></div>
                <div class="vd-mailer-stickers" data-mailer-stickers hidden></div>
                <div class="vd-mailer-format-toolbar" data-format-toolbar role="toolbar" aria-label="${esc(t(ctx, 'message_body'))}" ${inst.preserveHTML ? 'hidden' : ''}>${[
                    ['bold', 'B', 'format_bold'], ['italic', 'I', 'format_italic'], ['bulleted_list', '•', 'format_bulleted_list'], ['numbered_list', '1.', 'format_numbered_list'], ['quote', '❞', 'format_quote'], ['heading', 'H2', 'format_heading']
                ].map(([format, label, key]) => `<button type="button" class="vd-mailer-format-button" data-format="${format}" aria-label="${esc(t(ctx, key))}" title="${esc(t(ctx, key))}" ${inst.readonly ? 'disabled' : ''}>${esc(label)}</button>`).join('')}</div>
                <div class="vd-mailer-compose-body" data-compose-body><div class="vd-mailer-preserved-html" data-preserved-html ${inst.preserveHTML ? '' : 'hidden'}><p>${esc(t(ctx, 'foreign_html_preserved'))}</p><iframe sandbox="" referrerpolicy="no-referrer" data-preserved-html-frame title="${esc(t(ctx, 'foreign_html_preview'))}"></iframe><button type="button" class="vd-mailer-button" data-convert-html ${inst.readonly ? 'disabled' : ''}>${esc(t(ctx, 'convert_html'))}</button></div><div data-rich-editor ${inst.preserveHTML ? 'hidden' : ''}></div><textarea data-body-fallback aria-label="${esc(t(ctx, 'message_body'))}" hidden ${inst.readonly ? 'readonly' : ''}></textarea></div>
                <p class="vd-mailer-compose-hint" data-editor-error hidden role="status"></p>
                <div class="vd-mailer-attachments" data-attachments aria-live="polite"></div>
                <div class="vd-mailer-forward-copy" data-forward-copy hidden role="status" aria-live="polite"><p data-forward-copy-status></p><div data-forward-copy-actions></div></div>
                <div class="vd-mailer-forward-copy vd-mailer-draft-conflict" data-draft-conflict hidden role="alert" aria-live="assertive"><p data-draft-conflict-message></p><div data-draft-conflict-attachments></div><div data-draft-conflict-actions><button type="button" class="vd-mailer-button vd-mailer-primary" data-resolve-draft-conflict>${esc(t(ctx, 'draft_conflict_keep'))}</button><button type="button" class="vd-mailer-button" data-reload-latest-draft>${esc(t(ctx, 'draft_conflict_reload'))}</button></div></div>
                <section class="vd-mailer-assist-panel" data-assist-panel hidden aria-label="${esc(t(ctx, 'assist'))}">
                    <div class="vd-mailer-assist-grid"><label><span>${esc(t(ctx, 'assist_action'))}</span><select data-assist-action ${inst.readonly ? 'disabled' : ''}><option value="draft">${esc(t(ctx, 'assist_draft'))}</option><option value="reply">${esc(t(ctx, 'assist_reply'))}</option><option value="rewrite">${esc(t(ctx, 'assist_rewrite'))}</option><option value="shorten">${esc(t(ctx, 'assist_shorten'))}</option><option value="tone">${esc(t(ctx, 'assist_tone'))}</option><option value="translate">${esc(t(ctx, 'assist_translate'))}</option><option value="summarize">${esc(t(ctx, 'assist_summarize'))}</option></select></label>
            <label><span>${esc(t(ctx, 'provider'))}</span><select data-assist-provider><option value="">${esc(defaultProviderLabel(ctx))}</option>${providerRows(ctx).map(provider => `<option value="${esc(provider.id)}">${esc(provider.name || provider.id)} · ${esc(provider.model || provider.type || '')}</option>`).join('')}</select></label>
                    <label data-assist-instruction-wrap><span>${esc(t(ctx, 'assist_instruction'))}</span><input data-assist-instruction maxlength="240"></label>
                    <label data-assist-language-wrap hidden><span>${esc(t(ctx, 'language'))}</span><input data-assist-language maxlength="80" autocomplete="language"></label>
                    <label class="vd-mailer-assist-context"><span>${esc(t(ctx, 'assist_context'))}</span><textarea data-assist-context rows="2" maxlength="6000"></textarea></label></div>
                    <details class="vd-mailer-assist-transfer" open><summary>${esc(t(ctx, 'assist_transfer_review'))}</summary><p>${esc(t(ctx, 'assist_transfer_note'))}</p><b>${esc(t(ctx, 'assist_body_sent'))}</b><pre data-assist-body-review></pre><b>${esc(t(ctx, 'assist_context_sent'))}</b><pre data-assist-context-review></pre><p data-assist-provider-review></p></details>
                    <div class="vd-mailer-assist-actions"><span data-assist-status role="status" aria-live="polite"></span>${window.MailerComposeAssist.micMarkup(inst)}<button type="button" class="vd-mailer-button" data-assist-cancel>${esc(t(ctx, 'cancel'))}</button><button type="button" class="vd-mailer-button vd-mailer-primary" data-assist-run>${esc(t(ctx, 'assist_preview'))}</button></div>
                    <div class="vd-mailer-assist-preview" data-assist-preview hidden><div data-assist-preview-content></div><button type="button" class="vd-mailer-button" data-assist-discard>${esc(t(ctx, 'discard'))}</button><button type="button" class="vd-mailer-button vd-mailer-primary" data-assist-apply>${esc(t(ctx, 'apply_preview'))}</button></div>
                </section>
                <footer class="vd-mailer-compose-foot"><div><button type="button" class="vd-mailer-button" data-save-now ${inst.readonly ? 'disabled' : ''}>${esc(t(ctx, 'save_draft'))}</button><button type="button" class="vd-mailer-button vd-mailer-danger" data-discard-draft ${inst.readonly || !draft.id ? 'disabled' : ''}>${esc(t(ctx, 'discard_draft'))}</button></div>
                    <button type="submit" class="vd-mailer-button vd-mailer-primary vd-mailer-send" data-send ${inst.readonly ? 'disabled' : ''}>${esc(t(ctx, 'send'))}</button></footer>
                <div class="vd-mailer-send-undo" data-send-undo hidden role="status" aria-live="polite"><span data-send-undo-copy></span><button type="button" class="vd-mailer-button" data-undo-send>${esc(t(ctx, 'undo_send'))}</button></div>
                <p class="vd-mailer-compose-status" data-compose-status role="status" aria-live="polite"></p>
            </form>
        </section>`;
    }

    function formatBytes(size) {
        const n = Number(size) || 0;
        if (n < 1024) return n + ' B';
        if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
        return (n / 1048576).toFixed(1) + ' MB';
    }

    function recipientGroup(name, label, people, ctx) {
        return `<div class="vd-mailer-recipient-row" data-recipient-row="${name}">
            <span class="vd-mailer-field-label">${esc(label)}</span>
            <div class="vd-mailer-recipient-control"><div class="vd-mailer-recipient-chips" data-chips="${name}" role="list"></div>
                <input type="email" data-recipient-input="${name}" autocomplete="off" aria-label="${esc(label)}" placeholder="${esc(t(ctx, 'recipient_placeholder'))}">
                <div class="vd-mailer-contact-suggestions" data-suggestions="${name}" role="listbox" hidden></div>
            </div>
        </div>`;
    }

    function renderRecipients(inst) {
        Object.keys(inst.recipients).forEach(field => {
            const chips = inst.host.querySelector(`[data-chips="${field}"]`);
            if (!chips) return;
            chips.innerHTML = inst.recipients[field].map((address, index) => `<span class="vd-mailer-recipient-chip" role="listitem"><span>${esc(address)}</span><button type="button" data-field="${field}" data-remove-recipient="${index}" aria-label="${esc(t(inst.ctx, 'remove_recipient', { email: address }))}" ${editingLocked(inst) ? 'disabled' : ''}>×</button></span>`).join('');
        });
    }

    function showSuggestions(inst, field) {
        const input = inst.host.querySelector(`[data-recipient-input="${field}"]`);
        const menu = inst.host.querySelector(`[data-suggestions="${field}"]`);
        const query = input.value.trim().toLowerCase();
        if (!query || query.includes('@')) { menu.hidden = true; return; }
        const matches = inst.contacts.filter(person => person.email && (String(person.name || '').toLowerCase().includes(query) || String(person.email).toLowerCase().includes(query))).slice(0, 6);
        menu.innerHTML = matches.map(person => `<button type="button" role="option" data-field="${field}" data-contact-email="${esc(person.email)}"><b>${esc(person.name || person.email)}</b><small>${esc(person.email)}</small></button>`).join('');
        menu.hidden = matches.length === 0;
    }

    function hideSuggestions(inst, field) {
        const menu = inst.host.querySelector(`[data-suggestions="${field}"]`);
        if (menu) menu.hidden = true;
    }

    function renderAttachments(inst) {
        if (inst.disposed) return;
        const root = inst.host.querySelector('[data-attachments]');
        if (!root) return;
        const attachments = inst.draft.attachments || [];
        const rows = attachments.map(item => `<div class="vd-mailer-attachment" data-attachment-id="${esc(item.id)}"><span aria-hidden="true">📎</span><span><b>${esc(item.filename || item.name)}</b><small>${formatBytes(item.size)}</small></span><button type="button" data-remove-attachment="${esc(item.id)}" aria-label="${esc(t(inst.ctx, 'remove_attachment'))}" ${editingLocked(inst) || inst.attachmentBusy ? 'disabled' : ''}>×</button></div>`).join('');
        const uploads = Array.from(inst.uploads, ([key, item]) => `<div class="vd-mailer-attachment is-uploading" data-upload-id="${esc(key)}"><span>${esc(item.name)}</span><progress max="1" value="${item.progress}" aria-label="${esc(t(inst.ctx, 'upload_progress'))}"></progress><span>${Math.round(item.progress * 100)}%</span></div>`).join('');
        const failed = Array.from(inst.failedUploads, ([key, item]) => `<div class="vd-mailer-attachment is-upload-failed" data-upload-failed="${esc(key)}" role="group" aria-label="${esc(t(inst.ctx, 'upload_failed_named', { filename: item.name }))}"><span aria-hidden="true">⚠</span><span><b>${esc(item.name)}</b><small>${esc(t(inst.ctx, 'upload_failed_block_send'))}</small></span><button type="button" data-retry-upload="${esc(key)}">${esc(t(inst.ctx, 'retry'))}</button><button type="button" data-remove-upload="${esc(key)}">${esc(t(inst.ctx, 'remove_attachment'))}</button></div>`).join('');
        root.innerHTML = rows + uploads + failed;
        syncSendButton(inst);
    }

    function paintForwardCopy(inst) {
        const panel = inst.host.querySelector('[data-forward-copy]');
        if (!panel) return;
        const pending = inst.forwardSources.filter(item => !inst.forwardCopied.has(item.attachmentId) && !inst.forwardSkipped.has(item.attachmentId));
        panel.hidden = !inst.forwardSources.length;
        const status = panel.querySelector('[data-forward-copy-status]');
        if (inst.forwardCopying) status.textContent = t(inst.ctx, 'forward_attachment_copying');
        else if (pending.length) status.textContent = t(inst.ctx, 'forward_attachment_copy_review');
        else if (inst.forwardSkipped.size) status.textContent = t(inst.ctx, 'forward_attachment_skipped');
        else status.textContent = '';
        panel.querySelector('[data-forward-copy-actions]').innerHTML = !inst.forwardCopying && pending.length
            ? pending.map(item => `<span class="vd-mailer-forward-copy-item"><button type="button" class="vd-mailer-button" data-retry-forward-attachment="${esc(item.attachmentId)}">${esc(t(inst.ctx, 'retry'))}: ${esc(item.filename || t(inst.ctx, 'attachment'))}</button><button type="button" class="vd-mailer-button" data-skip-forward-attachment="${esc(item.attachmentId)}">${esc(t(inst.ctx, 'forward_attachment_skip'))}</button></span>`).join('')
            : '';
        syncSendButton(inst);
    }

    function paintComposerRecords(inst) {
        const templates = inst.host.querySelector('[data-insert-template]');
        const signatures = inst.host.querySelector('[data-insert-signature]');
        if (!templates || !signatures) return;
        const relevant = item => !item.account_id || item.account_id === inst.accountId;
        templates.innerHTML = `<option value="">${esc(t(inst.ctx, 'choose_template'))}</option>` + (inst.templates || []).filter(relevant).map(item => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('');
        signatures.innerHTML = `<option value="">${esc(t(inst.ctx, 'choose_signature'))}</option>` + (inst.signatures || []).filter(relevant).map(item => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('');
    }

    function bindComposer(inst, { listen, validAddress, editingLocked, addRecipient, renderRecipients, changed, trackUpload }) {
        const form = inst.host.querySelector('[data-compose-form]');
        const save = form.querySelector('[data-save-now]');
        save.setAttribute('aria-keyshortcuts', 'Control+S Meta+S');
        save.title = save.textContent + ' (Ctrl / ⌘ + S)';
        listen(inst, form, 'keydown', event => {
            if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.isComposing || event.key.toLowerCase() !== 's') return;
            event.preventDefault();
            if (!editingLocked(inst) && !event.repeat) save.click();
        }, true);
        listen(inst, form, 'keydown', event => {
            const input = event.target.closest('[data-recipient-input]');
            if (!input || event.isComposing || editingLocked(inst)) return;
            const field = input.dataset.recipientInput;
            if (event.key === 'Enter' || event.key === ',' || event.key === ';') {
                event.preventDefault(); addRecipient(inst, field, input.value);
            } else if (event.key === 'Backspace' && !input.value && inst.recipients[field].length) {
                inst.recipients[field].pop(); renderRecipients(inst); changed(inst);
            } else if (event.key === 'ArrowDown') {
                const first = form.querySelector(`[data-suggestions="${field}"] button`);
                if (first) { event.preventDefault(); first.focus(); }
            }
        });
        listen(inst, form, 'paste', event => {
            const data = event.clipboardData;
            if (!data || editingLocked(inst)) return;
            const input = event.target.closest('[data-recipient-input]');
            if (input && !input.value.trim()) {
                const text = data.getData('text/plain');
                if (!/[;,\n<>]/.test(text)) return;
                const addresses = text.split(/[,;\r\n]+/).map(entry => entry.trim()).filter(Boolean)
                    .map(entry => entry.replace(/^[^<>@]*<([^<>]+)>$/, '$1'));
                // Accept the entire list or let the user edit the original input.
                if (!addresses.length || !addresses.every(validAddress)) return;
                event.preventDefault();
                addRecipient(inst, input.dataset.recipientInput, addresses);
                return;
            }
            if (!event.target.closest('[data-compose-body]') || !data.files.length ||
                data.types.includes('text/plain') || data.types.includes('text/html')) return;
            event.preventDefault();
            event.stopPropagation();
            trackUpload(inst, Array.from(data.files));
        }, true);
    }

    window.MailerComposeView = { connect, markup, paintRecipients: renderRecipients, showSuggestions, hideSuggestions, paintAttachments: renderAttachments, paintForwardCopy, paintComposerRecords, bindRecipients: bindComposer };
})();

// Mailer composer: markup, recipients, attachments, format bar, signature and the sending scene.
// Lifecycle, saving and sending stay in mailer-compose.js.
(function () {
    'use strict';

    const esc = value => window.MailerViews.esc(value);
    const t = (ctx, key, values) => window.MailerViews.t(ctx, key, values);
    const icon = (name, size = 18) => window.MailerIcons.icon(name, size);
    const CHIP_TYPE = 'application/x-aurago-mailer-recipient';
    const FILE_TYPE = 'application/x-aurago-desktop-files';

    let deps = {};
    const editingLocked = inst => deps.editingLocked(inst);
    const changed = inst => deps.changed(inst);
    const $ = (inst, selector) => inst.host.querySelector(selector);

    function connect(next) { deps = next; }

    const usableAccount = account => !account.disabled && !account.read_only && (!account.capabilities || account.capabilities.includes('send'));
    const accountName = account => account.name || account.address || account.id;
    const locale = () => document.documentElement.lang || navigator.language || 'en';

    // --- Markup -------------------------------------------------------------

    function tool(attrs, name, label) {
        return `<button type="button" class="vd-mailer-tool" ${attrs} aria-label="${esc(label)}" title="${esc(label)}">${icon(name)}</button>`;
    }

    function recipientGroup(inst, name, lead = '', tail = '') {
        const { ctx } = inst, label = t(ctx, name);
        const list = `vd-mailer-suggest-${name}-${Math.random().toString(36).slice(2, 8)}`;
        return `<div class="vd-mailer-recipient-row" data-recipient-row="${name}">
            ${lead}<span class="vd-mailer-field-label" aria-hidden="true">${esc(label)}</span>
            <div class="vd-mailer-recipient-control"><div class="vd-mailer-recipient-chips" data-chips="${name}" role="list" aria-label="${esc(label)}"></div>
                <input type="text" inputmode="email" spellcheck="false" autocapitalize="off" data-recipient-input="${name}" autocomplete="off" aria-label="${esc(label)}" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="${list}" ${inst.readonly ? 'readonly' : ''}>
                <div class="vd-mailer-contact-suggestions" id="${list}" data-suggestions="${name}" role="listbox" aria-label="${esc(t(ctx, 'compose_suggestions'))}" hidden></div>
            </div>${tail}
            <p class="vd-mailer-recipient-error" data-recipient-error="${name}" role="alert" hidden></p>
        </div>`;
    }

    function copyButtons(inst) {
        const button = field => `<button type="button" class="vd-mailer-copy-toggle" data-add-copy="${field}" aria-label="${esc(t(inst.ctx, field === 'cc' ? 'show_cc' : 'show_bcc'))}" ${inst.readonly ? 'disabled' : ''} ${inst.draft[field]?.length ? 'hidden' : ''}>${esc(t(inst.ctx, field))}</button>`;
        return `<div class="vd-mailer-recipient-tools">${button('cc')}${button('bcc')}</div>`;
    }

    const FORMATS = [['bold', 'bold', 'format_bold'], ['italic', 'italic', 'format_italic'], ['bulleted_list', 'list', 'format_bulleted_list'], ['numbered_list', 'listNumbers', 'format_numbered_list'],
        ['quote', 'quote', 'format_quote'], ['heading', 'heading', 'format_heading'], ['link', 'link', 'compose_link']];

    function markup(inst, options) {
        const { ctx, draft, readonly, inline } = inst;
        const title = options.replyType === 'forward' ? t(ctx, 'forward') : options.replyType ? t(ctx, 'reply') : t(ctx, 'compose_new_title');
        const off = readonly ? 'disabled' : '';
        const rich = readonly || inst.preserveHTML ? 'disabled' : '';
        const usable = (ctx.state.accounts || []).filter(usableAccount);
        const kind = options.replyType === 'forward' ? 'forward' : options.replyType === 'reply_all' ? 'replyAll' : 'reply';
        const lead = inline ? `<span class="vd-mailer-inline-kind" aria-hidden="true">${icon(kind)}</span>` : '';
        const inlineButtons = inline
            ? `<div class="vd-mailer-inline-tools">${tool('data-inline-detach', 'external', t(ctx, 'compose_inline_detach'))}${tool('data-inline-close', 'close', t(ctx, 'compose_inline_close'))}</div>`
            : '';
        return `<section class="vd-mailer-compose${inline ? ' is-inline' : ''}" aria-label="${esc(title)}" data-compose-root>
            <form class="vd-mailer-compose-form" data-compose-form novalidate>
                <header class="vd-mailer-compose-phonehead">
                    ${tool('data-compose-close', 'close', t(ctx, 'close'))}
                    <div class="vd-mailer-compose-phonetitle"><h2>${esc(title)}</h2><span data-phone-save></span></div>
                    <div class="vd-mailer-compose-phoneactions" data-phone-actions></div>
                </header>
                <div class="vd-mailer-compose-column">
                    <div class="vd-mailer-compose-page" data-compose-page>
                        ${recipientGroup(inst, 'to', lead, copyButtons(inst) + inlineButtons)}
                        <div data-copy-row="cc" ${draft.cc?.length ? '' : 'hidden'}>${recipientGroup(inst, 'cc')}</div>
                        <div data-copy-row="bcc" ${draft.bcc?.length ? '' : 'hidden'}>${recipientGroup(inst, 'bcc')}</div>
                        <div class="vd-mailer-compose-from" data-from-row ${usable.length > 1 ? '' : 'hidden'}><span class="vd-mailer-field-label" aria-hidden="true">${esc(t(ctx, 'from'))}</span>
                            <button type="button" class="vd-mailer-from" data-account aria-haspopup="menu" aria-expanded="false" ${off}></button></div>
                        <div class="vd-mailer-compose-subject" data-subject-row><input name="subject" data-subject maxlength="998" value="${esc(draft.subject)}" placeholder="${esc(t(ctx, 'subject'))}" aria-label="${esc(t(ctx, 'subject'))}" ${readonly ? 'readonly' : ''} autocomplete="off"></div>
                        <div class="vd-mailer-compose-ask" data-subject-ask hidden role="group" aria-label="${esc(t(ctx, 'compose_no_subject'))}"><span role="status"></span>
                            <button type="button" class="vd-mailer-button" data-send-anyway>${esc(t(ctx, 'compose_send_anyway'))}</button>
                            <button type="button" class="vd-mailer-button" data-add-subject>${esc(t(ctx, 'compose_add_subject'))}</button></div>
                        <div class="vd-mailer-forward-copy vd-mailer-draft-conflict" data-draft-conflict hidden role="alert" aria-live="assertive"><p data-draft-conflict-message></p><div data-draft-conflict-attachments></div><div data-draft-conflict-actions><button type="button" class="vd-mailer-button vd-mailer-primary" data-resolve-draft-conflict>${esc(t(ctx, 'draft_conflict_keep'))}</button><button type="button" class="vd-mailer-button" data-reload-latest-draft>${esc(t(ctx, 'draft_conflict_reload'))}</button></div></div>
                        <div class="vd-mailer-forward-copy" data-forward-copy hidden role="status" aria-live="polite"><p data-forward-copy-status></p><div data-forward-copy-actions></div></div>
                        <div class="vd-mailer-compose-body" data-compose-body data-placeholder="${esc(t(ctx, 'compose_body_placeholder'))}">
                            <div class="vd-mailer-preserved-html" data-preserved-html ${inst.preserveHTML ? '' : 'hidden'}><p>${esc(t(ctx, 'foreign_html_preserved'))}</p><iframe sandbox="" referrerpolicy="no-referrer" data-preserved-html-frame title="${esc(t(ctx, 'foreign_html_preview'))}"></iframe><button type="button" class="vd-mailer-button" data-convert-html ${off}>${esc(t(ctx, 'convert_html'))}</button></div>
                            <div data-rich-editor ${inst.preserveHTML ? 'hidden' : ''}></div>
                            <textarea data-body-fallback aria-label="${esc(t(ctx, 'message_body'))}" hidden ${readonly ? 'readonly' : ''}></textarea></div>
                        <p class="vd-mailer-compose-hint" data-editor-error hidden role="status"></p>
                    </div>
                    <div class="vd-mailer-compose-bottom">
                        <div class="vd-mailer-compose-files" data-attachments aria-live="polite"></div>
                        <p class="vd-mailer-compose-status" data-compose-status role="status" aria-live="polite"></p>
                        <div class="vd-mailer-nudge" data-nudge hidden role="alert">${icon('attach')}<span></span>
                            <button type="button" class="vd-mailer-button" data-nudge-file>${esc(t(ctx, 'compose_choose_file'))}</button>
                            ${tool('data-nudge-close', 'close', t(ctx, 'compose_dismiss'))}</div>
                        <div class="vd-mailer-schedule-chip" data-schedule-chip hidden>${icon('clock', 16)}<span></span>${tool('data-schedule-clear', 'close', t(ctx, 'compose_schedule_remove'))}</div>
                        <div class="vd-mailer-discard" data-discard-host></div>
                        <div class="vd-mailer-stickers" data-mailer-stickers hidden></div>
                        <div class="vd-mailer-format-bar" data-format-toolbar role="toolbar" aria-label="${esc(t(ctx, 'compose_format'))}" hidden>${FORMATS.map(([format, name, key]) =>
                            `<button type="button" class="vd-mailer-tool" data-format="${format}" aria-label="${esc(t(ctx, key))}" title="${esc(t(ctx, key))}" aria-pressed="false" tabindex="-1" ${off}>${icon(name, 17)}</button>`).join('')}
                            <button type="button" class="vd-mailer-tool is-spark" data-format-assist aria-label="${esc(t(ctx, 'assist'))}" title="${esc(t(ctx, 'assist'))}" tabindex="-1" ${off}>${icon('sparkle', 17)}</button></div>
                        <footer class="vd-mailer-compose-foot" data-compose-foot>
                            <div class="vd-mailer-send-split" data-send-split>
                                <button type="submit" class="vd-mailer-send" data-send aria-keyshortcuts="Control+Enter Meta+Enter" title="${esc(t(ctx, 'send'))} (Ctrl+Enter)" ${off}>${icon('sent', 17)}<span data-send-label>${esc(t(ctx, 'send'))}</span></button>
                                <button type="button" class="vd-mailer-send-more" data-send-menu aria-haspopup="menu" aria-expanded="false" aria-label="${esc(t(ctx, 'compose_schedule_menu'))}" title="${esc(t(ctx, 'compose_schedule_menu'))}" ${off}>${icon('chevronDown', 15)}</button>
                            </div>
                            <span class="vd-mailer-attach-slot" data-attach-slot>${tool(`data-attach ${off}`, 'attach', t(ctx, 'attach_file'))}</span>
                            ${tool(`data-attach-image ${off}`, 'image', t(ctx, 'compose_image'))}
                            ${tool(`data-stickers-open aria-expanded="false" ${rich}`, 'sticker', ctx.t('stickers.title'))}
                            ${tool(`data-format-dock aria-pressed="false" ${rich}`, 'format', t(ctx, 'compose_format'))}
                            <span class="vd-mailer-tool-gap" aria-hidden="true"></span>
                            ${tool(`data-insert-template aria-haspopup="menu" ${rich}`, 'template', t(ctx, 'insert_template'))}
                            ${tool(`data-insert-signature aria-haspopup="menu" ${rich}`, 'signature', t(ctx, 'insert_signature'))}
                            <span class="vd-mailer-tool-gap is-second" aria-hidden="true"></span>
                            ${tool(`data-assist-open aria-expanded="false" ${rich}`, 'sparkle', t(ctx, 'assist'))}
                            ${window.MailerComposeAssist.bodyMicMarkup(inst)}
                            ${tool('data-compose-more aria-haspopup="menu"', 'more', t(ctx, 'compose_more'))}
                            <span class="vd-mailer-foot-space"></span>
                            <span class="vd-mailer-save-slot" data-save-slot><button type="button" class="vd-mailer-save-button" data-save-now aria-keyshortcuts="Control+S Meta+S" title="${esc(t(ctx, 'save_draft'))} (Ctrl+S)" ${off}><span data-save-mark aria-hidden="true"></span><span class="vd-mailer-save-state" data-save-state role="status" aria-live="polite"></span></button></span>
                            ${tool(`data-discard-draft ${readonly || !draft.id ? 'disabled' : ''}`, 'trash', t(ctx, 'discard_draft'))}
                        </footer>
                        <input type="file" data-file-input multiple hidden data-vd-picker="mailer" data-vd-picker-title="${esc(t(ctx, 'attach_file'))}" data-vd-picker-path="Documents">
                        <input type="file" data-image-input accept="image/*" multiple hidden data-vd-picker="mailer" data-vd-picker-title="${esc(t(ctx, 'compose_image'))}" data-vd-picker-path="Pictures">
                        <textarea class="vd-mailer-sr" data-dictation-sink tabindex="-1" aria-hidden="true"></textarea>
                    </div>
                </div>
                ${window.MailerComposeAssist.markup(inst)}
            </form>
            <div class="vd-mailer-compose-scene" data-send-scene hidden></div>
            <div class="vd-mailer-drop" data-drop-overlay aria-hidden="true" hidden><div>${icon('attach', 30)}<b>${esc(t(ctx, 'compose_drop'))}</b></div></div>
        </section>`;
    }

    function paintAccount(inst) {
        const button = $(inst, '[data-account]');
        if (!button) return;
        const account = (inst.ctx.state.accounts || []).find(item => item.id === inst.accountId);
        const name = account ? accountName(account) : inst.accountId;
        const address = account?.address && account.address !== name ? account.address : '';
        button.innerHTML = `<i style="--account:${window.MailerViews.accountColour(inst.accountId)}" aria-hidden="true"></i><b>${esc(name)}</b><small>${esc(address)}</small>${icon('chevronDown', 15)}`;
        button.setAttribute('aria-label', `${t(inst.ctx, 'from')}: ${name}${address ? ' ' + address : ''}`);
    }

    // --- Recipients ---------------------------------------------------------

    const bare = value => {
        const text = String(value || '').trim();
        return text.match(/^[^<>]*<\s*([^<>]+?)\s*>$/)?.[1] || text;
    };

    function personFor(inst, address) {
        const email = bare(address);
        const contact = inst.contacts.find(person => String(person.email || '').toLowerCase() === email.toLowerCase());
        const written = window.MailerViews.parseSender(address);
        const name = String(contact?.name || (written.address ? window.MailerViews.displayName(address) : ''));
        return { email, name: name && name !== email ? name : '' };
    }

    function chipHTML(inst, field, address, index) {
        const bad = !deps.validAddress(bare(address));
        const person = personFor(inst, address);
        const label = person.name || person.email;
        const locked = editingLocked(inst);
        const face = bad ? `<span class="vd-mailer-chip-warn" aria-hidden="true">${icon('warning', 14)}</span>` : window.MailerViews.avatar(label, {});
        return `<span class="vd-mailer-chip vd-mailer-recipient-chip${bad ? ' is-bad' : ''}" role="listitem" tabindex="-1" draggable="${locked ? 'false' : 'true'}" data-chip="${index}" data-chip-field="${field}" title="${esc(bad ? t(inst.ctx, 'compose_bad_address') : person.email)}">`
            + `<span class="vd-mailer-chip-face">${face}<button type="button" tabindex="-1" data-field="${field}" data-remove-recipient="${index}" aria-label="${esc(t(inst.ctx, 'remove_recipient') + ' ' + person.email)}" ${locked ? 'disabled' : ''}>${icon('close', 13)}</button></span>`
            + `<span class="vd-mailer-chip-name">${esc(label)}</span>`
            + (person.name ? `<span class="vd-mailer-sr"> ${esc(person.email)}</span>` : '') + '</span>';
    }

    function paintRecipients(inst) {
        for (const field of Object.keys(inst.recipients)) {
            const chips = $(inst, `[data-chips="${field}"]`);
            if (!chips) continue;
            const focused = chips.contains(document.activeElement) ? Number(document.activeElement.closest('[data-chip]')?.dataset.chip) : null;
            chips.innerHTML = inst.recipients[field].map((address, index) => chipHTML(inst, field, address, index)).join('');
            if (focused !== null) (chips.children[Math.min(focused, chips.children.length - 1)] || $(inst, `[data-recipient-input="${field}"]`)).focus({ preventScroll: true });
            const error = $(inst, `[data-recipient-error="${field}"]`);
            const bad = inst.recipients[field].filter(address => !deps.validAddress(bare(address)));
            error.hidden = !bad.length;
            error.textContent = bad.length ? `${t(inst.ctx, 'compose_bad_address')}: ${bad.join(', ')}` : '';
        }
    }

    function showSuggestions(inst, field) {
        const input = $(inst, `[data-recipient-input="${field}"]`);
        const menu = $(inst, `[data-suggestions="${field}"]`);
        const query = input.value.trim().toLowerCase();
        const taken = new Set([].concat(...Object.values(inst.recipients)).map(address => bare(address).toLowerCase()));
        const matches = query ? inst.contacts.filter(person => person.email && !taken.has(String(person.email).toLowerCase())
            && (String(person.name || '').toLowerCase().includes(query) || String(person.email).toLowerCase().includes(query))).slice(0, 6) : [];
        if (!matches.length) { hideSuggestions(inst, field); return; }
        menu.innerHTML = matches.map((person, index) => `<button type="button" role="option" tabindex="-1" id="${menu.id}-${index}" aria-selected="false" data-field="${field}" data-contact-email="${esc(person.email)}">${window.MailerViews.avatar(person.name || person.email, {})}<span><b>${esc(person.name || person.email)}</b><small>${esc(person.email)}</small></span></button>`).join('');
        menu.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        // A finished address of its own must not be replaced by a longer contact that merely contains it.
        const exact = matches.findIndex(person => String(person.email).toLowerCase() === query);
        highlight(inst, field, exact >= 0 ? exact : deps.validAddress(query) ? -1 : 0);
    }

    function highlight(inst, field, index) {
        const input = $(inst, `[data-recipient-input="${field}"]`);
        const options = [...$(inst, `[data-suggestions="${field}"]`).children];
        options.forEach((option, at) => option.setAttribute('aria-selected', String(at === index)));
        if (options[index]) { input.setAttribute('aria-activedescendant', options[index].id); options[index].scrollIntoView({ block: 'nearest' }); }
        else input.removeAttribute('aria-activedescendant');
    }

    function hideSuggestions(inst, field) {
        const menu = $(inst, `[data-suggestions="${field}"]`);
        if (!menu) return;
        menu.hidden = true;
        menu.innerHTML = '';
        const input = $(inst, `[data-recipient-input="${field}"]`);
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
    }

    function removeRecipient(inst, field, index) {
        if (editingLocked(inst)) return;
        inst.recipients[field].splice(index, 1);
        paintRecipients(inst);
        changed(inst);
    }

    function editChip(inst, field, index) {
        if (editingLocked(inst)) return;
        const input = $(inst, `[data-recipient-input="${field}"]`);
        const address = inst.recipients[field][index];
        if (!address) return;
        if (input.value.trim()) deps.addRecipient(inst, field, input.value, false);
        inst.recipients[field].splice(inst.recipients[field].indexOf(address), 1);
        paintRecipients(inst);
        input.value = bare(address);
        input.focus();
        input.select();
        changed(inst);
    }

    function moveChip(inst, from, index, to) {
        if (editingLocked(inst) || from === to || !inst.recipients[from] || !inst.recipients[to]) return;
        const [address] = inst.recipients[from].splice(index, 1);
        if (address === undefined) return;
        if (!inst.recipients[to].some(other => bare(other).toLowerCase() === bare(address).toLowerCase())) inst.recipients[to].push(address);
        showCopy(inst, to);
        paintRecipients(inst);
        changed(inst);
    }

    function showCopy(inst, field) {
        if (field === 'to') return;
        $(inst, `[data-copy-row="${field}"]`).hidden = false;
        $(inst, `[data-add-copy="${field}"]`).hidden = true;
    }

    function tidyCopyRows(inst) {
        for (const field of ['cc', 'bcc']) {
            const row = $(inst, `[data-copy-row="${field}"]`);
            if (inst.recipients[field].length || row.contains(document.activeElement) || row.querySelector('input').value) continue;
            row.hidden = true;
            $(inst, `[data-add-copy="${field}"]`).hidden = false;
        }
    }

    function chipKey(inst, event, chip) {
        const field = chip.dataset.chipField, index = Number(chip.dataset.chip);
        const input = $(inst, `[data-recipient-input="${field}"]`);
        const fields = ['to', 'cc', 'bcc'];
        const sibling = step => chip.parentElement.children[index + step];
        if ((event.ctrlKey || event.metaKey) && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
            const to = fields[fields.indexOf(field) + (event.key === 'ArrowDown' ? 1 : -1)];
            if (to) { moveChip(inst, field, index, to); $(inst, `[data-chips="${to}"]`).lastElementChild?.focus(); }
        } else if (event.key === 'ArrowLeft') sibling(-1)?.focus();
        else if (event.key === 'ArrowRight') (sibling(1) || input).focus();
        else if (event.key === 'Delete' || event.key === 'Backspace') {
            removeRecipient(inst, field, index);
            const chips = $(inst, `[data-chips="${field}"]`);
            (chips.children[Math.min(index, chips.children.length - 1)] || input).focus();
        } else if (event.key === 'Enter' || event.key === 'F2') editChip(inst, field, index);
        else return;
        event.preventDefault();
        event.stopPropagation();
    }

    function recipientKey(inst, event, input) {
        const field = input.dataset.recipientInput;
        const menu = $(inst, `[data-suggestions="${field}"]`);
        const options = menu.hidden ? [] : [...menu.children];
        const at = options.findIndex(option => option.getAttribute('aria-selected') === 'true');
        const accept = () => deps.addRecipient(inst, field, options[at].dataset.contactEmail);
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (!options.length) return;
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            highlight(inst, field, at < 0 ? (step > 0 ? 0 : options.length - 1) : (at + step + options.length) % options.length);
        } else if (event.key === 'Escape' && options.length) {
            event.preventDefault(); event.stopPropagation(); hideSuggestions(inst, field);
        } else if (event.key === 'Enter' && !(event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            if (at >= 0) accept(); else deps.addRecipient(inst, field, input.value);
        } else if (event.key === ',' || event.key === ';') {
            event.preventDefault(); deps.addRecipient(inst, field, input.value);
        } else if (event.key === 'Tab' && !event.shiftKey && input.value.trim()) {
            if (at >= 0) { event.preventDefault(); accept(); }
        } else if (event.key === 'Backspace' && !input.value && inst.recipients[field].length) {
            inst.recipients[field].pop(); paintRecipients(inst); changed(inst);
        } else if (event.key === 'ArrowLeft' && !input.selectionStart && !input.selectionEnd) {
            $(inst, `[data-chips="${field}"]`).lastElementChild?.focus();
        }
    }

    function bindRecipients(inst) {
        const { listen, validAddress } = deps;
        const form = $(inst, '[data-compose-form]');
        listen(inst, form, 'keydown', event => {
            if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.isComposing || event.key.toLowerCase() !== 's') return;
            event.preventDefault();
            event.stopPropagation();
            if (!editingLocked(inst) && !event.repeat) $(inst, '[data-save-now]').click();
        }, true);
        listen(inst, form, 'keydown', event => {
            if (event.isComposing || editingLocked(inst)) return;
            const input = event.target.closest('[data-recipient-input]');
            if (input) { recipientKey(inst, event, input); return; }
            const chip = event.target.closest('[data-chip]');
            if (chip && event.target === chip) chipKey(inst, event, chip);
        });
        listen(inst, form, 'focusout', event => {
            const row = event.target.closest('[data-recipient-row]');
            if (!row || row.contains(event.relatedTarget)) return;
            const input = row.querySelector('input');
            hideSuggestions(inst, input.dataset.recipientInput);
            // What was typed becomes a chip when the field is left, so it is saved with the draft.
            if (input.value.trim() && !editingLocked(inst)) deps.addRecipient(inst, input.dataset.recipientInput, input.value, false);
        });
        listen(inst, form, 'pointerdown', event => {
            if (event.target.closest('[data-suggestions]')) event.preventDefault();
        });
        listen(inst, form, 'click', event => {
            if (event.target.matches('.vd-mailer-recipient-control, [data-chips]')) event.target.closest('.vd-mailer-recipient-control').querySelector('input').focus();
        });
        listen(inst, form, 'dblclick', event => {
            const chip = event.target.closest('[data-chip]');
            if (chip && !event.target.closest('button')) editChip(inst, chip.dataset.chipField, Number(chip.dataset.chip));
        });
        listen(inst, form, 'dragstart', event => {
            const chip = event.target.closest?.('[data-chip]');
            if (!chip || editingLocked(inst)) return;
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(CHIP_TYPE, JSON.stringify([chip.dataset.chipField, Number(chip.dataset.chip)]));
            // Changing the layout inside dragstart would cancel the drag.
            setTimeout(() => { if (!inst.disposed) { showCopy(inst, 'cc'); showCopy(inst, 'bcc'); form.classList.add('is-moving-chip'); } });
        });
        const rowOf = event => event.dataTransfer?.types?.includes(CHIP_TYPE) ? event.target.closest('[data-recipient-row]') : null;
        const unmark = () => form.querySelectorAll('.vd-mailer-recipient-row.is-target').forEach(row => row.classList.remove('is-target'));
        listen(inst, form, 'dragover', event => {
            const row = rowOf(event);
            unmark();
            if (row) { event.preventDefault(); row.classList.add('is-target'); }
        });
        listen(inst, form, 'drop', event => {
            const row = rowOf(event);
            if (!row) return;
            event.preventDefault();
            let data;
            try { data = JSON.parse(event.dataTransfer.getData(CHIP_TYPE)); } catch (_) { return; }
            moveChip(inst, data[0], data[1], row.dataset.recipientRow);
        });
        listen(inst, form, 'dragend', () => { form.classList.remove('is-moving-chip'); unmark(); tidyCopyRows(inst); });
        listen(inst, form, 'paste', event => {
            const data = event.clipboardData;
            if (!data || editingLocked(inst)) return;
            const input = event.target.closest('[data-recipient-input]');
            if (input && !input.value.trim()) {
                const text = data.getData('text/plain');
                if (!/[;,\n<>]/.test(text)) return;
                const addresses = text.split(/[,;\r\n]+/).map(entry => entry.trim()).filter(Boolean).map(bare);
                // Accept the entire list or let the user edit the original input.
                if (!addresses.length || !addresses.every(validAddress)) return;
                event.preventDefault();
                deps.addRecipient(inst, input.dataset.recipientInput, addresses);
                return;
            }
            if (!event.target.closest('[data-compose-body]') || !data.files.length ||
                data.types.includes('text/plain') || data.types.includes('text/html')) return;
            event.preventDefault();
            event.stopPropagation();
            deps.trackUpload(inst, Array.from(data.files));
        }, true);
    }

    // --- Attachments --------------------------------------------------------

    function fileCard({ key, name, note, type, attrs, state, actions, preview }) {
        const kind = window.MailerViews.fileKind(name, type);
        const art = preview ? `<img src="${esc(preview)}" alt="">` : `<span>${esc(kind.label)}</span>`;
        return `<div class="vd-mailer-file${state ? ' ' + state : ''}" ${attrs} data-file-key="${esc(key)}">
            <span class="vd-mailer-file-art" style="--kind:${kind.colour}" aria-hidden="true">${art}</span>
            <span class="vd-mailer-file-text"><b title="${esc(name)}">${esc(name)}</b><small>${esc(note)}</small></span>${actions}</div>`;
    }

    const RING = '<svg class="vd-mailer-file-ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9" pathLength="1"/></svg>';

    function removeTool(attrs, label, name) {
        return `<button type="button" class="vd-mailer-tool" ${attrs} aria-label="${esc(label + ' ' + name)}" title="${esc(label)}">${icon('close', 16)}</button>`;
    }

    function paintAttachments(inst) {
        if (inst.disposed) return;
        const root = $(inst, '[data-attachments]');
        if (!root) return;
        const bytes = window.MailerViews.formatBytes;
        const locked = editingLocked(inst) || inst.attachmentBusy;
        const remove = t(inst.ctx, 'remove_attachment');
        const rows = (inst.draft.attachments || []).map(item => {
            const name = item.filename || item.name;
            return fileCard({
                key: item.id, name, note: bytes(item.size), type: item.content_type, attrs: `data-attachment-id="${esc(item.id)}"`, preview: inst.previews.get(name + '/' + item.size),
                actions: removeTool(`data-remove-attachment="${esc(item.id)}" ${locked ? 'disabled' : ''}`, remove, name)
            });
        }).join('');
        const uploads = Array.from(inst.uploads, ([key, item]) => fileCard({
            key, name: item.name, note: `${Math.round(item.progress * 100)} %`, attrs: `data-upload-id="${esc(key)}"`, state: 'is-uploading',
            actions: `<span class="vd-mailer-file-progress" role="progressbar" aria-label="${esc(t(inst.ctx, 'upload_progress') + ' ' + item.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(item.progress * 100)}">${RING}</span>`
        })).join('');
        const failed = Array.from(inst.failedUploads, ([key, item]) => fileCard({
            key, name: item.name, note: t(inst.ctx, 'upload_failed_block_send'), state: 'is-failed',
            attrs: `data-upload-failed="${esc(key)}" role="group" aria-label="${esc(t(inst.ctx, 'upload_failed_named', { filename: item.name }))}"`,
            actions: `<button type="button" class="vd-mailer-button" data-retry-upload="${esc(key)}">${esc(t(inst.ctx, 'retry'))}</button>` + removeTool(`data-remove-upload="${esc(key)}"`, remove, item.name)
        })).join('');
        const html = rows + uploads + failed;
        if (html !== inst.attachmentHTML) {
            const held = root.contains(document.activeElement) ? document.activeElement : null;
            const attribute = held && [...held.attributes].find(item => item.name.startsWith('data-'));
            root.innerHTML = inst.attachmentHTML = html;
            if (attribute) (root.querySelector(`[${attribute.name}="${window.MailerViews.cssEscape(attribute.value)}"]`) || $(inst, '[data-attach]'))?.focus({ preventScroll: true });
            inst.uploads.forEach((_, key) => paintProgress(inst, key));
        }
        deps.syncSendButton(inst);
    }

    // Only the ring moves while a file travels, so focus and the other cards stay as they are.
    function paintProgress(inst, key) {
        const item = inst.uploads.get(key);
        const card = item && $(inst, `[data-upload-id="${window.MailerViews.cssEscape(key)}"]`);
        if (!card) return;
        const percent = Math.round(item.progress * 100);
        card.querySelector('small').textContent = percent + ' %';
        card.querySelector('[role="progressbar"]').setAttribute('aria-valuenow', String(percent));
        card.querySelectorAll('circle')[1].style.strokeDashoffset = String(1 - item.progress);
    }

    function paintForwardCopy(inst) {
        const panel = $(inst, '[data-forward-copy]');
        if (!panel) return;
        const pending = inst.forwardSources.filter(item => !inst.forwardCopied.has(item.attachmentId) && !inst.forwardSkipped.has(item.attachmentId));
        const status = panel.querySelector('[data-forward-copy-status]');
        if (inst.forwardCopying) status.textContent = t(inst.ctx, 'forward_attachment_copying');
        else if (pending.length) status.textContent = t(inst.ctx, 'forward_attachment_copy_review');
        else if (inst.forwardSkipped.size) status.textContent = t(inst.ctx, 'forward_attachment_skipped');
        else status.textContent = '';
        panel.hidden = !status.textContent;
        panel.querySelector('[data-forward-copy-actions]').innerHTML = !inst.forwardCopying && pending.length
            ? pending.map(item => `<span class="vd-mailer-forward-copy-item"><button type="button" class="vd-mailer-button" data-retry-forward-attachment="${esc(item.attachmentId)}">${esc(t(inst.ctx, 'retry'))}: ${esc(item.filename || t(inst.ctx, 'attachment'))}</button><button type="button" class="vd-mailer-button" data-skip-forward-attachment="${esc(item.attachmentId)}">${esc(t(inst.ctx, 'forward_attachment_skip'))}</button></span>`).join('')
            : '';
        deps.syncSendButton(inst);
    }

    // --- Time words ---------------------------------------------------------

    function whenText(inst, value) {
        const date = new Date(value), now = new Date();
        const zone = inst.ctx.state?.timezone || undefined;
        const format = (shape, moment) => window.MailerViews.formatter(locale(), Object.assign({ timeZone: zone }, shape)).format(moment);
        const key = moment => format({ year: 'numeric', month: '2-digit', day: '2-digit' }, moment);
        const time = format({ hour: '2-digit', minute: '2-digit' }, date);
        if (key(date) === key(now)) return t(inst.ctx, 'compose_today', { time });
        if (key(date) === key(new Date(now.getTime() + 86400000))) return t(inst.ctx, 'compose_tomorrow', { time });
        const day = date - now < 6 * 86400000 ? format({ weekday: 'short' }, date).replace(/\.$/, '') : format({ day: 'numeric', month: 'short' }, date);
        return `${day} ${time}`;
    }

    function paintSchedule(inst) {
        const chip = $(inst, '[data-schedule-chip]');
        if (!chip) return;
        const when = inst.sendAt ? whenText(inst, inst.sendAt) : '';
        chip.hidden = !inst.sendAt;
        chip.querySelector('span').textContent = inst.sendAt ? t(inst.ctx, 'compose_scheduled_chip', { time: when }) : '';
        const label = inst.sendAt ? t(inst.ctx, 'compose_scheduled_button', { time: when }) : t(inst.ctx, 'send');
        // "morgen 08:00 senden" starts the button, so it starts with a capital.
        $(inst, '[data-send-label]').textContent = label.charAt(0).toLocaleUpperCase(locale()) + label.slice(1);
    }

    // --- Signature ----------------------------------------------------------

    function accountSignature(inst, accountId) {
        const id = inst.ctx.state?.account_settings?.[accountId]?.signature_id;
        const list = inst.signatures || inst.ctx.state?.signatures || [];
        return id ? list.find(item => String(item.id) === String(id)) || null : null;
    }

    // A single line break in a signature is meant; markdown would join the lines.
    const keepLines = text => String(text || '').replace(/\r/g, '').trim().split(/\n{2,}/).map(part => part.replace(/\n/g, '\\\n')).join('\n\n');
    const signatureText = signature => '--\\\n' + keepLines(signature?.text);

    function parsedNodes(inst, markdown) {
        const nodes = [];
        inst.editor.editor.action(ctx => ctx.get(inst.editorLib.parserCtx)(markdown)).content.forEach(node => nodes.push(node));
        return window.MailerComposeLines.explodeNodes(nodes, false);
    }

    // Where the untouched signature of this window stands, or null.
    function findSignature(doc, nodes) {
        if (!nodes?.length) return null;
        let position = 0;
        for (let start = 0; start + nodes.length <= doc.childCount; start++) {
            if (nodes.every((node, at) => doc.child(start + at).eq(node))) {
                let end = position;
                for (let at = 0; at < nodes.length; at++) end += doc.child(start + at).nodeSize;
                return { from: position, to: end };
            }
            position += doc.child(start).nodeSize;
        }
        return null;
    }

    // A new mail, reply or forward starts with the signature of the account; the caret stays above it.
    function startSignature(inst, reply) {
        const signature = accountSignature(inst, inst.accountId);
        if (!signature?.text?.trim()) return;
        if (!inst.editorView) {
            const field = $(inst, '[data-body-fallback]');
            const rest = field.value.trim();
            const own = window.MailerComposeLines.fromSource(signatureText(signature));
            field.value = (reply ? ['', own, rest] : [rest, own]).join('\n\n');
            return;
        }
        const view = inst.editorView, { state } = view;
        const nodes = parsedNodes(inst, signatureText(signature));
        const blank = state.schema.nodes.paragraph.create();
        const empty = !state.doc.textContent.trim() && state.doc.childCount <= 1;
        const tr = empty ? state.tr.replaceWith(0, state.doc.content.size, [blank, blank, ...nodes])
            : reply ? state.tr.insert(0, [blank, blank, ...nodes, blank]) : state.tr.insert(state.doc.content.size, [blank, ...nodes]);
        tr.setSelection(inst.editorLib.TextSelection.create(tr.doc, 1)).setMeta('addToHistory', false);
        inst.silent = true;
        view.dispatch(tr);
        inst.silent = false;
        inst.signatureNodes = nodes;
    }

    // Changing the sender swaps the signature only while it is untouched.
    function swapSignature(inst) {
        if (!inst.editorView || inst.preserveHTML) return;
        const view = inst.editorView;
        const at = findSignature(view.state.doc, inst.signatureNodes);
        if (!at) return;
        const signature = accountSignature(inst, inst.accountId);
        const nodes = signature?.text?.trim() ? parsedNodes(inst, signatureText(signature)) : [];
        view.dispatch(view.state.tr.replaceWith(at.from, at.to, nodes));
        inst.signatureNodes = nodes.length ? nodes : null;
    }

    // --- Format bar ---------------------------------------------------------

    function ancestor(state, type) {
        const { $from } = state.selection;
        for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type === type) return { node: $from.node(depth), pos: $from.before(depth) };
        return null;
    }

    function markActive(state, type) {
        if (!type) return false;
        const { from, to, empty, $from } = state.selection;
        return empty ? !!type.isInSet(state.storedMarks || $from.marks()) : state.doc.rangeHasMark(from, to, type);
    }

    const markType = (marks, format) => format === 'bold' ? marks.strong : format === 'italic' ? marks.emphasis || marks.em : marks.link;
    const NODE_OF = { bulleted_list: 'bullet_list', numbered_list: 'ordered_list', quote: 'blockquote', heading: 'heading' };

    function isActive(state, format) {
        if (!NODE_OF[format]) return markActive(state, markType(state.schema.marks, format));
        const type = state.schema.nodes[NODE_OF[format]];
        return !!(type && ancestor(state, type));
    }

    function applyFormat(inst, format) {
        if (editingLocked(inst) || inst.preserveHTML || !inst.editorView || !inst.editorLib) return;
        if (format === 'link') { linkDialog(inst); return; }
        const view = inst.editorView, lib = inst.editorLib, { state } = view, { nodes } = state.schema;
        let command = null;
        if (format === 'bold' || format === 'italic') {
            const mark = markType(state.schema.marks, format);
            if (mark) command = lib.toggleMark(mark);
        } else if (format === 'heading') {
            if (nodes.heading) command = isActive(state, format) ? lib.setBlockType(nodes.paragraph) : lib.setBlockType(nodes.heading, { level: 2 });
        } else if (format === 'quote') {
            if (nodes.blockquote) command = isActive(state, format) ? lib.lift : lib.wrapIn(nodes.blockquote);
        } else {
            const list = nodes[NODE_OF[format]];
            const other = nodes[format === 'bulleted_list' ? 'ordered_list' : 'bullet_list'];
            const inOther = other && ancestor(state, other);
            if (list && isActive(state, format)) command = lib.liftListItem(nodes.list_item);
            else if (list && inOther) command = (current, dispatch) => { dispatch(current.tr.setNodeMarkup(inOther.pos, list)); return true; };
            else if (list) command = lib.wrapInList(list);
        }
        if (typeof command === 'function' && command(view.state, view.dispatch)) view.focus();
    }

    function linkDialog(inst) {
        const view = inst.editorView;
        const type = view?.state.schema.marks.link;
        if (!type || editingLocked(inst)) return;
        let { from, to } = view.state.selection;
        const existing = type.isInSet(view.state.selection.$from.marks()) || null;
        const bar = $(inst, '[data-format-toolbar]');
        const handle = inst.layer.open(bar.hidden ? $(inst, '[data-format-dock]') : $(inst, '[data-format="link"]'), {
            label: t(inst.ctx, 'compose_link'), placement: 'top-start', className: 'vd-mailer-linkbox',
            html: `<label><span>${esc(t(inst.ctx, 'compose_link_url'))}</span><input type="text" inputmode="url" spellcheck="false" data-link-url placeholder="https://" value="${esc(existing?.attrs.href || '')}"></label>
                <p role="alert" hidden>${esc(t(inst.ctx, 'compose_link_invalid'))}</p>
                <div>${existing ? `<button type="button" class="vd-mailer-button" data-link-remove>${esc(t(inst.ctx, 'compose_link_remove'))}</button>` : ''}<button type="button" class="vd-mailer-button vd-mailer-primary" data-link-apply>${esc(t(inst.ctx, 'compose_link_apply'))}</button></div>`,
            focus: '[data-link-url]'
        });
        const input = handle.node.querySelector('[data-link-url]');
        if (!input) return;
        const finish = tr => { handle.close(); view.dispatch(tr); view.focus(); };
        const apply = () => {
            let href = input.value.trim();
            if (href && !/^[a-z][a-z0-9+.-]*:/i.test(href)) href = (/^[^/\s]+@[^/\s]+$/.test(href) ? 'mailto:' : 'https://') + href;
            if (!/^(?:https?:\/\/[^\s/]|mailto:[^\s@]+@)/i.test(href)) { handle.node.querySelector('[role="alert"]').hidden = false; input.focus(); return; }
            const mark = type.create({ href });
            if (from === to) finish(view.state.tr.replaceWith(from, to, view.state.schema.text(href.replace(/^mailto:/i, ''), [mark])));
            else finish(view.state.tr.removeMark(from, to, type).addMark(from, to, mark));
        };
        handle.node.querySelector('[data-link-apply]').addEventListener('click', apply);
        handle.node.querySelector('[data-link-remove]')?.addEventListener('click', () => {
            if (from === to) { const $pos = view.state.doc.resolve(from); from = $pos.start(); to = $pos.end(); }
            finish(view.state.tr.removeMark(from, to, type));
        });
        input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); apply(); } });
    }

    // One bar, two places: it floats over marked text, and "Aa" docks it above the bottom bar.
    function createFormatBar(inst) {
        const bar = $(inst, '[data-format-toolbar]');
        const dockButton = $(inst, '[data-format-dock]');
        const root = $(inst, '[data-compose-root]');
        let docked = false, dragging = false, available = !inst.preserveHTML;
        const buttons = () => [...bar.querySelectorAll('button:not([disabled])')];

        function sync() {
            if (inst.disposed) return;
            const view = inst.editorView;
            const usable = available && !!view && !editingLocked(inst);
            const selection = usable ? view.state.selection : null;
            const floating = !docked && usable && !dragging && !selection.empty && !!view.state.doc.textBetween(selection.from, selection.to, ' ').trim()
                && (view.hasFocus() || bar.contains(document.activeElement));
            bar.hidden = !(usable && (docked || floating));
            bar.classList.toggle('is-floating', floating);
            dockButton.setAttribute('aria-pressed', String(docked));
            if (bar.hidden) return;
            for (const button of bar.querySelectorAll('[data-format]')) button.setAttribute('aria-pressed', String(isActive(view.state, button.dataset.format)));
            const items = buttons();
            if (!items.some(button => button.tabIndex === 0) && items[0]) items[0].tabIndex = 0;
            if (floating) position();
            else bar.style.left = bar.style.top = '';
        }

        function position() {
            const view = inst.editorView, { from, to } = view.state.selection;
            const bounds = root.getBoundingClientRect();
            const scale = root.offsetWidth ? bounds.width / root.offsetWidth : 1;
            const start = view.coordsAtPos(from), end = view.coordsAtPos(to);
            const page = $(inst, '[data-compose-page]').getBoundingClientRect();
            if (!inst.inline && (end.bottom < page.top || start.top > page.bottom)) { bar.hidden = true; return; }
            const middle = start.top === end.top ? (start.left + end.left) / 2 : start.left + 60;
            const width = bar.offsetWidth, height = bar.offsetHeight;
            const left = Math.min(Math.max(8, (middle - bounds.left) / scale - width / 2), root.offsetWidth - width - 8);
            let top = (start.top - bounds.top) / scale - height - 8;
            if (top < 8) top = (end.bottom - bounds.top) / scale + 8;
            bar.style.left = Math.round(left) + 'px';
            bar.style.top = Math.round(top) + 'px';
        }

        const { listen } = deps;
        const later = () => setTimeout(sync);
        const inEditor = event => !!event.target.closest?.('[data-rich-editor]');
        listen(inst, bar, 'pointerdown', event => event.preventDefault());
        listen(inst, bar, 'keydown', event => {
            const items = buttons(), at = items.indexOf(document.activeElement);
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                event.preventDefault();
                const next = items[(at + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length];
                items.forEach(button => { button.tabIndex = button === next ? 0 : -1; });
                next.focus();
            } else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); inst.editorView?.focus(); }
        });
        listen(inst, bar, 'focusout', later);
        listen(inst, $(inst, '[data-compose-page]'), 'scroll', () => { if (bar.classList.contains('is-floating')) sync(); });
        listen(inst, root, 'focusin', event => { if (inEditor(event)) later(); });
        listen(inst, root, 'focusout', event => { if (inEditor(event)) later(); });
        listen(inst, root, 'pointerdown', event => { if (inEditor(event)) dragging = true; });
        listen(inst, document, 'pointerup', () => { if (dragging) { dragging = false; later(); } });
        listen(inst, root, 'keydown', event => {
            if (event.altKey && event.key === 'F10' && !bar.hidden) { event.preventDefault(); buttons()[0]?.focus(); }
        });
        return {
            sync,
            toggleDock() { docked = !docked; sync(); if (docked) inst.editorView?.focus(); },
            setAvailable(value) { available = value; dockButton.disabled = !value || !!inst.readonly; sync(); }
        };
    }

    // --- Drop target --------------------------------------------------------

    async function desktopFiles(paths) {
        const files = [];
        for (const path of paths) {
            const response = await fetch('/api/desktop/download?path=' + encodeURIComponent(path), { credentials: 'same-origin' });
            if (!response.ok) throw new Error('download_failed');
            const blob = await response.blob();
            files.push(new File([blob], String(path).split('/').filter(Boolean).pop() || 'file', { type: blob.type }));
        }
        return files;
    }

    // The whole window takes files, from the computer and from the desktop.
    function bindDrop(inst) {
        const { listen } = deps;
        const root = $(inst, '[data-compose-root]'), overlay = $(inst, '[data-drop-overlay]');
        const carries = event => {
            const types = Array.from(event.dataTransfer?.types || []);
            return types.includes('Files') || types.includes(FILE_TYPE);
        };
        const hide = () => { overlay.hidden = true; };
        for (const type of ['dragenter', 'dragover']) listen(inst, root, type, event => {
            if (!carries(event)) return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = editingLocked(inst) ? 'none' : 'copy';
            overlay.hidden = editingLocked(inst);
        }, true);
        listen(inst, root, 'dragleave', event => { if (!root.contains(event.relatedTarget)) hide(); }, true);
        listen(inst, window, 'dragend', hide);
        listen(inst, root, 'drop', event => {
            hide();
            if (!carries(event)) return;
            event.preventDefault();
            event.stopPropagation();
            if (editingLocked(inst)) return;
            const files = Array.from(event.dataTransfer.files || []);
            if (files.length) { deps.trackUpload(inst, files); return; }
            let paths = [];
            try { paths = JSON.parse(event.dataTransfer.getData(FILE_TYPE) || '{}').paths || []; } catch (_) {}
            if (!paths.length) return;
            deps.queueUpload(inst, async () => {
                try { return await desktopFiles(paths); }
                catch (_) { deps.setStatus(inst, t(inst.ctx, 'compose_desktop_file_failed'), true); return []; }
            })?.catch(() => {});
        }, true);
    }

    // --- Sending scene ------------------------------------------------------

    const SCENE = {
        waiting: ['compose_scene_waiting', 'compose_done'], checking: ['compose_scene_checking', 'compose_done'],
        sent: ['compose_scene_sent', 'compose_done'], failed: ['compose_scene_failed', 'compose_open_outbox'],
        unknown: ['compose_scene_unknown', 'compose_open_outbox'], outbox: ['compose_scene_outbox', 'compose_open_outbox'],
        scheduled: ['compose_scene_scheduled', 'compose_done']
    };

    // options: ctx, item, names, inline, when (a scheduled send), outbox() -> items, undo() (throws when
    // it did not work), done('sent' | 'undone' | 'outbox'). "Sent" appears only once the outbox says so.
    function sendScene(host, options) {
        const { ctx, item } = options;
        const until = item.undo_until && !options.when ? new Date(item.undo_until).getTime() : 0;
        const inside = { pointer: false, focus: false };
        let phase = '', timer = 0, closeTimer = 0, tries = 0, ended = false, start = null;
        host.innerHTML = `<section class="vd-mailer-sending${options.inline ? ' is-inline' : ''}" data-send-undo>
            ${options.inline ? '' : `<div class="vd-mailer-sending-art" aria-hidden="true">${window.MailerFeedback.skyArt({ loop: true })}</div>`}
            <div class="vd-mailer-sending-copy"><h2 tabindex="-1" role="status"></h2><p>${options.names ? esc(t(ctx, 'compose_scene_to', { names: options.names })) : ''}</p><p class="vd-mailer-sending-error" role="alert" hidden></p></div>
            <div class="vd-mailer-sending-actions">
                <button type="button" class="vd-mailer-button" data-undo-send><span class="vd-mailer-ringcard-count" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="10" pathLength="1"/></svg><b data-send-undo-copy></b></span><span>${esc(t(ctx, 'undo'))}</span></button>
                <button type="button" class="vd-mailer-button vd-mailer-primary" data-send-done></button></div></section>`;
        const root = host.firstElementChild, title = root.querySelector('h2'), undo = root.querySelector('[data-undo-send]');
        const done = root.querySelector('[data-send-done]'), number = root.querySelector('[data-send-undo-copy]'), ring = root.querySelectorAll('circle')[1];
        const counter = number.parentElement, error = root.querySelector('.vd-mailer-sending-error');

        function stop() { clearTimeout(timer); clearTimeout(closeTimer); }
        function finish(kind) { if (ended) return; ended = true; stop(); options.done(kind); }

        function show(next) {
            phase = next;
            root.dataset.phase = next;
            title.textContent = t(ctx, SCENE[next][0], { time: options.when });
            done.textContent = t(ctx, SCENE[next][1]);
            const undoable = next === 'waiting' || next === 'scheduled';
            const lost = !undoable && undo.contains(document.activeElement);
            undo.hidden = !undoable;
            counter.hidden = next !== 'waiting';
            if (lost) title.focus({ preventScroll: true });
            armClose();
        }

        // Two seconds after the result the window closes, unless somebody is using it.
        function armClose() {
            clearTimeout(closeTimer);
            if (ended || !['sent', 'outbox', 'scheduled'].includes(phase) || inside.pointer || inside.focus) return;
            closeTimer = setTimeout(() => finish('sent'), phase === 'scheduled' ? 6000 : 2000);
        }

        function count() {
            const left = until - Date.now();
            if (left <= 0) { show('checking'); check(); return; }
            number.textContent = String(Math.ceil(left / 1000));
            ring.style.strokeDashoffset = String(1 - Math.min(1, left / 10000));
            timer = setTimeout(count, 200);
        }

        async function check() {
            let entry = null;
            try { entry = (await options.outbox()).find(row => row.id === item.id) || null; } catch (_) {}
            if (ended) return;
            if (entry?.status === 'cancelled') { finish('undone'); return; }
            if (['sent', 'failed', 'unknown'].includes(entry?.status)) { show(entry.status); return; }
            if (++tries >= 10) { show('outbox'); return; }
            timer = setTimeout(check, 2000);
        }

        undo.addEventListener('click', async () => {
            if ((phase !== 'waiting' && phase !== 'scheduled') || undo.disabled) return;
            const resume = phase;
            undo.disabled = true;
            error.hidden = true;
            clearTimeout(timer);
            clearTimeout(closeTimer);
            try { await options.undo(); finish('undone'); }
            catch (failure) {
                if (ended) return;
                // A conflict means sending has begun. Anything else is worth another try.
                if (failure?.status === 409 || failure?.status === 404) { show('checking'); check(); return; }
                undo.disabled = false;
                error.textContent = t(ctx, 'compose_undo_failed');
                error.hidden = false;
                if (resume === 'waiting') count();
            }
        });
        done.addEventListener('click', () => finish(['failed', 'unknown', 'outbox'].includes(phase) ? 'outbox' : 'sent'));
        // After "Senden" the pointer always rests in the window. It counts only once it has really moved.
        root.addEventListener('pointermove', event => {
            if (event.pointerType === 'touch' || inside.pointer) return;
            start = start || { x: event.clientX, y: event.clientY };
            if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) { inside.pointer = true; clearTimeout(closeTimer); }
        });
        root.addEventListener('pointerleave', () => { inside.pointer = false; start = null; armClose(); });
        root.addEventListener('focusin', event => { inside.focus = event.target !== title; if (inside.focus) clearTimeout(closeTimer); });
        root.addEventListener('focusout', event => { if (!root.contains(event.relatedTarget)) { inside.focus = false; armClose(); } });

        if (options.when) show('scheduled');
        else if (until > Date.now()) { show('waiting'); count(); }
        else { show('checking'); check(); }
        title.focus({ preventScroll: true });          // not on "undo": a second Enter would take the mail back
        return { dispose() { ended = true; stop(); } };
    }

    window.MailerComposeView = {
        connect, markup, paintAccount, usableAccount, accountName, bare, paintRecipients, showSuggestions, hideSuggestions, removeRecipient, showCopy, bindRecipients,
        paintAttachments, paintProgress, paintForwardCopy, whenText, paintSchedule, accountSignature, keepLines, signatureText, startSignature, swapSignature,
        applyFormat, createFormatBar, bindDrop, sendScene
    };
})();

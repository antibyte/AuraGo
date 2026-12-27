// Mailer composer: one window or inline box per draft. Editor, menus, keyboard, sending and closing.
(function () {
    'use strict';

    const active = new Map();
    const editorLib = () => import('/js/vendor/notes/engine.js?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev'));
    const view = () => window.MailerComposeView;
    const assist = () => window.MailerComposeAssist;
    const drafts = () => window.MailerComposeDraft;
    const lines = () => window.MailerComposeLines;

    const esc = value => window.MailerViews.esc(value);
    const t = (ctx, key, values) => window.MailerViews.t(ctx, key, values);
    const $ = (inst, selector) => inst.host.querySelector(selector);
    const locale = () => document.documentElement.lang || navigator.language || 'en';
    const setStatus = (inst, message, isError) => drafts().setStatus(inst, message, isError);
    const fail = (inst, error) => setStatus(inst, drafts().errorText(inst, error), true);

    // The helper modules share the lock and save rules of this one.
    function connect() {
        const draft = drafts();
        view().connect({ editingLocked, syncSendButton, listen, addRecipient, setStatus, validAddress: draft.validAddress, changed: draft.changed, trackUpload: draft.trackUpload, queueUpload: draft.queueUpload });
        draft.connect({ editingLocked, syncSendButton, edited, showForeign, showText });
        assist().connect({ editingLocked, setStatus, save: draft.save, changed: draft.changed, errorText: draft.errorText });
    }

    function render(host, windowId, ctx, options) {
        connect();
        dispose(windowId);
        const api = window.MailerAPI.create(ctx.api);
        const draft = Object.assign({ to: [], cc: [], bcc: [], subject: '', text: '', html: '', reply_remote_id: '', attachments: [], revision: 0 }, options.draft || {});
        const accounts = ctx.state.accounts || [];
        const requested = draft.account_id || options.accountId;
        const account = requested ? accounts.find(item => item.id === requested) : accounts.find(item => view().usableAccount(item));
        const { emailList } = drafts();
        const inst = {
            windowId, host, ctx, api, draft, accountId: account ? account.id : '', readonly: !!ctx.readonly,
            inline: !!options.inline, onDone: options.onDone || null, sendAt: '',
            recipients: { to: emailList(draft.to), cc: emailList(draft.cc), bcc: emailList(draft.bcc) },
            contacts: [], editor: null, disposed: false, editorPromise: null, saveTimer: 0, retryTimer: 0, retries: 0, pendingSince: 0, silent: false,
            saveQueue: Promise.resolve(), editGeneration: 0, savedGeneration: 0,
            assistController: null, assistPreview: null, assistTask: '', uploads: new Map(), failedUploads: new Map(), uploadQueueCount: 0, attachmentBusy: false,
            committed: false, sending: false, discarding: false, sendLockSnapshot: null, sendLockActive: false, autosaving: false, draftConflict: false, conflictResolving: false, conflictMissingAttachments: [], conflictLocalPayload: null, conflictLocalAttachments: [], editorLib: null, editorView: null,
            forwardSources: (options.forwardMessage?.attachments || []).map(item => ({
                messageId: String(options.forwardMessage.id || ''),
                attachmentId: String(item.id || ''),
                filename: String(item.filename || item.name || ''),
                size: Number(item.size) || 0
            })).filter(item => item.messageId && item.attachmentId),
            forwardCopied: new Set(), forwardSkipped: new Set(), forwardCopying: false, forwardCopyPromise: Promise.resolve(), attachmentTask: Promise.resolve(),
            preserveHTML: drafts().keepsForeignHTML(draft, draft.attachments),
            bodyChanged: false, previews: new Map(), attachmentHTML: '', asked: { subject: false, attach: false },
            signatureNodes: null, scene: null, ring: null, plane: null, lockedShown: null,
            listeners: [], uploadTask: Promise.resolve(), uploadController: new AbortController()
        };
        active.set(windowId, inst);
        host.innerHTML = view().markup(inst, { replyType: options.replyType });
        if (inst.inline) inst.mailerRoot = host.closest('.vd-mailer') || undefined;
        inst.layer = window.MailerPopover.createLayer(inst);
        inst.formatBar = view().createFormatBar(inst);
        inst.stickers = window.MailerStickers?.mount(inst, { editingLocked, queueUpload: drafts().queueUpload, changed: drafts().changed });
        bind(inst);
        $(inst, '[data-assist-context]').value = String(options.assistContext || '');
        assist().syncReview(inst);
        contacts(inst);
        view().paintAccount(inst);
        view().paintRecipients(inst);
        view().paintAttachments(inst);
        view().paintForwardCopy(inst);
        view().paintSchedule(inst);
        drafts().renderDraftConflict(inst);
        if (draft.id) drafts().paintSaveState(inst, 'saved');
        if (!draft.subject) $(inst, '[data-compose-root]').classList.add('show-subject');
        inst.records = loadRecords(inst);
        const reply = !!(options.replyType || options.forwardMessage);
        if (inst.preserveHTML) {
            showForeign(inst, draft.html);
            inst.editorPromise = Promise.resolve();
        } else {
            inst.editorPromise = mountEditor(inst, String(draft.text || '')).then(async () => {
                if (!draft.id && !inst.readonly) {
                    if (!ctx.state.signatures?.length) await inst.records;
                    // Never move the caret of somebody who is already writing.
                    if (!inst.disposed && !inst.editGeneration) view().startSignature(inst, reply);
                }
                if (inst.disposed) return;
                if (inst.inline && inst.editorView) inst.quote = window.MailerComposeInline.mount(inst, t(inst.ctx, 'compose_quote_show'));
                inst.quote?.fold();
                paintEmpty(inst);
                if (!draft.id && (inst.recipients.to.length || draft.subject || draft.text || draft.html)) drafts().changed(inst);
                if (inst.recipients.to.length && document.activeElement === document.body) inst.editorView?.focus();
            });
        }
        if (inst.recipients.to.length) { if (inst.preserveHTML) $(inst, '[data-subject]').focus({ preventScroll: true }); }
        else $(inst, '[data-recipient-input="to"]').focus({ preventScroll: true });
        const exportFiles = options.exportFiles;
        delete options.exportFiles; delete ctx.exportFiles;
        if (Array.isArray(exportFiles) && exportFiles.length) drafts().trackUpload(inst, exportFiles);
        if (inst.forwardSources.length) {
            inst.forwardCopyPromise = drafts().copyForwardAttachments(inst);
        }
        // An inline box belongs to the mail window, which keeps its own closing rules.
        if (!inst.inline) {
            ctx.setWindowBeforeClose?.(windowId, () => beforeClose(inst));
            window.MailerSessionActions.register(ctx, windowId, inst, drafts().save);
            ctx.registerWindowCleanup?.(windowId, () => dispose(windowId));
        }
        watchSize(inst);
        return inst;
    }

    function listen(inst, target, type, handler, options) {
        target.addEventListener(type, handler, options);
        inst.listeners.push([target, type, handler, options]);
    }

    function contacts(inst) {
        const response = inst.ctx.state?.contacts || [];
        inst.contacts = Array.isArray(response) ? response : response.items || response.contacts || [];
    }

    async function loadRecords(inst) {
        try {
            const [templateData, signatureData] = await Promise.all([inst.api.templates(), inst.api.signatures()]);
            if (inst.disposed) return;
            inst.templates = Array.isArray(templateData) ? templateData : templateData.items || templateData.templates || [];
            inst.signatures = Array.isArray(signatureData) ? signatureData : signatureData.items || signatureData.signatures || [];
        } catch (_) {
            if (!inst.disposed) setStatus(inst, t(inst.ctx, 'snippets_unavailable'), true);
        }
    }


    async function mountEditor(inst, text) {
        const root = $(inst, '[data-rich-editor]');
        const fallback = $(inst, '[data-body-fallback]');
        try {
            const lib = await editorLib();
            if (inst.disposed || !root.isConnected) return;
            const crepe = new lib.CrepeBuilder({ root, defaultValue: '' });
            await crepe.create();
            if (inst.disposed) { crepe.destroy(); return; }
            inst.editorLib = lib;
            crepe.setReadonly(editingLocked(inst));
            inst.editor = crepe;
            const editorView = crepe.editor.action(ctx => ctx.get(lib.editorViewCtx));
            inst.editorView = editorView;
            // The text goes in only after pictures have their own view: Milkdown's would fetch any address,
            // also one that came quoted from a received mail.
            editorView.setProps({ nodeViews: { ...editorView.props.nodeViews, image: node => inst.stickers ? inst.stickers.imageView(node) : quietImage(node) } });
            const parsed = crepe.editor.action(ctx => ctx.get(lib.parserCtx)(String(text || '')));
            const opened = editorView.state.tr.replaceWith(0, editorView.state.doc.content.size, lines().openDoc(parsed).content);
            editorView.dispatch(opened.setSelection(lib.TextSelection.create(opened.doc, 1)).setMeta('addToHistory', false));
            editorView.dom.setAttribute('aria-label', t(inst.ctx, 'message_body'));
            editorView.dom.setAttribute('aria-multiline', 'true');
            editorView.dom.setAttribute('spellcheck', 'true');
            editorView.dom.setAttribute('data-mailer-richtext', '');
            const previousDispatch = editorView.props.dispatchTransaction;
            editorView.setProps({ handlePaste: (target, event, slice) => pasteLines(inst, event, slice), dispatchTransaction(transaction) {
                inst.stickers?.map(transaction.mapping);
                if (previousDispatch) previousDispatch.call(editorView, transaction);
                else editorView.updateState(editorView.state.apply(transaction));
                if (transaction.docChanged && !editorView.composing) keepOneLineEach(editorView);
                if (transaction.docChanged && !editingLocked(inst)) { inst.bodyChanged = true; drafts().changed(inst); }
                if (transaction.docChanged) paintEmpty(inst);
                inst.formatBar.sync();
                inst.quote?.watch();
                if (!$(inst, '[data-assist-panel]')?.hidden) assist().syncReview(inst);
            }});
            inst.markdown = () => {
                const doc = lines().implode(editorView.state.doc);
                return doc ? crepe.editor.action(ctx => ctx.get(lib.serializerCtx)(doc)) : '';
            };
            inst.setMarkdown = value => {
                const parsed = lines().explode(crepe.editor.action(ctx => ctx.get(lib.parserCtx)(String(value || ''))));
                inst.silent = true;
                editorView.dispatch(lib.closeHistory(editorView.state.tr).replaceWith(0, editorView.state.doc.content.size, parsed.content));
                inst.silent = false;
                inst.quote?.fold();
            };
            fallback.hidden = true;
            root.toggleAttribute('aria-readonly', editingLocked(inst));
        } catch (_) {
            if (inst.disposed) return;
            root.hidden = true;
            fallback.hidden = false;
            inst.formatBar.setAvailable(false);
            fallback.value = lines().fromSource(text);
            listen(inst, fallback, 'input', () => { inst.bodyChanged = true; drafts().changed(inst); });
            inst.markdown = () => lines().toSource(fallback.value);
            inst.setMarkdown = value => { fallback.value = lines().fromSource(value); };
            const note = $(inst, '[data-editor-error]');
            note.textContent = t(inst.ctx, 'editor_unavailable_source_mode');
            note.hidden = false;
        }
    }

    // A picture in the text without its own file shows its words only.
    function quietImage(node) {
        const dom = document.createElement('img');
        dom.alt = node.attrs.alt || node.attrs.src || '';
        if (/^(?:blob|data):/i.test(node.attrs.src)) dom.src = node.attrs.src;
        return { dom };
    }

    // Shift+Enter and pasted soft breaks become lines like any other.
    function keepOneLineEach(editorView) {
        const breaks = [];
        editorView.state.doc.descendants((node, position, parent) => { if (node.type.name === 'hardbreak' && parent.type.name === 'paragraph') breaks.push(position); });
        if (!breaks.length) return;
        const tr = editorView.state.tr;
        for (const position of breaks.reverse()) tr.delete(position, position + 1).split(position);
        editorView.dispatch(tr);
    }

    // Pasted text keeps its lines; pasted paragraphs keep the blank line between them.
    function pasteLines(inst, event, slice) {
        const data = event.clipboardData, lib = inst.editorLib, view = inst.editorView;
        if (!data || data.files?.length || editingLocked(inst)) return false;
        const html = data.getData('text/html');
        const text = data.getData('text/plain').replace(/\r/g, '').replace(/\n+$/, '');
        let pasted;
        if (html) {
            const blocks = [];
            slice.content.forEach(node => blocks.push(node));
            // Our own content is already lines; line-wise sources (div, br) as well.
            if (html.includes('data-pm-slice') || !/<p[\s>]/i.test(html) || blocks.length < 2 || !blocks.every(node => node.isBlock)) return false;
            pasted = new lib.Slice(lib.Fragment.from(lines().explodeNodes(blocks, false)), slice.openStart, slice.openEnd);
        } else {
            if (!text.includes('\n')) return false;
            const { paragraph } = view.state.schema.nodes;
            pasted = new lib.Slice(lib.Fragment.from(text.split('\n').map(line => paragraph.create(null, line ? view.state.schema.text(line) : null))), 1, 1);
        }
        view.dispatch(view.state.tr.replaceSelection(pasted).scrollIntoView().setMeta('paste', true));
        return true;
    }

    // Everything from the signature line on is set back, without touching the text.
    const signatureMarks = window.CSS?.highlights && window.Highlight ? new window.Highlight() : null;
    function paintSignature(inst) {
        if (!signatureMarks) return;
        if (inst.signatureRange) { signatureMarks.delete(inst.signatureRange); inst.signatureRange = null; }
        const editorView = inst.editorView;
        if (!editorView || inst.disposed) return;
        let at = -1;
        editorView.state.doc.forEach((node, position) => { if (node.type.name === 'paragraph' && node.textContent === '--') at = position; });
        const start = at < 0 ? null : editorView.nodeDOM(at);
        if (!start) return;
        const range = document.createRange();
        range.setStartBefore(start);
        range.setEnd(editorView.dom, editorView.dom.childNodes.length);
        signatureMarks.add(inst.signatureRange = range);
        window.CSS.highlights.set('vd-mailer-signature', signatureMarks);
    }

    function paintEmpty(inst) {
        const doc = inst.editorView?.state.doc;
        if (!doc) return;
        paintSignature(inst);
        const own = 2 + (inst.signatureNodes?.length || 0);
        $(inst, '[data-compose-body]').classList.toggle('is-empty', doc.firstChild?.type.name === 'paragraph' && !doc.firstChild.content.size && (doc.childCount - (inst.quote?.hidden() || 0) === 1 || doc.childCount === own));
    }

    function showForeign(inst, html) {
        $(inst, '[data-preserved-html-frame]').srcdoc = drafts().previewHTML(html);
        $(inst, '[data-preserved-html]').hidden = false;
        $(inst, '[data-rich-editor]').hidden = true;
        inst.formatBar.setAvailable(false);
    }

    function showText(inst, text) {
        $(inst, '[data-preserved-html]').hidden = true;
        $(inst, '[data-rich-editor]').hidden = false;
        inst.formatBar.setAvailable(true);
        for (const control of inst.host.querySelectorAll('[data-insert-template], [data-insert-signature], [data-assist-open], [data-stickers-open]')) control.disabled = false;
        if (!inst.editorView) return mountEditor(inst, text).then(() => inst.stickers?.sync());
        inst.setMarkdown(text);
        return undefined;
    }

    async function convertForeignHTML(inst) {
        if (!inst.preserveHTML || editingLocked(inst)) return;
        const accepted = await inst.ctx.confirmDialog(t(inst.ctx, 'convert_html_title'), t(inst.ctx, 'convert_html_confirm'));
        if (!accepted || inst.disposed || editingLocked(inst)) return;
        const source = document.createElement('template');          // inert: nothing in it is fetched
        source.innerHTML = drafts().normalizeHTML(inst.draft.html);
        const text = String(source.content.textContent || '').trim();
        inst.preserveHTML = false;
        inst.bodyChanged = true;
        inst.draft.text = text;
        inst.draft.html = '';
        inst.editorPromise = Promise.resolve(showText(inst, text));
        await inst.editorPromise;
        inst.stickers?.sync();
        drafts().changed(inst);
    }

    // --- Menus --------------------------------------------------------------

    const relevant = inst => item => !item.account_id || item.account_id === inst.accountId;

    function recordItems(inst, list, empty, insert) {
        const items = (list || []).filter(relevant(inst)).map(item => ({
            label: item.name, hook: `data-record-id="${esc(item.id)}"`, action: () => insert(inst, item.id)
        }));
        return items.length ? items : [{ label: t(inst.ctx, empty), disabled: true }];
    }

    const templateItems = inst => recordItems(inst, inst.templates, 'compose_no_templates', insertTemplate);
    const signatureItems = inst => recordItems(inst, inst.signatures, 'compose_no_signatures', insertSignature);

    async function insertTemplate(inst, id) {
        if (editingLocked(inst)) return;
        const item = (inst.templates || []).find(record => String(record.id) === String(id));
        if (!item) return;
        await inst.editorPromise;
        if (editingLocked(inst)) return;
        if (item.subject) $(inst, '[data-subject]').value = item.subject;
        view().paintSubject(inst);
        inst.bodyChanged = true;
        inst.setMarkdown?.(item.text || '');
        drafts().changed(inst);
    }

    async function insertSignature(inst, id) {
        if (editingLocked(inst)) return;
        const item = (inst.signatures || []).find(record => String(record.id) === String(id));
        if (!item) return;
        await inst.editorPromise;
        if (editingLocked(inst)) return;
        const current = inst.markdown?.() || '';
        inst.bodyChanged = true;
        inst.setMarkdown?.([current.trimEnd(), view().signatureText(item)].filter(Boolean).join('\n\n'));
        drafts().changed(inst);
    }

    const usableAccounts = inst => (inst.ctx.state.accounts || []).filter(view().usableAccount);

    function accountItems(inst) {
        return usableAccounts(inst).map(account => {
            const name = view().accountName(account);
            return {
                label: account.address && account.address !== name ? `${name} · ${account.address}` : name,
                checked: account.id === inst.accountId, hook: `data-account-choice="${esc(account.id)}"`,
                action: () => setAccount(inst, account.id)
            };
        });
    }

    function setAccount(inst, nextAccountId) {
        if (editingLocked(inst) || nextAccountId === inst.accountId) return;
        if (nextAccountId !== inst.accountId) inst.draft.reply_remote_id = '';
        inst.accountId = nextAccountId;
        window.AuraDesktopEmail?.rememberAccount(nextAccountId);
        view().paintAccount(inst);
        view().swapSignature(inst);
        drafts().changed(inst);
    }

    function setSendAt(inst, date) {
        inst.sendAt = date ? date.toISOString() : '';
        view().paintSchedule(inst);
    }

    // Four ready-made times and a calendar; the chip above the bar takes a time back.
    function sendMenu(inst, anchor) {
        inst.layer.datePicker(anchor, {
            mode: 'send', value: inst.sendAt ? new Date(inst.sendAt) : undefined, timezone: inst.ctx.state?.timezone,
            submitLabel: t(inst.ctx, 'compose_schedule_apply'), placement: 'top-start',
            onPick: date => setSendAt(inst, date)
        });
    }

    function moreMenu(inst, anchor) {
        const rich = !inst.preserveHTML && !inst.readonly;
        inst.layer.menu(anchor, [
            { label: t(inst.ctx, 'compose_image'), mailerIcon: 'image', action: () => $(inst, '[data-image-input]').click() },
            { label: t(inst.ctx, 'insert_template'), mailerIcon: 'template', disabled: !rich, items: templateItems(inst) },
            { label: t(inst.ctx, 'insert_signature'), mailerIcon: 'signature', disabled: !rich, items: signatureItems(inst) },
            { separator: true },
            { label: t(inst.ctx, 'compose_subject_edit'), mailerIcon: 'drafts', action: () => { $(inst, '[data-compose-root]').classList.add('show-subject'); $(inst, '[data-subject]').focus(); } },
            ...(usableAccounts(inst).length > 1 ? [{ label: t(inst.ctx, 'from'), mailerIcon: 'user', items: accountItems(inst) }] : [])
        ], { placement: 'top-end' });
    }


    function bind(inst) {
        const root = $(inst, '[data-compose-root]');
        const form = $(inst, '[data-compose-form]');
        view().bindRecipients(inst);
        view().bindDrop(inst);
        listen(inst, form, 'input', event => {
            if (assist().input(inst, event)) return;
            if (event.target.matches('[data-subject]')) { view().paintSubject(inst); $(inst, '[data-subject-ask]').hidden = true; drafts().changed(inst); }
            if (event.target.matches('[data-recipient-input]')) view().showSuggestions(inst, event.target.dataset.recipientInput);
        });
        listen(inst, form, 'change', event => {
            if (event.target.matches('[data-assist-provider]')) assist().syncReview(inst);
            if (event.target.matches('[data-file-input], [data-image-input]')) {
                const files = Array.from(event.target.files || []);
                if (files.length) $(inst, '[data-nudge]').hidden = true;
                drafts().trackUpload(inst, files);
            }
        });
        listen(inst, form, 'submit', event => { event.preventDefault(); send(inst); });
        // A click into the empty room below the signature writes above it; a click on a line stays there.
        listen(inst, $(inst, '[data-compose-body]'), 'click', event => {
            if (event.target.closest('p, ul, ol, blockquote, button')) return;
            const editorView = inst.editorView;
            if (!editorView || !inst.signatureNodes || editingLocked(inst) || !$(inst, '[data-compose-body]').classList.contains('is-empty')) return;
            editorView.dispatch(editorView.state.tr.setSelection(inst.editorLib.TextSelection.create(editorView.state.doc, 1)));
            editorView.focus();
        });
        listen(inst, form, 'click', event => click(inst, event));
        // Before the editor sees the key.
        listen(inst, root, 'keydown', event => {
            if (event.isComposing || !(event.ctrlKey || event.metaKey) || event.altKey) return;
            if (event.key === 'Enter') {
                event.preventDefault();
                event.stopPropagation();
                if (!event.repeat) send(inst);
            } else if (event.key.toLowerCase() === 'k' && event.target.closest('[data-rich-editor]')) {
                event.preventDefault();
                event.stopPropagation();
                view().applyFormat(inst, 'link');
            }
        }, true);
        listen(inst, root, 'keydown', event => keydown(inst, event));
        listen(inst, document, 'visibilitychange', () => { if (document.visibilityState === 'hidden' && drafts().dirty(inst) && !inst.sending && !inst.discarding) drafts().saveSafely(inst); });
        listen(inst, window, 'pagehide', () => { if (!inst.discarding) drafts().saveOnLeave(inst); });
        listen(inst, window, 'online', () => { if (drafts().dirty(inst)) drafts().saveSafely(inst); });
    }

    function click(inst, event) {
        const hit = selector => event.target.closest(selector);
        let found;
        if (hit('[data-ring-undo]')) { event.preventDefault(); return; }
        if (assist().click(inst, event)) return;
        if ((found = hit('[data-retry-upload]'))) drafts().retryFailedUpload(inst, found.dataset.retryUpload);
        else if ((found = hit('[data-remove-upload]'))) drafts().removeFailedUpload(inst, found.dataset.removeUpload);
        else if ((found = hit('[data-skip-forward-attachment]'))) drafts().skipForwardAttachment(inst, found.dataset.skipForwardAttachment);
        else if ((found = hit('[data-retry-forward-attachment]'))) drafts().copyForwardAttachment(inst, found.dataset.retryForwardAttachment);
        else if ((found = hit('[data-remove-conflict-attachment]'))) drafts().removeConflictAttachment(inst, found.dataset.removeConflictAttachment);
        else if (hit('[data-resolve-draft-conflict]')) drafts().resolveDraftConflict(inst);
        else if (hit('[data-reload-latest-draft]')) drafts().reloadLatestDraft(inst);
        else if ((found = hit('[data-remove-recipient]'))) {
            const field = found.dataset.field;
            view().removeRecipient(inst, field, Number(found.dataset.removeRecipient));
            $(inst, `[data-recipient-input="${field}"]`).focus({ preventScroll: true });
        } else if ((found = hit('[data-contact-email]'))) addRecipient(inst, found.dataset.field, found.dataset.contactEmail);
        else if ((found = hit('[data-add-copy]'))) {
            view().showCopy(inst, found.dataset.addCopy);
            // The narrow head has one button for both rows.
            if ($(inst, '[data-compose-root]').classList.contains('is-phone')) view().showCopy(inst, 'bcc');
            $(inst, `[data-recipient-input="${found.dataset.addCopy}"]`).focus();
        } else if ((found = hit('[data-remove-attachment]'))) drafts().removeAttachment(inst, found.dataset.removeAttachment);
        else if (hit('[data-attach]')) $(inst, '[data-file-input]').click();
        else if (hit('[data-attach-image]')) $(inst, '[data-image-input]').click();
        else if ((found = hit('[data-format]'))) view().applyFormat(inst, found.dataset.format);
        else if (hit('[data-format-dock]')) inst.formatBar.toggleDock();
        else if (hit('[data-save-now]')) saveNow(inst);
        else if (hit('[data-discard-draft]')) discard(inst);
        else if (hit('[data-convert-html]')) convertForeignHTML(inst);
        else if ((found = hit('[data-account]'))) inst.layer.menu(found, accountItems(inst), { label: t(inst.ctx, 'from') });
        else if ((found = hit('[data-insert-template]'))) inst.layer.menu(found, templateItems(inst), { placement: 'top-start' });
        else if ((found = hit('[data-insert-signature]'))) inst.layer.menu(found, signatureItems(inst), { placement: 'top-start' });
        else if ((found = hit('[data-send-menu]'))) sendMenu(inst, found);
        else if ((found = hit('[data-compose-more]'))) moreMenu(inst, found);
        else if (hit('[data-schedule-clear]')) { setSendAt(inst, null); $(inst, '[data-send]').focus(); }
        else if (hit('[data-send-anyway]')) send(inst);
        else if (hit('[data-add-subject]')) { $(inst, '[data-subject-ask]').hidden = true; $(inst, '[data-compose-root]').classList.add('show-subject'); $(inst, '[data-subject]').focus(); }
        else if (hit('[data-nudge-file]')) { $(inst, '[data-nudge]').hidden = true; $(inst, '[data-file-input]').click(); }
        else if (hit('[data-nudge-close]')) { inst.asked.attach = true; showNudge(inst, false); inst.editorView?.focus(); }
        else if (hit('[data-compose-close]')) inst.ctx.closeWindow?.(inst.windowId);
        else if (hit('[data-inline-close]')) leaveInline(inst, 'close');
        else if (hit('[data-inline-detach]')) leaveInline(inst, 'detach');
    }

    function keydown(inst, event) {
        if (assist().keydown(inst, event) || event.defaultPrevented) return;
        if (event.key === 'Enter' && event.target.matches('[data-subject]') && !event.isComposing) {
            event.preventDefault();
            (inst.editorView || $(inst, '[data-body-fallback]')).focus();
            return;
        }
        if (event.key !== 'Escape') return;
        const nudge = $(inst, '[data-nudge]'), ask = $(inst, '[data-subject-ask]');
        if (assist().close(inst)) { /* the panel was the topmost thing */ }
        else if (!nudge.hidden) nudge.hidden = true;
        else if (!ask.hidden) ask.hidden = true;
        else if (inst.inline && !inst.committed) leaveInline(inst, 'close');
        else return;
        event.preventDefault();
        event.stopPropagation();
    }

    async function saveNow(inst) {
        if (editingLocked(inst)) return;
        commitRecipients(inst);
        try { await drafts().save(inst); if (!inst.disposed && inst.draft.id) drafts().paintSaveState(inst, 'saved'); }
        catch (error) { fail(inst, error); drafts().paintSaveState(inst, 'error'); }
    }

    // Closing or detaching an inline box keeps the draft; it stays open when that fails.
    async function leaveInline(inst, kind) {
        if (inst.discarding) { await discardNow(inst); return; }
        commitRecipients(inst);
        try {
            await Promise.all([inst.uploadTask, inst.forwardCopyPromise, inst.attachmentTask]);
            if (drafts().dirty(inst)) await drafts().save(inst);
        } catch (error) { fail(inst, error); return; }
        inst.onDone?.(kind, inst);
    }

    function commitRecipients(inst) {
        for (const input of inst.host.querySelectorAll('[data-recipient-input]')) {
            if (input.value.trim()) addRecipient(inst, input.dataset.recipientInput, input.value, false);
        }
    }

    // A wrong address becomes a red chip: it stays visible, blocks sending and is never sent to the server.
    function addRecipient(inst, field, value, focus = true) {
        if (editingLocked(inst)) return false;
        const addresses = drafts().emailList(value);
        const input = $(inst, `[data-recipient-input="${field}"]`);
        if (!addresses[0]) return false;
        const unique = new Map();
        const taken = new Set(Object.keys(inst.recipients).filter(k => k !== field).flatMap(k => inst.recipients[k].map(a => view().bare(a).toLowerCase())));
        for (const address of inst.recipients[field].concat(addresses)) {
            if (taken.has(view().bare(address).toLowerCase())) continue;
            const key = view().bare(address).toLowerCase();
            if (!unique.has(key)) unique.set(key, address);
        }
        inst.recipients[field] = [...unique.values()];
        input.value = '';
        view().paintRecipients(inst);
        view().hideSuggestions(inst, field);
        if (focus) input.focus();
        drafts().changed(inst);
        return true;
    }

    function editingLocked(inst) {
        return !!inst.disposed || !!inst.readonly || !!inst.sending || !!inst.committed || !!inst.conflictResolving || !!inst.discarding;
    }

    const hasSomething = inst => !!inst.draft.id || inst.editGeneration > 0;

    function edited(inst) {
        hint(inst);
        const discardButton = $(inst, '[data-discard-draft]');
        if (discardButton && !editingLocked(inst)) discardButton.disabled = false;
    }

    function syncSendButton(inst) {
        if (inst.disposed) return;
        const send = $(inst, '[data-send]');
        if (!send) return;
        const forwardPending = drafts().forwardPending(inst);
        send.disabled = !!inst.readonly || !!inst.committed || !!inst.sending || !!inst.discarding || !!inst.draftConflict || inst.conflictMissingAttachments.length > 0 || inst.failedUploads.size > 0 || (forwardPending && !inst.forwardCopying);
        const editLocked = editingLocked(inst);
        const form = $(inst, '[data-compose-form]');
        if (editLocked) {
            if (!inst.sendLockActive) {
                inst.sendLockSnapshot = new Map();
                inst.sendLockActive = true;
            }
            form.querySelectorAll('input, textarea, select, button').forEach(control => {
                // These keep working: they close, or their state is derived outside the edit lock.
                if (control.matches('[data-ring-undo], [data-send], [data-compose-close], [data-inline-close], [data-inline-detach], [data-assist-close]')) return;
                if (!inst.sendLockSnapshot.has(control)) inst.sendLockSnapshot.set(control, control.disabled);
                control.disabled = true;
            });
        } else if (inst.sendLockActive) {
            for (const [control, wasDisabled] of inst.sendLockSnapshot || []) {
                if (control.isConnected) control.disabled = wasDisabled;
            }
            inst.sendLockSnapshot = null;
            inst.sendLockActive = false;
        }
        if (!editLocked) {
            const discardButton = $(inst, '[data-discard-draft]');
            if (discardButton) discardButton.disabled = !hasSomething(inst);
            $(inst, '[data-send-menu]').disabled = send.disabled;
        }
        // Only on a change: the editor redraws itself and the caret would flicker.
        if (inst.lockedShown !== editLocked) {
            inst.lockedShown = editLocked;
            inst.editor?.setReadonly?.(editLocked);
            $(inst, '[data-rich-editor]')?.toggleAttribute('aria-readonly', editLocked);
            view().paintRecipients(inst);
            inst.formatBar?.sync();
        }
        inst.stickers?.sync();
    }

    // --- Discard ------------------------------------------------------------

    // Six seconds to take it back. Closing in that time discards at once.
    function discard(inst) {
        if (editingLocked(inst) || !hasSomething(inst)) return;
        inst.layer.close();
        assist().cancel(inst);
        clearTimeout(inst.saveTimer);
        inst.discarding = true;
        if (drafts().dirty(inst)) drafts().paintSaveState(inst, '');
        syncSendButton(inst);
        inst.ring = window.MailerFeedback.ringCard($(inst, '[data-discard-host]'), {
            text: t(inst.ctx, 'compose_discarding'), seconds: 6, label: t(inst.ctx, 'undo'),
            onUndo: () => {
                inst.ring = null;
                inst.discarding = false;
                syncSendButton(inst);
                if (drafts().dirty(inst)) drafts().changed(inst);
                inst.editorView?.focus();
            },
            onClose: async () => { if (await discardNow(inst)) finishDiscard(inst); }
        });
    }

    async function discardNow(inst) {
        inst.ring?.remove();
        inst.ring = null;
        clearTimeout(inst.saveTimer);
        clearTimeout(inst.retryTimer);
        inst.committed = true;
        try {
            await inst.saveQueue.catch(() => {});
            await inst.uploadTask.catch(() => {});
            if (inst.draft.id) await inst.api.deleteDraft(inst.draft);
            return true;
        } catch (error) {
            inst.committed = false;
            inst.discarding = false;
            syncSendButton(inst);
            fail(inst, error);
            return false;
        }
    }

    // Closing during the discard countdown keeps that wish, and the mail window offers the draft back:
    // it is deleted only once that offer has run out. Without a mail window it is deleted at once.
    async function discardLater(inst) {
        const shelf = [...document.querySelectorAll('[data-mailer-app] .vd-mailer-toasts')].pop();
        if (!shelf) return discardNow(inst);
        inst.ring?.remove();
        inst.ring = null;
        clearTimeout(inst.saveTimer);
        clearTimeout(inst.retryTimer);
        // Read before anything waits: an inline editor is gone a moment later.
        const payload = drafts().dirty(inst) ? drafts().snapshot(inst) : null;
        inst.committed = true;
        const { ctx, api, accountId } = inst;
        try {
            await inst.saveQueue.catch(() => {});
            await inst.uploadTask.catch(() => {});
            if (payload) Object.assign(inst.draft, await api.saveDraft(Object.assign(payload, { attachments: inst.draft.attachments, id: inst.draft.id || undefined, revision: Number(inst.draft.revision || 0) })));
        } catch (_) {
            return discardNow(inst);
        }
        const draft = Object.assign({}, inst.draft);
        if (!draft.id) return true;
        window.MailerFeedback.ringCard(shelf, {
            text: t(ctx, 'draft_discarded'), seconds: 10, label: t(ctx, 'undo'), finishOnDetach: true,
            onUndo: () => ctx.openApp?.('mailer', { forceNew: true, compose: true, state: ctx.state, draft, accountId }),
            onClose: () => api.deleteDraft(draft).catch(() => ctx.notify?.({ title: t(ctx, 'title'), message: t(ctx, 'action_failed') }))
        });
        return true;
    }

    function finishDiscard(inst) {
        setStatus(inst, t(inst.ctx, 'draft_discarded'));
        if (inst.inline) inst.onDone?.('discard', inst);
        else inst.ctx.closeWindow?.(inst.windowId);
    }

    async function beforeClose(inst) {
        if (inst.sending) await inst.sendTask;
        if (inst.discarding && !inst.committed) return discardLater(inst);
        if (!inst.committed && !inst.readonly) {
            commitRecipients(inst);
            const bad = Object.values(inst.recipients).flat().filter(address => !drafts().validRecipient(address));
            if (bad.length && !await inst.ctx.confirmDialog(t(inst.ctx, 'compose_bad_address'), t(inst.ctx, 'compose_close_bad', { addresses: bad.join(', ') }))) return false;
        }
        return window.MailerSessionActions.beforeClose(inst, drafts().save);
    }


    function forgot(inst) {
        if (inst.draft.attachments?.length || inst.uploadQueueCount || inst.forwardSources.length) return false;
        // Only the own words count: neither quoted nor forwarded text.
        const own = String(inst.markdown?.() || inst.draft.text || '').split(/^\\?-{5,}.*-{5,}\s*$/m)[0].replace(/^\\--/gm, '--');
        return window.MailerViews.mentionsAttachment(`${$(inst, '[data-subject]').value}\n${own}`, locale());
    }

    function showNudge(inst, on) {
        const nudge = $(inst, '[data-nudge]');
        nudge.hidden = !on;
        if (on) nudge.querySelector('span').textContent = t(inst.ctx, 'compose_nudge');
    }

    // A quiet hint while writing; it goes away with the first file or for good with its close button.
    function hint(inst) {
        clearTimeout(inst.hintTimer);
        inst.hintTimer = setTimeout(() => {
            if (!inst.disposed && !inst.asked.attach && !editingLocked(inst)) showNudge(inst, forgot(inst));
        }, 700);
    }

    // Each question is asked once per draft; a second "send" goes ahead.
    function checksPass(inst) {
        const recipients = Object.values(inst.recipients).flat();
        if (!recipients.length) { $(inst, '[data-recipient-input="to"]').focus(); setStatus(inst, t(inst.ctx, 'recipient_required'), true); return false; }
        if (!recipients.every(drafts().validRecipient)) {
            setStatus(inst, t(inst.ctx, 'compose_fix_addresses'), true);
            inst.host.querySelector('.vd-mailer-recipient-chip.is-bad')?.focus();
            return false;
        }
        const ask = $(inst, '[data-subject-ask]');
        if (!$(inst, '[data-subject]').value.trim() && !inst.asked.subject) {
            inst.asked.subject = true;
            ask.hidden = false;
            ask.querySelector('span').textContent = t(inst.ctx, 'compose_no_subject');
            $(inst, '[data-compose-root]').classList.add('show-subject');
            $(inst, '[data-add-subject]').focus();
            return false;
        }
        ask.hidden = true;
        if (!inst.asked.attach && forgot(inst)) {
            inst.asked.attach = true;
            showNudge(inst, true);
            $(inst, '[data-nudge-file]').focus();
            return false;
        }
        showNudge(inst, false);
        if (inst.sendAt && new Date(inst.sendAt).getTime() <= Date.now()) {
            setStatus(inst, t(inst.ctx, 'compose_schedule_past'), true);
            $(inst, '[data-send-menu]').focus();
            return false;
        }
        return true;
    }

    function send(inst) {
        if (!editingLocked(inst)) inst.sendTask = queueSend(inst);
    }

    async function queueSend(inst) {
        if (editingLocked(inst) || $(inst, '[data-send]').disabled) return;
        commitRecipients(inst);
        if (!checksPass(inst)) return;
        inst.layer.close();
        assist().cancel(inst);
        const root = $(inst, '[data-compose-root]');
        inst.sending = true;
        root.classList.add('is-sending');
        syncSendButton(inst);
        try {
            await Promise.all([inst.uploadTask, inst.forwardCopyPromise, inst.attachmentTask]);
            if (inst.disposed || inst.attachmentBusy || inst.uploadQueueCount || inst.forwardCopying) return;
            if (inst.draftConflict) { setStatus(inst, t(inst.ctx, 'draft_conflict_message'), true); return; }
            if (inst.failedUploads.size) { setStatus(inst, t(inst.ctx, 'upload_failed_block_send'), true); return; }
            if (inst.conflictMissingAttachments.length) { setStatus(inst, t(inst.ctx, 'draft_conflict_attachments_changed'), true); return; }
            if (drafts().forwardPending(inst)) { setStatus(inst, t(inst.ctx, 'forward_attachment_copy_review'), true); return; }
            const draft = await drafts().save(inst);
            if (inst.disposed || inst.draftConflict || inst.failedUploads.size || inst.savedGeneration !== inst.editGeneration) return;
            if (!draft.id || !draft.account_id) throw new Error('draft_missing');
            const payload = { draft_id: draft.id, revision: draft.revision };
            if (inst.sendAt) { payload.send_at = inst.sendAt; payload.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
            const item = await inst.api.enqueue(payload);
            inst.committed = true;
            inst.outboxItem = item.item || item;
            setStatus(inst, inst.sendAt ? t(inst.ctx, 'scheduled_status') : t(inst.ctx, 'send_queued'));
            if (!inst.disposed) showScene(inst);
        } catch (error) { fail(inst, error); }
        finally {
            inst.sending = false;
            root.classList.remove('is-sending');
            syncSendButton(inst);
        }
    }

    function recipientNames(inst) {
        const all = Object.values(inst.recipients).flat().map(address => {
            const email = view().bare(address).toLowerCase();
            const contact = inst.contacts.find(person => String(person.email || '').toLowerCase() === email);
            return contact?.name || window.MailerViews.displayName(address);
        });
        const names = all.length > 3 ? all.slice(0, 2).concat('+' + (all.length - 2)) : all;
        return window.Intl?.ListFormat ? new Intl.ListFormat(locale(), { type: 'conjunction' }).format(names) : names.join(', ');
    }

    // The form stays as it is behind the scene, so "undo" brings back everything.
    function showScene(inst) {
        const root = $(inst, '[data-compose-root]'), host = $(inst, '[data-send-scene]'), form = $(inst, '[data-compose-form]');
        const item = inst.outboxItem;
        form.classList.add('is-send-queued');
        form.inert = true;
        host.hidden = false;
        inst.scene = window.MailerComposeScene.sendScene(host, {
            ctx: inst.ctx, item, names: recipientNames(inst), inline: inst.inline,
            when: inst.sendAt ? view().whenText(inst, inst.sendAt) : '',
            outbox: async () => { const list = await inst.api.outbox(); return Array.isArray(list) ? list : list.items || []; },
            undo: () => inst.api.cancelSend(item.id),
            retry: () => inst.api.retrySend(item.id),
            done: kind => sceneDone(inst, kind)
        });
        if (!inst.inline) inst.plane = window.MailerFeedback.plane(root, () => {});
    }

    function sceneDone(inst, kind) {
        if (inst.disposed) return;
        if (kind === 'undone') {
            const host = $(inst, '[data-send-scene]'), form = $(inst, '[data-compose-form]');
            inst.scene?.dispose();
            inst.scene = null;
            host.hidden = true;
            host.innerHTML = '';
            form.classList.remove('is-send-queued');
            form.inert = false;
            inst.committed = false;
            inst.sending = false;
            inst.outboxItem = null;
            syncSendButton(inst);
            drafts().changed(inst);
            setStatus(inst, t(inst.ctx, 'send_undone'));
            (inst.editorView || $(inst, '[data-subject]')).focus();
            return;
        }
        if (kind === 'outbox') inst.ctx.openApp?.('mailer', { view: 'outbox' });
        if (inst.inline) inst.onDone?.(kind, inst);
        else inst.ctx.closeWindow?.(inst.windowId);
    }

    // --- Size and end -------------------------------------------------------

    // A narrow window gets the phone head: send and attach move up there, the hooks stay single.
    function watchSize(inst) {
        if (!window.ResizeObserver) return;
        const root = $(inst, '[data-compose-root]');
        const split = $(inst, '[data-send-split]'), attach = $(inst, '[data-attach]'), save = $(inst, '[data-save-now]');
        const actions = $(inst, '[data-phone-actions]'), saveHead = $(inst, '[data-phone-save]');
        const home = [$(inst, '[data-compose-foot]'), $(inst, '[data-attach-slot]'), $(inst, '[data-save-slot]')];
        let phone = false;
        const apply = () => {
            const width = root.offsetWidth;
            if (!width) return;
            root.classList.toggle('is-narrow', width <= 440);
            const next = !inst.inline && width < 560;
            if (next === phone) return;
            phone = next;
            root.classList.toggle('is-phone', phone);
            if (phone) { actions.append(attach, split); saveHead.append(save); }
            else { home[0].prepend(split); home[1].append(attach); home[2].append(save); }
        };
        inst.observer = new ResizeObserver(apply);
        inst.observer.observe(root);
        apply();
    }

    function dispose(windowId) {
        const inst = active.get(windowId);
        if (!inst) return;
        active.delete(windowId);
        // An inline box vanishes without a closing question, so what was typed is saved on the way out.
        if (inst.inline && inst.discarding && !inst.committed) discardLater(inst);
        else if (inst.inline && drafts().dirty(inst) && !inst.draftConflict) {
            const payload = drafts().snapshot(inst), generation = inst.editGeneration;
            inst.saveQueue = inst.saveQueue.catch(() => {}).then(() => {
                if (inst.savedGeneration >= generation) return undefined;
                return inst.api.saveDraft(Object.assign(payload, { id: inst.draft.id || undefined, revision: Number(inst.draft.revision || 0) }));
            }).catch(() => {});
        }
        inst.disposed = true;
        inst.observer?.disconnect();
        inst.inlineObserver?.disconnect();
        inst.scene?.dispose();
        inst.plane?.();
        inst.ring?.remove();
        inst.layer?.dispose();
        inst.stickers?.dispose();
        // The files of an inline box finish their way into the saved draft.
        if (!inst.inline) inst.uploadController.abort();
        inst.uploads.clear(); inst.failedUploads.clear();
        clearTimeout(inst.saveTimer);
        clearTimeout(inst.retryTimer);
        clearTimeout(inst.hintTimer);
        assist().dispose(inst);
        if (inst.signatureRange) signatureMarks.delete(inst.signatureRange);
        inst.previews.forEach(url => URL.revokeObjectURL(url));
        inst.listeners.forEach(([target, type, handler, options]) => target.removeEventListener(type, handler, options));
        inst.editor?.destroy();
    }

    window.MailerCompose = { render, dispose, save: inst => drafts().save(inst) };
})();

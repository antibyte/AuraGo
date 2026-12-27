// Mailer composer: the draft. Saving, conflicts, attachments and forwarded files.
(function () {
    'use strict';

    const esc = value => window.MailerViews.esc(value);
    const t = (ctx, key, values) => window.MailerViews.t(ctx, key, values);
    const view = () => window.MailerComposeView;
    const $ = (inst, selector) => inst.host.querySelector(selector);

    let deps = {};
    const editingLocked = inst => deps.editingLocked(inst);
    const syncSendButton = inst => deps.syncSendButton(inst);

    function connect(next) { deps = next; }

    // --- Text helpers -------------------------------------------------------

    function emailList(value) {
        if (Array.isArray(value)) return value.map(item => typeof item === 'string' ? item.trim() : item.email || '').filter(Boolean);
        const addresses = [];
        let quoted = false, token = '', escaped = false;
        for (const char of String(value || '')) {
            if (!escaped && char === '"') quoted = !quoted;
            escaped = !escaped && quoted && char === '\\';
            if (!quoted && /[,;\r\n]/.test(char)) { addresses.push(token.trim()); token = ''; }
            else token += char;
        }
        return addresses.concat(token.trim()).filter(Boolean);
    }

    function validAddress(address) {
        return /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(address);
    }

    const validRecipient = value => validAddress(view().bare(value));

    function cleanHtml(markdown, attachments) {
        const parser = window.marked;
        const html = parser && typeof parser.parse === 'function' ? parser.parse(markdown || '') : '<p>' + esc(markdown).replace(/\n/g, '<br>') + '</p>';
        const safe = window.DOMPurify ? window.DOMPurify.sanitize(html, { FORBID_TAGS: ['script', 'iframe', 'form', 'object', 'embed', 'style'], FORBID_ATTR: ['style'] }) : esc(markdown).replace(/\n/g, '<br>');
        return window.MailerStickers ? window.MailerStickers.html(safe, attachments) : safe;
    }

    function normalizeHTML(html) {
        const safe = window.DOMPurify ? window.DOMPurify.sanitize(String(html || ''), { FORBID_TAGS: ['script', 'form', 'iframe', 'object', 'embed', 'svg', 'math', 'base'], FORBID_ATTR: ['srcset', 'action', 'formaction'], ALLOW_DATA_ATTR: false }) : String(html || '');
        return safe.replace(/\s+/g, ' ').replace(/>\s+</g, '><').trim();
    }

    function previewHTML(html) {
        const safe = normalizeHTML(html);
        return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; object-src 'none'; frame-src 'none'; img-src 'none'; style-src 'unsafe-inline'; font-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'"><meta name="referrer" content="no-referrer"><meta http-equiv="x-dns-prefetch-control" content="off"></head><body>${safe}</body></html>`;
    }

    const keepsForeignHTML = (draft, attachments) => !!draft.html && normalizeHTML(draft.html) !== normalizeHTML(cleanHtml(draft.text || '', attachments));

    // --- Status -------------------------------------------------------------

    function errorText(inst, error) {
        if (error?.body?.error === 'assist_configuration_changed' || error?.message === 'assist_configuration_changed') return t(inst.ctx, 'assist_configuration_changed');
        if (error && error.status === 409) return t(inst.ctx, 'draft_conflict');
        if (error?.status === 413 || error?.message === 'message_too_large') return t(inst.ctx, 'outbox_why_size');
        if (error && error.status === 403) return t(inst.ctx, 'readonly');
        return t(inst.ctx, 'action_failed');
    }

    function setStatus(inst, message, isError) {
        const status = $(inst, '[data-compose-status]');
        if (status) { status.textContent = message; status.classList.toggle('is-error', !!isError); }
    }

    // kind: '' nothing to say yet, 'saving', 'saved', 'error'.
    function paintSaveState(inst, kind) {
        const state = $(inst, '[data-save-state]');
        if (!state) return;
        const mark = $(inst, '[data-save-mark]');
        state.classList.toggle('is-error', kind === 'error');
        mark.className = kind ? 'is-' + kind : '';
        if (kind === 'saved') {
            const time = window.MailerViews.formatter(document.documentElement.lang || 'en', { timeZone: inst.ctx.state?.timezone || undefined, hour: '2-digit', minute: '2-digit' }).format(new Date());
            state.textContent = t(inst.ctx, 'compose_saved_at', { time });
            window.MailerFeedback.drawCheck(mark);
        } else {
            state.textContent = kind === 'saving' ? t(inst.ctx, 'compose_saving') : kind === 'error' ? t(inst.ctx, 'compose_save_failed') : '';
            mark.innerHTML = kind === 'error' ? window.MailerIcons.icon('warning', 15) : '';
        }
    }

    // --- Saving -------------------------------------------------------------

    function snapshot(inst) {
        // "keep_text" drafts send their text as it stands: untouched, it stays byte for byte; once the
        // body is edited the server derives the text part from the HTML again.
        const asIs = inst.draft.keep_text && !inst.bodyChanged;
        const body = !asIs && inst.markdown ? String(inst.markdown() || '') : String(inst.draft.text || '');
        const good = field => inst.recipients[field].filter(validRecipient);
        return Object.assign({}, inst.draft, inst.bodyChanged && inst.draft.keep_text ? { keep_text: false } : {}, {
            id: inst.draft.id || undefined,
            revision: Number(inst.draft.revision || 0),
            account_id: inst.accountId,
            reply_remote_id: String(inst.draft.reply_remote_id || ''),
            to: good('to'), cc: good('cc'), bcc: good('bcc'),
            subject: $(inst, '[data-subject]').value,
            text: body,
            html: inst.preserveHTML && !inst.bodyChanged ? inst.draft.html : cleanHtml(body, inst.draft.attachments)
        });
    }

    const dirty = inst => !inst.readonly && !inst.committed && inst.savedGeneration !== inst.editGeneration;

    // The server refuses anything that names an old revision, and it checks an upload's revision until
    // the last byte: whatever changes the draft takes its turn in one queue.
    function exclusive(inst, job) {
        const task = inst.saveQueue.catch(() => {}).then(job);
        inst.saveQueue = task;
        return task;
    }

    // A moment after the last key, at the latest four seconds after the first one.
    function arm(inst) {
        clearTimeout(inst.saveTimer);
        const now = Date.now();
        inst.pendingSince = inst.pendingSince || now;
        inst.saveTimer = setTimeout(() => saveSafely(inst), now - inst.pendingSince > 4000 ? 0 : 650);
    }

    // Autosave: one at a time. What is typed while it travels or waits gets the next round.
    function saveSafely(inst) {
        if (inst.disposed || inst.autosaving) return;
        inst.autosaving = true;
        save(inst, { once: true }).then(() => {
            inst.autosaving = false;
            if (dirty(inst) && !inst.disposed && !inst.draftConflict && !inst.sending) arm(inst);
        }, error => {
            inst.autosaving = false;
            saveFailed(inst, error);
        });
    }

    function saveFailed(inst, error) {
        if (inst.disposed) return;
        setStatus(inst, errorText(inst, error), true);
        paintSaveState(inst, 'error');
        clearTimeout(inst.retryTimer);
        // A conflict needs a decision and a closed door stays closed; everything else is tried again.
        if (error?.status === 409 || error?.status === 403 || error?.status === 400) return;
        const wait = [5000, 15000, 30000][Math.min(inst.retries++, 2)];
        inst.retryTimer = setTimeout(() => { if (dirty(inst)) saveSafely(inst); }, wait);
    }

    function changed(inst, transfer = false) {
        if (inst.readonly || inst.disposed || inst.committed || inst.silent) return;
        inst.editGeneration++;
        if (!transfer && !inst.placingFile) inst.userRevision = (inst.userRevision || 0) + 1;
        paintSaveState(inst, 'saving');
        deps.edited(inst);
        clearTimeout(inst.saveTimer);
        if (inst.draftConflict || inst.sending) return;
        arm(inst);
    }

    // "once" is one round, enough where the draft only has to exist (autosave, files, writing help).
    // Without it the answer comes when the server has everything (send, Ctrl+S, close, detach).
    async function save(inst, options) {
        if (inst.readonly || inst.committed || inst.disposed) return inst.draft;
        if (inst.draftConflict) throw Object.assign(new Error('draft_conflict'), { status: 409 });
        if (!options?.once) clearTimeout(inst.saveTimer);
        if (inst.savedGeneration === inst.editGeneration && inst.draft.id) return inst.draft;
        const result = await exclusive(inst, async () => {
            if (inst.disposed) throw new Error('closed');
            if (inst.committed) return inst.draft;
            if (inst.draftConflict) throw Object.assign(new Error('draft_conflict'), { status: 409 });
            if (inst.savedGeneration >= inst.editGeneration && inst.draft.id) return inst.draft;
            const currentGeneration = inst.editGeneration;
            const currentPayload = snapshot(inst);
            inst.pendingSince = 0;
            let result;
            try { result = await inst.api.saveDraft(currentPayload); }
            catch (error) {
                if (error && error.status === 409) setDraftConflict(inst, error, currentPayload);
                throw error;
            }
            // Also after closing: a last save must know the newest revision.
            if (inst.disposed) { inst.draft = Object.assign({}, currentPayload, result); inst.savedGeneration = currentGeneration; return result; }
            inst.draft = Object.assign({}, currentPayload, result);
            inst.accountId = inst.draft.account_id || inst.accountId;
            inst.savedGeneration = currentGeneration;
            inst.retries = 0;
            clearTimeout(inst.retryTimer);
            if (currentGeneration === inst.editGeneration) {
                paintSaveState(inst, 'saved');
                const status = $(inst, '[data-compose-status]');
                if (status?.classList.contains('is-error') && !inst.failedUploads.size) setStatus(inst, '');
            }
            const discard = $(inst, '[data-discard-draft]');
            if (discard && !editingLocked(inst)) discard.disabled = false;
            renderDraftConflict(inst);
            return inst.draft;
        });
        if (!options?.once && inst.savedGeneration < inst.editGeneration) return save(inst);
        return result;
    }

    // Visibility changes already start a full save. Browser keepalive has a shared 64 KiB budget.
    function saveOnLeave(inst) {
        if (!dirty(inst) || inst.autosaving || inst.sending || inst.committed || inst.draftConflict || inst.disposed) return;
        const payload = snapshot(inst), body = JSON.stringify(payload);
        const path = '/api/desktop/mailer/drafts' + (payload.id ? '/' + encodeURIComponent(payload.id) : '');
        Promise.resolve(inst.ctx.api(path, { method: payload.id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: new Blob([body]).size <= 64 * 1024 })).catch(() => {});
    }

    // --- Conflicts ----------------------------------------------------------

    function setDraftConflict(inst, error, payload) {
        inst.draftConflict = true;
        if (!inst.conflictLocalPayload) inst.conflictLocalPayload = payload || snapshot(inst);
        if (!inst.conflictLocalAttachments.length) inst.conflictLocalAttachments = (inst.draft.attachments || []).map(item => Object.assign({}, item));
        renderDraftConflict(inst);
        syncSendButton(inst);
        if (error) setStatus(inst, errorText(inst, error), true);
    }

    function renderDraftConflict(inst) {
        const panel = $(inst, '[data-draft-conflict]');
        if (!panel) return;
        panel.hidden = !inst.draftConflict && !inst.conflictMissingAttachments.length;
        const message = panel.querySelector('[data-draft-conflict-message]');
        if (message) {
            message.textContent = inst.conflictMissingAttachments.length
                ? t(inst.ctx, 'draft_conflict_attachments_changed')
                : t(inst.ctx, 'draft_conflict_message');
        }
        const attachments = panel.querySelector('[data-draft-conflict-attachments]');
        if (attachments) attachments.innerHTML = inst.conflictMissingAttachments.map(item => `<div class="vd-mailer-attachment is-upload-failed"><span aria-hidden="true">${window.MailerIcons.icon('warning', 16)}</span><span><b>${esc(item.filename || item.name || t(inst.ctx, 'attachment'))}</b><small>${esc(t(inst.ctx, 'draft_conflict_attachment_missing'))}</small></span><button type="button" class="vd-mailer-button" data-remove-conflict-attachment="${esc(item.id)}">${esc(t(inst.ctx, 'remove_attachment'))}</button></div>`).join('');
        const keep = panel.querySelector('[data-resolve-draft-conflict]');
        const reload = panel.querySelector('[data-reload-latest-draft]');
        for (const button of [keep, reload]) {
            if (!button) continue;
            button.hidden = !inst.draftConflict || inst.conflictResolving;
            button.disabled = !!inst.conflictResolving;
        }
        syncSendButton(inst);
    }

    async function resolveDraftConflict(inst) {
        if (!inst.draftConflict || inst.conflictResolving || !inst.draft.id) return;
        const local = snapshot(inst);
        const typed = Object.fromEntries(['to', 'cc', 'bcc'].map(field => [field, inst.recipients[field].slice()]));
        inst.conflictResolving = true;
        renderDraftConflict(inst);
        try {
            const response = await inst.api.draft(inst.draft.id);
            const latest = response && response.draft ? response.draft : response;
            if (!latest || !latest.id) throw new Error('draft_missing');
            const latestIDs = new Set((latest.attachments || []).map(item => String(item.id)));
            const missingById = new Map(inst.conflictMissingAttachments.map(item => [String(item.id), item]));
            for (const item of inst.conflictLocalAttachments) {
                if (!latestIDs.has(String(item.id))) missingById.set(String(item.id), item);
            }
            inst.conflictMissingAttachments = Array.from(missingById.values());
            inst.draft = Object.assign({}, inst.draft, latest);
            const available = (inst.ctx.state.accounts || []).some(item => item.id === local.account_id && !item.disabled);
            const accountId = available ? local.account_id : (latest.account_id || inst.accountId);
            inst.accountId = accountId;
            // Use the latest server revision while retaining this window's editable fields.
            // Imported HTML has no live editor value, so preserve its local payload explicitly.
            for (const key of ['reply_remote_id', 'in_reply_to', 'references', 'to', 'cc', 'bcc', 'subject', 'text', 'html']) {
                if (Object.prototype.hasOwnProperty.call(local, key)) inst.draft[key] = local[key];
            }
            inst.draft.account_id = accountId;
            inst.recipients = typed;
            $(inst, '[data-subject]').value = String(local.subject || '');
            window.MailerComposeView.paintSubject(inst);
            inst.preserveHTML = keepsForeignHTML(local, inst.draft.attachments);
            inst.bodyChanged = false;
            if (inst.preserveHTML) deps.showForeign(inst, local.html);
            inst.conflictLocalPayload = snapshot(inst);
            inst.conflictLocalAttachments = (inst.draft.attachments || []).map(item => Object.assign({}, item));
            inst.draftConflict = false;
            inst.conflictResolving = false;
            view().paintAccount(inst);
            view().paintRecipients(inst);
            view().paintAttachments(inst);
            renderDraftConflict(inst);
            changed(inst);
            await save(inst, { once: true });
            inst.conflictLocalPayload = null;
            inst.conflictLocalAttachments = [];
            setStatus(inst, inst.conflictMissingAttachments.length ? t(inst.ctx, 'draft_conflict_attachments_changed') : t(inst.ctx, 'draft_conflict_rebased'));
        } catch (error) {
            inst.conflictResolving = false;
            if (error?.status === 409) setDraftConflict(inst, error, snapshot(inst));
            else renderDraftConflict(inst);
            setStatus(inst, errorText(inst, error), true);
        }
    }

    async function reloadLatestDraft(inst) {
        if (!inst.draftConflict || inst.conflictResolving || !inst.draft.id) return;
        const confirmed = await inst.ctx.confirmDialog(t(inst.ctx, 'draft_conflict_reload'), t(inst.ctx, 'draft_conflict_reload_confirm'));
        if (!confirmed || inst.disposed) return;
        inst.conflictResolving = true;
        renderDraftConflict(inst);
        try {
            const response = await inst.api.draft(inst.draft.id);
            const latest = response && response.draft ? response.draft : response;
            if (!latest || !latest.id) throw new Error('draft_missing');
            inst.draft = Object.assign({}, inst.draft, latest);
            inst.recipients = { to: emailList(latest.to), cc: emailList(latest.cc), bcc: emailList(latest.bcc) };
            inst.accountId = latest.account_id || inst.accountId;
            $(inst, '[data-subject]').value = String(latest.subject || '');
            window.MailerComposeView.paintSubject(inst);
            inst.preserveHTML = keepsForeignHTML(latest, latest.attachments);
            inst.bodyChanged = false;
            inst.editorPromise = Promise.resolve(inst.editorPromise).then(() => {
                if (inst.preserveHTML) { deps.showForeign(inst, latest.html); return undefined; }
                return deps.showText(inst, String(latest.text || ''));
            });
            await inst.editorPromise;
            inst.draftConflict = false;
            inst.conflictMissingAttachments = [];
            inst.conflictLocalPayload = null;
            inst.conflictLocalAttachments = [];
            inst.failedUploads.clear();
            inst.savedGeneration = inst.editGeneration;
            inst.conflictResolving = false;
            view().paintAccount(inst);
            view().paintRecipients(inst);
            view().paintAttachments(inst);
            renderDraftConflict(inst);
            paintSaveState(inst, 'saved');
            setStatus(inst, t(inst.ctx, 'draft_conflict_reloaded'));
        } catch (error) {
            inst.conflictResolving = false;
            renderDraftConflict(inst);
            setStatus(inst, errorText(inst, error), true);
        }
    }

    function removeConflictAttachment(inst, attachmentId) {
        inst.conflictMissingAttachments = inst.conflictMissingAttachments.filter(item => String(item.id) !== String(attachmentId));
        renderDraftConflict(inst);
        if (!inst.conflictMissingAttachments.length) setStatus(inst, t(inst.ctx, 'draft_conflict_rebased'));
    }

    // --- Attachments --------------------------------------------------------

    function trackUpload(inst, files) {
        if (!files.length || editingLocked(inst)) return;
        return queueUpload(inst, async () => files);
    }

    function queueUpload(inst, loadFiles, desktop = false) {
        if (editingLocked(inst)) return;
        inst.userRevision = (inst.userRevision || 0) + 1;
        inst.uploadQueueCount++;
        inst.attachmentBusy = true;
        syncSendButton(inst);
        // Where the writer was when the files were handed over (see placePicture).
        const then = { generation: inst.editGeneration, from: inst.editorView ? inst.editorView.state.selection.from : inst.host.querySelector('[data-body-fallback]')?.selectionStart };
        const task = inst.uploadTask.then(async () => {
            let files;
            try { files = await loadFiles(); }
            catch (error) {
                if (!desktop) throw error;
                if (inst.disposed) return;
                const name = t(inst.ctx, 'compose_desktop_file_failed');
                inst.failedUploads.set('import-' + Math.random().toString(36).slice(2), { name, loadFiles, error });
                setStatus(inst, name, true);
                return;
            }
            const places = inst.places || (inst.places = new WeakMap());
            for (const file of files) places.set(file, then);
            if (!inst.disposed) await uploadFiles(inst, files);
        }).finally(() => {
            inst.uploadQueueCount = Math.max(0, inst.uploadQueueCount - 1);
            inst.attachmentBusy = inst.uploadQueueCount > 0 || !!inst.attachmentMutation;
            view().paintAttachments(inst);
        });
        inst.uploadTask = task;
        task.catch(() => { if (inst.uploadTask === task) inst.uploadTask = Promise.resolve(); });
        return task;
    }

    // Pictures added in this window show a small preview.
    function remember(inst, file) {
        if (!/^image\//.test(file.type || '') || !window.URL?.createObjectURL) return;
        const key = file.name + '/' + file.size;
        if (!inst.previews.has(key)) inst.previews.set(key, URL.createObjectURL(file));
    }

    // An answer about files knows nothing about content ids that are not saved yet: keep them.
    function takeDraft(inst, updated) {
        const known = new Map((inst.draft.attachments || []).map(item => [item.id, item]));
        inst.draft = Object.assign({}, inst.draft, updated);
        inst.draft.attachments = (updated.attachments || inst.draft.attachments || []).map(item => {
            const local = known.get(item.id);
            return local?.content_id && !item.content_id ? Object.assign({}, item, { inline: local.inline, content_id: local.content_id }) : item;
        });
    }

    // The sticker module takes the caret behind the picture it puts in. Somebody who has gone on writing
    // while it travelled keeps the place, and the field, they are in.
    function placePicture(inst, file, previousIDs) {
        const view = inst.editorView, field = view ? null : inst.host.querySelector('[data-body-fallback]');
        const then = inst.places?.get(file), active = document.activeElement;
        const selection = view?.state.selection, from = view ? selection.from : field?.selectionStart, end = field?.selectionEnd;
        const elsewhere = !!active?.matches?.('input, textarea, [contenteditable="true"]') && active !== (view ? view.dom : field);
        const busy = !!then && (elsewhere || inst.editGeneration !== then.generation || from !== then.from);
        const dispatch = view?.dispatch, length = field?.value.length;
        let mapping = null;
        if (view) view.dispatch = transaction => { mapping = mapping || transaction.mapping; dispatch(transaction); };
        try { inst.stickers?.uploaded(file, previousIDs); } finally { if (view) view.dispatch = dispatch; }
        if (!busy) return;
        if (view && mapping) {
            const keep = selection.toJSON().type === 'text'
                ? selection.constructor.create(view.state.doc, mapping.map(selection.anchor, -1), mapping.map(selection.head, -1))
                : selection.getBookmark().map(mapping).resolve(view.state.doc);
            view.dispatch(view.state.tr.setSelection(keep).scrollIntoView());
        } else if (field) {
            const added = field.value.length - length, shift = at => at > from ? at + added : at;
            field.setSelectionRange(shift(from), shift(end));
        }
        if (active && active !== document.body && active.isConnected) active.focus({ preventScroll: true });
    }

    async function uploadFiles(inst, files) {
        if (!files.length || inst.readonly) return;
        const completed = new Set();
        try {
            if (!inst.draft.id) await save(inst, { once: true });
            if (!inst.draft.id) throw new Error('draft_missing');
            for (const file of files) {
                const key = 'upload-' + Math.random().toString(36).slice(2);
                inst.uploads.set(key, { name: file.name, progress: 0 });
                remember(inst, file);
                view().paintAttachments(inst);
                try {
                    await exclusive(inst, async () => {
                        const limits = inst.ctx.state?.attachment_limits || {};
                        const used = (inst.draft.attachments || []).reduce((total, item) => total + Number(item.size || 0), 0);
                        if (file.size > limits.max_file_bytes || used + file.size > limits.max_message_bytes) throw new Error('message_too_large');
                        const previousIDs = new Set((inst.draft.attachments || []).map(item => item.id));
                        const result = await inst.api.upload(inst.draft.id, inst.draft.revision, file, value => {
                            const item = inst.uploads.get(key);
                            if (item) { item.progress = value; view().paintProgress(inst, key); }
                        }, inst.uploadController.signal);
                        // Also after closing an inline box: its last save must know the newest revision.
                        if (result && result.revision != null && Array.isArray(result.attachments)) takeDraft(inst, result);
                        else if (result && result.draft) takeDraft(inst, result.draft);
                        else inst.draft.attachments = (inst.draft.attachments || []).concat([result.attachment || result]);
                        completed.add(file);
                        if (!inst.disposed) {
                            inst.placingFile = true;
                            try { placePicture(inst, file, previousIDs); } finally { inst.placingFile = false; }
                        }
                    });
                    if (inst.disposed) return;
                    inst.failedUploads.delete(key);
                } catch (error) {
                    if (inst.disposed) return;
                    if (completed.has(file)) { changed(inst, true); saveFailed(inst, error); continue; }
                    inst.failedUploads.set(key, { file, name: file.name, error });
                    if (error?.status === 409) setDraftConflict(inst, error, snapshot(inst));
                    else setStatus(inst, t(inst.ctx, 'upload_failed_block_send'), true);
                } finally { inst.uploads.delete(key); view().paintAttachments(inst); }
            }
            if (!inst.draftConflict && completed.size) {
                changed(inst, true);
                try { await save(inst, { once: true }); } catch (error) { saveFailed(inst, error); }
            }
        } catch (error) {
            if (inst.disposed) return;
            for (const file of files) {
                if (!completed.has(file) && !Array.from(inst.failedUploads.values()).some(item => item.file === file)) {
                    const key = 'upload-' + Math.random().toString(36).slice(2);
                    inst.failedUploads.set(key, { file, name: file.name, error });
                }
            }
            if (error?.status === 409) setDraftConflict(inst, error, snapshot(inst));
            setStatus(inst, errorText(inst, error), true);
        } finally {
            if (!inst.disposed) {
                for (const input of inst.host.querySelectorAll('input[type="file"]')) input.value = '';
                view().paintAttachments(inst);
                syncSendButton(inst);
            }
        }
    }

    function retryFailedUpload(inst, key) {
        const pending = inst.failedUploads.get(String(key));
        if (!pending || editingLocked(inst)) return;
        inst.failedUploads.delete(String(key));
        view().paintAttachments(inst);
        if (pending.loadFiles) queueUpload(inst, pending.loadFiles, true);
        else trackUpload(inst, [pending.file]);
    }

    function removeFailedUpload(inst, key) {
        if (editingLocked(inst)) return;
        inst.stickers?.forget(inst.failedUploads.get(String(key))?.file);
        if (!inst.failedUploads.delete(String(key))) return;
        view().paintAttachments(inst);
        changed(inst);
        saveSafely(inst);
        syncSendButton(inst);
        setStatus(inst, t(inst.ctx, 'upload_removed'));
    }

    async function removeAttachment(inst, attachmentId) {
        if (editingLocked(inst) || inst.attachmentBusy || !inst.draft.id) return;
        const removed = (inst.draft.attachments || []).find(item => String(item.id) === String(attachmentId));
        inst.userRevision = (inst.userRevision || 0) + 1;
        inst.attachmentMutation = inst.attachmentBusy = true;
        syncSendButton(inst);
        inst.attachmentTask = inst.attachmentTask.catch(() => {}).then(async () => {
            try {
                await exclusive(inst, async () => takeDraft(inst, await inst.api.removeAttachment(inst.draft.id, attachmentId, inst.draft.revision)));
                inst.draft.attachments = (inst.draft.attachments || []).filter(item => String(item.id) !== String(attachmentId));
                inst.stickers?.remove(removed);
                view().paintAttachments(inst);
                changed(inst, true);
                await save(inst, { once: true });
            } catch (error) {
                if (error?.status === 409) setDraftConflict(inst, error, snapshot(inst));
                setStatus(inst, errorText(inst, error), true);
            } finally {
                inst.attachmentMutation = false;
                inst.attachmentBusy = inst.uploadQueueCount > 0;
                view().paintAttachments(inst);
                syncSendButton(inst);
            }
        });
        return inst.attachmentTask;
    }

    // --- Forwarded attachments ----------------------------------------------

    const forwardPending = inst => inst.forwardSources.some(item => !inst.forwardCopied.has(item.attachmentId) && !inst.forwardSkipped.has(item.attachmentId));

    function skipForwardAttachment(inst, attachmentId) {
        const item = inst.forwardSources.find(candidate => candidate.attachmentId === String(attachmentId));
        if (!item || inst.forwardCopying || editingLocked(inst)) return;
        inst.forwardSkipped.add(item.attachmentId);
        view().paintForwardCopy(inst);
        setStatus(inst, t(inst.ctx, 'forward_attachment_skipped'));
    }

    async function reconcileForwardDraft(inst) {
        if (!inst.draft.id || typeof inst.api.draft !== 'function') return;
        try {
            const result = await inst.api.draft(inst.draft.id);
            const current = result && result.draft ? result.draft : result;
            if (current && current.id) {
                inst.draft = Object.assign({}, inst.draft, current);
                view().paintAttachments(inst);
            }
        } catch (_) { /* Keep the draft and attachment status visible for manual reconciliation. */ }
    }

    async function copyForwardAttachments(inst) {
        inst.forwardCopying = true;
        view().paintForwardCopy(inst);
        try {
            await inst.editorPromise;
            if (!inst.draft.id) await save(inst, { once: true });
            for (const item of inst.forwardSources) {
                if (inst.forwardSkipped.has(item.attachmentId)) continue;
                if (!inst.forwardCopied.has(item.attachmentId)) await copyForwardAttachment(inst, item.attachmentId, true);
                if (!inst.forwardCopied.has(item.attachmentId)) break;
            }
        } catch (error) {
            setStatus(inst, errorText(inst, error), true);
        } finally {
            inst.forwardCopying = false;
            view().paintForwardCopy(inst);
            if (!inst.disposed && !inst.draftConflict && inst.savedGeneration < inst.editGeneration) {
                try { await save(inst, { once: true }); } catch (error) { saveFailed(inst, error); }
            }
        }
    }

    async function copyForwardAttachment(inst, attachmentId, fromQueue) {
        const item = inst.forwardSources.find(candidate => candidate.attachmentId === String(attachmentId));
        if (!item || editingLocked(inst) && !fromQueue || inst.forwardCopied.has(item.attachmentId) || inst.forwardCopying && !fromQueue) return;
        if (!fromQueue) inst.forwardCopying = true;
        view().paintForwardCopy(inst);
        const task = (async () => {
            try {
                if (!inst.draft.id) await save(inst, { once: true });
                if (!inst.draft.id) throw new Error('draft_missing');
                await exclusive(inst, async () => {
                    const result = await inst.api.copyMessageAttachment(inst.draft.id, inst.draft.revision, item.messageId, item.attachmentId);
                    const updated = result && result.draft ? result.draft : result;
                    if (!updated || updated.revision == null || !Array.isArray(updated.attachments)) throw new Error('draft_invalid_response');
                    takeDraft(inst, updated);
                });
                inst.forwardCopied.add(item.attachmentId);
                view().paintAttachments(inst);
            } catch (error) {
                await exclusive(inst, () => reconcileForwardDraft(inst));
                setStatus(inst, errorText(inst, error), true);
            } finally {
                if (!fromQueue) inst.forwardCopying = false;
                view().paintForwardCopy(inst);
            }
        })();
        if (fromQueue) await task;
        else {
            inst.forwardCopyPromise = task;
            await task;
            // The queue stopped at the failure: with that one through, the others follow by themselves.
            if (inst.forwardCopied.has(item.attachmentId) && !inst.disposed) {
                setStatus(inst, '');
                if (forwardPending(inst)) { inst.forwardCopyPromise = copyForwardAttachments(inst); await inst.forwardCopyPromise; }
            }
        }
    }

    window.MailerComposeDraft = {
        connect, emailList, validAddress, validRecipient, cleanHtml, normalizeHTML, previewHTML, keepsForeignHTML, errorText, setStatus, paintSaveState,
        snapshot, dirty, changed, save, saveSafely, saveOnLeave, renderDraftConflict, setDraftConflict, resolveDraftConflict, reloadLatestDraft, removeConflictAttachment,
        trackUpload, queueUpload, retryFailedUpload, removeFailedUpload, removeAttachment, forwardPending, skipForwardAttachment, copyForwardAttachments, copyForwardAttachment
    };
})();

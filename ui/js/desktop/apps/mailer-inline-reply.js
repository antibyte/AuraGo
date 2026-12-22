// Mailer replies from the conversation: one composer inside the open mail. Its draft is kept when the
// mail is left and shown again when the mail is opened.
(function () {
    'use strict';

    function mount(inst) {
        const kept = new Map();                 // thread id -> { draftId, type, messageId, auto, ready }
        const leaving = new Set();              // composers that still save on their way out
        let box = null, composer = null, serial = 0, opening = 0;

        const unsaved = current => !!current && !current.committed && (current.savedGeneration !== current.editGeneration
            || current.uploadQueueCount > 0 || !!current.attachmentBusy || !!current.forwardCopying);
        const dirty = () => unsaved(composer) || [...leaving].some(unsaved);
        const column = () => inst.host.querySelector('[data-reader-column]');
        const untouched = current => current.fresh && current.editGeneration === current.baseline && !current.uploadQueueCount && !current.attachmentBusy;

        // A new answer nobody wrote in is no draft worth keeping.
        async function forget(current) {
            clearTimeout(current.saveTimer);
            clearTimeout(current.retryTimer);
            current.savedGeneration = current.editGeneration;
            await current.saveQueue.catch(() => {});
            if (current.draft.id) await current.api.deleteDraft(current.draft).catch(() => {});
        }

        function release(node, current) {
            window.MailerCompose.dispose(node.dataset.inlineReply);
            node.remove();
            leaving.delete(current);
        }

        // The box leaves the page at once; saving goes on out of sight and then it is taken apart.
        function close({ auto = true } = {}) {
            opening++;
            if (!box) return;
            const node = box, current = composer, threadId = node.dataset.thread;
            box = composer = null;
            node.parentElement?.classList.remove('has-inline');
            if (current.committed || current.sending || current.discarding) {
                kept.delete(threadId);
                release(node, current);
                return;
            }
            node.hidden = true;
            inst.mailerRoot.append(node);
            leaving.add(current);
            const entry = { type: node.dataset.replyType, messageId: node.dataset.message, draftId: current.draft.id || '', auto };
            const drop = untouched(current);
            if (drop) kept.delete(threadId); else kept.set(threadId, entry);
            entry.ready = (async () => {
                try {
                    if (drop) { await forget(current); return; }
                    await Promise.all([current.uploadTask, current.forwardCopyPromise, current.attachmentTask]);
                    if (unsaved(current)) await window.MailerCompose.save(current);
                } catch (_) { /* the composer keeps retrying nothing; its last state is saved on dispose */ }
                finally {
                    entry.draftId = current.draft.id || '';
                    release(node, current);
                    paintBar();
                }
            })();
        }

        const paintBar = () => { if (!inst.disposed) inst.paint.now('reader'); };

        function done(kind, source) {
            if (source !== composer) return;
            const draft = source.draft, accountId = source.accountId, replyType = box.dataset.replyType, threadId = box.dataset.thread;
            if (kind === 'close') { close({ auto: false }); paintBar(); inst.reader.focus(); return; }
            opening++;
            const node = box;
            box = composer = null;
            node.parentElement?.classList.remove('has-inline');
            kept.delete(threadId);
            release(node, source);
            if (kind === 'detach') inst.app.openCompose({ draft, accountId, replyType });
            else if (kind === 'sent' || kind === 'outbox') inst.app.scheduleRefresh();
            paintBar();
            inst.reader.focus();
        }

        function reveal(node) {
            const scroller = node.closest('[data-reader-content]');
            if (!scroller) return;
            const outer = scroller.getBoundingClientRect(), own = node.getBoundingClientRect();
            const low = own.bottom - outer.bottom + 14;
            if (low > 0) scroller.scrollBy({ top: Math.min(low, own.top - outer.top - 12), behavior: window.MailerFeedback.reduced() ? 'auto' : 'smooth' });
        }

        function place(options, info) {
            const target = column();
            box = document.createElement('div');
            box.className = 'vd-mailer-inline';
            box.dataset.inlineReply = `${inst.windowId}:inline:${++serial}`;
            box.dataset.replyType = info.type;
            box.dataset.thread = inst.activeThread;
            box.dataset.message = info.messageId || '';
            target.classList.add('has-inline');
            target.append(box);
            const ctx = Object.assign({}, inst.ctx, { state: inst.state, readonly: inst.state.readonly });
            const before = document.activeElement;
            const mounted = composer = window.MailerCompose.render(box, box.dataset.inlineReply, ctx, Object.assign(options, { inline: true, onDone: done }));
            mounted.fresh = !options.draft?.id;
            mounted.baseline = mounted.editGeneration;
            const node = box;
            // Coming back to a mail must not take the keyboard from the list or the reader.
            if (info.quiet && node.contains(document.activeElement) && before?.isConnected) before.focus({ preventScroll: true });
            mounted.ready = mounted.editorPromise.then(() => {
                if (mounted !== composer) return;
                mounted.baseline = mounted.editGeneration;
                if (info.quiet) return;
                reveal(node);
                const active = document.activeElement;
                if (mounted.recipients.to.length && !node.contains(active)) (mounted.editorView || node.querySelector('[data-body-fallback]'))?.focus();
            });
            if (!info.quiet) reveal(node);
            return mounted;
        }

        function resumable(threadId) {
            const entry = kept.get(threadId);
            if (entry) return entry;
            const thread = inst.activeThreadData;
            if (!thread || thread.id !== threadId) return null;
            const ids = new Set((thread.messages || []).map(message => message.message_id).filter(Boolean));
            const queued = new Set((inst.outbox || []).filter(item => item.status !== 'cancelled').map(item => item.draft_id));
            const draft = (inst.drafts || []).find(item => item.in_reply_to && ids.has(item.in_reply_to) && item.account_id === thread.account_id && !queued.has(item.id));
            return draft ? { draftId: draft.id, type: 'reply', messageId: '', auto: true, ready: null } : null;
        }

        async function load(entry, info) {
            const ticket = ++opening, threadId = inst.activeThread;
            await entry.ready;
            if (!entry.draftId) return false;
            let draft;
            try { draft = await inst.api.draft(entry.draftId); }
            catch (_) { if (kept.get(threadId) === entry) kept.delete(threadId); paintBar(); return false; }
            if (ticket !== opening || inst.disposed || inst.activeThread !== threadId || box || !column()) return true;
            const options = inst.app.composeOptions({ draft, replyType: entry.type });
            if (!options) return true;
            kept.delete(threadId);
            place(options, Object.assign({ type: entry.type, messageId: entry.messageId }, info));
            return true;
        }

        function fresh(type, messageId) {
            const thread = inst.activeThreadData;
            if (!thread || !column()) return false;
            const source = messageId ? (thread.messages || []).find(item => String(item.id) === String(messageId)) : null;
            if (messageId && !source) return false;
            const options = inst.app.composeOptions({ replyType: type, thread: source ? Object.assign({}, thread, { subject: source.subject, messages: [source] }) : thread });
            if (!options) return false;
            place(options, { type, messageId });
            return true;
        }

        // messageId: reply to that message of the open conversation, else to the newest one.
        // The same request again only brings the box back into view.
        async function open(type, messageId) {
            const threadId = inst.activeThread;
            if (!inst.activeThreadData) return false;
            if (box && box.dataset.replyType === type && box.dataset.message === String(messageId || '')) {
                reveal(box);
                (composer.editorView || box.querySelector('[data-recipient-input="to"]'))?.focus();
                return true;
            }
            if (box) close();
            const entry = kept.get(threadId);
            if (entry && entry.type === type && String(entry.messageId || '') === String(messageId || '') && await load(entry, {})) return true;
            if (inst.activeThread !== threadId || box) return false;
            return fresh(type, messageId);
        }

        // The reply field of a mail whose draft was closed reopens that draft.
        function resume() {
            const entry = kept.get(inst.activeThread);
            return entry ? load(entry, {}) : Promise.resolve(false);
        }

        // Called once when a conversation appears.
        async function restore() {
            const entry = resumable(inst.activeThread);
            if (box || !entry || !entry.auto || inst.state.readonly || !inst.app.can(inst.activeThreadData, 'send')) return;
            await load(entry, { quiet: true });
        }

        // Puts a suggested answer above the quote of the reply.
        async function suggest(type, text) {
            const threadId = inst.activeThread;
            if (!await open(type) || inst.activeThread !== threadId || !composer) return;
            const current = composer;
            await current.ready;
            if (current !== composer || !current.setMarkdown) return;
            const body = String(current.markdown() || '').replace(/^\s+/, '');
            current.setMarkdown(body ? text + '\n\n' + body : text);
            current.bodyChanged = true;
            window.MailerComposeDraft.changed(current);
            reveal(box);
            current.editorView?.focus();
        }

        function detach() {
            const button = box?.querySelector('[data-inline-detach]');
            button?.click();
            return !!button;
        }

        async function saveAll() {
            for (const current of [composer, ...leaving]) {
                if (!current) continue;
                await Promise.all([current.uploadTask, current.forwardCopyPromise, current.attachmentTask]);
                if (unsaved(current)) await window.MailerCompose.save(current);
            }
        }

        function dispose() {
            opening++;
            inst.host.querySelectorAll('[data-inline-reply]').forEach(node => { window.MailerCompose.dispose(node.dataset.inlineReply); node.remove(); });
            box = composer = null;
            kept.clear();
            leaving.clear();
        }

        return {
            open, resume, restore, suggest, close, detach, saveAll, dispose, isDirty: dirty,
            current: () => composer,
            // The kept draft of a conversation that is not shown in the box right now.
            keptFor: threadId => kept.get(threadId)?.type || ''
        };
    }

    window.MailerInlineReply = { mount };
})();

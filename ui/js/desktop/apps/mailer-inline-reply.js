// Mailer replies from the conversation: one composer inside the open mail.
(function () {
    'use strict';

    function mount(inst) {
        let box = null, composer = null, serial = 0;

        const dirty = () => !!composer && !composer.committed && (composer.savedGeneration !== composer.editGeneration
            || composer.uploadQueueCount > 0 || !!composer.attachmentBusy || !!composer.forwardCopying);

        // Disposing saves what was typed, so nothing is lost when the conversation goes away.
        function close() {
            if (!box) return;
            const key = box.dataset.inlineReply;
            box.parentElement?.classList.remove('has-inline');
            window.MailerCompose.dispose(key);
            box.remove();
            box = composer = null;
        }

        function done(kind, source) {
            if (source !== composer) return;
            const draft = source.draft, accountId = source.accountId, replyType = box.dataset.replyType;
            close();
            if (kind === 'detach') inst.app.openCompose({ draft, accountId, replyType });
            else if (kind === 'sent' || kind === 'outbox') inst.app.scheduleRefresh();
        }

        // messageId: reply to that message of the open conversation, else to the newest one.
        function open(type, messageId) {
            const thread = inst.activeThreadData;
            const body = inst.host.querySelector('[data-reader-content]');
            if (!thread || !body) return false;
            const source = messageId ? (thread.messages || []).find(item => String(item.id) === String(messageId)) : null;
            if (messageId && !source) return false;
            const options = inst.app.composeOptions({ replyType: type, thread: source ? Object.assign({}, thread, { subject: source.subject, messages: [source] }) : thread });
            if (!options) return false;
            close();
            box = document.createElement('div');
            box.className = 'vd-mailer-inline';
            box.dataset.inlineReply = `${inst.windowId}:inline:${++serial}`;
            box.dataset.replyType = type;
            body.classList.add('has-inline');
            body.append(box);
            const ctx = Object.assign({}, inst.ctx, { state: inst.state, readonly: inst.state.readonly });
            composer = window.MailerCompose.render(box, box.dataset.inlineReply, ctx, Object.assign(options, { inline: true, onDone: done }));
            box.scrollIntoView({ block: 'nearest' });
            return true;
        }

        function detach() {
            const button = box?.querySelector('[data-inline-detach]');
            button?.click();
            return !!button;
        }

        async function saveAll() {
            const current = composer;
            if (!current) return;
            await Promise.all([current.uploadTask, current.forwardCopyPromise, current.attachmentTask]);
            if (composer === current && dirty()) await window.MailerCompose.save(current);
        }

        return { open, close, detach, current: () => composer, isDirty: dirty, saveAll, dispose: close };
    }

    window.MailerInlineReply = { mount };
})();

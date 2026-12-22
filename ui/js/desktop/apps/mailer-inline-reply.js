// Mailer replies from the conversation. Replying opens a composer window of its own.
(function () {
    'use strict';

    function mount(inst) {
        // messageId: reply to that message of the open conversation, else to the newest one.
        function open(type, messageId) {
            const thread = inst.activeThreadData;
            if (!thread) return false;
            const source = messageId ? (thread.messages || []).find(item => String(item.id) === String(messageId)) : null;
            if (messageId && !source) return false;
            inst.app.openCompose({ replyType: type, thread: source ? Object.assign({}, thread, { subject: source.subject, messages: [source] }) : thread });
            return true;
        }

        return {
            open,
            detach: () => false,
            current: () => null,          // the composer of the conversation, once there is one
            saveAll: () => Promise.resolve(),
            dispose() {}
        };
    }

    window.MailerInlineReply = { mount };
})();

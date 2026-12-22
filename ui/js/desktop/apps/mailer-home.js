// Mailer home: what the reader and the list show when there is nothing to read.
(function () {
    'use strict';

    const HANDLED_KEY = 'aurago.desktop.mailer.handled';

    const today = () => new Date().toLocaleDateString('sv');

    function handled() {
        try {
            const value = JSON.parse(localStorage.getItem(HANDLED_KEY) || '{}');
            return value.day === today() ? Math.max(0, Number(value.count) || 0) : 0;
        } catch (_) { return 0; }
    }

    function mount(inst) {
        const V = window.MailerViews, { esc } = V;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);

        function overview() {
            return `<div class="vd-mailer-empty-reader"><span class="vd-mailer-empty-badge" aria-hidden="true">${window.MailerIcons.icon('inbox', 28)}</span><p>${esc(t(inst.ctx, 'select_message'))}</p></div>`;
        }

        function zero() {
            return V.emptyState(esc, { title: t(inst.ctx, 'empty_title'), hint: t(inst.ctx, 'empty_view_' + inst.view) });
        }

        // Mails dealt with today, for the empty inbox.
        function countHandled(delta) {
            const count = Math.max(0, handled() + (Number(delta) || 0));
            try { localStorage.setItem(HANDLED_KEY, JSON.stringify({ day: today(), count })); } catch (_) {}
            return count;
        }

        return { overview, zero, countHandled };
    }

    window.MailerHome = { mount };
})();

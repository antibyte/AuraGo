// The place the composer turns into after "send": countdown with undo, then what really happened.
(function () {
    'use strict';

    const esc = value => window.MailerViews.esc(value);
    const t = (ctx, key, values) => window.MailerViews.t(ctx, key, values);

    // --- Sending scene ------------------------------------------------------

    const SCENE = {
        waiting: ['compose_scene_waiting', 'compose_done'], checking: ['compose_scene_checking', 'compose_done'],
        sent: ['compose_scene_sent', 'compose_done'], failed: ['compose_scene_failed', 'compose_open_outbox'],
        unknown: ['compose_scene_unknown', 'compose_open_outbox'], outbox: ['compose_scene_outbox', 'compose_open_outbox'],
        scheduled: ['compose_scene_scheduled', 'compose_done']
    };

    const REASONS = {
        account_unavailable: 'outbox_why_account', message_too_large: 'outbox_why_size',
        attachment_unavailable: 'outbox_why_attachment', provider_rejected: 'outbox_why_rejected'
    };

    // options: ctx, item, names, inline, when (a scheduled send), outbox() -> items, undo() (throws when
    // it did not work), done('sent' | 'undone' | 'outbox'). "Sent" appears only once the outbox says so.
    function sendScene(host, options) {
        const { ctx } = options;
        let { item, when } = options, reason = '';
        let until = item.undo_until && !when ? new Date(item.undo_until).getTime() : 0;
        const inside = { pointer: false, focus: false };
        let phase = '', timer = 0, closeTimer = 0, tries = 0, ended = false, start = null;
        host.innerHTML = `<section class="vd-mailer-sending${options.inline ? ' is-inline' : ''}" data-send-undo>
            ${options.inline ? '' : `<div class="vd-mailer-sending-art" aria-hidden="true">${window.MailerFeedback.skyArt({ loop: true })}</div>`}
            <div class="vd-mailer-sending-copy"><h2 tabindex="-1" role="status"></h2><p>${options.names ? esc(t(ctx, 'compose_scene_to', { names: options.names })) : ''}</p><p class="vd-mailer-sending-error" role="alert" hidden></p></div>
            <div class="vd-mailer-sending-actions">
                <button type="button" class="vd-mailer-button vd-mailer-primary" data-send-retry hidden>${esc(t(ctx, 'compose_send_again'))}</button>
                <button type="button" class="vd-mailer-button" data-undo-send><span class="vd-mailer-ringcard-count" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="10" pathLength="1"/></svg><b data-send-undo-copy></b></span><span>${esc(t(ctx, 'undo'))}</span></button>
                <button type="button" class="vd-mailer-button vd-mailer-primary" data-send-done></button></div></section>`;
        const root = host.firstElementChild, title = root.querySelector('h2'), undo = root.querySelector('[data-undo-send]');
        const done = root.querySelector('[data-send-done]'), number = root.querySelector('[data-send-undo-copy]'), ring = root.querySelectorAll('circle')[1];
        const counter = number.parentElement, error = root.querySelector('.vd-mailer-sending-error');
        const retry = root.querySelector('[data-send-retry]');

        function stop() { clearTimeout(timer); clearTimeout(closeTimer); }
        function finish(kind) { if (ended) return; ended = true; stop(); options.done(kind); }

        function show(next) {
            phase = next;
            root.dataset.phase = next;
            title.textContent = t(ctx, SCENE[next][0], { time: when });
            done.textContent = t(ctx, SCENE[next][1]);
            const undoable = next === 'waiting' || next === 'scheduled';
            const lost = !undoable && undo.contains(document.activeElement);
            undo.hidden = !undoable;
            counter.hidden = next !== 'waiting';
            if (lost) title.focus({ preventScroll: true });
            // The server takes back only a send that certainly failed, so this cannot send twice.
            retry.hidden = !(next === 'failed' && options.retry);
            done.classList.toggle('vd-mailer-primary', retry.hidden);
            // The heading already says it was not sent: without a known reason, say what helps.
            error.textContent = next === 'failed' ? t(ctx, REASONS[reason] || 'compose_retry_hint') : '';
            error.hidden = next !== 'failed';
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
            if (['sent', 'failed', 'unknown'].includes(entry?.status)) { reason = entry.error || ''; show(entry.status); return; }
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
        retry.addEventListener('click', async () => {
            if (phase !== 'failed' || retry.disabled) return;
            retry.disabled = true;
            try {
                const again = await options.retry();
                if (ended) return;
                item = again; when = ''; tries = 0; undo.disabled = false;
                until = new Date(again.undo_until).getTime() || 0;
                title.focus({ preventScroll: true });
                if (until > Date.now()) { show('waiting'); count(); }
                else { show('checking'); check(); }
            } catch (failure) {
                if (ended) return;
                // Somebody else (the outbox) has already sent it again: follow that send.
                if (failure?.status === 409) { tries = 0; show('checking'); check(); }
                else { error.textContent = t(ctx, 'action_failed'); error.hidden = false; }
            } finally {
                retry.disabled = false;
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

        if (when) show('scheduled');
        else if (until > Date.now()) { show('waiting'); count(); }
        else { show('checking'); check(); }
        title.focus({ preventScroll: true });          // not on "undo": a second Enter would take the mail back
        return { dispose() { ended = true; stop(); } };
    }

    window.MailerComposeScene = { sendScene };
})();

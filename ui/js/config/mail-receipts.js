/* Metadata-only mail delivery accounting. Explicit resolution never sends mail. */
(function () {
    'use strict';
    window.mountMailReceiptsCard = function (root) {
        if (!root || !root.isConnected) return;
        const lifetime = new AbortController();
        const labels = (key, values) => t('config.mail_receipts.' + key, values);
        const element = (tag, text, className) => {
            const node = document.createElement(tag);
            if (text !== undefined) node.textContent = text;
            if (className) node.className = className;
            return node;
        };
        const stop = () => lifetime.abort();
        window.addEventListener('cfg:section-leave', stop, { once: true, signal: lifetime.signal });
        window.addEventListener('pagehide', stop, { once: true, signal: lifetime.signal });
        const help = element('p', labels('help'), 'field-help');
        help.id = 'config-mail-receipts-help';
        root.append(element('h3', labels('title')), help);
        const occupancy = element('p');
        const controls = element('div', undefined, 'cfg-action-row');
        const filterLabel = element('label', labels('channel') + ' ');
        const filter = element('select', undefined, 'field-select');
        filter.setAttribute('aria-describedby', help.id);
        filter.append(new Option(labels('all'), ''));
        const channelNames = { ntfy: 'ntfy', pushover: 'Pushover', telegram: 'Telegram', whatsapp: 'WhatsApp', discord: 'Discord', push: 'Web Push', telnyx: 'Telnyx', cyd: 'CYD', legacy: labels('legacy') };
        Object.entries(channelNames).forEach(([id, name]) => filter.append(new Option(name, id)));
        filterLabel.append(filter);
        const refresh = element('button', labels('refresh'), 'btn btn-secondary');
        refresh.type = 'button';
        controls.append(filterLabel, refresh);
        const status = element('p');
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        const scroll = element('div');
        scroll.style.overflowX = 'auto';
        const table = element('table', undefined, 'cfg-table');
        const head = element('thead');
        const heading = element('tr');
        ['channel', 'time', 'status', 'actions'].forEach(key => {
            const cell = element('th', labels(key));
            cell.scope = 'col';
            heading.append(cell);
        });
        head.append(heading);
        const body = element('tbody');
        table.append(head, body);
        scroll.append(table);
        const more = element('button', labels('more'), 'btn btn-secondary');
        more.id = 'config-mail-receipts-more';
        more.type = 'button';
        more.hidden = true;
        root.append(occupancy, controls, status, scroll, more);
        let busy = false;
        let cursor = '';
        const connected = () => root.isConnected && !lifetime.signal.aborted;
        const lock = value => {
            busy = value;
            root.setAttribute('aria-busy', String(value));
            root.querySelectorAll('button,select').forEach(node => { node.disabled = value || node.dataset.active === 'true'; });
        };
        const timestamp = raw => {
            const date = new Date(raw);
            return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
        };
        const resolve = async (receipt, resolution) => {
            const allowed = receipt.status === 'unknown' || (receipt.status === 'sent' && resolution === 'not_sent');
            if (busy || !allowed) return;
            const target = labels('target', {
                channel: channelNames[receipt.channel] || labels('legacy'),
                time: timestamp(receipt.attempted_at),
                receipt: String(receipt.id || '').slice(0, 12)
            });
            const confirmed = await showConfirm(target + labels(resolution === 'sent' ? 'confirm_sent' : 'confirm_not_sent'));
            if (!confirmed || !connected() || busy) return;
            lock(true);
            status.textContent = labels('loading');
            let uncertain = false;
            try {
                const response = await fetch('/api/mail-notifications/receipts/' + encodeURIComponent(receipt.id) + '/resolve', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ revision: receipt.revision, resolution }), signal: lifetime.signal
                });
                uncertain = !response.ok;
            } catch (error) {
                if (!connected()) return;
                uncertain = true;
            } finally {
                if (connected()) lock(false);
            }
            // A lost reply is reconciled by reading; never replay the mutation.
            await load(false, uncertain ? labels('reread') : labels('resolved'));
        };
        const row = receipt => {
            const tr = element('tr');
            tr.append(element('td', channelNames[receipt.channel] || labels('legacy')), element('td', timestamp(receipt.attempted_at)));
            const state = element('td', labels(receipt.status === 'active' ? 'active' : receipt.status === 'sent' ? 'sent' : 'unknown'));
            if (receipt.status === 'sent' && receipt.expires_at) state.append(element('small', ' · ' + labels('expires') + ' ' + timestamp(receipt.expires_at)));
            const actions = element('td');
            const resolutions = receipt.status === 'unknown' ? ['sent', 'not_sent'] : receipt.status === 'sent' ? ['not_sent'] : [];
            resolutions.forEach(resolution => {
                const label = receipt.status === 'sent' ? 'correct_not_sent' : resolution === 'sent' ? 'mark_sent' : 'mark_not_sent';
                const button = element('button', labels(label), 'btn btn-secondary');
                button.type = 'button';
                button.addEventListener('click', () => resolve(receipt, resolution));
                actions.append(button);
            });
            if (!resolutions.length) actions.append(element('span', labels('actions_none')));
            tr.append(state, actions);
            return tr;
        };
        async function load(append, notice) {
            if (busy || !connected()) return;
            const restoreFilterFocus = document.activeElement === filter;
            lock(true);
            status.textContent = labels('loading');
            try {
                const query = new URLSearchParams({ limit: '50' });
                if (filter.value) query.set('channel', filter.value);
                if (append && cursor) query.set('cursor', cursor);
                const response = await fetch('/api/mail-notifications/receipts?' + query, { cache: 'no-store', signal: lifetime.signal });
                if (!response.ok) throw new Error('receipt_read_failed');
                const page = await response.json();
                if (!connected()) return;
                if (!append) body.replaceChildren();
                (page.receipts || []).forEach(receipt => body.append(row(receipt)));
                occupancy.textContent = (page.channels || []).map(usage => (channelNames[usage.channel] || labels('legacy')) + ': ' + Number(usage.count) + (usage.limit ? '/' + Number(usage.limit) : '')).join(' · ');
                cursor = page.next_cursor || '';
                more.hidden = !cursor;
                status.textContent = notice || (body.children.length ? '' : labels('empty'));
            } catch (error) {
                if (connected()) status.textContent = labels('error');
            } finally {
                if (connected()) {
                    lock(false);
                    // Disabling the focused select moves focus to the document body in Chrome.
                    // Restore only when focus stayed there; a deliberate Tab during the read wins.
                    if (restoreFilterFocus && document.activeElement === document.body && !filter.disabled) {
                        filter.focus({ preventScroll: true });
                    }
                }
            }
        }
        refresh.addEventListener('click', () => load(false));
        filter.addEventListener('change', () => load(false));
        more.addEventListener('click', () => load(true));
        void load(false);
    };
})();

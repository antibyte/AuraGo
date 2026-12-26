(function () {
    'use strict';
    const instances = new Map();
    const API = '/api/desktop/integrations/meshcore/messenger/';
    const encoder = new TextEncoder();
    const GROUP_GAP_SECONDS = 300;
    const ROW_STEP = 64; // Includes the gap between conversation buttons.
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const node = (tag, text, cls) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; };
    const tr = (s, key, vars) => s.context.t('desktop.meshcore_' + key, vars);

    const ICONS = {
        mesh: '<circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none"/><path d="M8.5 8.5a5 5 0 0 0 0 7"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M5.6 5.6a9 9 0 0 0 0 12.8"/><path d="M18.4 5.6a9 9 0 0 1 0 12.8"/>',
        chat: '<path d="M20 15a3 3 0 0 1-3 3H9l-5 3V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3z"/><path d="M8 8h8M8 12h5"/>',
        refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
        self: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
        settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/>',
        external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
        back: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
        info: '<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16"/><line x1="12" y1="7.5" x2="12.01" y2="7.5"/>',
        send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
        'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="17" y1="11" x2="23" y2="11"/>',
        hash: '<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>',
        search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.5" y2="16.5"/>',
        copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
        star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
        bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
        'bell-off': '<path d="M8.7 3.4A6 6 0 0 1 18 8c0 2 .4 3.8.9 5.3"/><path d="M6.3 6.3C6.1 6.9 6 7.4 6 8c0 7-3 9-3 9h14"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/><line x1="2" y1="2" x2="22" y2="22"/>',
        share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="13.5" x2="15.4" y2="17.5"/><line x1="15.4" y1="6.5" x2="8.6" y2="10.5"/>',
        trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
        eraser: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
        close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
        check: '<polyline points="20 6 9 17 4 12"/>',
        checks: '<polyline points="2 12.5 6.5 17 16 6"/><polyline points="11 16.5 12.5 18 22 7"/>',
        clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 13.5"/>',
        alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
        help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
        shield: '<path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z"/>',
        eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
        down: '<line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/>',
        qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
        megaphone: '<path d="m3 11 18-5v12L3 13v-2z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
        globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/>',
        lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
        tower: '<path d="M12 11v10"/><path d="M8 21h8"/><circle cx="12" cy="8" r="2"/><path d="M8.2 4.6a5.5 5.5 0 0 0 0 6.8"/><path d="M15.8 4.6a5.5 5.5 0 0 1 0 6.8"/>',
        room: '<path d="M3 21h18"/><path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17"/><line x1="14.5" y1="12" x2="14.51" y2="12"/>',
        sensor: '<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/>',
        route: '<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6"/>',
        spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16v4M17 18h4"/>'
    };
    const SEND_STATE_ICONS = { sending: 'clock', queued: 'clock', device_accepted: 'check', delivered: 'checks', not_sent: 'close', outcome_unknown: 'alert', unknown: 'help' };
    // Healthy states stay icon-only in the bubble; problems keep their label visible.
    const QUIET_SEND_STATES = ['sending', 'queued', 'device_accepted', 'delivered'];
    const AVATAR_BADGES = { 2: 'tower', 3: 'room', 4: 'sensor' };
    const CONTACT_TYPES = { 1: 'companion', 2: 'repeater', 3: 'room', 4: 'sensor' };
    const RADAR = '<svg class="mc-radar" viewBox="0 0 200 200" aria-hidden="true"><circle class="mc-radar-ring" cx="100" cy="100" r="34"/><circle class="mc-radar-ring" cx="100" cy="100" r="62"/><circle class="mc-radar-ring" cx="100" cy="100" r="90"/><circle class="mc-radar-pulse" cx="100" cy="100" r="34"/><path class="mc-radar-links" d="M100 100 148 60M100 100 50 72M100 100 130 152M148 60 178 106M50 72 32 128M130 152 74 164M178 106 130 152"/><g class="mc-radar-nodes"><circle cx="148" cy="60" r="5.5"/><circle cx="50" cy="72" r="4.5"/><circle cx="130" cy="152" r="5"/><circle cx="178" cy="106" r="3.5"/><circle cx="32" cy="128" r="3.5"/><circle cx="74" cy="164" r="3"/></g><circle class="mc-radar-core" cx="100" cy="100" r="10"/></svg>';

    const icon = name => `<svg class="mc-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
    function iconEl(name, cls) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('class', 'mc-icon' + (cls ? ' ' + cls : ''));
        svg.innerHTML = ICONS[name] || '';
        return svg;
    }

    const iconBtn = (s, key, action, iconName, cls = 'mc-icon-btn') => `<button type="button" class="${cls}" data-mc="${action}" aria-label="${esc(tr(s, key))}" title="${esc(tr(s, key))}">${icon(iconName)}</button>`;
    const heroMarkup = (art, text, hint) => `<div class="mc-empty mc-empty-hero"><span class="mc-empty-art" aria-hidden="true">${art}</span><p>${esc(text)}</p>${hint ? `<span class="mc-empty-hint">${esc(hint)}</span>` : ''}</div>`;

    function hueOf(value) { let h = 0; const str = String(value || ''); for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360; return h; }
    function initials(c) {
        const words = String(c.name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean).map(word => [...word]);
        if (!words.length) return c.kind === 'unknown' ? '?' : String(c.target || '?').slice(0, 2).toUpperCase();
        return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2).join('')).toLocaleUpperCase();
    }
    function fillAvatar(el, c) {
        const channel = c.kind === 'channel';
        el.replaceChildren();
        el.classList.toggle('mc-avatar-channel', channel);
        el.append(channel ? iconEl({ public: 'globe', private: 'lock' }[c.channel_kind] || 'hash') : document.createTextNode(initials(c)));
        const badge = !channel && c.kind !== 'unknown' && AVATAR_BADGES[c.type];
        if (badge) { const mark = node('span', undefined, 'mc-avatar-badge'); mark.append(iconEl(badge)); el.append(mark); }
        el.style.setProperty('--mc-avatar-hue', String(hueOf(channel ? c.name || c.target : c.target)));
        return el;
    }
    function avatarEl(c, cls) { const el = node('span', undefined, 'mc-avatar' + (cls ? ' ' + cls : '')); el.setAttribute('aria-hidden', 'true'); return fillAvatar(el, c); }
    // LoRa SNR bands: above +5 dB is excellent, below -10 dB is close to the demodulation floor.
    function signalEl(snr) {
        const level = snr > 5 ? 4 : snr > 0 ? 3 : snr > -5 ? 2 : snr > -10 ? 1 : 0;
        const el = node('span', undefined, 'mc-signal'); el.dataset.level = String(level); el.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < 4; i++) el.append(node('i'));
        return el;
    }
    const relativeDays = (() => { try { return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }); } catch (_) { return null; } })();
    function daysAgo(at) { const day = value => { const d = new Date(value); d.setHours(0, 0, 0, 0); return d.getTime(); }; return Math.round((day(Date.now()) - day(at * 1000)) / 86400000); }
    function dayLabel(at) {
        const diff = daysAgo(at), date = new Date(at * 1000);
        if (relativeDays && diff >= 0 && diff < 2) { const text = relativeDays.format(-diff, 'day'); return text.charAt(0).toLocaleUpperCase() + text.slice(1); }
        if (diff > 0 && diff < 7) return date.toLocaleDateString(undefined, { weekday: 'long' });
        return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
    }
    function listTime(at) {
        const diff = daysAgo(at), date = new Date(at * 1000);
        if (diff <= 0) return formatTime(at);
        if (diff === 1 && relativeDays) return relativeDays.format(-1, 'day');
        return date.toLocaleDateString(undefined, diff < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' });
    }
    function timeEl(at, text) { const el = node('time', text); const date = new Date(at * 1000); el.dateTime = date.toISOString(); el.title = date.toLocaleString(); return el; }
    const fingerprint = key => key && key.length > 12 ? key.slice(0, 6) + '…' + key.slice(-4) : String(key || '');

    async function request(s, path, body) {
        const controller = new AbortController();
        s.requests.add(controller);
        const timer = setTimeout(() => controller.abort(), 25000);
        try {
            const response = await fetch(API + path, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
                headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
            const data = await response.json();
            if (!response.ok) { const error = new Error('request_failed'); error.code = data.error || 'operation_failed'; error.device = data.device; throw error; }
            return data;
        } catch (error) {
            if (error.name === 'AbortError') error.code = 'timeout';
            throw error;
        } finally { clearTimeout(timer); s.requests.delete(controller); }
    }

    function errorText(s, error) {
        const known = ['invalid_request', 'invalid_text', 'invalid_target', 'invalid_contact', 'invalid_channel', 'invalid_invitation', 'unsupported_invitation', 'contact_exists', 'channels_full', 'binding_required', 'not_connected', 'busy', 'idempotency_conflict', 'send_ledger_full', 'outcome_unknown', 'config_unavailable', 'message_unavailable', 'timeout', 'admin_required', 'unauthorized', 'permission_denied', 'settings_conflict', 'invalid_settings', 'unsupported', 'diagnostic_expired'];
        return tr(s, 'error_' + (known.includes(error.code) ? error.code : 'operation_failed'));
    }

    function render(host, windowId, context) {
        dispose(windowId);
        const s = { host, windowId, context, requests: new Set(), conversations: [], messages: [], revealed: new Map(), selected: '', filter: 'all', search: '', query: '', status: {}, generation: 0, disposed: false, sending: false, readSeq: 0, listView: null, messagesSig: '' };
        instances.set(windowId, s);
        host.innerHTML = `<div class="vd-meshcore mc-no-chat">
            <header class="mc-toolbar">
                <div class="mc-brand"><span class="mc-logo" data-mc-role="logo" aria-hidden="true">${icon('mesh')}</span><div class="mc-brand-copy"><strong>MeshCore</strong><span class="mc-brand-line"><span class="mc-status" data-mc-role="status" role="status"></span><span class="mc-node-name" data-mc-role="node-name"></span></span></div></div>
                <nav class="mc-app-nav" aria-label="MeshCore">${[['messages','messages','chat'],['device','self','self'],['settings','settings','settings']].map(([view,key,glyph]) => `<button type="button" data-mc="${key}" data-mc-view="${view}" aria-pressed="${view === 'messages'}" title="${esc(tr(s, view === 'device' ? 'device' : key))}">${icon(glyph)}<span>${esc(tr(s, view === 'device' ? 'device' : key))}</span></button>`).join('')}</nav>
                <div class="mc-actions mc-toolbar-actions">${iconBtn(s, 'refresh', 'refresh', 'refresh')}<a class="mc-link" href="/config#meshcore" target="_blank" rel="noopener" aria-label="${esc(tr(s, 'connection'))}" title="${esc(tr(s, 'connection'))}">${icon('external')}<span>${esc(tr(s, 'connection'))}</span></a></div>
            </header>
            <div class="mc-feedback" data-mc-role="error" role="alert" hidden></div>
            <div class="mc-body"><aside class="mc-sidebar"><div class="mc-sidebar-tools"><div class="mc-sidebar-heading"><h2>${esc(tr(s, 'conversations'))}</h2><span class="mc-count" data-mc-role="conversation-count"></span><div class="mc-heading-actions">${iconBtn(s, 'add_contact', 'add-contact', 'user-plus')}${iconBtn(s, 'add_channel', 'add-channel', 'hash')}</div></div><div class="mc-search">${icon('search')}<input type="search" data-mc-role="search" aria-label="${esc(tr(s, 'search'))}" placeholder="${esc(tr(s, 'search'))}"></div><div class="mc-filters" role="group" aria-label="${esc(tr(s, 'filter'))}">${['all', 'direct', 'channel', 'unread'].map(key => `<button type="button" data-mc="filter-${key}"><span>${esc(tr(s, key))}</span>${key === 'unread' ? '<span class="mc-filter-count" data-mc-role="unread-count" hidden></span>' : ''}</button>`).join('')}</div></div><nav class="mc-conversations" aria-label="${esc(tr(s, 'conversations'))}" data-mc-role="conversations"></nav></aside>
            <main class="mc-chat"><header class="mc-chat-head">${iconBtn(s, 'back', 'back', 'back', 'mc-icon-btn mc-back')}<span class="mc-avatar mc-avatar-sm" data-mc-role="peer-avatar" aria-hidden="true" hidden></span><div class="mc-chat-title"><strong data-mc-role="title">${esc(tr(s, 'choose'))}</strong><span data-mc-role="subtitle"></span></div><span class="mc-link-quality" data-mc-role="quality" hidden></span>${iconBtn(s, 'search_history', 'search-history', 'search')}${iconBtn(s, 'details', 'details', 'info')}</header>
            <div class="mc-history-search" data-mc-role="history-search" hidden><div class="mc-search">${icon('search')}<input type="search" data-mc-role="query" aria-label="${esc(tr(s, 'search_history'))}" placeholder="${esc(tr(s, 'search_history'))}"></div>${iconBtn(s, 'close', 'search-history', 'close')}</div>
            <div class="mc-chat-scroll"><div class="mc-messages" data-mc-role="messages" tabindex="0" aria-label="${esc(tr(s, 'messages'))}">${heroMarkup(RADAR, tr(s, 'choose'), tr(s, 'choose_hint'))}</div>
            <button type="button" class="mc-new" data-mc="latest" hidden>${icon('down')}<span>${esc(tr(s, 'new_messages'))}</span></button></div>
            <form class="mc-composer"><div class="mc-composer-row"><label class="mc-sr-only" for="mc-compose-${esc(windowId)}">${esc(tr(s, 'message'))}</label><textarea id="mc-compose-${esc(windowId)}" data-mc-role="compose" rows="2" maxlength="1200" placeholder="${esc(tr(s, 'message'))}"></textarea><button type="submit" class="mc-primary mc-send" data-mc-role="send" aria-label="${esc(tr(s, 'send'))}" title="${esc(tr(s, 'send'))}">${icon('send')}</button></div><div class="mc-compose-footer"><span class="mc-packets" data-mc-role="packets" title="${esc(tr(s, 'preview'))}" aria-hidden="true"><i></i><i></i><i></i></span><span class="mc-counter" data-mc-role="counter" aria-live="polite"></span><span class="mc-hint" data-mc-role="send-hint"></span></div><details class="mc-parts"><summary>${esc(tr(s, 'preview'))}</summary><div data-mc-role="parts"></div></details></form>
            </main><aside class="mc-detail" data-mc-role="detail" hidden></aside></div></div>`;
        s.root = host.firstElementChild;
        s.el = role => s.root.querySelector(`[data-mc-role="${role}"]`);
        s.deviceUI = window.MeshCoreDevice.create(s, { node, tr, iconEl, request, errorText, dialog, dialogButton, refresh, manage, selfDialog, updateComposer });
        s.el('conversations').append(skeletonList());
        s.root.querySelector('.mc-chat-head [data-mc="search-history"]').setAttribute('aria-expanded', 'false');
        s.root.addEventListener('click', event => { const el = event.target.closest('[data-mc]'); if (el) act(s, el.dataset.mc).catch(error => showError(s, error)); });
        s.el('search').addEventListener('input', event => { s.search = event.target.value; renderList(s); });
        s.el('query').addEventListener('input', event => { s.query = event.target.value; clearTimeout(s.searchTimer); s.searchTimer = setTimeout(() => loadMessages(s, false, true).catch(error => showError(s, error)), 300); });
        s.root.querySelector('form').addEventListener('submit', event => { event.preventDefault(); send(s); });
        s.el('compose').addEventListener('input', () => { saveDraft(s); updateComposer(s); });
        s.el('compose').addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) { event.preventDefault(); send(s); } });
        s.el('messages').addEventListener('scroll', () => { if (nearBottom(s)) { s.root.querySelector('[data-mc="latest"]').hidden = true; markRead(s); } });
        const list = s.el('conversations');
        list.addEventListener('scroll', () => renderListWindow(s), { passive: true });
        s.listResize = new ResizeObserver(() => renderListWindow(s));
        s.listResize.observe(list);
        list.addEventListener('keydown', event => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            const button = event.target.closest('.mc-conversation');
            if (!button || !s.listView) return;
            const count = s.listView.items.length;
            const next = (Number(button.dataset.index) + (event.key === 'ArrowDown' ? 1 : -1) + count) % count;
            event.preventDefault();
            renderListWindow(s, next);
        });
        s.root.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || event.defaultPrevented || s.root.querySelector('dialog[open]')) return;
            if (s.deviceUI.isOpen()) { s.deviceUI.close(); event.preventDefault(); }
            else if (!s.el('detail').hidden) { act(s, 'close-details'); event.preventDefault(); }
            else if (!s.el('history-search').hidden) { act(s, 'search-history').catch(error => showError(s, error)); event.preventDefault(); }
            else if (s.root.classList.contains('mc-has-chat')) { s.root.classList.remove('mc-has-chat'); event.preventDefault(); }
        });
        s.onChange = event => { const id = event.detail?.conversation_id; if (!id || id === s.selected) scheduleRefresh(s); else refresh(s, false).catch(error => showError(s, error)); };
        s.onVisible = () => { if (!document.hidden) scheduleRefresh(s); };
        document.addEventListener('aurago:meshcore-change', s.onChange);
        document.addEventListener('visibilitychange', s.onVisible);
        s.poll = setInterval(() => { if (!document.hidden && s.root.getClientRects().length) scheduleRefresh(s); }, 15000);
        updateComposer(s);
        refresh(s).then(() => { const id = context.conversation_id; if (id) selectConversation(s, id); }).catch(error => showError(s, error));
    }

    function showError(s, error) { if (!s.disposed) { s.el('error').hidden = false; s.el('error').textContent = errorText(s, error); } }
    function clearError(s) { s.el('error').hidden = true; s.el('error').textContent = ''; }
    function current(s) { return s.conversations.find(c => c.id === s.selected); }
    function nearBottom(s) { const el = s.el('messages'); return el.scrollHeight - el.scrollTop - el.clientHeight < 56; }
    function scheduleRefresh(s) { clearTimeout(s.refreshTimer); s.refreshTimer = setTimeout(() => refresh(s).catch(error => showError(s, error)), 120); }

    async function refresh(s, messages = true) {
        if (s.disposed || s.refreshing) return;
        const generation = s.generation;
        s.refreshing = true;
        s.root.querySelector('[data-mc="refresh"]').disabled = true;
        s.el('status').classList.add('mc-busy');
        try {
            const data = await request(s, 'bootstrap');
            if (s.disposed) return;
            s.status = data.status || {}; s.conversations = data.conversations || []; s.settings = data;
            const state = ['connected', 'connecting', 'disconnected', 'disabled', 'binding_required', 'binding_changed', 'updating', 'suspended', 'settings_uncertain'].includes(s.status.state) ? s.status.state : 'disconnected';
            s.el('status').textContent = tr(s, 'state_' + state);
            s.el('status').dataset.state = state;
            s.el('logo').dataset.state = state;
            s.el('node-name').textContent = s.status.name || '';
            s.canManage = state === 'connected' && !s.context.readonly;
            for (const action of ['add-contact', 'add-channel']) s.root.querySelectorAll(`[data-mc="${action}"]`).forEach(btn => { btn.disabled = !s.canManage; });
            renderList(s); renderHead(s); updateComposer(s);
            // A selection or search during bootstrap already started its own history read.
            if (messages && s.selected && generation === s.generation) await loadMessages(s);
        } finally {
            s.refreshing = false;
            if (!s.disposed) { s.root.querySelector('[data-mc="refresh"]').disabled = false; s.el('status').classList.remove('mc-busy'); }
        }
    }

    function renderList(s) {
        const list = s.el('conversations');
        const needle = s.search.toLocaleLowerCase();
        const items = s.conversations.filter(c => (s.filter === 'all' || s.filter === c.kind || s.filter === 'unread' && c.unread > 0) && (!needle || (c.name + ' ' + c.target + ' ' + c.preview).toLocaleLowerCase().includes(needle)));
        items.sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.last_at - a.last_at || a.name.localeCompare(b.name));
        s.el('conversation-count').textContent = String(items.length);
        const unreadCount = s.conversations.filter(c => c.unread > 0).length;
        s.el('unread-count').textContent = String(unreadCount); s.el('unread-count').hidden = !unreadCount;
        s.root.querySelectorAll('.mc-filters button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.mc === 'filter-' + s.filter)));
        if (!items.length) {
            const empty = node('div', undefined, 'mc-empty mc-empty-list');
            const emptyIcon = node('span', undefined, 'mc-empty-icon'); emptyIcon.setAttribute('aria-hidden', 'true'); emptyIcon.append(iconEl(s.search ? 'search' : 'mesh'));
            const filtered = !!s.search || s.filter !== 'all';
            empty.append(emptyIcon, node('p', tr(s, filtered ? 'no_results' : s.settings?.enabled === false ? 'setup' : 'no_conversations')));
            if (filtered) { const reset = node('button', tr(s, 'clear_filters')); reset.type = 'button'; reset.dataset.mc = 'clear-filters'; empty.append(reset); }
            else if (s.settings?.enabled !== false) {
                empty.append(node('span', tr(s, 'no_conversations_hint'), 'mc-empty-hint'));
                const starters = node('div', undefined, 'mc-empty-actions');
                for (const [key, action, glyph] of [['add_contact', 'add-contact', 'user-plus'], ['add_channel', 'add-channel', 'hash']]) {
                    const btn = node('button', undefined, 'mc-ghost'); btn.type = 'button'; btn.dataset.mc = action; btn.disabled = !s.canManage;
                    btn.append(iconEl(glyph), node('span', tr(s, key))); starters.append(btn);
                }
                empty.append(starters);
            }
            s.listView = null;
            list.replaceChildren(empty);
            return;
        }
        if (!s.listView) {
            const container = node('div', undefined, 'mc-conversation-window');
            container.style.setProperty('--mc-row-step', ROW_STEP + 'px');
            list.replaceChildren(container);
            s.listView = { container, rows: new Map() };
        }
        const view = s.listView;
        if (view.search !== s.search || view.filter !== s.filter) list.scrollTop = 0;
        view.search = s.search;
        view.filter = s.filter;
        view.items = items;
        view.container.style.height = items.length * ROW_STEP + 'px';
        renderListWindow(s);
    }

    // Only the viewport, a small buffer and the keyboard focus need real buttons.
    // Keep the full sorted projection for search, counts and arrow navigation.
    function renderListWindow(s, focusIndex = -1) {
        if (s.disposed || !s.listView) return;
        const { items, container, rows } = s.listView;
        const list = container.parentElement;
        const first = Math.min(items.length - 1, Math.max(0, Math.floor(list.scrollTop / ROW_STEP)));
        const start = Math.max(0, first - 5);
        const end = Math.min(items.length, first + Math.ceil(list.clientHeight / ROW_STEP) + 6);
        const focused = container.contains(document.activeElement) && document.activeElement.dataset.conversation;
        const focus = focusIndex >= 0 ? focusIndex : focused ? items.findIndex(c => c.id === focused) : -1;
        const indices = [];
        if (focus >= 0 && focus < start) indices.push(focus);
        for (let i = start; i < end; i++) indices.push(i);
        if (focus >= end) indices.push(focus);
        const visible = new Set(indices.map(i => items[i].id));
        const tabStop = items[focus]?.id || (visible.has(s.selected) ? s.selected : items[first].id);
        for (const [id, row] of rows) {
            if (visible.has(id)) continue;
            row.button.remove();
            rows.delete(id);
        }
        indices.forEach((index, slot) => {
            const c = items[index], signature = JSON.stringify(c);
            let row = rows.get(c.id);
            if (!row || row.signature !== signature) {
                row?.button.remove();
                row = { signature, button: conversationButton(s, c) };
                rows.set(c.id, row);
            }
            const btn = row.button;
            if (btn.dataset.index !== String(index)) {
                btn.dataset.index = String(index);
                btn.style.top = index * ROW_STEP + 'px';
            }
            const selected = String(c.id === s.selected), tabIndex = c.id === tabStop ? 0 : -1;
            if (btn.getAttribute('aria-current') !== selected) btn.setAttribute('aria-current', selected);
            if (btn.tabIndex !== tabIndex) btn.tabIndex = tabIndex;
            const at = container.children[slot];
            if (at !== btn) container.insertBefore(btn, at || null);
        });
        if (focusIndex >= 0 || focused) rows.get(tabStop).button.focus({ preventScroll: focusIndex < 0 });
    }

    function conversationButton(s, c) {
        const btn = node('button', undefined, 'mc-conversation'); btn.type = 'button';
        btn.dataset.conversation = c.id;
        btn.classList.toggle('mc-has-unread', c.unread > 0);
        btn.classList.toggle('mc-is-muted', !!c.muted);
        btn.classList.toggle('mc-is-archived', !c.active);
        const text = node('span', undefined, 'mc-conversation-copy');
        const line = node('span', undefined, 'mc-conversation-line');
        const name = node('strong');
        if (c.favorite) name.append(iconEl('star', 'mc-star'));
        name.append(node('span', displayName(s, c), 'mc-name'));
        line.append(name);
        if (c.last_at) line.append(timeEl(c.last_at, listTime(c.last_at)));
        const sub = node('span', undefined, 'mc-conversation-sub');
        const preview = node('span', undefined, 'mc-preview');
        if (c.protected) { preview.classList.add('mc-preview-protected'); preview.append(iconEl('shield', 'mc-preview-icon')); }
        preview.append(document.createTextNode(c.protected ? tr(s, 'protected') : c.preview || tr(s, c.kind === 'channel' ? 'channel' : 'direct')));
        sub.append(preview);
        if (c.muted) sub.append(iconEl('bell-off', 'mc-muted'));
        if (c.unread) sub.append(node('span', c.unread > 99 ? '99+' : String(c.unread), 'mc-unread'));
        text.append(line, sub); btn.append(avatarEl(c), text);
        btn.addEventListener('click', () => selectConversation(s, c.id));
        return btn;
    }

    function displayName(s, c) { return c.kind === 'unknown' ? tr(s, 'unknown') + ' · ' + c.target.slice(0, 12) : c.name || c.target.slice(0, 12); }
    function formatTime(at) { return new Date(at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
    function draftKey(s) { const c = current(s); return c ? 'aurago.meshcore.draft.' + c.identity_key + '.' + c.id : ''; }
    function saveDraft(s) { const key = draftKey(s); if (key) try { const text = s.el('compose').value; if (text) localStorage.setItem(key, text); else localStorage.removeItem(key); } catch (_) { /* Browser storage can be disabled. */ } }

    async function selectConversation(s, id) {
        if (s.disposed || !s.conversations.some(c => c.id === id)) return;
        if (s.deviceUI.isOpen()) s.deviceUI.close(false);
        clearTimeout(s.searchTimer);
        saveDraft(s); s.selected = id; s.revealed.clear(); s.readSeq = 0; s.query = ''; s.el('query').value = ''; s.el('detail').hidden = true; s.root.classList.add('mc-has-chat');
        s.el('history-search').hidden = true;
        s.root.querySelector('.mc-chat-head [data-mc="search-history"]').setAttribute('aria-expanded', 'false');
        s.context.updateWindowContext?.(s.windowId, { conversation_id: id });
        try { s.el('compose').value = localStorage.getItem(draftKey(s)) || ''; } catch (_) { s.el('compose').value = ''; }
        const history = loadMessages(s, false, true);
        renderListWindow(s); renderHead(s); updateComposer(s); clearError(s);
        try { await history; if (!s.disposed && s.selected === id) s.el('compose').focus(); }
        catch (error) { if (s.selected === id) showError(s, error); }
    }

    function renderHead(s) {
        const c = current(s);
        s.root.classList.toggle('mc-no-chat', !c);
        s.el('title').textContent = c ? displayName(s, c) : tr(s, 'choose');
        const subtitle = s.el('subtitle'); subtitle.replaceChildren();
        if (c) {
            subtitle.append(document.createTextNode(!c.active ? tr(s, 'archived') : c.kind === 'channel' ? tr(s, c.channel_kind || 'private') : tr(s, CONTACT_TYPES[c.type] || 'direct')));
            if (c.kind !== 'channel' && c.target) { const code = node('code', fingerprint(c.target), 'mc-fingerprint'); code.title = c.target; subtitle.append(code); }
        }
        s.root.querySelector('[data-mc="details"]').disabled = !c;
        s.root.querySelector('[data-mc="details"]').setAttribute('aria-expanded', String(!s.el('detail').hidden));
        const avatar = s.el('peer-avatar');
        avatar.hidden = !c;
        if (c) fillAvatar(avatar, c);
        renderQuality(s);
    }

    // Summarizes the latest reception so the header shows how well this peer is heard.
    function renderQuality(s) {
        const el = s.el('quality'), c = current(s);
        const last = c && [...s.messages].reverse().find(msg => msg.direction === 'incoming' && Number.isFinite(msg.details?.reception?.snr_db));
        el.replaceChildren(); el.hidden = !last;
        if (!last) return;
        const reception = last.details.reception;
        el.title = tr(s, 'snr') + ' · ' + formatTime(last.at);
        el.append(signalEl(reception.snr_db), node('span', `${reception.snr_db} dB`));
        if (Number.isInteger(reception.path?.hops)) el.append(node('span', `${reception.path.hops} ${tr(s, 'hops')}`, 'mc-quality-hops'));
    }

    function skeletonList() {
        const wrap = node('div', undefined, 'mc-skeleton-list');
        wrap.setAttribute('aria-busy', 'true');
        wrap.append(node('div', undefined, 'mc-skeleton mc-skeleton-in'), node('div', undefined, 'mc-skeleton mc-skeleton-out'), node('div', undefined, 'mc-skeleton mc-skeleton-in'));
        return wrap;
    }

    async function loadMessages(s, older = false, reset = false) {
        if (!s.selected || s.disposed) return;
        const id = s.selected, generation = ++s.generation, box = s.el('messages');
        const wasBottom = reset || nearBottom(s), oldHeight = older ? box.scrollHeight : 0, oldTop = reset ? 0 : box.scrollTop;
        const before = older && s.messages.length ? s.messages[0].seq : 0;
        if (reset) { box.replaceChildren(skeletonList()); s.messages = []; s.messagesSig = ''; }
        const data = await request(s, 'messages?conversation=' + encodeURIComponent(id) + '&before=' + before + '&q=' + encodeURIComponent(s.query));
        if (s.disposed || generation !== s.generation || id !== s.selected) return;
        const rows = data.messages || [];
        const merged = new Map((reset ? [] : s.messages).map(msg => [msg.id, msg])); rows.forEach(msg => merged.set(msg.id, msg));
        s.messages = [...merged.values()].sort((a, b) => a.seq - b.seq);
        if (older || reset || !before && s.messages.length <= 50) s.hasOlder = rows.length === 50;
        renderMessages(s);
        if (older) box.scrollTop = oldTop + box.scrollHeight - oldHeight;
        else if (wasBottom) { box.scrollTop = box.scrollHeight; markRead(s); }
        else { box.scrollTop = oldTop; s.root.querySelector('[data-mc="latest"]').hidden = false; }
    }

    // Rebuilding the message bubbles recreates every icon on every poll. The
    // signature covers everything the bubbles render, so an unchanged poll
    // leaves the DOM, the scroll position and the focus untouched.
    function messagesSignature(s) {
        let sig = s.selected + '|' + s.query + '|' + (s.hasOlder ? 1 : 0) + '|';
        for (const m of s.messages) {
            const reception = m.details?.reception;
            sig += m.id + ':' + m.seq + ':' + m.direction + ':' + m.origin + ':' + m.at + ':' + (m.protected ? 1 : 0) + ':' + (m.send_state || '') + ':' + (m.text || '') + ':' + (s.revealed.get(m.id) ?? '') + ':' + (reception?.snr_db ?? '') + ':' + (reception?.path?.hops ?? '') + ':';
            if (m.parts?.length) for (const part of m.parts) sig += part.number + ',' + (part.state || '') + ',';
            sig += ';';
        }
        return sig;
    }

    function renderMessages(s) {
        const signature = messagesSignature(s);
        if (signature === s.messagesSig) return;
        s.messagesSig = signature;
        const box = s.el('messages'); box.replaceChildren();
        if (s.hasOlder) { const more = node('button', tr(s, 'older'), 'mc-load-more'); more.type = 'button'; more.addEventListener('click', () => { more.disabled = true; loadMessages(s, true).catch(error => { more.disabled = false; showError(s, error); }); }); box.append(more); }
        if (!s.messages.length) {
            const empty = node('div', undefined, 'mc-empty mc-empty-chat');
            const emptyIcon = node('span', undefined, 'mc-empty-icon'); emptyIcon.setAttribute('aria-hidden', 'true'); emptyIcon.append(iconEl(s.query ? 'search' : 'chat'));
            empty.append(emptyIcon, node('p', tr(s, s.query ? 'no_results' : 'empty_chat')));
            if (!s.query) empty.append(node('span', tr(s, 'empty_chat_hint'), 'mc-empty-hint'));
            box.append(empty);
        }
        let day = '', prev = null;
        const total = s.messages.length;
        const sendState = value => ['sending', 'queued', 'device_accepted', 'delivered', 'not_sent', 'outcome_unknown'].includes(value) ? value : 'unknown';
        s.messages.forEach((msg, i) => {
            const date = new Date(msg.at * 1000).toLocaleDateString();
            if (date !== day) { const divider = node('div', undefined, 'mc-day'); divider.append(timeEl(msg.at, dayLabel(msg.at))); box.append(divider); day = date; prev = null; }
            const samePrev = prev && prev.direction === msg.direction && prev.origin === msg.origin && msg.at - prev.at < GROUP_GAP_SECONDS;
            const nextMsg = s.messages[i + 1];
            const sameNext = nextMsg && i + 1 < total && new Date(nextMsg.at * 1000).toLocaleDateString() === date && nextMsg.direction === msg.direction && nextMsg.origin === msg.origin && nextMsg.at - msg.at < GROUP_GAP_SECONDS;
            let cls = 'mc-message ' + (msg.direction === 'outgoing' ? 'mc-outgoing' : 'mc-incoming');
            if (samePrev && sameNext) cls += ' mc-group-mid';
            else if (samePrev) cls += ' mc-group-end';
            else if (sameNext) cls += ' mc-group-start';
            if (msg.protected) cls += ' mc-protected';
            if (msg.origin === 'agent') cls += ' mc-agent';
            const row = node('article', undefined, cls);
            row.dataset.messageId = msg.id;
            if (msg.origin === 'agent' && !samePrev) { const author = node('strong', undefined, 'mc-message-author'); author.append(iconEl('spark'), document.createTextNode('AuraGo')); row.append(author); }
            const body = node('div', undefined, 'mc-message-text');
            if (msg.protected && !s.revealed.has(msg.id)) body.append(iconEl('shield', 'mc-lock'));
            body.append(document.createTextNode(msg.protected ? s.revealed.get(msg.id) ?? tr(s, 'protected') : msg.text));
            row.append(body);
            const meta = node('div', undefined, 'mc-message-meta'); meta.append(timeEl(msg.at, formatTime(msg.at)));
            const reception = msg.details?.reception;
            if (Number.isFinite(reception?.snr_db)) { const snr = node('span', undefined, 'mc-rx-badge'); snr.title = tr(s, 'snr'); snr.append(signalEl(reception.snr_db), document.createTextNode(`${reception.snr_db} dB`)); meta.append(snr); }
            if (Number.isInteger(reception?.path?.hops)) { const hops = node('span', undefined, 'mc-rx-badge'); hops.title = tr(s, 'route'); hops.append(iconEl('route'), document.createTextNode(`${reception.path.hops} ${tr(s, 'hops')}`)); meta.append(hops); }
            if (msg.direction === 'outgoing') {
                const state = sendState(msg.send_state), label = tr(s, 'send_' + state), status = node('span', undefined, 'mc-send-state');
                status.title = label; status.dataset.state = state;
                status.append(iconEl(SEND_STATE_ICONS[state] || 'help', 'mc-state-icon'), node('span', label, QUIET_SEND_STATES.includes(state) ? 'mc-sr-only' : ''));
                meta.append(status);
            }
            const tools = node('span', undefined, 'mc-message-actions');
            const action = (label, iconName, fn) => { const btn = node('button'); btn.type = 'button'; btn.title = tr(s, label); btn.append(iconEl(iconName), node('span', tr(s, label), 'mc-sr-only')); btn.addEventListener('click', () => fn(btn).catch(error => showError(s, error))); tools.append(btn); };
            if (msg.protected && !s.revealed.has(msg.id)) action('reveal', 'eye', async btn => { btn.disabled = true; try { const data = await request(s, 'reveal', { id: msg.id }); if (!s.disposed && row.isConnected) { s.revealed.set(msg.id, data.text); body.textContent = data.text; btn.hidden = true; s.messagesSig = messagesSignature(s); } } finally { btn.disabled = false; } });
            else action('copy', 'copy', async () => { await navigator.clipboard.writeText(s.revealed.get(msg.id) ?? msg.text); });
            action('details', 'info', async () => s.deviceUI.messageDetails(msg));
            if (msg.origin === 'manual' && ['not_sent', 'outcome_unknown', 'device_accepted'].includes(msg.send_state)) action('retry', 'refresh', async () => confirmAction(s, 'retry_warning', async () => { s.pendingSend = null; try { localStorage.removeItem('aurago.meshcore.pending.' + s.selected); } catch (_) { /* Optional browser storage. */ } s.el('compose').value = msg.text; saveDraft(s); updateComposer(s); await send(s); }));
            meta.append(tools);
            row.append(meta);
            if (msg.parts?.length > 1) {
                const parts = node('div', undefined, 'mc-part-states');
                for (const part of msg.parts) {
                    const state = sendState(part.state), label = `${tr(s, 'packet')} ${part.number}: ${tr(s, 'send_' + state)}`, chip = node('span', undefined, 'mc-part');
                    chip.dataset.state = state; chip.title = label;
                    chip.append(node('span', String(part.number), 'mc-part-number'), iconEl(SEND_STATE_ICONS[state] || 'help'), node('span', label, 'mc-sr-only'));
                    parts.append(chip);
                }
                row.append(parts);
            }
            box.append(row);
            prev = msg;
        });
        renderQuality(s);
    }

    function markRead(s) {
        const c = current(s); if (!c || s.deviceUI.isOpen() || s.query || document.hidden || !s.root.getClientRects().length || !nearBottom(s)) return;
        const win = s.root.closest('.vd-window'); if (win && !win.classList.contains('active')) return;
        const seq = Math.max(0, ...s.messages.map(msg => msg.seq)); if (seq <= s.readSeq) return;
        s.readSeq = seq;
        request(s, 'conversation', { conversation: c.id, read: seq }).then(() => { c.unread = 0; if (!s.disposed) renderList(s); }).catch(() => { s.readSeq = 0; });
    }

    function splitPreview(text, limit) {
        text = text.trim(); if (!text) return [];
        if (text.includes('\0') || limit < 16) return null;
        if (encoder.encode(text).length <= limit) return [text];
        const parts = []; let part = '', size = 0;
        for (const char of text) { const bytes = encoder.encode(char).length; if (size + bytes > limit - 6) { parts.push(part); part = ''; size = 0; } part += char; size += bytes; }
        if (part) parts.push(part); if (parts.length > 3) return null;
        return parts.map((value, i) => `[${i + 1}/${parts.length}] ${value}`);
    }

    function updateComposer(s) {
        const c = current(s), text = s.el('compose').value, wasBottom = s.el('messages').getClientRects().length && nearBottom(s);
        const limit = c?.kind === 'channel' ? (s.settings?.channel_text_limit || Math.min(133, 160 - encoder.encode(s.status.name || '').length - 2)) : 133;
        const parts = splitPreview(text, limit);
        s.el('counter').textContent = `${encoder.encode(text.trim()).length} B · ${parts ? parts.length : '>3'}/3`;
        s.el('parts').replaceChildren(...(parts || []).map(part => node('pre', part)));
        s.el('send').disabled = s.sending || !c?.can_send || !parts?.length || !!s.context.readonly;
        s.el('compose').disabled = !c || s.sending || !!s.context.readonly;
        s.el('send').classList.toggle('mc-busy', s.sending);
        s.el('compose').style.height = 'auto';
        s.el('compose').style.height = Math.min(132, s.el('compose').scrollHeight + 2) + 'px';
        s.el('parts').parentElement.hidden = !parts || parts.length < 2;
        s.el('counter').classList.toggle('mc-counter-error', !parts);
        [...s.el('packets').children].forEach((segment, i) => segment.classList.toggle('mc-on', !parts || i < parts.length));
        s.el('packets').classList.toggle('mc-over', !parts);
        s.el('send-hint').textContent = !parts ? tr(s, 'too_long') : c && !c.can_send ? tr(s, 'send_locked') : tr(s, 'composer_hint');
        s.el('send-hint').dataset.tone = !parts || c && !c.can_send ? 'warn' : 'info';
        if (wasBottom) s.el('messages').scrollTop = s.el('messages').scrollHeight;
    }

    async function send(s) {
        if (s.el('send').disabled || s.sending) return;
        const c = current(s), text = s.el('compose').value.trim(); if (!c || !text) return;
        const snapshot = { conversation: c.id, text };
        // Retain this ID after a browser timeout; a repeated click reconciles the
        // same server reservation instead of transmitting another radio message.
        const pendingKey = 'aurago.meshcore.pending.' + c.id;
        if (!s.pendingSend || s.pendingSend.conversation !== c.id) try { s.pendingSend = JSON.parse(localStorage.getItem(pendingKey) || 'null'); } catch (_) { s.pendingSend = null; }
        if (!s.pendingSend || s.pendingSend.conversation !== c.id || s.pendingSend.text !== text) s.pendingSend = { ...snapshot, id: crypto.randomUUID() };
        try { localStorage.setItem(pendingKey, JSON.stringify(s.pendingSend)); } catch (_) { /* In-memory idempotency remains available. */ }
        s.sending = true; updateComposer(s); clearError(s);
        try {
            await request(s, 'send', s.pendingSend);
            if (s.disposed) return;
            s.pendingSend = null;
            try { localStorage.removeItem(pendingKey); } catch (_) { /* Optional browser storage. */ }
            if (s.selected === c.id && s.el('compose').value.trim() === text) { s.el('compose').value = ''; saveDraft(s); }
            await refresh(s);
        } catch (error) { showError(s, error); }
        finally { s.sending = false; if (!s.disposed) { updateComposer(s); s.el('compose').focus(); } }
    }

    async function act(s, action) {
        if (action.startsWith('filter-')) { s.filter = action.slice(7); renderList(s); return; }
        if (action === 'clear-filters') { s.filter = 'all'; s.search = ''; s.el('search').value = ''; renderList(s); s.el('search').focus(); return; }
        if (action === 'messages') { s.deviceUI.close(); return; }
        if (action === 'refresh') { clearError(s); await refresh(s); if (s.deviceUI.isOpen()) await s.deviceUI.reload(); return; }
        if (action === 'back') { s.root.classList.remove('mc-has-chat'); return; }
        if (action === 'latest') { s.el('messages').scrollTop = s.el('messages').scrollHeight; markRead(s); return; }
        if (action === 'details') { s.el('detail').hidden = !s.el('detail').hidden; renderDetail(s); renderHead(s); if (!s.el('detail').hidden) s.el('detail').querySelector('[data-mc="close-details"]').focus(); return; }
        if (action === 'close-details') { s.el('detail').hidden = true; renderHead(s); s.root.querySelector('[data-mc="details"]').focus(); return; }
        if (action === 'search-history') {
            const field = s.el('history-search'), opening = field.hidden; field.hidden = !opening;
            s.root.querySelector('.mc-chat-head [data-mc="search-history"]').setAttribute('aria-expanded', String(opening));
            if (opening) s.el('query').focus();
            else { clearTimeout(s.searchTimer); const hadQuery = !!s.query; s.query = ''; s.el('query').value = ''; s.root.querySelector('.mc-chat-head [data-mc="search-history"]').focus(); if (hadQuery) await loadMessages(s, false, true); }
            return;
        }
        if (action === 'add-contact' || action === 'add-channel') { editDialog(s, action); return; }
        if (action === 'self') { await s.deviceUI.open('device'); return; }
        if (action === 'settings') settingsDialog(s);
    }

    function renderDetail(s) {
        const c = current(s), panel = s.el('detail'); panel.replaceChildren(); if (!c) return;
        const head = node('div', undefined, 'mc-detail-head');
        const titleWrap = node('div', undefined, 'mc-detail-title');
        titleWrap.append(node('h3', displayName(s, c)), node('p', tr(s, c.kind === 'channel' ? c.channel_kind || 'private' : CONTACT_TYPES[c.type] || 'direct')));
        const close = node('button', undefined, 'mc-icon-btn'); close.type = 'button'; close.dataset.mc = 'close-details'; close.setAttribute('aria-label', tr(s, 'close')); close.append(iconEl('close'));
        head.append(avatarEl(c, 'mc-avatar-lg'), titleWrap, close); panel.append(head);
        const key = c.kind === 'channel' ? c.identity_key : c.target;
        const keyChip = node('div', undefined, 'mc-key');
        keyChip.append(node('span', tr(s, c.kind === 'channel' ? 'binding' : 'identity'), 'mc-key-label'), node('code', key));
        const copyKey = node('button', undefined, 'mc-icon-btn mc-key-copy'); copyKey.type = 'button'; copyKey.title = tr(s, 'copy'); copyKey.append(iconEl('copy'), node('span', tr(s, 'copy'), 'mc-sr-only'));
        copyKey.addEventListener('click', () => navigator.clipboard.writeText(key).catch(error => showError(s, error)));
        keyChip.append(copyKey);
        panel.append(keyChip);
        panel.append(node('p', tr(s, c.kind === 'channel' && c.channel_kind !== 'private' ? 'public_hint' : 'trust_hint'), 'mc-hint'));
        s.deviceUI.contactDetails(panel, c);
        const actions = node('div', undefined, 'mc-detail-actions');
        const action = (key, iconName, fn, disabled = false) => { const btn = node('button', tr(s, key)); btn.type = 'button'; btn.disabled = disabled; btn.dataset.mcAction = key; btn.prepend(iconEl(iconName)); btn.addEventListener('click', () => fn().catch(error => showError(s, error))); actions.append(btn); };
        action(c.favorite ? 'unfavorite' : 'favorite', 'star', async () => { await request(s, 'conversation', { conversation: c.id, favorite: !c.favorite }); await refresh(s, false); renderDetail(s); });
        action(c.muted ? 'unmute' : 'mute', c.muted ? 'bell' : 'bell-off', async () => { await request(s, 'conversation', { conversation: c.id, muted: !c.muted }); await refresh(s, false); renderDetail(s); });
        action('share', 'share', async () => shareDialog(s, c.id), !c.active || s.status.state !== 'connected');
        action('clear_history', 'eraser', async () => confirmAction(s, 'clear_warning', async () => { await request(s, 'conversation', { conversation: c.id, clear: true }); s.messages = []; await loadMessages(s, false, true); await refresh(s, false); }));
        action('remove', 'trash', async () => confirmAction(s, 'remove_warning', async () => { await manage(s, { action: c.kind === 'channel' ? 'channel_remove' : 'contact_remove', conversation: c.id }); panel.hidden = true; }), !c.active || !['direct', 'channel'].includes(c.kind) || !!s.context.readonly);
        action('close', 'close', async () => act(s, 'close-details'));
        panel.append(actions);
    }

    function dialog(s, title, iconName) {
        s.dialog?.close();
        const el = node('dialog', undefined, 'mc-dialog');
        const head = node('header');
        const titleWrap = node('div', undefined, 'mc-dialog-title');
        const badge = node('span', undefined, 'mc-dialog-icon'); badge.dataset.tone = iconName === 'alert' ? 'warn' : 'accent'; badge.append(iconEl(iconName || 'info'));
        titleWrap.append(badge, node('h3', tr(s, title)));
        const close = node('button', undefined, 'mc-icon-btn'); close.type = 'button'; close.setAttribute('aria-label', tr(s, 'close')); close.append(iconEl('close')); head.append(titleWrap, close);
        const body = node('div', undefined, 'mc-dialog-body'), error = node('p', '', 'mc-feedback'); error.setAttribute('role', 'alert'); error.hidden = true;
        el.append(head, body, error); s.root.append(el); s.dialog = el;
        close.addEventListener('click', () => el.close());
        el.addEventListener('close', () => { el.replaceChildren(); el.remove(); if (s.dialog === el) s.dialog = null; });
        el.showModal();
        return { el, body, error };
    }

    function field(s, parent, key, type = 'text', value = '') {
        const label = node('label', tr(s, key)); const input = node('input'); input.type = type; input.value = value; input.autocomplete = 'off'; if (type !== 'number' && type !== 'file') input.maxLength = key === 'invitation' ? 2048 : 128; label.append(input); parent.append(label); return input;
    }

    function dialogButton(s, d, key, fn) {
        const btn = node('button', tr(s, key), 'mc-primary'); btn.type = 'button'; d.body.append(btn);
        btn.addEventListener('click', async () => { if (btn.disabled) return; btn.disabled = true; btn.classList.add('mc-busy'); d.error.hidden = true; try { await fn(); } catch (error) { if (d.el.isConnected) { d.error.textContent = errorText(s, error); d.error.hidden = false; } } finally { btn.disabled = false; btn.classList.remove('mc-busy'); } });
        return btn;
    }

    async function manage(s, data) { await request(s, 'manage', { ...data, identity: s.status.identity_key }); await refresh(s); }
    function confirmAction(s, key, fn) { const d = dialog(s, 'confirm', 'alert'); d.body.append(node('p', tr(s, key))); dialogButton(s, d, 'confirm', async () => { await fn(); d.el.close(); }); }

    function editDialog(s, type) {
        const isChannel = type === 'add-channel', d = dialog(s, isChannel ? 'add_channel' : 'add_contact', isChannel ? 'hash' : 'user-plus');
        const invite = field(s, d.body, 'invitation');
        if ('BarcodeDetector' in window) {
            const file = field(s, d.body, 'scan_qr', 'file'); file.accept = 'image/*'; file.dataset.vdPicker = 'meshcore'; file.dataset.vdPickerPath = 'Pictures';
            file.addEventListener('change', async () => { const selected = file.files[0]; if (!selected) return; let bitmap; try { if (selected.size > 5 * 1024 * 1024) throw Error('image_size'); bitmap = await createImageBitmap(selected); const codes = await new BarcodeDetector({ formats: ['qr_code'] }).detect(bitmap); if (!codes.length) throw Error('qr_missing'); invite.value = codes[0].rawValue; } catch (_) { d.error.hidden = false; d.error.textContent = tr(s, 'error_invalid_invitation'); } finally { bitmap?.close(); file.value = ''; } });
        }
        const name = field(s, d.body, 'name'); name.maxLength = 31;
        const label = node('label', tr(s, 'type')), select = node('select'); label.append(select); d.body.append(label);
        const options = isChannel ? [['public', 'public'], ['hashtag', 'hashtag'], ['private', 'private']] : [['1', 'companion'], ['2', 'repeater'], ['3', 'room'], ['4', 'sensor']];
        for (const [value, key] of options) select.append(new Option(tr(s, key), value));
        const key = field(s, d.body, isChannel ? 'secret' : 'public_key', isChannel ? 'password' : 'text');
        if (isChannel) {
            select.value = 'hashtag';
            const hint = node('p', tr(s, 'secret_hint'), 'mc-hint'); d.body.append(hint);
            let draftName = '';
            const syncKind = () => {
                const isPublic = select.value === 'public';
                if (isPublic && !name.disabled) { draftName = name.value; name.value = 'Public'; }
                if (!isPublic && name.disabled) name.value = draftName;
                name.disabled = isPublic;
                key.parentElement.hidden = hint.hidden = select.value !== 'private';
            };
            select.addEventListener('change', syncKind); syncKind();
        }
        d.body.append(node('p', tr(s, 'trust_hint'), 'mc-hint'));
        dialogButton(s, d, 'save', async () => {
            const invitation = invite.value.trim();
            const hashtag = isChannel && select.value === 'hashtag' && invitation.startsWith('#') && !name.value.trim();
            await manage(s, { action: isChannel ? 'channel_add' : 'contact_add', invitation: hashtag ? '' : invitation, name: hashtag ? invitation : name.value.trim(), key: isChannel ? '' : key.value.trim(), type: isChannel ? 0 : Number(select.value), kind: isChannel ? select.value : '', secret: isChannel ? key.value.trim() : '' });
            key.value = ''; invite.value = ''; d.el.close();
        });
    }

    function shareDialog(s, id) {
        const d = dialog(s, 'share', 'qr'); d.body.append(node('p', tr(s, 'share_hint')));
        const show = dialogButton(s, d, 'show_invitation', async () => {
            const data = await request(s, 'invitation', { identity: s.status.identity_key, conversation: id });
            if (!d.el.isConnected || s.disposed) return;
            show.hidden = true; const qr = node('div', undefined, 'mc-qr'); d.body.append(qr);
            if (window.QRCode) new window.QRCode(qr, { text: data.invitation, width: 220, height: 220, colorDark: '#000000', colorLight: '#ffffff' });
            const code = node('textarea'); code.value = data.invitation; code.readOnly = true; code.setAttribute('aria-label', tr(s, 'invitation')); d.body.append(code);
            dialogButton(s, d, 'copy', async () => navigator.clipboard.writeText(code.value));
        });
    }

    function selfDialog(s) {
        const d = dialog(s, 'self', 'self'); d.body.append(node('p', s.status.name || 'MeshCore'), node('code', s.status.identity_key || ''), node('p', tr(s, 'advert_hint')));
        dialogButton(s, d, 'share', async () => { d.el.close(); shareDialog(s, 'self'); });
        dialogButton(s, d, 'zero_hop', async () => { await manage(s, { action: 'advert', flood: false }); d.el.close(); });
        dialogButton(s, d, 'flood', async () => { await manage(s, { action: 'advert', flood: true }); d.el.close(); });
    }

    function settingsDialog(s) {
        return s.deviceUI.open('settings');
    }

    function openConversation(windowId, context) {
        const s = instances.get(windowId), id = context?.conversation_id;
        if (!s || !id) return;
        if (s.conversations.some(c => c.id === id)) return selectConversation(s, id);
        return refresh(s, false).then(() => selectConversation(s, id)).catch(error => showError(s, error));
    }
    function dispose(windowId) {
        const s = instances.get(windowId); if (!s) return;
        saveDraft(s); s.disposed = true; s.generation++;
        s.listResize.disconnect();
        s.deviceUI.dispose();
        clearInterval(s.poll); clearTimeout(s.searchTimer); clearTimeout(s.refreshTimer);
        s.requests.forEach(controller => controller.abort()); s.requests.clear(); s.dialog?.close();
        document.removeEventListener('aurago:meshcore-change', s.onChange); document.removeEventListener('visibilitychange', s.onVisible);
        s.messages = []; s.revealed.clear(); s.pendingSend = null; instances.delete(windowId);
    }
    window.MeshCoreApp = { render, dispose, openConversation };
})();

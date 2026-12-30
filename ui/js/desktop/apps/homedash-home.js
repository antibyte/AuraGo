/* HomeDash desktop home view (F2): the dashboard list and the first-run empty state, painted from the desktop theme (desktop-app-homedash.css).
   window.HomeDashHome.create({t, lang, onOpen(id), onStarter(), onEmpty(), onHa(), onImport(), sourceName(src), onDelete(summary), pinState(id), onPin(summary), scheme()}) returns {el, render(state), targetName(summary, dashboards?), destroy()}.
   A card shows the dashboard as a miniature in its own theme (E.mini, from look and preview of the summary); scheme() is the desktop's light or dark, lookKey() a text that changes with the desktop's colours. A summary without a look keeps the plain card.
   pinState(id) is 'on', 'off', 'busy-on' or 'busy-off' (a desktop shortcut for the dashboard, pending or not); without it the cards have no pin button.
   render(state) reads state.dashboards (null while loading), desktopReadonly, busy and notice (Task 12 state). Names and dates come from the
   server and reach the page only through textContent; the same list renders no new nodes and keeps the focus. */
(function () {
    'use strict';
    const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';
    // Visibility of the create choices and of Import... as a pure function of the host state (M4 D3, Q12): hidden = read-only, or Home Assistant is not a listed
    // template; disabled = a create is running; busy = the pressed choice. Import needs no dashboard and no template, only a writable desktop.
    function choiceState(state, pending) {
        const st = state || {}, ro = !!st.desktopReadonly, busy = !!st.busy, ha = Array.isArray(st.templates) && st.templates.includes('home_assistant'), one = (action, hidden) => ({ hidden, disabled: busy, busy: busy && pending === action });
        return { 'create-starter': one('create-starter', ro), 'create-empty': one('create-empty', ro), 'create-ha': one('create-ha', ro || !ha), import: { hidden: ro, disabled: busy, busy: false } };
    }
    const NOTICE_TONES = { limit: 'warn', create_failed: 'warn', list_failed: 'warn', open_failed: 'warn', delete_failed: 'warn', delete_conflict: 'warn', template_empty: 'warn', source_unavailable: 'warn', readonly: 'info', dashboard_deleted: 'info', dashboard_missing: 'info' };
    function create(options) {
        const o = options || {}, E = window.HomeDashEngine, F = E.format, el = E.el, setAttr = E.core.setAttr, t = o.t, lang = o.lang || 'en', life = E.core.bag();
        let current = [], lastSig = '', pending = '', minis = new Map();   // dashboard id -> {sig, box, mini}: a miniature survives a repaint of the list as long as its picture is the same
        function noticeText(code, source) {
            switch (code) {
                case 'dashboard_deleted': return t('homedash.home.notice_deleted');
                case 'dashboard_missing': return t('homedash.home.notice_missing');
                case 'open_failed': return t('homedash.home.notice_open_failed');
                case 'list_failed': return t('homedash.home.notice_list_failed');
                case 'limit': return t('homedash.home.notice_limit');
                case 'create_failed': return t('homedash.home.notice_create_failed');
                case 'readonly': return t('homedash.home.notice_readonly');
                case 'delete_conflict': return t('homedash.home.notice_delete_conflict');
                case 'delete_failed': return t('homedash.home.notice_delete_failed');
                case 'template_empty': return t('homedash.home.notice_template_empty');
                case 'source_unavailable': return t('homedash.home.notice_source_unavailable', { source: typeof o.sourceName === 'function' ? o.sourceName(source || 'ha') : String(source || 'ha') });
                default: return '';
            }
        }
        const logoPath = '/img/homedash-home.webp';
        const logoSrc = window.AuraLazyAssets?.versionedURL(logoPath) || logoPath;
        const logo = className => el('img', { class: className, src: logoSrc, alt: '', width: 768, height: 384, decoding: 'async', draggable: 'false' });
        const button = (action, icon, label, primary) => el('button', { type: 'button', class: 'hdx-btn' + (primary ? ' is-primary' : ''), 'data-action': action }, [E.icons.icon(icon), el('span', { text: label })]);
        const choice = (action, icon, label, hint, primary) => el('button', { type: 'button', class: 'hdx-choice' + (primary ? ' is-primary' : ''), 'data-action': action }, [
            el('span', { class: 'hdx-choice-icon', 'aria-hidden': 'true' }, E.icons.icon(icon)), el('span', { class: 'hdx-choice-text' }, [el('strong', { text: label }), el('small', { text: hint })])]);
        // One primary control for a new dashboard: a button that opens the three starting points, each with its hint.
        const newMenu = el('div', { class: 'hdx-new-menu', id: E.core.uid('hdx-new'), hidden: 'true' }, [
            choice('create-starter', 'gauge', t('homedash.home.create_starter'), t('homedash.home.create_starter_hint'), false),
            choice('create-ha', 'home', t('homedash.home.create_ha'), t('homedash.home.create_ha_hint'), false),
            choice('create-empty', 'plus', t('homedash.home.create_empty'), t('homedash.home.create_empty_hint'), false)]);
        const newBtn = button('new-menu', 'plus', t('homedash.home.new'), true); setAttr(newBtn, 'aria-expanded', 'false'); setAttr(newBtn, 'aria-controls', newMenu.id || newMenu.getAttribute('id')); newBtn.appendChild(E.icons.icon('chevron-down'));
        const head = el('div', { class: 'hdx-home-head', hidden: 'true' }, [el('h2', { class: 'hdx-home-title', text: t('homedash.home.title') }), el('div', { class: 'hdx-home-actions' },
            [button('import', 'upload', t('homedash.menu.import'), false), el('div', { class: 'hdx-new' }, [newBtn, newMenu])])]);
        const menuOpen = () => newBtn.getAttribute('aria-expanded') === 'true';
        function toggleMenu(on, focus) { if (on === menuOpen()) return; setAttr(newBtn, 'aria-expanded', on ? 'true' : 'false'); setAttr(newMenu, 'hidden', !on); if (!focus) return; const first = on ? Array.from(newMenu.children).find(b => !b.hasAttribute('hidden')) : newBtn; if (first && typeof first.focus === 'function') first.focus(); }
        const notice = el('p', { class: 'hdx-note hdx-notice', role: 'status', 'data-tone': 'info' }); /* always rendered, empty when there is nothing to say: a live region must exist before its text does */
        const roNote = el('p', { class: 'hdx-note hdx-readonly-note', 'data-tone': 'info', hidden: 'true' }, [E.icons.icon('lock'), el('span', { text: t('homedash.home.readonly_note') })]);
        const skeleton = el('div', { class: 'hdx-skeleton', 'aria-hidden': 'true' }, [el('div', { class: 'hdx-skel-card' }), el('div', { class: 'hdx-skel-card' }), el('div', { class: 'hdx-skel-card' })]);
        const list = el('ul', { class: 'hdx-list', 'aria-label': t('homedash.home.title'), hidden: 'true' });
        const empty = el('div', { class: 'hdx-empty', hidden: 'true' }, [logo('hdx-home-logo'), el('h2', { class: 'hdx-empty-title', text: t('homedash.home.empty_title') }),
            el('p', { class: 'hdx-empty-text', text: t('homedash.home.empty_text') }), el('div', { class: 'hdx-choices' }, [
                choice('create-starter', 'gauge', t('homedash.home.create_starter'), t('homedash.home.create_starter_hint'), true),
                choice('create-empty', 'dashboard', t('homedash.home.create_empty'), t('homedash.home.create_empty_hint'), false),
                choice('create-ha', 'home', t('homedash.home.create_ha'), t('homedash.home.create_ha_hint'), false)]),
            el('div', { class: 'hdx-secondary' }, button('import', 'upload', t('homedash.menu.import'), false))]);
        const root = el('section', { class: 'hdx-home', 'data-hdx-mode': 'loading', 'aria-label': t('homedash.home.title') }, [
            logo('hdx-home-logo hdx-home-logo-background'), el('div', { class: 'hdx-home-inner' }, [head, notice, roNote, skeleton, list, empty])]);
        const schemeNow = () => (typeof o.scheme === 'function' && o.scheme() === 'light' ? 'light' : 'dark');
        const skin = () => (typeof o.lookKey === 'function' ? String(o.lookKey()) : '');
        const pinOf = id => (typeof o.pinState === 'function' ? String(o.pinState(id) || '') : '');
        function picture(d) {
            const sig = JSON.stringify([d.look, d.preview, schemeNow(), skin()]), have = minis.get(d.id); if (have && have.sig === sig) return have.box; if (have) have.mini.destroy();
            const box = el('div', { class: 'hdx-card-preview', 'aria-hidden': 'true' }); minis.set(d.id, { sig, box, mini: E.mini.create({ look: d.look, tiles: d.preview, scheme: schemeNow(), parent: box }) }); return box;
        }
        function identity(d, dashboards = current) {
            const name = typeof d.name === 'string' && d.name ? d.name : d.id;
            const peers = dashboards.filter(other => (other.name || other.id) === name);
            const index = peers.findIndex(other => other.id === d.id);
            const duplicate = peers.length > 1 && index !== -1;
            // Open documents need not carry the display metadata from the list.
            const summary = peers[index] || d, when = Date.parse(summary.updated_at);
            const meta = [duplicate ? (index + 1) + '/' + peers.length : '', summary.look && E.themes && E.themes.has(summary.look.family) ? t('homedash.family.' + summary.look.family) : '', Number.isFinite(when) ? t('homedash.home.updated', { when: F.relTime(when, Date.now(), lang) }) : '', summary.saved_by === 'agent' ? t('homedash.home.by_agent') : ''].filter(Boolean).join(DOT);
            return { name, meta, target: duplicate ? name + DOT + meta : name };
        }
        function targetName(d, dashboards) { return identity(d, dashboards).target; }
        function item(d, ro) {
            const { name, meta, target } = identity(d), ps = pinOf(d.id), on = ps.endsWith('on'), busy = ps.startsWith('busy');
            const pinLabel = t('homedash.home.show_on_desktop', { name: target }); // constant name, aria-pressed carries the state
            const pinAttrs = { type: 'button', class: 'hdx-card-pin', 'data-action': 'pin', 'data-id': d.id, 'aria-pressed': on ? 'true' : 'false', 'aria-label': pinLabel, title: pinLabel };
            if (busy) { pinAttrs['aria-busy'] = 'true'; pinAttrs['aria-disabled'] = 'true'; }
            const family = d.look && typeof d.look.family === 'string' && E.themes && E.themes.has(d.look.family) ? d.look.family : '', preview = family && E.mini ? picture(d) : null;
            const quiet = !!preview && !ro, pinned = on ? el('span', { class: 'hdx-card-pinned' + (quiet ? ' hd-sr-only' : '') }, [E.icons.icon('device-desktop'), t('homedash.home.on_desktop')]) : null;   // quiet: beside a miniature the lit pin button shows it already
            return el('li', { class: 'hdx-item' }, el('div', { class: 'hdx-card' + (preview ? ' has-preview' : '') }, [
                preview,
                el('button', { type: 'button', class: 'hdx-card-open', 'data-action': 'open', 'data-id': d.id, 'aria-label': t('homedash.home.open', { name: target }) }, [
                    preview ? null : el('span', { class: 'hdx-card-icon', 'aria-hidden': 'true' }, E.icons.icon('dashboard')),
                    el('span', { class: 'hdx-card-text' }, [el('span', { class: 'hdx-card-name', text: name }), el('span', { class: 'hdx-card-meta' }, [meta, meta && pinned ? (quiet ? ' ' : DOT) : '', pinned])])]),
                ro || !ps ? null : el('button', pinAttrs, E.icons.icon('device-desktop')),
                ro ? null : el('button', { type: 'button', class: 'hdx-card-delete', 'data-action': 'delete', 'data-id': d.id, 'aria-label': t('homedash.home.delete', { name: target }), title: t('homedash.home.delete', { name: target }) }, E.icons.icon('trash'))]));
        }
        function paintList(dashboards, ro) {
            const active = root.ownerDocument && root.ownerDocument.activeElement;
            const keep = active && active.closest && active.closest('.hdx-list') === list ? [active.getAttribute('data-action'), active.getAttribute('data-id')] : null;
            for (const [id, m] of minis) if (!dashboards.some(d => d.id === id)) { m.mini.destroy(); minis.delete(id); }
            list.replaceChildren(...dashboards.map(d => item(d, ro)));
            if (keep) { const again = Array.from(list.querySelectorAll('button')).find(b => b.getAttribute('data-action') === keep[0] && b.getAttribute('data-id') === keep[1]); if (again) again.focus(); }
        }
        function render(s) {
            const st = s || {}, dashboards = Array.isArray(st.dashboards) ? st.dashboards : null, ro = !!st.desktopReadonly, busy = !!st.busy;
            const mode = !dashboards ? 'loading' : dashboards.length ? 'list' : 'empty';
            if (!busy) pending = '';
            setAttr(root, 'data-hdx-mode', mode);
            setAttr(head, 'hidden', mode !== 'list'); setAttr(list, 'hidden', mode !== 'list'); setAttr(empty, 'hidden', mode !== 'empty'); setAttr(skeleton, 'hidden', mode !== 'loading');
            const states = choiceState(st, pending);
            for (const b of root.querySelectorAll('[data-action="create-starter"], [data-action="create-empty"], [data-action="create-ha"], [data-action="import"]')) {
                const c = states[b.getAttribute('data-action')]; setAttr(b, 'hidden', c.hidden); setAttr(b, 'aria-disabled', c.disabled ? 'true' : null); setAttr(b, 'aria-busy', c.busy ? 'true' : null);
            }
            const creating = busy && pending.startsWith('create-'); setAttr(newBtn, 'hidden', ro); setAttr(newBtn, 'aria-disabled', busy ? 'true' : null); setAttr(newBtn, 'aria-busy', creating ? 'true' : null); if (ro || busy || mode !== 'list') toggleMenu(false);
            setAttr(roNote, 'hidden', !ro);
            const text = noticeText(st.notice, st.noticeSource); notice.textContent = text; setAttr(notice, 'data-tone', NOTICE_TONES[st.notice] || 'info');
            if (dashboards) {
                current = dashboards;
                const sig = JSON.stringify([ro, schemeNow(), skin(), dashboards.map(d => [d.id, d.name, d.revision, d.updated_at, d.look?.family, d.saved_by, pinOf(d.id)])]);
                if (sig !== lastSig) { lastSig = sig; paintList(dashboards, ro); }
            }
        }
        life.on(root, 'click', ev => {
            const b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
            if (!b || b.hasAttribute('disabled') || b.getAttribute('aria-disabled') === 'true') return;
            const action = b.getAttribute('data-action'), id = b.getAttribute('data-id');
            if (action === 'new-menu') { toggleMenu(!menuOpen(), true); return; }
            toggleMenu(false);
            if (action === 'create-starter') { pending = action; o.onStarter(); }
            else if (action === 'create-empty') { pending = action; o.onEmpty(); }
            else if (action === 'create-ha') { pending = action; o.onHa(); }
            else if (action === 'import') { if (typeof o.onImport === 'function') o.onImport(); }
            else if (action === 'open' && id) o.onOpen(id);
            else if (action === 'pin' && id) { const s = current.find(d => d.id === id); if (s && typeof o.onPin === 'function') o.onPin(s); }
            else if (action === 'delete' && id) { const s = current.find(d => d.id === id); if (s) o.onDelete(s); }
        });
        // The menu closes on Escape, on a press beside it and when the focus leaves it.
        const outside = node => !(node && typeof node.closest === 'function' && node.closest('.hdx-new'));
        life.on(root, 'keydown', ev => { if (ev.key === 'Escape' && menuOpen()) { ev.preventDefault(); ev.stopPropagation(); toggleMenu(false, true); } });
        life.on(root, 'pointerdown', ev => { if (menuOpen() && outside(ev.target)) toggleMenu(false); });
        life.on(root, 'focusout', ev => { if (menuOpen() && ev.relatedTarget && outside(ev.relatedTarget)) toggleMenu(false); });
        return Object.freeze({ el: root, render, targetName, destroy() { for (const m of minis.values()) m.mini.destroy(); minis.clear(); life.dispose(); root.remove(); } });
    }
    window.HomeDashHome = Object.freeze({ create, choiceState });
})();

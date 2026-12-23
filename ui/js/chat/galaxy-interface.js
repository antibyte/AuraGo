/* Galaxy owns placement, while the original controls retain their handlers. */
(() => {
    'use strict';
    const root = document.documentElement;
    const byId = id => document.getElementById(id);
    const translate = key => typeof t === 'function' ? t(key) : key;
    const asset = name => '/img/galaxy/' + name + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'galaxy-2');
    let active = false, moves = [], owned = [], observer = null, headerObserver = null, clockTimer = null;
    let originalPlaceholder = '', markCount = 0;
    // Robot dock, rail/footer metrics, send reaction and status-pill activity glow.
    let navRail = null, railObserver = null, statusObserver = null, sendTimer = null, submitHandler = null;
    const pillTimers = new Map();
    function element(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        if (text) node.textContent = text;
        return node;
    }
    function own(node, parent) {
        parent.append(node);
        owned.push(node);
        return node;
    }
    function move(node, parent, before = null) {
        if (!node) return;
        const anchor = document.createComment('galaxy-position');
        node.before(anchor);
        moves.push([node, anchor]);
        parent.insertBefore(node, before);
    }
    const glyphs = {
        voice: 'mic', more: 'layout-grid', attach: 'paperclip', network: 'users', send: 'send',
        warning: 'shield', target: 'target', home: 'house', conversation: 'message-circle',
        'mood-analytical': 'chart-no-axes-column-increasing', 'mood-curious': 'star', settings: 'settings-2',
        generic: 'sparkles', 'mood-creative': 'lightbulb', document: 'file-text',
        'chevron-down': 'chevron-down', speaker: 'volume-2', 'speaker-muted': 'volume-x', web: 'orbit'
    };
    // Lucide outlines the control sprite lacks, so that no multicolour sprite icon stays in the chrome.
    const paths = {
        clear: 'm7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21H7zM22 21H7M5 11l9 9',
        clipboard: 'M9 2h6v4H9zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h6',
        bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
        feedback: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01',
        stop: 'M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z',
        close: 'M18 6 6 18M6 6l12 12',
        soundscape: 'M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2',
        'new-chat': 'M12 5v14M5 12h14',
        'theme-galaxy': 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM6.8 11C4 12.6 2.4 14.4 3 15.6c.9 1.7 5.6 1 11-1.3s8.4-5.4 7.1-6.8c-.6-.6-2-.7-3.9-.2'
    };
    function decorateIcon(node) {
        const name = node.dataset.chatIcon;
        const key = glyphs[name], path = paths[name];
        let svg = node.querySelector('.galaxy-glyph');
        if (!key && !path) { svg?.remove(); return; }
        if (!svg) {
            svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.classList.add('galaxy-glyph');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('aria-hidden', 'true');
            own(svg, node);
        }
        const tag = path ? 'path' : 'use';
        if (svg.firstChild?.localName !== tag) {
            const shape = document.createElementNS('http://www.w3.org/2000/svg', tag);
            if (path) for (const [attr, value] of [['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '1.8'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']]) shape.setAttribute(attr, value);
            svg.replaceChildren(shape);
        }
        const attr = path ? 'd' : 'href';
        const value = path || asset('control-symbols.svg') + '#' + key;
        if (svg.firstChild.getAttribute(attr) !== value) svg.firstChild.setAttribute(attr, value);
    }
    function icon(key) {
        const node = element('span', 'chat-ui-icon');
        node.setAttribute('aria-hidden', 'true');
        node.dataset.chatIcon = key;
        decorateIcon(node);
        return node;
    }
    // The black hole mark: the disk's light lensed over the shadow, a thin photon ring and the
    // tilted disk passing in front. Gradient ids must stay unique per instance.
    function mark() {
        const id = 'galaxy-mark-' + (++markCount);
        const holder = document.createElement('template');
        holder.innerHTML = `<svg class="galaxy-mark" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <defs>
                <radialGradient id="${id}-halo"><stop offset=".36" stop-color="#ff9a48" stop-opacity=".55"/><stop offset=".62" stop-color="#ff8a3c" stop-opacity=".12"/><stop offset="1" stop-color="#ff8a3c" stop-opacity="0"/></radialGradient>
                <linearGradient id="${id}-disk" gradientUnits="userSpaceOnUse" x1="2" x2="98" y1="0" y2="0"><stop offset="0" stop-color="#ff7a2e" stop-opacity="0"/><stop offset=".2" stop-color="#ff9446"/><stop offset=".48" stop-color="#fff3dc"/><stop offset=".8" stop-color="#ffb46a"/><stop offset="1" stop-color="#ff7a2e" stop-opacity="0"/></linearGradient>
                <linearGradient id="${id}-lens" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffe2b8"/><stop offset=".55" stop-color="#ff9a48" stop-opacity=".75"/><stop offset="1" stop-color="#ff8a3c" stop-opacity=".12"/></linearGradient>
            </defs>
            <circle class="galaxy-mark-halo" cx="50" cy="50" r="44" fill="url(#${id}-halo)"/>
            <g transform="rotate(-9 50 50)">
                <path d="M2 50C20 40.5 80 40.5 98 50C80 45 20 45 2 50Z" fill="url(#${id}-disk)" opacity=".5"/>
                <path d="M23 50a27 28 0 0 1 54 0a27 23 0 0 0-54 0Z" fill="url(#${id}-lens)"/>
                <circle cx="50" cy="50" r="24.6" fill="none" stroke="url(#${id}-lens)" stroke-width="2.6"/>
                <circle cx="50" cy="50" r="22.6" fill="#010208"/>
                <circle cx="50" cy="50" r="22.6" fill="none" stroke="#ffe6c4" stroke-width="1"/>
                <path d="M2 50C20 63 80 63 98 50C80 56.5 20 56.5 2 50Z" fill="url(#${id}-disk)"/>
                <path class="galaxy-mark-orbit" d="M2 50C20 60 80 60 98 50" fill="none" stroke="#fff8ec" stroke-width="1.2" stroke-linecap="round" pathLength="100" stroke-dasharray="9 91" opacity=".8"/>
            </g>
        </svg>`;
        return holder.content.firstElementChild;
    }
    function updateHeader() {
        if (!active) return;
        document.querySelectorAll('.app-header [data-chat-icon]').forEach(decorateIcon);
        const source = byId('connectionPill');
        const status = document.querySelector('.galaxy-welcome-status');
        if (source && status) {
            status.textContent = source.textContent;
            status.dataset.state = source.classList.contains('pill-active') ? 'connected' : source.classList.contains('pill-reconnecting') ? 'reconnecting' : 'disconnected';
        }
    }
    function link(href, key, label, className = '') {
        const node = element('a', className);
        node.href = href;
        node.setAttribute('aria-label', translate(label));
        node.append(icon(key), element('span', 'galaxy-control-label', translate(label)));
        return node;
    }
    function label(node, key) {
        if (node) own(element('span', 'galaxy-control-label', translate('chat.galaxy_' + key)), node);
    }
    function caption(node, i18nKey) {
        if (node) own(element('span', 'galaxy-control-label', translate(i18nKey)), node);
    }
    function clock() {
        clearTimeout(clockTimer);
        const node = byId('galaxy-clock');
        if (!active || document.hidden || !node) return;
        const now = new Date();
        const locale = root.lang || navigator.language;
        node.querySelector('time').textContent = now.toLocaleTimeString(locale, {hour: '2-digit', minute: '2-digit'});
        node.querySelector('time').dateTime = now.toISOString();
        node.querySelector('small').textContent = now.toLocaleDateString(locale, {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'});
        clockTimer = setTimeout(clock, 60000 - now.getSeconds() * 1000);
    }
    function greeting() {
        if (!active) return;
        const content = byId('chat-content');
        const row = content?.querySelector('[data-greeting], .greeting-row');
        content?.classList.toggle('galaxy-welcome-only', !!row && !content.querySelector('.msg-row'));
        if (!row || row.querySelector('.galaxy-welcome')) return;
        const card = element('div', 'galaxy-welcome');
        card.append(mark());
        const copy = element('div', 'galaxy-welcome-copy');
        copy.append(element('small', 'galaxy-eyebrow', translate('chat.galaxy_eyebrow')));
        copy.append(element('h1', '', translate('chat.galaxy_title')));
        copy.append(element('p', '', translate('chat.galaxy_subtitle')));
        card.append(copy);
        const choices = element('div', 'galaxy-suggestions');
        for (const [index, [key, symbol]] of [['ideas', 'mood-creative'], ['write', 'document'], ['analyze', 'mood-analytical'], ['other', 'generic']].entries()) {
            const button = element('button', 'galaxy-suggestion');
            button.type = 'button';
            button.style.setProperty('--galaxy-chip-index', String(index));
            button.append(icon(symbol), element('span', 'galaxy-suggestion-text', translate('chat.galaxy_' + key)));
            button.addEventListener('click', () => {
                const input = byId('user-input');
                if (!input || input.disabled) return;
                input.value = key === 'other' ? '' : translate('chat.galaxy_' + key);
                input.dispatchEvent(new Event('input', {bubbles: true}));
                input.focus();
            });
            choices.append(button);
        }
        card.append(choices, element('span', 'galaxy-welcome-status'));
        own(card, row);
        updateHeader();
    }
    // The robot docks right below the navigation; on phones, where the navigation is a strip,
    // at its right end. Without room it is parked, i.e. hidden.
    function robotDock() {
        if (!navRail) return null;
        const rail = navRail.getBoundingClientRect();
        if (!rail.height) return null;
        if (window.innerWidth <= 767) {
            const size = Math.min(44, Math.round(rail.height));
            return { left: rail.right - size - 6, top: rail.top + (rail.height - size) / 2, size };
        }
        const footer = document.querySelector('.app-footer');
        const floor = footer ? footer.getBoundingClientRect().top : window.innerHeight;
        const top = rail.bottom + 10;
        // The headroom keeps the robot's 4px idle float off the composer.
        const size = Math.min(64, Math.floor(floor - 8 - top));
        if (size < 44) return { parked: true };
        return { left: Math.max(4, rail.left + (rail.width - size) / 2), top, size };
    }
    // The space the composer takes from the bottom edge, including its margin and safe area.
    function syncBarMetrics() {
        const footer = document.querySelector('.app-footer');
        if (footer) root.style.setProperty('--galaxy-footer-height', Math.round(footer.offsetHeight + parseFloat(getComputedStyle(footer).marginBottom)) + 'px');
        window.ChatRobotMascot?.refresh?.();
    }
    function pulsePill(pill) {
        pill.classList.add('is-updated');
        clearTimeout(pillTimers.get(pill));
        pillTimers.set(pill, setTimeout(() => {
            pill.classList.remove('is-updated');
            pillTimers.delete(pill);
        }, 800));
    }
    function mount() {
        if (active || !byId('chat-form')) return;
        active = true;
        const form = byId('chat-form'), input = form.querySelector('.input-wrap');
        const panel = byId('composer-panel');
        // Leave #chat-box's stacking context: the rails would otherwise cover the robot.
        move(byId('chat-robot-mascot'), document.body);
        move(byId('upload-btn'), form, input);
        move(byId('composer-more-btn'), form, input);
        move(panel, form, input);
        for (const [id, key] of [['voice-btn', 'voice'], ['composer-more-btn', 'tools'], ['upload-btn', 'file'], ['send-btn', 'send'], ['realtime-speech-btn', 'live']]) label(byId(id), key);

        const logoIcon = document.querySelector('.app-header .logo-icon');
        if (logoIcon) own(mark(), logoIcon);
        // Left rail: navigation with icon + caption. The two drawer toggles keep their handlers.
        const nav = own(element('nav', 'galaxy-nav'), document.body);
        navRail = nav;
        nav.setAttribute('aria-label', translate('common.nav_aria_label'));
        nav.append(link('/desktop', 'home', 'common.nav_desktop'));
        move(byId('integrations-toggle-btn'), nav);
        caption(byId('integrations-toggle-btn'), 'chat.integrations_title');
        move(byId('session-toggle-btn'), nav);
        caption(byId('session-toggle-btn'), 'chat.sessions_title');
        nav.append(link('/dashboard', 'mood-analytical', 'common.nav_dashboard'));
        nav.append(link('/missions', 'mood-curious', 'common.nav_missions'));
        nav.append(link('/config', 'settings', 'common.nav_config', 'galaxy-nav-settings'));
        // Right rail: the live status pills, mirrored in size and glass to the navigation.
        const status = own(element('aside', 'galaxy-status'), document.body);
        for (const id of ['connectionPill', 'tokenCounter', 'budgetPill', 'creditsPill', 'debug-pill']) move(byId(id), status);
        // The clock is a header segment, not a floating plate.
        const plate = own(element('div', 'galaxy-clock'), document.querySelector('.app-header'));
        plate.id = 'galaxy-clock';
        plate.append(element('time', ''), element('small', ''));
        clock();
        label(byId('personality-select'), 'persona');
        label(byId('moodToggle'), 'mood');
        originalPlaceholder = byId('user-input').placeholder;
        byId('user-input').placeholder = translate('chat.galaxy_placeholder');
        // The shared composer owns toggling, outside click, Escape and focus.
        if (!byId('composer-more-btn').classList.contains('is-open')) panel.classList.add('is-hidden');
        greeting();
        observer = new MutationObserver(greeting);
        headerObserver = new MutationObserver(updateHeader);
        headerObserver.observe(document.querySelector('.header-actions'), {attributes: true, attributeFilter: ['data-chat-icon', 'class'], childList: true, subtree: true});
        // The connection pill now lives in the status rail; keep mirroring its state.
        headerObserver.observe(byId('connectionPill'), {attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true});
        observer.observe(byId('chat-content'), {childList: true});
        document.querySelectorAll('#chat-form [data-chat-icon], .galaxy-nav [data-chat-icon], .galaxy-status [data-chat-icon]').forEach(decorateIcon);
        document.querySelectorAll('#session-drawer-close [data-chat-icon], #session-new-btn [data-chat-icon], #integrations-drawer-close [data-chat-icon]').forEach(decorateIcon);
        updateHeader();

        // Status pills glow briefly when their content changes. Attributes are not observed,
        // so the class toggles below cannot re-trigger the observer.
        statusObserver = new MutationObserver(records => {
            for (const record of records) {
                const pill = (record.target.nodeType === 3 ? record.target.parentElement : record.target)?.closest('.pill');
                if (pill) pulsePill(pill);
            }
        });
        statusObserver.observe(status, {childList: true, characterData: true, subtree: true});

        // Submit reaction: the send glyph launches, and the robot cheers when it is already docked.
        submitHandler = () => {
            const draft = byId('user-input');
            if (!draft || !draft.value.trim()) return;
            form.classList.add('is-launching');
            clearTimeout(sendTimer);
            sendTimer = setTimeout(() => form.classList.remove('is-launching'), 600);
            // While the greeting is still shown, launchToAnchor makes the robot wave instead.
            if (!byId('chat-content')?.querySelector('[data-greeting]')) window.ChatRobotMascot?.cue('happy');
        };
        form.addEventListener('submit', submitHandler, {capture: true});

        // Dock the robot in the rail and keep it, plus the scroll button lane, in step with the bars.
        window.ChatRobotMascot?.setPlacement?.(robotDock);
        if (typeof ResizeObserver !== 'undefined') {
            railObserver = new ResizeObserver(syncBarMetrics);
            railObserver.observe(nav);
            const footer = document.querySelector('.app-footer');
            if (footer) railObserver.observe(footer);
        }
        syncBarMetrics();
    }
    function unmount() {
        if (!active) return;
        active = false;
        observer?.disconnect();
        observer = null;
        headerObserver?.disconnect();
        headerObserver = null;
        statusObserver?.disconnect();
        statusObserver = null;
        pillTimers.forEach((timer, pill) => { clearTimeout(timer); pill.classList.remove('is-updated'); });
        pillTimers.clear();
        railObserver?.disconnect();
        railObserver = null;
        const form = byId('chat-form');
        if (form && submitHandler) form.removeEventListener('submit', submitHandler, {capture: true});
        submitHandler = null;
        clearTimeout(sendTimer);
        form?.classList.remove('is-launching');
        clearTimeout(clockTimer);
        navRail = null;
        moves.reverse().forEach(([node, anchor]) => { anchor.replaceWith(node); });
        moves = [];
        owned.forEach(node => node.remove());
        owned = [];
        root.style.removeProperty('--galaxy-footer-height');
        // The robot is back in #chat-box; hand its placement back to the default anchor/greeting logic.
        window.ChatRobotMascot?.setPlacement?.(null);
        byId('chat-content')?.classList.remove('galaxy-welcome-only');
        byId('user-input').placeholder = originalPlaceholder;
    }
    function sync() { root.dataset.theme === 'galaxy' ? mount() : unmount(); }
    window.addEventListener('aurago:themechange', sync);
    document.addEventListener('visibilitychange', clock);
    sync();
})();

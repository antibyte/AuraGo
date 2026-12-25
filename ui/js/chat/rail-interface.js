/* Slim rail chrome shared by the Galaxy, Lollipop, Cyberwar, Retro CRT and 8Bit chat themes. A theme owns placement, while
   the original controls retain their handlers. The *-interface.js files only configure this factory:
   class prefix, mark, extra glyphs, sprite, text keys and where the robot waits.
   Optional: `bitmap: {columns, names: {iconName: cell}}` draws cells of a coloured sprite sheet
   (class <prefix>-sprite with --c/--r) instead of the line glyphs, and `navExtras` lists controls
   that move to the end of the navigation. */
(() => {
    'use strict';
    if (window.AuraGoRailInterface) return;
    const root = document.documentElement;
    const byId = id => document.getElementById(id);
    const translate = key => typeof t === 'function' ? t(key) : key;
    // One listener for all themes, so the leaving chrome has restored the original order
    // before the arriving one moves the same controls.
    const instances = [];
    function syncAll() {
        const theme = root.dataset.theme;
        instances.forEach(item => { if (item.theme !== theme) item.unmount(); });
        instances.forEach(item => { if (item.theme === theme) item.mount(); });
    }
    window.addEventListener('aurago:themechange', syncAll);
    // Sprite symbol per control icon name; generic labels reuse the chat.galaxy_* texts.
    const glyphs = {
        voice: 'mic', more: 'layout-grid', attach: 'paperclip', network: 'users', send: 'send',
        warning: 'shield', target: 'target', home: 'house', conversation: 'message-circle',
        'mood-analytical': 'chart-no-axes-column-increasing', 'mood-curious': 'star', settings: 'settings-2',
        generic: 'sparkles', 'mood-creative': 'lightbulb', document: 'file-text',
        'chevron-down': 'chevron-down', speaker: 'volume-2', 'speaker-muted': 'volume-x', web: 'orbit'
    };
    // Lucide outlines the control sprite lacks, so that no multicolour sprite icon stays in the chrome.
    const basePaths = {
        clear: 'm7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21H7zM22 21H7M5 11l9 9',
        clipboard: 'M9 2h6v4H9zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h6',
        bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
        feedback: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01',
        stop: 'M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z',
        close: 'M18 6 6 18M6 6l12 12',
        soundscape: 'M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2',
        'new-chat': 'M12 5v14M5 12h14'
    };

    function create(config) {
        const theme = config.theme, p = config.prefix, sprite = config.sprite, bitmap = config.bitmap;
        const paths = Object.assign({}, basePaths, config.paths);
        const text = key => config.textPrefix + key;
        let active = false, moves = [], owned = [], observer = null, headerObserver = null, clockTimer = null;
        let originalPlaceholder = '', markCount = 0, iconObserver = null;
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
        function decorateBitmap(node) {
            const cell = bitmap.names[node.dataset.chatIcon];
            let tile = node.querySelector(`:scope > .${p}-sprite`);
            if (cell === undefined) { tile?.remove(); return; }
            if (!tile) {
                tile = element('i', `${p}-sprite`);
                node.append(tile);
            }
            tile.style.setProperty('--c', String(cell % bitmap.columns));
            tile.style.setProperty('--r', String(Math.floor(cell / bitmap.columns)));
        }
        // Coloured icons also reach the controls that are built or renamed later (dialogs, chips, lists).
        function watchBitmapIcons() {
            const decorateTree = node => {
                if (node.matches('[data-chat-icon]')) decorateIcon(node);
                node.querySelectorAll('[data-chat-icon]').forEach(decorateIcon);
            };
            iconObserver = new MutationObserver(records => {
                for (const record of records) {
                    if (record.target.dataset?.chatIcon) decorateIcon(record.target);
                    for (const added of record.addedNodes) if (added.nodeType === 1) decorateTree(added);
                }
            });
            iconObserver.observe(document.body, {childList: true, subtree: true, attributeFilter: ['data-chat-icon']});
            decorateTree(document.body);
        }
        function decorateIcon(node) {
            if (bitmap) { decorateBitmap(node); return; }
            const name = node.dataset.chatIcon;
            const key = glyphs[name], path = paths[name];
            let svg = node.querySelector(`.${p}-glyph`);
            if (!key && !path) { svg?.remove(); return; }
            if (!svg) {
                svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                svg.classList.add(`${p}-glyph`);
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
            const value = path || sprite + '#' + key;
            if (svg.firstChild.getAttribute(attr) !== value) svg.firstChild.setAttribute(attr, value);
        }
        function icon(key) {
            const node = element('span', 'chat-ui-icon');
            node.setAttribute('aria-hidden', 'true');
            node.dataset.chatIcon = key;
            decorateIcon(node);
            return node;
        }
        // Gradient ids in the theme's mark must stay unique per instance.
        function mark() {
            const holder = document.createElement('template');
            holder.innerHTML = config.mark(`${p}-mark-${++markCount}`);
            return holder.content.firstElementChild;
        }
        function updateHeader() {
            if (!active) return;
            document.querySelectorAll('.app-header [data-chat-icon]').forEach(decorateIcon);
            const source = byId('connectionPill');
            const status = document.querySelector(`.${p}-welcome-status`);
            if (source && status) {
                status.textContent = source.textContent;
                status.dataset.state = source.classList.contains('pill-active') ? 'connected' : source.classList.contains('pill-reconnecting') ? 'reconnecting' : 'disconnected';
            }
        }
        function link(href, key, label, className = '') {
            const node = element('a', className);
            node.href = href;
            node.setAttribute('aria-label', translate(label));
            node.append(icon(key), element('span', `${p}-control-label`, translate(label)));
            return node;
        }
        function label(node, key) {
            if (node) own(element('span', `${p}-control-label`, translate('chat.galaxy_' + key)), node);
        }
        function caption(node, i18nKey) {
            if (node) own(element('span', `${p}-control-label`, translate(i18nKey)), node);
        }
        function clock() {
            clearTimeout(clockTimer);
            const node = byId(`${p}-clock`);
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
            content?.classList.toggle(`${p}-welcome-only`, !!row && !content.querySelector('.msg-row'));
            if (!row || row.querySelector(`.${p}-welcome`)) return;
            const card = element('div', `${p}-welcome`);
            card.append(mark());
            const copy = element('div', `${p}-welcome-copy`);
            copy.append(element('small', `${p}-eyebrow`, translate(text('eyebrow'))));
            copy.append(element('h1', '', translate(text('title'))));
            copy.append(element('p', '', translate(text('subtitle'))));
            card.append(copy);
            const choices = element('div', `${p}-suggestions`);
            for (const [index, [key, symbol]] of [['ideas', 'mood-creative'], ['write', 'document'], ['analyze', 'mood-analytical'], ['other', 'generic']].entries()) {
                const button = element('button', `${p}-suggestion`);
                button.type = 'button';
                button.style.setProperty(`--${p}-chip-index`, String(index));
                button.append(icon(symbol), element('span', `${p}-suggestion-text`, translate(text(key))));
                button.addEventListener('click', () => {
                    const input = byId('user-input');
                    if (!input || input.disabled) return;
                    input.value = key === 'other' ? '' : translate(text(key));
                    input.dispatchEvent(new Event('input', {bubbles: true}));
                    input.focus();
                });
                choices.append(button);
            }
            card.append(choices, element('span', `${p}-welcome-status`));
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
            // robotAtFloor: a full-height column, so the robot waits at the foot of the window.
            const floor = !config.robotAtFloor && footer ? footer.getBoundingClientRect().top : window.innerHeight;
            const below = rail.bottom + 10;
            // The headroom keeps the robot's 4px idle float off the composer.
            const size = Math.min(config.robotAtFloor ? 56 : 64, Math.floor(floor - 8 - below));
            if (size < 44) return { parked: true };
            const top = config.robotAtFloor ? Math.max(below, floor - 14 - size) : below;
            return { left: Math.max(4, rail.left + (rail.width - size) / 2), top, size };
        }
        // The space the composer takes from the bottom edge, including its margin and safe area.
        function syncBarMetrics() {
            const footer = document.querySelector('.app-footer');
            if (footer) root.style.setProperty(`--${p}-footer-height`, Math.round(footer.offsetHeight + parseFloat(getComputedStyle(footer).marginBottom)) + 'px');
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
            const nav = own(element('nav', `${p}-nav`), document.body);
            navRail = nav;
            nav.setAttribute('aria-label', translate('common.nav_aria_label'));
            nav.append(link('/desktop', 'home', 'common.nav_desktop'));
            move(byId('integrations-toggle-btn'), nav);
            caption(byId('integrations-toggle-btn'), 'chat.integrations_title');
            move(byId('session-toggle-btn'), nav);
            caption(byId('session-toggle-btn'), 'chat.sessions_title');
            nav.append(link('/dashboard', 'mood-analytical', 'common.nav_dashboard'));
            nav.append(link('/missions', 'mood-curious', 'common.nav_missions'));
            nav.append(link('/config', 'settings', 'common.nav_config', `${p}-nav-settings`));
            for (const id of config.navExtras || []) move(byId(id), nav);
            // Right rail: the live status pills, mirrored in size and glass to the navigation.
            const status = own(element('aside', `${p}-status`), document.body);
            for (const id of ['connectionPill', 'tokenCounter', 'budgetPill', 'creditsPill', 'debug-pill']) move(byId(id), status);
            // The clock is a header segment, not a floating plate.
            const plate = own(element('div', `${p}-clock`), document.querySelector('.app-header'));
            plate.id = `${p}-clock`;
            plate.append(element('time', ''), element('small', ''));
            clock();
            label(byId('personality-select'), 'persona');
            label(byId('moodToggle'), 'mood');
            originalPlaceholder = byId('user-input').placeholder;
            byId('user-input').placeholder = translate(text('placeholder'));
            byId('user-input').dataset.themePlaceholder = 'true';
            // The shared composer owns toggling, outside click, Escape and focus.
            if (!byId('composer-more-btn').classList.contains('is-open')) panel.classList.add('is-hidden');
            greeting();
            observer = new MutationObserver(greeting);
            headerObserver = new MutationObserver(updateHeader);
            headerObserver.observe(document.querySelector('.header-actions'), {attributes: true, attributeFilter: ['data-chat-icon', 'class'], childList: true, subtree: true});
            // The connection pill now lives in the status rail; keep mirroring its state.
            headerObserver.observe(byId('connectionPill'), {attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true});
            observer.observe(byId('chat-content'), {childList: true});
            document.querySelectorAll(`#chat-form [data-chat-icon], .${p}-nav [data-chat-icon], .${p}-status [data-chat-icon]`).forEach(decorateIcon);
            document.querySelectorAll('#session-drawer-close [data-chat-icon], #session-new-btn [data-chat-icon], #integrations-drawer-close [data-chat-icon]').forEach(decorateIcon);
            updateHeader();
            if (bitmap) watchBitmapIcons();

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
            if (bitmap) {
                iconObserver?.disconnect();
                iconObserver = null;
                document.querySelectorAll(`.${p}-sprite`).forEach(node => node.remove());
            }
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
            root.style.removeProperty(`--${p}-footer-height`);
            // The robot is back in #chat-box; hand its placement back to the default anchor/greeting logic.
            window.ChatRobotMascot?.setPlacement?.(null);
            byId('chat-content')?.classList.remove(`${p}-welcome-only`);
            byId('user-input').placeholder = originalPlaceholder;
            delete byId('user-input').dataset.themePlaceholder;
        }
        document.addEventListener('visibilitychange', clock);
        instances.push({theme, mount, unmount});
        syncAll();
    }
    window.AuraGoRailInterface = create;
})();

// KaggleApp: shell, router, rail, top bar and jobs tray. Pages register themselves in window.KagglePages
// and work only through the kit (kaggle/kit*.js).
(function () {
    'use strict';

    const instances = new Map();
    const DISCOVER = ['datasets', 'models', 'notebooks', 'competitions', 'benchmarks', 'forums'];
    const NAV = [
        { entries: [{ page: 'home', icon: 'home', key: 'home' }] },
        { label: 'discover', entries: DISCOVER.map(domain => ({ domain, icon: domain, key: domain })) },
        { label: 'workshop', entries: [{ page: 'projects', icon: 'projects', key: 'projects' }, { page: 'jobs', icon: 'jobs', key: 'jobs' }, { page: 'console', icon: 'api', key: 'api_console' }] }
    ];
    // Pages that bring their own search field.
    const OWN_SEARCH = ['home', 'browse'];
    const SCROLL_PATIENCE = 2000;

    function render(host, windowId, ctx) {
        dispose(windowId);
        host.classList.add('kg-host');
        const root = document.createElement('section');
        root.className = 'kg-app';
        host.replaceChildren(root);
        const kit = window.KaggleKit.create({ ctx, root, windowId });
        const h = kit.h;

        const history = [];
        let current = null;
        let moving = false;
        let scrollWatch = null;
        let account = '';
        let verified = null;
        let statusFailed = false;
        let lastMode = '';
        let trayOpen = false;
        const trayRows = new Map();

        // ---- rail ------------------------------------------------------------------------------------------------------
        const rail = h('nav', { class: 'kg-rail', 'aria-label': kit.t('navigation') });
        const badge = h('span', { class: 'kg-nav-count', 'aria-hidden': 'true', hidden: true });
        const badgeText = h('span', { class: 'kg-sr-only' });

        function navButton(entry) {
            const label = kit.t(entry.key);
            const button = h('button', { type: 'button', class: 'kg-nav', title: label, data: entry.domain ? { domain: entry.domain } : { page: entry.page } },
                kit.icon(entry.icon),
                h('span', { class: 'kg-nav-text', text: label }),
                entry.page === 'jobs' ? [badge, badgeText] : null);
            button.addEventListener('click', () => {
                if (entry.page === 'search') go({ page: 'browse', domain: 'datasets', focusSearch: true });
                else if (entry.page === 'more') moreMenu(button);
                else go(entry.domain ? { page: 'browse', domain: entry.domain } : { page: entry.page });
            });
            return button;
        }

        for (const group of NAV) {
            if (group.label) rail.append(h('div', { class: 'kg-rail-label', text: kit.t(group.label) }));
            rail.append(...group.entries.map(navButton));
        }
        // The bottom bar of the phone layout: these two only show there.
        rail.append(navButton({ page: 'search', icon: 'search', key: 'search' }), navButton({ page: 'more', icon: 'more', key: 'more' }));

        const monogram = h('span', { class: 'kg-monogram', 'aria-hidden': 'true', text: 'K' });
        const accountName = h('b', { text: 'Kaggle' });
        const accountDot = h('i', { class: 'kg-dot' });
        const accountState = h('span', { text: kit.t('loading') });
        const accountLink = h('a', { class: 'kg-account', href: '/config#kaggle', target: '_blank', rel: 'noopener', title: kit.t('kaggle_settings') },
            monogram,
            h('span', { class: 'kg-account-text' }, accountName, h('small', {}, accountDot, accountState)));
        rail.append(accountLink);

        function moreMenu(anchor) {
            const items = DISCOVER.map(domain => ({ key: domain, icon: domain, run: () => go({ page: 'browse', domain }) }));
            items.push({ key: 'api_console', icon: 'api', run: () => go({ page: 'console' }) });
            items.push({ key: 'kaggle_settings', icon: 'settings', href: '/config#kaggle' });
            kit.menu(anchor, items);
        }

        rail.addEventListener('keydown', event => {
            const entries = [...rail.querySelectorAll('.kg-nav, .kg-account')].filter(entry => entry.getClientRects().length);
            // The bottom bar reorders its entries, so the keys follow what is on screen.
            entries.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
            const index = entries.indexOf(document.activeElement);
            if (index < 0) return;
            const next = (index + 1) % entries.length;
            const previous = (index - 1 + entries.length) % entries.length;
            const moves = { ArrowDown: next, ArrowRight: next, ArrowUp: previous, ArrowLeft: previous, Home: 0, End: entries.length - 1 };
            if (!(event.key in moves)) return;
            event.preventDefault();
            entries[moves[event.key]].focus();
        });

        // ---- top bar -----------------------------------------------------------------------------------------------------
        const crumbs = h('div', { class: 'kg-crumbs' });
        const omniInput = h('input', { type: 'search', placeholder: kit.t('search_kaggle'), 'aria-label': kit.t('search_kaggle'), 'aria-keyshortcuts': '/' });
        const omni = h('form', { class: 'kg-omni', role: 'search' }, kit.icon('search'), omniInput, h('kbd', { class: 'kg-kbd', 'aria-hidden': 'true', text: '/' }));
        omni.addEventListener('submit', event => {
            event.preventDefault();
            const domain = DISCOVER.includes(current?.route.domain) ? current.route.domain : 'datasets';
            const query = omniInput.value.trim();
            omniInput.value = '';
            go({ page: 'browse', domain, query });
        });
        omniInput.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            if (omniInput.value) omniInput.value = '';
            else current?.view.focus({ preventScroll: true });
        });
        const trayText = h('span');
        const tray = h('button', { type: 'button', class: 'kg-tray', hidden: true, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', data: { action: 'tray' } }, h('span', { class: 'kg-spin', 'aria-hidden': 'true' }), trayText);
        const top = h('header', { class: 'kg-top' }, crumbs, omni, tray);
        const scroll = h('div', { class: 'kg-scroll' });
        const stage = h('main', { class: 'kg-stage' }, top, scroll);
        const popoverList = h('div', { class: 'kg-popover-list' });
        const popover = h('div', { class: 'kg-popover', role: 'dialog', 'aria-label': kit.t('running_now'), hidden: true },
            popoverList,
            h('div', { class: 'kg-popover-foot' }, kit.button({ key: 'all_jobs', variant: 'quiet', icon: 'jobs', action: 'tray_all_jobs', onClick: () => {
                closeTray(false);
                return go({ page: 'jobs' });
            } })));
        stage.append(popover);
        root.prepend(rail, stage);

        function closeTray(restore) {
            if (!trayOpen) return;
            trayOpen = false;
            popover.hidden = true;
            tray.setAttribute('aria-expanded', 'false');
            if (restore && !tray.hidden) tray.focus();
        }

        function paintTray() {
            const active = kit.hub.active();
            for (const [id, row] of trayRows) {
                if (active.some(job => job.id === id)) continue;
                row.remove();
                trayRows.delete(id);
            }
            active.forEach((job, index) => {
                let row = trayRows.get(job.id);
                if (row) window.KaggleJobs.patch(row, job);
                else {
                    row = window.KaggleJobs.row(job, kit, { compact: true });
                    trayRows.set(job.id, row);
                }
                if (popoverList.children[index] !== row) popoverList.insertBefore(row, popoverList.children[index] || null);
            });
        }

        function syncJobs() {
            const count = kit.hub.active().length;
            badge.hidden = !count;
            badge.textContent = count ? String(count) : '';
            badgeText.textContent = count ? kit.t('jobs_active_n', count) : '';
            if (!count) {
                if (trayOpen && popover.contains(document.activeElement)) current?.view.focus({ preventScroll: true });
                closeTray(false);
            }
            tray.hidden = !count;
            trayText.textContent = kit.t('jobs_active_n', count);
            if (trayOpen) paintTray();
            const newest = kit.hub.jobs().find(job => job.account);
            if (newest && !account) {
                account = newest.account;
                paintAccount();
            }
        }

        tray.addEventListener('click', () => {
            if (trayOpen) {
                closeTray(true);
                return;
            }
            trayOpen = true;
            popover.hidden = false;
            tray.setAttribute('aria-expanded', 'true');
            paintTray();
            popover.querySelector('[data-action="tray_all_jobs"]').focus();
        });
        popover.addEventListener('keydown', event => {
            // Leaving with Tab closes the tray; past the last element of the page the focus returns to its button.
            if (event.key === 'Tab') setTimeout(() => { if (!popover.contains(document.activeElement)) closeTray(document.activeElement === document.body); }, 0);
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            closeTray(true);
        });
        const outside = event => { if (trayOpen && !popover.contains(event.target) && !tray.contains(event.target)) closeTray(false); };
        document.addEventListener('pointerdown', outside, true);

        // ---- account -----------------------------------------------------------------------------------------------------
        function initials(name) {
            const parts = name.split(/[-_.\s]+/).filter(Boolean);
            return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toLocaleLowerCase(kit.lang);
        }

        function paintAccount() {
            const status = kit.status;
            let state = 'credentials_stored';
            let tone = 'muted';
            if (statusFailed) [state, tone] = ['account_unreachable', 'bad'];
            else if (status.enabled === undefined) state = 'loading';
            else if (!status.enabled) state = 'disabled';
            else if (!status.configured) [state, tone] = ['credentials_missing', 'warn'];
            else if (verified === false) [state, tone] = ['account_unreachable', 'warn'];
            else if (status.read_only) [state, tone] = ['read_only', 'warn'];
            else if (verified) [state, tone] = ['connected', 'ok'];
            const name = status.enabled && status.configured && account ? account : '';
            accountName.textContent = name || 'Kaggle';
            monogram.textContent = name ? initials(name) : 'K';
            accountState.textContent = kit.t(state);
            accountDot.dataset.tone = tone;
            accountLink.setAttribute('aria-label', kit.t('kaggle_settings') + ': ' + accountName.textContent + ', ' + accountState.textContent);
        }

        // The account name is asked from Kaggle once; it is never guessed.
        let verifying = false;
        async function verify() {
            const status = kit.status;
            if (verifying || verified || !status.enabled || !status.configured || !status.access?.network) return;
            verifying = true;
            try {
                const result = await kit.api('/test', { method: 'POST', body: {} });
                account = result.account || account;
                verified = true;
            } catch (error) {
                if (error.name === 'AbortError') return;
                verified = false;
            } finally {
                verifying = false;
            }
            paintAccount();
        }

        // ---- router ------------------------------------------------------------------------------------------------------
        const pageName = route => (route.page === 'item' && route.domain === 'competitions' ? 'competition' : route.page);

        function titleOf(route) {
            if (route.page === 'home') return kit.t('home');
            if (route.page === 'browse') return kit.t(route.domain);
            if (route.page === 'item') return route.title || kit.titles.get(route.ref) || route.ref;
            if (route.page === 'projects') return route.title || kit.t('projects');
            if (route.page === 'notebook') return route.file;
            return kit.t(route.page === 'console' ? 'api_console' : 'jobs');
        }

        function paintRail(route) {
            const domain = route.page === 'browse' || route.page === 'item' ? route.domain : '';
            const page = domain ? '' : route.page === 'notebook' ? 'projects' : route.page;
            for (const button of rail.querySelectorAll('.kg-nav')) {
                const bar = button.dataset.page === 'search' ? !!domain : button.dataset.page === 'more' ? page === 'console' : null;
                const selected = domain ? button.dataset.domain === domain : button.dataset.page === page;
                button.setAttribute('aria-current', selected ? 'page' : 'false');
                if (bar !== null) {
                    button.removeAttribute('aria-current');
                    button.toggleAttribute('data-bar-current', bar);
                }
            }
        }

        function paintCrumbs(route) {
            let parent = null;
            if (route.page === 'item') parent = { label: kit.t(route.domain), route: { page: 'browse', domain: route.domain } };
            else if (route.page === 'projects' && route.project) parent = { label: kit.t('projects'), route: { page: 'projects' } };
            const title = h('span', { class: 'kg-crumb-now', text: titleOf(route) });
            if (!parent) {
                crumbs.replaceChildren(title);
                return;
            }
            const up = h('button', { type: 'button', data: { action: 'crumb_parent' }, text: parent.label });
            up.addEventListener('click', () => goUp(parent.route));
            crumbs.replaceChildren(up, kit.icon('chev'), title);
        }

        // Back puts the list where it was, even while its content is still arriving.
        function restoreScroll(view, position) {
            scrollWatch?.stop();
            scroll.scrollTop = position;
            if (!position || scroll.scrollTop >= position - 1) return;
            const observer = new ResizeObserver(() => {
                scroll.scrollTop = position;
                if (scroll.scrollTop >= position - 1) stop();
            });
            const stop = () => {
                observer.disconnect();
                clearTimeout(timer);
                scroll.removeEventListener('wheel', stop);
                scroll.removeEventListener('pointerdown', stop);
                scrollWatch = null;
            };
            const timer = setTimeout(stop, SCROLL_PATIENCE);
            scroll.addEventListener('wheel', stop, { passive: true });
            scroll.addEventListener('pointerdown', stop);
            observer.observe(view);
            scrollWatch = { stop };
        }

        function release() {
            scrollWatch?.stop();
            const page = current;
            current = null;
            try { page?.instance?.dispose?.(); } catch (error) { console.error(error); }
        }

        function fill(entry) {
            const { route, view } = entry;
            try {
                const page = window.KagglePages[pageName(route)];
                if (page) entry.instance = page.mount(view, route, kit) || {};
                else view.append(kit.empty({ icon: 'info', title: titleOf(route) }));
            } catch (error) {
                console.error(error);
                view.replaceChildren(kit.failure(error, () => mount(route)));
            }
        }

        // An item page draws its buttons from what the settings allow, so it opens once they are known.
        function awaitStatus(entry) {
            entry.view.replaceChildren(kit.skeleton('text', 6));
            return kit.refreshStatus().then(() => {
                if (current !== entry) return;
                entry.view.replaceChildren();
                fill(entry);
            }, error => {
                if (current !== entry || error.name === 'AbortError') return;
                entry.view.replaceChildren(kit.failure(error, () => awaitStatus(entry)));
            });
        }

        function mount(route, { position = 0, focus = true } = {}) {
            release();
            closeTray(false);
            const full = route.page === 'notebook';
            const view = h('div', { class: full ? 'kg-view is-full' : 'kg-view kg-page', tabindex: '-1', data: { page: route.page } });
            const entry = { route, view, instance: {} };
            current = entry;
            root.dataset.page = route.page;
            top.hidden = full;
            omni.classList.toggle('is-off', OWN_SEARCH.includes(route.page));
            scroll.replaceChildren(view);
            scroll.scrollTop = 0;
            paintRail(route);
            paintCrumbs(route);
            if (route.page === 'item' && kit.status.enabled === undefined) awaitStatus(entry);
            else fill(entry);
            if (focus) {
                view.focus({ preventScroll: true });
                kit.announce(titleOf(route));
            }
            restoreScroll(view, position);
            if (route.focusSearch) {
                route.focusSearch = false;
                focusSearch();
            }
        }

        async function mayLeave() {
            const answer = current?.instance?.leave?.();
            return (await answer) !== false;
        }

        async function navigate(change) {
            if (moving || kit.disposed) return false;
            moving = true;
            try {
                if (!await mayLeave() || kit.disposed) return false;
                change();
                return true;
            } finally {
                moving = false;
            }
        }

        const sameRoute = (a, b) => ['page', 'domain', 'ref', 'project', 'file', 'operation'].every(key => a[key] === b[key]);

        function go(route, { replace } = {}) {
            return navigate(() => {
                // Choosing the current place again starts it fresh instead of stacking copies of it.
                if (!replace && current && !sameRoute(current.route, route)) history.push({ route: current.route, scroll: scroll.scrollTop });
                if (history.length > 50) history.shift();
                mount(route);
            });
        }

        function back() {
            return navigate(() => {
                const previous = history.pop() || { route: { page: 'home' }, scroll: 0 };
                mount(previous.route, { position: previous.scroll });
            });
        }

        // To the page above this one. Coming from there, it is the way back and keeps its scroll position.
        function goUp(route) {
            const last = history[history.length - 1];
            return last && sameRoute(last.route, route) ? back() : go(route);
        }

        function focusSearch() {
            if (current?.instance?.search && current.instance.search() !== false) return true;
            if (top.hidden || !omni.getClientRects().length) return false;
            omniInput.focus();
            omniInput.select();
            return true;
        }

        kit.router = {
            go,
            back,
            up: goUp,
            get route() { return current?.route || null; },
            setTitle(text) {
                if (!current) return;
                current.route.title = text;
                paintCrumbs(current.route);
            }
        };

        root.addEventListener('keydown', event => {
            if (event.altKey && event.key === 'ArrowLeft') {
                event.preventDefault();
                back();
                return;
            }
            if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
            if (event.target.closest('input, textarea, select, [contenteditable="true"], .cm-editor')) return;
            if (root.querySelector('dialog[open]')) return;
            if (focusSearch()) event.preventDefault();
        });

        // ---- status and events -------------------------------------------------------------------------------------------
        const modeOf = status => [status.enabled, status.configured, status.read_only].join(' ');
        kit.hub.on('status', status => {
            statusFailed = false;
            const mode = modeOf(status);
            if (lastMode && mode !== lastMode) {
                verified = null;
                account = '';
                // The start page depends on the state as a whole: show the matching one.
                if (current?.route.page === 'home') queueMicrotask(() => { if (!kit.disposed) go({ page: 'home' }, { replace: true }); });
            }
            lastMode = mode;
            paintAccount();
            kit.hub.start(status.event_cursor);
            if (!kit.hub.loaded) kit.hub.load().catch(() => {});
            verify();
        });
        kit.hub.on('jobs', syncJobs);

        // Settings are changed in another tab; look again when this one comes back.
        const visible = () => { if (document.visibilityState === 'visible') kit.refreshStatus().catch(() => {}); };
        document.addEventListener('visibilitychange', visible);

        kit.onDispose(() => {
            release();
            document.removeEventListener('pointerdown', outside, true);
            document.removeEventListener('visibilitychange', visible);
        });

        mount({ page: 'home' }, { focus: false });
        kit.refreshStatus().catch(error => {
            if (error.name === 'AbortError') return;
            statusFailed = true;
            paintAccount();
        });
        const held = document.activeElement;
        if (!held || held === document.body || host.contains(held)) current.view.focus({ preventScroll: true });

        instances.set(windowId, {
            dispose() {
                kit.dispose();
                root.querySelectorAll('dialog').forEach(dialog => dialog.remove());
                host.classList.remove('kg-host');
            }
        });
    }

    function dispose(id) {
        instances.get(id)?.dispose();
        instances.delete(id);
    }

    window.KaggleApp = { render, dispose };
})();

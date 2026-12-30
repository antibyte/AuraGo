(function () {
    'use strict';

    // The header: one row in the title bar of the window that holds the window menus, the project, the workspaces and the
    // actions. Where the window has no title bar to give, it stays the first row of the app. This part owns where the header
    // stands, how the others find its parts, what it shows at each width and where its popovers open.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const AI_WIDTH = 760, NAME = 180, NAME_MIN = 40, SEARCH = 140, SEARCH_MAX = 256, SEARCH_START = 196;
    // What the header gives up, one step after the other; data-level holds all steps taken.
    const LEVELS = ['0', '0 1', '0 1 2', '0 1 2 3', '0 1 2 3 4', '0 1 2 3 4 5', '0 1 2 3 4 5 6', '0 1 2 3 4 5 6 7'];
    // Portrait phones have their own header (video-studio.css); there only the word of Export can still go. A small window
    // ends the same way (step 7), so that the name of the project keeps some room.
    const PORTRAIT = ['0', '0 7'];
    const ANCHORS = { '[data-project-popover]': 'project-menu', '[data-jobs-popover]': 'jobs', '[data-shortcuts-popover]': 'palette' };
    const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
    const inTitlebar = s => !!s.header && !!s.header.closest('.vd-window-titlebar');

    // Part of the editor, wherever it stands. The window menus inside the header belong to the shell: a key on a focused menu
    // word never reaches the editor.
    function inside(s, node) {
        if (!node || !s.app || !(s.app.contains(node) || !!s.header && s.header.contains(node))) return false;
        return !(node.closest && node.closest('[data-window-menu-host]'));
    }

    // Right after the markup is written, before anything looks a part up and before the window menus are set.
    function mount(s, host) {
        const header = host.querySelector('.vs-toolbar'), setSlot = s.ctx.setWindowTitlebarSlot;
        s.header = header;
        // The header comes first, as it did in the document.
        s.q = selector => (header.matches(selector) ? header : header.querySelector(selector) || host.querySelector(selector));
        s.qa = selector => Array.from(new Set([...(header.matches(selector) ? [header] : []), ...header.querySelectorAll(selector), ...host.querySelectorAll(selector)]));
        s.headerAI = aiRoom(s);
        const titled = typeof setSlot === 'function' && setSlot(s.id, header, { inlineMenus: true, aiButton: s.headerAI }) !== false;
        header.dataset.place = s.app.dataset.bar = titled ? 'titlebar' : 'app';
        // A listener of the editor also hears the header when that stands outside of it.
        s.listen = (target, type, fn, options) => {
            target.addEventListener(type, fn, options);
            if (titled) header.addEventListener(type, fn, options);
        };
        watch(s, titled);
    }
    function watch(s, titled) {
        const signal = s.abort.signal, header = s.header, refit = () => fit(s);
        const observers = [];
        if (typeof ResizeObserver === 'function') {
            const sizes = new ResizeObserver(refit), win = s.app.closest('.vd-window');
            [header, s.app, win].forEach(element => { if (element) sizes.observe(element); });
            observers.push(sizes);
        }
        if (typeof MutationObserver === 'function') {
            // What is shown, its words and the menus of the shell. Runs before the next paint, so nothing flickers.
            const parts = new MutationObserver(refit);
            parts.observe(header, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'data-mode', 'data-save-state'] });
            const desk = new MutationObserver(refit);
            desk.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-global-menus', 'data-fruity-mode', 'data-scheme'] });
            observers.push(parts, desk);
        }
        signal.addEventListener('abort', () => observers.forEach(observer => observer.disconnect()), { once: true });
        if (document.fonts) {
            const measureAgain = () => { s.headerFit = ''; fit(s); };
            document.fonts.addEventListener('loadingdone', measureAgain, { signal });
            document.fonts.ready.then(() => { if (!s.disposed) measureAgain(); });
        }
        // A menu of the window opens over the app: an open popover would lie beside it.
        header.addEventListener('click', event => {
            if (event.target.closest('[data-window-menu-host]') && P.closePopovers) P.closePopovers(s, null, false);
        }, { signal, capture: true });
        if (!titled) return;
        // The app was what a press on free header space focused; in the title bar it says so itself, so that keys keep working.
        header.addEventListener('pointerdown', event => {
            if (event.target.closest('button, input, select, textarea, a, [data-window-menu-host]')) return;
            setTimeout(() => { if (!s.disposed) s.app.focus({ preventScroll: true }); }, 0);
        }, { signal });
    }
    // Another app may have taken the slot of the window since.
    function dispose(s) {
        if (inTitlebar(s) && s.ctx.setWindowTitlebarSlot) s.ctx.setWindowTitlebarSlot(s.id, null);
    }

    // The AI button of the shell follows the width of the window, not of the slot, so that it cannot swing to and fro.
    function aiRoom(s) {
        const win = s.app.closest('.vd-window');
        return !!win && win.clientWidth >= AI_WIDTH && !(P.isPhone && P.isPhone(s));
    }
    function fit(s) {
        const header = s.header;
        if (s.disposed || !header || !header.isConnected || !header.clientWidth) return;
        const phone = !(P.isPhone && P.isPhone(s)) ? '' : s.app.clientWidth <= 650 ? 'portrait' : 'landscape';
        if (inTitlebar(s)) {
            const ai = aiRoom(s);
            if (ai !== s.headerAI) {
                s.headerAI = ai;
                // A frame later: it changes the width of the header, which may be what is being delivered right now.
                requestAnimationFrame(() => { if (!s.disposed && inTitlebar(s)) s.ctx.setWindowTitlebarSlot(s.id, header, { inlineMenus: true, aiButton: s.headerAI }); });
            }
        }
        const box = header.getBoundingClientRect(), bar = (header.closest('.vd-window-titlebar') || header).getBoundingClientRect();
        const key = [header.clientWidth, header.clientHeight, Math.round(bar.left + bar.width / 2 - box.left), phone, header.dataset.mode,
            document.body.dataset.theme, document.body.dataset.globalMenus, header.textContent,
            Array.from(header.querySelectorAll('button, [data-plan-switch]'), el => (el.hidden ? 'h' : '') + (el.disabled ? 'd' : '')).join()].join('|');
        if (key !== s.headerFit) {
            s.headerFit = key;
            arrange(header, phone);
        }
        placePopovers(s);
    }
    // The natural width of the header at this level, and the width there is.
    function measure(header) {
        const style = getComputedStyle(header), gap = parseFloat(style.columnGap) || 0;
        const items = Array.from(header.children).filter(el => el.getClientRects().length);
        const need = items.reduce((sum, el) => {
            const own = getComputedStyle(el);
            return sum + el.getBoundingClientRect().width + parseFloat(own.marginLeft) + parseFloat(own.marginRight);
        }, gap * Math.max(0, items.length - 1));
        return { need, room: header.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), gap };
    }
    function arrange(header, phone) {
        const menus = header.querySelector('[data-window-menu-host]'), name = header.querySelector('[data-project-name]');
        const tabs = header.querySelector('.vs-workspaces'), actions = header.querySelector('.vs-tb-actions'), search = header.querySelector('.vs-command');
        if (phone) header.dataset.phone = phone;
        else delete header.dataset.phone;
        ['--vs-tabs-push', '--vs-search-w', '--vs-name-w'].forEach(property => header.style.removeProperty(property));
        // While it is measured every part has its natural width (video-studio.css).
        header.dataset.measure = '';
        const levels = phone === 'portrait' ? PORTRAIT : LEVELS;
        let size = null;
        for (const level of levels) {
            header.dataset.level = level;
            menus.toggleAttribute('data-collapsed', phone === 'portrait' || level.includes('4'));
            size = measure(header);
            if (size.need <= size.room) break;
        }
        // The name counts up to 180 px; where there is more room the name gets it.
        const full = name.getClientRects().length ? name.scrollWidth : 0;
        if (full > NAME && size.room > size.need) header.style.setProperty('--vs-name-w', Math.min(full, Math.floor(NAME + size.room - size.need)) + 'px');
        delete header.dataset.measure;
        // The narrowest phones: rather no Redo (the window menu has it) than no name.
        if (phone === 'portrait' && full && name.clientWidth < Math.min(NAME_MIN, full)) header.dataset.level = '0 7 8';

        // The workspaces stand in the middle of the window as far as both sides allow.
        const right = actions.getBoundingClientRect().left;
        let edge = null;
        if (tabs.getClientRects().length) {
            const own = tabs.getBoundingClientRect(), bar = (header.closest('.vd-window-titlebar') || header).getBoundingClientRect();
            const left = Math.max(own.left, Math.min(bar.left + (bar.width - own.width) / 2, right - size.gap - own.width));
            header.style.setProperty('--vs-tabs-push', Math.floor(left - own.left) + 'px');
            edge = left + own.width;
        }
        // The search field takes what is left between the workspaces and the actions.
        if (header.dataset.level !== '0' || phone === 'portrait' || !search) return;
        if (edge === null) {
            const project = header.querySelector('.vs-tb-project').getBoundingClientRect();
            const free = right - size.gap - project.right;
            header.style.setProperty('--vs-search-w', Math.floor(clamp(SEARCH + free, SEARCH, SEARCH_START)) + 'px');
        } else {
            header.style.setProperty('--vs-search-w', Math.floor(clamp(SEARCH + right - size.gap - edge, SEARCH, SEARCH_MAX)) + 'px');
        }
    }

    // Popovers live in the app, so that their sizes and clipping are those of the app; they open below what opened them.
    function placePopovers(s) {
        const app = s.app, open = app.querySelectorAll(':scope > .vs-popovers > .vs-popover:not([hidden])');
        if (!open.length || !app.offsetWidth) return;
        const box = app.getBoundingClientRect(), scale = box.width / app.offsetWidth || 1;
        const top = inTitlebar(s) ? 6 : s.header.offsetHeight + 6;
        open.forEach(pop => {
            const selector = Object.keys(ANCHORS).find(item => pop.matches(item));
            const opener = s.q(`[data-action="${ANCHORS[selector]}"]`), rect = opener && opener.getClientRects().length ? opener.getBoundingClientRect() : null;
            const width = pop.offsetWidth, limit = Math.max(8, app.clientWidth - width - 8);
            const at = !rect ? limit : selector === '[data-project-popover]' ? (rect.left - box.left) / scale : (rect.right - box.left) / scale - width;
            pop.style.setProperty('--vs-pop-x', Math.round(clamp(at, 8, limit)) + 'px');
            pop.style.setProperty('--vs-pop-y', top + 'px');
        });
    }

    Object.assign(P, { inside, mountHeader: mount, disposeHeader: dispose, fitHeader: fit, placePopovers });
})();

    // Popovers and menus of Code Studio, mounted on <body> with one stack per window.
    //
    //   openPopover(anchor, content, options)   content: element, HTML string or (body, handle) => element | string
    //   openMenu(anchor, items, options)        items: list, or a function that returns it (read again by update())
    //   closeOverlays(windowId)                 without an id: the overlays of all windows
    //
    // An anchor is an element, a function that returns one (for controls that a render replaces), a point {x, y, source}
    // or a mouse event (context menu). Opening again on the same element closes the overlay and returns null.
    // Options of both: placement ('bottom-start', 'top-end', 'right' ...), gap, label, title (heading of the sheet),
    //   className, minWidth, maxHeight, matchWidth, returnFocus (element or false), toggle: false (replace, do not close),
    //   onClose(reason), onEscape(event) => true keeps it open.
    //   Popover only: focus (selector, element or false), sheet: true (a sheet on a phone, as menus always are).
    //   Menu only: enter: true (first item active), onSwitch(-1 | 1) for a menu bar.
    // Reasons: select, escape, outside, toggle, replaced, hidden, closed.
    // Menu item: { label, icon | badge (a path), hint, detail, shortcut, run | action, items, checked, type, tone | danger,
    //   disabled, reason, hidden, when, keepOpen }, { type: 'separator' } or { header: 'Text' }. All texts and states can be
    //   functions. type 'radio' is one of a group. keepOpen leaves the menu open and draws it again.
    // The handle: { element, body, open, close(), update(content | items), reposition() }.

    const OVERLAY_SHEET = '(max-width: 640px), (max-height: 480px) and (pointer: coarse)';
    const OVERLAY_FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [contenteditable="true"], [tabindex]:not([tabindex="-1"])';
    const MENU_MAX_HEIGHT = 640;
    const MENU_OPEN_DELAY = 120;
    const MENU_PATH_REST = 300;
    const MENU_TIP_DELAY = 350;
    const MENU_TYPE_PAUSE = 800;

    const overlayStacks = new Map();
    let overlaySerial = 0;
    let overlayFrame = 0;
    let menuPointer = null;
    let menuTip = null;

    function openOverlays() {
        return [...overlayStacks.values()].flat().sort((a, b) => a.serial - b.serial);
    }

    function overlaysAbove(overlay) {
        const stack = overlayStacks.get(overlay.windowId) || [];
        return stack.slice(stack.indexOf(overlay) + 1);
    }

    function closeOverlaysAbove(overlay, reason) {
        for (const item of overlaysAbove(overlay).reverse()) closeOverlay(item, reason);
    }

    function closeOverlays(windowId) {
        const list = windowId === undefined ? openOverlays() : [...(overlayStacks.get(windowId) || [])];
        for (const item of list.reverse()) closeOverlay(item, 'closed');
    }

    function overlayAnchor(raw) {
        const isElement = value => !!value && value.nodeType === 1;
        const event = raw && typeof raw === 'object' && !isElement(raw) && 'clientX' in raw ? raw : null;
        const x = event ? event.clientX : raw && raw.x;
        const y = event ? event.clientY : raw && raw.y;
        if (Number.isFinite(x) && Number.isFinite(y) && !isElement(raw)) {
            // The point stays on its row or line when that scrolls.
            const source = event ? event.target : isElement(raw.source) ? raw.source : null;
            const start = source && source.getBoundingClientRect();
            return {
                point: true, source, keyboard: !!event && event.pointerType === '', element: () => source,
                rect() {
                    const now = source && source.isConnected ? source.getBoundingClientRect() : start;
                    const left = x + (now ? now.left - start.left : 0);
                    const top = y + (now ? now.top - start.top : 0);
                    return { left, top, right: left + (raw.width || 0), bottom: top + (raw.height || 0) };
                }
            };
        }
        let element = null;
        const current = () => {
            if (typeof raw === 'function' && !(element && element.isConnected)) element = raw() || element;
            else if (isElement(raw)) element = raw;
            else if (raw && isElement(raw.target)) element = raw.target;
            return element;
        };
        const source = current();
        return { point: false, source, keyboard: !!source && source.matches(':focus-visible'), element: current, rect: () => current().getBoundingClientRect() };
    }

    function overlayShown(element) {
        return !!element && element.isConnected && element.getClientRects().length > 0;
    }

    function setAnchorExpanded(overlay, open) {
        const element = !overlay.anchor.point && overlay.anchor.element();
        if (!element) return;
        if (open) {
            overlay.hadExpanded = element.hasAttribute('aria-expanded');
            element.setAttribute('aria-expanded', 'true');
        } else if (overlay.hadExpanded) element.setAttribute('aria-expanded', 'false');
        else element.removeAttribute('aria-expanded');
    }

    // Makes room for the new overlay and builds its frame. null: a second press on the anchor closed it.
    function createOverlay(kind, rawAnchor, options) {
        const owner = options.instance || (options.parent && options.parent.owner) || state;
        const anchor = overlayAnchor(rawAnchor);
        if (!owner || (!anchor.point && !anchor.source)) return null;
        const windowId = owner.windowId;
        const stack = () => overlayStacks.get(windowId) || [];
        let focused = document.activeElement;
        const same = !anchor.point && stack().find(item => !item.anchor.point && item.anchor.element() === anchor.source);
        if (same) {
            closeOverlay(same, 'toggle');
            if (options.toggle !== false) return null;
        }
        const parent = options.parent || stack().slice().reverse().find(item => item.element.contains(anchor.source)) || null;
        const replaced = parent ? overlaysAbove(parent) : stack().slice();
        for (const item of replaced.reverse()) closeOverlay(item, 'replaced');
        if (same || replaced.length || !focused || focused === document.body) focused = null;

        const element = document.createElement('div');
        element.className = ['cs-popover', kind === 'menu' ? 'cs-menu' : '', options.className || ''].filter(Boolean).join(' ');
        element.innerHTML = '<div class="cs-sheet-head"></div><div class="cs-popover-body" tabindex="-1"></div>';
        const overlay = {
            kind, owner, windowId, anchor, options, parent, element, focused,
            body: element.lastChild, serial: ++overlaySerial, entries: [], nodes: [], active: -1, cleanups: []
        };
        const name = options.label || options.title || (anchor.point || !anchor.source ? '' : anchor.source.getAttribute('aria-label') || anchor.source.textContent.trim());
        overlay.body.setAttribute('role', kind === 'menu' ? 'menu' : 'dialog');
        if (name) setAttribute(overlay.body, 'aria-label', name);
        // Dialogs lie above popovers, so a popover that belongs to a dialog has to go one layer up.
        if (anchor.source && anchor.source.closest('[aria-modal="true"]')) element.dataset.layer = 'dialog';
        fillSheetHead(overlay, options.title || (anchor.point ? options.label : name));
        overlay.handle = {
            element, body: overlay.body,
            get open() { return !overlay.closed; },
            close: () => closeOverlay(overlay, 'closed'),
            reposition: () => positionOverlay(overlay),
            update(content) {
                if (overlay.closed) return;
                if (kind === 'menu') updateMenu(overlay, content);
                else runWithInstance(owner, () => fillPopover(overlay, content));
                positionOverlay(overlay);
            }
        };
        return overlay;
    }

    function fillSheetHead(overlay, title) {
        const head = overlay.element.firstChild;
        const back = overlay.parent && overlay.options.parent;
        if (!title && !back) { head.remove(); return; }
        const button = (kind, icon, label) => `<button type="button" class="cs-iconbtn" data-sheet="${kind}" aria-label="${esc(label)}">${csIcon(icon, 18)}</button>`;
        head.innerHTML = (back ? button('back', 'back', tr('desktop.back', 'Back')) : '') + `<span class="cs-sheet-title">${signHTML(title)}</span>` + button('close', 'close', tr('desktop.close', 'Close'));
        head.addEventListener('click', event => {
            const action = event.target.closest('[data-sheet]');
            if (action) closeOverlay(action.dataset.sheet === 'back' ? overlay : menuRoot(overlay), 'closed');
        });
    }

    function showOverlay(overlay) {
        const { element, anchor, owner, windowId } = overlay;
        if (!overlayStacks.size) listenForOverlays(true);
        if (!overlayStacks.has(windowId)) overlayStacks.set(windowId, []);
        overlayStacks.get(windowId).push(overlay);
        setAnchorExpanded(overlay, true);
        document.body.appendChild(element);
        positionOverlay(overlay);
        element.addEventListener('animationend', () => overlaysAbove(overlay).forEach(positionOverlay));
        if (!owner.overlayDisposer) {
            owner.overlayDisposer = true;
            addDisposer(owner, () => closeOverlays(windowId));
        }
        const sizes = new ResizeObserver(scheduleOverlays);
        sizes.observe(element);
        overlay.cleanups.push(() => sizes.disconnect());
        if (!overlay.options.parent) watchAnchor(overlay, anchor.source, owner);
    }

    // The anchor goes away with its tab, dock, row or window. The window says so before its own closing animation runs.
    function watchAnchor(overlay, source, owner) {
        const root = owner.root || null;
        const visible = new WeakSet();
        const seen = new IntersectionObserver(entries => {
            for (const { target, isIntersecting } of entries) {
                const element = overlay.anchor.element();
                if (isIntersecting) visible.add(target);
                else if (target !== root && element && element !== target && element.isConnected) seen.observe(element);
                else if (target !== root && overlay.anchor.point && !target.isConnected) continue;
                // A control that was scrolled out of view from the start is no reason to close.
                else if (visible.has(target) || !overlayShown(target)) closeOverlay(overlay, 'hidden');
            }
        });
        for (const target of new Set([source, root])) if (overlayShown(target)) seen.observe(target);
        overlay.cleanups.push(() => seen.disconnect());
        const frame = (source && source.closest('.vd-window')) || (root && root.closest('.vd-window'));
        if (!frame) return;
        const moved = new MutationObserver(() => {
            const leaving = frame.classList.contains('vd-window-minimizing') || frame.classList.contains('vd-window-closing');
            if (leaving || frame.dataset.spaceHidden === 'true' || frame.style.display === 'none') closeOverlay(overlay, 'hidden');
            else scheduleOverlays();
        });
        moved.observe(frame, { attributes: true, attributeFilter: ['class', 'style', 'data-space-hidden'] });
        overlay.cleanups.push(() => moved.disconnect());
    }

    function closeOverlay(overlay, reason) {
        if (overlay.closed) return;
        closeOverlaysAbove(overlay, reason);
        overlay.closed = true;
        const { windowId, element, options, anchor } = overlay;
        const rest = (overlayStacks.get(windowId) || []).filter(item => item !== overlay);
        if (rest.length) overlayStacks.set(windowId, rest);
        else overlayStacks.delete(windowId);
        if (!overlayStacks.size) listenForOverlays(false);
        for (const cleanup of overlay.cleanups) cleanup();
        clearTimeout(overlay.openTimer);
        clearTimeout(overlay.hoverTimer);
        hideMenuTip();
        setAnchorExpanded(overlay, false);
        const lostFocus = element.contains(document.activeElement);
        if (overlay.scrim) overlay.scrim.remove();
        element.remove();
        if (overlay.parent) delete overlay.parent.element.dataset.covered;
        if (lostFocus && options.returnFocus !== false) {
            const source = anchor.element();
            const candidates = [options.returnFocus, overlay.focused, source && source.closest(OVERLAY_FOCUSABLE + ', [tabindex]'), overlay.parent && overlay.parent.body];
            const target = candidates.find(overlayShown);
            if (target) target.focus({ preventScroll: true });
        }
        if (typeof options.onClose === 'function') runWithInstance(overlay.owner, () => options.onClose(reason));
    }

    // ---- Position --------------------------------------------------------------------------------------------------

    function positionOverlay(overlay) {
        if (overlay.closed) return;
        const { element, options, anchor, parent } = overlay;
        const view = window.visualViewport;
        const viewport = view ? { left: view.offsetLeft, top: view.offsetTop, width: view.width, height: view.height } : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
        const sheet = (overlay.kind === 'menu' || options.sheet === true) && window.matchMedia(OVERLAY_SHEET).matches;
        if (sheet !== overlay.sheet) setOverlaySheet(overlay, sheet);
        if (sheet) {
            const below = Math.max(0, window.innerHeight - viewport.top - viewport.height);
            Object.assign(element.style, { left: '', top: '', minWidth: '', bottom: below + 'px', maxHeight: Math.floor(viewport.height * 0.85) + 'px' });
            return;
        }
        const own = anchor.element();
        if (!anchor.point && !overlayShown(own)) return;
        const rect = anchor.rect();
        const box = options.parent ? parent.element.getBoundingClientRect() : rect;
        const minWidth = Math.max(options.minWidth || 0, options.matchWidth ? rect.right - rect.left : 0);
        element.style.bottom = '';
        element.style.minWidth = minWidth ? Math.round(minWidth) + 'px' : '';
        const scroller = overlay.body.querySelector('.cs-popover-scroll') || overlay.body;
        const height = element.offsetHeight + scroller.scrollHeight - scroller.clientHeight;
        const place = placeOverlay({ left: box.left, right: box.right, top: rect.top, bottom: rect.bottom }, { width: element.offsetWidth, height }, viewport, options);
        element.dataset.side = place.side;
        element.toggleAttribute('data-scrolls', height > place.maxHeight);
        Object.assign(element.style, { left: place.left + 'px', top: place.top + 'px', maxHeight: place.maxHeight + 'px' });
        // The scrollbar of a cut list makes it wider.
        if (element.offsetWidth + place.left > viewport.left + viewport.width - OVERLAY_MARGIN) element.style.left = Math.max(OVERLAY_MARGIN, Math.floor(viewport.left + viewport.width - OVERLAY_MARGIN - element.offsetWidth)) + 'px';
    }

    function setOverlaySheet(overlay, sheet) {
        overlay.sheet = sheet;
        overlay.element.toggleAttribute('data-sheet-open', sheet);
        if (overlay.options.parent) {
            overlay.parent.element.toggleAttribute('data-covered', sheet);
            return;
        }
        if (overlay.scrim) overlay.scrim.remove();
        overlay.scrim = null;
        if (!sheet) return;
        // The scrim closes on click, not on press: otherwise the finger would hit what lies below it.
        overlay.scrim = document.createElement('div');
        overlay.scrim.className = 'cs-scrim';
        overlay.scrim.addEventListener('click', () => closeOverlay(overlay, 'outside'));
        overlay.element.before(overlay.scrim);
    }

    function scheduleOverlays() {
        if (overlayFrame) return;
        overlayFrame = requestAnimationFrame(() => {
            overlayFrame = 0;
            openOverlays().forEach(positionOverlay);
        });
    }

    // ---- Closing from outside --------------------------------------------------------------------------------------

    function listenForOverlays(on) {
        const change = on ? 'addEventListener' : 'removeEventListener';
        window[change]('pointerdown', onOverlayPress, true);
        window[change]('keydown', onOverlayKey, true);
        window[change]('blur', onOverlayBlur);
        window[change]('resize', scheduleOverlays);
        document[change]('scroll', onOverlayScroll, { capture: true, passive: true });
        if (window.visualViewport) {
            window.visualViewport[change]('resize', scheduleOverlays);
            window.visualViewport[change]('scroll', scheduleOverlays);
        }
        menuPointer = null;
    }

    // A dialog that was opened from the overlay lies above it. Presses and keys in there belong to the dialog.
    function inDialogAbove(overlay, node) {
        const dialog = node && node.closest ? node.closest('[aria-modal="true"]') : null;
        const layer = dialog || (node && node.parentElement === document.body && node.querySelector('[aria-modal="true"]'));
        return !!layer && !layer.contains(overlay.anchor.source);
    }

    function onOverlayPress(event) {
        const list = openOverlays().reverse();
        const target = event.target;
        if (list.some(item => item.scrim === target)) return;
        for (const overlay of list) {
            // A press on the anchor stays with the anchor: opening it again closes the overlay.
            const anchor = !overlay.anchor.point && overlay.anchor.element();
            if (overlay.element.contains(target) || (anchor && anchor.contains(target)) || inDialogAbove(overlay, target)) return;
            closeOverlay(overlay, 'outside');
        }
    }

    function onOverlayKey(event) {
        const top = openOverlays().pop();
        if (!top || event.key !== 'Escape' || event.isComposing || inDialogAbove(top, document.activeElement)) return;
        event.preventDefault();
        event.stopPropagation();
        if (typeof top.options.onEscape === 'function' && runWithInstance(top.owner, () => top.options.onEscape(event)) === true) return;
        closeOverlay(top, 'escape');
    }

    // A press inside a frame (preview) never arrives here. The window only loses its focus.
    function onOverlayBlur() {
        setTimeout(() => {
            const frame = document.activeElement;
            if (!frame || frame.tagName !== 'IFRAME') return;
            for (const overlay of openOverlays().reverse()) if (!overlay.element.contains(frame)) closeOverlay(overlay, 'outside');
        });
    }

    function onOverlayScroll(event) {
        hideMenuTip();
        const top = openOverlays().pop();
        if (!top || !(event.target.nodeType === 1 && top.element.contains(event.target))) scheduleOverlays();
    }

    // ---- Popover ---------------------------------------------------------------------------------------------------

    function openPopover(anchor, content, options = {}) {
        const overlay = createOverlay('popover', anchor, options);
        if (!overlay) return null;
        runWithInstance(overlay.owner, () => fillPopover(overlay, content));
        showOverlay(overlay);
        overlay.body.addEventListener('keydown', event => {
            if (event.key !== 'Tab') return;
            const controls = [...overlay.element.querySelectorAll(OVERLAY_FOCUSABLE)].filter(overlayShown);
            const edge = event.shiftKey ? controls[0] : controls[controls.length - 1];
            if (document.activeElement !== edge && document.activeElement !== overlay.body && controls.length) return;
            event.preventDefault();
            (event.shiftKey ? controls[controls.length - 1] : controls[0] || overlay.body).focus();
        });
        if (options.focus !== false) {
            const wanted = typeof options.focus === 'string' ? overlay.body.querySelector(options.focus) : options.focus;
            const target = wanted || overlay.body.querySelector('[autofocus], [data-autofocus]') || overlay.body.querySelector(OVERLAY_FOCUSABLE) || overlay.body;
            target.focus({ preventScroll: true });
        }
        return overlay.handle;
    }

    function fillPopover(overlay, content) {
        const { body, handle } = overlay;
        const inside = body.contains(document.activeElement);
        const made = typeof content === 'function' ? content(body, handle) : content;
        if (made && made.nodeType) body.replaceChildren(made);
        else if (typeof made === 'string') body.innerHTML = made;
        if (inside && !body.contains(document.activeElement)) body.focus({ preventScroll: true });
    }

    // ---- Menu ------------------------------------------------------------------------------------------------------

    function openMenu(anchor, items, options = {}) {
        const overlay = createOverlay('menu', anchor, { gap: anchor && anchor.nodeType !== 1 && typeof anchor !== 'function' ? 2 : 4, maxHeight: MENU_MAX_HEIGHT, ...options });
        if (!overlay) return null;
        overlay.source = items;
        overlay.typed = '';
        renderMenu(overlay);
        if (!overlay.entries.length) return null;
        showOverlay(overlay);
        overlay.body.addEventListener('keydown', event => onMenuKey(overlay, event));
        overlay.body.addEventListener('pointermove', event => onMenuPointer(overlay, event));
        overlay.body.addEventListener('pointerleave', event => onMenuLeave(overlay, event));
        overlay.body.addEventListener('click', event => activateMenuItem(overlay, menuIndex(overlay, event.target), false));
        overlay.body.addEventListener('contextmenu', event => event.preventDefault());
        const chosen = overlay.entries.findIndex(entry => entry.type === 'radio' && entry.checked);
        if (chosen >= 0) overlay.nodes[chosen].scrollIntoView({ block: 'nearest' });
        // Menus of the menu bar and submenus start at their first entry; a list opened from its own button with the
        // keyboard starts at the choice that holds now.
        const byKeyboard = !options.parent && overlay.anchor.keyboard;
        if (options.enter || byKeyboard) setActiveItem(overlay, !options.enter && chosen >= 0 ? chosen : menuTarget(overlay.entries, -1, 'Home'));
        else if (!options.parent || overlay.sheet) overlay.body.focus({ preventScroll: true });
        return overlay.handle;
    }

    function renderMenu(overlay) {
        const entries = runWithInstance(overlay.owner, () => menuEntries(overlay.source));
        overlay.entries = entries;
        const lead = entries.some(entry => entry.icon || entry.badge || entry.type === 'checkbox' || entry.type === 'radio');
        overlay.body.innerHTML = entries.map((entry, index) => {
            if (entry.type === 'separator') return '<div class="cs-menu-separator" role="separator"></div>';
            if (entry.type === 'header') return `<div class="cs-menu-header" role="presentation">${signHTML(entry.label)}</div>`;
            const checkable = entry.type !== 'item';
            const picture = entry.badge ? fileBadge(entry.badge) : entry.icon ? csIcon(entry.icon, 16) : '';
            const check = checkable && entry.checked ? csIcon('check', 16) : '';
            const reasonId = entry.reason ? `cs-menu-reason-${overlay.serial}-${index}` : '';
            return `<div class="cs-menu-item" role="${checkable ? 'menuitem' + entry.type : 'menuitem'}" tabindex="-1" data-index="${index}"`
                + (checkable ? ` aria-checked="${entry.checked}"` : '') + (entry.disabled ? ' aria-disabled="true"' : '')
                + (entry.items ? ' aria-haspopup="menu" aria-expanded="false"' : '') + (entry.tone ? ` data-tone="${esc(entry.tone)}"` : '')
                + (reasonId ? ` aria-describedby="${reasonId}"` : '') + (entry.item.id ? ` data-menu-id="${esc(entry.item.id)}"` : '') + '>'
                + (lead ? `<span class="cs-menu-lead">${picture || check}</span>` : '')
                + `<span class="cs-menu-text"><span class="cs-menu-label">${signHTML(entry.label)}</span>`
                + (entry.hint ? `<span class="cs-menu-hint">${signHTML(entry.hint)}</span>` : '')
                + (reasonId ? `<span class="cs-menu-reason" id="${reasonId}">${signHTML(entry.reason)}</span>` : '') + '</span>'
                + (entry.detail ? `<span class="cs-menu-detail">${signHTML(entry.detail)}</span>` : '')
                + (entry.shortcut ? `<kbd class="cs-menu-keys">${esc(entry.shortcut)}</kbd>` : '')
                + (picture && checkable ? `<span class="cs-menu-check">${check}</span>` : '')
                + (entry.items ? `<span class="cs-menu-more">${csIcon('chevron-right', 14)}</span>` : '') + '</div>';
        }).join('');
        overlay.nodes = [...overlay.body.children];
    }

    function updateMenu(overlay, items) {
        if (items !== undefined) overlay.source = items;
        const { active, body } = overlay;
        const top = body.scrollTop;
        const inside = body.contains(document.activeElement);
        closeOverlaysAbove(overlay, 'replaced');
        renderMenu(overlay);
        if (!overlay.entries.length) { closeOverlay(overlay, 'closed'); return; }
        body.scrollTop = top;
        if (inside) setActiveItem(overlay, overlay.entries[active] && overlay.entries[active].stop ? active : -1);
    }

    function menuIndex(overlay, target) {
        const node = target.closest ? target.closest('.cs-menu-item') : null;
        return node ? overlay.nodes.indexOf(node) : -1;
    }

    function menuRoot(overlay) {
        let root = overlay;
        while (root.options.parent) root = root.options.parent;
        return root;
    }

    function setActiveItem(overlay, index, scroll = true) {
        hideMenuTip();
        const before = overlay.nodes[overlay.active];
        if (before) before.classList.remove('is-active');
        overlay.active = index;
        const node = overlay.nodes[index];
        if (!node) { overlay.body.focus({ preventScroll: true }); return; }
        node.classList.add('is-active');
        node.focus({ preventScroll: true });
        if (scroll) node.scrollIntoView({ block: 'nearest' });
        if (overlay.entries[index].reason) menuTip = { timer: setTimeout(() => showMenuTip(overlay, index), MENU_TIP_DELAY) };
    }

    function hideMenuTip() {
        if (!menuTip) return;
        clearTimeout(menuTip.timer);
        if (menuTip.node) menuTip.node.remove();
        menuTip = null;
    }

    // Why an item is disabled. A sheet shows it as a second line instead.
    function showMenuTip(overlay, index) {
        hideMenuTip();
        if (overlay.closed || overlay.sheet) return;
        const node = document.createElement('div');
        node.className = 'cs-menu-tip';
        node.setAttribute('aria-hidden', 'true');
        node.textContent = overlay.entries[index].reason;
        document.body.appendChild(node);
        menuTip = { node };
        const box = overlay.element.getBoundingClientRect();
        const row = overlay.nodes[index].getBoundingClientRect();
        const place = placeOverlay({ left: box.left, right: box.right, top: row.top, bottom: row.bottom }, { width: node.offsetWidth, height: node.offsetHeight }, { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }, { placement: 'right', gap: 6 });
        Object.assign(node.style, { left: place.left + 'px', top: place.top + 'px' });
    }

    function activateMenuItem(overlay, index, byKeyboard) {
        const entry = overlay.entries[index];
        if (!entry) return;
        if (entry.disabled) {
            if (entry.reason) showMenuTip(overlay, index);
            return;
        }
        if (entry.items) { openSubmenu(overlay, index, byKeyboard); return; }
        const run = entry.item.run || entry.item.action;
        const { owner } = overlay;
        if (!entry.item.keepOpen) closeOverlay(menuRoot(overlay), 'select');
        if (typeof run === 'function' && isLiveInstance(owner)) runWithInstance(owner, () => run());
        if (entry.item.keepOpen && !overlay.closed) updateMenu(overlay);
    }

    function openSubmenu(overlay, index, enter) {
        clearTimeout(overlay.openTimer);
        const child = overlaysAbove(overlay)[0];
        if (child && child.options.parentIndex === index) {
            if (enter) setActiveItem(child, menuTarget(child.entries, -1, 'Home'));
            return;
        }
        if (overlay.active !== index) setActiveItem(overlay, index);
        const entry = overlay.entries[index];
        openMenu(() => overlay.nodes[index], entry.items, { parent: overlay, parentIndex: index, enter, label: entry.label, title: entry.label, placement: 'right-start', gap: 1, lift: 6 });
    }

    function onMenuKey(overlay, event) {
        const { key } = event;
        const entry = overlay.entries[overlay.active];
        const typing = overlay.typed && Date.now() - overlay.typedAt < MENU_TYPE_PAUSE;
        const isSub = !!overlay.options.parent;
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(key)) {
            closeOverlaysAbove(overlay, 'closed');
            setActiveItem(overlay, menuTarget(overlay.entries, overlay.active, key));
        } else if (key === 'ArrowRight' && entry && entry.items && !entry.disabled) openSubmenu(overlay, overlay.active, true);
        else if (key === 'ArrowLeft' && isSub) closeOverlay(overlay, 'closed');
        else if (key === 'ArrowLeft' || key === 'ArrowRight') {
            const root = menuRoot(overlay);
            if (root.options.onSwitch) runWithInstance(root.owner, () => root.options.onSwitch(key === 'ArrowLeft' ? -1 : 1));
        } else if (key === 'Enter' || (key === ' ' && !typing)) activateMenuItem(overlay, overlay.active, true);
        else if (key === 'Tab') {
            // The focus is back on the anchor before the browser moves it on.
            closeOverlay(menuRoot(overlay), 'closed');
            return;
        } else if ([...key].length === 1) {
            overlay.typed = typing ? overlay.typed + key : key;
            overlay.typedAt = Date.now();
            const found = menuTypeahead(overlay.entries, overlay.active, overlay.typed);
            if (found >= 0) { closeOverlaysAbove(overlay, 'closed'); setActiveItem(overlay, found); }
        } else return;
        event.preventDefault();
        event.stopPropagation();
    }

    function onMenuPointer(overlay, event) {
        if (event.pointerType === 'touch') return;
        const point = { x: event.clientX, y: event.clientY };
        // Browsers send a move when the menu opens or scrolls under a resting pointer. That is not a choice.
        const rests = menuPointer ? menuPointer.x === point.x && menuPointer.y === point.y : !event.movementX && !event.movementY;
        menuPointer = point;
        if (rests) return;
        const index = menuIndex(overlay, event.target);
        const child = overlaysAbove(overlay)[0];
        clearTimeout(overlay.hoverTimer);
        if (child && index !== child.options.parentIndex && headsForSubmenu(overlay.leftAt || point, point, child.element.getBoundingClientRect())) {
            overlay.hoverTimer = setTimeout(() => hoverMenuItem(overlay, index), MENU_PATH_REST);
            return;
        }
        overlay.leftAt = point;
        hoverMenuItem(overlay, index);
    }

    function hoverMenuItem(overlay, index) {
        const child = overlaysAbove(overlay)[0];
        if (overlay.closed || (child ? index < 0 || index === child.options.parentIndex : index === overlay.active)) return;
        clearTimeout(overlay.openTimer);
        if (child) closeOverlay(child, 'closed');
        setActiveItem(overlay, index, false);
        const entry = overlay.entries[index];
        if (entry && entry.items && !entry.disabled) overlay.openTimer = setTimeout(() => openSubmenu(overlay, index, false), MENU_OPEN_DELAY);
    }

    function onMenuLeave(overlay, event) {
        if (event.pointerType === 'touch') return;
        clearTimeout(overlay.openTimer);
        clearTimeout(overlay.hoverTimer);
        if (!overlaysAbove(overlay).length) setActiveItem(overlay, -1);
    }

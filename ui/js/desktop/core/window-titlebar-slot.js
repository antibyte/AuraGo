    // Title bar slot: an app puts its own controls into the title bar of its window, so menus, app controls and window
    // buttons share one row. Apps call ctx.setWindowTitlebarSlot(windowId, element, options); null brings the standard bar back.
    // Windows without a slot are never touched. The look lives in css/desktop-window-titlebar-slot.css.

    // Whatever handles the pointer itself. Only the free space around it moves, maximizes or closes the window.
    const TITLEBAR_CONTROLS = 'button, input, select, textarea, label, summary, a[href], '
        + '[role="button"], [role="tab"], [role="menuitem"], [role="combobox"], [role="switch"], [role="checkbox"], [role="radio"], [role="slider"], '
        + '[contenteditable]:not([contenteditable="false"]), .vd-window-menu-popover, [data-titlebar-nodrag]';

    // DOM order of the window buttons on skins that do not keep all of them on the right. Keyboard and screen readers
    // follow the DOM, so a slotted bar puts the elements where the skin shows them (--vd-titlebar-buttons).
    const TITLEBAR_BUTTON_ORDER = {
        start: ['close', 'minimize', 'maximize', 'ai-context'],
        split: ['ai-context', 'minimize', 'maximize']
    };

    function isTitlebarControl(target) {
        const control = target && target.closest ? target.closest(TITLEBAR_CONTROLS) : null;
        return !!(control && control.closest('.vd-window-titlebar'));
    }

    // Where the menu bar of a window belongs while the desktop has no global menu bar.
    function windowMenuHost(windowId) {
        const win = state.windows.get(windowId);
        if (!win || !win.element) return null;
        const slot = win.titlebarSlot;
        if (slot && slot.inlineMenus) return slot.wrapper.querySelector('[data-window-menu-host]') || slot.wrapper;
        return win.element.querySelector('.vd-window-titlebar');
    }

    // Moving a node drops its focus and restarts its animations, so only nodes in the wrong place move.
    function placeTitlebarNodes(parent, nodes) {
        nodes.forEach((node, index) => {
            if (parent.children[index] !== node) parent.insertBefore(node, parent.children[index] || null);
        });
    }

    // Runs for every window on each menu bar sync, because a theme change can move the window buttons to the other side.
    function arrangeWindowTitlebarSlot(win) {
        const slot = win && win.titlebarSlot;
        if (!slot) return;
        const side = getComputedStyle(slot.bar).getPropertyValue('--vd-titlebar-buttons').trim() || 'end';
        if (slot.side === side) return;
        slot.side = side;
        const button = action => slot.buttons.find(item => item.dataset.action === action);
        const order = TITLEBAR_BUTTON_ORDER[side];
        const close = side === 'split' ? button('close') : null;
        placeTitlebarNodes(slot.actions, order ? order.map(button).filter(Boolean) : slot.buttons);
        if (side === 'start') placeTitlebarNodes(slot.bar, [slot.titleGroup, slot.actions, slot.wrapper]);
        else placeTitlebarNodes(slot.bar, [slot.titleGroup, close, slot.wrapper, slot.actions].filter(Boolean));
    }

    function removeWindowTitlebarSlot(win) {
        const slot = win.titlebarSlot;
        const menubar = win.element.querySelector('.vd-window-menubar');
        win.titlebarSlot = null;
        placeTitlebarNodes(slot.actions, slot.buttons);
        slot.wrapper.remove();
        placeTitlebarNodes(slot.bar, [slot.titleGroup, slot.actions]);
        if (menubar) slot.bar.appendChild(menubar);
        win.element.classList.remove('has-titlebar-slot', 'slot-no-ai', 'slot-menu-row');
    }

    /**
     * Shows `element` in the title bar of a window, or the standard title bar again with `null`.
     * options.inlineMenus (default true): the window menus join the row, inside the element's [data-window-menu-host] or
     *   after the element when it has none. false keeps them in a row of their own below.
     * options.aiButton (default false): keep the shell's AI button. Without it the window menu offers the same action.
     * Returns false when the window has no title bar to use; the app then shows its controls inside its own content.
     */
    function setWindowTitlebarSlot(windowId, element, options) {
        const win = state.windows.get(windowId);
        const bar = win && win.element ? win.element.querySelector('.vd-window-titlebar') : null;
        if (!bar || win.element.classList.contains('no-titlebar')) return false;
        if (element && !(element instanceof Element)) return false;
        if (!element && !win.titlebarSlot) return true;
        if (state.openWindowMenu && state.openWindowMenu.windowId === windowId) closeWindowMenu();
        if (!element) {
            removeWindowTitlebarSlot(win);
            renderWindowMenus(windowId);
            return true;
        }
        const previous = win.titlebarSlot;
        const menubar = win.element.querySelector('.vd-window-menubar');
        let slot = previous;
        // The same element with other options stays where it is, so its focus and scroll position survive.
        if (!previous || element.parentElement !== previous.wrapper) {
            const titleGroup = bar.querySelector(':scope > .vd-window-title-group');
            const actions = bar.querySelector(':scope > .vd-window-actions');
            if (!titleGroup || !actions) return false;
            const wrapper = document.createElement('div');
            wrapper.className = 'vd-window-titlebar-slot';
            wrapper.appendChild(element);
            slot = { bar, titleGroup, actions, wrapper, buttons: previous ? previous.buttons : [...actions.children], side: '' };
            if (previous) previous.wrapper.replaceWith(wrapper);
        }
        slot.inlineMenus = !options || options.inlineMenus !== false;
        slot.aiButton = !!(options && options.aiButton);
        win.titlebarSlot = slot;
        win.element.classList.add('has-titlebar-slot');
        win.element.classList.toggle('slot-no-ai', !slot.aiButton);
        win.element.classList.toggle('slot-menu-row', !slot.inlineMenus);
        arrangeWindowTitlebarSlot(win);
        const host = windowMenuHost(windowId);
        if (menubar && menubar.parentElement !== host) host.appendChild(menubar);
        renderWindowMenus(windowId);
        if (!win.titlebarSlotCleanup) {
            win.titlebarSlotCleanup = true;
            registerWindowCleanup(windowId, () => { win.titlebarSlot = null; });
        }
        return true;
    }

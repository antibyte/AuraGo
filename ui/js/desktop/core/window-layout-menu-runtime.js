    let activeDesktopWindowLayoutPopup = null;

    function wireWindowLayoutControl(button, id) {
        let holdTimer = 0;
        let suppressNextClick = false;
        button.setAttribute('aria-haspopup', 'menu');
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-controls', 'vd-window-layout-menu');
        button.addEventListener('click', event => {
            if (suppressNextClick) {
                event.preventDefault();
                event.stopPropagation();
                suppressNextClick = false;
                return;
            }
            toggleMaximizeWindow(id);
        });
        button.addEventListener('contextmenu', event => {
            event.preventDefault();
            event.stopPropagation();
            openWindowLayoutMenu(id);
        });
        button.addEventListener('keydown', event => {
            if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
            event.preventDefault();
            openWindowLayoutMenu(id);
        });
        button.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            if (holdTimer) window.clearTimeout(holdTimer);
            holdTimer = window.setTimeout(() => {
                holdTimer = 0;
                suppressNextClick = true;
                openWindowLayoutMenu(id);
            }, 550);
        });
        const cancelHold = () => {
            if (holdTimer) window.clearTimeout(holdTimer);
            holdTimer = 0;
        };
        button.addEventListener('pointerup', () => {
            cancelHold();
            window.setTimeout(() => { suppressNextClick = false; }, 0);
        });
        button.addEventListener('pointercancel', () => { cancelHold(); suppressNextClick = false; });
        button.addEventListener('pointerleave', () => { cancelHold(); suppressNextClick = false; });
    }

    function windowLayoutZones() {
        return DESKTOP_WINDOW_LAYOUT_ZONES.slice();
    }

    function windowLayoutOptions(id) {
        const item = state.windows.get(id);
        if (!item || !item.element || item.isGadget) return [];
        const limits = windowLayoutLimits(item.element);
        return windowLayoutZones().map(zone => {
            const rect = desktopWindowLayoutRect(zone, limits.width, limits.height);
            return { zone, rect, fits: desktopWindowLayoutFits(rect, limits) };
        });
    }

    function windowLayoutCanRestore(id) {
        const item = state.windows.get(id);
        return !!(item && !item.isGadget && item.restoreBounds);
    }

    function closeWindowLayoutPopup(restoreFocus) {
        const popup = activeDesktopWindowLayoutPopup;
        if (!popup) return;
        activeDesktopWindowLayoutPopup = null;
        document.removeEventListener('pointerdown', popup.onPointerDown, true);
        document.removeEventListener('keydown', popup.onKeyDown, true);
        popup.element.remove();
        if (popup.opener) popup.opener.setAttribute('aria-expanded', 'false');
        if (restoreFocus && popup.opener && popup.opener.isConnected) popup.opener.focus({ preventScroll: true });
    }

    function closeWindowLayoutPopupFor(id) {
        const popup = activeDesktopWindowLayoutPopup;
        if (popup && (popup.windowId === id || popup.candidateIds.includes(id))) closeWindowLayoutPopup(false);
    }

    function positionWindowLayoutPopup(popup, anchor) {
        const rect = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
        const margin = 8;
        const width = popup.offsetWidth || 280;
        const height = popup.offsetHeight || 360;
        let left = rect ? rect.left : margin;
        let top = rect ? rect.bottom + 6 : window.innerHeight - height - margin;
        left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
        if (top + height > window.innerHeight - margin) top = rect ? rect.top - height - 6 : margin;
        top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));
        popup.style.left = Math.round(left) + 'px';
        popup.style.top = Math.round(top) + 'px';
    }

    function wireWindowLayoutPopup(popup, opener, windowId, candidateIds) {
        const onPointerDown = event => {
            if (popup.contains(event.target) || event.target === opener) return;
            closeWindowLayoutPopup(false);
        };
        const onKeyDown = event => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                closeWindowLayoutPopup(true);
                return;
            }
            if (event.key === 'Tab') {
                closeWindowLayoutPopup(true);
                return;
            }
            const items = [...popup.querySelectorAll('button:not(:disabled)')];
            if (!items.length) return;
            const index = items.indexOf(document.activeElement);
            let next = null;
            if (event.key === 'ArrowDown') next = items[index < 0 ? 0 : (index + 1) % items.length];
            else if (event.key === 'ArrowUp') next = items[index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length];
            else if (event.key === 'Home') next = items[0];
            else if (event.key === 'End') next = items[items.length - 1];
            if (!next) return;
            event.preventDefault();
            next.focus({ preventScroll: true });
        };
        activeDesktopWindowLayoutPopup = { element: popup, opener, windowId, candidateIds: candidateIds || [], onPointerDown, onKeyDown };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown, true);
    }

    function openWindowLayoutMenu(id) {
        const item = state.windows.get(id);
        const opener = item && item.element && item.element.querySelector('[data-action="maximize"]');
        if (!item || item.isGadget || !opener) return false;
        closeWindowLayoutPopup(false);
        if (state.contextMenu) closeContextMenu(true);
        const menu = document.createElement('div');
        menu.id = 'vd-window-layout-menu';
        menu.className = 'vd-context-menu vd-window-layout-menu';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', t('desktop.window_layouts'));
        const layoutLabels = {
            maximize: 'desktop.maximize',
            'left-half': 'desktop.snap_left',
            'right-half': 'desktop.snap_right',
            'top-half': 'desktop.snap_top_half',
            'bottom-half': 'desktop.snap_bottom_half',
            'top-left': 'desktop.snap_top_left',
            'top-right': 'desktop.snap_top_right',
            'bottom-left': 'desktop.snap_bottom_left',
            'bottom-right': 'desktop.snap_bottom_right'
        };
        const addButton = (labelKey, action, disabled, checked) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'vd-context-item vd-window-layout-item';
            button.setAttribute('role', action === 'restore' ? 'menuitem' : 'menuitemradio');
            if (action !== 'restore') button.setAttribute('aria-checked', checked ? 'true' : 'false');
            const glyph = document.createElement('span');
            glyph.className = 'vd-context-icon';
            glyph.setAttribute('aria-hidden', 'true');
            const region = desktopWindowLayoutRect(action, 2, 2);
            if (region) {
                glyph.classList.add('vd-window-layout-diagram');
                glyph.style.setProperty('--vd-layout-region', `${region.top + 1} / ${region.left + 1} / span ${region.height} / span ${region.width}`);
            } else {
                glyph.textContent = '↶';
            }
            const label = document.createElement('span');
            label.className = 'vd-context-label';
            label.textContent = t(labelKey);
            button.append(glyph, label);
            if (disabled) {
                button.disabled = true;
                button.title = t('desktop.snap_layout_too_small');
                button.setAttribute('aria-description', t('desktop.snap_layout_too_small'));
            } else {
                button.addEventListener('click', () => {
                    closeWindowLayoutPopup(true);
                    if (action === 'restore') restoreWindowFromSnap(id);
                    else applyWindowSnap(item.element, action);
                });
            }
            menu.appendChild(button);
        };
        if (windowLayoutCanRestore(id)) addButton('desktop.restore', 'restore', false, false);
        windowLayoutOptions(id).forEach(option => {
            addButton(layoutLabels[option.zone], option.zone,
                !option.fits, item.snapped === option.zone || (option.zone === 'maximize' && item.maximized));
        });
        document.body.appendChild(menu);
        positionWindowLayoutPopup(menu, opener);
        opener.setAttribute('aria-expanded', 'true');
        wireWindowLayoutPopup(menu, opener, id);
        const first = menu.querySelector('button:not(:disabled)');
        if (first) first.focus({ preventScroll: true });
        return true;
    }


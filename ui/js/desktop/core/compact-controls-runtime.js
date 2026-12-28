    function wireCompactTaskbar() {
        const more = document.getElementById('vd-taskbar-more');
        const overview = document.getElementById('vd-taskbar-window-overview');
        const panel = document.getElementById('vd-taskbar-overflow');
        if (!more || !overview || !panel) return;

        const compact = window.matchMedia('(max-width: 540px)');
        const isCompact = () => compact.matches && document.body?.dataset.shell !== 'dock';
        const close = (restoreFocus = false) => setCompactTaskbarOverflowOpen(false, restoreFocus);
        const sync = () => {
            const enabled = isCompact();
            more.hidden = !enabled;
            overview.hidden = !enabled;
            if (!enabled) {
                const pinId = panel.contains(document.activeElement) && document.activeElement.dataset.pinAppId;
                close(false);
                if (pinId) {
                    const pin = document.querySelector(`#vd-taskbar-apps [data-pin-app-id="${cssSel(pinId)}"]`);
                    if (pin?.getClientRects().length) pin.focus();
                    else document.getElementById('vd-start-button')?.focus();
                }
            }
        };

        more.addEventListener('click', event => {
            if (panel.dataset.open === 'true') {
                close(false);
                return;
            }
            setCompactTaskbarOverflowOpen(true);
            panel.querySelector('button:not([disabled]), [role="button"]')?.focus({ preventScroll: true });
        });
        overview.addEventListener('click', event => {
            event.preventDefault();
            showWindowSwitcher(overview);
        });
        panel.addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target : null;
            const control = target?.closest('button, [role="button"]');
            if (!control || control.id === 'vd-widget-drawer-btn') return;
            queueMicrotask(() => {
                if (panel.dataset.open !== 'true') return;
                close(panel.contains(document.activeElement));
            });
        }, true);
        document.addEventListener('click', event => {
            if (panel.dataset.open !== 'true') return;
            const path = event.composedPath();
            if (path.includes(panel) || path.includes(more)
                || path.some(node => node instanceof Element && node.matches('#vd-widget-drawer, #vd-widget-drawer-backdrop'))) return;
            close(false);
        });
        compact.addEventListener?.('change', sync);
        window.addEventListener('resize', sync, { passive: true });
        window.addEventListener('aurago:desktop-settings', sync);
        sync();
    }

    function setCompactTaskbarOverflowOpen(open, restoreFocus = false) {
        const panel = document.getElementById('vd-taskbar-overflow');
        const more = document.getElementById('vd-taskbar-more');
        if (!panel || !more) return;
        const wasOpen = panel.dataset.open === 'true';
        if (open && !wasOpen) {
            for (const group of taskbarAppGroups()) {
                if (!group.pinned || group.windows.length) continue;
                const button = document.createElement('button');
                button.type = 'button';
                updateTaskbarButton(button, group, 0);
                bindTaskbarButton(button);
                panel.appendChild(button);
            }
            panel.scrollTop = 0;
        } else if (wasOpen && !open) {
            panel.querySelectorAll('.vd-task-button.pinned').forEach(button => button.remove());
        }
        panel.dataset.open = open ? 'true' : 'false';
        more.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (restoreFocus && !more.hidden) more.focus();
        if (wasOpen !== open) reportShellMenus();
    }

    function toggleWidgetDrawer() {
        const drawer = document.getElementById('vd-widget-drawer');
        const backdrop = document.getElementById('vd-widget-drawer-backdrop');
        if (!drawer || !backdrop) return;
        if (drawer.classList.contains('open')) {
            desktopSound('menu.close');
            closeWidgetDrawer();
            return;
        }

        desktopSound('menu.open');
        drawer.classList.add('open');
        backdrop.hidden = false;
        const drawerBtn = document.getElementById('vd-widget-drawer-btn');
        if (drawerBtn) drawerBtn.setAttribute('aria-expanded', 'true');
        reportShellMenus();
        window.requestAnimationFrame(() => backdrop.classList.add('active'));

        if (!drawer.dataset.controlsWired) {
            drawer.dataset.controlsWired = 'true';
            backdrop.addEventListener('click', closeWidgetDrawer);
            const closeBtn = document.getElementById('vd-widget-drawer-close');
            if (closeBtn) closeBtn.addEventListener('click', closeWidgetDrawer);
        }

        renderWidgetDrawerContent(drawer);
        openWidgetDrawerAccessibility(drawer);
    }

    function closeWidgetDrawer() {
        const drawer = document.getElementById('vd-widget-drawer');
        const backdrop = document.getElementById('vd-widget-drawer-backdrop');
        if (!drawer || !backdrop || !drawer.classList.contains('open')) return false;
        const drawerBtn = document.getElementById('vd-widget-drawer-btn');
        drawer.classList.remove('open');
        backdrop.classList.remove('active');
        if (drawerBtn) {
            drawerBtn.setAttribute('aria-expanded', 'false');
        }
        closeWidgetDrawerAccessibility(drawer, drawerBtn);
        window.setTimeout(() => {
            if (!drawer.classList.contains('open')) backdrop.hidden = true;
        }, 220);
        reportShellMenus();
        return true;
    }

    let shellEscapeOwner = '';

    function handleWidgetDrawerEscapeKeydown(event) {
        if (event.key !== 'Escape') return;
        if (shellEscapeOwner) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        const drawer = document.getElementById('vd-widget-drawer');
        const panel = document.getElementById('vd-taskbar-overflow');
        if (event.defaultPrevented) return;
        if (drawer?.classList.contains('open')) shellEscapeOwner = 'widget-drawer';
        else if (panel?.dataset.open === 'true') shellEscapeOwner = 'taskbar-overflow';
        else return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (shellEscapeOwner === 'widget-drawer') toggleWidgetDrawer();
        else if (state.contextMenu && panel.contains(state.contextMenuOpener)) closeContextMenu();
        else setCompactTaskbarOverflowOpen(false, true);
    }

    function handleWidgetDrawerEscapeKeyup(event) {
        if (event.key !== 'Escape' || !shellEscapeOwner) return;
        shellEscapeOwner = '';
        event.preventDefault();
        event.stopImmediatePropagation();
    }

    window.addEventListener('blur', () => { shellEscapeOwner = ''; });

    function wireStartMenuSwipe() {
        const menu = $('vd-start-menu');
        if (!menu) return;
        let swipe = null;
        menu.addEventListener('pointerdown', event => {
            if (!isCompactViewport() || !isTouchLikePointer(event) || event.button !== 0) return;
            if (event.target.closest('input, button, a')) return;
            swipe = { pointerId: event.pointerId, y: event.clientY };
            menu.setPointerCapture(event.pointerId);
        });
        menu.addEventListener('pointerup', event => {
            if (!swipe || swipe.pointerId !== event.pointerId) return;
            const dy = event.clientY - swipe.y;
            if (menu.hasPointerCapture && menu.hasPointerCapture(event.pointerId)) {
                menu.releasePointerCapture(event.pointerId);
            }
            swipe = null;
            if (dy > 60) closeStartMenu();
        });
        menu.addEventListener('pointercancel', event => {
            if (swipe && swipe.pointerId === event.pointerId) {
                swipe = null;
                if (menu.hasPointerCapture && menu.hasPointerCapture(event.pointerId)) {
                    menu.releasePointerCapture(event.pointerId);
                }
            }
        });
    }

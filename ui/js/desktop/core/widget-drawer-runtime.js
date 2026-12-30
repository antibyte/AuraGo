function openWidgetDrawerAccessibility(drawer) {
    drawer.removeAttribute('inert');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-hidden', 'false');
    const mainContent = document.getElementById('main-content');
    if (mainContent) {
        if (drawer.dataset.mainContentWasInert === undefined) {
            drawer.dataset.mainContentWasInert = String(mainContent.inert);
        }
        mainContent.inert = true;
    }
    if (!drawer.dataset.keyboardWired) {
        drawer.dataset.keyboardWired = 'true';
        drawer.addEventListener('keydown', handleWidgetDrawerTab);
    }
    drawer.querySelector('#vd-widget-drawer-close')?.focus({ preventScroll: true });
}

function closeWidgetDrawerAccessibility(drawer, opener) {
    const mainContent = document.getElementById('main-content');
    if (mainContent && drawer.dataset.mainContentWasInert !== undefined) {
        mainContent.inert = drawer.dataset.mainContentWasInert === 'true';
        delete drawer.dataset.mainContentWasInert;
    }
    const focusTarget = [opener, document.getElementById('vd-start-button')]
        .find(element => element?.isConnected && !element.disabled && element.getClientRects().length && !element.closest('[inert]'));
    focusTarget?.focus({ preventScroll: true });
    drawer.setAttribute('inert', '');
    drawer.setAttribute('aria-modal', 'false');
    drawer.setAttribute('aria-hidden', 'true');
}

function handleWidgetDrawerTab(event) {
    if (event.key !== 'Tab' || event.defaultPrevented) return;
    const drawer = event.currentTarget;
    if (!drawer.classList.contains('open')) return;
    const focusable = [...drawer.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')]
        .filter(element => element.getClientRects().length && !element.closest('[inert]'));
    if (!focusable.length) {
        event.preventDefault();
        return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !drawer.contains(active))) {
        event.preventDefault();
        last.focus({ preventScroll: true });
    } else if (!event.shiftKey && (active === last || !drawer.contains(active))) {
        event.preventDefault();
        first.focus({ preventScroll: true });
    }
}

async function renderWidgetDrawerContent(drawer) {
    drawer.querySelectorAll('.vd-widget-drawer-content').forEach(el => el.remove());

    const content = document.createElement('div');
    content.className = 'vd-widget-drawer-content vd-scroll';

    const allWidgets = (state.bootstrap && state.bootstrap.all_widgets) || [];

    if (allWidgets.length === 0) {
        content.innerHTML = `
            <div class="vd-widget-drawer-empty">
                ${t('desktop.widget_drawer_empty')}
            </div>
        `;
        drawer.appendChild(content);
        return;
    }

    const list = document.createElement('div');
    list.className = 'vd-widget-drawer-list';

    allWidgets.forEach(widget => {
        const isVisible = widget.visible !== false;
        const isBuiltin = widget.builtin === true;
        const card = document.createElement('div');
        const iconKey = widget.icon || 'widgets';

        card.className = 'vd-widget-drawer-card';
        card.innerHTML = `
            <div class="vd-widget-drawer-card-icon">${iconMarkup(iconKey, widgetDisplayTitle(widget), 'vd-sprite-file', 22)}</div>
            <div class="vd-widget-drawer-card-text">
                <div class="vd-widget-drawer-card-title">
                    ${esc(widgetDisplayTitle(widget))}
                </div>
                <div class="vd-widget-drawer-card-meta">
                    ${isBuiltin ? t('desktop.widget_builtin') : t('desktop.widget_custom')}
                    ${isVisible ? ' • ' + t('desktop.widget_on_desktop') : ''}
                </div>
            </div>
            <div>
                <button type="button" class="vd-wm-btn vd-widget-drawer-card-btn" data-widget-action="${isVisible ? 'hide' : 'show'}" data-widget-id="${esc(widget.id)}">
                    ${isVisible ? t('desktop.widget_remove_from_desktop') : t('desktop.widget_add_to_desktop')}
                </button>
            </div>
        `;

        const btn = card.querySelector('button');
        btn.addEventListener('click', async e => {
            e.stopPropagation();
            const action = btn.dataset.widgetAction;
            const id = btn.dataset.widgetId;
            if (!id) return;

            btn.disabled = true;
            btn.textContent = '...';

            try {
                await api('/api/desktop/widgets?id=' + encodeURIComponent(id), {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ visible: action === 'show' })
                });
                await loadBootstrap();
                await renderWidgetDrawerContent(drawer);
                const replacement = [...drawer.querySelectorAll('.vd-widget-drawer-card-btn')]
                    .find(button => button.dataset.widgetId === id);
                replacement?.focus({ preventScroll: true });
            } catch (err) {
                showDesktopNotification({
                    title: t('desktop.notification'),
                    message: err.message || t('desktop.widget_update_failed')
                });
                btn.disabled = false;
                btn.textContent = action === 'show'
                    ? t('desktop.widget_add_to_desktop')
                    : t('desktop.widget_remove_from_desktop');
            }
        });

        list.appendChild(card);
    });

    content.appendChild(list);
    drawer.appendChild(content);
}

function updateTaskbarSystemButtonsForMobile() {
    const isMobile = window.useMobileDesktopMode && window.useMobileDesktopMode();
    const widgetsBtn = document.getElementById('vd-widget-drawer-btn');

    if (widgetsBtn) widgetsBtn.style.display = isMobile ? 'none' : '';
}

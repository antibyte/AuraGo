    /* Floating SIP phone gadget: renders the Phone app windowless as a slim
       phone body directly on the desktop (pet-style layer). The app itself is
       mounted through the lazy module loader into the body's host and lays
       itself out for that size. Position, visibility and always-on-top are
       server-persisted desktop settings ('phone_gadget.*'). */
    const GADGET_WINDOW_ID = 'sip-phone-gadget';
    const GADGET_WIDTH = 360;
    const GADGET_MAX_HEIGHT = 720;
    const GADGET_MIN_HEIGHT = 560;
    const GADGET_GRAB_WIDTH = 88;
    const GADGET_GRAB_HEIGHT = 44;
    /* a pointer that moved less than this is a click */
    const GADGET_DRAG_THRESHOLD = 4;

    let gadgetLayer = null;
    let gadgetMounted = false;
    let gadgetMountPromise = null;
    let gadgetDrag = null;
    let gadgetInitialized = false;
    let gadgetUnwatchTheme = null;

    // The gadget must live inside #vd-workspace, as a sibling of #vd-window-layer:
    // .vd-workspace uses isolation:isolate, so z-index comparisons for anything
    // inside it (including --vd-z-window=100) never leak out to compare against
    // body-level elements. Mounting the gadget on document.body instead put it
    // in a *different* stacking context, where the desktop shell (<main
    // class="vd-shell">, no z-index of its own) always won ties by DOM order and
    // its full-viewport, pointer-events:auto surface then swallowed every click
    // meant for the gadget. Keeping both inside .vd-workspace lets a plain
    // numeric comparison against --vd-z-window decide the stacking, and only
    // .vd-window-layer's actual window/icon/widget elements (each opting back
    // into pointer-events:auto) intercept clicks - never an empty background.
    const GADGET_Z_FOCUS = 150;
    const GADGET_Z_ALWAYS_ON_TOP = 998;

    function clearPhoneGadgetZIndex() {
        if (gadgetLayer) gadgetLayer.style.zIndex = '';
    }

    function mountPhoneGadgetIntoWorkspace() {
        if (!gadgetLayer) return;
        const workspace = document.getElementById('vd-workspace');
        if (!workspace) {
            document.body.appendChild(gadgetLayer);
            return;
        }
        // Insert before the disabled overlay so a tie at the shared z=20
        // baseline still lets the overlay (later in DOM order) cover the gadget.
        const disabled = document.getElementById('vd-disabled');
        if (disabled && disabled.parentElement === workspace) {
            if (gadgetLayer.nextSibling !== disabled) workspace.insertBefore(gadgetLayer, disabled);
        } else if (gadgetLayer.parentElement !== workspace) {
            workspace.appendChild(gadgetLayer);
        }
    }

    function phoneGadgetEnabled() {
        return String(settingValue('phone_gadget.enabled')).toLowerCase() === 'true';
    }

    function phoneGadgetAlwaysOnTop() {
        return String(settingValue('phone_gadget.always_on_top')).toLowerCase() === 'true';
    }

    /* where the gadget may be: the workspace, below a top bar if the shell has one */
    function phoneGadgetBounds() {
        const workspace = document.getElementById('vd-workspace');
        const rect = workspace ? workspace.getBoundingClientRect() : null;
        if (!rect || !rect.height) return { top: 0, bottom: window.innerHeight, height: window.innerHeight };
        return { top: Math.max(0, rect.top), bottom: Math.min(window.innerHeight, rect.bottom), height: rect.height };
    }

    function phoneGadgetLayerSize() {
        const bounds = phoneGadgetBounds();
        return {
            w: (gadgetLayer && gadgetLayer.offsetWidth) || GADGET_WIDTH,
            h: (gadgetLayer && gadgetLayer.offsetHeight) || Math.max(GADGET_MIN_HEIGHT, Math.min(GADGET_MAX_HEIGHT, bounds.height - 24))
        };
    }

    function applyPhoneGadgetSize() {
        if (!gadgetLayer) return;
        const bounds = phoneGadgetBounds();
        gadgetLayer.style.height = Math.max(GADGET_MIN_HEIGHT, Math.min(GADGET_MAX_HEIGHT, bounds.height - 24)) + 'px';
    }

    /* The body may hang over an edge, the grab handle never does. */
    function phoneGadgetClampPosition(x, y) {
        const size = phoneGadgetLayerSize();
        const bounds = phoneGadgetBounds();
        const handle = (size.w - GADGET_GRAB_WIDTH) / 2;
        return {
            x: Math.round(Math.max(-handle, Math.min(x, window.innerWidth - handle - GADGET_GRAB_WIDTH))),
            y: Math.round(Math.max(bounds.top, Math.min(y, bounds.bottom - GADGET_GRAB_HEIGHT)))
        };
    }

    function phoneGadgetStoredPosition() {
        const x = parseInt(settingValue('phone_gadget.position_x'), 10);
        const y = parseInt(settingValue('phone_gadget.position_y'), 10);
        if (Number.isFinite(x) && Number.isFinite(y)) return phoneGadgetClampPosition(x, y);
        const size = phoneGadgetLayerSize();
        return phoneGadgetClampPosition(window.innerWidth - size.w - 28, 28);
    }

    function applyPhoneGadgetPosition() {
        if (!gadgetLayer) return;
        const pos = phoneGadgetStoredPosition();
        gadgetLayer.style.left = pos.x + 'px';
        gadgetLayer.style.top = pos.y + 'px';
    }

    function applyPhoneGadgetOnTop() {
        if (!gadgetLayer) return;
        const onTop = phoneGadgetAlwaysOnTop();
        gadgetLayer.dataset.alwaysOnTop = onTop ? 'true' : 'false';
        // Keep the gadget inside #vd-workspace (see comment above GADGET_Z_FOCUS)
        // so its z-index is validly compared against --vd-z-window.
        mountPhoneGadgetIntoWorkspace();
        if (onTop) {
            gadgetLayer.style.zIndex = String(GADGET_Z_ALWAYS_ON_TOP);
        } else {
            // Clear the inline override: CSS's var(--vd-z-phone-gadget, 20)
            // takes over, keeping the gadget below --vd-z-window (100) until
            // the user interacts with it or a window is focused elsewhere.
            clearPhoneGadgetZIndex();
        }
    }

    async function savePhoneGadgetSetting(key, value) {
        const body = await api('/api/desktop/settings', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, value })
        });
        if (!state.bootstrap) state.bootstrap = {};
        state.bootstrap.settings = Object.assign({}, state.bootstrap.settings || {}, (body && body.settings) || { [key]: value });
    }

    function labelPhoneGadgetGrab() {
        const grab = gadgetLayer && gadgetLayer.querySelector('.vd-sip-gadget-grab');
        if (!grab) return;
        const label = sipPhoneText('gadget_menu', 'Phone menu');
        grab.setAttribute('aria-label', label);
        grab.title = label;
    }

    function ensurePhoneGadgetLayer() {
        if (gadgetLayer) return;
        gadgetLayer = document.createElement('div');
        gadgetLayer.id = 'vd-sip-phone-gadget';
        gadgetLayer.className = 'vd-sip-phone-gadget';
        gadgetLayer.innerHTML = '<button type="button" class="vd-sip-gadget-grab" aria-haspopup="menu"><i></i></button>'
            + '<div class="vd-sip-phone-gadget-host" data-sip-phone-gadget-host></div>';
        // Mount inside #vd-workspace (see GADGET_Z_FOCUS comment above) instead
        // of document.body, so pointer-events and z-index stacking behave like
        // every other desktop layer (icons, widgets, windows).
        mountPhoneGadgetIntoWorkspace();
        labelPhoneGadgetGrab();
        const look = window.SipPhoneLook;
        look.theme(gadgetLayer);
        gadgetUnwatchTheme = look.watchTheme(() => {
            if (gadgetLayer) look.theme(gadgetLayer);
        });
        wirePhoneGadgetEvents();
    }

    function mountPhoneGadget() {
        if (gadgetMounted) return Promise.resolve();
        /* switched off and on again while the app still loads: the new layer gets the app that is under way */
        ensurePhoneGadgetLayer();
        applyPhoneGadgetSize();
        applyPhoneGadgetPosition();
        applyPhoneGadgetOnTop();
        if (gadgetMountPromise) return gadgetMountPromise;
        const modules = window.AuraDesktopModules;
        if (!modules || typeof modules.loadAppScript !== 'function') return Promise.resolve();
        gadgetMountPromise = modules.loadAppScript('sip-phone')
            .then(() => {
                if (!gadgetLayer || !gadgetLayer.isConnected || !phoneGadgetEnabled()) return;
                const host = gadgetLayer.querySelector('[data-sip-phone-gadget-host]');
                if (!host || !window.SipPhoneApp || typeof window.SipPhoneApp.render !== 'function') return;
                window.SipPhoneApp.render(host, GADGET_WINDOW_ID, {
                    esc,
                    t,
                    api,
                    iconMarkup,
                    notify: showDesktopNotification,
                    openApp
                });
                gadgetMounted = true;
                /* the phone's translations have arrived with the app */
                labelPhoneGadgetGrab();
                window.SipPhoneLook.theme(gadgetLayer);
            })
            .catch(err => {
                showDesktopNotification({ title: t('desktop.notification'), message: err.message });
            })
            .finally(() => {
                gadgetMountPromise = null;
            });
        return gadgetMountPromise;
    }

    function unmountPhoneGadget() {
        if (window.SipPhoneApp && typeof window.SipPhoneApp.dispose === 'function') {
            window.SipPhoneApp.dispose(GADGET_WINDOW_ID);
        }
        gadgetMounted = false;
        gadgetDrag = null;
        if (gadgetUnwatchTheme) gadgetUnwatchTheme();
        gadgetUnwatchTheme = null;
        if (gadgetLayer) {
            gadgetLayer.remove();
            gadgetLayer = null;
        }
    }

    function syncPhoneGadget() {
        if (!state.bootstrap) return;
        if (phoneGadgetEnabled()) mountPhoneGadget();
        else unmountPhoneGadget();
    }

    /* The grab handle, and every place of the header and the body padding that is not a control. */
    function isPhoneGadgetDragSource(target) {
        if (!target || !target.closest) return false;
        if (target.closest('.vd-sip-gadget-grab')) return true;
        if (target.closest('button, input, select, textarea, a, label, [role="slider"], [role="button"], [contenteditable], [tabindex], .sip-scroll')) return false;
        if (target.closest('.sip-head, .sip-topline')) return true;
        return target === gadgetLayer || target.hasAttribute('data-sip-phone-gadget-host') || target.classList.contains('sip-phone');
    }

    function openPhoneGadgetMenuAtGrab() {
        const grab = gadgetLayer && gadgetLayer.querySelector('.vd-sip-gadget-grab');
        if (!grab) return;
        const rect = grab.getBoundingClientRect();
        showPhoneGadgetContextMenu(rect.left + rect.width / 2 - 115, rect.bottom);
    }

    function wirePhoneGadgetEvents() {
        gadgetLayer.addEventListener('pointerdown', event => {
            if (event.button !== 0 || !isPhoneGadgetDragSource(event.target)) return;
            event.preventDefault();
            gadgetDrag = {
                pointerId: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                offsetX: event.clientX - gadgetLayer.offsetLeft,
                offsetY: event.clientY - gadgetLayer.offsetTop,
                grab: !!event.target.closest('.vd-sip-gadget-grab'),
                moved: false
            };
            gadgetLayer.setPointerCapture(event.pointerId);
        });
        gadgetLayer.addEventListener('pointermove', event => {
            if (!gadgetDrag || gadgetDrag.pointerId !== event.pointerId) return;
            if (!gadgetDrag.moved) {
                if (Math.hypot(event.clientX - gadgetDrag.startX, event.clientY - gadgetDrag.startY) < GADGET_DRAG_THRESHOLD) return;
                gadgetDrag.moved = true;
                gadgetLayer.classList.add('dragging');
            }
            const pos = phoneGadgetClampPosition(event.clientX - gadgetDrag.offsetX, event.clientY - gadgetDrag.offsetY);
            gadgetLayer.style.left = pos.x + 'px';
            gadgetLayer.style.top = pos.y + 'px';
        });
        const finishDrag = event => {
            if (!gadgetDrag || gadgetDrag.pointerId !== event.pointerId) return;
            const drag = gadgetDrag;
            gadgetDrag = null;
            if (!gadgetLayer) return;
            if (gadgetLayer.hasPointerCapture && gadgetLayer.hasPointerCapture(event.pointerId)) {
                gadgetLayer.releasePointerCapture(event.pointerId);
            }
            gadgetLayer.classList.remove('dragging');
            if (event.type !== 'pointerup') {
                applyPhoneGadgetPosition();
            } else if (drag.moved) {
                savePhoneGadgetSetting('phone_gadget.position_x', String(gadgetLayer.offsetLeft)).catch(() => {});
                savePhoneGadgetSetting('phone_gadget.position_y', String(gadgetLayer.offsetTop)).catch(() => {});
            } else if (drag.grab) {
                /* after the click that follows this pointerup, which would close the menu again */
                setTimeout(openPhoneGadgetMenuAtGrab, 0);
            }
        };
        gadgetLayer.addEventListener('pointerup', finishDrag);
        gadgetLayer.addEventListener('pointercancel', finishDrag);
        /* Enter and Space: a click without a pointer. Pointer clicks are handled above. */
        gadgetLayer.querySelector('.vd-sip-gadget-grab').addEventListener('click', event => {
            /* deferred: the document closes open menus on this very click */
            if (event.detail === 0) setTimeout(openPhoneGadgetMenuAtGrab, 0);
        });
        gadgetLayer.addEventListener('contextmenu', event => {
            if (shouldAllowBrowserContextMenu(event)) return;
            event.preventDefault();
            event.stopPropagation();
            showPhoneGadgetContextMenu(event.clientX, event.clientY);
        });
        // Promote the gadget to the focused Z-band when the user interacts with
        // it, unless it is pinned as always-on-top.
        gadgetLayer.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            if (phoneGadgetAlwaysOnTop()) return;
            gadgetLayer.style.zIndex = String(GADGET_Z_FOCUS);
            gadgetLayer.classList.add('active');
        });
    }

    function showPhoneGadgetContextMenu(x, y) {
        const onTop = phoneGadgetAlwaysOnTop();
        showContextMenu(x, y, [
            { label: t('desktop.phone_gadget_open_window'), icon: 'phone', action: () => openApp('sip-phone') },
            { separator: true },
            { label: t('desktop.phone_gadget_always_on_top'), icon: onTop ? 'check-square' : 'square', fallback: onTop ? '✓' : '☐', action: togglePhoneGadgetAlwaysOnTop },
            { label: t('desktop.phone_gadget_remove'), icon: 'x', action: disablePhoneGadget }
        ]);
    }

    function togglePhoneGadgetAlwaysOnTop() {
        const next = !phoneGadgetAlwaysOnTop();
        savePhoneGadgetSetting('phone_gadget.always_on_top', String(next))
            .then(applyPhoneGadgetOnTop)
            .catch(err => showDesktopNotification({ title: t('desktop.notification'), message: err.message }));
    }

    function disablePhoneGadget() {
        savePhoneGadgetSetting('phone_gadget.enabled', 'false')
            .then(syncPhoneGadget)
            .catch(err => showDesktopNotification({ title: t('desktop.notification'), message: err.message }));
    }

    function initPhoneGadgetRuntime() {
        if (gadgetInitialized) return;
        gadgetInitialized = true;
        window.addEventListener('resize', () => {
            if (!gadgetLayer) return;
            applyPhoneGadgetSize();
            applyPhoneGadgetPosition();
        });
        // Re-evaluate once the bootstrap (with server-persisted settings) arrives.
        const check = () => {
            if (state.bootstrap) syncPhoneGadget();
            else setTimeout(check, 150);
        };
        check();
    }

    function focusPhoneGadget() {
        if (!gadgetLayer) return;
        gadgetLayer.style.zIndex = phoneGadgetAlwaysOnTop() ? String(GADGET_Z_ALWAYS_ON_TOP) : String(GADGET_Z_FOCUS);
        gadgetLayer.classList.add('active');
    }

    function blurPhoneGadget() {
        if (!gadgetLayer || phoneGadgetAlwaysOnTop()) return;
        clearPhoneGadgetZIndex();
        gadgetLayer.classList.remove('active');
    }

    window.SipPhoneGadget = {
        init: initPhoneGadgetRuntime,
        sync: syncPhoneGadget,
        focus: focusPhoneGadget,
        blur: blurPhoneGadget
    };

    const WIDGET_FRAME_SHRINK_THRESHOLD = 18;

    function widgetShouldAutoSize(widget) {
        if (widget?.id === "builtin-leafy") return false;
        if (!widget) return true;
        const configAutoSize = widget.config && widget.config.auto_size;
        const configured = widget.auto_size !== undefined
            ? widget.auto_size
            : (widget.autoSize !== undefined ? widget.autoSize : (widget.autosize !== undefined ? widget.autosize : configAutoSize));
        if (configured === undefined || configured === null || configured === '') return true;
        if (configured === false || configured === 0) return false;
        return String(configured).toLowerCase() !== 'false';
    }

    function scheduleWidgetAutoSize(card, widget) {
        if (!card || !widgetShouldAutoSize(widget)) return;
        card.dataset.widgetAutoSize = 'true';
        if (card._widgetResizeFrame) window.cancelAnimationFrame(card._widgetResizeFrame);
        const schedule = () => {
            if (!document.body.contains(card)) return;
            if (card._widgetResizeFrame) window.cancelAnimationFrame(card._widgetResizeFrame);
            card._widgetResizeFrame = window.requestAnimationFrame(() => applyWidgetAutoSize(card, card._widgetLastResizePayload || {}));
        };
        if (window.ResizeObserver && !card._widgetResizeObserver) {
            const observer = new ResizeObserver(schedule);
            const isFrameWidget = !!card.querySelector('.vd-widget-frame-wrap');
            if (!isFrameWidget) observer.observe(card);
            ['.vd-widget-builtin', '.vd-widget-body', '.vd-widget-frame-wrap', '.vd-quickchat-response'].forEach(selector => {
                if (isFrameWidget && selector === '.vd-widget-frame-wrap') return;
                const target = card.querySelector(selector);
                if (target) observer.observe(target);
            });
            card._widgetResizeObserver = observer;
        }
        if (!card._widgetCleanupRegistered) {
            card._widgetCleanupRegistered = true;
            registerWidgetCleanup(() => {
                if (card._widgetResizeFrame) {
                    window.cancelAnimationFrame(card._widgetResizeFrame);
                    card._widgetResizeFrame = 0;
                }
                if (card._widgetResizeObserver) {
                    card._widgetResizeObserver.disconnect();
                    card._widgetResizeObserver = null;
                }
            });
        }
        schedule();
    }

    function syncWidgetGrid() {
        const host = $('vd-widgets');
        const width = $('vd-workspace')?.clientWidth;
        if (!width || !host?.getClientRects().length) return;
        const cards = [...host.querySelectorAll(':scope > .vd-widget:not([data-leafy-owner])')];
        const left = card => Number(card._widgetData?.x || card._widgetData?.X || parseInt(card.style.left, 10) || 0);
        const reflow = cards.some(card => left(card) + WIDGET_WIDTH + 8 > width);
        const wasGrid = host.hasAttribute('data-widget-grid');
        if (reflow) {
            let inset = 0;
            for (const icon of document.querySelectorAll('#vd-icons > .vd-icon')) {
                inset = Math.max(inset, icon.offsetLeft + icon.offsetWidth);
            }
            host.style.setProperty('--vd-widget-grid-left', Math.min(inset, Math.max(0, width - WIDGET_WIDTH - 32)) + 'px');
            host.setAttribute('data-widget-grid', '');
        } else if (wasGrid) {
            host.removeAttribute('data-widget-grid');
            host.style.removeProperty('--vd-widget-grid-left');
            // A narrow initial render may already have clamped the inline position.
            for (const card of cards) card.style.left = snapWidgetPosition(left(card), 8, WIDGET_WIDTH, 0).x + 'px';
        }
    }

    function alignDefaultBuiltinWidgetStack() {
        const weather = document.querySelector('.vd-widget[data-widget-id="builtin-weather"]');
        const sysmon = document.querySelector('.vd-widget[data-widget-id="builtin-sysmon"]');
        if (!weather || !sysmon) return;
        // An automatically placed widget already got a free slot; restacking it
        // under the default composition could land on another widget again.
        if (weather.dataset.widgetAutoSlot === 'true' || sysmon.dataset.widgetAutoSlot === 'true') return;
        const weatherData = weather._widgetData || {};
        const sysmonData = sysmon._widgetData || {};
        const weatherWasMoved = Number(weatherData.x || weatherData.X || 0) !== 0 || Number(weatherData.y || weatherData.Y || 0) !== 0;
        const sysmonWasMoved = Number(sysmonData.x || sysmonData.X || 0) !== 0 || Number(sysmonData.y || sysmonData.Y || 0) !== 0;
        if (weatherWasMoved || sysmonWasMoved) return;
        sysmon.style.left = weather.style.left;
        sysmon.style.top = Math.ceil((weather.offsetTop + weather.offsetHeight + 8) / WIDGET_GRID) * WIDGET_GRID + 'px';
        const meshcore = document.querySelector('.vd-widget[data-widget-id="builtin-meshcore"]');
        if (!meshcore || meshcore.dataset.widgetAutoSlot === 'true') return;
        const meshcoreData = meshcore._widgetData || {};
        const meshcoreWasMoved = Number(meshcoreData.x || meshcoreData.X || 0) !== 0 || Number(meshcoreData.y || meshcoreData.Y || 0) !== 0;
        if (meshcoreWasMoved) return;
        meshcore.style.left = sysmon.style.left;
        meshcore.style.top = Math.ceil((sysmon.offsetTop + sysmon.offsetHeight + 8) / WIDGET_GRID) * WIDGET_GRID + 'px';
    }

    function applyWidgetAutoSize(card, payload) {
        if (!card || card.dataset.widgetAutoSize !== 'true') return;
        const data = payload && typeof payload === 'object' ? payload : {};
        const frameWrap = card.querySelector('.vd-widget-frame-wrap');
        const reportedFrameHeight = Number(data.height || data.h || 0);
        if (frameWrap && reportedFrameHeight > 0) {
            const frameHeight = clampWidgetFrameHeight(card, reportedFrameHeight + WIDGET_FRAME_SCROLLBAR_BUFFER);
            const stableFrameHeight = stableWidgetFrameHeight(card, frameHeight);
            setWidgetPixelVar(card, '--vd-widget-frame-height', stableFrameHeight);
            setWidgetPixelVar(frameWrap, '--vd-widget-frame-height', stableFrameHeight);
        }
        const measuredContentHeight = widgetMeasuredContentHeight(card, data);
        const renderedScrollHeight = reportedFrameHeight > 0 ? 0 : Math.ceil(card.scrollHeight || 0);
        const desiredHeight = Math.max(
            WIDGET_MIN_HEIGHT,
            Math.ceil(Number(data.cardHeight || data.card_height || 0)),
            measuredContentHeight,
            renderedScrollHeight
        );
        setWidgetPixelVar(card, '--vd-widget-auto-height', clampWidgetHeight(card, desiredHeight, WIDGET_MIN_HEIGHT));
        alignDefaultBuiltinWidgetStack();
    }

    function widgetMeasuredContentHeight(card, data) {
        if (!card) return 0;
        let bottom = 0;
        const frameWrap = card.querySelector('.vd-widget-frame-wrap');
        if (frameWrap) bottom = Math.max(bottom, widgetElementBottom(card, frameWrap));
        ['.vd-widget-builtin', '.vd-widget-body', '.vd-quickchat-response'].forEach(selector => {
            const target = card.querySelector(selector);
            if (target) bottom = Math.max(bottom, widgetElementBottom(card, target));
        });
        const requestedCardHeight = Number(data.cardHeight || data.card_height || 0);
        return Math.ceil(Math.max(bottom, requestedCardHeight, 0) + WIDGET_AUTO_SIZE_PADDING);
    }

    function widgetElementBottom(card, element) {
        if (!card || !element) return 0;
        const cardRect = typeof card.getBoundingClientRect === 'function' ? card.getBoundingClientRect() : null;
        const elementRect = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : null;
        const cardStyle = window.getComputedStyle ? window.getComputedStyle(card) : null;
        const paddingBottom = parseFloat(cardStyle && cardStyle.paddingBottom) || 0;
        const rectBottom = cardRect && elementRect ? elementRect.bottom - cardRect.top + paddingBottom : 0;
        const layoutBottom = (element.offsetTop || 0) + Math.max(element.scrollHeight || 0, element.offsetHeight || 0);
        return Math.ceil(Math.max(rectBottom, layoutBottom));
    }

    function resizeWidgetToContent(widgetId, payload) {
        const id = String(widgetId || '');
        if (!id) return;
        const card = document.querySelector(`.vd-widget[data-widget-id="${cssSel(id)}"]`);
        if (!card || card.dataset.widgetAutoSize !== 'true') return;
        const data = payload && typeof payload === 'object' ? payload : {};
        card._widgetLastResizePayload = data;
        applyWidgetAutoSize(card, data);
    }

    function clampWidgetFrameHeight(card, height) {
        const available = Math.max(WIDGET_MIN_FRAME_HEIGHT, widgetAvailableHeight(card) - 32);
        return Math.max(WIDGET_MIN_FRAME_HEIGHT, Math.min(Math.ceil(height), available));
    }

    function stableWidgetFrameHeight(card, nextHeight) {
        const current = Math.ceil(parseFloat(card && card.style.getPropertyValue('--vd-widget-frame-height')) || 0);
        if (current > nextHeight && current - nextHeight <= WIDGET_FRAME_SHRINK_THRESHOLD) return current;
        return nextHeight;
    }

    function clampWidgetHeight(card, height, minimum) {
        return Math.max(minimum, Math.min(Math.ceil(height), widgetAvailableHeight(card)));
    }

    function widgetAvailableHeight(card) {
        const workspace = $('vd-workspace');
        const workspaceHeight = (workspace && workspace.clientHeight) || window.innerHeight || 600;
        const top = card.parentElement?.hasAttribute('data-widget-grid') ? 8 : parseInt(card.style.top, 10) || card.offsetTop || 0;
        return Math.max(WIDGET_MIN_HEIGHT, workspaceHeight - top - WIDGET_MAX_BOTTOM_GAP);
    }

    function setWidgetPixelVar(element, name, value) {
        if (!element) return;
        const next = Math.ceil(value) + 'px';
        if (element.style.getPropertyValue(name) !== next) element.style.setProperty(name, next);
    }

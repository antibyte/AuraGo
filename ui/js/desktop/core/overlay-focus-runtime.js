(function () {
    'use strict';

    const registrations = new Set();
    let windowLayerObserver = null;
    let bodyObserver = null;
    const windowObservers = new Map();
    let scheduledFrame = 0;

    function pointHits(element, x, y) {
        const hit = document.elementFromPoint(x, y);
        return !!hit && (hit === element || element.contains(hit));
    }

    function enoughControlIsExposed(element) {
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height || !element.getClientRects().length) return false;
        const style = window.getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') return false;

        let validSamples = 0;
        let exposedSamples = 0;
        for (const fx of [0.15, 0.5, 0.85]) {
            for (const fy of [0.15, 0.5, 0.85]) {
                const x = rect.left + rect.width * fx;
                const y = rect.top + rect.height * fy;
                if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) continue;
                validSamples++;
                if (pointHits(element, x, y)) exposedSamples++;
            }
        }
        return validSamples > 0 && exposedSamples >= Math.max(2, Math.ceil(validSamples / 3));
    }

    function syncRegistration(registration) {
        const element = registration.element;
        if (!element.isConnected) return;
        const exposed = !document.hidden && enoughControlIsExposed(element);
        if (exposed) {
            if (registration.tabIndex == null) element.removeAttribute('tabindex');
            else element.setAttribute('tabindex', registration.tabIndex);
            if (registration.ariaHidden == null) element.removeAttribute('aria-hidden');
            else element.setAttribute('aria-hidden', registration.ariaHidden);
            return;
        }
        if (document.activeElement === element) element.blur();
        element.setAttribute('tabindex', '-1');
        element.setAttribute('aria-hidden', 'true');
    }

    function syncAll() {
        scheduledFrame = 0;
        if (document.hidden) return;
        registrations.forEach(syncRegistration);
    }

    function scheduleSync() {
        if (scheduledFrame || document.hidden) return;
        scheduledFrame = window.requestAnimationFrame(syncAll);
    }

    function syncWindowObservers(windowLayer) {
        const currentWindows = new Set(windowLayer ? windowLayer.children : []);
        for (const [element, observer] of windowObservers) {
            if (currentWindows.has(element)) continue;
            observer.disconnect();
            windowObservers.delete(element);
        }
        for (const element of currentWindows) {
            if (windowObservers.has(element)) continue;
            const observer = new MutationObserver(scheduleSync);
            observer.observe(element, {
                attributes: true,
                attributeFilter: ['class', 'hidden', 'data-space-hidden', 'aria-hidden']
            });
            windowObservers.set(element, observer);
        }
    }

    function startSharedObservers() {
        if (windowLayerObserver || typeof MutationObserver !== 'function') return;
        const windowLayer = document.getElementById('vd-window-layer');
        if (windowLayer) {
            syncWindowObservers(windowLayer);
            windowLayerObserver = new MutationObserver(records => {
                if (!records.some(record => record.type === 'childList')) return;
                syncWindowObservers(windowLayer);
                scheduleSync();
            });
            windowLayerObserver.observe(windowLayer, { childList: true });
        }
        if (document.body) {
            bodyObserver = new MutationObserver(scheduleSync);
            bodyObserver.observe(document.body, { attributes: true, attributeFilter: ['data-widgets'] });
        }
        window.addEventListener('resize', scheduleSync, { passive: true });
        window.addEventListener('aurago:desktop-window-occlusion-change', scheduleSync);
        window.addEventListener('aurago:desktop-settings', scheduleSync);
        document.addEventListener('visibilitychange', scheduleSync);
        window.visualViewport?.addEventListener('resize', scheduleSync, { passive: true });
        window.visualViewport?.addEventListener('scroll', scheduleSync, { passive: true });
    }

    function stopSharedObservers() {
        if (registrations.size) return;
        windowLayerObserver?.disconnect();
        bodyObserver?.disconnect();
        for (const observer of windowObservers.values()) observer.disconnect();
        windowObservers.clear();
        windowLayerObserver = null;
        bodyObserver = null;
        window.removeEventListener('resize', scheduleSync);
        window.removeEventListener('aurago:desktop-window-occlusion-change', scheduleSync);
        window.removeEventListener('aurago:desktop-settings', scheduleSync);
        document.removeEventListener('visibilitychange', scheduleSync);
        window.visualViewport?.removeEventListener('resize', scheduleSync);
        window.visualViewport?.removeEventListener('scroll', scheduleSync);
        if (scheduledFrame) window.cancelAnimationFrame(scheduledFrame);
        scheduledFrame = 0;
    }

    function watch(element, options = {}) {
        if (!element) return null;
        const registration = {
            element,
            tabIndex: element.getAttribute('tabindex'),
            ariaHidden: element.getAttribute('aria-hidden')
        };
        const localObserver = typeof MutationObserver === 'function' ? new MutationObserver(scheduleSync) : null;
        localObserver?.observe(element, { attributes: true, attributeFilter: ['class', 'hidden'] });
        if (options.visibilityRoot && options.visibilityRoot !== element) {
            localObserver?.observe(options.visibilityRoot, { attributes: true, attributeFilter: ['hidden'] });
        }
        registrations.add(registration);
        startSharedObservers();
        scheduleSync();
        return {
            refresh: scheduleSync,
            dispose() {
                localObserver?.disconnect();
                registrations.delete(registration);
                if (registration.tabIndex == null) element.removeAttribute('tabindex');
                else element.setAttribute('tabindex', registration.tabIndex);
                if (registration.ariaHidden == null) element.removeAttribute('aria-hidden');
                else element.setAttribute('aria-hidden', registration.ariaHidden);
                stopSharedObservers();
            }
        };
    }

    window.AuraDesktopOverlayFocus = { watch };
})();

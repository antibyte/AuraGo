/* AuraSaga kit: element creation, events, clock, randomness, motion and activity watchers; the only file that touches browser globals. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    // Tags a module may create. No script, style, link, iframe, form, img or a: the text of an element is set with
    // textContent, and attributes pass the allow-list below.
    const TAGS = Object.freeze({
        div: 1, span: 1, p: 1, h1: 1, h2: 1, h3: 1, h4: 1, ol: 1, ul: 1, li: 1, button: 1, canvas: 1, input: 1,
        section: 1, aside: 1, header: 1, nav: 1, article: 1, main: 1, footer: 1, dl: 1, dt: 1, dd: 1, label: 1,
        b: 1, i: 1, em: 1, strong: 1, small: 1, br: 1, hr: 1, pre: 1, figure: 1
    });
    const ATTR_NAMES = Object.freeze({
        role: 1, tabindex: 1, type: 1, maxlength: 1, autocomplete: 1, autocapitalize: 1, spellcheck: 1, inputmode: 1,
        placeholder: 1, disabled: 1, hidden: 1, width: 1, height: 1, lang: 1, dir: 1
    });
    const BOOLEAN_ATTRS = Object.freeze({ disabled: 1, hidden: 1 });
    const ARIA_RE = /^aria-[a-z]{3,24}$/;
    const DATA_RE = /^data-sg-[a-z0-9]+(-[a-z0-9]+)*$/;
    const CLASS_TOKEN_RE = /^[A-Za-z0-9_-]{1,64}$/;
    const LOCALE_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/;
    const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
    const ACTIVE_POLL_MS = 400;
    const ATTR_MAX = 400;
    const CANVAS_MAX = 4096;

    function classString(cls) {
        if (typeof cls !== 'string') return '';
        return cls.split(/\s+/).filter(function (token) { return CLASS_TOKEN_RE.test(token); }).join(' ');
    }

    function el(tag, cls, text) {
        const name = typeof tag === 'string' ? tag.toLowerCase() : '';
        const node = document.createElement(TAGS[name] === 1 ? name : 'div');
        const c = classString(cls);
        if (c) node.className = c;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function clear(node) {
        if (!node) return;
        while (node.firstChild) node.removeChild(node.firstChild);
    }

    function attrAllowed(name) {
        return ATTR_NAMES[name] === 1 || ARIA_RE.test(name) || DATA_RE.test(name);
    }

    // Returns true when the attribute was set or removed, false when the name is not on the allow-list.
    function attr(node, name, value) {
        if (!node || typeof node.setAttribute !== 'function' || typeof name !== 'string') return false;
        const n = name.toLowerCase();
        if (!attrAllowed(n)) return false;
        if (value === null || value === undefined || value === false) {
            node.removeAttribute(n);
            return true;
        }
        let v;
        if (value === true) v = BOOLEAN_ATTRS[n] === 1 ? '' : 'true';
        else v = String(value).slice(0, ATTR_MAX);
        node.setAttribute(n, v);
        return true;
    }

    function on(target, type, fn, signal) {
        const noop = function () {};
        if (!target || typeof fn !== 'function' || typeof type !== 'string') return noop;
        if (signal && signal.aborted) return noop;
        let live = true;
        const add = typeof target.addEventListener === 'function';
        const off = function () {
            if (!live) return;
            live = false;
            if (add) target.removeEventListener(type, fn);
            else if (typeof target.removeListener === 'function') target.removeListener(fn);
        };
        if (add) target.addEventListener(type, fn);
        else if (typeof target.addListener === 'function' && type === 'change') target.addListener(fn);
        else return noop;
        if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', off);
        return off;
    }

    function canvas(w, h) {
        const c = el('canvas');
        const width = Math.floor(Number(w));
        const height = Math.floor(Number(h));
        c.width = Number.isFinite(width) ? Math.max(1, Math.min(CANVAS_MAX, width)) : 1;
        c.height = Number.isFinite(height) ? Math.max(1, Math.min(CANVAS_MAX, height)) : 1;
        return c;
    }

    // Wall-clock milliseconds with fractional precision: the origin is captured on first use, not at load.
    let clockBase = null;
    function now() {
        if (clockBase === null) clockBase = Date.now() - performance.now();
        return clockBase + performance.now();
    }

    function after(ms, fn) {
        let live = true;
        const delay = Number.isFinite(ms) && ms > 0 ? ms : 0;
        const id = setTimeout(function () {
            if (!live) return;
            live = false;
            fn();
        }, delay);
        return function cancel() {
            if (!live) return;
            live = false;
            clearTimeout(id);
        };
    }

    // `fn(ts)` gets the same scale as clock.now(), so differences between two frames are milliseconds.
    function frame(fn) {
        let live = true;
        const id = requestAnimationFrame(function () {
            if (!live) return;
            live = false;
            fn(now());
        });
        return function cancel() {
            if (!live) return;
            live = false;
            cancelAnimationFrame(id);
        };
    }

    function random() {
        return Math.random();
    }

    function systemReduced() {
        if (typeof matchMedia !== 'function') return false;
        try {
            return !!matchMedia(REDUCED_QUERY).matches;
        } catch (err) {
            return false;
        }
    }

    // The desktop sets body[data-animations="false"] when the user turns animations off.
    function animationsOff() {
        try {
            return typeof document !== 'undefined' && !!document.body && !!document.body.dataset &&
                document.body.dataset.animations === 'false';
        } catch (err) {
            return false;
        }
    }

    function reduced(settings) {
        const motion = settings && settings.motion;
        if (motion === 'reduced') return true;
        if (motion === 'full') return false;
        return systemReduced() || animationsOff();
    }

    // `fn(systemReduced)` runs when the system setting or the desktop's animations switch changes.
    function onMotion(fn, signal) {
        if (typeof matchMedia !== 'function' || typeof fn !== 'function') return function () {};
        let mq = null;
        try {
            mq = matchMedia(REDUCED_QUERY);
        } catch (err) {
            return function () {};
        }
        const offMedia = on(mq, 'change', function () { fn(!!mq.matches || animationsOff()); }, signal);
        let observer = null;
        if (typeof MutationObserver === 'function' && typeof document !== 'undefined' && document.body) {
            try {
                observer = new MutationObserver(function () { fn(!!mq.matches || animationsOff()); });
                observer.observe(document.body, { attributes: true, attributeFilter: ['data-animations'] });
            } catch (err) {
                observer = null;
            }
        }
        let live = true;
        const off = function () {
            if (!live) return;
            live = false;
            offMedia();
            if (observer) observer.disconnect();
        };
        if (observer && signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', off);
        return off;
    }

    function visible(rootEl) {
        if (typeof document !== 'undefined' && document.hidden) return false;
        if (!rootEl) return false;
        if (rootEl.isConnected === false) return false;
        if (typeof rootEl.getClientRects === 'function') return rootEl.getClientRects().length > 0;
        return true;
    }

    // `fn(active)` runs once at the start and after every change. Active = shell.isActive() is not false, the page is
    // visible and the root element is shown. Polls every 400 ms and listens to visibilitychange.
    function watchActive(shell, rootEl, fn, signal) {
        let last = null;
        let stopped = false;
        let timer = null;
        const offs = [];
        const probe = function () {
            if (stopped) return;
            let active = true;
            if (shell && typeof shell.isActive === 'function') {
                try {
                    active = shell.isActive() !== false;
                } catch (err) {
                    active = true;
                }
            }
            active = active && visible(rootEl);
            if (active !== last) {
                last = active;
                fn(active);
            }
        };
        const stop = function () {
            if (stopped) return;
            stopped = true;
            if (timer !== null) clearInterval(timer);
            timer = null;
            while (offs.length) offs.pop()();
        };
        if (signal && signal.aborted) return stop;
        timer = setInterval(probe, ACTIVE_POLL_MS);
        offs.push(on(document, 'visibilitychange', probe));
        if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', stop);
        probe();
        return stop;
    }

    // `fn(w, h)` gets the content box size. Without ResizeObserver it reports the current client size once.
    function observeSize(node, fn, signal) {
        if (!node || typeof fn !== 'function' || (signal && signal.aborted)) return function () {};
        let stopped = false;
        let ro = null;
        let cancelFallback = null;
        const stop = function () {
            if (stopped) return;
            stopped = true;
            if (ro) ro.disconnect();
            if (cancelFallback) cancelFallback();
        };
        if (typeof ResizeObserver === 'function') {
            ro = new ResizeObserver(function (entries) {
                if (stopped || !entries || !entries.length) return;
                const rect = entries[entries.length - 1].contentRect;
                if (rect) fn(rect.width, rect.height);
            });
            ro.observe(node);
        } else {
            cancelFallback = after(0, function () { fn(node.clientWidth || 0, node.clientHeight || 0); });
        }
        if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', stop);
        return stop;
    }

    function date(at, locale) {
        if (typeof at !== 'number' || !Number.isFinite(at) || Math.abs(at) > 8.64e15) return '';
        const when = new Date(at);
        const code = typeof locale === 'string' && LOCALE_RE.test(locale) ? locale : undefined;
        try {
            return new Intl.DateTimeFormat(code, { dateStyle: 'medium', timeStyle: 'short' }).format(when);
        } catch (err) {
            return when.toISOString().slice(0, 16).replace('T', ' ');
        }
    }

    SG.kit = {
        el: el, clear: clear, attr: attr, on: on, canvas: canvas,
        clock: { now: now, after: after, frame: frame },
        random: random, reduced: reduced, onMotion: onMotion, visible: visible, watchActive: watchActive,
        observeSize: observeSize, date: date, root: root
    };
})(typeof window !== 'undefined' ? window : globalThis);

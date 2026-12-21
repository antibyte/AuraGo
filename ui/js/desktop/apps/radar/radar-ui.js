/* radar-ui.js - shared Radar UI primitives: el(), inline SVG icons, popovers, formatters, prefs. Frozen after the foundation step. */
(function () {
    'use strict';

    function el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    // --- Icons: one original set, 24px viewBox, stroke 1.75, round caps and joins ---
    const ICONS = {
        'radar': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12l6.2-6.2"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
        'play': '<path d="M7 5l12 7-12 7z"/>',
        'stop': '<rect x="6" y="6" width="12" height="12" rx="2"/>',
        'sliders': '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
        'network': '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
        'bolt': '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
        'layers': '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5M3 16.5l9 5 9-5"/>',
        'clock': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        'trash': '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
        'download': '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
        'caret-down': '<path d="M6 9l6 6 6-6"/>',
        'search': '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
        'close': '<path d="M6 6l12 12M18 6L6 18"/>',
        'copy': '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/>',
        'external': '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/>',
        'activity': '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
        'wifi': '<path d="M3 9a14 14 0 0118 0M6 12.5a9.5 9.5 0 0112 0M9 16a5 5 0 016 0"/><circle cx="12" cy="19.2" r="0.8" fill="currentColor"/>',
        'cable': '<path d="M3 8h5v8H3zM16 8h5v8h-5zM8 12h8"/>',
        'shield-check': '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
        'alert-triangle': '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.3v.2"/>',
        'alert-octagon': '<path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z"/><path d="M12 8v5M12 16.3v.2"/>',
        'info': '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.8v.2"/>',
        'check': '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
        'sort': '<path d="M8 20V4M8 4L5 7M8 4l3 3M16 4v16M16 20l-3-3M16 20l3-3"/>',
        'sort-asc': '<path d="M12 19V5M6 11l6-6 6 6"/>',
        'sort-desc': '<path d="M12 5v14M6 13l6 6 6-6"/>',
        'volume': '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/>',
        'volume-off': '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
        'plus': '<path d="M12 5v14M5 12h14"/>',
        'minus': '<path d="M5 12h14"/>',
        'fit': '<path d="M4 9V5a1 1 0 011-1h4M15 4h4a1 1 0 011 1v4M20 15v4a1 1 0 01-1 1h-4M9 20H5a1 1 0 01-1-1v-4"/>',
        'legend': '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>',
        'panel': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
        'cards': '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>',
        'table': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 10v10"/>',
        'topology': '<circle cx="12" cy="5" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="M12 7v5M12 12l-6 4.5M12 12l6 4.5"/>',
        'refresh': '<path d="M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5"/>',
        'more': '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
        'chevron-right': '<path d="M9 6l6 6-6 6"/>',
        'chevron-down': '<path d="M6 9l6 6 6-6"/>',
        'power': '<path d="M12 3v9M6.6 6.6a8 8 0 1010.8 0"/>',
        'plug': '<path d="M8 3v5M16 3v5M5 8h14v3a7 7 0 01-14 0zM12 18v3"/>',
        'box-in': '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>'
    };

    function icon(name, size) {
        const body = ICONS[name];
        if (!body) return '';
        const s = Number(size) > 0 ? Number(size) : 16;
        return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
    }

    function iconEl(name, size) {
        const span = el('span', 'rdr-icon');
        span.innerHTML = icon(name, size);
        return span;
    }

    // --- Popovers: one open at a time per app root ---
    const openByRoot = new WeakMap();

    function popover(opts) {
        const trigger = opts.trigger;
        const panel = opts.panel;
        const root = opts.root || document.body;
        let open = false;
        let onKey = null;
        let onDown = null;

        function close(refocus) {
            if (!open) return;
            open = false;
            panel.hidden = true;
            trigger.setAttribute('aria-expanded', 'false');
            document.removeEventListener('keydown', onKey, true);
            document.removeEventListener('pointerdown', onDown, true);
            document.removeEventListener('click', onDown, true);
            if (openByRoot.get(root) === handle) openByRoot.delete(root);
            if (refocus) trigger.focus();
            if (typeof opts.onClose === 'function') opts.onClose();
        }

        function show() {
            if (open) return;
            const other = openByRoot.get(root);
            if (other) other.close(false);
            open = true;
            panel.hidden = false;
            trigger.setAttribute('aria-expanded', 'true');
            onKey = (ev) => {
                if (ev.key === 'Escape') {
                    ev.stopPropagation();
                    close(true);
                }
            };
            onDown = (ev) => {
                if (panel.contains(ev.target) || trigger.contains(ev.target)) return;
                close(false);
            };
            document.addEventListener('keydown', onKey, true);
            document.addEventListener('pointerdown', onDown, true);
            document.addEventListener('click', onDown, true);
            openByRoot.set(root, handle);
            if (typeof opts.onOpen === 'function') opts.onOpen();
        }

        const handle = {
            open: show,
            close: (refocus) => close(!!refocus),
            toggle: () => { if (open) close(false); else show(); },
            isOpen: () => open,
            dispose: () => close(false)
        };
        panel.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        trigger.addEventListener('click', handle.toggle);
        return handle;
    }

    // Closes whatever popover is open in this app root; returns true when one was closed.
    function closePopover(root) {
        const cur = openByRoot.get(root);
        if (!cur) return false;
        cur.close(true);
        return true;
    }

    // --- Formatters ---
    function fmtMs(v) {
        return Number(v || 0).toFixed(1);
    }

    function fmtDuration(ms) {
        return window.RadarCore.formatDuration(ms);
    }

    function uiLang() {
        return String(window.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
    }

    // Second argument: a language code, or a translator function (then the document language is used).
    function fmtRelTime(date, t) {
        const d = date instanceof Date ? date : new Date(date);
        if (Number.isNaN(d.getTime())) return '';
        const lang = typeof t === 'string' ? t : uiLang();
        const diff = (d.getTime() - Date.now()) / 1000;
        const abs = Math.abs(diff);
        let value;
        let unit;
        if (abs < 45) { value = 0; unit = 'second'; }
        else if (abs < 3600) { value = Math.round(diff / 60); unit = 'minute'; }
        else if (abs < 86400) { value = Math.round(diff / 3600); unit = 'hour'; }
        else { value = Math.round(diff / 86400); unit = 'day'; }
        try {
            return new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(value, unit);
        } catch (_) {
            return d.toLocaleString();
        }
    }

    function fmtDateTime(date, lang) {
        const d = date instanceof Date ? date : new Date(date);
        if (Number.isNaN(d.getTime())) return '';
        try {
            return new Intl.DateTimeFormat(lang || uiLang(), { dateStyle: 'medium', timeStyle: 'short' }).format(d);
        } catch (_) {
            return d.toLocaleString();
        }
    }

    // --- Prefs: one versioned object in localStorage ---
    function prefs(key) {
        const storageKey = key || 'aurago.radar.prefs.v1';
        function read() {
            try {
                const raw = window.localStorage.getItem(storageKey);
                const obj = raw ? JSON.parse(raw) : null;
                return obj && typeof obj === 'object' ? obj : {};
            } catch (_) {
                return {};
            }
        }
        return {
            get(name, fallback) {
                const obj = read();
                return Object.prototype.hasOwnProperty.call(obj, name) ? obj[name] : fallback;
            },
            set(name, value) {
                try {
                    const obj = read();
                    obj[name] = value;
                    window.localStorage.setItem(storageKey, JSON.stringify(obj));
                } catch (_) { /* storage unavailable */ }
            }
        };
    }

    window.RadarUI = { el, icon, iconEl, popover, closePopover, fmtMs, fmtDuration, fmtRelTime, fmtDateTime, uiLang, prefs };
})();

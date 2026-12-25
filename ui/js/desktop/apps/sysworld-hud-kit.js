// Shared pieces of the System World HUD: element helpers, the line icons of the dock and the popovers.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const PATHS = {
        overview: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c-5 5-5 12 0 17 5-5 5-12 0-17"/>',
        walk: '<circle cx="13.5" cy="4.8" r="1.8"/><path d="M12.5 8.5 10 14l3 2.5 1 4.5M10 14l-2 6.5M12.5 8.5 16 12l2.5.8M12.5 8.5 8.8 10.2 8 13"/>',
        fly: '<path d="M12 9.5v5M9 12h6M8.8 9.6 6 6.8M15.2 9.6 18 6.8M8.8 14.4 6 17.2M15.2 14.4l2.8 2.8"/><circle cx="5" cy="5.8" r="2.6"/><circle cx="19" cy="5.8" r="2.6"/><circle cx="5" cy="18.2" r="2.6"/><circle cx="19" cy="18.2" r="2.6"/>',
        ride: '<rect x="5.5" y="5" width="13" height="12.5" rx="3.5"/><path d="M5.5 11.5h13M9 3h6M12 3v2M8.5 17.5 7 21M15.5 17.5 17 21"/><path d="M9 14.6h.1M15 14.6h.1"/>',
        tour: '<circle cx="12" cy="12" r="8.5"/><path d="m10 8.6 5.6 3.4-5.6 3.4z"/>',
        map: '<path d="M3.5 6.5 9 4.5l6 2 5.5-2v13l-5.5 2-6-2-5.5 2zM9 4.5v13M15 6.5v13"/>',
        sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
        sound: '<path d="M4 9.5v5h3.5L12.5 19V5L7.5 9.5zM16 9a4.2 4.2 0 0 1 0 6M18.5 6.5a7.8 7.8 0 0 1 0 11"/>',
        muted: '<path d="M4 9.5v5h3.5L12.5 19V5L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>',
        picture: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
        photo: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
        help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1.1 1-1.1 1.8v.3M12 16.6h.01"/>',
        search: '<circle cx="11" cy="11" r="6"/><path d="m15.5 15.5 4.5 4.5"/>',
        close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
        mouse: '<rect x="6.5" y="3.5" width="11" height="17" rx="5.5"/><path d="M12 3.5v7M6.5 10.5h11"/>',
        compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
        island: '<path d="M3 17.5c2-1 3.5-1 5 0s3 1 4.5 0 3-1 4.5 0 2.500 1 4 0M6 14.5l4-7 2.5 4 2-2.500 3.500 5.500"/><circle cx="17" cy="6" r="2"/>',
    };
    const el = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls || ''; if (text != null) n.textContent = text; return n; };
    const svg = name => '<svg class="sw-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (PATHS[name] || '') + '</svg>';

    // One popover at a time. Escape closes and returns to the toggle; a pointer outside closes.
    function popovers(root, focusBack) {
        const list = [];
        const close = (restore = false) => {
            for (const p of list) {
                if (p.panel.hidden) continue;
                const inside = p.panel.contains(document.activeElement);
                p.panel.hidden = true; p.toggle.setAttribute('aria-expanded', 'false');
                if (restore || inside) (p.toggle.offsetParent ? p.toggle : focusBack())?.focus?.({ preventScroll: true });
            }
        };
        const outside = e => { if (!list.some(p => p.panel.contains(e.target) || p.toggle.contains(e.target))) close(); };
        root.addEventListener('pointerdown', outside, true);
        return {
            add(toggle, panel) {
                panel.hidden = true; panel.setAttribute('role', 'dialog'); toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-haspopup', 'dialog');
                list.push({ toggle, panel });
                toggle.addEventListener('click', e => {
                    const open = panel.hidden; close(); if (!open || root.classList.contains('sw-arriving')) return;
                    panel.hidden = false; toggle.setAttribute('aria-expanded', 'true');
                    // Keyboard activation (detail 0) moves into the dialog; a pointer keeps its place.
                    if (e.detail === 0) panel.querySelector('button:not(:disabled),input:checked,input:not([type=radio]),select')?.focus({ preventScroll: true });
                });
                panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); } });
                toggle.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); e.stopPropagation(); close(true); } });
            },
            close,
            open: () => list.some(p => !p.panel.hidden),
            dispose() { root.removeEventListener('pointerdown', outside, true); },
        };
    }
    NS.hudKit = { el, svg, popovers };
})();

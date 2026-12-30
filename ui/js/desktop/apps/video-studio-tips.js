(function () {
    'use strict';

    // Tooltips (one element per editor) and the names of keys.
    // - data-tip is the text, data-keys="Ctrl Z" the keys. Without data-tip the title is used, and a known key in brackets at
    //   its end ("Split (S)") is drawn as key caps.
    // - A title is taken away while the pointer or the focus is on its element, so that the browser shows no second tooltip,
    //   and put back afterwards.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const REST = 480, NEXT = 60, GRACE = 300, SIDE = 6, GAP = 7;
    const WIDE = 260, TALL = 60; // a larger element (a clip, the overview) shows its tooltip at the pointer
    const NAMES = ['Ctrl', 'Shift', 'Alt', 'Del', 'Space', 'Home', 'End'];
    const FIXED = ['Esc', 'Enter', 'Tab', 'Backspace', 'Cmd', '←', '→', '↑', '↓', '−'];
    const states = new WeakMap();

    function keyName(s, name) { return NAMES.includes(name) ? P.tr(s, 'key' + name, name) : name; }
    // 'Ctrl Shift Z' -> ['Strg', 'Umschalt', 'Z']; names that are already in the page's language stay.
    function keyNames(s, keys) { return String(keys || '').split(' ').filter(Boolean).map(name => keyName(s, name)); }
    // Splits 'Split (S)' into its text and its keys. Only a combination of known keys counts, so 'Clips (3)' stays a text.
    function parseTitle(s, title) {
        const text = String(title || '').trim(), hit = /^(.*\S)\s*\(([^()]+)\)$/.exec(text);
        if (!hit) return { text, keys: [] };
        const names = NAMES.map(name => keyName(s, name)).concat(NAMES, FIXED);
        const raw = hit[2].trim(), parts = raw.length === 1 ? [raw] : raw.split(/\s*\+\s*|\s+/).filter(Boolean);
        const known = parts.length > 0 && parts.every((part, i) => names.includes(part) || /^F\d{1,2}$/.test(part) || (i === parts.length - 1 && /^[A-Z#,.+?]$/.test(part)));
        return known ? { text: hit[1], keys: parts.map(part => keyName(s, part)) } : { text, keys: [] };
    }

    // Where the tooltip goes, in editor coordinates: centred below its element, above when there is no room; at a large
    // element beside the pointer.
    function position(app, rect, size, pointer) {
        const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
        const at = pointer && (rect.width > WIDE || rect.height > TALL) ? pointer : null;
        const centre = at && rect.width > WIDE ? at.x : rect.left + rect.width / 2;
        const high = at && rect.height > TALL ? at.y - 14 : rect.top, low = at && rect.height > TALL ? at.y + 18 : rect.bottom;
        const below = low - app.top + GAP, above = high - app.top - size.height - GAP;
        return {
            left: Math.round(clamp(centre - app.left - size.width / 2, SIDE, Math.max(SIDE, app.width - size.width - SIDE))),
            // An element above the editor (the header in the title bar) has its tooltip in the first row below the bar.
            top: Math.round(Math.max(4, below + size.height > app.height - 4 && above >= 4 ? above : Math.min(below, app.height - size.height - 4)))
        };
    }

    function wire(s) {
        if (!s.app || states.has(s)) return;
        const signal = s.abort && s.abort.signal, app = s.app;
        const st = { owner: null, title: null, timer: 0, shown: false, hiddenAt: 0, still: '', keyboard: false, pointer: null, watch: 0 };
        states.set(s, st);
        const tip = app.querySelector('[data-tooltip]') || (app.querySelector('[data-layer]') || app).appendChild(Object.assign(document.createElement('div'), { className: 'vs-tip' }));
        tip.dataset.tooltip = '';
        // Always laid out, only not visible: showing it costs no layout of the editor.
        tip.hidden = false;
        tip.style.visibility = 'hidden';
        tip.setAttribute('role', 'tooltip');
        st.tip = tip;

        const ownerOf = target => {
            if (!target || !target.closest || tip.contains(target)) return null;
            const el = target.closest('[data-tip],[title]');
            if (el && el !== app && (P.inside ? P.inside(s, el) : app.contains(el))) return el;
            return isCut(target) ? target : null;
        };
        const textOf = el => el.dataset.tip || el.getAttribute('title') || (el === st.owner && st.title) || (isCut(el) ? el.textContent.trim() : '');
        // A name that ends in dots tells itself in full.
        const isCut = el => !el.childElementCount && el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis';
        const giveBack = () => {
            observer.disconnect();
            if (st.owner && st.title != null && !st.owner.hasAttribute('title')) st.owner.setAttribute('title', st.title);
            st.title = null;
        };
        const conceal = () => {
            clearTimeout(st.timer);
            clearInterval(st.watch);
            if (!st.shown) return;
            st.shown = false;
            st.hiddenAt = performance.now();
            tip.style.visibility = 'hidden';
            if (st.owner) st.owner.removeAttribute('aria-describedby');
        };
        const leave = () => { conceal(); giveBack(); st.owner = null; };
        const take = el => {
            const title = el.getAttribute('title');
            if (title != null) { st.title = title; el.removeAttribute('title'); }
            observer.observe(el, { attributes: true, attributeFilter: ['title', 'data-tip', 'data-keys'] });
        };
        const draw = el => {
            const own = el.dataset.tip, part = own ? { text: own, keys: [] } : parseTitle(s, textOf(el));
            const keys = el.dataset.keys ? keyNames(s, el.dataset.keys) : part.keys;
            tip.replaceChildren(Object.assign(document.createElement('span'), { textContent: part.text }));
            if (keys.length) {
                const caps = tip.appendChild(Object.assign(document.createElement('span'), { className: 'vs-keys' }));
                keys.forEach(key => caps.append(Object.assign(document.createElement('kbd'), { textContent: key })));
            }
            const at = position(app.getBoundingClientRect(), el.getBoundingClientRect(), { width: tip.offsetWidth, height: tip.offsetHeight }, st.pointer);
            tip.style.left = at.left + 'px';
            tip.style.top = at.top + 'px';
            tip.style.visibility = 'visible';
            return part.text;
        };
        const busy = el => !!s.menu && !s.menu.el.contains(el) || !!s.palette && !s.palette.el.contains(el) || el.getAttribute('aria-expanded') === 'true' && el.hasAttribute('aria-haspopup');
        const show = el => {
            if (el !== st.owner || !el.isConnected || !textOf(el) || busy(el)) return;
            const text = draw(el);
            st.shown = true;
            if (el.getAttribute('aria-label') !== text && el.textContent.trim() !== text && !el.hasAttribute('aria-describedby') && text) {
                if (!tip.id) tip.id = 'vs-tip-' + String(s.id || 'app');
                el.setAttribute('aria-describedby', tip.id);
            }
            // A render can take the element away under a resting pointer.
            st.watch = setInterval(() => { if (!el.isConnected || !el.getClientRects().length) leave(); }, 250);
        };
        const enter = el => {
            if (el === st.owner) return;
            const again = !!el && !!st.owner && !st.owner.isConnected && textOf(el) === textOf(st.owner), quick = st.shown || performance.now() - st.hiddenAt < GRACE;
            const shown = st.shown, still = st.still;
            leave();
            st.still = '';
            if (!el || !textOf(el)) return;
            st.owner = el;
            const text = textOf(el);
            take(el);
            // The same control after a render keeps its tooltip, or stays quiet when it was just pressed.
            if (still && still === text) { st.still = still; return; }
            if (again && shown) show(el);
            else st.timer = setTimeout(() => show(el), quick ? NEXT : REST);
        };
        // A control that changes its title while it is shown (Play becomes Pause) changes the tooltip with it.
        const observer = new MutationObserver(() => {
            const el = st.owner;
            if (!el) return;
            observer.disconnect();
            take(el);
            if (st.shown) draw(el);
        });
        const press = event => { st.keyboard = false; conceal(); st.still = st.owner ? textOf(st.owner) : ''; if (event && event.pointerType === 'touch') leave(); };

        // The header may stand outside the editor; it is heard as part of it.
        const listen = (type, fn, options) => (s.listen ? s.listen(app, type, fn, options) : app.addEventListener(type, fn, options));
        listen('pointerover', event => {
            if (event.pointerType === 'touch' || event.buttons) return;
            st.pointer = { x: event.clientX, y: event.clientY };
            enter(ownerOf(event.target));
        }, { signal });
        listen('pointermove', event => { if (event.pointerType !== 'touch' && !st.shown) st.pointer = { x: event.clientX, y: event.clientY }; }, { signal, passive: true });
        listen('pointerleave', () => { leave(); st.still = ''; }, { signal });
        listen('pointerdown', press, { signal, capture: true });
        app.addEventListener('wheel', () => { if (st.shown || st.timer) conceal(); }, { signal, capture: true, passive: true });
        app.addEventListener('scroll', () => conceal(), { signal, capture: true, passive: true });
        listen('focusin', event => {
            if (!st.keyboard) return;
            const el = ownerOf(event.target);
            if (!el || el !== event.target || !el.matches(':focus-visible')) return;
            st.pointer = null;
            enter(el);
        }, { signal });
        listen('focusout', event => { if (st.owner && st.owner === event.target && !st.owner.matches(':hover')) leave(); }, { signal });
        window.addEventListener('keydown', event => { st.keyboard = true; if (event.key === 'Escape') { conceal(); st.still = st.owner ? textOf(st.owner) : ''; } }, { signal, capture: true });
        window.addEventListener('blur', leave, { signal });
        if (signal) signal.addEventListener('abort', leave, { once: true });
        st.hide = () => { conceal(); st.still = st.owner ? textOf(st.owner) : ''; };
    }
    // Called when a menu or the command search opens and when a value is dragged.
    function hide(s) { const st = states.get(s); if (st) st.hide(); }

    P.tips = { wire, hide, parseTitle, keyNames, position };
    P.regions = P.regions || {};
    P.regions.tips = { ws: ['edit', 'plan', 'colour', 'export', 'start'], mount: wire };
})();

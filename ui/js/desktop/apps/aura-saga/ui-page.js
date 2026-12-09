/* AuraSaga ui-page: in-world pages over the stage: beat choices, interlude options, continue and ending. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const STAGGER_MS = 40;
    const KINDS = ['beat', 'window', 'ending'];

    // Callbacks: pick(index) with a 0-based index; optional type(ev) for a printable key the page does not use, so the
    // flow can move focus to the command line while that same key event is still being handled.
    function create(stageWrap, session, cb) {
        const kit = SG.kit;
        const T = session.T;
        const handlers = cb || {};
        const el = kit.el('div', 'sg-page');
        kit.attr(el, 'hidden', true);
        kit.attr(el, 'role', 'dialog');
        kit.attr(el, 'aria-modal', 'false');
        stageWrap.appendChild(el);

        let open = false;
        let kind = 'beat';
        let lines = [];
        let at = 0;
        let prev = null;
        let inside = false;
        let timers = [];
        let disposed = false;
        const offs = [];
        const focusRoot = session.root || stageWrap;

        function inPage(node) {
            return !!node && (node === el || el.contains(node));
        }

        function stopTimers() {
            timers.forEach(function (t) { t(); });
            timers = [];
        }

        function reset(nextKind) {
            stopTimers();
            kit.clear(el);
            lines = [];
            at = 0;
            kind = KINDS.indexOf(nextKind) >= 0 ? nextKind : 'beat';
            kit.attr(el, 'data-sg-page', kind);
            kit.attr(el, 'data-sg-art', false);
            kit.attr(el, 'hidden', false);
            open = true;
        }

        function revealAll() {
            stopTimers();
            lines.forEach(function (l) { kit.attr(l.li, 'hidden', false); });
        }

        function textOf(label) {
            if (typeof label === 'string') return label;
            if (label && typeof label.key === 'string') return T.p(label.key);
            if (label && typeof label.text === 'string') return label.text;
            return '';
        }

        // text is a string or a list of text segments (SG.text.segments): unknown words become glyphs.
        function rich(node, text) {
            if (Array.isArray(text) && SG.uiLog) SG.uiLog.appendSegs(node, text, T, session.look || null);
            else node.appendChild(kit.el('span', null, Array.isArray(text) ? SG.text.plain(text) : (text || '')));
            return node;
        }

        function lineNode(list, i, label, note, enabled) {
            const li = kit.el('li');
            const b = kit.el('button', 'sg-page-line');
            kit.attr(b, 'type', 'button');
            kit.attr(b, 'data-sg-index', i);
            b.appendChild(kit.el('span', 'sg-page-num', i + 1));
            b.appendChild(kit.el('span', 'sg-page-text', label));
            b.appendChild(kit.el('span', 'sg-page-cost', note));
            if (!enabled) kit.attr(b, 'aria-disabled', 'true');
            li.appendChild(b);
            list.appendChild(li);
            lines.push({ li: li, btn: b, enabled: enabled });
        }

        function focusLine(i) {
            if (!lines.length) return;
            at = Math.max(0, Math.min(lines.length - 1, i));
            kit.attr(lines[at].li, 'hidden', false);
            lines[at].btn.focus();
        }

        function firePick(i) {
            const line = lines[i];
            if (!open || !line || !line.enabled) return false;
            if (typeof handlers.pick === 'function') handlers.pick(i);
            return true;
        }

        function stagger() {
            if (kit.reduced(session.settings)) return;
            lines.forEach(function (l, i) {
                if (i === 0) return;
                kit.attr(l.li, 'hidden', true);
                timers.push(kit.clock.after(STAGGER_MS * i, function () { kit.attr(l.li, 'hidden', false); }));
            });
        }

        // ---- public -----------------------------------------------------------------------------

        const page = {
            el: el,
            // items: { id, label: string | { key }, costText?, whyText?, enabled? }
            choices: function (items, opts) {
                if (disposed) return;
                reset(opts && opts.kind === 'window' ? 'window' : 'beat');
                const list = kit.el('ol', 'sg-page-lines');
                el.appendChild(list);
                (Array.isArray(items) ? items : []).forEach(function (it, i) {
                    const enabled = it.enabled !== false;
                    const note = enabled ? (it.costText || '') : (it.whyText ? T.p('page.disabled', { why: it.whyText }) : '');
                    lineNode(list, i, textOf(it.label), note, enabled);
                });
                stagger();
                let first = 0;
                while (first < lines.length - 1 && !lines[first].enabled) first += 1;
                focusLine(first);
            },
            cont: function () {
                if (disposed) return;
                reset('window');
                const b = kit.el('button', 'sg-page-cont', T.p('page.continue'));
                kit.attr(b, 'type', 'button');
                kit.attr(b, 'data-sg-index', 0);
                el.appendChild(b);
                lines.push({ li: b, btn: b, enabled: true });
                b.focus();
            },
            // endView: { title, lines: [string], found, total, isNew }. Lines 1 and 2 are "begin again" and "back to the shelf".
            ending: function (view) {
                if (disposed) return;
                const v = view || {};
                reset('ending');
                if (v.art === true) kit.attr(el, 'data-sg-art', '1');
                el.appendChild(rich(kit.el('h2', 'sg-page-title'), v.title));
                (Array.isArray(v.lines) ? v.lines : []).forEach(function (t) {
                    el.appendChild(rich(kit.el('p', 'sg-page-text'), t));
                });
                if (v.isNew) el.appendChild(kit.el('p', 'sg-page-text', T.p('ending.new')));
                const list = kit.el('ol', 'sg-page-lines');
                el.appendChild(list);
                lineNode(list, 0, T.p('ending.again'), '', true);
                lineNode(list, 1, T.p('ending.shelf'), '', true);
                const tally = kit.el('div', 'sg-page-tally');
                const total = Math.max(0, Math.min(32, Number(v.total) || 0));
                const found = Math.max(0, Math.min(total, Number(v.found) || 0));
                kit.attr(tally, 'role', 'img');
                kit.attr(tally, 'aria-label', T.p('ending.found', { found: found, total: total }));
                for (let i = 0; i < total; i += 1) {
                    tally.appendChild(kit.el('span', i < found ? 'sg-tally-dot sg-tally-dot--found' : 'sg-tally-dot'));
                }
                el.appendChild(tally);
                focusLine(1);
            },
            hide: function () {
                if (!open) return;
                open = false;
                const wasInside = inside;
                stopTimers();
                kit.clear(el);
                lines = [];
                kit.attr(el, 'hidden', true);
                if (wasInside && prev && prev.isConnected !== false) prev.focus();
            },
            move: function (d) {
                if (!open || !lines.length) return;
                revealAll();
                focusLine(at + (d < 0 ? -1 : 1));
            },
            pickFocused: function () { return firePick(at); },
            pickNumber: function (n) { return firePick(n - 1); },
            isOpen: function () { return open; },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                stopTimers();
                offs.forEach(function (o) { o(); });
                if (el.parentNode) el.parentNode.removeChild(el);
            }
        };

        offs.push(kit.on(focusRoot, 'focusin', function (ev) {
            inside = inPage(ev.target);
            if (!inside) prev = ev.target;
            else if (ev.relatedTarget && !inPage(ev.relatedTarget)) prev = ev.relatedTarget;
        }, session.signal));
        offs.push(kit.on(focusRoot, 'focusout', function (ev) {
            if (inPage(ev.target)) inside = false;
        }, session.signal));
        offs.push(kit.on(el, 'focusin', function (ev) {
            const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
            const i = b ? Number(b.getAttribute('data-sg-index')) : NaN;
            if (Number.isInteger(i) && i >= 0 && i < lines.length) at = i;
        }, session.signal));
        offs.push(kit.on(el, 'click', function (ev) {
            const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
            if (!b || !el.contains(b)) return;
            const i = Number(b.getAttribute('data-sg-index'));
            if (Number.isInteger(i)) firePick(i);
        }, session.signal));
        offs.push(kit.on(el, 'keydown', function (ev) {
            if (!open || ev.ctrlKey || ev.metaKey || ev.altKey) return;
            const k = ev.key;
            let handled = true;
            if (/^[1-9]$/.test(k)) {
                if (!firePick(Number(k) - 1)) handled = lines.length >= Number(k);
            } else if (k === 'ArrowUp' || k === 'ArrowLeft') page.move(-1);
            else if (k === 'ArrowDown' || k === 'ArrowRight') page.move(1);
            else if (k === 'Home') {
                revealAll();
                focusLine(0);
            } else if (k === 'End') {
                revealAll();
                focusLine(lines.length - 1);
            } else {
                handled = false;
                if (typeof k === 'string' && k.length === 1 && typeof handlers.type === 'function') handlers.type(ev);
            }
            if (handled) {
                ev.preventDefault();
                if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
            }
        }, session.signal));
        return page;
    }

    SG.uiPage = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);

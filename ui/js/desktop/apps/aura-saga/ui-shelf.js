/* AuraSaga ui-shelf: covers, begin and resume, notes. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const ARM_MS = 2500;
    const COVER_W = 320;
    const COVER_H = 180;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    // handlers: open(storyId, mode) with mode 'new' or 'resume'; settings() opens the settings page.
    function create(parent, session, handlers) {
        const kit = SG.kit;
        const T = session.T;
        const cb = handlers || {};
        const el = kit.el('div', 'sg-screen sg-shelf');
        const head = kit.el('header', 'sg-shelf-head');
        head.appendChild(kit.el('h1', null, T.t('shelf.heading')));
        head.appendChild(kit.el('p', 'sg-shelf-sub', T.t('shelf.hint')));
        const row = kit.el('div', 'sg-shelf-row');
        const notesEl = kit.el('div', 'sg-shelf-notes');
        const settingsBtn = kit.el('button', 'sg-btn sg-btn--quiet', T.t('shelf.settings'));
        kit.attr(settingsBtn, 'type', 'button');
        el.appendChild(head);
        el.appendChild(row);
        el.appendChild(notesEl);
        el.appendChild(settingsBtn);
        parent.appendChild(el);

        let covers = [];      // [{ node, primary, id }]
        let at = 0;
        const timers = [];
        const offs = [kit.on(settingsBtn, 'click', function () {
            if (typeof cb.settings === 'function') cb.settings();
        }, session.signal)];

        function titleOf(entry) {
            const t = entry.title && typeof entry.title === 'object' ? entry.title : {};
            const loc = SG.i18n.storyLocale(entry, session.uiLocale);
            const pick = own(t, session.uiLocale) ? t[session.uiLocale] : (own(t, loc) ? t[loc] : t[entry.sourceLocale]);
            return typeof pick === 'string' && pick ? pick : entry.id;
        }

        function textOf(map, entry) {
            const m = map && typeof map === 'object' ? map : {};
            const pick = own(m, session.uiLocale) ? m[session.uiLocale] : m[entry.sourceLocale];
            return typeof pick === 'string' ? pick : '';
        }

        function metaOf(entry, rec) {
            const parts = [];
            const found = rec ? rec.endings.length : 0;
            parts.push(found > 0 ? T.t('shelf.endings', { found: found, total: entry.endings || 0 }) : T.t('shelf.endings_none'));
            if (rec && rec.last !== null) parts.push(T.t('shelf.last', { when: kit.date(rec.last, session.uiLocale) }));
            parts.push(T.t('shelf.told_in', { language: T.t('lang.' + SG.i18n.storyLocale(entry, session.uiLocale)) }));
            return parts.filter(Boolean).join(' ' + String.fromCodePoint(0xb7) + ' ');
        }

        function button(host, cls, text) {
            const b = kit.el('button', cls, text);
            kit.attr(b, 'type', 'button');
            host.appendChild(b);
            return b;
        }

        // A destructive start arms on the first press and acts on a second press within ARM_MS.
        function armed(b, normal, again, act) {
            let on = false;
            let cancel = null;
            const reset = function () {
                on = false;
                cancel = null;
                b.textContent = normal;
                b.classList.remove('sg-btn--armed');
            };
            offs.push(kit.on(b, 'click', function () {
                if (on) {
                    if (cancel) cancel();
                    reset();
                    act();
                    return;
                }
                on = true;
                b.textContent = again;
                b.classList.add('sg-btn--armed');
                cancel = kit.clock.after(ARM_MS, reset);
                timers.push(cancel);
            }, session.signal));
        }

        let arts = Object.create(null);   // one art object per story and shelf render

        function coverNode(entry, prog, slots) {
            const title = titleOf(entry);
            const look = SG.scene.look({ story: { look: entry.look } });
            const node = kit.el('article', 'sg-cover');
            kit.attr(node, 'data-sg-story', entry.id);
            kit.attr(node, 'tabindex', 0);
            kit.attr(node, 'aria-label', title);
            const art = kit.canvas(COVER_W, COVER_H);
            art.className = 'sg-cover-art';
            SG.stagePaint.cover(art, { look: look, title: title, seed: entry.id });
            kit.attr(node, 'data-sg-cover', 'paint');
            node.appendChild(art);
            if (Array.isArray(entry.art) && entry.art.indexOf('cover') >= 0) {
                if (!arts[entry.id]) arts[entry.id] = SG.art.create(entry.id, { art: entry.art }, session.signal);
                arts[entry.id].cover().then(function (img) {
                    if (!img || !node.parentNode || (session.signal && session.signal.aborted)) return;
                    SG.stagePaint.coverPicture(art, img, look);
                    kit.attr(node, 'data-sg-cover', 'art');
                });
            }
            if (entry.shelf === 'dev') node.appendChild(kit.el('span', 'sg-cover-ribbon', T.t('shelf.test')));
            node.appendChild(kit.el('h2', 'sg-cover-title', title));
            node.appendChild(kit.el('p', 'sg-cover-tag', textOf(entry.tagline, entry)));
            node.appendChild(kit.el('p', 'sg-cover-meta', metaOf(entry, prog)));
            const actions = kit.el('div', 'sg-cover-actions');
            node.appendChild(actions);
            const auto = slots && slots[0] ? slots[0].status : 'empty';
            const open = function (mode) { if (typeof cb.open === 'function') cb.open(entry.id, mode); };
            const primary = button(actions, 'sg-btn sg-btn--primary', auto === 'ok' ? T.t('shelf.resume') : T.t('shelf.begin'));
            kit.attr(primary, 'data-sg-act', auto === 'ok' ? 'resume' : 'begin');
            if (auto === 'ok') {
                offs.push(kit.on(primary, 'click', function () { open('resume'); }, session.signal));
                const again = button(actions, 'sg-btn', T.t('shelf.begin'));
                kit.attr(again, 'data-sg-act', 'begin');
                armed(again, T.t('shelf.begin'), T.t('shelf.begin_again'), function () { open('new'); });
            } else {
                offs.push(kit.on(primary, 'click', function () { open('new'); }, session.signal));
            }
            const rec = { node: node, primary: primary, id: entry.id, resume: auto === 'ok' };
            // Enter acts on the cover that has focus, not on the one the arrow keys last chose.
            offs.push(kit.on(node, 'focusin', function () {
                const i = covers.indexOf(rec);
                if (i >= 0) at = i;
            }, session.signal));
            return rec;
        }

        const shelf = {
            el: el,
            // entries: shelf.json entries; progress: prefs progress; saves: { <story>: [slotInfo] }; notes: [{ id, text }]
            render: function (entries, progress, saves, notes) {
                timers.splice(0).forEach(function (t) { t(); });
                kit.clear(row);
                kit.clear(notesEl);
                covers = [];
                arts = Object.create(null);
                const list = Array.isArray(entries) ? entries : [];
                const stories = progress && progress.stories ? progress.stories : {};
                const all = Array.isArray(notes) ? notes.slice() : [];
                if (!list.length) all.push({ id: 'empty', text: T.t('shelf.empty') });
                list.forEach(function (entry) {
                    const slots = saves && own(saves, entry.id) ? saves[entry.id] : null;
                    const rec = coverNode(entry, own(stories, entry.id) ? stories[entry.id] : null, slots);
                    if (slots && slots[0] && slots[0].status === 'damaged') all.push({ id: 'damaged', text: T.t('error.auto_damaged') });
                    row.appendChild(rec.node);
                    covers.push(rec);
                });
                all.forEach(function (n) {
                    const p = kit.el('p', 'sg-shelf-note', n.text);
                    kit.attr(p, 'data-sg-note', n.id);
                    notesEl.appendChild(p);
                });
                at = Math.min(at, Math.max(0, covers.length - 1));
            },
            move: function (dx) {
                if (!covers.length) return;
                at = (at + (dx < 0 ? -1 : 1) + covers.length) % covers.length;
                covers[at].node.focus();
            },
            activate: function () {
                const c = covers[at];
                if (c) c.primary.click();
            },
            focus: function (target) {
                if (target !== 'settings' && covers[at]) covers[at].node.focus();
                else settingsBtn.focus();
            },
            dispose: function () {
                timers.splice(0).forEach(function (t) { t(); });
                offs.forEach(function (o) { o(); });
                if (el.parentNode) el.parentNode.removeChild(el);
            }
        };
        return shelf;
    }

    SG.uiShelf = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);

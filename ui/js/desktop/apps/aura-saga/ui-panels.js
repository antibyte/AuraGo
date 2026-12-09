/* AuraSaga ui-panels: tabs for slots, word sets, journal and records. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FLASH_MS = 600;
    const GLYPH_PX = 24;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function create(parent, session, cb) {
        const kit = SG.kit;
        const T = session.T;
        const handlers = cb || {};
        const wrap = kit.el('div', 'sg-panels');
        const tabsEl = kit.el('div', 'sg-tabs');
        kit.attr(tabsEl, 'role', 'tablist');
        wrap.appendChild(tabsEl);
        parent.appendChild(wrap);

        let list = [];          // [{ id, label }]
        let current = null;     // tab id or null (all closed)
        let drawer = false;     // narrow layout: the player has opened the drawer (the wide layout always shows the panel)
        let started = false;
        const tabNodes = Object.create(null);
        const panelNodes = Object.create(null);
        const timers = [];
        const offs = [];
        let lastSlots = [];
        let focused = null;
        let journalScan = { tables: null, has: false };
        let disposed = false;

        function lookup(lang, key) {
            return SG.text.lookup(lang.tables, key);
        }

        // Fills a node with the text for `key`, markers resolved; unknown words become glyphs. False when the key has no text.
        function fillText(node, lang, pack, state, key) {
            const source = lookup(lang, key);
            if (source === null) return false;
            SG.uiLog.appendSegs(node, SG.text.segments(source, { pack: pack, state: state, tables: lang.tables }), T, session.look || null);
            return true;
        }

        function hasJournal(lang, pack, state) {
            if (Array.isArray(state.journal) && state.journal.length) return true;
            if (journalScan.tables !== lang.tables) {
                const prefix = 'saga.' + pack.id + '.journal.';
                const found = (lang.tables || []).some(function (t) {
                    return Object.keys(t).some(function (k) { return k.indexOf(prefix) === 0; });
                });
                journalScan = { tables: lang.tables, has: found };
            }
            return journalScan.has;
        }

        function tabList(pack, state, lang) {
            const story = pack.story;
            const out = [];
            Object.keys(story.slots || {}).forEach(function (id) {
                out.push({ id: 'slots:' + id, label: SG.words.name(lang, pack, 'slot', id) });
            });
            Object.keys(story.sets || {}).forEach(function (id) {
                const key = SG.pack.textKey(pack, 'set', id, 'name');
                out.push({ id: 'words:' + id, label: SG.words.has(lang, pack, key) ? SG.words.name(lang, pack, 'set', id) : T.p('panel.words') });
            });
            if (hasJournal(lang, pack, state)) out.push({ id: 'journal', label: T.p('panel.journal') });
            if (Object.keys(story.records || {}).length) out.push({ id: 'records', label: T.p('panel.records') });
            return out;
        }

        function resolve(tab) {
            if (typeof tab !== 'string') return null;
            const ids = list.map(function (t) { return t.id; });
            if (ids.indexOf(tab) >= 0) return tab;
            for (let i = 0; i < ids.length; i += 1) if (ids[i].indexOf(tab + ':') === 0) return ids[i];
            return null;
        }

        function narrow() {
            return !!session.root && session.root.getAttribute('data-sg-layout') === 'narrow';
        }

        function mark() {
            kit.attr(wrap, 'data-sg-drawer', drawer ? 'open' : null);
            list.forEach(function (t) {
                const on = t.id === current && (drawer || !narrow());
                kit.attr(tabNodes[t.id], 'aria-selected', on ? 'true' : 'false');
                kit.attr(tabNodes[t.id], 'tabindex', on || (current === null && t.id === list[0].id) ? '0' : '-1');
                kit.attr(panelNodes[t.id], 'hidden', t.id !== current);
            });
        }

        function buildTabs() {
            Object.keys(tabNodes).forEach(function (id) { delete tabNodes[id]; });
            kit.clear(tabsEl);
            list.forEach(function (t) {
                const b = kit.el('button', 'sg-tab', t.label);
                kit.attr(b, 'type', 'button');
                kit.attr(b, 'role', 'tab');
                kit.attr(b, 'data-sg-tab', t.id);
                tabNodes[t.id] = b;
                tabsEl.appendChild(b);
            });
        }

        // ---- panel bodies -----------------------------------------------------------------------

        function slotsBody(panel, pack, state, lang, id) {
            const def = pack.story.slots[id];
            const have = state.slots && Array.isArray(state.slots[id]) ? state.slots[id] : [];
            const group = lastSlots.filter(function (s) { return s.slot === id; })[0] || { items: [] };
            const byId = Object.create(null);
            group.items.forEach(function (it) { byId[it.id] = it; });
            kit.attr(panel, 'role', 'group');
            kit.attr(panel, 'aria-label', T.p('panel.slot_count', { used: have.length, cap: def.cap }));
            for (let i = 0; i < def.cap; i += 1) {
                const item = have[i];
                if (item === undefined) {
                    panel.appendChild(kit.el('div', 'sg-slot-cell', T.p('panel.slot_free')));
                    continue;
                }
                const entry = own(byId, item) ? byId[item] : null;
                const name = SG.words.name(lang, pack, 'slot', id + '.' + item);
                if (entry && entry.offer) {
                    const b = kit.el('button', 'sg-slot-cell sg-slot-cell--full', name);
                    kit.attr(b, 'type', 'button');
                    kit.attr(b, 'data-sg-id', item);
                    kit.on(b, 'click', function () { act(entry.offer); });
                    panel.appendChild(b);
                } else {
                    panel.appendChild(kit.el('div', 'sg-slot-cell sg-slot-cell--full', name));
                }
            }
            group.items.forEach(function (it) {
                if (it.inSlot || !it.offer) return;
                const b = kit.el('button', 'sg-slot-cell sg-slot-cell--put', it.name);
                kit.attr(b, 'type', 'button');
                kit.attr(b, 'data-sg-id', it.id);
                if (it.offer.enabled === false) {
                    b.appendChild(kit.el('span', 'sg-gloss', it.offer.whyText));
                    kit.attr(b, 'aria-disabled', 'true');
                }
                kit.on(b, 'click', function () { act(it.offer); });
                panel.appendChild(b);
            });
        }

        function wordsBody(panel, pack, state, lang, id) {
            const members = pack.story.sets[id];
            const learned = state.sets && Array.isArray(state.sets[id]) ? state.sets[id] : [];
            let known = 0;
            members.forEach(function (m) {
                const row = kit.el('div', 'sg-word-row');
                const g = kit.canvas(GLYPH_PX, GLYPH_PX);
                g.className = 'sg-glyph';
                kit.attr(g, 'data-sg-set', id);
                kit.attr(g, 'data-sg-id', m);
                if (SG.stagePaint) SG.stagePaint.glyph(g, id, m, session.look || null);
                row.appendChild(g);
                const isKnown = learned.indexOf(m) >= 0;
                if (isKnown) known += 1;
                const gloss = isKnown ? lookup(lang, SG.pack.textKey(pack, 'set', id, m, 'gloss')) : null;
                row.appendChild(kit.el('span', 'sg-gloss', isKnown ? (gloss === null ? m : gloss) : T.p('word.unknown')));
                kit.attr(row, 'data-sg-id', m);
                panel.appendChild(row);
            });
            kit.attr(panel, 'role', 'group');
            kit.attr(panel, 'aria-label', T.p('panel.words_count', { known: known, total: members.length }));
        }

        function journalBody(panel, pack, state, lang) {
            const keys = Array.isArray(state.journal) ? state.journal : [];
            if (!keys.length) {
                panel.appendChild(kit.el('p', 'sg-jline', T.p('panel.journal_empty')));
                return;
            }
            keys.forEach(function (key) {
                const line = kit.el('p', 'sg-jline');
                if (!fillText(line, lang, pack, state, key) || !line.childNodes.length) line.appendChild(kit.el('span', null, key));
                panel.appendChild(line);
            });
        }

        function recordsBody(panel, pack, state, lang) {
            const dl = kit.el('dl', 'sg-rec');
            Object.keys(pack.story.records).forEach(function (entry) {
                const label = lookup(lang, SG.pack.textKey(pack, 'record', entry, 'label'));
                dl.appendChild(kit.el('dt', null, label === null ? entry : label));
                const variant = state.records && own(state.records, entry) ? state.records[entry] : null;
                const dd = kit.el('dd');
                const written = typeof variant === 'string' &&
                    fillText(dd, lang, pack, state, SG.pack.textKey(pack, 'record', entry, variant));
                if (!written) dd.appendChild(kit.el('span', null, T.p('panel.record_unwritten')));
                dl.appendChild(dd);
            });
            panel.appendChild(dl);
        }

        function act(offer) {
            if (offer.enabled === false) return;
            if (typeof handlers.run === 'function') handlers.run(offer);
        }

        function keyOf(b) {
            const host = b.closest('.sg-panel');
            return (host ? host.getAttribute('data-sg-tab') : '') + '|' + (b.getAttribute('data-sg-id') || '');
        }

        // ---- public -----------------------------------------------------------------------------

        const panels = {
            el: wrap,
            render: function (pack, state, offerSet, lang) {
                if (disposed || !pack || !state || !lang) return;
                const was = focused;
                if (offerSet && Array.isArray(offerSet.slots) && offerSet.slots.length) lastSlots = offerSet.slots;
                const next = tabList(pack, state, lang);
                const changed = next.map(function (t) { return t.id + '=' + t.label; }).join('|') !==
                    list.map(function (t) { return t.id + '=' + t.label; }).join('|');
                list = next;
                if (changed) {
                    buildTabs();
                    Object.keys(panelNodes).forEach(function (id) {
                        if (panelNodes[id].parentNode) panelNodes[id].parentNode.removeChild(panelNodes[id]);
                        delete panelNodes[id];
                    });
                }
                list.forEach(function (t) {
                    let panel = panelNodes[t.id];
                    if (!panel) {
                        panel = kit.el('div', 'sg-panel');
                        kit.attr(panel, 'data-sg-tab', t.id);
                        kit.attr(panel, 'role', 'tabpanel');
                        panelNodes[t.id] = panel;
                        wrap.appendChild(panel);
                    }
                    kit.clear(panel);
                    const at = t.id.indexOf(':');
                    const kind = at < 0 ? t.id : t.id.slice(0, at);
                    const id = at < 0 ? '' : t.id.slice(at + 1);
                    if (kind === 'slots') slotsBody(panel, pack, state, lang, id);
                    else if (kind === 'words') wordsBody(panel, pack, state, lang, id);
                    else if (kind === 'journal') journalBody(panel, pack, state, lang);
                    else recordsBody(panel, pack, state, lang);
                });
                if (!list.length) {
                    current = null;
                } else if (!started || (current !== null && !list.some(function (t) { return t.id === current; }))) {
                    current = list[0].id;
                    started = true;
                }
                if (list.length) mark();
                if (was) {
                    const all = wrap.querySelectorAll('button');
                    for (let i = 0; i < all.length; i += 1) {
                        if (keyOf(all[i]) === was) {
                            all[i].focus();
                            break;
                        }
                    }
                }
            },
            show: function (tab) {
                const id = resolve(tab);
                if (id === null) return;
                current = id;
                drawer = true;
                mark();
            },
            toggle: function (tab) {
                const id = resolve(tab);
                if (id === null) return;
                // A closed drawer only holds the default tab; pressing any tab opens it.
                current = current === id && (drawer || !narrow()) ? null : id;
                drawer = current !== null;
                mark();
            },
            // The layout changed: the wide rail has no drawer and always shows a panel; both layouts get their marks again.
            refresh: function () {
                if (disposed || !list.length) return;
                if (!narrow()) {
                    drawer = false;
                    if (current === null) current = list[0].id;
                }
                mark();
            },
            // Narrow layout: closes an open drawer and says whether there was one, so Esc can stop there.
            closeDrawer: function () {
                if (!drawer || !narrow()) return false;
                drawer = false;
                const inside = current !== null && panelNodes[current] && panelNodes[current].contains(wrap.ownerDocument.activeElement);
                mark();
                if (inside && tabNodes[current]) tabNodes[current].focus();
                return true;
            },
            flash: function (tab) {
                const id = resolve(tab);
                if (id === null) return;
                const node = tabNodes[id];
                node.classList.add('sg-flash');
                timers.push(kit.clock.after(FLASH_MS, function () { node.classList.remove('sg-flash'); }));
            },
            tabs: function () { return list.map(function (t) { return t.id; }); },
            current: function () { return current; },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                offs.forEach(function (o) { o(); });
                timers.forEach(function (t) { t(); });
                if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
            }
        };

        offs.push(kit.on(tabsEl, 'click', function (ev) {
            const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
            if (b && tabsEl.contains(b)) panels.toggle(b.getAttribute('data-sg-tab'));
        }, session.signal));
        offs.push(kit.on(tabsEl, 'keydown', function (ev) {
            if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
            const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
            const ids = list.map(function (t) { return t.id; });
            const at = b ? ids.indexOf(b.getAttribute('data-sg-tab')) : -1;
            if (at < 0) return;
            const to = ids[(at + (ev.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length];
            panels.show(to);
            tabNodes[to].focus();
            ev.preventDefault();
        }, session.signal));
        offs.push(kit.on(wrap, 'focusin', function (ev) {
            const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
            focused = b && b.closest('.sg-panel') ? keyOf(b) : null;
        }, session.signal));
        offs.push(kit.on(wrap, 'focusout', function () { focused = null; }, session.signal));
        return panels;
    }

    SG.uiPanels = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);

// EasyDrag palette: collapsible node catalogue with search and drag to canvas, plus the
// quick-add popover (selected Add, "+" on ports, a wire dropped into empty space).
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
    const RECENT_KEY = 'aurago.easydrag.recent';
    const OPEN_KEY = 'aurago.easydrag.palette.open';
    const AFTER_KEY = 'aurago.easydrag.after'; // the quick-add's own history: {sourceType: {addedType: count}}
    const MAX_SUGGESTED = 5;
    // The chips' glyphs; a category the client does not know takes the tool glyph.
    const CAT_ICON = { trigger: 'bolt', logic: 'git-branch', ai: 'sparkles', web: 'world-www', documents: 'file-text', notify: 'bell', smart_home: 'home-signal', planner: 'calendar-event', tool: 'tool' };

    const groupOf = info => (String(info.category).startsWith('tool:') ? 'tool' : info.category);

    function search(list, query, t) {
        const q = String(query || '').trim().toLowerCase();
        if (!q) return list.slice();
        const normalize = value => String(value || '').toLowerCase().replace(/[_-]+/g, ' ');
        const term = normalize(q);
        const translatedAliases = key => {
            if (!t || !key) return [];
            const translated = t(key);
            return translated && translated !== key ? translated.split('|').map(value => value.trim()).filter(Boolean) : [];
        };
        const scoreText = values => values.reduce((best, value) => {
            const text = normalize(value);
            return Math.max(best, text === term ? 5 : text.startsWith(term) ? 4 : text.includes(term) ? 3 : 0);
        }, 0);
        return list.flatMap(info => {
            const type = String(info.type || '').replace(/^tool[.:]/, '');
            const aliases = translatedAliases('easydrag.search_alias.' + type);
            if (type.startsWith('virtual_desktop_')) aliases.push(...translatedAliases('easydrag.search_alias.virtual_desktop'));
            let score = Math.max(
                scoreText([info.label]),
                scoreText([type]),
                scoreText([info.description]) ? 1 : 0,
                scoreText(aliases)
            );
            const params = info.params || [];
            const selector = params.find(p => p.name === 'operation') || params.find(p => p.name === 'action' || p.name === 'event');
            const choices = selector && selector.options || [];
            const hits = choices.map(option => ({
                option,
                score: Math.max(scoreText([option.value, option.label]), scoreText(translatedAliases('easydrag.search_alias.' + type + '.' + option.value)))
            })).filter(hit => hit.score > 0);
            if (hits.length) return hits.map(o => ({
                info: Object.assign({}, info, { label: info.label + ' · ' + (o.option.label || o.option.value), selectedParam: selector.name, selectedValue: o.option.value }),
                score: o.score
            }));
            if (!score && params.some(p => [p.name, p.label, ...(p.options || []).flatMap(o => [o.value, o.label])].some(v => normalize(v).includes(term)))) score = 1;
            return [{ info, score }];
        }).filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.info.label.localeCompare(b.info.label)).map(x => x.info);
    }

    // fits tells whether a step of this type may follow a scope's source: not a trigger, with an input, and for a wire with an output too.
    function fits(info, scope) {
        return !!info && !info.trigger && (info.inputs || []).length > 0 && (!scope.edge || (info.outputs || []).length > 0);
    }

    function availabilityBadge(core, t, esc, info, tag) {
        const state = (info.availability || {}).state;
        // In the panel the setup chip is a link of its own beside the item (setupLink): a link inside the
        // item's button role cannot be reached by keyboard. Quick-add options hold no controls, so there
        // it is a plain chip.
        if (state === 'needs_setup') return tag === 'li' ? '<span class="ed-chip ed-chip--warn" title="' + esc(t('easydrag.ui.palette_needs_setup')) + '">' + esc(t('easydrag.ui.palette_setup')) + '</span>' : '';
        if (state === 'blocked') return '<span class="ed-chip ed-chip--warn" title="' + esc(t('easydrag.ui.badge_blocked')) + '">' + core.icon('lock') + '</span>';
        if (info.risky) return '<span class="ed-chip ed-chip--risk" title="' + esc(t('easydrag.ui.badge_risky')) + '">' + core.icon('alert') + '</span>';
        return '';
    }

    function setupLink(t, esc, info) {
        const section = (info.availability || {}).config_section || 'tools';
        return '<a class="ed-chip ed-chip--warn ed-palette-setup" href="/config#' + esc(section) + '" target="_blank" rel="noopener" data-ed-setup="' + esc(section) + '" title="' + esc(t('easydrag.ui.palette_needs_setup')) + '">' + esc(t('easydrag.ui.palette_setup')) + '</a>';
    }

    function itemMarkup(core, t, esc, info, tag) {
        const unavailable = (info.availability || {}).state !== 'available';
        const item = '<' + tag + ' class="ed-palette-item' + (unavailable ? ' is-unavailable' : '') + (info.trigger ? ' is-trigger' : '') + '" data-ed-type="' + esc(info.type) + '" data-ed-param="' + esc(info.selectedParam || '') + '" data-ed-value="' + esc(info.selectedValue || '') + '" data-cat="' + esc(core.catOf(info)) + '"' +
            (tag === 'li' ? ' role="option"' : ' role="button" tabindex="0"') + ' title="' + esc(info.description ? info.label + '\n' + info.description : info.label) + '">' +
            '<span class="ed-palette-tile">' + core.icon(info.icon) + '</span>' +
            '<span class="ed-palette-text"><span class="ed-palette-name">' + esc(info.label) + '</span>' +
            (info.description ? '<span class="ed-palette-desc">' + esc(info.description) + '</span>' : '') + '</span>' +
            availabilityBadge(core, t, esc, info, tag) + '</' + tag + '>';
        if (tag !== 'li' && (info.availability || {}).state === 'needs_setup') return '<div class="ed-palette-row">' + item + setupLink(t, esc, info) + '</div>';
        return item;
    }

    function rememberType(type) {
        const core = ED.core;
        const list = core.storage.get(RECENT_KEY, []).filter(x => x !== type);
        list.unshift(type);
        core.storage.set(RECENT_KEY, list.slice(0, 6));
    }

    // afterBook reads the history of what was added after what; anything that is not an object reads as empty.
    function afterBook() {
        const book = ED.core.storage.get(AFTER_KEY, {});
        return book && typeof book === 'object' && !Array.isArray(book) ? book : {};
    }

    // rememberAfter counts a step of type added after a step of sourceType (8 types per source, 40 sources).
    function rememberAfter(sourceType, type) {
        const book = afterBook();
        const row = book[sourceType] && typeof book[sourceType] === 'object' ? book[sourceType] : {};
        const n = v => Math.max(0, Number(v) || 0);
        row[type] = n(row[type]) + 1;
        delete book[sourceType];
        // The type just counted is always kept; the other seven are the most used.
        const others = Object.entries(row).filter(([k, v]) => k !== type && n(v) > 0).sort((a, b) => n(b[1]) - n(a[1])).slice(0, 7);
        book[sourceType] = Object.fromEntries([[type, n(row[type])], ...others].sort((a, b) => n(b[1]) - n(a[1])));
        const sources = Object.keys(book);
        sources.slice(0, Math.max(0, sources.length - 40)).forEach(key => { delete book[key]; });
        ED.core.storage.set(AFTER_KEY, book);
    }

    // place adds a node of type at a world position, optionally connected or inserted.
    function place(ed, type, at, opts) {
        const G = ED.geometry;
        const info = ed.catalog.types.get(type);
        if (!info || ed.readonly || ed.runView) return null;
        if (ED.durable && type === ED.durable.TYPE && (!ed.runtime || !ed.runtime.value || !ed.runtime.value.effective || !ed.runtime.value.recovery_available)) {
            ed.ctx.notify({ title: info.label || type, message: ED.durable.reason(ed.t, ed.runtime && ed.runtime.value && ed.runtime.value.reason), type: 'error' });
            return null;
        }
        rememberType(type);
        const choice = opts && opts.choice;
        const field = choice && (info.params || []).find(p => p.name === choice.selectedParam);
        const initial = field && (field.options || []).some(o => o.value === choice.selectedValue) ? { [field.name]: choice.selectedValue } : null;
        const pos = { x: G.snap(at.x), y: G.snap(at.y) };
        let id = null;
        let after = null; // the step the new one follows, for the quick-add's history
        if (opts && opts.edge && ed.model.edge(opts.edge) && (info.inputs || []).length) {
            after = ed.model.node(ed.model.edge(opts.edge).source.node);
            id = ed.model.insertOnEdge(opts.edge, type, pos, initial);
        }
        // insertOnEdge refuses a step without outputs (it would cut the wire off): that step is added beside the wire.
        if (!id && opts && opts.from && !info.trigger) {
            id = ed.model.addNode(type, pos, initial, opts.from);
            after = id ? ed.model.node(opts.from.node) : null;
        } else if (!id) {
            id = ed.model.addNode(type, pos, initial);
            after = null;
        }
        if (id) {
            if (after) rememberAfter(after.type, type);
            ed.selection.clear();
            ed.selection.add(id);
            ed.bus.emit('selection', ed.selection);
            const added = ed.model.node(id);
            ED.core.say(ed, ed.t('easydrag.ui.announce_added_one', { name: added.label || added.type }));
        }
        return id;
    }

    // placeStep adds a step of type where a quick-add request puts it: after scope.from, on the wire scope.edge,
    // or at the point scope.world() names. The quick-add and the palette's scope both call it, so a step lands in
    // the same spot either way. It returns {gone: true} when the step or wire is gone by now, else {id} (null: refused).
    function placeStep(ed, canvas, scope, type, choice) {
        const G = ED.geometry;
        if ((scope.from && !ed.model.node(scope.from.node)) || (scope.edge && !ed.model.edge(scope.edge))) return { gone: true };
        let at;
        if (scope.from) {
            const src = ed.model.node(scope.from.node);
            const outs = ed.model.outputs(src);
            const port = G.portPoint(src.position, 'out', Math.max(0, outs.indexOf(scope.from.port)), outs.length);
            const dropped = scope.world();
            at = dropped.x > port.x + 40 ? { x: dropped.x, y: dropped.y - G.NODE_H / 2 } : { x: src.position.x + G.COL_PITCH + ED.card.layoutRoom(ed.t, src, outs), y: port.y - G.NODE_H / 2 };
        } else if (scope.edge) {
            const e = ed.model.edge(scope.edge);
            const src = ed.model.node(e.source.node);
            const dst = ed.model.node(e.target.node);
            at = { x: (src.position.x + dst.position.x) / 2, y: (src.position.y + dst.position.y) / 2 + 24 };
        } else {
            const p = scope.world();
            at = { x: p.x - G.NODE_W / 2, y: p.y - G.NODE_H / 2 };
        }
        const info = ed.catalog.types.get(type) || {};
        const onWire = !!scope.edge && (info.inputs || []).length > 0 && (info.outputs || []).length > 0; // a wire takes only steps with both
        const rects = ed.model.doc.nodes.map(n => canvas.nodeRect(n.id));
        return { id: place(ed, type, onWire ? at : G.freeSpot(at, rects), { from: scope.from, edge: scope.edge, choice }) };
    }

    // requestInsert asks the editor for the quick-add popover that puts a step into a connection. The
    // popover opens under anchor (the wire's insert button, a row of the inspector's connections).
    // extra: restoreFocus() takes the focus back once the popover closes, where the canvas would.
    function requestInsert(ed, edgeId, anchor, extra) {
        const rect = anchor.getBoundingClientRect();
        ed.bus.emit('quick-add', Object.assign({ x: rect.left + rect.width / 2, y: rect.bottom + 6, edge: edgeId }, extra));
    }

    function createPanel(ed, canvas) {
        const core = ED.core;
        const G = ED.geometry;
        const { t, esc } = ed;
        const bag = core.bag();
        const collapsed = new Set(core.storage.get('aurago.easydrag.palette.collapsed', ['tool']));
        const el = core.el('<aside class="ed-palette" aria-label="' + esc(t('easydrag.ui.palette_title')) + '">' +
            '<div class="ed-palette-head"><div class="ed-search">' + core.icon('search') +
            '<input type="search" class="ed-palette-search" placeholder="' + esc(t('easydrag.ui.palette_search')) + '" aria-label="' + esc(t('easydrag.ui.palette_search')) + '" enterkeyhint="search" inputmode="search"></div>' +
            '<button type="button" class="ed-icon-btn ed-panel-width-btn" data-ed-palette-size aria-haspopup="menu" title="' + esc(t('easydrag.ui.panel_resize_palette')) + '" aria-label="' + esc(t('easydrag.ui.panel_resize_palette')) + '">' + core.icon('panel-width') + '</button>' +
            '<button type="button" class="ed-icon-btn" data-ed-palette-close title="' + esc(t('easydrag.ui.palette_hide')) + '" aria-label="' + esc(t('easydrag.ui.palette_hide')) + '">' + core.icon('chevron-left') + '</button></div>' +
            '<div class="ed-palette-scope" data-ed-palette-scope role="status" hidden><span class="ed-palette-scope-text"></span>' +
            '<span class="ed-palette-scope-dot" aria-hidden="true">' + String.fromCodePoint(0xB7) + '</span>' +
            '<button type="button" class="ed-btn ed-btn--ghost" data-ed-palette-scope-cancel>' + esc(t('easydrag.ui.cancel')) + '</button></div>' +
            '<div class="ed-palette-cats" role="group" aria-label="' + esc(t('easydrag.ui.palette_cats')) + '"></div>' +
            '<div class="ed-palette-list"></div>' +
            '<p class="ed-palette-hint">' + esc(t('easydrag.ui.palette_hint')) + '</p></aside>');
        const list = el.querySelector('.ed-palette-list');
        const input = el.querySelector('.ed-palette-search');
        const chips = el.querySelector('.ed-palette-cats');
        let activeCat = ''; // the category shown; '' is all of them. Not stored.

        // scope is where the next step chosen here goes ({from?, edge?, name, world}); "Show all" of the
        // quick-add sets it. One added step, Cancel, Escape and hiding the panel end it.
        const scopeEl = el.querySelector('[data-ed-palette-scope]');
        let scope = null;
        function setScope(next) {
            scope = next;
            scopeEl.toggleAttribute('hidden', !next);
            scopeEl.querySelector('.ed-palette-scope-text').textContent = next ? t('easydrag.ui.palette_scope', { name: next.name }) : '';
        }
        function endScope() { if (scope) setScope(null); }

        function groups() {
            const out = [];
            const curated = ed.catalog.categories.filter(c => !String(c.id).startsWith('tool:'));
            curated.forEach(c => out.push({ id: c.id, label: c.label, items: ed.catalog.list.filter(i => i.category === c.id) }));
            const tools = ed.catalog.list.filter(i => String(i.category).startsWith('tool:'));
            if (tools.length) out.push({ id: 'tool', label: t('easydrag.ui.palette_more_tools'), items: tools, sub: ed.catalog.categories.filter(c => String(c.id).startsWith('tool:')) });
            return out.filter(g => g.items.length);
        }

        function renderChips(all, found) {
            const chip = (id, label, icon) => '<button type="button" class="ed-cat-chip" data-ed-cat-chip="' + esc(id) + '" data-cat="' + esc(id) + '" aria-pressed="' + (activeCat === id) + '"' +
                // during a search a category without hits cannot be picked
                (found && id && !found.some(i => groupOf(i) === id) ? ' disabled' : '') + '><span class="ed-tile">' + core.icon(icon) + '</span><span>' + esc(label) + '</span></button>';
            const had = chips.contains(document.activeElement) ? document.activeElement.getAttribute('data-ed-cat-chip') : null;
            const left = chips.scrollLeft;
            chips.innerHTML = chip('', t('easydrag.ui.home_filter_all'), 'grid') + all.map(g => chip(g.id, g.label, CAT_ICON[g.id] || 'tool')).join('');
            chips.scrollLeft = left;
            if (had !== null) {
                const again = Array.from(chips.querySelectorAll('[data-ed-cat-chip]')).find(b => b.getAttribute('data-ed-cat-chip') === had);
                if (again) again.focus({ preventScroll: true });
            }
        }

        function render() {
            const query = input.value;
            const all = groups();
            if (activeCat && !all.some(g => g.id === activeCat)) activeCat = '';
            const found = query.trim() ? search(ed.catalog.list, query, t) : null;
            renderChips(all, found);
            if (found) {
                const hits = activeCat ? found.filter(i => groupOf(i) === activeCat) : found;
                list.innerHTML = hits.length
                    ? '<div class="ed-palette-items">' + hits.map(i => itemMarkup(core, t, esc, i, 'div')).join('') + '</div>'
                    : '<p class="ed-palette-empty">' + esc(t('easydrag.ui.palette_no_results')) + '</p>';
                return;
            }
            // A picked category shows alone and open; the stored folding stays as it is.
            list.innerHTML = all.filter(g => !activeCat || g.id === activeCat).map(g => {
                const open = !!activeCat || !collapsed.has(g.id);
                const body = g.sub
                    ? g.sub.map(sc => {
                        const items = g.items.filter(i => i.category === sc.id);
                        return items.length ? '<h4 class="ed-palette-sub">' + esc(sc.label) + '</h4>' + items.map(i => itemMarkup(core, t, esc, i, 'div')).join('') : '';
                    }).join('')
                    : g.items.map(i => itemMarkup(core, t, esc, i, 'div')).join('');
                const title = '<span class="ed-palette-cat-dot"></span><span>' + esc(g.label) + '</span><span class="ed-count">' + g.items.length + '</span>';
                return '<section class="ed-palette-cat" data-cat="' + esc(g.id) + '">' +
                    (activeCat
                        ? '<h3 class="ed-palette-cat-head is-fixed">' + title + '</h3>'
                        : '<button type="button" class="ed-palette-cat-head" aria-expanded="' + open + '" data-ed-cat="' + esc(g.id) + '">' + title + core.icon('chevron-down', 'ed-chevron') + '</button>') +
                    '<div class="ed-palette-items"' + (open ? '' : ' hidden') + '>' + body + '</div></section>';
            }).join('');
        }

        function pickCat(id) {
            activeCat = id;
            render();
            list.scrollTop = 0;
            const chip = Array.from(chips.querySelectorAll('[data-ed-cat-chip]')).find(b => b.getAttribute('data-ed-cat-chip') === id);
            if (chip && chip.scrollIntoView) chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }

        // setOpen shows or hides the panel; transient leaves the stored choice as it is. A hidden
        // panel is inert (out of the tab order); closing it with the focus inside moves the focus to
        // the canvas, so it is never left on a control nobody sees.
        function setOpen(open, transient) {
            if (!open && el.contains(document.activeElement)) canvas.el.focus({ preventScroll: true });
            if (!open) endScope();
            el.classList.toggle('is-collapsed', !open);
            el.inert = !open;
            ed.root.classList.toggle('has-palette', open);
            if (!transient) core.storage.set(OPEN_KEY, open);
            ed.bus.emit('palette', open);
        }

        // ── drag from palette ───────────────────────────────────────────────────

        let drag = null; // the drag in progress (core.capturePointer handle)

        // startDrag follows one pointer from a palette item. A release adds the node (a click
        // appends it, a drop places it); a cancel (pointercancel, lost capture, a release
        // missed outside the window, dispose) only cleans up. The pointer is captured on the
        // list, which outlives a re-render of its items (search, catalog refresh).
        function selected(item) {
            return { selectedParam: item.dataset.edParam, selectedValue: item.dataset.edValue };
        }

        function startDrag(event, type, choice) {
            if (drag || ed.readonly || ed.runView) return;
            const info = ed.catalog.types.get(type);
            const start = { x: event.clientX, y: event.clientY };
            let ghost = null;
            let overEdge = null;
            const move = ev => {
                if (!ghost && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
                if (!ghost) {
                    // the card as it will stand on the canvas, at the zoom it has there
                    ghost = core.el('<div class="ed-drag-ghost' + (info.trigger ? ' is-trigger' : '') + '" data-cat="' + esc(core.catOf(info)) + '"><span class="ed-node-tile">' + core.icon(info.icon) + '</span>' +
                        '<span class="ed-node-body"><span class="ed-node-label">' + esc(info.label) + '</span>' +
                        (info.description ? '<span class="ed-node-summary">' + esc(info.description) + '</span>' : '') + '</span></div>');
                    ghost.style.width = G.NODE_W + 'px';
                    ghost.style.height = G.NODE_H + 'px';
                    ed.root.appendChild(ghost);
                    ed.dragging = true;
                }
                const host = ed.root.getBoundingClientRect();
                const zoom = (ed.view && ed.view.zoom) || 1;
                // centred on the pointer, where the drop puts the card
                ghost.style.transform = 'translate(' + (ev.clientX - host.left - G.NODE_W * zoom / 2) + 'px,' + (ev.clientY - host.top - G.NODE_H * zoom / 2) + 'px) scale(' + zoom + ')';
                const overCanvas = !!(document.elementFromPoint(ev.clientX, ev.clientY) || { closest: () => null }).closest('.ed-canvas');
                ghost.classList.toggle('is-over-canvas', overCanvas);
                el.querySelectorAll('.is-drop-target').forEach(n => n.classList.remove('is-drop-target'));
                overEdge = null;
                canvas.el.querySelectorAll('.ed-edge.is-drop-target').forEach(g => g.classList.remove('is-drop-target'));
                if (overCanvas && (info.inputs || []).length && (info.outputs || []).length) {
                    const hitEl = document.elementFromPoint(ev.clientX, ev.clientY);
                    const target = hitEl && hitEl.closest && hitEl.closest('.ed-edge');
                    if (target) {
                        overEdge = target.dataset.edgeId;
                        target.classList.add('is-drop-target');
                    } else if (ed.interact && typeof ed.interact.edgeNear === 'function') {
                        const near = ed.interact.edgeNear(canvas.clientToWorld(ev.clientX, ev.clientY), null);
                        if (near) {
                            overEdge = near.id;
                            const edgeEl = canvas.el.querySelector('.ed-edge[data-edge-id="' + near.id + '"]');
                            if (edgeEl) edgeEl.classList.add('is-drop-target');
                        }
                    }
                }
            };
            const up = (ev, cancelled) => {
                drag = null;
                ed.dragging = false;
                canvas.el.querySelectorAll('.ed-edge.is-drop-target').forEach(g => g.classList.remove('is-drop-target'));
                if (cancelled) { if (ghost) ghost.remove(); return; }
                if (!ghost) { addByClick(type, choice); return; }
                ghost.remove();
                const hit = document.elementFromPoint(ev.clientX, ev.clientY);
                if (!hit || !hit.closest('.ed-canvas')) return;
                const p = canvas.clientToWorld(ev.clientX, ev.clientY);
                if (place(ed, type, { x: p.x - G.NODE_W / 2, y: p.y - G.NODE_H / 2 }, { edge: overEdge, choice })) endScope();
                closeOverlay();
            };
            drag = core.capturePointer(list, event, move, up);
        }

        // addByClick appends after the single selected node, or places the node in free space.
        function addByClick(type, choice) {
            const info = ed.catalog.types.get(type);
            if (scope) {
                // A step that cannot follow the source is refused and the scope stays.
                if (!fits(info, scope)) { core.say(ed, t('easydrag.ui.connect_port')); return; }
                // One step ends the scope, also when its source is gone by now (nothing is added then).
                const there = scope;
                endScope();
                const result = placeStep(ed, canvas, there, type, choice);
                closeOverlay();
                if (typeof there.restoreFocus === 'function') there.restoreFocus();
                if (result.gone) core.say(ed, t('easydrag.ui.quick_target_gone'));
                else if (result.id) canvas.centerOn(result.id, { animate: true });
                return;
            }
            const sel = ed.selection.size === 1 ? ed.model.node(Array.from(ed.selection)[0]) : null;
            if (sel && !info.trigger && ed.model.outputs(sel).length) {
                const rects = ed.model.doc.nodes.map(n => canvas.nodeRect(n.id));
                const at = G.freeSpot({ x: sel.position.x + G.NODE_W + 96, y: sel.position.y }, rects);
                const id = place(ed, type, at, { from: { node: sel.id, port: ed.model.outputs(sel)[0] }, choice });
                closeOverlay();
                if (id) canvas.centerOn(id, { animate: true });
                return;
            }
            const s = canvas.size();
            const center = G.toWorld(ed.view, { x: s.w / 2, y: s.h / 2 });
            const rects = ed.model.doc.nodes.map(n => canvas.nodeRect(n.id));
            place(ed, type, G.freeSpot({ x: center.x - G.NODE_W / 2, y: center.y - G.NODE_H / 2 }, rects), { choice });
            closeOverlay();
        }

        // ── floating panel (narrow windows) ──────────────────────────────────────

        // isOverlay: the panel floats over the canvas (narrow windows, or beside an inspector) instead of beside it.
        function isOverlay() { return !!el.isConnected && typeof getComputedStyle === 'function' && getComputedStyle(el).position === 'absolute'; }
        function isOpen() { return !el.classList.contains('is-collapsed'); }
        // layoutHidden: an open panel the stylesheet pulled out of view. Tab must not land there.
        function layoutHidden() {
            if (typeof getComputedStyle !== 'function') return false;
            const style = getComputedStyle(el);
            return style.display === 'none' || style.visibility === 'hidden' || el.hidden === true;
        }

        // A floating panel covers the flow: it closes once a step was added and when the canvas is
        // pressed. Closing it this way leaves the stored choice as it is.
        function closeOverlay() { if (isOpen() && isOverlay()) setOpen(false, true); }

        // restoreDocked shows the panel again by the stored choice once it is docked beside the canvas
        // (leaving the run view). A floating panel stays closed until asked for. The run view may have
        // begun on a narrow window and ended on a wide one, where syncLayout skipped this.
        function restoreDocked() {
            if (isOverlay() || isOpen()) return;
            if (core.storage.get(OPEN_KEY, true)) setOpen(true, true);
        }

        // syncLayout follows the window width: becoming a floating panel closes it, becoming a docked
        // one again restores the stored choice (not in the run view, which keeps the panel hidden).
        // The editor runs it before its first view.
        let overlay = null;
        let syncing = false;
        function syncLayout() {
            if (!el.isConnected || syncing) return;
            syncing = true;
            try {
                const now = isOverlay();
                if (now !== overlay) {
                    const was = overlay;
                    overlay = now;
                    if (now) closeOverlay();
                    else if (was && !ed.runView) setOpen(!!core.storage.get(OPEN_KEY, true), true);
                } else if (isOpen() && layoutHidden()) {
                    // Hidden while still "open" stays in the tab order. Collapse it. Search and the rail call setOpen(true).
                    setOpen(false, true);
                }
            } finally { syncing = false; }
        }

        // afterMove runs fn once the panel stopped moving (its margin transition), at the latest after
        // 400 ms: the canvas beside a docked panel has its final width by then. Without a transition
        // (reduced motion) it runs in the next frame.
        function afterMove(fn) {
            const durations = typeof getComputedStyle === 'function' ? String(getComputedStyle(el).transitionDuration || '') : '';
            if (!durations.split(',').some(d => parseFloat(d) > 0)) { requestAnimationFrame(() => fn()); return; }
            let done = false;
            let timer = 0;
            const end = event => { if (!event || (event.target === el && event.propertyName === 'margin-left')) finish(); };
            function finish() {
                if (done) return;
                done = true;
                clearTimeout(timer);
                el.removeEventListener('transitionend', end);
                fn();
            }
            el.addEventListener('transitionend', end);
            timer = setTimeout(finish, 400);
        }
        if (typeof ResizeObserver === 'function' && ed.root) {
            const watch = new ResizeObserver(() => syncLayout());
            watch.observe(ed.root);
            bag.add(() => watch.disconnect());
        }
        if (typeof MutationObserver === 'function' && ed.root) {
            const body = ed.root.querySelector('.ed-body') || ed.root;
            const watchTree = new MutationObserver(() => syncLayout());
            watchTree.observe(body, { childList: true });
            watchTree.observe(ed.root, { attributes: true, attributeFilter: ['class'] });
            bag.add(() => watchTree.disconnect());
        }
        bag.listen(canvas.el, 'pointerdown', closeOverlay);

        // The first typed character searches everything again.
        let typed = false;
        bag.listen(input, 'input', () => {
            const has = !!input.value.trim();
            if (has && !typed) activeCat = '';
            typed = has;
        });
        bag.listen(input, 'input', core.debounce(render, 80));
        bag.listen(chips, 'click', event => {
            const chip = event.target.closest('[data-ed-cat-chip]');
            if (chip && !chip.disabled) pickCat(chip.getAttribute('data-ed-cat-chip'));
        });
        // a mouse wheel moves the chip row sideways
        bag.listen(chips, 'wheel', event => {
            if (!event.deltaY || chips.scrollWidth <= chips.clientWidth) return;
            event.preventDefault();
            chips.scrollLeft += event.deltaY;
        }, { passive: false });
        bag.listen(list, 'click', (event) => {
            // The setup chip opens on click: a popup opened on pointerdown is blocked on tablets.
            const setup = event.target.closest('[data-ed-setup]');
            if (setup) { event.preventDefault(); window.open('/config#' + setup.dataset.edSetup, '_blank', 'noopener'); return; }
            const head = event.target.closest('[data-ed-cat]');
            if (!head) return;
            const id = head.dataset.edCat;
            if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id);
            core.storage.set('aurago.easydrag.palette.collapsed', Array.from(collapsed));
            render();
            // The list is new: the keyboard stays on the header it pressed.
            const again = Array.from(list.querySelectorAll('[data-ed-cat]')).find(b => b.dataset.edCat === id);
            if (again) again.focus({ preventScroll: true });
        });
        bag.listen(list, 'pointerdown', (event) => {
            if (event.target.closest('[data-ed-setup]')) return;
            const item = event.target.closest('[data-ed-type]');
            if (!item || event.button !== 0) return;
            event.preventDefault();
            startDrag(event, item.dataset.edType, selected(item));
        });
        bag.listen(list, 'keydown', (event) => {
            const item = event.target.closest('[data-ed-type]');
            if (item && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); addByClick(item.dataset.edType, selected(item)); }
        });
        bag.listen(el.querySelector('[data-ed-palette-close]'), 'click', () => setOpen(false));
        bag.listen(el.querySelector('[data-ed-palette-size]'), 'click', event => {
            // the desktop closes context menus on a document click; the opening click must not reach it
            event.stopPropagation();
            ed.bus.emit('panel-size-menu', { kind: 'palette', anchor: event.currentTarget || el.querySelector('[data-ed-palette-size]') });
        });

        function focusSearch() { setOpen(true); input.focus(); input.select(); }

        // "Show all" of the quick-add hands over its source (or null: no source, only the search).
        bag.add(ed.bus.on('palette-scope', next => {
            if (ed.readonly || ed.runView) return;
            setScope(next || null);
            focusSearch();
        }));
        bag.listen(el.querySelector('[data-ed-palette-scope-cancel]'), 'click', () => { endScope(); focusSearch(); });
        bag.listen(el, 'keydown', event => {
            if (event.key !== 'Escape' || !scope) return;
            if (event.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            event.stopPropagation();
            const there = scope;
            endScope();
            if (typeof there.restoreFocus === 'function') there.restoreFocus();
            else canvas.el.focus({ preventScroll: true });
        });
        // With a scope, Enter in the search adds the first match, so the search that Show all focused is enough.
        bag.listen(input, 'keydown', event => {
            if (event.key !== 'Enter' || !scope || event.isComposing || !input.value.trim()) return;
            // The match is computed now, from the steps that may follow the source, not read from the debounced list.
            const first = search(ed.catalog.list.filter(i => fits(i, scope) && (!activeCat || groupOf(i) === activeCat)), input.value, t)[0];
            if (first) { event.preventDefault(); addByClick(first.type, first); }
        });

        render();
        const savedOpen = core.storage.get(OPEN_KEY, null);
        setOpen(savedOpen !== false, true);

        return {
            el, render, setOpen, isOpen, isOverlay, syncLayout, afterMove, restoreDocked, hasPreference: () => savedOpen !== null,
            focusSearch,
            dispose() { if (drag) drag.abort(); bag.dispose(); }
        };
    }

    // stepName is the name a step goes by in a text: its label, else the label of its type.
    function stepName(ed, nodeId) {
        const node = ed.model.node(nodeId);
        if (!node) return '';
        const info = ed.catalog.types.get(node.type);
        return node.label || (info && info.label) || node.type;
    }

    // sourceStep is the step a quick-add request goes after: the step it was opened from, or the source
    // of the wire it inserts into. It is null when the request names none, or when that step is gone.
    function sourceStep(ed, req) {
        if (req.edge) {
            const wire = ed.model.edge(req.edge);
            return (wire && ed.model.node(wire.source.node)) || null;
        }
        return (req.from && ed.model.node(req.from.node)) || null;
    }

    // headerText is the title row of the quick-add; the dialog's accessible name is the same text.
    function headerText(ed, req) {
        const source = sourceStep(ed, req);
        if (source) return ed.t(req.edge ? 'easydrag.ui.quick_head_insert' : 'easydrag.ui.quick_head_after', { name: stepName(ed, source.id) });
        return ed.t(req.filter === 'trigger' ? 'easydrag.ui.empty_action' : 'easydrag.ui.quick_title');
    }

    // suggestedFor lists the entries the quick-add offers first after a step of sourceType, at most five and
    // only among the candidates: the types the user added after it most often on this device, then the
    // catalog's curated list for that step (info.suggest). No entry is listed twice.
    function suggestedFor(ed, sourceType, candidates) {
        const out = [];
        const add = type => {
            const info = candidates.find(i => i.type === type);
            if (info && !out.includes(info) && out.length < MAX_SUGGESTED) out.push(info);
        };
        const row = afterBook()[sourceType];
        const counts = row && typeof row === 'object' ? row : {};
        Object.keys(counts).filter(type => Number(counts[type]) > 0).sort((a, b) => Number(counts[b]) - Number(counts[a])).forEach(add);
        const source = ed.catalog.types.get(sourceType);
        ((source && Array.isArray(source.suggest)) ? source.suggest : []).forEach(add);
        return out;
    }

    // openQuickAdd shows the quick-add popover at client point (x, y).
    // req: {x, y, from?: {node, port}, edge?: edgeId, filter?: "trigger", restoreFocus?: () => void}
    // restoreFocus takes the focus back when the popover ends with a choice, Escape or Tab; without
    // it the canvas gets the focus.
    function openQuickAdd(ed, canvas, req) {
        const core = ED.core;
        const { t, esc } = ed;
        if (ed.readonly || ed.runView) return null;
        closeQuickAdd(ed);
        let candidates = ed.catalog.list.slice();
        if (req.filter === 'trigger') candidates = candidates.filter(i => i.trigger);
        if (req.from || req.edge) candidates = candidates.filter(i => !i.trigger && (i.inputs || []).length);
        if (req.edge) candidates = candidates.filter(i => (i.outputs || []).length);
        const source = sourceStep(ed, req);
        const suggested = source ? suggestedFor(ed, source.type, candidates) : [];
        const recent = core.storage.get(RECENT_KEY, []).map(type => candidates.find(i => i.type === type)).filter(Boolean).filter(i => !suggested.includes(i));
        const head = headerText(ed, req);
        const el = core.el('<div class="ed-quick" role="dialog" aria-label="' + esc(head) + '">' +
            '<div class="ed-quick-head" data-ed-quick-head></div>' +
            '<div class="ed-search">' + core.icon('search') + '<input type="text" class="ed-quick-search" role="combobox" aria-expanded="true" aria-autocomplete="list" placeholder="' +
            esc(req.filter === 'trigger' ? t('easydrag.ui.quick_search_trigger') : t('easydrag.ui.quick_search')) + '" enterkeyhint="go" autocomplete="off"></div>' +
            '<ul class="ed-quick-list" role="listbox"></ul>' +
            '<div class="ed-quick-foot"><span class="ed-quick-keys" aria-hidden="true">' + esc(t('easydrag.ui.quick_keys')) + '</span><button type="button" class="ed-btn ed-btn--ghost" data-ed-quick-all>' + esc(t('easydrag.ui.quick_all')) + '</button></div></div>');
        el.querySelector('[data-ed-quick-head]').textContent = head;
        ed.root.appendChild(el);
        const input = el.querySelector('input');
        const listEl = el.querySelector('ul');
        const allBtn = el.querySelector('[data-ed-quick-all]');
        const listId = 'ed-quick-list-' + ed.windowId;
        listEl.id = listId;
        input.setAttribute('aria-controls', listId);
        let items = [];
        let active = 0;

        function render() {
            const q = input.value;
            if (q.trim()) items = search(candidates, q, t);
            else {
                const rest = candidates.filter(i => !suggested.includes(i) && !recent.includes(i));
                items = suggested.concat(recent, rest);
            }
            items = items.slice(0, 60);
            active = Math.min(active, Math.max(0, items.length - 1));
            if (!items.length) { listEl.innerHTML = '<li class="ed-quick-empty" role="presentation">' + esc(t('easydrag.ui.palette_no_results')) + '</li>'; return; }
            let lastCat = '';
            listEl.innerHTML = items.map((info, idx) => {
                let head = '';
                const searching = !!q.trim();
                const isSuggested = !searching && idx < suggested.length;
                const cat = searching ? '' : (isSuggested ? 'suggested' : (idx < suggested.length + recent.length ? 'recent' : info.category));
                if (cat && cat !== lastCat) {
                    const label = cat === 'suggested' ? t('easydrag.ui.quick_suggested') : cat === 'recent' ? t('easydrag.ui.quick_recent') : ((ed.catalog.categories.find(c => c.id === cat) || {}).label || cat);
                    head = '<li class="ed-quick-group" role="presentation"' + (cat === 'suggested' ? ' data-ed-quick-suggested' : '') + '>' + esc(label) + '</li>';
                    lastCat = cat;
                }
                return head + itemMarkup(core, t, esc, info, 'li').replace('<li class="ed-palette-item', '<li id="' + listId + '-' + idx + '" aria-selected="' + (idx === active) + '" data-ed-index="' + idx + '"' + (isSuggested ? ' data-ed-suggested' : '') + ' class="ed-palette-item' + (idx === active ? ' is-active' : ''));
            }).join('');
            input.setAttribute('aria-activedescendant', listId + '-' + active);
            const activeEl = listEl.querySelector('.is-active');
            if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
        }

        // The popover opens beside the "+" and leaves the step it grows from in view: right of it,
        // else left of it, else under or over it.
        function position() {
            const host = ed.root.getBoundingClientRect();
            const gap = 12;
            const w = Math.min(360, host.width - 16);
            const full = Math.max(0, Math.min(480, el.offsetHeight || 480, host.height - 16));
            const clampX = v => core.clamp(v, 8, Math.max(8, host.width - w - 8));
            const clampY = (v, tall) => core.clamp(v, 8, Math.max(8, host.height - tall - 8));
            const source = sourceStep(ed, req);
            const card = source && canvas.nodeEl && canvas.nodeEl(source.id);
            const px = req.x - host.left, py = req.y - host.top;
            let x = px, y = py, h = full;
            if (card) {
                const r = card.getBoundingClientRect();
                const right = Math.max(px + 16, r.right - host.left + gap);
                const left = r.left - host.left - gap - w;
                if (right + w <= host.width - 8) { x = right; y = py - 60; }
                else if (left >= 8) { x = left; y = py - 60; }
                else {
                    const below = host.height - (r.bottom - host.top) - gap - 8;
                    const above = r.top - host.top - gap - 8;
                    const under = below >= full || below >= above;
                    h = Math.min(full, Math.max(200, under ? below : above));
                    x = px - w / 2;
                    y = under ? r.bottom - host.top + gap : r.top - host.top - gap - h;
                }
            }
            x = clampX(x);
            y = clampY(y, h);
            el.style.maxHeight = h + 'px';
            el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
        }

        function choose(idx) {
            const info = items[idx];
            if (!info) return;
            const result = placeStep(ed, canvas, { from: req.from, edge: req.edge, world: () => canvas.clientToWorld(req.x, req.y) }, info.type, info);
            close();
            // The wire or the step quick-add was opened for can be gone by now (an undo, a delete
            // elsewhere): nothing is added, the popover closes and says why.
            if (result.gone) {
                giveFocusBack();
                ED.core.say(ed, ed.t('easydrag.ui.quick_target_gone'));
                return;
            }
            // Refused (the step cannot be used here): the reason is on screen, the focus goes back.
            if (!result.id) { giveFocusBack(); return; }
            // With room for graph and inspector side by side the new step opens; the keyboard stays on
            // the graph, so Ctrl+Z still takes the step back.
            if (!req.restoreFocus && ed.root.getBoundingClientRect().width >= 760) ed.bus.emit('open-detail', { nodeId: result.id });
            giveFocusBack();
            const card = canvas.nodeEl && canvas.nodeEl(result.id);
            if (card && !req.restoreFocus) {
                const c = card.getBoundingClientRect(), v = canvas.el.getBoundingClientRect();
                if (c.left < v.left || c.right > v.right || c.top < v.top || c.bottom > v.bottom) canvas.centerOn(result.id, { animate: true });
            }
        }

        // showAll closes the quick-add without taking the focus back; the palette puts its next step where this popover would.
        function showAll() {
            const source = sourceStep(ed, req);
            const point = source && !req.edge ? canvas.clientToWorld(req.x, req.y) : null;
            const scope = source ? { from: req.from, edge: req.edge, name: stepName(ed, source.id), world: () => point, restoreFocus: req.restoreFocus } : null;
            close();
            ed.bus.emit('palette-scope', scope);
        }

        function giveFocusBack() {
            if (typeof req.restoreFocus === 'function') req.restoreFocus();
            else canvas.el.focus({ preventScroll: true });
        }

        let closed = false;

        function close() {
            if (closed) return;
            closed = true;
            el.remove();
            document.removeEventListener('pointerdown', outside, true);
            if (ed.quickAdd && ed.quickAdd.el === el) ed.quickAdd = null;
        }

        function outside(event) { if (!el.contains(event.target)) close(); }

        input.addEventListener('input', () => { active = 0; render(); });
        input.addEventListener('keydown', (event) => {
            // Keys of an IME composition belong to the text; they stay off the canvas too.
            if (event.isComposing || event.keyCode === 229) { event.stopPropagation(); return; }
            if (event.key === 'ArrowDown') { event.preventDefault(); active = Math.min(items.length - 1, active + 1); render(); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); active = Math.max(0, active - 1); render(); }
            else if (event.key === 'Enter') { event.preventDefault(); choose(active); }
            else if (event.key === 'Tab' && !event.shiftKey) { event.preventDefault(); allBtn.focus(); }
            else if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); close(); giveFocusBack(); }
            event.stopPropagation();
        });
        // Tab leads from the search to "Show all", Shift+Tab goes back; Tab past it and Escape close.
        allBtn.addEventListener('click', showAll);
        allBtn.addEventListener('keydown', (event) => {
            if (event.key === 'Tab' && event.shiftKey) { event.preventDefault(); input.focus({ preventScroll: true }); }
            else if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); close(); giveFocusBack(); }
            event.stopPropagation();
        });
        // A press only keeps the focus in the search field; the choice is made on click, so a touch
        // that scrolls the list adds nothing (U11).
        listEl.addEventListener('pointerdown', (event) => {
            if (event.target.closest('[data-ed-index]')) event.preventDefault();
        });
        listEl.addEventListener('click', (event) => {
            const item = event.target.closest('[data-ed-index]');
            if (!item) return;
            choose(Number(item.dataset.edIndex));
        });
        // Listen for outside presses from the next task on (not the press that opened the popover),
        // unless it was closed by then.
        setTimeout(() => { if (!closed) document.addEventListener('pointerdown', outside, true); }, 0);
        render();
        position();
        input.focus({ preventScroll: true });
        requestAnimationFrame(() => el.classList.add('is-open'));
        ed.quickAdd = { el, close };
        return ed.quickAdd;
    }

    function closeQuickAdd(ed) {
        if (ed.quickAdd) ed.quickAdd.close();
    }

    ED.palette = { createPanel, openQuickAdd, closeQuickAdd, requestInsert, search, place };
})();

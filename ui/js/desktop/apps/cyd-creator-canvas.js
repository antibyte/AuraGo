// CYD Creator designer canvas: the arrange bar (undo, redo and the tools of the selection: align,
// distribute, z-order, duplicate, lock, hide, delete), the drawn CYD board around the scaled screen
// with every visible widget, the unscaled overlay (selection, hover, handles, guides, marquee, drop
// target, issue markers), the empty-screen hint and the status strip (selection facts, snap, grid,
// zoom). Pointer and keyboard handling live in cyd-creator-interact.js.
// Layout values are untrusted (see cyd-creator-render.js): widget visuals come only from
// P.render.widget, the screen colour only through P.render.colors, and widget boxes reach CSS as
// finite integers with their size clamped like the renderer clamps it.
(function () {
    'use strict';

    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const BEZEL = 18;
    const BEZEL_SIDE = 34; // the board's short sides, where the USB socket and the button sit
    // PAD must match the padding of .cydc-canvas-stage in the designer CSS section (plan 4b Task 11).
    const PAD = 24;
    const LABEL_H = 30;
    const MAX_COORD = 4096; // maxCoordinate, internal/cydcreator/limits.go
    const FLASH_MS = 1300;
    const SELECTION_SPEAK_MS = 400;
    const ALIGN = ['left', 'hcenter', 'right', 'top', 'vcenter', 'bottom'];
    const ZORDER = ['front', 'forward', 'backward', 'back'];

    // fitZoom is the largest zoom step (P.geometry.ZOOM_STEPS) at which the scaled screen fits into a viewport of
    // vw × vh CSS px next to the unscaled stage padding, device bezel and device label.
    function fitZoom(size, vw, vh) {
        const tall = size.h > size.w;
        const bx = tall ? BEZEL : BEZEL_SIDE;
        const by = tall ? BEZEL_SIDE : BEZEL;
        return P.geometry.fitZoom(size, { w: vw - 2 * (bx + PAD), h: vh - 2 * (by + PAD) - LABEL_H }, 0);
    }

    function mount(d, host) {
        const { h, dom, icon } = P.render;
        const M = P.model;
        const G = P.geometry;
        const t = d.t;
        const bag = P.util.bag();
        const refs = {};
        const tools = new Map(); // command → toolbar button
        const hintId = P.util.uid('cc_hint');
        const tool = (cmd, name, key, extra) => h('button', Object.assign({ type: 'button', class: 'cydc-tool', 'data-cc-cmd': cmd, title: t(key), 'aria-label': t(key), ref: el => { tools.set(cmd, el); } }, extra || {}), icon(name));
        const ref = key => el => { refs[key] = el; };
        const group = (cls, ...children) => h('div', { class: 'cydc-tool-group ' + cls }, children);
        const moreLabel = t.or('cyd_creator.designer.more_tools', 'More tools');
        const emptyText = t.or('cyd_creator.designer.empty_screen', 'Drag a widget here');
        const barHint = t.or('cyd_creator.designer.bar_hint', 'Select a widget to align, order or lock it');

        const root = dom(h('div', { class: 'cydc-canvas', tabindex: '0', role: 'group', 'aria-roledescription': t('cyd_creator.designer.canvas_role'), 'aria-label': t('cyd_creator.designer.canvas_label'), 'aria-describedby': hintId, ref: ref('root') },
            // Every tool stays in the DOM; data-cc-sel (0 | 1 | many) decides what is shown. A
            // narrow bar moves groups into the fly-out that the "more" button opens (CSS).
            h('div', { class: 'cydc-canvas-bar', role: 'toolbar', 'aria-label': t('cyd_creator.designer.toolbar_label'), 'data-cc-sel': '0', ref: ref('bar') },
                group('cydc-history',
                    tool('undo', 'undo', 'cyd_creator.designer.undo'),
                    tool('redo', 'redo', 'cyd_creator.designer.redo')),
                h('p', { class: 'cydc-bar-hint', title: barHint }, h('span', {}, barHint)),
                group('cydc-ctx cydc-ctx-align', ALIGN.map(m => tool('align-' + m, 'align-' + m, 'cyd_creator.designer.align_' + m))),
                h('div', { class: 'cydc-tool-group cydc-ctx cydc-ctx-distribute', hidden: true, ref: ref('distribute') },
                    tool('distribute-h', 'distribute-h', 'cyd_creator.designer.distribute_h'),
                    tool('distribute-v', 'distribute-v', 'cyd_creator.designer.distribute_v')),
                group('cydc-ctx cydc-ctx-order', ZORDER.map(z => tool('z-' + z, 'z-' + z, 'cyd_creator.designer.z_' + z))),
                group('cydc-ctx cydc-ctx-actions',
                    tool('duplicate', 'copy', 'cyd_creator.designer.duplicate'),
                    tool('lock', 'lock', 'cyd_creator.designer.lock', { 'aria-pressed': 'false' }),
                    tool('hide', 'eye-off', 'cyd_creator.designer.hide', { 'aria-pressed': 'false' }),
                    tool('delete', 'trash', 'cyd_creator.designer.delete')),
                h('button', { type: 'button', class: 'cydc-tool cydc-bar-more', 'data-cc-cmd': 'bar-more', title: moreLabel, 'aria-label': moreLabel, 'aria-expanded': 'false', ref: ref('more') }, icon('more'))),
            h('div', { class: 'cydc-canvas-viewport', ref: ref('viewport') },
                h('div', { class: 'cydc-canvas-stage' },
                    h('div', { class: 'cydc-device-frame', ref: ref('frame') },
                        h('div', { class: 'cydc-screen-host', ref: ref('host') },
                            h('div', { class: 'cydc-screen', 'aria-hidden': 'true', ref: ref('screen') }),
                            h('div', { class: 'cydc-screen-empty', 'aria-hidden': 'true', hidden: true, ref: ref('empty') }, icon('plus'), h('span', {}, emptyText)),
                            h('div', { class: 'cydc-overlay', 'aria-hidden': 'true', ref: ref('overlay') },
                                h('div', { class: 'cydc-hover', hidden: true, ref: ref('hover') }),
                                h('div', { class: 'cydc-overlay-sel', ref: ref('sel') }),
                                h('div', { class: 'cydc-guides', ref: ref('guides') }),
                                h('div', { class: 'cydc-marquee', hidden: true, ref: ref('marquee') }),
                                h('div', { class: 'cydc-drop', hidden: true, ref: ref('drop') }),
                                h('div', { class: 'cydc-hud', hidden: true, ref: ref('hud') })))),
                    h('div', { class: 'cydc-device-label', ref: ref('label') }))),
            h('div', { class: 'cydc-canvas-status', ref: ref('status') },
                h('p', { class: 'cydc-status-facts', ref: ref('facts') }),
                h('div', { class: 'cydc-tool-group cydc-status-grid' },
                    h('label', { class: 'cydc-snap', title: t('cyd_creator.designer.snap') }, icon('magnet'), h('span', { class: 'cydc-sr-only' }, t('cyd_creator.designer.snap')),
                        h('select', { 'data-cc-cmd': 'snap', ref: ref('snap') }, G.SNAP_STEPS.map(s => h('option', { value: String(s) }, s ? t('cyd_creator.designer.snap_px', { px: s }) : t('cyd_creator.designer.snap_off'))))),
                    tool('grid', 'grid', 'cyd_creator.designer.grid', { 'aria-pressed': 'false' })),
                h('div', { class: 'cydc-tool-group cydc-status-zoom' },
                    tool('zoom-out', 'zoom-out', 'cyd_creator.designer.zoom_out'),
                    h('span', { class: 'cydc-zoom-label', ref: ref('zoom') }),
                    tool('zoom-in', 'zoom-in', 'cyd_creator.designer.zoom_in'),
                    tool('zoom-fit', 'fit', 'cyd_creator.designer.zoom_fit'))),
            h('p', { class: 'cydc-sr-only', id: hintId }, t('cyd_creator.designer.canvas_hint')),
            h('div', { class: 'cydc-sr-only', 'aria-live': 'polite', ref: ref('live') })));
        host.appendChild(root);

        // The elements of the current render by widget id (ids are only checked for duplicates, so
        // they never go into a selector): the widget element, its preview node and a container's slot.
        const els = new Map();
        const views = new Map();
        const slots = new Map();
        // Widgets flashing after a remote change; a render within the flash keeps the class.
        const flashing = new Set();
        // One timer per purpose (flash, live region, selection message, first fit).
        const timers = {};
        function later(key, fn, ms) { clearTimeout(timers[key]); timers[key] = setTimeout(() => { delete timers[key]; fn(); }, ms); }
        function cancel(key) { clearTimeout(timers[key]); delete timers[key]; }
        bag.add(() => Object.keys(timers).forEach(cancel));

        const z = () => d.zoom || 1;
        function px(v) { return Math.round(v) + 'px'; }
        function place(el, r, scale) {
            const s = scale || 1;
            el.style.left = px(r.x * s); el.style.top = px(r.y * s);
            el.style.width = px(r.w * s); el.style.height = px(r.h * s);
        }
        function num(v, min, max, fallback) { return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback; }
        // boxOf is the widget with the box the canvas draws: finite integer position, size 1..MAX_SIDE.
        function boxOf(w) { return Object.assign({}, w, { x: num(w.x, -MAX_COORD, MAX_COORD, 0), y: num(w.y, -MAX_COORD, MAX_COORD, 0), w: num(w.w, 1, G.MAX_SIDE, 1), h: num(w.h, 1, G.MAX_SIDE, 1) }); }
        // renderOpts: the active tab of a tabview, and for statusbars the screen title and the
        // project settings (Wi-Fi, clock); P.render checks their types itself.
        function renderOpts(w) {
            const screen = d.screen();
            return { activeTab: d.activeTab(w.id), screenTitle: screen ? screen.title : '', settings: d.project().settings,
                assets: d.project().assets, iconOffsets: d.inst.caps.icon_offsets };
        }
        // screenBackground mirrors the device: the screen's bg_color and bg_opacity overrides when
        // P.render.colors accepts them, else the theme background.
        function screenBackground(theme, style) {
            const bg = (theme.tokens || {}).bg || '';
            const c = P.render.colors(theme, style);
            return c.bg || (c.alpha < 1 ? P.render.rgba(bg, c.alpha, bg) : bg);
        }
        function widgetEl(id) { return els.get(id) || null; }

        // ── rendering ───────────────────────────────────────────────────────
        function renderWidget(w, theme, parent) {
            const spec = d.spec(w.type);
            const b = boxOf(w);
            const el = document.createElement('div');
            el.className = 'cydc-w' + (w.locked ? ' is-locked' : '');
            el.dataset.ccWidgetId = w.id;
            place(el, b);
            const issues = d.issuesFor(w);
            if (issues.length) {
                el.classList.add(issues.some(i => i.severity === 'error') ? 'has-error' : 'has-warning');
                el.title = issues.map(d.issueText).join('\n');
            }
            const view = P.render.widget(spec, w, theme, d.inst.assetUrl, renderOpts(w));
            el.appendChild(view);
            // A duplicate id (ID_DUPLICATE issue) maps to the first widget, as M.findWidget does.
            const first = !els.has(w.id);
            if (first) { els.set(w.id, el); views.set(w.id, view); }
            if (flashing.has(w.id)) el.classList.add('cydc-flash');
            if (spec && spec.container) {
                const slot = document.createElement('div');
                slot.className = 'cydc-slot';
                place(slot, M.contentBox(b, spec));
                el.appendChild(slot);
                if (first) slots.set(w.id, slot);
                renderList(w.children || [], slot, theme, w);
            }
            if (parent && parent.type === 'tabview') el.dataset.ccPage = String(w.tab || 0);
            return el;
        }
        function renderList(list, container, theme, parent) {
            list.forEach(w => {
                if (w.hidden) return;
                if (parent && parent.type === 'tabview' && (w.tab || 0) !== d.activeTab(parent.id)) return;
                container.appendChild(renderWidget(w, theme, parent));
            });
        }

        function render() {
            const theme = d.theme();
            const tk = theme.tokens || {};
            const size = d.screenSize();
            const scale = z();
            const board = d.board();
            // The board drawing: yellow for the classic CYD boards, graphite for the others; the
            // USB port sits on a short side.
            refs.frame.dataset.pcb = P.thumbs ? P.thumbs.pcbOf(board ? board.id : '') : 'yellow';
            refs.frame.dataset.orientation = size.h > size.w ? 'portrait' : 'landscape';
            refs.host.style.width = px(size.w * scale);
            refs.host.style.height = px(size.h * scale);
            refs.host.classList.toggle('is-fraction', scale % 1 !== 0);
            const scr = refs.screen;
            scr.style.width = px(size.w);
            scr.style.height = px(size.h);
            scr.style.transform = 'scale(' + scale + ')';
            scr.style.fontFamily = P.render.fontFamily(theme.font);
            scr.style.fontSize = (theme.font_size || 16) + 'px';
            scr.style.color = tk.text || '';
            els.clear(); views.clear(); slots.clear();
            scr.replaceChildren();
            root.classList.toggle('is-readonly', d.readonly());
            root.classList.toggle('is-system', d.isSystem());
            const screen = d.isSystem() ? null : d.screen();
            if (screen) {
                scr.dataset.ccScreenId = screen.id;
                scr.style.background = screenBackground(theme, screen.style);
                renderList(screen.widgets || [], scr, theme, null);
            } else {
                delete scr.dataset.ccScreenId;
                scr.style.background = tk.bg || '';
                if (d.isSystem()) scr.appendChild(dom(P.render.wifiSetup(theme, size, t)));
            }
            const blank = !!screen && !(screen.widgets || []).some(w => w && !w.hidden);
            refs.empty.hidden = !blank;
            refs.empty.style.color = blank ? tk.text_muted || tk.text || '' : '';
            const status = board ? String(board.status || '') : '';
            refs.label.replaceChildren(dom(h('span', { class: 'cydc-device-name', title: board ? board.label : null }, board ? board.label : String(d.project().board || ''))),
                board ? dom(h('span', { class: 'cydc-tag', 'data-tone': status === 'verified' ? 'ok' : null }, t.or('cyd_creator.board.status_' + status, status))) : document.createTextNode(''),
                dom(h('span', { class: 'cydc-device-size' }, size.w + ' × ' + size.h + ' · ' + t('cyd_creator.orientation.' + (d.project().orientation || 'landscape')))));
            renderOverlay();
            syncBar();
        }

        // renderOverlay draws selection boxes, resize handles and issue dots. preview moves
        // the boxes of ids by delta (device px) or replaces one box by rect during a gesture.
        function renderOverlay(preview) {
            const scale = z();
            // The grid marks snap positions on the screen's background, under the widgets (over them its
            // lines would run through text). Cells finer than 16 screen px would hatch the preview, so
            // every second (fourth …) position is drawn then. It sits in the scaled screen: the cell is
            // in device px and a line is one screen px.
            const scr = refs.screen;
            scr.classList.toggle('has-grid', d.showGrid && !d.isSystem());
            let cell = d.snap || 8;
            while (cell * scale < 16) cell *= 2;
            scr.style.setProperty('--cc-grid', cell + 'px');
            scr.style.setProperty('--cc-hair', 1 / scale + 'px');
            const layer = refs.sel;
            layer.replaceChildren();
            refs.hover.hidden = true;
            if (d.isSystem()) { showFacts([]); return; }
            const p = d.project();
            const env = d.env();
            const screen = d.screen();
            if (screen) {
                M.walk({ screens: [screen] }, w => {
                    const issues = d.issuesFor(w);
                    if (!issues.length || !els.has(w.id)) return true;
                    const r = M.absRect(p, w.id, env);
                    const dot = document.createElement('div');
                    dot.className = 'cydc-issue-dot' + (issues.some(i => i.severity === 'error') ? ' is-error' : ' is-warning');
                    dot.style.left = px((r.x + r.w) * scale - 5);
                    dot.style.top = px(r.y * scale - 5);
                    layer.appendChild(dot);
                    return true;
                });
            }
            const single = d.selection.length === 1;
            const shown = [];
            d.selection.forEach(id => {
                const f = d.find(id);
                let r = M.absRect(p, id, env);
                if (!f || !r) return;
                if (preview && preview.ids && preview.ids.has(id)) r = G.translate(r, preview.delta.x, preview.delta.y);
                if (preview && preview.rect && preview.rect.id === id) r = preview.rect;
                shown.push({ widget: f.widget, rect: r });
                const box = document.createElement('div');
                box.className = 'cydc-sel' + (f.widget.locked ? ' is-locked' : '') + (els.has(id) ? '' : ' is-hidden');
                place(box, r, scale);
                if (single && !f.widget.locked && !d.readonly()) {
                    G.HANDLES.forEach(hd => {
                        const handle = document.createElement('div');
                        handle.className = 'cydc-handle cydc-handle-' + hd;
                        handle.dataset.ccHandle = hd;
                        box.appendChild(handle);
                    });
                }
                layer.appendChild(box);
            });
            showFacts(shown);
        }

        // The status strip: the selection (name, position and size; live during a gesture), else
        // the pointer position over the screen.
        let pointer = null;
        let selected = [];
        function showFacts(list) {
            selected = list;
            let parts = [];
            if (list.length === 1) {
                const { widget: w, rect: r } = list[0];
                parts = [String(w.name || d.label(w.type)), Math.round(r.x) + ', ' + Math.round(r.y), Math.round(r.w) + ' × ' + Math.round(r.h)];
            } else if (list.length > 1) {
                const b = G.bounds(list.map(s => s.rect));
                parts = [t.or('cyd_creator.designer.multi_title', '{count} widgets selected', { count: list.length }), Math.round(b.x) + ', ' + Math.round(b.y), Math.round(b.w) + ' × ' + Math.round(b.h)];
            } else if (pointer) parts = [pointer.x + ', ' + pointer.y];
            refs.facts.replaceChildren(...parts.map(text => dom(h('span', {}, text))));
        }
        // showPointer takes the pointer's device position over the screen, or null.
        function showPointer(p) {
            const size = d.screenSize();
            const next = p && !d.isSystem() && p.x >= 0 && p.y >= 0 && p.x < size.w && p.y < size.h ? p : null;
            if ((next && next.x + ',' + next.y) === (pointer && pointer.x + ',' + pointer.y)) return;
            pointer = next;
            if (!selected.length) showFacts(selected);
        }
        // showHover outlines the widget under the pointer (not the selected ones).
        function showHover(id) {
            const r = id && !d.selection.includes(id) && els.has(id) ? M.absRect(d.project(), id, d.env()) : null;
            showRect(refs.hover, r);
        }

        // setDisabled moves the focus to the canvas before a focused tool is disabled: the page would
        // get it, and the next Delete key would reach the desktop (it deletes a selected file icon).
        function setDisabled(b, off) {
            if (off && !b.disabled && document.activeElement === b) root.focus({ preventScroll: true });
            b.disabled = off;
        }
        function syncBar() {
            const n = d.selection.length;
            const ro = d.readonly() || d.isSystem();
            refs.zoom.textContent = z() + '×';
            refs.snap.value = String(d.snap);
            tools.get('grid').setAttribute('aria-pressed', String(d.showGrid));
            const selWidgets = d.selection.map(id => d.find(id)).filter(Boolean).map(f => f.widget);
            tools.get('lock').setAttribute('aria-pressed', String(selWidgets.length > 0 && selWidgets.every(w => !!w.locked)));
            tools.get('hide').setAttribute('aria-pressed', String(selWidgets.length > 0 && selWidgets.every(w => !!w.hidden)));
            setDisabled(tools.get('undo'), ro || !(d.store && typeof d.store.canUndo === 'function' && d.store.canUndo()));
            setDisabled(tools.get('redo'), ro || !(d.store && typeof d.store.canRedo === 'function' && d.store.canRedo()));
            refs.bar.dataset.ccSel = d.isSystem() || !n ? '0' : n === 1 ? '1' : 'many';
            refs.distribute.hidden = n < 3;
            if (!n || d.isSystem()) openMore(false);
            const need = { 'distribute-h': 3, 'distribute-v': 3 };
            tools.forEach((b, cmd) => {
                if (/^(align|distribute|z-|duplicate|lock|hide|delete)/.test(cmd)) setDisabled(b, ro || n < (need[cmd] || 1));
            });
            setDisabled(tools.get('zoom-out'), G.stepZoom(z(), -1) === z());
            setDisabled(tools.get('zoom-in'), G.stepZoom(z(), 1) === z());
        }
        // openMore shows or hides the fly-out of the groups a narrow bar has no room for.
        function openMore(on) {
            refs.bar.classList.toggle('is-more', !!on);
            refs.more.setAttribute('aria-expanded', on ? 'true' : 'false');
        }

        function fit(auto) {
            // Measured with its scrollbars: they come and go with the zoom, so the inner size would
            // change under the resize observer and call it again.
            const vp = refs.viewport;
            const w = vp.offsetWidth || vp.clientWidth;
            // Code mode hides the canvas (0×0): keep the zoom until it is shown again.
            if (!w) return;
            d.setZoom(fitZoom(d.screenSize(), w, vp.offsetHeight || vp.clientHeight), !!auto);
        }

        // ── gesture previews (called by interact) ──────────────────────────
        function previewMove(ids, delta) {
            ids.forEach(id => {
                const el = els.get(id);
                const f = d.find(id);
                if (el && f) { const b = boxOf(f.widget); el.style.left = px(b.x + delta.x); el.style.top = px(b.y + delta.y); }
            });
            renderOverlay({ ids: new Set(ids), delta });
        }
        function previewResize(id, abs) {
            const f = d.find(id);
            const el = els.get(id);
            const old = views.get(id);
            if (!f || !el || !old) return;
            const o = M.absOrigin(d.project(), id, d.env());
            const w = boxOf(Object.assign({}, f.widget, { x: abs.x - o.x, y: abs.y - o.y, w: abs.w, h: abs.h }));
            const spec = d.spec(w.type);
            place(el, w);
            const view = P.render.widget(spec, w, d.theme(), d.inst.assetUrl, renderOpts(w));
            el.replaceChild(view, old);
            views.set(id, view);
            const slot = slots.get(id);
            if (slot) place(slot, M.contentBox(w, spec));
            renderOverlay({ rect: Object.assign({ id }, abs) });
        }
        function showGuides(guides) {
            const scale = z();
            refs.guides.replaceChildren();
            (guides && guides.x || []).forEach(x => { const g = document.createElement('div'); g.className = 'cydc-guide cydc-guide-v'; g.style.left = px(x * scale); refs.guides.appendChild(g); });
            (guides && guides.y || []).forEach(y => { const g = document.createElement('div'); g.className = 'cydc-guide cydc-guide-h'; g.style.top = px(y * scale); refs.guides.appendChild(g); });
        }
        function showRect(el, r) { el.hidden = !r; if (r) place(el, r, z()); }
        function showHud(text, anchor) {
            if (!text) { refs.hud.hidden = true; refs.hud.textContent = ''; return; }
            const scale = z();
            refs.hud.hidden = false;
            refs.hud.textContent = String(text);
            if (anchor) {
                const top = anchor.y * scale < 28 ? Math.round((anchor.y + anchor.h) * scale) + 6 : Math.max(4, Math.round(anchor.y * scale) - 24);
                refs.hud.style.left = px(Math.max(4, Math.round(anchor.x * scale)));
                refs.hud.style.top = px(top);
            }
        }

        function flash(ids) {
            ids.forEach(id => {
                flashing.add(id);
                const el = els.get(id);
                if (!el) return;
                el.classList.remove('cydc-flash');
                void el.offsetWidth; // restarts the animation
                el.classList.add('cydc-flash');
            });
            if (!flashing.size) return;
            later('flash', () => {
                flashing.forEach(id => { const el = els.get(id); if (el) el.classList.remove('cydc-flash'); });
                flashing.clear();
            }, FLASH_MS);
        }
        function changedIds(before, after) {
            const index = project => { const m = new Map(); if (project) M.walk(project, w => { const copy = Object.assign({}, w); delete copy.children; m.set(w.id, JSON.stringify(copy)); }); return m; };
            const a = index(before);
            const out = [];
            index(after).forEach((json, id) => { if (a.get(id) !== json) out.push(id); });
            return out;
        }

        // ── live region ─────────────────────────────────────────────────────
        function speak(text) {
            refs.live.textContent = '';
            later('speak', () => { refs.live.textContent = text; }, 30);
        }
        // announce speaks a command's message; it replaces a pending selection message.
        function announce(text) { cancel('selection'); speak(text); }
        // Selection changes are spoken once the selection settles (clicks, box select, keys).
        let spoken = '';
        function selectionText() {
            const ids = d.selection;
            if (!ids.length) return t.or('cyd_creator.designer.selection_none', 'Selection cleared');
            if (ids.length > 1) return t.or('cyd_creator.designer.selection_many', '{count} widgets selected', { count: ids.length });
            const f = d.find(ids[0]);
            const name = f ? (f.widget.name || d.label(f.widget.type)) : '';
            return t.or('cyd_creator.designer.selection_one', '{name} selected', { name });
        }
        function selectionChanged() {
            const key = d.selection.join(' ');
            if (key === spoken) return;
            spoken = key;
            later('selection', () => speak(selectionText()), SELECTION_SPEAK_MS);
        }

        // ── wiring ──────────────────────────────────────────────────────────
        function onTool(event) {
            const b = event.target.closest('button[data-cc-cmd]');
            if (!b || b.disabled) return;
            const cmd = b.dataset.ccCmd;
            const c = d.commands;
            if (cmd === 'bar-more') { openMore(!refs.bar.classList.contains('is-more')); return; }
            if (cmd === 'undo') c.undo();
            else if (cmd === 'redo') c.redo();
            else if (cmd === 'zoom-in') d.setZoom(G.stepZoom(z(), 1));
            else if (cmd === 'zoom-out') d.setZoom(G.stepZoom(z(), -1));
            else if (cmd === 'zoom-fit') fit(true);
            else if (cmd === 'grid') d.setGrid(!d.showGrid);
            else if (cmd.startsWith('align-')) c.align(cmd.slice(6));
            else if (cmd === 'distribute-h') c.distribute('h');
            else if (cmd === 'distribute-v') c.distribute('v');
            else if (cmd.startsWith('z-')) c.zorder(cmd.slice(2));
            else if (cmd === 'duplicate') c.duplicate();
            else if (cmd === 'lock') c.toggle('locked');
            else if (cmd === 'hide') c.toggle('hidden');
            else if (cmd === 'delete') c.remove();
        }
        bag.on(refs.bar, 'click', onTool);
        bag.on(refs.status, 'click', onTool);
        bag.on(refs.bar, 'keydown', event => {
            if (event.key !== 'Escape' || !refs.bar.classList.contains('is-more')) return;
            event.preventDefault();
            event.stopPropagation();
            openMore(false);
            refs.more.focus();
        });
        bag.on(refs.viewport, 'pointerdown', () => openMore(false));
        bag.on(refs.snap, 'change', () => d.setSnap(Number(refs.snap.value)));
        bag.add(d.bus.on('project', info => {
            // A change that switched the screen was rendered by the 'screen' event before it.
            if (!(info && info.screenChanged)) render();
            if (info && info.origin === 'remote') flash(changedIds(info.before, d.project()));
        }));
        bag.add(d.bus.on('selection', () => { renderOverlay(); syncBar(); selectionChanged(); }));
        bag.add(d.bus.on('screen', () => { render(); refs.viewport.scrollTop = 0; }));
        bag.add(d.bus.on('view', render));
        bag.add(d.bus.on('issues', render));
        bag.add(d.bus.on('lock', render));
        if (typeof ResizeObserver === 'function') {
            const ro = new ResizeObserver(() => { if (d.zoomAuto) fit(true); });
            ro.observe(refs.viewport, { box: 'border-box' });
            bag.add(() => ro.disconnect());
        }
        render();
        later('fit', () => { if (d.zoomAuto) fit(true); }, 0);

        return {
            root, viewport: refs.viewport, host: refs.host, screenEl: refs.screen, overlay: refs.overlay,
            render, renderOverlay, fit, widgetEl, previewMove, previewResize, showGuides, flash, announce, showHud, showPointer, showHover,
            showMarquee: r => showRect(refs.marquee, r),
            showDrop: r => showRect(refs.drop, r),
            hostRect: () => refs.host.getBoundingClientRect(),
            clientToWorld: (x, y) => G.toWorld({ x, y }, refs.host.getBoundingClientRect(), z()),
            scrollTo(id) { const el = els.get(id); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); },
            dispose() { bag.dispose(); els.clear(); views.clear(); slots.clear(); flashing.clear(); root.remove(); }
        };
    }

    P.designerCanvas = { mount, fitZoom, BEZEL, BEZEL_SIDE, PAD, LABEL_H };
})();

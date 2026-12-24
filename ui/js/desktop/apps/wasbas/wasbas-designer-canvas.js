// The drawing surface of the form designer: windows, the view, the screen-space overlay, the action bar, menus and
// in-place text. Pointer input lives in wasbas-designer-gestures.js.
// Only core changes the model; this part shows it and turns gestures into core calls.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;

    const STEPS = [0.2, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4];
    const HANDLES = { nw: [0, 0], n: [50, 0], ne: [100, 0], e: [100, 50], se: [100, 100], s: [50, 100], sw: [0, 100], w: [0, 50] };
    const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
    const rectOf = c => ({ x: c.x, y: c.y, w: c.w, h: c.h });
    const px = n => Math.round(n * 100) / 100 + 'px';
    const box = r => 'left:' + px(r.x) + ';top:' + px(r.y) + ';width:' + px(r.w) + ';height:' + px(r.h);
    const node = (tag, className, html) => {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (html != null) el.innerHTML = html;
        return el;
    };

    // Small pictures of the four starting programs.
    const shot = body => '<svg viewBox="0 0 64 40" aria-hidden="true"><rect class="w" x="1" y="1" width="62" height="38" rx="4"/>' +
        '<path class="m" d="M1 8h62"/>' + body + '</svg>';
    const field = y => '<rect class="m" x="12" y="' + y + '" width="40" height="6" rx="1.5"/>';
    const CARDS = [
        ['login', 'tpl.login', shot(field(13) + field(22) + '<rect class="a" x="34" y="31" width="18" height="5" rx="2"/>')],
        ['calc', 'tpl.calc', shot(field(11) + [20, 26, 32].map(y => [12, 23, 34].map(x => '<rect class="f" x="' + x +
            '" y="' + y + '" width="8" height="4" rx="1"/>').join('') + '<rect class="a" x="45" y="' + y +
            '" width="7" height="4" rx="1"/>').join(''))],
        ['settings', 'tpl.settings', shot(field(13) + '<path class="m" d="M12 25h40"/><circle class="a" cx="38" cy="25" r="3"/>' +
            '<rect class="f" x="12" y="30" width="5" height="5" rx="1"/><rect class="a" x="40" y="31" width="12" height="5" rx="2"/>')],
        ['orbit', 'demo', shot('<path class="k" d="M32 13l11 6v11l-11 6-11-6V19z"/><path class="m" d="M21 19l11 6 11-6M32 25v11"/>')]
    ];

    function createDesignerCanvas(core, stage) {
        const { F, S, C, G } = core;
        const word = (key, vars) => core.word(key, vars);
        const keys = combo => core.keys ? core.keys(combo) : combo;
        const esc = value => core.esc(value);

        const work = node('div', 'wb-fd-work');
        Object.assign(work, { tabIndex: 0 });
        work.dataset.fd = 'work';
        work.setAttribute('role', 'application');
        work.setAttribute('aria-label', word('surface'));
        const world = node('div', 'wb-fd-world');
        const over = node('div', 'wb-fd-over');
        const marks = node('div', 'wb-fd-marks');
        const float = node('div', 'wb-fd-float');
        float.setAttribute('role', 'toolbar');
        float.hidden = true;
        const hover = node('i', 'wb-fd-hover');
        hover.hidden = true;
        work.append(world);
        over.append(hover, marks, float);
        const foot = stage.querySelector('.wb-fd-foot');
        stage.insertBefore(work, foot);
        stage.insertBefore(over, foot);
        const tray = stage.querySelector('[data-fd="tray"]');
        tray.setAttribute('aria-label', word('components'));

        const windows = new Map();   // form name -> { node, title, client, items, start, sig }
        let view = { x: 0, y: 0, zoom: 1 };
        let auto = true;             // the view follows the active window until the user pans or zooms
        let placed = false;
        let shownForm = '';
        let edit = null;             // in-place text
        let tabs = null;             // tab order session
        let dead = false;
        let pointer = null;          // where a resting mouse or pen is, for the hover outline

        /* ---------- model helpers ---------- */

        const visual = c => !!c && !!F.kinds[c.kind] && c.kind !== 'Form';
        const children = () => core.model ? core.children(core.form).filter(visual) : [];
        const chosen = () => {
            const own = children();
            return core.selection.filter(c => own.includes(c));
        };
        const isFrame = list => (r, i) => list[i].kind === 'Frame';
        const themeOf = f => f.props.Theme || 'VB6';
        const indexOf = c => core.model.controls.indexOf(c);

        function props(c, w = c.w, h = c.h) {
            const p = { kind: c.kind, name: c.name, caption: c.caption, left: 0, top: 0, width: w, height: h };
            for (const [k, v] of Object.entries(c.props)) p[k.toLowerCase()] = v;
            return p;
        }
        function widget(c, theme = themeOf(core.form)) {
            const el = F.widget(props(c), true, null, null, theme);
            el.inert = true;
            return el;
        }
        function position(el, r) {
            Object.assign(el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
        }

        /* ---------- coordinates ---------- */

        // Borders and title height differ per skin, so the client offset is read from the page.
        function metrics(f) {
            const win = windows.get(f.name);
            if (!win) return { w: 0, h: 0, off: { x: 0, y: 0 } };
            return {
                w: win.node.offsetWidth, h: win.node.offsetHeight,
                off: { x: win.client.offsetLeft + win.node.clientLeft, y: win.client.offsetTop + win.node.clientTop }
            };
        }
        const size = () => ({ w: work.clientWidth, h: work.clientHeight });
        // The part of the surface that no panel lies over; in a narrow window the panels float above it.
        function room() {
            const area = size(), side = core.host.dataset.panel;
            const panel = side && core.host.querySelector(side === 'left' ? '.wb-fd-tools' : '.wb-fd-props');
            let covered = panel && getComputedStyle(panel).position === 'absolute' ? panel.offsetWidth : 0;
            // A sliver is no place to show a window, so a nearly covered surface is used as a whole.
            const crowded = covered > 0 && area.w - covered < 160;
            if (crowded) covered = 0;
            return { x: side === 'left' ? covered : 0, w: area.w - covered, h: area.h, crowded };
        }
        // The line at the bottom (hints, messages, tray) keeps to the same free part; a sliver has no room for text.
        function placeFoot() {
            const area = room();
            foot.style.left = px(area.x);
            foot.style.right = px(Math.max(0, size().w - area.x - area.w));
            foot.classList.toggle('wb-fd-crowded', area.crowded);
            // Stacked by the tray's own width, summed from its buttons so that the class cannot change the measure.
            const wide = [...tray.children].reduce((sum, button) => sum + button.offsetWidth + 6, 6);
            foot.classList.toggle('wb-fd-stacked', !tray.hidden && wide + 8 + 300 > foot.clientWidth - 20);
        }
        // Kept free below a fitted window: with a tray 8 px above it and, when stacked, one hint row under it. It never
        // depends on the hint's text, which changes all the time. fitView adds the pad on top of this itself.
        function footSpace(pad) {
            placeFoot();
            if (tray.hidden) return 40;
            const hintRow = foot.matches('.wb-fd-stacked:not(.wb-fd-crowded)') ? 38 : 0;
            return tray.offsetHeight + 10 + hintRow + 9 - pad;   // 1 px for fitView's rounding
        }
        const local = (clientX, clientY) => {
            const r = work.getBoundingClientRect();
            return { x: clientX - r.left, y: clientY - r.top };
        };
        function windowRect(f) {
            const m = metrics(f), z = view.zoom;
            return { x: view.x + f.x * z, y: view.y + f.y * z, w: m.w * z, h: m.h * z };
        }
        function screenRect(f, r, m = metrics(f)) {
            const z = view.zoom;
            return { x: view.x + (f.x + m.off.x + r.x) * z, y: view.y + (f.y + m.off.y + r.y) * z, w: r.w * z, h: r.h * z };
        }
        function modelPoint(f, clientX, clientY) {
            const p = local(clientX, clientY), m = metrics(f);
            return { x: (p.x - view.x) / view.zoom - f.x - m.off.x, y: (p.y - view.y) / view.zoom - f.y - m.off.y };
        }

        /* ---------- view ---------- */

        function viewChanged() {
            world.style.transform = 'translate(' + px(view.x) + ',' + px(view.y) + ') scale(' + view.zoom + ')';
            overlay();
            if (edit) placeEdit();
        }
        function doFit() {
            const area = room();
            if (!core.model || !area.w || !area.h) return;
            const f = core.form, m = metrics(f);
            if (!m.w) return;
            const pad = clamp(Math.round(Math.min(area.w, area.h) * 0.07), 12, 48);
            view = G.fitView({ x: f.x, y: f.y, w: m.w, h: m.h }, area, { pad, bottom: footSpace(pad) });
            view.x += area.x;
            placed = true;
            viewChanged();
        }
        function fit() {
            auto = true;
            doFit();
        }
        function zoomTo(value, point) {
            const area = room();
            auto = false;
            view = G.zoomAt(view, point || { x: area.x + area.w / 2, y: area.h / 2 }, value);
            viewChanged();
        }
        function zoomBy(direction) {
            const z = view.zoom;
            const next = direction > 0 ? STEPS.find(s => s > z + 0.005) : [...STEPS].reverse().find(s => s < z - 0.005);
            if (next) zoomTo(next);
        }
        function pan(dx, dy) {
            auto = false;
            view = { x: view.x + dx, y: view.y + dy, zoom: view.zoom };
            viewChanged();
        }
        function bringIntoView(r = windowRect(core.form)) {
            const area = room(), right = area.x + area.w;
            if (!area.w || (r.x >= area.x && r.y >= 0 && r.x + r.w <= right && r.y + r.h <= area.h)) return;
            if (auto) return doFit();
            const shift = (pos, length, from, span) => length + 24 > span ? from + (span - length) / 2 - pos :
                clamp(pos, from + 12, from + span - length - 12) - pos;
            view = { x: view.x + shift(r.x, r.w, area.x, area.w), y: view.y + shift(r.y, r.h, 0, area.h), zoom: view.zoom };
            viewChanged();
        }

        /* ---------- windows and elements ---------- */

        function makeWindow() {
            const el = node('div', 'wbf-window wb-fd-inactive',
                '<div class="wbf-title"><strong></strong><button type="button" disabled>×</button></div><div class="wbf-client"></div>');
            return { node: el, title: el.querySelector('strong'), client: el.lastElementChild, items: new Map(), sig: '', theme: '' };
        }
        // Updates in place; widgets are only rebuilt when what they show has changed.
        function syncWindow(win, f, active, moving) {
            const theme = themeOf(f);
            if (win.theme !== theme) {
                win.theme = theme;
                F.applyTheme(null, theme, win.node);
            }
            win.node.dataset.form = f.name;
            win.node.classList.toggle('wb-fd-inactive', !active);
            win.node.style.left = f.x + 'px';
            win.node.style.top = f.y + 'px';
            if (active) win.client.dataset.fd = 'sheet';
            else delete win.client.dataset.fd;
            win.client.dataset.snap = String(core.snap);
            if (win.title.textContent !== f.caption) win.title.textContent = f.caption;
            F.titleIcon(win.node, f.props.Icon);
            const sig = JSON.stringify([f.props, f.w, f.h]);
            if (win.sig !== sig) {
                win.sig = sig;
                F.style(win.client, props(f));
            }
            const own = core.children(f).filter(visual);
            const keep = new Set(own.map(c => c.name));
            for (const [name, item] of win.items) {
                if (keep.has(name)) continue;
                item.wrap.remove();
                win.items.delete(name);
            }
            let next = win.client.firstElementChild;
            for (const c of own) {
                let item = win.items.get(c.name);
                if (!item) {
                    item = { wrap: node('div', 'wb-fd-item'), sig: '' };
                    item.wrap.dataset.name = c.name;
                    win.items.set(c.name, item);
                }
                const wrap = item.wrap;
                wrap.dataset.index = indexOf(c);
                position(wrap, c);
                // A chart is a bitmap, so it needs a new drawing for a new size.
                const shape = JSON.stringify([c.kind, c.caption, c.props, c.kind === 'Chart' ? [c.w, c.h] : 0]);
                if (!wrap.firstChild || (item.sig !== shape && !moving)) {
                    item.sig = shape;
                    wrap.replaceChildren(widget(c, theme));
                } else {
                    wrap.firstChild.style.width = c.w + 'px';
                    wrap.firstChild.style.height = c.h + 'px';
                }
                if (wrap === next) next = next.nextElementSibling;
                else win.client.insertBefore(wrap, next);
            }
        }
        function sync() {
            const forms = core.forms();
            const names = new Set(forms.map(f => f.name));
            for (const [name, win] of windows) {
                if (names.has(name)) continue;
                win.node.remove();
                windows.delete(name);
            }
            const moving = !!input.drag()?.gesture;
            for (const f of forms) {
                let win = windows.get(f.name);
                if (!win) {
                    win = makeWindow();
                    windows.set(f.name, win);
                    world.append(win.node);
                }
                const active = f === core.form;
                syncWindow(win, f, active, moving);
                if (active && work.dataset.wbfTheme !== themeOf(f)) F.applyTheme(work, themeOf(f), win.node);
            }
        }

        /* ---------- empty program ---------- */

        function untouched() {
            const m = core.model;
            if (m.controls.length !== 1 || m.before.trim() || m.after.trim()) return false;
            const blank = S.make('Form', 1, 0, 0);
            if (core.form.props.Theme) blank.props.Theme = core.form.props.Theme;
            return JSON.stringify(core.form) === JSON.stringify(blank);
        }
        let start = null;
        function syncStart() {
            if (!untouched()) {
                start?.remove();
                start = null;
                return;
            }
            if (!start) {
                start = node('div', 'wb-fd-start', '<h4>' + esc(word('tpl.heading')) + '</h4><div>' +
                    CARDS.map(([id, label, picture]) => '<button type="button" data-template="' + id + '"' +
                        (id === 'orbit' ? ' data-fd="demo"' : '') + '>' + picture + '<span>' + esc(word(label)) +
                        '</span></button>').join('') + '</div>');
            }
            const client = windows.get(core.form.name).client;
            if (start.parentNode !== client) client.append(start);
        }

        /* ---------- tray ---------- */

        let trayKey = null;
        function syncTray() {
            const list = core.components();
            const key = list.map(c => c.kind + ':' + c.name).join('|');
            if (key !== trayKey) {
                trayKey = key;
                tray.replaceChildren(...list.map(c => {
                    const button = node('button', '', C.art(c.kind) + '<span>' + esc(c.name) + '</span>');
                    button.type = 'button';
                    button.dataset.name = c.name;
                    button.title = core.name(c.kind);
                    return button;
                }));
            }
            tray.hidden = !list.length;
            list.forEach((c, i) => tray.children[i].setAttribute('aria-pressed', String(core.selection.includes(c))));
        }
        const component = target => {
            const name = target.closest('button[data-name]')?.dataset.name;
            return name && core.components().find(c => c.name === name);
        };
        function toggled(c) {
            const list = core.selection;
            return list.includes(c) ? list.filter(o => o !== c) : [...list, c];
        }

        /* ---------- overlay ---------- */

        function handles(rect, sizes) {
            // Tiny boxes drop the handles that would cover their middle, so that they can still be grabbed.
            return sizes.filter(s => !((s === 'w' || s === 'e') && rect.h < 18) && !((s === 'n' || s === 's') && rect.w < 18))
                .map(s => '<i data-size="' + s + '" style="left:' + HANDLES[s][0] + '%;top:' + HANDLES[s][1] + '%"></i>').join('');
        }
        const badge = (rect, text) => '<span class="wb-fd-badge" style="left:' + px(rect.x + rect.w / 2) + ';top:' +
            px(rect.y + rect.h + 10) + '">' + text + '</span>';
        function guideMarks(f, m, guides = [], gaps = []) {
            const z = view.zoom, ox = view.x + (f.x + m.off.x) * z, oy = view.y + (f.y + m.off.y) * z;
            let html = '';
            for (const g of guides) {
                const upright = g.axis === 'x';
                const r = upright ? { x: ox + g.at * z, y: oy + g.from * z, w: 1, h: (g.to - g.from) * z } :
                    { x: ox + g.from * z, y: oy + g.at * z, w: (g.to - g.from) * z, h: 1 };
                html += '<i class="wb-fd-guide" style="' + box(r) + '"></i>';
            }
            for (const g of gaps) {
                const sideways = g.axis === 'x';
                const r = sideways ? { x: ox + g.from * z, y: oy + g.at * z, w: (g.to - g.from) * z, h: 1 } :
                    { x: ox + g.at * z, y: oy + g.from * z, w: 1, h: (g.to - g.from) * z };
                html += '<i class="wb-fd-guide wb-fd-gapline" style="' + box(r) + '"><b>' + g.size + '</b></i>';
            }
            return html;
        }
        // The rectangles the outline follows: the ghosts while a copy is dragged.
        function outlined() {
            const drag = input.drag();
            if (drag?.ghosts) return drag.ghosts.filter(g => g.picked).map(g => g.rect);
            return chosen().map(rectOf);
        }
        // Tab visits positive indexes first, then the others as they stand in the program; -1 is left out.
        function tabOrder() {
            const list = children().filter(c => C.focusable(c.kind));
            const index = c => Number(c.props.TabIndex);
            const numbered = list.filter(c => index(c) > 0).sort((a, b) => index(a) - index(b));
            const rest = list.filter(c => !(index(c) > 0) && index(c) !== -1);
            return { list, numbered, order: [...numbered, ...rest] };
        }
        // A rounded skin gets a rounded frame, a square one keeps the slight default.
        function corners(win) {
            const s = getComputedStyle(win.node);
            return ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(corner => {
                const radius = parseFloat(s['border' + corner + 'Radius']) || 0;
                return px(radius ? radius * view.zoom + 3 : 2);
            }).join(' ');
        }
        function hovered() {
            const under = document.elementFromPoint(pointer.x, pointer.y);
            if (!under || !work.contains(under) || !under.closest('.wbf-client') || under.closest('.wb-fd-start')) return null;
            const name = under.closest('.wbf-window')?.dataset.form;
            const f = core.forms().find(o => o.name === name);
            if (!f) return null;
            const list = core.children(f).filter(visual), at = modelPoint(f, pointer.x, pointer.y);
            const c = list[G.hit(list, at.x, at.y, isFrame(list))];
            if (!c || core.selection.includes(c) || core.mode === 'order' && !C.focusable(c.kind)) return null;
            return screenRect(f, c);
        }
        // Its own node: following the pointer must not rewrite the marks, let alone the widgets.
        function drawHover() {
            const quiet = !pointer || !core.model || edit || input.drag() || input.palette() ||
                work.classList.contains('wb-fd-space');
            const r = quiet ? null : hovered();
            hover.hidden = !r;
            if (r) hover.style.cssText = box(r);
        }
        function overlay() {
            placeFoot();
            drawMarks();
            drawHover();
        }
        function drawMarks() {
            const drag = input.drag(), palette = input.palette();
            if (!core.model || !windows.has(core.form.name) || !work.clientWidth) {
                marks.innerHTML = '';
                float.hidden = true;
                return;
            }
            const f = core.form, m = metrics(f);
            let html = '';
            if (core.mode === 'order') {
                const { list, numbered, order } = tabOrder();
                for (const c of list) {
                    const r = screenRect(f, c, m), place = order.indexOf(c) + 1;
                    html += '<div class="wb-fd-orderbox" style="' + box(r) + '"></div><span class="wb-fd-order' +
                        (numbered.includes(c) ? '' : ' none') + '" style="left:' + px(r.x) + ';top:' + px(r.y) + '">' +
                        (place || '–') + '</span>';
                }
                marks.innerHTML = html;
                float.hidden = true;
                return;
            }
            const rects = outlined().map(r => screenRect(f, r, m));
            const busy = !!(drag?.moved || palette?.moved);
            if (drag?.type === 'marquee' && drag.moved) {
                const b = drag.box;
                html += drag.picked.map(c => '<div class="wb-fd-hit" style="' + box(screenRect(f, c, m)) + '"></div>').join('');
                html += '<div class="wb-fd-marquee" style="' + box(screenRect(f, {
                    x: Math.min(b.x, b.x + b.w), y: Math.min(b.y, b.y + b.h), w: Math.abs(b.w), h: Math.abs(b.h)
                }, m)) + '"></div>';
            } else if (edit) {
                // The input has its own frame.
            } else if (rects.length === 1) {
                html += '<div class="wb-fd-sel" style="' + box(rects[0]) + '">' + handles(rects[0], Object.keys(HANDLES)) + '</div>';
            } else if (rects.length > 1) {
                const g = G.bbox(rects);
                const outer = { x: g.x - 5, y: g.y - 5, w: g.w + 10, h: g.h + 10 };
                html += rects.map(r => '<div class="wb-fd-sel multi" style="' + box(r) + '"></div>').join('');
                html += '<div class="wb-fd-group" style="' + box(outer) + '">' + handles(outer, Object.keys(HANDLES)) + '</div>';
            } else if (!core.selection.length) {
                const r = windowRect(f);
                const outer = { x: r.x - 3, y: r.y - 3, w: r.w + 6, h: r.h + 6 };
                html += '<div class="wb-fd-sel wb-fd-window" style="' + box(outer) + ';border-radius:' +
                    corners(windows.get(f.name)) + '">' + handles(outer, ['e', 's', 'se']) + '</div>';
            }
            if (drag?.moved) {
                html += guideMarks(f, m, drag.guides, drag.gaps);
                if (drag.type === 'move' && rects.length) {
                    const at = drag.ghosts ? G.bbox(drag.ghosts.map(g => g.rect)) : G.bbox(drag.idx.map(i => rectOf(core.model.controls[i])));
                    html += badge(G.bbox(rects), at.x + ', ' + at.y);
                } else if (drag.type === 'window') html += badge(windowRect(f), f.x + ', ' + f.y);
                else if (drag.type === 'resize') {
                    const list = drag.win ? [f] : drag.idx.map(i => core.model.controls[i]);
                    const b = G.bbox(list.map(rectOf));
                    html += badge(drag.win ? windowRect(f) : G.bbox(rects), b.w + ' × ' + b.h);
                }
            }
            if (palette?.target) html += guideMarks(palette.target.form, metrics(palette.target.form), palette.target.guides, palette.target.gaps);
            marks.innerHTML = html;
            actionBar(busy ? [] : rects);
        }

        /* ---------- action bar ---------- */

        let floatKey = '';
        const tool = (command, icon, label, shortcut, extra = '') => {
            const title = esc(label + (shortcut ? '  (' + keys(shortcut) + ')' : ''));
            return '<button type="button" class="wb-fd-ib" data-run="' + command + '" title="' + title + '" aria-label="' +
                esc(label) + '"' + (core.can(command) || command === 'more' ? '' : ' disabled') + extra + '>' + C.icon(icon) + '</button>';
        };
        const textLabel = c => C.listed(c.kind) ? 'editItems' : 'editText';
        const textual = c => C.captioned(c.kind) || C.listed(c.kind);
        const eventTitle = c => {
            const event = F.kinds[c.kind].event;
            const name = core.handler(c, event)?.name || c.name + '_' + event;
            return core.eventName(event) + ' · ' + name + '  (' + keys('Enter') + ')';
        };
        const GAP = '<span class="wb-fd-gap"></span>';
        function barHtml(list) {
            const more = tool('more', 'more', word('more'));
            const tail = tool('duplicate', 'copy', word('copy'), 'Ctrl+D') +
                tool('remove', 'trash', word('remove'), 'Delete', list.length === 1 ? ' data-fd="remove"' : '') + more;
            if (list.length === 1) {
                const c = list[0];
                return '<button type="button" class="wb-fd-go" data-run="code" data-fd="edit" title="' + esc(eventTitle(c)) + '">' +
                    C.icon('bolt') + '<span>' + esc(word('code')) + '</span></button>' +
                    (textual(c) ? tool('editText', 'text', word(textLabel(c)), 'F2') : '') + tail;
            }
            const plain = (command, icon) => tool(command, icon, word(command));
            return plain('alignLeft', 'al') + plain('alignCenter', 'ac') + plain('alignRight', 'ar') + GAP +
                plain('alignTop', 'at') + plain('alignMiddle', 'am') + plain('alignBottom', 'ab') + GAP +
                plain('spreadH', 'dh') + plain('spreadV', 'dv') + plain('sameWidth', 'sameW') + plain('sameHeight', 'sameH') + GAP + tail;
        }
        function actionBar(rects) {
            const list = chosen();
            if (!rects.length || !list.length || edit || input.drag()?.moved || input.palette()?.moved) {
                float.hidden = true;
                return;
            }
            const html = barHtml(list);
            if (html !== floatKey) {
                floatKey = html;
                float.innerHTML = html;
            }
            float.hidden = false;
            const area = room(), f = core.form, m = metrics(f);
            float.style.maxWidth = px(area.w - 16);
            // Placed within the free part, then moved back to surface coordinates.
            const free = r => ({ ...r, x: r.x - area.x });
            const win = windowRect(f);
            const at = G.placeBar({
                sel: free(G.bbox(rects)), bar: { w: float.offsetWidth, h: float.offsetHeight },
                view: { w: area.w, h: area.h - 40 }, win: free(win),
                // The title stays free where possible: it is what moves the window.
                others: [{ ...win, h: m.off.y * view.zoom }, ...children().filter(c => c.kind !== 'Frame' && !list.includes(c))
                    .map(c => screenRect(f, c, m))].map(free)
            });
            float.style.left = at.left + area.x + 'px';
            float.style.top = at.top + 'px';
        }

        /* ---------- context menu ---------- */

        const item = (command, icon, label, shortcut, action) => ({
            icon, label: label || word(command), shortcut: shortcut ? keys(shortcut) : '',
            disabled: !core.can(command), action: action || (() => core.run(command))
        });
        const SEP = { separator: true };
        function menuItems(empty, point) {
            const paste = item('clipPaste', 'clipboard', '', 'Ctrl+V', () => core.run('clipPaste', point));
            if (empty) {
                return [
                    item('code', 'terminal', word('code'), 'Enter'), SEP, paste, item('selectAll', 'check-square', '', 'Ctrl+A'),
                    item('fitContent', 'crop'), item('addWindow', 'file-plus', word('addWindow')),
                    item('removeWindow', 'x', word('removeWindow'))
                ];
            }
            const list = core.selection, one = list.length === 1 ? list[0] : null;
            const shown = chosen();
            const items = [];
            if (one) {
                items.push(item('code', 'terminal', word('code'), 'Enter'));
                if (visual(one) && textual(one)) items.push(item('editText', 'edit', word(textLabel(one)), 'F2'));
                items.push(SEP);
            }
            items.push(item('clipCut', 'scissors', '', 'Ctrl+X'), item('clipCopy', 'copy', '', 'Ctrl+C'), paste,
                item('duplicate', 'repeat', word('copy'), 'Ctrl+D'));
            if (shown.length) {
                items.push(SEP, item('front', 'arrow-up', '', 'PageUp'), item('back', 'arrow-down', '', 'PageDown'));
                if (shown.length > 1) {
                    const sub = (command, icon) => item(command, icon);
                    items.push({ icon: 'sliders', label: word('prop.Align'), items: [
                        sub('alignLeft', 'chevron-left'), sub('alignCenter', 'columns'), sub('alignRight', 'chevron-right'), SEP,
                        sub('alignTop', 'chevron-up'), sub('alignMiddle', 'list'), sub('alignBottom', 'chevron-down'), SEP,
                        sub('spreadH', 'grid'), sub('spreadV', 'menu'), sub('sameWidth', 'flip'), sub('sameHeight', 'sort')
                    ] });
                }
                if (shown.some(c => c.kind === 'Frame')) items.push(item('dissolve', 'external'));
            }
            items.push(SEP, item('remove', 'trash', word('remove'), 'Delete'));
            return items;
        }
        function onContextMenu(e) {
            if (e.target.closest('input, textarea') && !e.target.closest('.wbf-window')) return;
            e.preventDefault();
            e.stopPropagation();
            if (!core.model || input.drag() || input.palette() || e.target.closest('.wb-fd-float')) return;
            flush();
            focus();
            let empty = false, point;
            const c = component(e.target);
            const winNode = e.target.closest('.wbf-window');
            if (c) {
                if (!core.selection.includes(c)) core.select([c]);
            } else if (e.target.closest('[data-size], .wb-fd-group, .wb-fd-sel')) {
                empty = !core.selection.length;
            } else {
                const f = winNode && core.forms().find(o => o.name === winNode.dataset.form) || core.form;
                const p = modelPoint(f, e.clientX, e.clientY);
                point = { x: Math.round(p.x), y: Math.round(p.y) };
                const list = core.children(f).filter(visual);
                const i = winNode && !e.target.closest('.wbf-title') ? G.hit(list, p.x, p.y, isFrame(list)) : -1;
                if (i < 0) {
                    core.select([], { form: f });
                    empty = true;
                } else if (!core.selection.includes(list[i])) core.select([list[i]]);
            }
            let { clientX, clientY } = e;
            // The menu key reports no pointer position.
            if (!clientX && !clientY) {
                const r = (marks.firstElementChild || work).getBoundingClientRect();
                clientX = r.left + r.width / 2;
                clientY = r.top + r.height / 2;
            }
            core.menu(clientX, clientY, menuItems(empty, point));
        }

        /* ---------- in-place text ---------- */

        function textTarget(c) {
            const win = windows.get(core.form.name);
            if (c.kind === 'Form') return win && win.title;
            const el = win?.items.get(c.name)?.wrap.firstChild;
            if (!el) return null;
            if (c.kind === 'CheckBox' || c.kind === 'OptionButton') return el.querySelector('span');
            if (c.kind === 'Frame') return el.querySelector('legend');
            return el;
        }
        const WRAPS = ['Label', 'TextArea', 'RichTextBox'];
        function placeEdit() {
            const c = core.model?.controls[edit.index];
            const target = c && textTarget(c);
            if (!target) return;
            if (edit.target !== target) {
                // Read the look before the control's own text is hidden behind the input.
                const s = getComputedStyle(target);
                edit.look = {
                    font: s.fontFamily, size: parseFloat(s.fontSize), weight: s.fontWeight, style: s.fontStyle, color: s.color,
                    spacing: s.letterSpacing, line: parseFloat(s.lineHeight) / parseFloat(s.fontSize) || 'normal', align: c.kind === 'CommandButton' && !c.props.Align ? 'center' : s.textAlign,
                    pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat)
                };
                edit.target = target;
                // The selection swaps the control's own text color with black or white, readable on any accent.
                const parts = (s.color.match(/[\d.]+/g) || []).map(Number);
                const scale = s.color.startsWith('rgb') ? 255 : s.color.startsWith('color(srgb') ? 1 : 0;
                if (scale) {
                    const light = (0.299 * parts[0] + 0.587 * parts[1] + 0.114 * parts[2]) / scale > 0.55;
                    edit.input.style.setProperty('--fd-sel-bg', s.color);
                    edit.input.style.setProperty('--fd-sel-fg', light ? '#000' : '#fff');
                }
                target.style.color = 'transparent';
                target.style.caretColor = 'transparent';
                target.style.textShadow = 'none';
            }
            const z = view.zoom, at = local(0, 0), look = edit.look;
            const wide = ['Form', 'CheckBox', 'OptionButton', 'Frame'].includes(c.kind);
            const whole = wide ? (c.kind === 'Form' ? target : windows.get(core.form.name).items.get(c.name).wrap) : target;
            const t = target.getBoundingClientRect(), w = whole.getBoundingClientRect();
            const left = t.left, right = wide ? Math.max(w.right, t.left + 60 * z) : t.right;
            const top = wide ? t.top : w.top, height = wide ? Math.max(t.height, look.size * z * 1.3) : w.height;
            // An empty frame has no legend box to sit on.
            const x = c.kind === 'Frame' && !t.width ? w.left : left;
            Object.assign(edit.input.style, {
                left: px(x + at.x), top: px(top + at.y), width: px(Math.max(24, right - x)), height: px(height),
                fontFamily: look.font, fontSize: px(look.size * z), fontWeight: look.weight, fontStyle: look.style,
                letterSpacing: look.spacing, textAlign: look.align, color: look.color, caretColor: look.color,
                padding: wide ? '0' : look.pad.map(n => px(n * z)).join(' '),
                lineHeight: String(look.line)
            });
            // A label centers its text vertically, which a textarea cannot do by itself.
            if (c.kind === 'Label') {
                Object.assign(edit.input.style, { height: '0px', paddingTop: '0px', paddingBottom: '0px' });
                const free = height - edit.input.scrollHeight;
                Object.assign(edit.input.style, { height: px(height), paddingTop: px(Math.max(0, free / 2)) });
            }
        }
        function editText(c, first) {
            if (!c || !core.model || !(c.kind === 'Form' || visual(c) && C.captioned(c.kind))) return false;
            flush();
            if (c.kind === 'Form') {
                if (c !== core.form) core.select([], { form: c });
            } else if (!chosen().includes(c) || core.selection.length !== 1) core.select([c]);
            const index = indexOf(c);
            const input = node(WRAPS.includes(c.kind) ? 'textarea' : 'input', 'wb-fd-edit');
            input.maxLength = 16384;
            input.spellcheck = false;
            input.setAttribute('aria-label', word('editText'));
            input.value = first ?? c.caption;
            edit = { input, index, gesture: null, target: null };
            over.append(input);
            const state = edit;
            const live = () => {
                if (edit !== state) return;
                state.gesture ||= core.gesture('field');
                state.gesture.update(model => { model.controls[index].caption = input.value; });
            };
            input.oninput = live;
            input.onkeydown = e => {
                // F5 and Ctrl+S stay the app's: it applies the open text and then runs or saves.
                if (e.key !== 'F5' && !((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's')) e.stopPropagation();
                if (e.key === 'Enter' && !e.isComposing) {
                    e.preventDefault();
                    endEdit(true);
                    focus();
                } else if (e.key === 'Escape' && !e.isComposing) {
                    e.preventDefault();
                    endEdit(false);
                    focus();
                }
            };
            input.onblur = () => { if (edit === state) endEdit(true); };
            core.hint('text');
            placeEdit();
            overlay();
            input.focus({ preventScroll: true });
            if (first == null) input.select();
            else {
                input.setSelectionRange(input.value.length, input.value.length);
                live();
            }
            return true;
        }
        function endEdit(apply) {
            if (!edit) return;
            const { input, gesture, target } = edit;
            edit = null;
            if (target) target.style.color = target.style.caretColor = target.style.textShadow = '';
            // A rebuilt widget takes its color from the model again.
            for (const win of windows.values()) win.sig = '';
            for (const win of windows.values()) for (const it of win.items.values()) it.sig = '';
            input.remove();
            core.hint(null);
            if (gesture) apply ? gesture.commit() : gesture.cancel();
            if (core.model && !dead) render('model');
        }

        /* ---------- tab order ---------- */

        const applied = () => tabs.names.every((name, i) =>
            core.model.controls.find(c => c.name === name)?.props.TabIndex === String(tabs.base + i));
        function endTabs(discard) {
            const session = tabs;
            tabs = null;
            if (session?.gesture) discard ? session.gesture.cancel() : session.gesture.commit();
        }
        // The whole session is one field gesture, so it becomes a single undo step.
        function numberNext(c) {
            const f = core.form;
            if (tabs && (tabs.form !== f.name || !applied())) endTabs();
            if (!tabs) {
                const own = core.children(f);
                const others = core.model.controls.filter(o => !own.includes(o)).map(o => Number(o.props.TabIndex))
                    .filter(Number.isFinite);
                tabs = { form: f.name, base: Math.max(0, ...others) + 1, names: [], gesture: null };
            }
            if (tabs.names.includes(c.name)) return;
            const session = tabs;
            session.names.push(c.name);
            const own = children().filter(o => C.focusable(o.kind)).map(indexOf);
            const order = session.names.map(name => indexOf(core.model.controls.find(o => o.name === name)));
            const number = model => {
                for (const i of own) {
                    const p = model.controls[i].props;
                    if (Number(p.TabIndex) !== -1) delete p.TabIndex;
                }
                order.forEach((i, n) => { model.controls[i].props.TabIndex = String(session.base + n); });
            };
            session.gesture ||= core.gesture('field');
            session.gesture.update(number);
            // Someone else committed the gesture in between: go on in a new one.
            if (tabs === session && !applied()) {
                session.gesture = core.gesture('field');
                session.gesture.update(number);
            }
        }

        /* ---------- shared ---------- */

        function cancel() {
            if (input.palette()) {
                input.endPalette();
                return true;
            }
            if (edit) {
                endEdit(false);
                focus();
                return true;
            }
            return input.stop();
        }
        function flush() {
            endEdit(true);
            input.endPalette();
            input.stop();
            endTabs();
        }
        function focus() {
            work.focus({ preventScroll: true });
        }
        function render(what) {
            if (dead) return;
            if (!core.model) {
                world.replaceChildren();
                windows.clear();
                tray.replaceChildren();
                tray.hidden = true;
                trayKey = null;
                overlay();
                return;
            }
            if (what !== 'view') sync();
            if (tabs && core.mode !== 'order') endTabs();
            syncStart();
            syncTray();
            const switched = shownForm !== core.form.name;
            shownForm = core.form.name;
            if (!placed) doFit();
            else if (switched && !input.drag() && !input.pressing()) bringIntoView();
            overlay();
            if (edit) placeEdit();
        }
        function reset() {
            if (edit) {
                edit.gesture?.cancel();
                edit.gesture = null;
                endEdit(false);
            }
            input.reset();
            endTabs(true);
            world.replaceChildren();
            windows.clear();
            tray.replaceChildren();
            tray.hidden = true;
            trayKey = start = null;
            shownForm = '';
            marks.innerHTML = '';
            float.hidden = true;
            hover.hidden = true;
            view = { x: 0, y: 0, zoom: 1 };
            auto = true;
            placed = false;
        }

        const input = IDE.createDesignerGestures(core, {
            work, stage, visual, children, chosen, isFrame, themeOf, indexOf, rectOf, node, px, widget, position,
            local, screenRect, modelPoint, clientOf: f => windows.get(f.name).client, overlay, render, toggled,
            focus, endEdit, numberNext, pan, zoomTo, flush, view: () => view, dead: () => dead,
            moveView(next) {
                auto = false;
                view = next;
                viewChanged();
            }
        });

        /* ---------- listeners ---------- */

        // The surface ring helps only when the keyboard brought the focus here; :focus-visible also shows it after
        // scripted focus, so the last input decides.
        let tabbed = false;
        core.on(window, 'keydown', e => { tabbed = e.key === 'Tab'; }, true);
        core.on(window, 'pointerdown', () => {
            tabbed = false;
            work.classList.remove('wb-fd-kbd');
        }, true);
        core.on(work, 'focus', () => work.classList.toggle('wb-fd-kbd', tabbed));
        core.on(work, 'blur', () => work.classList.remove('wb-fd-kbd'));

        const point = e => {
            pointer = e.pointerType === 'touch' || e.buttons ? null : { x: e.clientX, y: e.clientY };
            drawHover();
        };
        core.on(stage, 'pointermove', point);
        core.on(stage, 'pointerdown', () => {
            pointer = null;
            drawHover();
        });
        core.on(stage, 'pointerleave', () => {
            pointer = null;
            drawHover();
        });
        // Space turns the pointer into a hand, which selects nothing.
        core.on(work, 'keydown', drawHover);

        core.on(stage, 'contextmenu', onContextMenu);
        core.on(float, 'click', e => {
            const button = e.target.closest('[data-run]');
            if (!button) return;
            const command = button.dataset.run;
            // The desktop closes an open menu on any click that reaches the document.
            e.stopPropagation();
            focus();
            if (command === 'more') {
                const r = button.getBoundingClientRect();
                core.menu(r.left, r.bottom + 4, menuItems(false));
            } else core.run(command);
        });
        core.on(world, 'click', e => {
            const card = e.target.closest('[data-template]');
            if (!card) return;
            focus();
            core.run('template', card.dataset.template);
        });
        core.on(tray, 'click', e => {
            const c = component(e.target);
            if (!c) return;
            core.select(e.shiftKey || e.ctrlKey || e.metaKey ? toggled(c) : [c]);
        });
        core.on(tray, 'dblclick', e => {
            const c = component(e.target);
            if (!c) return;
            e.stopPropagation();
            core.select([c]);
            core.run('code');
        });
        const observer = new ResizeObserver(() => {
            if (dead || !core.model || !work.clientWidth || !work.clientHeight) return;
            if (auto || !placed) doFit();
            else {
                overlay();
                if (edit) placeEdit();
            }
        });
        observer.observe(work);
        observer.observe(tray);
        // A panel opening over the surface keeps the selection in sight; closing it gives the fitted view back.
        const panels = new MutationObserver(() => {
            if (dead || !core.model || !windows.has(core.form.name) || !work.clientWidth) return;
            if (auto) return doFit();
            if (core.host.dataset.panel && chosen().length) {
                bringIntoView(G.bbox(chosen().map(c => screenRect(core.form, c))));
            }
            overlay();
            if (edit) placeEdit();
        });
        panels.observe(core.host, { attributes: true, attributeFilter: ['data-panel'] });

        function dispose() {
            reset();
            dead = true;
            observer.disconnect();
            panels.disconnect();
            work.remove();
            over.remove();
        }

        return {
            render, reset, dispose, fit, zoom: zoomTo, zoomBy, zoomValue: () => view.zoom, fitted: () => auto,
            editText, drag: input.startPalette, spot: input.spot, cancel, flush, focus
        };
    }

    IDE.createDesignerCanvas = createDesignerCanvas;
})();

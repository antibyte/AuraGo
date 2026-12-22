// Window-local form designer: owns the model, history, commands, bar, hint line and keys. The window tabs, the surface
// and the two panels are separate parts that only read the model and change it through `core`.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const F = window.WasBasForms;
    const S = IDE.formSource;
    const NARROW = 830, LIMIT = 128, STEPS = 50;
    const GEOMETRY = ['x', 'y', 'w', 'h'];
    const KEY_WORDS = { Ctrl: 'key.ctrl', Shift: 'key.shift', Delete: 'key.del', Enter: 'key.enter', PageUp: 'key.pageup',
        PageDown: 'key.pagedown' };
    // The shortcut sheet: two columns of sections, each row a label and its keys; 'key.*' parts are words.
    const SHEET = [[
        ['sec.position', ['key.move', 'key.arrows'], ['key.fine', 'Ctrl+key.arrows'], ['key.size', 'Shift+key.arrows'],
            ['key.clone', 'key.altdrag'], ['key.layer', 'PageUp', 'PageDown']],
        ['surface', ['key.pan', 'key.space'], ['key.zoom', 'key.wheel', 'Ctrl', '+', '−'], ['key.actual', 'Ctrl+0']]
    ], [
        ['tabElements', ['key.next', 'Tab', 'Shift+Tab'], ['key.code', 'Enter'], ['key.type', 'F2'], ['clipCopy', 'Ctrl+C'],
            ['clipCut', 'Ctrl+X'], ['clipPaste', 'Ctrl+V'], ['copy', 'Ctrl+D'], ['selectAll', 'Ctrl+A'], ['remove', 'Delete'],
            ['undo', 'Ctrl+Z'], ['redo', 'Ctrl+Y', 'Ctrl+Shift+Z']]
    ]];
    const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    // Arrow keys belong to these controls, not to the selection.
    const OWN_ARROWS = '[role=tablist], [role=listbox], [role=tree], [role=radiogroup], [role=list], ul, ol, ' +
        '.wb-fd-seg, .wb-fd-tg, .wb-fd-list, .wb-fd-themes';
    const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
    const flat = value => String(value).replace(/\r\n?|\n/g, ' ');
    const isForm = c => c?.kind === 'Form';
    const isComponent = c => !!F.components[c?.kind];
    const isVisual = c => !!c && !isForm(c) && !isComponent(c);
    const isText = node => !!node.closest?.('textarea, select, [contenteditable="true"], [contenteditable=""], ' +
        'input:not([type=checkbox], [type=radio], [type=button], [type=range], [type=color])');

    function createDesigner(host, { t, esc, write, reveal, assets = () => [], menu: showMenu }) {
        const C = IDE.designerCatalog, G = IDE.designerGeometry;
        const word = (key, vars) => t('wasbas.form.' + key, vars);
        // Unknown names (hand-written properties) are shown as they are.
        const named = (group, id) => {
            const key = group + '.' + id, text = word(key);
            return !text || text === 'wasbas.form.' + key ? id : text;
        };
        const keys = combo => String(combo).split('+')
            .map(part => part.startsWith('key.') ? word(part) : KEY_WORDS[part] ? word(KEY_WORDS[part]) : part).join('+');

        const undoList = [], redoList = [];
        const listening = new AbortController();
        const docked = { left: true, right: true };
        let model = null, active = null, picked = [], saved = null;
        let open = null;             // the running gesture
        let keyed = null;            // { key, time } of the last step that may still grow
        let pending = false, writeTimer = 0, held = false;
        let snap = true, mode = 'select', narrow = false;
        let notice = null, noticeTimer = 0, temporary = null, frameRequest = 0, flushing = false;
        // The project's files for the file fields, and the number of the latest request for them.
        let files = [], asked = 0;
        let canvas = null, palette = null, inspector = null, tabs = null;

        // ---- model queries ----

        const includes = c => !!model && model.controls.includes(c);
        const forms = () => model ? model.controls.filter(isForm) : [];
        const formOf = c => model.controls.slice(0, model.controls.indexOf(c) + 1).findLast(isForm);
        function children(form = active) {
            const out = [];
            if (!includes(form)) return out;
            for (let i = model.controls.indexOf(form) + 1; i < model.controls.length && !isForm(model.controls[i]); i++) {
                if (!isComponent(model.controls[i])) out.push(model.controls[i]);
            }
            return out;
        }
        const components = () => model ? model.controls.filter(isComponent) : [];
        // The frame an element belongs to: it lies fully inside, and where frames overlap the smallest one wins, then the
        // nearest one drawn below it. So a duplicated frame never takes the original's elements.
        function owner(c) {
            const list = model.controls, at = list.indexOf(c);
            const rank = f => { const i = list.indexOf(f); return i < at ? at - i : list.length + i; };
            return children(formOf(c)).filter(f => f !== c && f.kind === 'Frame' && G.contains(f, c) &&
                !(G.contains(c, f) && at < list.indexOf(f))).sort((p, q) => p.w * p.h - q.w * q.h || rank(p) - rank(q))[0];
        }
        function contents(frame) {
            if (frame?.kind !== 'Frame' || !includes(frame)) return [];
            const inside = c => { const f = owner(c); return !!f && (f === frame || inside(f)); };
            return children(formOf(frame)).filter(inside);
        }
        function withContents(list) {
            const wanted = new Set([...list, ...list.flatMap(contents)]);
            return model ? model.controls.filter(c => wanted.has(c)) : [];
        }
        // The selected elements that move on their own: a selected frame takes its contents along anyway.
        function units() {
            const carried = new Set(picked.flatMap(contents));
            return picked.filter(c => isVisual(c) && !carried.has(c));
        }
        function freeName(kind, taken) {
            const prefix = (F.kinds[kind] || F.components[kind]).prefix;
            const used = taken || new Set(model.controls.map(c => c.name.toLowerCase()));
            let n = 1;
            while (used.has((prefix + n).toLowerCase())) n++;
            used.add((prefix + n).toLowerCase());
            return prefix + n;
        }
        function handler(c, event) {
            if (!model || !c) return null;
            const name = c.name + '_' + event;
            for (const source of [model.before, model.after]) {
                const match = S.handler(name).exec(source);
                if (!match) continue;
                const body = source.slice(match.index).split('\n').slice(1).map(line => line.trim());
                const end = body.findIndex(line => /^End\s+Sub\b/i.test(line));
                return { name, lines: body.slice(0, end < 0 ? body.length : end).filter(Boolean).slice(0, 2) };
            }
            return null;
        }
        // An empty program: nothing but the untouched first window.
        function pristine() {
            if (!model || model.controls.length !== 1 || model.before.trim() || model.after.trim()) return false;
            const blank = S.make('Form', 1, 0, 0);
            if (active.props.Theme) blank.props.Theme = active.props.Theme;
            return JSON.stringify(active) === JSON.stringify(blank);
        }

        // ---- history and writing ----

        const source = () => model.fresh ? model.before : S.generate(model);
        const mark = () => ({ form: model.controls.indexOf(active), sel: picked.map(c => model.controls.indexOf(c)) });
        function unmark({ form, sel }) {
            active = model.controls[form] || model.controls[0];
            picked = sel.map(i => model.controls[i]).filter(Boolean);
        }
        // text is stored with each step so that undo gives back the exact earlier source.
        const snapshot = () => ({ model: structuredClone(model), ...mark(), text: pending ? source() : saved });
        function writeNow() {
            clearTimeout(writeTimer);
            if (!pending || !model) return;
            pending = false;
            saved = source();
            write(saved);
        }
        // Rounds and clamps what this change touched; was maps each control to its earlier state.
        function sanitize(was) {
            let form = null;
            for (const c of model.controls) {
                const old = was.get(c);
                if (c.caption !== old?.caption) c.caption = flat(c.caption);
                for (const [k, v] of Object.entries(c.props)) if (v !== old?.props[k]) c.props[k] = flat(v);
                if (isComponent(c)) continue;
                const changed = k => !old || c[k] !== old[k];
                for (const k of GEOMETRY) {
                    if (changed(k)) c[k] = Number.isFinite(Number(c[k])) ? Math.round(c[k]) : old?.[k] ?? 0;
                }
                if (isForm(c)) {
                    form = c;
                    const inner = children(c);
                    for (const [size, pos, least, most] of [['w', 'x', 160, 2048], ['h', 'y', 96, 1536]]) {
                        if (changed(size)) {
                            const edge = Math.max(0, ...inner.map(k => k[pos] + k[size]));
                            // Content that already lies outside keeps the window from shrinking further.
                            const min = old && edge > old[size] ? old[size] : Math.max(least, edge);
                            c[size] = clamp(c[size], Math.min(min, most), most);
                        }
                        if (changed(pos)) c[pos] = clamp(c[pos], 0, 4096);
                    }
                } else if (form && GEOMETRY.some(changed)) {
                    c.w = clamp(c.w, 8, form.w);
                    c.h = clamp(c.h, 8, form.h);
                    c.x = clamp(c.x, 0, form.w - c.w);
                    c.y = clamp(c.y, 0, form.h - c.h);
                }
            }
        }
        // result is what a change function returned, forced an explicit selection; anything else keeps what survived.
        function adopt(result, forced) {
            const list = [forced ?? result].flat();
            if (forced != null || list.length && list.every(includes)) {
                const items = list.filter(includes);
                picked = items.filter(c => !isForm(c));
                const visual = picked.filter(isVisual).at(-1);
                const form = items.find(isForm) || visual && formOf(visual);
                if (form) active = form;
            } else picked = picked.filter(includes);
            if (!includes(active)) active = model.controls[0];
            picked = picked.filter(c => !isVisual(c) || formOf(c) === active);
        }
        // Turns the difference to before into one undo step. A key lets quick repetitions share a step and a write.
        function settle(before, key) {
            if (JSON.stringify(before.model) === JSON.stringify(model)) return false;
            const now = Date.now();
            if (!(key && keyed?.key === key && now - keyed.time < 800)) {
                undoList.push(before);
                if (undoList.length > STEPS) undoList.shift();
            }
            redoList.length = 0;
            forget();
            model.fresh = false;
            keyed = key ? { key, time: now } : null;
            pending = true;
            clearTimeout(writeTimer);
            if (!key) writeNow();
            else if (!held) writeTimer = setTimeout(writeNow, 200);
            return true;
        }
        const earlier = before => new Map(model.controls.map((c, i) => [c, before.model.controls[i]]));
        const endField = () => { if (open?.kind === 'field') open.commit(); };
        function edit(fn, { key, select: forced } = {}) {
            if (!model || open?.kind === 'pointer') return false;
            endField();
            const before = snapshot(), was = earlier(before);
            const result = fn(model);
            sanitize(was);
            adopt(result, forced);
            const changed = settle(before, key);
            render(changed ? 'model' : 'selection');
            return changed;
        }
        function gesture(kind = 'pointer') {
            if (!model || open?.kind === 'pointer') return { update() {}, commit: () => false, cancel() {} };
            endField();
            const before = snapshot(), was = earlier(before), start = before.model;
            // In place, so objects stay the same for as long as the gesture runs.
            function rewind() {
                Object.assign(model, { before: start.before, after: start.after });
                start.controls.forEach((c, i) => Object.assign(model.controls[i], structuredClone(c)));
            }
            const own = {
                kind,
                update(fn) {
                    if (open !== own) return;
                    rewind();
                    fn(model);
                    sanitize(was);
                    render('live');
                },
                commit(fn) {
                    if (open !== own) return false;
                    open = null;
                    let result;
                    if (fn) {
                        rewind();
                        result = fn(model);
                        sanitize(was);
                    }
                    adopt(result);
                    const changed = settle(before);
                    render('model');
                    return changed;
                },
                cancel() {
                    if (open !== own) return;
                    open = null;
                    rewind();
                    unmark(before);
                    render('model');
                }
            };
            return open = own;
        }
        function travel(from, to) {
            if (!from.length) return false;
            to.push(snapshot());
            const step = from.pop();
            clearTimeout(writeTimer);
            model = step.model;
            unmark(step);
            saved = step.text;
            pending = false;
            keyed = null;
            forget();
            write(saved);
            render('model');
            return true;
        }

        // ---- selection ----

        const setMode = next => { mode = next; render('view'); };
        function select(list, { form, focus } = {}) {
            if (!model) return;
            endField();
            const before = [active, ...picked];
            adopt(null, [list, form].flat().filter(includes));
            const after = [active, ...picked];
            if (after.length !== before.length || after.some((c, i) => c !== before[i])) {
                keyed = null;
                forget();
                if (active !== before[0] && mode === 'order') setMode('select');
                render('selection');
            }
            if (focus) canvas?.focus();
        }

        // ---- commands ----

        function make(kind, form, x, y, original) {
            const c = S.make(kind, 1, x, y);
            c.name = freeName(kind);
            if (!isComponent(c)) c.caption = F.kinds[kind].caption === F.kinds[kind].prefix ? c.name : c.caption;
            if (original) {
                c.props = structuredClone(original.props);
                if (!isComponent(c)) Object.assign(c, { caption: original.caption, w: original.w, h: original.h });
            }
            return c;
        }
        // New visuals follow the last visual of their window, components go to the end.
        function place(c, form) {
            const at = isComponent(c) ? model.controls.length : model.controls.indexOf(children(form).at(-1) || form) + 1;
            model.controls.splice(at, 0, c);
        }
        // One canvas per program, 128 elements per window: refuses with a hint.
        function room(list, form) {
            const twice = list.some(c => F.canvasKind(c.kind)) && model.controls.some(c => F.canvasKind(c.kind));
            const refusal = twice ? 'canvas' : children(form).length + list.filter(isVisual).length > LIMIT ? 'limit' : '';
            if (refusal) note(word(refusal), 'error');
            return !refusal;
        }
        function insert(arg) {
            const { kind, x, y, form, original } = typeof arg === 'string' ? { kind: arg } : arg || {};
            if (kind === 'Form' || !F.kinds[kind] && !F.components[kind]) return false;
            const target = forms().find(f => f === form || f.name === form) || active;
            const component = !!F.components[kind];
            if (!component && !room([{ kind }], target)) return false;
            let at = { x: 0, y: 0 };
            if (!component) {
                if (x != null && y != null) at = { x, y };
                else {
                    const size = F.kinds[kind];
                    at = canvas?.spot(kind) || G.freeSpot(children(target), size, target, picked[0]);
                }
            }
            edit(() => {
                const c = make(kind, target, at.x, at.y, original);
                place(c, target);
                active = target;
                return c;
            });
            if (host.dataset.panel === 'left') togglePanel('left');
            canvas?.focus();
            return true;
        }
        // Adds copies of list to the active window, moved by shift(bounds of the visual ones).
        function clone(list, shift) {
            const form = active;
            if (!list.length || !room(list, form)) return false;
            const visuals = list.filter(isVisual);
            const box = G.bbox(visuals);
            const { dx, dy } = visuals.length ? shift(box, visuals) : { dx: 0, dy: 0 };
            return edit(() => {
                const names = new Map();
                const copies = list.map(original => {
                    const c = make(original.kind, form, (original.x || 0) + dx, (original.y || 0) + dy, original);
                    if (isComponent(c)) Object.assign(c, { x: 0, y: 0 });
                    place(c, form);
                    names.set(original.name.toLowerCase(), c.name);
                    return c;
                });
                for (const c of copies.filter(isComponent)) {
                    for (const key of ['Target', 'GridTarget']) {
                        const name = names.get(String(c.props[key] || '').toLowerCase());
                        if (name) c.props[key] = name;
                    }
                }
                return copies;
            });
        }
        // A duplicate goes below the selection, else to its right, so repeating it builds a column; else slightly aside.
        const duplicate = () => clone(withContents(picked), box => {
            const free = (x, y) => {
                const spot = { x, y, w: box.w, h: box.h };
                return x + box.w <= active.w && y + box.h <= active.h &&
                    !children().some(c => G.intersects(spot, c) && !(c.kind === 'Frame' && G.contains(c, spot)));
            };
            if (free(box.x, box.y + box.h + 8)) return { dx: 0, dy: box.h + 8 };
            if (free(box.x + box.w + 8, box.y)) return { dx: box.w + 8, dy: 0 };
            const step = (end, size, start) => end + 16 <= size ? 16 : start >= 16 ? -16 : 0;
            return { dx: step(box.x + box.w, active.w, box.x), dy: step(box.y + box.h, active.h, box.y) };
        });
        // The clipboard stays in memory and is shared by all WasBas windows of the desktop.
        const copy = () => { IDE.formClipboard = structuredClone(withContents(picked)); render('view'); return true; };
        function paste(at) {
            return clone(IDE.formClipboard || [], (box, [first]) => {
                const inside = (d, start, size, limit) => clamp(d, -start, Math.max(-start, limit - start - size));
                const shift = (dx, dy) => ({ dx: inside(dx, box.x, box.w, active.w), dy: inside(dy, box.y, box.h, active.h) });
                if (at?.x != null && at?.y != null) return shift(at.x - box.x, at.y - box.y);
                // Step aside until the first element no longer covers an equal one, so repeated pasting cascades.
                const covers = ({ dx, dy }) => children().some(c => c.kind === first.kind && c.x === first.x + dx && c.y === first.y + dy);
                let step = 0;
                while (step < 512 && covers(shift(step, step))) step += 16;
                return shift(step, step);
            });
        }
        function drop(list, select = []) {
            const gone = new Set(list);
            return edit(m => {
                m.controls = m.controls.filter(c => !gone.has(c));
            }, { select });
        }
        const dissolve = () => drop(picked, [...new Set(picked.flatMap(contents).filter(c => !picked.includes(c)))]);
        function addWindow() {
            const added = edit(m => {
                const count = forms().length;
                const offset = (count % 8 + 1) * 24;
                const c = S.make('Form', 1, offset, offset);
                c.name = c.caption = freeName('Form');
                Object.assign(c, { w: 384, h: 240 });
                if (active.props.Theme) c.props.Theme = active.props.Theme;
                let at = m.controls.length;
                while (at && isComponent(m.controls[at - 1])) at--;
                m.controls.splice(at, 0, c);
                return c;
            });
            showActive();
            return added;
        }
        function removeWindow() {
            const all = forms();
            const previous = all[all.indexOf(active) - 1];
            const removed = drop([active, ...children()], previous);
            if (removed) note(word('removedWindow'));
            showActive();
            return removed;
        }
        function fitContent() {
            const inner = children();
            const up = n => Math.ceil(n / 8) * 8;
            return edit(() => {
                active.w = Math.max(160, up(Math.max(...inner.map(c => c.x + c.w)) + 16));
                active.h = Math.max(96, up(Math.max(...inner.map(c => c.y + c.h)) + 16));
            });
        }
        // A frame moves with its contents and stays below them; an element sent back stays above its frame.
        function restack(front) {
            const block = withContents(picked).filter(isVisual);
            const moved = new Set(block);
            return edit(m => {
                const rest = m.controls.filter(c => !moved.has(c));
                const top = children().filter(c => !moved.has(c)).at(-1);
                const home = c => c && moved.has(c) ? home(owner(c)) : c;
                const anchors = block.map(c => (front ? top : home(c)) || active);
                m.controls = rest.flatMap(item => [item, ...block.filter((_, i) => anchors[i] === item)]);
            });
        }
        // change(rects) returns new rectangles for the units; contents follow their frame.
        function arrange(change) {
            const list = units();
            const inner = list.map(c => contents(c));
            const next = change(list.map(({ x, y, w, h }) => ({ x, y, w, h })));
            const moved = new Set();
            return edit(() => {
                list.forEach((c, i) => {
                    const dx = next[i].x - c.x, dy = next[i].y - c.y;
                    for (const child of inner[i]) {
                        if (moved.has(child)) continue;
                        moved.add(child);
                        child.x += dx;
                        child.y += dy;
                    }
                    Object.assign(c, next[i]);
                });
            });
        }
        function nudge([ax, ay], step, resize) {
            const selected = picked.filter(c => isVisual(c) && !(resize && c.kind === 'Timer'));
            const list = resize ? selected : withContents(selected).filter(isVisual);
            if (!list.length) return false;
            const box = G.bbox(list);
            // The group stops at the border as a whole and keeps its shape.
            const dx = resize ? ax * step : clamp(ax * step, Math.min(0, -box.x), Math.max(0, active.w - box.x - box.w));
            const dy = resize ? ay * step : clamp(ay * step, Math.min(0, -box.y), Math.max(0, active.h - box.y - box.h));
            edit(() => {
                for (const c of list) {
                    if (resize) {
                        c.w = Math.max(8, Math.min(c.w + dx, active.w - c.x));
                        c.h = Math.max(8, Math.min(c.h + dy, active.h - c.y));
                    } else {
                        c.x += dx;
                        c.y += dy;
                    }
                }
            }, { key: (resize ? 'size:' : 'move:') + mark().sel.join() });
            return true;
        }
        function code(arg) {
            const { control, event } = typeof arg === 'string' ? { event: arg } : arg || {};
            const c = control || picked[0] || active;
            let name;
            edit(m => { name = S.bind(m, c, event || S.events(c)[0]); });
            writeNow();
            const match = S.handler(name).exec(saved);
            if (match) reveal(saved.slice(0, match.index).split('\n').length + 1);
            return !!match;
        }
        function editText(arg) {
            const c = picked[0] || active;
            if (C.captioned(c.kind)) canvas?.editText(c, typeof arg === 'string' ? arg : undefined);
            else focusField('Items');
            return true;
        }
        function template(id) {
            const next = IDE.designerTemplate(id, word, active.props.Theme);
            if (!next) return false;
            const done = edit(m => {
                Object.assign(m, { controls: next.controls, before: next.before, after: next.after });
            });
            showActive();
            return done;
        }
        const single = () => picked.length <= 1;
        const visuals = () => picked.filter(isVisual).length;
        const align = how => [() => units().length > 1, () => arrange(rects => G.align(rects, how))];
        const spread = axis => [() => units().length > 2, () => arrange(rects => G.spread(rects, axis))];
        // The first selected element sets the size; timers have none.
        const sized = () => picked.filter(c => isVisual(c) && c.kind !== 'Timer');
        const same = side => [() => sized().length > 1, () => {
            const list = sized(), next = G.same(list, side);
            return edit(() => list.forEach((c, i) => { c[side] = next[i][side]; }));
        }];
        // name: [applies, run]
        const commands = {
            undo: [() => undoList.length > 0, () => travel(undoList, redoList)],
            redo: [() => redoList.length > 0, () => travel(redoList, undoList)],
            clipCopy: [() => picked.length > 0, copy],
            clipCut: [() => picked.length > 0, () => copy() && drop(withContents(picked))],
            clipPaste: [() => !!IDE.formClipboard?.length, paste],
            duplicate: [() => picked.length > 0, duplicate],
            remove: [() => picked.length > 0, () => drop(withContents(picked))],
            dissolve: [() => picked.length > 0 && picked.every(c => c.kind === 'Frame'), dissolve],
            selectAll: [() => children().length > 0, () => { select(children()); return true; }],
            front: [() => visuals() > 0, () => restack(true)],
            back: [() => visuals() > 0, () => restack(false)],
            alignLeft: align('left'), alignCenter: align('center'), alignRight: align('right'),
            alignTop: align('top'), alignMiddle: align('middle'), alignBottom: align('bottom'),
            spreadH: spread('x'), spreadV: spread('y'), sameWidth: same('w'), sameHeight: same('h'),
            code: [single, code],
            editText: [() => single() && (C.captioned((picked[0] || active).kind) || C.listed((picked[0] || active).kind)), editText],
            addWindow: [() => true, addWindow],
            removeWindow: [() => active !== model.controls[0], removeWindow],
            fitContent: [() => children().length > 0, fitContent],
            grid: [() => true, () => { snap = !snap; render('view'); return true; }],
            order: [() => true, () => { setMode(mode === 'order' ? 'select' : 'order'); return true; }],
            insert: [() => true, insert],
            template: [pristine, template],
            shortcuts: [() => true, showKeys]
        };
        const can = name => !!model && Object.hasOwn(commands, name) && !!commands[name][0]();
        function run(name, arg) {
            if (!model || open?.kind === 'pointer') return false;
            endField();
            if (!can(name)) return false;
            forget();
            renderHint();
            if (mode === 'order' && !['order', 'grid', 'shortcuts'].includes(name)) setMode('select');
            return commands[name][1](arg) !== false;
        }
        function rename(c, name) {
            if (!includes(c)) return false;
            if (c.name === name) return true;
            if (!F.identifier.test(name) || model.controls.some(o => o !== c && o.name.toLowerCase() === name.toLowerCase())) {
                note(word('nameError'), 'error');
                return false;
            }
            const old = c.name.toLowerCase();
            edit(m => {
                S.rename(m, c, name);
                for (const part of components()) {
                    for (const key of ['Target', 'GridTarget']) {
                        if (String(part.props[key] || '').toLowerCase() === old) part.props[key] = name;
                    }
                }
            });
            return true;
        }

        // ---- shell ----

        function button(name, icon, label, combo, pressed) {
            const title = esc(label + (combo ? ' (' + keys(combo) + ')' : ''));
            return '<button type="button" class="wb-fd-ib" data-fd="' + name + '" title="' + title + '" aria-label="' + esc(label) + '"' +
                (pressed ? ' aria-pressed="false"' : '') + '>' + C.icon(icon) + '</button>';
        }
        const gap = '<span class="wb-fd-gap"></span>';
        host.innerHTML = '<div class="wb-fd-bar" role="toolbar">' + button('left', 'left', word('leftPanel'), '', true) +
            '<div class="wb-fd-wins"><div class="wb-fd-tabs" role="tablist" data-fd="windows" aria-label="' + esc(word('windows')) + '"></div>' +
            button('addWindow', 'plus', word('addWindow')) + '</div>' +
            button('undo', 'undo', word('undo'), 'Ctrl+Z') + button('redo', 'redo', word('redo'), 'Ctrl+Y') + gap +
            button('grid', 'grid', word('grid'), '', true) + button('order', 'order', word('order'), '', true) + gap +
            '<span class="wb-fd-zoom">' + button('zoomOut', 'minus', word('zoomOut'), 'Ctrl+-') +
            '<button type="button" class="wb-fd-ib wb-fd-zoomvalue" data-fd="zoom" aria-haspopup="menu" title="' + esc(word('zoom')) +
            '" aria-label="' + esc(word('zoom')) + '"><output></output></button>' +
            button('zoomIn', 'plus', word('zoomIn'), 'Ctrl++') + '</span>' + button('fit', 'fit', word('fit'), 'Ctrl+0') + gap +
            button('shortcuts', 'keys', word('shortcuts')) + button('right', 'right', word('rightPanel'), '', true) + '</div>' +
            '<section class="wb-fd-tools" aria-label="' + esc(word('tabElements')) + '"></section>' +
            '<div class="wb-fd-stage"><div class="wb-fd-foot"><div class="wb-fd-hint" data-fd="info" role="status"></div>' +
            '<div class="wb-fd-tray" data-fd="tray" role="group" aria-label="' + esc(word('components')) + '"></div></div></div>' +
            '<section class="wb-fd-props" aria-label="' + esc(word('properties')) + '"></section>' +
            '<dialog class="wb-fd-keys" aria-label="' + esc(word('shortcuts')) + '"></dialog>';
        // Clicks on empty chrome keep the focus, and with it the keys, inside the designer.
        host.tabIndex = -1;
        const find = selector => host.querySelector(selector);
        const get = name => find('[data-fd="' + name + '"]');
        const bar = find('.wb-fd-bar'), stage = find('.wb-fd-stage'), info = get('info');
        const dialog = find('.wb-fd-keys');

        function showKeys() {
            if (dialog.open) return;
            const row = ([label, ...combos]) => '<div><dt>' + esc(word(label)) + '</dt><dd>' +
                combos.map(combo => '<kbd>' + esc(keys(combo)) + '</kbd>').join(' ') + '</dd></div>';
            const section = ([title, ...rows]) => '<section><h4>' + esc(word(title)) + '</h4><dl>' + rows.map(row).join('') +
                '</dl></section>';
            const close = esc(word('close'));
            dialog.innerHTML = '<header><h3>' + esc(word('shortcuts')) + '</h3><button type="button" class="wb-fd-ib" ' +
                'data-fd="closeKeys" aria-label="' + close + '" title="' + close + '">' + C.icon('close') + '</button></header><div>' +
                SHEET.map(column => '<div>' + column.map(section).join('') + '</div>').join('') + '</div>';
            dialog.showModal();
        }

        function menu(x, y, items) {
            if (!showMenu) return;
            showMenu(x, y, items.map(item => item.separator ? item : {
                ...item,
                shortcut: item.shortcut && keys(item.shortcut),
                action: () => {
                    item.action?.();
                    const now = document.activeElement;
                    if (!now || now === document.body || now.closest('.vd-context-menu')) canvas?.focus();
                }
            }));
            // Escape from inside the menu would otherwise leave the focus nowhere.
            const node = document.querySelector('.vd-context-menu:not(.vd-context-menu-closing)');
            node?.addEventListener('keydown', event => { if (event.key === 'Escape') canvas?.focus(); });
        }

        function showPanels() {
            for (const side of ['left', 'right']) {
                if (!narrow && !docked[side]) host.dataset[side] = 'off';
                else delete host.dataset[side];
                get(side).setAttribute('aria-pressed', String(narrow ? host.dataset.panel === side : docked[side]));
            }
        }
        function togglePanel(side, show) {
            const shown = narrow ? host.dataset.panel === side : docked[side];
            const next = show ?? !shown;
            if (!narrow) docked[side] = next;
            else if (next) host.dataset.panel = side;
            else if (shown) delete host.dataset.panel;
            showPanels();
        }
        const focusField = key => { togglePanel('right', true); inspector?.focus(key); };

        function renderZoom() {
            const text = Math.round((canvas?.zoomValue() || 1) * 100) + ' %';
            const output = get('zoom').firstElementChild;
            if (output.textContent !== text) output.textContent = text;
        }
        function renderBar() {
            tabs?.render();
            get('undo').disabled = !can('undo');
            get('redo').disabled = !can('redo');
            get('grid').setAttribute('aria-pressed', String(snap));
            get('order').setAttribute('aria-pressed', String(mode === 'order'));
            renderZoom();
            showPanels();
        }
        function stateHint() {
            if (!model) return '';
            if (mode === 'order' || picked.length !== 1) return 'hint.' + (mode === 'order' ? 'order' : picked.length ? 'multi' : 'empty');
            return 'hint.' + (isComponent(picked[0]) ? 'component' : picked[0].kind === 'Frame' ? 'frame' : 'one');
        }
        function renderHint() {
            const key = temporary || stateHint();
            let text = notice ? notice.text : key ? word(key) : '';
            // F2 is only offered where there is a text or a list to edit; the parts of a hint are split by "·".
            if (!notice && !can('editText')) text = text.split('·').filter(part => !part.includes('F2')).join('·');
            const html = esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
            if (info.dataset.shown !== html) {
                info.dataset.shown = html;
                info.innerHTML = html;
            }
            info.dataset.kind = notice?.kind || '';
            info.hidden = !html;
        }
        // A message is about the last action: the next selection, edit or command takes it away.
        const forget = () => { clearTimeout(noticeTimer); notice = null; };
        function note(text, kind) {
            forget();
            notice = text ? { text, kind } : null;
            if (notice) {
                noticeTimer = setTimeout(() => {
                    notice = null;
                    renderHint();
                }, kind === 'error' ? 5000 : 3000);
            }
            renderHint();
        }
        function hint(key) {
            temporary = key ? (key.startsWith('hint.') ? key : 'hint.' + key) : null;
            if (temporary && notice?.kind !== 'error') notice = null;
            renderHint();
        }
        function render(what) {
            canvas?.render(what);
            palette?.render(what);
            inspector?.render(what);
            renderBar();
            renderHint();
        }

        // ---- lifetime ----

        // Forgets everything without writing.
        function clear() {
            clearTimeout(writeTimer);
            clearTimeout(noticeTimer);
            undoList.length = redoList.length = 0;
            model = active = saved = open = keyed = notice = temporary = null;
            picked = [];
            pending = held = false;
            mode = 'select';
            delete host.dataset.panel;
            if (dialog.open) dialog.close();
        }
        function reset() {
            clear();
            canvas?.reset();
            palette?.reset();
            inspector?.reset();
            renderBar();
            renderHint();
        }
        // The host answers with a list or a Map, at once or later; only the latest request counts.
        function loadFiles() {
            const id = ++asked;
            const take = list => {
                if (id !== asked) return;
                const next = list instanceof Map ? [...list.keys()] : list.map(file => file.path || file);
                if (next.join('\n') === files.join('\n')) return;
                files = next;
                // A running gesture renders the panel itself when it ends; a rebuild now would drop what is typed.
                if (model && !open) inspector?.render('assets');
            };
            try {
                const answer = assets();
                if (answer?.then) answer.then(take, () => {});
                else take(answer);
            } catch {
                // Without a list the file fields stay text inputs.
            }
        }
        function forgetFiles() {
            asked++;
            files = [];
        }
        function openText(text) {
            if (model && text === saved) {
                render('view');
                loadFiles();
                return true;
            }
            reset();
            model = S.parse(text);
            if (!model) return false;
            saved = text;
            active = model.controls[0];
            render('model');
            loadFiles();
            return true;
        }
        function flush() {
            if (flushing || !model) return;
            flushing = true;
            try {
                inspector?.flush();
                palette?.flush();
                canvas?.flush();
                endField();
                if (mode === 'order') setMode('select');
                open?.cancel();
                writeNow();
            } finally {
                flushing = false;
            }
        }
        // Every listener of the designer and its parts ends with dispose.
        const on = (target, type, fn, options) => target.addEventListener(type, fn,
            { ...(typeof options === 'boolean' ? { capture: options } : options), signal: listening.signal });
        function dispose() {
            clear();
            forgetFiles();
            size.disconnect();
            moves.disconnect();
            cancelAnimationFrame(frameRequest);
            for (const part of [canvas, palette, inspector, tabs]) part?.dispose();
            listening.abort();
        }

        const core = {
            host, t, esc, F, S, C, G, word, keys,
            name: kind => named('kind', kind),
            eventName: event => named('event', event),
            propName: key => named('prop', key),
            assets: () => files, menu,
            get model() { return model; },
            get form() { return active; },
            get selection() { return [...picked]; },
            get snap() { return snap; },
            get mode() { return mode; },
            forms, children, components, isForm, isComponent, contents, withContents, handler,
            select, edit, gesture, run, can, rename, note, hint, on, flush, focus: () => canvas?.focus()
        };

        // ---- input ----

        function clickBar(event) {
            const target = event.target.closest('[data-fd], [role=tab]');
            if (!target || !model) return;
            const name = target.dataset.fd;
            if (name === 'left' || name === 'right') togglePanel(name);
            else if (name === 'zoomIn') canvas?.zoomBy(1);
            else if (name === 'zoomOut') canvas?.zoomBy(-1);
            else if (name === 'fit') canvas?.fit();
            else if (name === 'zoom') {
                // The desktop closes menus on clicks that reach the document, this one would close its own.
                event.stopPropagation();
                const r = target.getBoundingClientRect();
                menu(r.left, r.bottom + 4, [
                    { label: word('fit'), icon: 'maximize', shortcut: 'Ctrl+0', action: () => canvas?.fit() },
                    ...[0.5, 1, 2].map(value => ({ label: value * 100 + ' %', icon: 'search', action: () => canvas?.zoom(value) }))
                ]);
            } else if (commands[name]) run(name);
            const now = document.activeElement;
            if (!dialog.open && (!host.contains(now) || now.disabled)) canvas?.focus();
        }
        // Commands and tabs bring the window into view unless the user has placed the view.
        const refit = () => { if (canvas?.fitted()) canvas.fit(); };
        const showActive = () => { refit(); canvas?.focus(); };
        const activate = form => { select([], { form }); refit(); };
        const zoomActual = () => canvas?.fitted() ? canvas.zoom(1) : canvas?.fit();
        // Tab walks through the elements of the window and leaves the surface after the last one.
        function walk(step) {
            const list = [...children(), ...components()];
            const at = list.indexOf(picked[step > 0 ? picked.length - 1 : 0]);
            const next = list[at < 0 ? (step > 0 ? 0 : list.length - 1) : at + step];
            if (next) select([next]);
            return !!next;
        }
        // Returns true when the key was used up.
        function press(event) {
            const { key, target } = event;
            const altGraph = event.getModifierState('AltGraph');
            const mod = (event.ctrlKey || event.metaKey) && !altGraph;
            const onSurface = !!target.closest('.wb-fd-work') && !target.closest('button');
            if (key === 'Escape') {
                if (isText(target)) return false;
                if (mode === 'order') return run('order');
                if (canvas?.cancel()) return true;
                if (host.dataset.panel) {
                    togglePanel(host.dataset.panel, false);
                    return true;
                }
                if (!picked.length) return false;
                select([]);
                canvas?.focus();
                return true;
            }
            if (isText(target)) return false;
            if (mod) {
                if (event.altKey) return false;
                const letter = key.toLowerCase();
                const name = { z: event.shiftKey ? 'redo' : 'undo', y: 'redo', c: 'clipCopy', x: 'clipCut', v: 'clipPaste',
                    d: 'duplicate', a: 'selectAll' }[letter];
                if (name) {
                    run(name);
                    return true;
                }
                if (key === '0') zoomActual();
                else if (key === '+' || key === '=') canvas?.zoomBy(1);
                else if (key === '-') canvas?.zoomBy(-1);
                // Ctrl+arrow goes on to the fine nudge below.
                else if (!ARROWS[key]) return false;
                if (!ARROWS[key]) return true;
            }
            if (ARROWS[key]) {
                if (event.altKey || target.closest(OWN_ARROWS)) return false;
                held = true;
                return nudge(ARROWS[key], mod ? 1 : 8, event.shiftKey) || onSurface;
            }
            if (key === 'Delete' || key === 'Backspace') {
                run('remove');
                return true;
            }
            if (key === 'PageUp' || key === 'PageDown') {
                run(key === 'PageUp' ? 'front' : 'back');
                return true;
            }
            if (key === 'F2') {
                run('editText');
                return true;
            }
            if (!onSurface) return false;
            if (key === 'Enter') {
                if (mode !== 'order') run('code');
                return true;
            }
            if (key === 'Tab') return walk(event.shiftKey ? -1 : 1);
            if (key.length === 1 && key !== ' ' && (!event.altKey || altGraph) && picked.length === 1 &&
                mode !== 'order' && C.captioned(picked[0].kind)) return run('editText', key);
            return false;
        }
        function onKeydown(event) {
            if (event.defaultPrevented || event.isComposing || !model) return;
            if (dialog.open) {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    dialog.close();
                }
                return;
            }
            if (document.querySelector('.vd-context-menu:not(.vd-context-menu-closing)')) return;
            const dragging = open?.kind === 'pointer';
            if (dragging && event.key === 'Escape') canvas?.cancel();
            if (dragging ? event.key === 'Escape' : press(event)) {
                event.preventDefault();
                event.stopPropagation();
            }
        }
        // A held arrow key is written once, on release.
        function release(event) {
            if (event && !ARROWS[event.key]) return;
            if (!held) return;
            held = false;
            writeNow();
        }

        on(bar, 'click', clickBar);
        on(host, 'keydown', onKeydown);
        on(host, 'keyup', release);
        on(host, 'focusout', event => { if (!host.contains(event.relatedTarget)) release(); });
        on(dialog, 'click', event => {
            if (event.target === dialog || event.target.closest('[data-fd="closeKeys"]')) dialog.close();
        });
        const size = new ResizeObserver(() => {
            const width = host.clientWidth;
            if (!width || narrow === width < NARROW) return;
            narrow = width < NARROW;
            delete host.dataset.panel;
            showPanels();
        });
        size.observe(host);
        // The surface pans and zooms on its own; the value in the bar follows the styles it sets.
        const moves = new MutationObserver(() => {
            if (frameRequest) return;
            frameRequest = requestAnimationFrame(() => {
                frameRequest = 0;
                renderZoom();
            });
        });
        moves.observe(stage, { subtree: true, attributes: true, attributeFilter: ['style'] });

        tabs = IDE.createDesignerTabs(core, get('windows'), { activate, focusCaption: () => focusField('Caption') });
        canvas = IDE.createDesignerCanvas(core, stage);
        palette = IDE.createDesignerPalette(core, find('.wb-fd-tools'), canvas);
        inspector = IDE.createDesignerInspector(core, find('.wb-fd-props'));
        renderBar();
        renderHint();
        return { open: openText, reset: () => { forgetFiles(); reset(); }, dispose, flush };
    }
    IDE.createDesigner = createDesigner;
})();

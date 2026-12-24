    // The minimap: the text of the file as small strokes at the right edge of its editor, with the marks of all sources, see
    // scroll-marks.js, and a slider over the part that is in view. A click goes to a place, dragging scrolls.
    //
    // It lies inside the scroller and sticks to its edge like the numbers on the other side, so the wheel works over it, the
    // code never runs below it and the scroll bar keeps its place. The strokes are painted in strips of 64 rows that are kept:
    // scrolling only puts them together, a key press paints one of them again, a little later than the key. Everything below
    // shownColumns stays out, and a huge text has no minimap at all.

    const MINIMAP = { row: 3, stroke: 2, top: 8, left: 8, column: 1, strip: 64, strips: 48, sideWidth: 5, edgeWidth: 3 };
    const MINIMAP_SOON_MS = 120; // after a change
    const MINIMAP_PAUSE_MS = 400; // the colours of other lines may follow from it
    const minimaps = new WeakMap(); // by editor

    const minimapParts = onceForEditor(cm => {
        const inside = cm.Facet.define(); // runs a function inside the window of the editor
        const plugin = cm.ViewPlugin.fromClass(class {
            constructor(view) {
                this.view = view;
                this.strips = new Map();
                this.changed = new Set();
                this.late = 0;
                this.pause = 0;
                this.build();
                this.box.hidden = isHugeText(view.state.doc);
                this.readFolds(view.state);
                this.measure = { key: this, read: () => this.read(), write: seen => this.write(seen) };
                this.onScroll = () => view.requestMeasure(this.measure);
                view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
                minimaps.set(view, this);
                view.requestMeasure(this.measure);
            }

            build() {
                const element = (name, className) => Object.assign(document.createElement(name), { className });
                this.box = element('div', 'cs-minimap');
                this.box.setAttribute('aria-hidden', 'true');
                this.slider = element('div', 'cs-minimap-slider');
                this.text = element('canvas', 'cs-minimap-text');
                this.marks = element('canvas', 'cs-minimap-marks');
                this.box.append(this.slider, this.text, this.marks);
                this.box.addEventListener('mousedown', event => event.preventDefault()); // The editor keeps the focus.
                this.box.addEventListener('pointerdown', event => this.press(event));
                this.box.addEventListener('pointermove', event => this.drag(event));
                ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => this.box.addEventListener(name, () => this.release()));
                this.view.scrollDOM.append(this.box);
            }

            /* ---- What has changed ---- */

            update(update) {
                const { state: next, startState: before } = update;
                const folds = cm.foldedRanges(before) !== cm.foldedRanges(next);
                if (update.docChanged) {
                    this.change(update);
                    this.box.hidden = isHugeText(next.doc);
                }
                if (folds) this.dropStrips();
                if (folds || (update.docChanged && next.doc.lines !== before.doc.lines)) this.readFolds(next);
                if (cm.syntaxTree(before) !== cm.syntaxTree(next) && !update.docChanged) this.colour();
                // The marks move with the text; what a key does to them is drawn together with the strokes.
                if (folds || editorMoved(update) || (!update.docChanged && editorMarks(before) !== editorMarks(next))) this.view.requestMeasure(this.measure);
            }

            readFolds(editorState) {
                const { doc } = editorState;
                const hidden = [];
                cm.foldedRanges(editorState).between(0, doc.length, (from, to) => {
                    const first = doc.lineAt(from).number + 1;
                    const last = doc.lineAt(Math.min(to, doc.length)).number;
                    if (last >= first) hidden.push([first, last]);
                });
                this.folds = MAP_MODEL.foldRows(hidden, doc.lines);
            }

            // The strips that show other text now. Lines more or less move everything behind them.
            change(update) {
                const { doc } = update.startState;
                update.changes.iterChangedRanges((from, to, newFrom, newTo) => {
                    const strip = Math.floor(this.folds.rowOf(doc.lineAt(from).number) / MINIMAP.strip);
                    const lines = doc.lineAt(to).number - doc.lineAt(from).number;
                    const same = lines === update.state.doc.lineAt(newTo).number - update.state.doc.lineAt(newFrom).number;
                    const end = Math.floor(this.folds.rowOf(doc.lineAt(to).number) / MINIMAP.strip);
                    this.strips.forEach((_, index) => { if (index >= strip && (index <= end || !same)) this.changed.add(index); });
                }, true);
                if (!this.late) this.late = setTimeout(() => this.soon(() => this.refresh(false)), MINIMAP_SOON_MS);
                clearTimeout(this.pause);
                this.pause = setTimeout(() => this.soon(() => this.refresh(true)), MINIMAP_PAUSE_MS);
            }

            // Between two frames, when nothing else is to do.
            soon(run) {
                const guarded = () => { if (minimaps.get(this.view) === this) run(); };
                if (typeof requestIdleCallback === 'function') requestIdleCallback(guarded, { timeout: 150 });
                else guarded();
            }

            refresh(all) {
                this.late = 0;
                if (all) this.strips.forEach((_, index) => this.changed.add(index));
                this.changed.forEach(index => this.strips.delete(index));
                this.changed.clear();
                this.painted = '';
                this.view.requestMeasure(this.measure);
            }

            // The parser has read on: strips that were painted before it was there get their colours.
            colour() {
                let any = false;
                this.strips.forEach((strip, index) => { if (!strip.parsed) any = this.strips.delete(index); });
                if (!any) return;
                this.painted = '';
                this.view.requestMeasure(this.measure);
            }

            dropStrips() {
                this.strips.clear();
                this.changed.clear();
                this.painted = '';
            }

            // The colours, or the size of a pixel, are other ones.
            restyle() {
                this.colors = null;
                this.dropStrips();
                this.markedBy = null;
                this.view.requestMeasure(this.measure);
            }

            /* ---- Where everything lies ---- */

            read() {
                const { view, box, folds } = this;
                const { doc } = view.state;
                const width = box.clientWidth;
                if (!width) return null;
                const { scrollDOM } = view;
                const dpr = window.devicePixelRatio || 1;
                const height = scrollDOM.clientHeight;
                const range = scrollDOM.scrollHeight - height;
                const line = view.defaultLineHeight;
                const end = view.lineBlockAt(doc.length).bottom;
                const rowAt = y => {
                    if (y < 0) return Math.max(-1, y / view.documentPadding.top);
                    if (y >= end) return folds.rows + (y - end) / line;
                    const block = view.lineBlockAtHeight(y);
                    return folds.rowOf(doc.lineAt(block.from).number) + Math.max(0, Math.min(1, (y - block.top) / block.height));
                };
                const above = scrollDOM.scrollTop * view.scaleY - view.documentPadding.top;
                // Whole pixels of the screen for a row, so that no row is a blur.
                const rowPixels = Math.max(2, Math.round(MINIMAP.row * dpr));
                return {
                    width, height, dpr, rowPixels, range,
                    layout: MAP_MODEL.mapLayout({
                        rows: folds.rows, head: MINIMAP.top, tail: view.documentPadding.bottom / line, height, rowHeight: rowPixels / dpr,
                        top: rowAt(above), bottom: rowAt(above + height * view.scaleY), scroll: range > 0 ? scrollDOM.scrollTop / range : 0
                    })
                };
            }

            write(seen) {
                this.seen = seen;
                if (!seen) return;
                const { width, height, dpr, rowPixels, range, layout } = seen;
                const offset = Math.round((layout.offset - MINIMAP.top) * dpr); // of the first row
                const size = [width, height, dpr].join(' ');
                if (this.size !== size) {
                    if (this.dpr !== dpr || this.width !== width) this.dropStrips();
                    Object.assign(this, { size, dpr, width, painted: '', markedBy: null });
                    [this.text, this.marks].forEach(canvas => {
                        canvas.width = Math.round(width * dpr);
                        canvas.height = Math.round(height * dpr);
                    });
                }
                this.slider.hidden = range < 2;
                this.slider.style.height = layout.sliderHeight.toFixed(2) + 'px';
                this.slider.style.transform = `translateY(${layout.sliderTop.toFixed(2)}px)`;
                const place = `${offset} ${layout.last}`;
                const marks = editorMarks(this.view.state);
                if (this.markedBy !== marks || this.markedAt !== place || this.markedFolds !== this.folds) {
                    Object.assign(this, { markedBy: marks, markedAt: place, markedFolds: this.folds });
                    this.inWindow(() => this.paintMarks(marks, offset, rowPixels, layout));
                }
                if (this.painted === place) return;
                this.painted = place;
                this.inWindow(() => this.paintText(offset, rowPixels, layout));
            }

            inWindow(run) {
                const [enter] = this.view.state.facet(inside);
                if (enter) enter(run);
            }

            /* ---- Painting ---- */

            color(name) {
                if (!this.colors) this.colors = new Map();
                if (!this.colors.has(name)) this.colors.set(name, resolveColor(name) || '#888888');
                return this.colors.get(name);
            }

            paintText(offset, rowPixels, { first, last }) {
                const context = this.text.getContext('2d');
                context.clearRect(0, 0, this.text.width, this.text.height);
                for (let index = Math.floor(first / MINIMAP.strip); index * MINIMAP.strip < last; index += 1) {
                    const strip = this.strips.get(index) || this.paintStrip(index, rowPixels);
                    context.drawImage(strip.canvas, 0, index * MINIMAP.strip * rowPixels - offset);
                }
                // The oldest go first. One that is needed again is painted again.
                for (const index of this.strips.keys()) {
                    if (this.strips.size <= MINIMAP.strips) break;
                    this.strips.delete(index);
                }
            }

            paintStrip(index, rowPixels) {
                const { view, folds, dpr } = this;
                const { doc, tabSize } = view.state;
                const { shownColumns } = EDITOR_LIMITS;
                const canvas = document.createElement('canvas');
                canvas.width = this.text.width;
                canvas.height = MINIMAP.strip * rowPixels;
                const context = canvas.getContext('2d');
                const lines = [];
                const last = Math.min(folds.rows, (index + 1) * MINIMAP.strip);
                for (let row = index * MINIMAP.strip; row < last; row += 1) {
                    const { from, to } = doc.line(folds.lineOf(row));
                    lines.push({ from, to: Math.min(to, from + shownColumns) });
                }
                const strokes = new Map();
                const thick = Math.max(1, Math.min(rowPixels - 1, Math.round(MINIMAP.stroke * dpr)));
                const spans = this.spansOf(lines);
                lines.forEach(({ from, to }, row) => {
                    const text = doc.sliceString(from, to);
                    if (!text) return;
                    while (spans.at < spans.length && spans[spans.at].to <= from) spans.at += 1;
                    const own = [];
                    for (let at = spans.at; at < spans.length && spans[at].from < to; at += 1) own.push(spans[at]);
                    MAP_MODEL.lineStrokes(text, own, from, tabSize, shownColumns).forEach(([column, width, role]) => {
                        if (!strokes.has(role)) strokes.set(role, []);
                        strokes.get(role).push([(MINIMAP.left + column * MINIMAP.column) * dpr, row * rowPixels, width * MINIMAP.column * dpr]);
                    });
                });
                strokes.forEach((list, role) => {
                    context.fillStyle = this.color('--cs-syn-' + role);
                    list.forEach(([x, y, width]) => context.fillRect(x, y, width, thick));
                });
                const strip = { canvas, parsed: !lines.length || cm.syntaxTreeAvailable(view.state, lines[lines.length - 1].to) };
                this.strips.set(index, strip);
                return strip;
            }

            // The colours of these lines. Lines that follow each other are read in one go, the rest of a long one is left out.
            spansOf(lines) {
                const spans = Object.assign([], { at: 0 });
                for (let index = 0; index < lines.length; index += 1) {
                    const { from } = lines[index];
                    while (index + 1 < lines.length && lines[index + 1].from === lines[index].to + 1) index += 1;
                    spans.push(...highlightLines(cm, this.view.state, from, lines[index].to));
                }
                return spans;
            }

            paintMarks(bySource, offset, rowPixels, { first, last }) {
                const { marks: canvas, dpr, folds } = this;
                const context = canvas.getContext('2d');
                context.clearRect(0, 0, canvas.width, canvas.height);
                const edge = canvas.width - Math.round(MINIMAP.edgeWidth * dpr);
                const side = edge - Math.round((MINIMAP.sideWidth + 1) * dpr);
                const places = { edge: [edge, canvas.width - edge], side: [side, Math.round(MINIMAP.sideWidth * dpr)], row: [0, side - Math.round(dpr)] };
                MAP_MODEL.markLayers(bySource).forEach(layer => {
                    const [x, width] = places[layer.place];
                    context.fillStyle = this.color(MARK_COLORS[layer.tone]);
                    context.globalAlpha = layer.place === 'row' && layer.tone !== 'current' ? 0.5 : 1;
                    MAP_MODEL.markRuns(layer, folds, first, last).forEach(([from, to]) => context.fillRect(x, from * rowPixels - offset, width, (to - from) * rowPixels));
                });
                context.globalAlpha = 1;
            }

            /* ---- Pointer ---- */

            press(event) {
                if (event.button || !this.seen) return;
                event.preventDefault();
                const { layout, rowPixels, dpr } = this.seen;
                const rect = this.box.getBoundingClientRect();
                const scale = this.box.clientHeight / rect.height || 1;
                const y = (event.clientY - rect.top) * scale;
                this.box.setPointerCapture(event.pointerId);
                this.grip = { y: event.clientY, scale, top: null };
                this.box.classList.add('is-dragging');
                if (y >= layout.sliderTop && y <= layout.sliderTop + layout.sliderHeight) return;
                const row = Math.max(0, Math.min(this.folds.rows - 1, Math.floor((y + layout.offset - MINIMAP.top) * dpr / rowPixels)));
                const { from } = this.view.state.doc.line(this.folds.lineOf(row));
                this.view.dispatch({ effects: cm.EditorView.scrollIntoView(from, { y: 'center' }) });
            }

            drag(event) {
                const { grip, seen, view } = this;
                if (!grip || !seen) return;
                if (grip.top === null) {
                    if (Math.abs(event.clientY - grip.y) < 2) return;
                    Object.assign(grip, { top: view.scrollDOM.scrollTop, layout: seen.layout });
                }
                view.scrollDOM.scrollTop = MAP_MODEL.scrollForDrag(grip.top, (event.clientY - grip.y) * grip.scale, grip.layout, seen.range);
            }

            release() {
                this.grip = null;
                this.box.classList.remove('is-dragging');
            }

            destroy() {
                clearTimeout(this.late);
                clearTimeout(this.pause);
                minimaps.delete(this.view);
                this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
                this.box.remove();
            }
        }, {
            // A line that is scrolled into view does not end below the minimap.
            provide: own => cm.EditorView.scrollMargins.of(view => {
                const map = view.plugin(own);
                return map && map.seen ? { right: map.seen.width } : null;
            })
        });
        return { inside, plugin };
    });

    registerSwitchedExtension('minimap', 'minimap', {
        order: 50,
        create(_tab, cm) {
            const { inside, plugin } = minimapParts(cm);
            return [inside.of(bind(run => run())), plugin];
        }
    });

    // The room it takes from the code, 0 without one.
    function minimapWidth(view) {
        const map = view && minimaps.get(view);
        return map ? map.box.offsetWidth : 0;
    }

    on('settings', () => state.openTabs.forEach(tab => editorViewsOf(tab).forEach(view => {
        const map = minimaps.get(view);
        if (map) map.restyle();
    })));

    // Small marks on the scroll bar of an editor: where in the file the matches and the problems are. Whoever has something to
    // show there gives it a name and the places in the text:
    //
    //   setScrollMarks(view, 'find', [positions, ascending])      an empty list takes the marks away
    //
    // How a name looks is in code-studio-editor.css, [data-scroll-marks="name"]: its colour and its part of the width. The
    // marks move with the text by themselves.

    const SCROLL_MARK_HEIGHT = 3;
    const scrollMarkPlugin = { cm: null, plugin: null };

    function scrollMarkExtension(cm) {
        if (scrollMarkPlugin.cm === cm) return scrollMarkPlugin.plugin;
        class ScrollMarks {
            constructor(view) {
                this.view = view;
                this.layers = new Map();
                this.box = document.createElement('div');
                this.box.className = 'cs-scroll-marks';
                this.box.setAttribute('aria-hidden', 'true');
                view.dom.append(this.box);
                this.measure = { key: this, read: () => this.read(), write: drawn => this.write(drawn) };
            }

            set(name, places) {
                const layer = this.layers.get(name);
                if (!places.length) {
                    if (!layer) return;
                    layer.element.remove();
                    this.layers.delete(name);
                    return;
                }
                if (layer) layer.places = places;
                else {
                    const element = document.createElement('i');
                    element.dataset.scrollMarks = name;
                    this.box.append(element);
                    this.layers.set(name, { places, element, drawn: '' });
                }
                this.view.requestMeasure(this.measure);
            }

            update(update) {
                if (!this.layers.size) return;
                if (update.docChanged) this.layers.forEach(layer => { layer.places = layer.places.map(place => update.changes.mapPos(place)); });
                if (update.docChanged || update.geometryChanged || update.heightChanged) this.view.requestMeasure(this.measure);
            }

            read() {
                const { scrollDOM } = this.view;
                const height = scrollDOM.clientHeight;
                const scale = height / Math.max(1, scrollDOM.scrollHeight);
                // A text without a scroll bar shows its places itself.
                const visible = scale < 1;
                const paths = visible ? Array.from(this.layers, ([name, layer]) => [name, this.path(layer.places, scale)]) : [];
                return { visible, height, width: Math.max(8, scrollDOM.offsetWidth - scrollDOM.clientWidth), paths };
            }

            // One rectangle for every row of pixels that has a mark. It jumps from row to row, not from mark to mark, so a letter
            // that is there fifty thousand times costs as much as the height of the editor.
            path(places, scale) {
                const { view } = this;
                const top = view.documentPadding.top;
                const last = view.state.doc.length;
                const rows = [];
                let index = 0;
                while (index < places.length) {
                    const block = view.lineBlockAt(Math.min(places[index], last));
                    const y = Math.floor((top + block.top + block.height / 2) * scale);
                    rows.push(Math.max(0, y - 1));
                    const next = view.lineBlockAtHeight((y + 1) / scale - top);
                    const from = Math.max(next.from, block.to + 1);
                    let high = places.length;
                    for (index += 1; index < high;) {
                        const middle = (index + high) >> 1;
                        if (places[middle] < from) index = middle + 1;
                        else high = middle;
                    }
                }
                return rows.map(row => `M0 ${row}h99v${SCROLL_MARK_HEIGHT}h-99z`).join('');
            }

            write({ visible, height, width, paths }) {
                this.box.hidden = !visible;
                this.box.style.height = height + 'px';
                this.box.style.width = width + 'px';
                for (const [name, path] of paths) {
                    const layer = this.layers.get(name);
                    if (!layer || layer.drawn === path) continue;
                    layer.drawn = path;
                    layer.element.style.clipPath = `path("${path}")`;
                }
            }

            destroy() {
                this.box.remove();
            }
        }
        return Object.assign(scrollMarkPlugin, { cm, plugin: cm.ViewPlugin.fromClass(ScrollMarks) }).plugin;
    }

    registerEditorExtension('scroll-marks', { create: (_tab, cm) => scrollMarkExtension(cm) });

    function setScrollMarks(view, name, places) {
        const marks = view && view.plugin && scrollMarkPlugin.plugin ? view.plugin(scrollMarkPlugin.plugin) : null;
        if (marks) marks.set(name, places);
    }

    // The problems of a file on the scroll bars of its editors.
    function markProblems(tab) {
        const views = (tab.views || []).filter(view => view && view.state);
        if (!views.length) return;
        const { doc } = views[0].state;
        const problems = problemsForFile(tab.path).filter(problem => problem.line >= 1 && problem.line <= doc.lines);
        const places = severity => Array.from(new Set(problems.filter(problem => problem.severity === severity).map(problem => problem.line))).sort((a, b) => a - b).map(line => doc.line(line).from);
        views.forEach(view => ['error', 'warning'].forEach(severity => setScrollMarks(view, severity, places(severity))));
    }

    on('problems', () => state.openTabs.filter(isSourceTab).forEach(markProblems));

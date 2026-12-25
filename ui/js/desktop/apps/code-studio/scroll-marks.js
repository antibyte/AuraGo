    // The marks of an editor on its scroll bar: where in the file the changes, the matches, the problems and the findings are.
    // Everything that setEditorMarks() got with a tone is drawn, here and in the minimap, at the same place and in the same
    // colour. Where a source lies is in minimap-model.js (edge, row, side), how that looks here in code-studio-editor.css,
    // [data-mark-place] and [data-cs-tone].

    const MAP_MODEL = window.CodeStudioMinimapModel;
    const SCROLL_MARK_HEIGHT = 3;
    // The colour of a tone, for the parts that draw on a canvas.
    const MARK_COLORS = {
        find: '--cs-warning', current: '--cs-text', add: '--cs-add', mod: '--cs-mod', del: '--cs-del', accent: '--cs-accent', ai: '--cs-ai',
        success: '--cs-success', info: '--cs-info', warning: '--cs-warning', danger: '--cs-danger'
    };
    const PROBLEM_TONES = { error: 'danger', warning: 'warning', info: 'info' };

    const scrollMarkPlugin = onceForEditor(cm => cm.ViewPlugin.fromClass(class {
        constructor(view) {
            this.view = view;
            this.elements = new Map();
            this.box = document.createElement('div');
            this.box.className = 'cs-scroll-marks';
            this.box.setAttribute('aria-hidden', 'true');
            view.dom.append(this.box);
            this.measure = { key: this, read: () => this.read(), write: drawn => this.write(drawn) };
            view.requestMeasure(this.measure);
        }

        update(update) {
            const changed = editorMarks(update.state) !== editorMarks(update.startState);
            if (changed || (this.elements.size && (update.docChanged || update.geometryChanged || update.heightChanged))) this.view.requestMeasure(this.measure);
        }

        read() {
            const { scrollDOM, state: editorState } = this.view;
            const height = scrollDOM.clientHeight;
            const scale = height / Math.max(1, scrollDOM.scrollHeight);
            const bar = scrollDOM.offsetWidth - scrollDOM.clientWidth;
            // A text without a scroll bar shows its places itself. A scroll bar without a width of its own lies over the
            // minimap, which has the same marks.
            const visible = scale < 1 && (bar > 0 || !minimapWidth(this.view));
            const layers = visible ? MAP_MODEL.markLayers(editorMarks(editorState)) : [];
            return { visible, height, width: Math.max(8, bar), paths: layers.map(layer => ({ layer, path: this.path(layer, scale) })) };
        }

        path(layer, scale) {
            const { view } = this;
            const { doc } = view.state;
            const top = view.documentPadding.top;
            const pixelOf = line => {
                const block = view.lineBlockAt(doc.line(Math.min(line, doc.lines)).from);
                return Math.floor((top + block.top + block.height / 2) * scale);
            };
            const lineAt = pixel => {
                const block = view.lineBlockAtHeight(pixel / scale - top);
                return doc.lineAt(block.from).number;
            };
            return MAP_MODEL.markPixels(layer, pixelOf, lineAt).map(([from, to]) => `M0 ${Math.max(0, from - 1)}h99v${to - from + SCROLL_MARK_HEIGHT}h-99z`).join('');
        }

        write({ visible, height, width, paths }) {
            this.box.hidden = !visible;
            if (!visible) return;
            this.box.style.height = height + 'px';
            this.box.style.width = width + 'px';
            const seen = new Set();
            paths.forEach(({ layer: { source, place, tone }, path }, index) => {
                const name = `${source} ${tone}`;
                seen.add(name);
                if (!this.elements.has(name)) {
                    const element = document.createElement('i');
                    Object.assign(element.dataset, { mark: source, markPlace: place, csTone: tone });
                    this.elements.set(name, { element, drawn: '' });
                }
                const entry = this.elements.get(name);
                if (entry.drawn !== path) entry.element.style.clipPath = `path("${entry.drawn = path}")`;
                const { children } = this.box; // In painting order.
                if (children[index] !== entry.element) this.box.insertBefore(entry.element, children[index] || null);
            });
            this.elements.forEach(({ element }, name) => {
                if (seen.has(name)) return;
                element.remove();
                this.elements.delete(name);
            });
        }

        destroy() {
            this.box.remove();
        }
    }));

    registerEditorExtension('scroll-marks', { create: (_tab, cm) => scrollMarkPlugin(cm) });

    // The problems of a file as marks. They go with the text until the list of the problems is a new one.
    function markProblems(tab) {
        if (tab.markedProblems === state.problems || !editorViewsOf(tab).length) return;
        const marks = problemsForFile(tab.path).map(({ line, severity }) => ({ line, tone: PROBLEM_TONES[severity] }));
        if (setEditorMarks(tab, 'problem', marks)) tab.markedProblems = state.problems;
    }

    on('editor-mount', ({ tab }) => markProblems(tab));
    on('problems', () => state.openTabs.filter(isSourceTab).forEach(markProblems));

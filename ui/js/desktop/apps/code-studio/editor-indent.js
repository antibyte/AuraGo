    // The guides of the indentation: one fine line for each step, as long as its block, and a stronger one for the block of
    // the caret. They are drawn over the empty columns in front of the code, not as a background of the lines. So they run
    // through wrapped lines, rows between the lines and folded blocks without a gap, and lie on whole pixels at every zoom.

    const INDENT_MODEL = window.CodeStudioIndentModel;
    const INDENT_READ = 400; // columns that are read; nobody indents further
    const INDENT_FAR = 5000; // lines between the caret and the view
    // Languages without brackets: a block ends where the indentation ends.
    const OFF_SIDE_LANGUAGES = new Set(['python', 'yaml', 'markdown', 'toml', '']);

    const indentGuideParts = onceForEditor(cm => {
        const tabOf = cm.Facet.define(); // () => { size, offSide } of the file in the editor
        const known = new WeakMap(); // by document: how deep its lines are

        function levelsOf(view) {
            const { doc, tabSize } = view.state;
            const [{ size, offSide }] = view.state.facet(tabOf).map(read => read());
            const name = [size, tabSize, offSide].join(' ');
            let levels = known.get(doc);
            if (!levels || levels.name !== name) {
                const text = line => {
                    const { from, to } = doc.line(line);
                    return doc.sliceString(from, Math.min(to, from + INDENT_READ));
                };
                levels = { name, lines: doc.lines, of: INDENT_MODEL.indentLevels({ text, lines: doc.lines, unit: size, tabSize, offSide }), blocks: new Map() };
                known.set(doc, levels);
            }
            return levels;
        }

        // A caret in view is asked again and again while somebody types: then only the lines in view are looked at. One far
        // away is asked once.
        function blockOf(levels, caret, first, last) {
            if (caret >= first && caret <= last) return INDENT_MODEL.caretBlock(levels.of, caret, first, last);
            if (Math.min(Math.abs(caret - first), Math.abs(caret - last)) > INDENT_FAR) return null;
            if (!levels.blocks.has(caret)) levels.blocks.set(caret, INDENT_MODEL.caretBlock(levels.of, caret, Math.max(1, caret - 2 * INDENT_FAR), Math.min(levels.lines, caret + 2 * INDENT_FAR)));
            return levels.blocks.get(caret);
        }

        // Whether a change of the text can move a guide without moving lines: in the indentation, or in front of the first word.
        function indentTouched({ changes, state: { doc } }) {
            let touched = false;
            changes.iterChangedRanges((_from, _to, from) => {
                const line = doc.lineAt(from);
                if (!/\S/.test(doc.sliceString(line.from, Math.min(from, line.from + INDENT_READ)))) touched = true;
            }, true);
            return touched;
        }

        const caretLine = ({ doc, selection }) => doc.lineAt(selection.main.head).number;

        // All guides of one tone are one path. One element for each would be dozens of new ones with every step of the wheel,
        // and the style sheets of the desktop make each of them dear.
        const SVG = 'http://www.w3.org/2000/svg';

        class Guides {
            constructor(bars, thick, active) {
                Object.assign(this, INDENT_MODEL.guideShape(bars, thick), { active });
            }

            eq(other) {
                return other.path === this.path && other.left === this.left && other.top === this.top && other.active === this.active;
            }

            draw() {
                const element = document.createElementNS(SVG, 'svg');
                if (this.active) element.setAttribute('class', 'is-active');
                element.append(document.createElementNS(SVG, 'path'));
                this.adjust(element);
                return element;
            }

            update(element, old) {
                if (old.active !== this.active) return false;
                this.adjust(element);
                return true;
            }

            adjust(element) {
                const { left, top, width, height, path } = this;
                element.style.cssText = `left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
                element.firstChild.setAttribute('d', path);
            }
        }

        const layer = cm.layer({
            above: true,
            class: 'cs-indent-guides',
            updateOnDocViewUpdate: false,
            update: update => editorMoved(update) || caretLine(update.startState) !== caretLine(update.state) || (update.docChanged && indentTouched(update))
                || update.startState.tabSize !== update.state.tabSize || update.startState.facet(cm.indentUnit) !== update.state.facet(cm.indentUnit),
            markers(view) {
                const { doc, tabSize } = view.state;
                if (isHugeText(doc) || !view.scrollDOM.clientWidth) return [];
                const levels = levelsOf(view);
                const rows = view.viewportLineBlocks.map(block => ({ line: doc.lineAt(block.from).number, top: block.top, bottom: block.bottom }));
                if (!rows.length) return [];
                const caret = caretLine(view.state);
                const block = blockOf(levels, caret, rows[0].line, rows[rows.length - 1].line);
                const inBlock = block && rows.map((row, place) => place).filter(place => rows[place].line >= block.from && rows[place].line <= block.to);
                const active = inBlock && inBlock.length ? { level: block.level, from: inBlock[0], to: inBlock[inBlock.length - 1] } : null;
                const runs = INDENT_MODEL.guideRuns(rows.map(row => levels.of(row.line)), active);
                const scroller = view.scrollDOM.getBoundingClientRect();
                const dpr = window.devicePixelRatio || 1;
                const whole = value => Math.round(value * dpr) / dpr;
                // In pixels of the screen: CodeMirror takes the scale of the window out of the layer again.
                const left = view.contentDOM.getBoundingClientRect().left - scroller.left + view.scrollDOM.scrollLeft * view.scaleX;
                const top = view.documentTop - scroller.top + view.scrollDOM.scrollTop * view.scaleY;
                const step = view.state.facet(tabOf)[0]().size * view.defaultCharacterWidth;
                const bars = runs.map(run => {
                    const y = whole(top + rows[run.from].top);
                    return { x: whole(left + run.column * step), y, height: whole(top + rows[run.to].bottom) - y, active: run.active };
                });
                const thick = Math.max(1, Math.round(dpr)) / dpr;
                return [false, true].map(own => new Guides(bars.filter(bar => bar.active === own), thick, own));
            }
        });
        return { tabOf, layer };
    });

    registerSwitchedExtension('indent-guides', 'indentGuides', {
        create(tab, cm) {
            const { tabOf, layer } = indentGuideParts(cm);
            return [tabOf.of(bind(() => {
                const { tabs, size } = tabIndent(tab);
                return { size: tabs ? editorSettings().tabSize : size, offSide: OFF_SIDE_LANGUAGES.has(tab.language) };
            })), layer];
        }
    });

    // A sample in front of each colour of the file. A click, or the command "Change color" at the caret, opens the colour
    // picker of the browser; the new colour is written the way the old one was, see color-model.js.
    //
    // Colours are looked for in the text that is in view. Then the syntax tree says whether it is one: a value in CSS, a whole
    // string in JavaScript, an attribute in HTML. SCSS and its relatives have no parser here, their lines are read alone.

    const COLOR_MODEL = window.CodeStudioColorModel;
    const COLOR_LANGUAGES = new Set(['css', 'html', 'xml', 'php', 'javascript', 'jsx', 'typescript', 'tsx']);
    const COLOR_LINE_FILES = /\.(scss|sass|less|styl)$/i;
    const COLOR_CANDIDATES = /#[\da-f]{3,8}(?![\w-])|(?<![\w-])(?:(?:rgb|hsl)a?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|(?<![\w$@.#-])[a-z]{3,20}(?![\w(-])/gi;
    // Names mean something else in these properties of CSS.
    const COLOR_NAMES_ELSEWHERE = /^(?:animation|font|grid|transition|will-change|counter|content|view-transition|container|src|page|list-style)/i;
    const COLORS_IN_VIEW = 500;

    const colorSwatchParts = onceForEditor(cm => {
        const byLine = cm.Facet.define({ combine: values => values.some(Boolean) });
        const pickable = cm.Facet.define({ combine: values => values[0] }); // { title, pick(view, place) } or null

        class Swatch extends cm.WidgetType {
            constructor(color, title) {
                super();
                Object.assign(this, { color, title });
            }

            eq(other) {
                return other.color === this.color && other.title === this.title;
            }

            toDOM(view) {
                const element = document.createElement('span');
                element.className = 'cs-swatch' + (this.title ? ' is-pickable' : '');
                element.style.setProperty('--cs-swatch', this.color);
                element.setAttribute('aria-hidden', 'true'); // The colour stands in the text, and a command changes it.
                if (!this.title) return element;
                element.title = this.title;
                element.addEventListener('mousedown', event => event.preventDefault());
                element.addEventListener('click', () => view.state.facet(pickable).pick(view, view.posAtDOM(element)));
                return element;
            }
        }

        // The word in front of a value: "fill" in fill="red", { fill: 'red' }, x.style.fill = 'red' and fill: string = 'red'.
        function keyOf(editorState, value) {
            let before = value.prevSibling;
            while (before && /^(?:Equals|Is|:|=|TypeAnnotation|[({])$/.test(before.name)) before = before.prevSibling;
            if (!before) return '';
            const text = editorState.doc.sliceString(Math.max(before.from, before.to - 60), before.to);
            const word = /([\w$-]+)["']?\]?$/.exec(text);
            return word ? word[1] : '';
        }

        function isValue(editorState, from, to, text) {
            const node = cm.syntaxTree(editorState).resolveInner(from, 1);
            const { name, parent } = node;
            if (name === 'ColorLiteral') return node.from === from;
            if (name === 'Callee') return parent.to === to;
            if (name === 'ValueName') {
                let rule = parent;
                while (rule && rule.name !== 'Declaration') rule = rule.parent;
                const property = rule && rule.firstChild;
                return !!property && node.to === to && !COLOR_NAMES_ELSEWHERE.test(editorState.doc.sliceString(property.from, property.to));
            }
            const quoted = node.from === from - 1 && node.to === to + 1;
            if (/^(?:String|TemplateString|JSXAttributeValue)$/.test(name) && quoted) {
                // '#add' and 'red' are colours only where one is expected.
                return (!/^(?:#[a-f]+|[a-z]+)$/i.test(text)) || COLOR_MODEL.isColorKey(keyOf(editorState, node));
            }
            if (/^(?:Unquoted)?AttributeValue$/.test(name) && (quoted || (node.from === from && node.to === to))) {
                const key = keyOf(editorState, node);
                return COLOR_MODEL.isColorKey(key) || (/^(?:content|value)$/i.test(key) && !/^[a-z]+$/i.test(text));
            }
            return false;
        }

        // [{ from, to, text }] between two places.
        function colorsIn(editorState, from, to) {
            const { doc } = editorState;
            const found = [];
            if (editorState.facet(byLine)) {
                for (let line = doc.lineAt(from); ; line = doc.line(line.number + 1)) {
                    if (line.length <= EDITOR_LIMITS.shownColumns * 10) COLOR_MODEL.lineColors(line.text).forEach(color => found.push({ from: line.from + color.from, to: line.from + color.to }));
                    if (line.to >= to || line.number === doc.lines) break;
                }
            } else {
                const text = doc.sliceString(from, to);
                for (const match of text.matchAll(COLOR_CANDIDATES)) {
                    if (!COLOR_MODEL.isColor(match[0]) && !COLOR_MODEL.isColorName(match[0])) continue;
                    const start = from + match.index;
                    if (isValue(editorState, start, start + match[0].length, match[0])) found.push({ from: start, to: start + match[0].length });
                    if (found.length >= COLORS_IN_VIEW) break;
                }
            }
            return found.map(color => ({ ...color, text: doc.sliceString(color.from, color.to) }));
        }

        function swatches(view) {
            if (isHugeText(view.state.doc)) return cm.Decoration.none;
            const { title } = view.state.facet(pickable);
            const builder = new cm.RangeSetBuilder();
            let end = -1;
            for (const { from, to } of view.visibleRanges) {
                for (const color of colorsIn(view.state, from, to)) {
                    if (color.from <= end) continue;
                    builder.add(color.from, color.from, cm.Decoration.widget({ widget: new Swatch(color.text, title), side: -1 }));
                    end = color.from;
                }
            }
            return builder.finish();
        }

        const plugin = cm.ViewPlugin.fromClass(class {
            constructor(view) { this.decorations = swatches(view); }

            update(update) {
                if (update.docChanged || update.viewportChanged || cm.syntaxTree(update.startState) !== cm.syntaxTree(update.state)) this.decorations = swatches(update.view);
            }
        }, { decorations: own => own.decorations });

        // The colour that begins at a place, or the one that the caret is in or beside.
        function colorAt(editorState, place) {
            const line = editorState.doc.lineAt(place);
            const from = Math.max(line.from, place - 200);
            return colorsIn(editorState, from, Math.min(line.to, place + 200)).find(color => color.from <= place && color.to >= place) || null;
        }

        return { byLine, pickable, plugin, colorAt };
    });

    const hasColors = tab => COLOR_LANGUAGES.has(tab.language) || COLOR_LINE_FILES.test(tab.path);

    registerSwitchedExtension('color-swatches', 'colorSwatches', {
        create(tab, cm) {
            if (!hasColors(tab)) return [];
            const { byLine, pickable, plugin } = colorSwatchParts(cm);
            return [
                byLine.of(!COLOR_LANGUAGES.has(tab.language)),
                pickable.of({ title: canWrite() ? tr('codeStudio.changeColor', 'Change color') : '', pick: bind(pickColor) }),
                plugin
            ];
        }
    });

    // As #rrggbb. What the model cannot read, the page paints.
    function colorAsHex(text) {
        const color = COLOR_MODEL.parseColor(text);
        if (color) return COLOR_MODEL.toHex(color);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.fillStyle = text.replace(/\/[^)]*/, ''); // without its transparency
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
        return COLOR_MODEL.toHex({ r, g, b });
    }

    // Opens the picker at a colour. The text changes once, when it closes, so one "undo" brings the old colour back.
    function pickColor(view, place) {
        const { colorAt } = colorSwatchParts(state.cmModule);
        const color = canWrite() && !view.state.readOnly ? colorAt(view.state, place) : null;
        if (!color) return;
        closeColorPicker();
        const at = view.coordsAtPos(color.from, 1);
        const input = document.createElement('input');
        input.type = 'color';
        input.className = 'cs-swatch-input';
        input.value = colorAsHex(color.text);
        input.setAttribute('aria-label', tr('codeStudio.changeColor', 'Change color'));
        if (at) input.style.cssText = `left:${at.left}px;top:${at.top}px;height:${at.bottom - at.top}px`;
        state.colorInput = input;
        input.addEventListener('change', bind(() => {
            const now = view.state.doc.sliceString(color.from, color.to);
            const text = COLOR_MODEL.writeColor(color.text, input.value);
            // Somebody else may have changed the file while the picker was open.
            if (view.dom.isConnected && now === color.text && text !== now && canWrite()) {
                view.dispatch({ changes: { from: color.from, to: color.to, insert: text }, selection: { anchor: color.from + text.length }, userEvent: 'input.color' });
            }
            closeColorPicker();
            view.focus();
        }));
        // The window of the system for colours takes the focus from the whole page, and the field has to stay then.
        input.addEventListener('blur', bind(() => { if (document.hasFocus()) closeColorPicker(); }));
        input.addEventListener('keydown', bind(event => { // Closed without a choice: a letter goes into the text again.
            if (event.key.length > 1) event.preventDefault();
            closeColorPicker();
            view.focus();
        }));
        document.body.append(input);
        input.focus({ preventScroll: true });
        input.click();
    }

    function closeColorPicker() {
        const { colorInput } = state;
        state.colorInput = null;
        if (colorInput) colorInput.remove();
    }

    // The editor whose caret is in a colour or beside one, for the keyboard.
    function editorInColor() {
        const tab = activeTab();
        const view = isSourceTab(tab) && hasColors(tab) && editorSettings().colorSwatches ? focusedEditorView(tab) : null;
        const parts = view && view.state ? colorSwatchParts(state.cmModule) : null;
        return parts && parts.colorAt(view.state, view.state.selection.main.head) ? view : null;
    }

    registerStudioCommands('edit', [
        ['change-color', () => tr('codeStudio.changeColor', 'Change color'), {
            icon: 'swatch', words: ['color picker', 'pick color', 'farbe wählen', 'farbauswahl', 'farbwähler'], writes: true, needsFile: true, why: () => tr('codeStudio.noColorHere', 'No color at the cursor'),
            when: () => !!editorInColor(), run: () => { const view = editorInColor(); pickColor(view, view.state.selection.main.head); }
        }]
    ]);

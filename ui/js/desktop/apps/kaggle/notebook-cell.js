// KaggleNotebookCells: the cell list of the notebook editor. It draws cells and reports what the user wants;
// the editor (kaggle-notebook.js) owns the document and tells the list what changed. Cells are inserted,
// moved and removed in place, so every other editor keeps its focus and undo history.
(function () {
    'use strict';

    const KEYWORDS = new Set(('and as assert async await break case class continue def del elif else except finally for from global ' +
        'if import in is lambda match nonlocal not or pass raise return try while with yield').split(' '));
    const NODES = {
        Comment: 'comment', String: 'string', FormatString: 'string', FormatReplacement: 'plain', Number: 'number',
        Boolean: 'atom', None: 'atom', self: 'atom', Decorator: 'meta',
        ArithOp: 'operator', BitOp: 'operator', CompareOp: 'operator', AssignOp: 'operator', UpdateOp: 'operator',
        ATXHeading1: 'heading', ATXHeading2: 'heading', ATXHeading3: 'heading', ATXHeading4: 'heading', ATXHeading5: 'heading', ATXHeading6: 'heading',
        SetextHeading1: 'heading', SetextHeading2: 'heading', StrongEmphasis: 'strong', Emphasis: 'emphasis', InlineCode: 'string', FencedCode: 'string',
        CodeBlock: 'string', Link: 'link', URL: 'link', HeaderMark: 'comment', ListMark: 'keyword', QuoteMark: 'comment'
    };

    // The class of one syntax node, or ''. Names are those of the Lezer Python and Markdown grammars.
    function tokenClass(node, text) {
        const name = node.name;
        if (KEYWORDS.has(name)) return 'keyword';
        if (name === 'VariableName' || name === 'PropertyName') {
            const parent = node.node.parent;
            if (parent?.name === 'FunctionDefinition') return 'function';
            if (parent?.name === 'ClassDefinition') return 'class';
            if (name === 'VariableName') {
                if (parent?.name === 'CallExpression' && parent.from === node.from) return 'function';
                return text.sliceString(node.from, node.to) === 'self' ? 'atom' : '';
            }
            const call = parent?.parent;
            return call?.name === 'CallExpression' && call.from === parent.from ? 'function' : 'property';
        }
        return NODES[name] || '';
    }

    // Token colours come from CSS classes, so a theme switch recolours open editors without touching them.
    function highlighter(cm) {
        function build(view) {
            const ranges = [];
            const tree = cm.syntaxTree(view.state);
            for (const { from, to } of view.visibleRanges) {
                tree.iterate({
                    from,
                    to,
                    enter(node) {
                        const token = tokenClass(node, view.state.doc);
                        if (token && node.to > node.from) ranges.push(cm.Decoration.mark({ class: 'kg-tok-' + token }).range(node.from, node.to));
                    }
                });
            }
            return cm.Decoration.set(ranges, true);
        }
        return cm.ViewPlugin.fromClass(class {
            constructor(view) {
                this.decorations = build(view);
            }
            update(update) {
                if (update.docChanged || update.viewportChanged || cm.syntaxTree(update.startState) !== cm.syntaxTree(update.state)) this.decorations = build(update.view);
            }
        }, { decorations: plugin => plugin.decorations });
    }

    function create({ kit, model, outputs, blocked, on }) {
        const h = kit.h;
        const t = (key, ...args) => kit.t(key, ...args);
        const views = new Map();
        let mirror = null;
        let selected = null;
        let lastDelete = 0;
        let ticker = null;

        const list = h('div', { class: 'kg-cells' });
        const hint = h('p', { class: 'kg-nb-empty', text: t('empty_notebook'), hidden: true });

        // A command button. A missing grant disables it and becomes its explanation.
        function control({ icon, text, label, action, grant, run, className = 'kg-btn is-quiet is-icon is-small' }) {
            const reason = grant ? blocked(grant) : '';
            const button = h('button', { type: 'button', class: className, title: reason || label, 'aria-label': label, data: action ? { action } : null },
                icon ? kit.icon(icon) : null, text ? h('span', { class: 'kg-btn-label', text }) : null);
            if (reason) {
                button.disabled = true;
                button.dataset.blocked = 'true';
            }
            button.addEventListener('click', event => {
                event.stopPropagation();
                run(button);
            });
            return button;
        }

        function insertBar(index) {
            const add = (kind, action, text, label) => control({ icon: 'plus', text, label, action, grant: 'write', className: 'kg-insert-btn', run: () => on.insert(kind, index()) });
            return h('div', { class: 'kg-insert' },
                add('code', 'add_code', t('nb_cell_code'), t('add_code')),
                add('markdown', 'add_markdown', t('nb_cell_text'), t('add_markdown')));
        }

        const endBar = insertBar(() => views.size);
        endBar.classList.add('is-end');
        list.append(hint, endBar);

        const indexOf = view => on.doc().cells.indexOf(view.cell);
        const ordered = () => on.doc().cells.map(cell => views.get(cell.id)).filter(Boolean);

        // ---- editors ------------------------------------------------------------------------------------------------

        function makeEditor(view) {
            const { cell } = view;
            const code = cell.cell_type === 'code';
            const change = value => on.change(cell, value);
            if (!mirror) {
                const input = h('textarea', { class: 'kg-plain', spellcheck: code ? 'false' : null });
                input.value = model.sourceOf(cell);
                const grow = () => { input.rows = Math.max(1, input.value.split('\n').length); };
                input.addEventListener('input', () => {
                    grow();
                    change(input.value);
                });
                grow();
                view.source.append(input);
                view.editor = { focus: () => input.focus({ preventScroll: true }), content: input, destroy() {} };
            } else {
                const key = (combo, run) => ({ key: combo, run: () => { run(); return true; } });
                const instance = new mirror.EditorView({
                    parent: view.source,
                    state: mirror.EditorState.create({
                        doc: model.sourceOf(cell),
                        extensions: [
                            mirror.lineNumbers(), mirror.history(), mirror.bracketMatching(), mirror.closeBrackets(), mirror.indentOnInput(),
                            mirror.indentUnit.of('    '), mirror.EditorState.tabSize.of(4), mirror.EditorView.lineWrapping,
                            mirror.keymap.of([
                                key('Shift-Enter', () => on.run(cell, 'advance')),
                                key('Mod-Enter', () => on.run(cell, 'stay')),
                                ...mirror.closeBracketsKeymap,
                                key('Escape', () => leaveEditor(view)),
                                ...mirror.historyKeymap, ...mirror.defaultKeymap, mirror.indentWithTab
                            ]),
                            code ? mirror.python() : mirror.markdown(),
                            highlighter(mirror),
                            mirror.autocompletion({ override: code ? [on.complete] : undefined }),
                            mirror.EditorView.updateListener.of(update => { if (update.docChanged) change(update.state.doc.toString()); })
                        ]
                    })
                });
                view.editor = { focus: () => instance.focus(), content: instance.contentDOM, destroy: () => instance.destroy() };
            }
            label(view);
        }

        function label(view) {
            const position = indexOf(view) + 1;
            const name = (view.cell.cell_type === 'code' ? 'Python' : 'Markdown') + ' · ' + position;
            view.editor?.content.setAttribute('aria-label', name);
            view.article.setAttribute('aria-label', t('nb_cell_position', position, view.cell.cell_type === 'code' ? t('nb_cell_code') : t('nb_cell_text')));
        }

        function leaveEditor(view) {
            if (view.cell.cell_type === 'markdown') render(view);
            view.article.focus({ preventScroll: true });
        }

        // ---- Markdown -----------------------------------------------------------------------------------------------

        function render(view) {
            if (view.cell.cell_type !== 'markdown' || !view.preview) return;
            const source = model.sourceOf(view.cell);
            const body = source.trim()
                ? (window.markdownit ? kit.markdown(source) : h('div', { class: 'kg-prose is-raw', text: source }))
                : h('p', { class: 'kg-md-empty', text: t('nb_empty_text_cell') });
            view.preview.replaceChildren(body);
            view.preview.hidden = false;
            view.source.hidden = true;
            view.article.classList.remove('is-editing');
        }

        function edit(view) {
            if (view.cell.cell_type === 'markdown') {
                view.preview.hidden = true;
                view.source.hidden = false;
                view.article.classList.add('is-editing');
                if (!view.editor) makeEditor(view);
            }
            view.editor?.focus();
        }

        // ---- one cell -------------------------------------------------------------------------------------------------

        function build(cell) {
            const code = cell.cell_type === 'code';
            const view = { cell, editor: null, outputs: null, preview: null, started: 0 };
            const article = h('article', { class: 'kg-cell', tabindex: '-1', data: { cellId: cell.id, type: code ? 'code' : 'text', running: 'false' } });
            view.article = article;
            const gutter = h('div', { class: 'kg-gut' });
            if (code) {
                view.runButton = control({ icon: 'play', label: t('run_cell'), action: 'run_cell', grant: 'local', className: 'kg-run', run: () => (view.article.dataset.running === 'true' ? on.interrupt() : on.run(cell, 'stay')) });
                view.count = h('span', { class: 'kg-execution-count' });
                view.elapsed = h('span', { class: 'kg-elapsed', hidden: true });
                gutter.append(view.runButton, view.count, view.elapsed);
            }
            view.up = control({ icon: 'up', label: t('up'), action: 'up', grant: 'write', run: () => on.move(view.cell, -1) });
            view.down = control({ icon: 'chevron_down', label: t('down'), action: 'down', grant: 'write', run: () => on.move(view.cell, 1) });
            const type = control({
                icon: code ? 'file' : 'api', label: code ? t('nb_to_text') : t('nb_to_code'), action: 'change_type', grant: 'write',
                run: () => on.setType(view.cell, code ? 'markdown' : 'code')
            });
            view.clear = control({ icon: 'close', label: t('clear_output'), action: 'clear_output', grant: 'write', run: () => on.clearOutputs(view.cell) });
            view.clear.hidden = true;
            const remove = control({ icon: 'trash', label: t('remove_cell'), action: 'remove_cell', grant: 'write', run: () => on.remove(view.cell) });
            const more = control({ icon: 'more', label: t('nb_more_actions'), action: 'cell_more', run: button => menu(view, button) });
            const tools = h('div', { class: 'kg-cell-tools' }, view.up, view.down, type, view.clear, remove, more);
            view.source = h('div', { class: 'kg-cell-editor' });
            const main = h('div', { class: 'kg-cell-main' }, tools);
            if (!code) {
                view.preview = h('div', { class: 'kg-md' });
                view.preview.addEventListener('dblclick', event => {
                    if (!event.target.closest('a')) edit(view);
                });
                main.append(view.preview);
            }
            main.append(view.source);
            if (code) {
                const box = h('div', { class: 'kg-outputs' });
                main.append(box);
                view.outputs = outputs.mount(box);
            }
            article.append(insertBar(() => indexOf(view)), h('div', { class: 'kg-cell-row' }, gutter, main));
            article.addEventListener('focusin', () => select(view.cell.id));
            article.addEventListener('pointerdown', () => select(view.cell.id));
            article.addEventListener('keydown', event => keys(view, event));
            return view;
        }

        // Fills a view that is already in the document, so sizes and theme colours can be read.
        function fill(view) {
            if (view.cell.cell_type === 'markdown') render(view);
            else {
                if (!view.editor) makeEditor(view);
                view.outputs?.sync(view.cell);
                refresh(view.cell);
            }
        }

        function menu(view, anchor) {
            const code = view.cell.cell_type === 'code';
            const write = blocked('write');
            kit.menu(anchor, [
                code ? { key: 'run_cell', icon: 'play', reason: blocked('local'), run: () => on.run(view.cell, 'stay') } : { key: 'nb_edit_text', icon: 'file', run: () => edit(view) },
                { key: 'nb_insert_above', icon: 'plus', reason: write, run: () => on.insert('code', indexOf(view)) },
                { key: 'nb_insert_below', icon: 'plus', reason: write, run: () => on.insert('code', indexOf(view) + 1) },
                { key: 'up', icon: 'up', reason: write, run: () => on.move(view.cell, -1) },
                { key: 'down', icon: 'chevron_down', reason: write, run: () => on.move(view.cell, 1) },
                { key: code ? 'nb_to_text' : 'nb_to_code', icon: code ? 'file' : 'api', reason: write, run: () => on.setType(view.cell, code ? 'markdown' : 'code') },
                view.cell.outputs?.length ? { key: 'clear_output', icon: 'close', reason: write, run: () => on.clearOutputs(view.cell) } : null,
                { key: 'remove_cell', icon: 'trash', danger: true, reason: write, run: () => on.remove(view.cell) }
            ]);
        }

        // ---- keyboard -------------------------------------------------------------------------------------------------

        function keys(view, event) {
            if (event.defaultPrevented || event.isComposing) return;
            const inPlain = event.target.classList.contains('kg-plain');
            if (event.key === 'Enter' && (event.shiftKey || event.ctrlKey || event.metaKey)) {
                if (event.target !== view.article && !inPlain) return;
                event.preventDefault();
                on.run(view.cell, event.shiftKey ? 'advance' : 'stay');
                return;
            }
            if (event.key === 'Escape' && inPlain) {
                event.preventDefault();
                event.stopPropagation();
                leaveEditor(view);
                return;
            }
            // Command mode: only while the cell itself holds the focus, never while typing or on a button.
            if (event.target !== view.article || event.ctrlKey || event.metaKey || event.altKey) return;
            const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
            const index = indexOf(view);
            const step = delta => {
                const next = on.doc().cells[index + delta];
                if (next) focusCell(next.id, 'command');
            };
            const commands = {
                Enter: () => edit(view),
                ArrowUp: () => step(-1),
                ArrowDown: () => step(1),
                k: () => step(-1),
                j: () => step(1),
                a: () => blocked('write') || on.insert('code', index, 'command'),
                b: () => blocked('write') || on.insert('code', index + 1, 'command'),
                m: () => blocked('write') || on.setType(view.cell, 'markdown', 'command'),
                y: () => blocked('write') || on.setType(view.cell, 'code', 'command'),
                d: () => {
                    const now = Date.now();
                    if (now - lastDelete < 800 && !blocked('write')) {
                        lastDelete = 0;
                        on.remove(view.cell);
                    } else lastDelete = now;
                }
            };
            if (key !== 'd') lastDelete = 0;
            if (!commands[key]) return;
            event.preventDefault();
            commands[key]();
        }

        function select(id) {
            if (selected === id) return;
            const previous = views.get(selected);
            if (previous) {
                previous.article.classList.remove('is-selected');
                if (previous.cell.cell_type === 'markdown' && previous.article.classList.contains('is-editing')) render(previous);
            }
            selected = id;
            views.get(id)?.article.classList.add('is-selected');
        }

        function focusCell(id, mode = 'edit') {
            const view = views.get(id);
            if (!view) return;
            select(id);
            if (mode === 'edit') edit(view);
            else view.article.focus({ preventScroll: true });
            view.article.scrollIntoView({ block: 'nearest' });
        }

        // ---- structure ----------------------------------------------------------------------------------------------

        // Positions, labels and the move buttons follow the document after every structural change.
        function renumber() {
            const all = ordered();
            all.forEach((view, index) => {
                label(view);
                if (view.up.dataset.blocked !== 'true') view.up.disabled = index === 0;
                if (view.down.dataset.blocked !== 'true') view.down.disabled = index === all.length - 1;
            });
            hint.hidden = on.doc().cells.length > 0;
        }

        function place(view) {
            const next = on.doc().cells[indexOf(view) + 1];
            list.insertBefore(view.article, (next && views.get(next.id)?.article) || endBar);
        }

        function add(cell) {
            const view = build(cell);
            views.set(cell.id, view);
            place(view);
            fill(view);
            renumber();
            return view;
        }

        function refresh(cell) {
            const view = views.get(cell.id);
            if (!view || view.cell.cell_type !== 'code') return;
            view.clear.hidden = !view.cell.outputs?.length;
            view.count.textContent = view.cell.execution_count == null ? '' : String(view.cell.execution_count);
        }

        function tick() {
            let running = false;
            for (const view of views.values()) {
                if (!view.started) continue;
                running = true;
                const seconds = Math.floor((Date.now() - view.started) / 1000);
                view.elapsed.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
                view.elapsed.hidden = seconds < 1;
            }
            if (!running) {
                clearInterval(ticker);
                ticker = null;
            }
        }

        // state: false, 'queued' (waiting for the kernel) or 'running'.
        function setRunning(id, state) {
            const view = views.get(id);
            if (!view || view.cell.cell_type !== 'code') return;
            const running = state === 'running';
            const changed = (view.article.dataset.running === 'true') !== running;
            view.article.dataset.running = String(running);
            view.article.dataset.queued = String(state === 'queued');
            view.article.setAttribute('aria-busy', String(!!state));
            // The button of the running cell interrupts it, a waiting one has nothing to offer.
            if (view.runButton.dataset.blocked !== 'true') {
                const label = t(running ? 'interrupt' : state ? 'nb_cell_waiting' : 'run_cell');
                view.runButton.disabled = state === 'queued';
                view.runButton.title = label;
                view.runButton.setAttribute('aria-label', label);
                if (changed) view.runButton.replaceChildren(kit.icon(running ? 'stop' : 'play'));
            }
            if (!running) {
                view.started = 0;
                view.elapsed.hidden = true;
                return;
            }
            if (!view.started) view.started = Date.now();
            if (!ticker) ticker = setInterval(tick, 500);
        }

        function destroy(view) {
            view.editor?.destroy();
            view.outputs?.dispose();
            view.article.remove();
        }

        return {
            element: list,
            setEditor(module) { mirror = module; },
            reset() {
                views.forEach(destroy);
                views.clear();
                selected = null;
                for (const cell of on.doc().cells) {
                    const view = build(cell);
                    views.set(cell.id, view);
                    list.insertBefore(view.article, endBar);
                    fill(view);
                }
                renumber();
            },
            add,
            // Takes a cell out of the list but keeps its editor, so undo brings back the typing history too.
            detach(id) {
                const view = views.get(id);
                if (!view) return null;
                views.delete(id);
                if (selected === id) selected = null;
                view.article.classList.remove('is-selected');
                view.article.remove();
                renumber();
                return view;
            },
            attach(view) {
                views.set(view.cell.id, view);
                place(view);
                view.outputs?.sync(view.cell);
                refresh(view.cell);
                renumber();
            },
            discard(view) {
                if (view && views.get(view.cell.id) !== view) destroy(view);
            },
            replace(cell) {
                const old = views.get(cell.id);
                if (old) {
                    views.delete(cell.id);
                    destroy(old);
                }
                if (selected === cell.id) selected = null;
                add(cell);
            },
            // The focused article stays where it is in the document; its neighbour jumps over it.
            moved(cell, delta) {
                const view = views.get(cell.id);
                const neighbour = views.get(on.doc().cells[on.doc().cells.indexOf(cell) - delta]?.id);
                if (!view || !neighbour) return;
                list.insertBefore(neighbour.article, delta < 0 ? view.article.nextSibling : view.article);
                renumber();
                view.article.scrollIntoView({ block: 'nearest' });
            },
            render(id) {
                const view = views.get(id);
                if (view) render(view);
            },
            focus: focusCell,
            selected: () => (views.has(selected) ? selected : null),
            refresh,
            sync(cell) {
                const view = views.get(cell.id);
                if (!view) return;
                view.outputs?.sync(view.cell);
                refresh(view.cell);
            },
            setRunning,
            dispose() {
                clearInterval(ticker);
                ticker = null;
                views.forEach(destroy);
                views.clear();
            }
        };
    }

    window.KaggleNotebookCells = { create };
})();

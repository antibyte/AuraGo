// WasBas IDE editor (Part 0 §8.1). WasBasIDE.createEditor(host, options) loads the shared CodeMirror bundle (a dynamic
// import, no global), waits for the reference document (WasBasIDE.reference from wasbas-check.js) and builds one
// EditorView in host:
// - the WasBas language mode (WasBasIDE.lang.support, wasbas-lang.js), lint gutter, folding, bracket matching, search;
// - live check, completion, hover, go-to-definition and format from WasBasIDE.createChecker (wasbas-check.js) when
//   that script is loaded; without it the editor still edits, with no marks;
// - a theme that follows the desktop scheme (like storymaker-code.js and Code Studio), swapped when the body's
//   data-theme, data-fruity-mode or data-scheme changes;
// - one editor state per file path, so switching files keeps undo history, selection and folds;
// - F1 (onHelp with the word at the cursor, for the handbook), F5 (onRequestRun), F12 (go to definition),
//   Shift+Alt+F (format), Ctrl+Space (completion);
// - a status pill in the editor corner (checking, problem count, short notices), styled by the editor theme.
// When the bundle cannot load, host shows wasbas.editor.load_failed and the promise rejects. Classic script.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    const CODEMIRROR_URL = '/js/vendor/codemirror-bundle.esm.js';
    const FLASH_MS = 2500;
    const CHECKING_DELAY_MS = 200;
    const MONO = 'var(--vd-mat-mono-font, var(--ds-font-mono, ui-monospace, SFMono-Regular, Consolas, monospace))';
    let codeMirrorPromise = null;

    // helpWord is the handbook lookup word at the cursor for F1 (handbook Part 0 section 8). It follows the checker's
    // word rules and lower-cases the word. A trailing $ stays, the other type suffixes go, and a member access a.b
    // stays one word. It returns '' when the cursor is not on a word or wasbas-check.js is missing.
    function helpWord(state) {
        const wordAt = IDE.checkInternal && typeof IDE.checkInternal.wordAt === 'function' ? IDE.checkInternal.wordAt : null;
        if (!wordAt || !state) return '';
        const pos = state.selection.main.head;
        const line = state.doc.lineAt(pos);
        const text = line.text;
        const hit = wordAt(text, pos - line.from);
        if (!hit || !hit.text) return '';
        const bare = word => word.replace(/[%!#]$/, '');
        let word = bare(hit.text);
        if (hit.from > 0 && text[hit.from - 1] === '.') {
            const prev = wordAt(text, hit.from - 1);
            if (prev && prev.to === hit.from - 1) word = bare(prev.text) + '.' + word;
        } else if (text[hit.to] === '.') {
            const next = wordAt(text, hit.to + 1);
            if (next && next.from === hit.to + 1) word += '.' + bare(next.text);
        }
        return word.toLowerCase();
    }

    // loadCodeMirror imports the bundle once; a failed import is retried on the next call. The import runs inside a
    // promise callback, so an environment without dynamic import rejects instead of throwing.
    function loadCodeMirror() {
        if (!codeMirrorPromise) {
            codeMirrorPromise = Promise.resolve().then(() => import(CODEMIRROR_URL)).catch(error => {
                codeMirrorPromise = null;
                throw error;
            });
        }
        return codeMirrorPromise;
    }

    function fill(text, vars) {
        let out = String(text);
        for (const [name, value] of Object.entries(vars || {})) out = out.split('{{' + name + '}}').join(String(value)).split('{' + name + '}').join(String(value));
        return out;
    }

    function clear(node) {
        while (node.firstChild) node.removeChild(node.firstChild);
    }

    // The shell theme decides between the light and the dark syntax palette, like Storymaker and Code Studio.
    function lightScheme() {
        const body = document.body;
        if (!body) return false;
        if (body.dataset.scheme) return body.dataset.scheme === 'light';
        if (body.dataset.theme === 'fruity') return body.dataset.fruityMode !== 'dark';
        return body.dataset.theme === 'light';
    }

    // loadReference -> the reference document, or null when wasbas-check.js is missing or the request fails. The editor
    // then works without keyword, type and builtin names.
    function loadReference(o) {
        if (typeof IDE.reference !== 'function' || typeof o.api !== 'function') return Promise.resolve(null);
        return Promise.resolve().then(() => IDE.reference(o.api, o.lang)).catch(() => null);
    }

    // theme styles the editor from the desktop tokens, plus the status pill and the hover/completion info blocks that
    // wasbas-check.js builds (.wb-cm-info*). It sits in the scheme compartment, so dark follows the desktop.
    function theme(cm, light) {
        return cm.EditorView.theme({
            '&': { height: '100%', fontSize: '13px', backgroundColor: 'var(--vd-mat-well-color, var(--vd-theme-app-bg))', color: 'var(--vd-text)' },
            '.cm-scroller': { fontFamily: MONO, lineHeight: '1.5' },
            '.cm-content': { caretColor: 'var(--vd-accent)' },
            '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--vd-accent)', borderLeftWidth: '2px' },
            '.cm-gutters': { backgroundColor: 'var(--vd-mat-side-color, var(--vd-theme-panel-bg))', color: 'var(--vd-theme-muted)', borderRight: '1px solid var(--vd-theme-border)' },
            '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--vd-accent) 8%, transparent)' },
            '.cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--vd-accent) 12%, transparent)' },
            '&.cm-focused': { outline: 'var(--ds-focus-ring-width, 2px) solid var(--ds-color-border-focus)', outlineOffset: '-2px' },
            '.cm-tooltip': { backgroundColor: 'var(--vd-theme-panel-bg-strong)', color: 'var(--vd-text)', border: '1px solid var(--vd-theme-border)' },
            '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'color-mix(in srgb, var(--vd-accent) 24%, transparent)', color: 'var(--vd-text)' },
            '.cm-tooltip.cm-completionInfo': { padding: '0' },
            '.wb-cm-status': {
                position: 'absolute', right: '12px', bottom: '8px', zIndex: '5', padding: '2px 8px', borderRadius: '999px',
                fontSize: '11px', lineHeight: '1.5', pointerEvents: 'none', backgroundColor: 'var(--vd-theme-panel-bg-strong)',
                color: 'var(--vd-theme-muted)', border: '1px solid var(--vd-theme-border)'
            },
            '.wb-cm-status:empty': { display: 'none' },
            '.wb-cm-status[data-tone="notice"]': { color: 'var(--vd-text)', borderColor: 'var(--vd-accent)' },
            '.wb-cm-info': { maxWidth: '440px', padding: '6px 10px', fontSize: '12px', lineHeight: '1.45' },
            '.wb-cm-info-head': { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'baseline' },
            '.wb-cm-info-kind': { color: 'var(--vd-theme-muted)', fontSize: '11px' },
            '.wb-cm-info-sig': { fontFamily: MONO, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
            '.wb-cm-info-doc': { marginTop: '4px', whiteSpace: 'pre-wrap' },
            '.wb-cm-info-label': { marginTop: '6px', fontSize: '11px', color: 'var(--vd-theme-muted)' },
            '.wb-cm-info-params': { margin: '2px 0 0', paddingLeft: '16px', fontFamily: MONO },
            '.wb-cm-info-returns': { marginTop: '4px', color: 'var(--vd-theme-muted)' },
            '.wb-cm-info-example': {
                margin: '2px 0 0', padding: '4px 6px', fontFamily: MONO, whiteSpace: 'pre', overflowX: 'auto', borderRadius: '4px',
                backgroundColor: 'var(--vd-mat-well-color, var(--vd-theme-app-bg))'
            }
        }, { dark: !light });
    }

    // The editor theme comes first, so it wins over the syntax palette's own colours.
    function schemeExtensions(cm, light) {
        return [theme(cm, light), light ? cm.syntaxHighlighting(cm.defaultHighlightStyle) : cm.oneDark];
    }

    function buildEditor(cm, reference, host, o, t) {
        let view = null;
        let path = '';
        let readonly = !!o.readonly;
        let light = lightScheme();
        let applying = false;
        let destroyed = false;
        let observer = null;
        let pendingChange = false;
        let flushQueued = false;
        let lastCursor = '';
        let checkingTimer = 0;
        let flashTimer = 0;
        const parked = new Map();
        const schemeSlot = new cm.Compartment();
        const wrapSlot = new cm.Compartment();
        let wrap = !!o.preview;
        const wrapping = () => wrap ? cm.EditorView.lineWrapping : [];
        const readSlot = new cm.Compartment();
        const status = { checking: false, showChecking: false, count: 0, flash: '' };
        const statusEl = document.createElement('div');
        statusEl.className = 'wb-cm-status';
        statusEl.setAttribute('role', 'status');
        statusEl.setAttribute('aria-live', 'polite');

        // The pill shows a notice first, then "checking" (only when a check takes longer than 200 ms), then the count.
        function renderStatus() {
            let text = '';
            if (status.flash) text = status.flash;
            else if (status.showChecking) text = t('wasbas.editor.checking');
            else if (status.count > 0) text = t('wasbas.editor.problems', { count: status.count });
            if (statusEl.textContent !== text) statusEl.textContent = text;
            if (status.flash) statusEl.dataset.tone = 'notice';
            else delete statusEl.dataset.tone;
        }

        // setStatus({checking?, count?}) is the checker's way to update the pill.
        function setStatus(next) {
            if (destroyed || !next) return;
            if (typeof next.count === 'number') status.count = next.count;
            if (typeof next.checking === 'boolean' && next.checking !== status.checking) {
                status.checking = next.checking;
                status.showChecking = false;
                clearTimeout(checkingTimer);
                checkingTimer = 0;
                if (next.checking) {
                    checkingTimer = setTimeout(() => {
                        checkingTimer = 0;
                        status.showChecking = status.checking;
                        renderStatus();
                    }, CHECKING_DELAY_MS);
                }
            }
            renderStatus();
        }

        // flash(text) shows a short notice (no definition, format refused, formatted) for 2.5 s.
        function flash(text) {
            if (destroyed) return;
            status.flash = String(text || '');
            clearTimeout(flashTimer);
            flashTimer = setTimeout(() => {
                flashTimer = 0;
                status.flash = '';
                renderStatus();
            }, FLASH_MS);
            renderStatus();
        }

        const checker = typeof IDE.createChecker === 'function' && typeof o.api === 'function'
            ? IDE.createChecker(cm, {
                t,
                api: o.api,
                reference,
                getFiles: () => (typeof o.getFiles === 'function' ? o.getFiles() : null),
                onDiagnostics: list => {
                    if (!destroyed && typeof o.onDiagnostics === 'function') o.onDiagnostics(list);
                },
                getView: () => (destroyed ? null : view),
                getPath: () => path,
                isReadonly: () => readonly,
                setStatus,
                flash
            })
            : null;

        function format() {
            if (destroyed || !checker || readonly) return Promise.resolve(false);
            return Promise.resolve(checker.format()).then(done => done === true, () => false);
        }

        function goToDefinition() {
            if (destroyed) return;
            if (!checker) {
                flash(t('wasbas.editor.no_definition'));
                return;
            }
            Promise.resolve(checker.goToDefinition()).catch(() => flash(t('wasbas.editor.no_definition')));
        }

        const ideKeys = [
            {
                // Without onHelp the key falls through to the desktop's F1 (the shortcuts overview).
                key: 'F1',
                run: target => {
                    if (typeof o.onHelp !== 'function') return false;
                    o.onHelp(helpWord(target.state));
                    return true;
                }
            },
            {
                key: 'F5',
                preventDefault: true,
                run: () => {
                    if (typeof o.onRequestRun === 'function') o.onRequestRun();
                    return true;
                }
            },
            {
                key: 'F12',
                preventDefault: true,
                run: () => {
                    goToDefinition();
                    return true;
                }
            },
            {
                key: 'Shift-Alt-f',
                preventDefault: true,
                run: () => {
                    if (readonly) return false;
                    format();
                    return true;
                }
            },
            { key: 'Ctrl-Space', preventDefault: true, run: target => cm.startCompletion(target) }
        ];

        const head = [
            o.preview ? cm.EditorView.editable.of(false) : [],
            cm.EditorState.phrases.of({
                Find: t('wasbas.search.find'), Replace: t('wasbas.search.replace'),
                next: t('wasbas.search.next'), previous: t('wasbas.search.previous'), all: t('wasbas.search.all'),
                'match case': t('wasbas.search.case'), regexp: t('wasbas.search.regexp'), 'by word': t('wasbas.search.word'),
                replace: t('wasbas.search.replace'), 'replace all': t('wasbas.search.replaceAll'),
                close: t('wasbas.search.close'), 'Go to line': t('wasbas.library.line'), go: t('wasbas.search.go')
            }),
            cm.lineNumbers(), cm.highlightActiveLineGutter(), cm.highlightSpecialChars(), o.preview ? [] : cm.history(), cm.foldGutter(),
            cm.drawSelection(), cm.dropCursor(), cm.indentOnInput(), cm.bracketMatching(), cm.closeBrackets(),
            cm.rectangularSelection(), cm.crosshairCursor(), cm.highlightActiveLine(), cm.highlightSelectionMatches(),
            cm.indentUnit.of('    '), cm.EditorState.tabSize.of(4), cm.lintGutter(), cm.linter(null),
            IDE.lang && typeof IDE.lang.support === 'function' ? IDE.lang.support(cm, reference) : [],
            checker ? checker.extensions() : []
        ];
        const tail = [
            cm.Prec.highest(cm.keymap.of(ideKeys)),
            cm.keymap.of([].concat(cm.closeBracketsKeymap, cm.defaultKeymap, cm.searchKeymap, cm.historyKeymap, cm.foldKeymap, cm.lintKeymap, [cm.indentWithTab])),
            cm.EditorView.updateListener.of(onUpdate)
        ];

        function readExtension() {
            return cm.EditorState.readOnly.of(readonly);
        }

        function createState(text) {
            return cm.EditorState.create({ doc: text, extensions: [head, schemeSlot.of(schemeExtensions(cm, light)), readSlot.of(readExtension()), wrapSlot.of(wrapping()), tail] });
        }

        // onUpdate never dispatches: the checker only schedules, and onChange/onCursor run in a microtask.
        function onUpdate(update) {
            if (destroyed) return;
            if (update.docChanged) {
                if (!applying) pendingChange = true;
                if (checker) checker.docChanged();
            }
            if (update.docChanged || update.selectionSet) queueFlush();
        }

        function queueFlush() {
            if (flushQueued) return;
            flushQueued = true;
            queueMicrotask(flush);
        }

        function flush() {
            flushQueued = false;
            if (destroyed || !view) return;
            if (pendingChange) {
                pendingChange = false;
                if (typeof o.onChange === 'function') o.onChange(view.state.doc.toString());
            }
            const at = view.state.selection.main.head;
            const line = view.state.doc.lineAt(at);
            const cursor = { line: line.number, col: at - line.from + 1 };
            const key = path + '\n' + cursor.line + ':' + cursor.col;
            if (key === lastCursor) return;
            lastCursor = key;
            if (typeof o.onCursor === 'function') o.onCursor(cursor);
        }

        // setText(text, path): the same path replaces the text (no onChange); another path parks the current state and
        // restores the parked state of the new path when its text is unchanged, else starts a fresh state.
        function setText(text, nextPath) {
            if (destroyed) return;
            const value = String(text == null ? '' : text);
            const target = typeof nextPath === 'string' ? nextPath : path;
            if (target === path) {
                if (view.state.doc.toString() === value) return;
                applying = true;
                try {
                    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
                } finally {
                    applying = false;
                }
                return;
            }
            if (!target) parked.clear();
            else if (path) parked.set(path, view.state);
            const saved = parked.get(target);
            parked.delete(target);
            const state = saved && saved.doc.toString() === value ? saved : createState(value);
            path = target;
            pendingChange = false;
            view.setState(state);
            view.dispatch({
                effects: [
                    schemeSlot.reconfigure(schemeExtensions(cm, light)),
                    readSlot.reconfigure(readExtension()),
                    wrapSlot.reconfigure(wrapping()),
                    cm.EditorView.scrollIntoView(state.selection.main.head, { y: 'center' })
                ]
            });
            if (checker) checker.pathChanged();
            lastCursor = '';
            queueFlush();
        }

        // revealLine(line, col): 1-based line and UTF-16 column, clamped to the document.
        function revealLine(line, col) {
            if (destroyed) return;
            const doc = view.state.doc;
            const number = Math.min(Math.max(1, Math.floor(Number(line)) || 1), doc.lines);
            const target = doc.line(number);
            const offset = Math.max(1, Math.floor(Number(col)) || 1) - 1;
            const pos = Math.min(target.from + offset, target.to);
            view.dispatch({ selection: { anchor: pos }, effects: cm.EditorView.scrollIntoView(pos, { y: 'center' }) });
            view.focus();
        }

        // The isolated agent editor has no checker or project callbacks. Append
        // incrementally and follow the end only while the reader stays there.
        function appendPreview(chunk) {
            if (destroyed || !o.preview || !chunk) return;
            const scroller = view.scrollDOM;
            const from = view.state.doc.length;
            const follow = !from || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 42;
            view.dispatch({
                changes: { from, insert: chunk },
                selection: follow && view.state.selection.main.empty ? { anchor: from + chunk.length } : undefined,
                scrollIntoView: follow
            });
        }

        function setReadonly(value) {
            if (destroyed) return;
            const next = !!value;
            if (next === readonly) return;
            readonly = next;
            view.dispatch({ effects: readSlot.reconfigure(readExtension()) });
        }

        function destroy() {
            if (destroyed) return;
            destroyed = true;
            clearTimeout(checkingTimer);
            clearTimeout(flashTimer);
            if (checker) checker.dispose();
            if (observer) observer.disconnect();
            observer = null;
            parked.clear();
            view.destroy();
            clear(host);
            delete host.dataset.editor;
        }

        clear(host);
        view = new cm.EditorView({ state: createState(''), parent: host });
        view.dom.appendChild(statusEl);
        host.dataset.editor = 'codemirror';
        if (typeof MutationObserver === 'function' && document.body) {
            observer = new MutationObserver(() => {
                const next = lightScheme();
                if (next === light || destroyed) return;
                light = next;
                view.dispatch({ effects: schemeSlot.reconfigure(schemeExtensions(cm, light)) });
            });
            observer.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-fruity-mode', 'data-scheme'] });
        }

        return {
            getText: () => view.state.doc.toString(),
            setText,
            appendPreview,
            insertLines(code, declaration) {
                if (destroyed || readonly) return;
                const { doc, selection } = view.state;
                let cursor = selection.main.head;
                // Keep the designer checksum intact and initialize the
                // handle before the form enters its generated event loop.
                const form = IDE.formSource?.parse(doc.toString());
                if (form && !form.fresh && cursor >= form.before.length && cursor <= doc.length - form.after.length) {
                    cursor = form.before.length;
                }
                let line = doc.lineAt(cursor);
                let after = cursor === line.to && !!line.text.trim();
                const wanted = line.number - (after ? 0 : 1);
                const boundary = IDE.lang.statementBoundary(doc, wanted);
                if (boundary !== wanted) {
                    after = boundary === doc.lines;
                    line = doc.line(after ? boundary : boundary + 1);
                }
                const indent = line.text.match(/^\s*/)[0];
                const block = code.split('\n').map(s => indent + s).join('\n');
                const blank = !line.text.trim();
                const from = after ? line.to : line.from;
                const insert = after ? '\n' + block : block + (blank ? '' : '\n');
                const changes = [{ from, to: blank ? line.to : from, insert }];
                if (declaration) changes.push({ from: doc.length, insert: '\n\n' + declaration + '\n' });
                view.dispatch({ changes,
                    selection: { anchor: from + block.length + (after ? 1 : 0) },
                    scrollIntoView: true, userEvent: 'input' });
                view.focus();
            },
            getPath: () => path,
            command(name) {
                if (destroyed) return;
                view.focus();
                const action = { undo: cm.undo, redo: cm.redo, comment: cm.toggleComment }[name];
                if (action) return action(view);
                const binding = cm.searchKeymap.find(item => item.key === (name === 'line' ? 'Mod-Alt-g' : 'Mod-f'));
                return binding?.run(view);
            },
            setWrap(value) {
                wrap = value;
                if (!destroyed) view.dispatch({ effects: wrapSlot.reconfigure(wrapping()) });
            },
            focus: () => {
                if (!destroyed) view.focus();
            },
            revealLine,
            format,
            check: () => (checker && !destroyed ? Promise.resolve(checker.checkNow()).then(() => undefined, () => undefined) : Promise.resolve()),
            setReadonly,
            destroy
        };
    }

    // createEditor(host, options) -> Promise<handle> (Part 0 §8.1). options: {t, api, readonly, lang, getFiles,
    // onChange, onDiagnostics, onCursor, onRequestRun, onHelp}. host needs a definite height; the editor fills it.
    // onHelp(word) receives the F1 word at the cursor (handbook Part 0 section 8; '' when the cursor is on no word).
    function createEditor(host, options) {
        const o = options || {};
        const translate = typeof o.t === 'function' ? o.t : key => key;
        const t = (key, vars) => fill(translate(key, vars), vars);
        host.dataset.editor = 'loading';
        return Promise.all([loadCodeMirror(), loadReference(o)])
            .then(([cm, reference]) => buildEditor(cm, reference, host, o, t))
            .catch(error => {
                clear(host);
                const message = document.createElement('p');
                message.className = 'wb-editor-error';
                message.setAttribute('role', 'alert');
                message.textContent = t('wasbas.editor.load_failed');
                host.appendChild(message);
                host.dataset.editor = 'failed';
                throw error;
            });
    }

    IDE.createEditor = createEditor;
})();

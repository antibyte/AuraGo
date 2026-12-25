    // The outline of the active file below the tree, and the scan of a text for its symbols. The scan only knows how declarations
    // look in the languages the studio can edit, so it works at once and without a language server. Whoever needs the symbols
    // of a tab asks symbolsOfTab() in symbols.js, which has those of the server as well.

    const JAVASCRIPT_RULES = [
        { kind: 'function', regex: /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/ },
        { kind: 'class', regex: /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/ },
        { kind: 'function', regex: /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/ },
        { kind: 'variable', regex: /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/ }
    ];

    // A method of a class: its parentheses close before the brace, which tells it from a call with a function in it.
    const JAVASCRIPT_METHOD = { kind: 'function', regex: /^\s+(?:(?:public|private|protected|static|override|async|get|set)\s+)*\*?\s*(?!(?:if|for|while|switch|catch|with|function|return)\b)(#?[A-Za-z_$][\w$]*)\s*(?:<[^>]*>\s*)?\((?:[^()]|\([^()]*\))*\)\s*(?::[^{};=]+)?\{/ };

    const TYPESCRIPT_RULES = [
        ...JAVASCRIPT_RULES,
        { kind: 'type', regex: /^\s*(?:export\s+)?(?:declare\s+)?interface\s+([A-Za-z_$][\w$]*)/ },
        { kind: 'type', regex: /^\s*(?:export\s+)?(?:declare\s+)?type\s+([A-Za-z_$][\w$]*)/ },
        { kind: 'type', regex: /^\s*(?:export\s+)?(?:declare\s+)?(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)/ },
        JAVASCRIPT_METHOD
    ];

    const OUTLINE_RULES = {
        javascript: [...JAVASCRIPT_RULES, JAVASCRIPT_METHOD],
        jsx: [...JAVASCRIPT_RULES, JAVASCRIPT_METHOD],
        typescript: TYPESCRIPT_RULES,
        tsx: TYPESCRIPT_RULES,
        python: [
            { kind: 'class', regex: /^\s*class\s+([A-Za-z_][\w]*)/ },
            { kind: 'function', regex: /^\s*(?:async\s+)?def\s+([A-Za-z_][\w]*)/ }
        ],
        go: [
            { kind: 'function', regex: /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_][\w]*)/ },
            { kind: 'type', regex: /^\s*type\s+([A-Za-z_][\w]*)/ },
            { kind: 'variable', regex: /^\s*(?:const|var)\s+([A-Za-z_][\w]*)/ }
        ],
        c: [
            { kind: 'class', regex: /^\s*(?:template\s*<[^>]*>\s*)?class\s+([A-Za-z_]\w*)[^;]*$/ },
            { kind: 'type', regex: /^\s*(?:typedef\s+)?(?:struct|union|enum(?:\s+class)?)\s+([A-Za-z_]\w*)[^;()]*$/ },
            { kind: 'module', regex: /^\s*namespace\s+([A-Za-z_][\w:]*)/ },
            { kind: 'function', regex: /^\s*(?!(?:else|return|case|goto|new|delete|throw)\b)(?:[A-Za-z_][\w:<>,*&\s]*?[\s*&])(?!(?:if|for|while|switch|catch|return|sizeof)\b)(?:[A-Za-z_]\w*::)*(~?[A-Za-z_]\w*)\s*\([^;{]*\)\s*(?:(?:const|noexcept|override|final)\s*)*(?:\{.*)?$/ },
            { kind: 'type', regex: /^\s*typedef\s+.*\b([A-Za-z_][\w]*)\s*;/ },
            { kind: 'variable', regex: /^\s*(?:#define\s+)([A-Za-z_][\w]*)/ }
        ],
        rust: [
            { kind: 'function', regex: /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_][\w]*)/ },
            { kind: 'type', regex: /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait|type)\s+([A-Za-z_][\w]*)/ },
            { kind: 'type', regex: /^\s*impl(?:<[^>]*>)?\s+([A-Za-z_][\w]*)/ }
        ],
        // WasBas is case insensitive. A declaration may carry modifier words in front of it (Public, Shared,
        // Overridable, ...), a QB declaration may carry Shared behind Dim, an operator is named by its token, and a
        // field of a type may be written without Dim.
        wasbas: [
            { kind: 'function', regex: /^\s*(?:(?:Public|Private|Protected|Friend|Shared|Static|Overridable|Overrides|MustOverride|NotOverridable|ReadOnly|WriteOnly|Default|Shadows|Overloads|Abstract)\s+)*(?:Tool\s+)?(?:Function|Sub|Property)\s+([A-Za-z_][\w]*)/i },
            { kind: 'function', regex: /^\s*(?:(?:Public|Private|Protected|Friend|Shared|Static|Overridable|Overrides|MustOverride|NotOverridable|ReadOnly|WriteOnly|Default|Shadows|Overloads|Abstract)\s+)*(?:Tool\s+)?Operator\s+([^\s(]+)/i },
            { kind: 'class', regex: /^\s*(?:(?:Public|Private|Protected|Friend|Shared|MustInherit|NotInheritable|Abstract|Partial)\s+)*Class\s+([A-Za-z_][\w]*)/i },
            { kind: 'type', regex: /^\s*(?:(?:Public|Private|Protected|Friend|Shared|MustInherit|NotInheritable|Abstract|Partial)\s+)*(?:Interface|Enum|Type)\s+([A-Za-z_][\w]*)/i },
            { kind: 'variable', regex: /^\s*(?:(?:Public|Private|Protected|Friend|Shared)\s+)*(?:Const|Dim|Static)\s+(?:Shared\s+)?([A-Za-z_][\w]*)/i },
            { kind: 'variable', regex: /^\s*(?:Public|Private|Protected)\s+([A-Za-z_][\w]*)\s+As\b/i }
        ],
        json: [
            { kind: 'variable', regex: /^\s*"([^"]+)"\s*:/ }
        ],
        css: [
            { kind: 'type', regex: /^\s*([.#]?[A-Za-z_][\w-]*)\s*\{/ }
        ]
    };

    OUTLINE_RULES.cpp = OUTLINE_RULES.c;

    function outlineLanguage(tab) {
        if (!tab) return '';
        const language = tab.language || languageForPath(tab.path);
        return OUTLINE_RULES[language] || language === 'markdown' ? language : '';
    }

    function scanDocumentSymbols(tab) {
        const code = editorValue(tab);
        if (!code) return [];
        const language = outlineLanguage(tab);
        if (!language) return [];
        const lines = code.split('\n');
        if (language === 'markdown') return scanHeadings(lines);
        const rules = OUTLINE_RULES[language];
        const symbols = [];
        let depth = 0;
        lines.forEach((raw, index) => {
            const text = raw.trim();
            if (!text || text.startsWith('//') || text.startsWith('#') && language === 'python' && !/^#\s*def/.test(text)) {
                depth += countBrackets(raw);
                return;
            }
            const level = language === 'python' ? indentLevel(raw) : depth;
            for (const rule of rules) {
                const match = rule.regex.exec(raw);
                if (!match || match[1] === '_') continue;
                symbols.push({
                    name: match[1],
                    kind: rule.kind,
                    sign: rule.kind === 'type' ? outlineTypeSign(raw) : '',
                    line: index + 1,
                    column: raw.indexOf(match[1], raw.length - raw.trimStart().length) + 1,
                    level: Math.max(0, level)
                });
                break;
            }
            depth += countBrackets(raw);
        });
        return symbols;
    }

    // The headings of a Markdown text. What looks like one inside of a code block is none.
    function scanHeadings(lines) {
        const symbols = [];
        let fence = '';
        lines.forEach((raw, index) => {
            const mark = /^ {0,3}(`{3,}|~{3,})(.*)/.exec(raw);
            if (mark && !fence) fence = mark[1];
            else if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = '';
            else if (!mark && !fence) {
                const heading = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(raw);
                const name = heading && heading[2].replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '').trim();
                if (name) symbols.push({ name, kind: 'heading', sign: '', line: index + 1, column: raw.indexOf('#') + 1, level: heading[1].length - 1 });
            }
        });
        return symbols;
    }

    function indentLevel(raw) {
        const match = /^\s*/.exec(raw);
        return Math.floor((match ? match[0].length : 0) / 4);
    }

    function countBrackets(raw) {
        const clean = stripCodeNoise(raw);
        let depth = 0;
        for (const char of clean) {
            if (char === '{') depth += 1;
            else if (char === '}') depth -= 1;
        }
        return depth;
    }

    function outlineSymbolSign(kind) {
        return { function: 'ƒ', class: 'C', type: 'T', variable: 'v', module: '{}', heading: '#' }[kind] || '·';
    }

    // struct, interface or enum: the letter tells types apart at a glance.
    function outlineTypeSign(raw) {
        const head = raw.split(/[{=]/)[0];
        const word = /\b(struct|interface|trait|enum)\b/i.exec(head);
        // TYPE in WasBas is a struct. In Go and TypeScript "type" is followed by anything, and written small.
        return word ? { s: 'S', i: 'I', t: 'I', e: 'E' }[word[1][0].toLowerCase()] : (/^\s*(?:\w+\s+)*T(?:YPE|ype)\s+\w+\s*$/.test(head) ? 'S' : '');
    }

    // The rows of the list. What is declared inside of functions is no part of an overview; the keys of a JSON file are. A row
    // is as deep as the rows it stands in, whatever the braces around all of them say.
    function outlineRows(symbols, language) {
        const everything = language === 'json' || language === 'css';
        const above = [];
        const seen = new Map();
        return symbols.filter(symbol => everything || symbol.kind !== 'variable' || !symbol.level).map(symbol => {
            while (above.length && above[above.length - 1] >= symbol.level) above.pop();
            const depth = above.length;
            above.push(symbol.level);
            // The name and not the line is the key: rows stay the same while text is typed above them.
            const id = `${symbol.kind}/${depth}/${symbol.name}`;
            seen.set(id, (seen.get(id) || 0) + 1);
            return { key: `${id}/${seen.get(id)}`, symbol, depth };
        });
    }

    /* ---- The list ---- */

    function mountOutline(section) {
        const scroller = section.querySelector('[data-section-body]');
        scroller.classList.add('cs-outline');
        scroller.dataset.outline = '';
        scroller.innerHTML = `<div class="cs-outline-rows" role="tree" aria-label="${esc(tr('codeStudio.outline', 'Outline'))}"></div><p class="cs-files-note" hidden></p>`;
        const list = createRowList(scroller.firstElementChild, {
            scroller,
            create() {
                const row = document.createElement('div');
                row.className = 'cs-outline-item cs-row';
                row.setAttribute('role', 'treeitem');
                row.innerHTML = '<span class="cs-outline-sign" aria-hidden="true"></span><span class="cs-outline-name cs-row-label"></span>';
                return row;
            },
            update: drawOutlineRow,
            activate: ({ symbol }) => jumpToLine(symbol.line, symbol.column),
            key: (event, { symbol }) => event.key === ' ' && (jumpToLine(symbol.line, symbol.column), true),
            leave: direction => leaveFilesSection(section, direction)
        });
        state.outline = { list, scroller, rows: [], path: '', current: '' };
        wireFilesSection(section, 'outline', renderOutline);
        return () => {
            list.dispose();
            state.outline = null;
        };
    }

    function drawOutlineRow(row, { key, symbol, depth }) {
        row.style.setProperty('--cs-depth', Math.min(depth, 8));
        setAttribute(row, 'aria-level', depth + 1);
        setAttribute(row, 'data-outline-line', symbol.line);
        setAttribute(row, 'title', symbol.name);
        setAttribute(row, 'aria-current', key === state.outline.current ? 'true' : null);
        const [sign, name] = row.children;
        setAttribute(sign, 'data-kind', symbol.kind);
        setText(sign, symbol.sign || outlineSymbolSign(symbol.kind));
        setText(name, symbol.name);
    }

    // The section below the tree. Closed it costs nothing: the file is only scanned while the list is on screen.
    function renderOutline() {
        const section = filesSection('outline');
        const { outline } = state;
        if (!section || !outline || !drawFilesSection(section, 'outline')) return;
        const tab = activeTab();
        const source = isSourceTab(tab) && !tab.problem;
        const rows = source ? outlineRows(symbolsOfTab(tab), outlineLanguage(tab)) : [];
        const path = source ? tab.path : '';
        const other = outline.path !== path;
        const place = other ? null : outlinePlace();
        if (other) outline.scroller.scrollTop = 0;
        Object.assign(outline, { rows, path, current: outlineAtCaret(rows) });
        outline.list.set(rows);
        const now = place ? rows.findIndex(row => row.key === place.key) : -1;
        if (now >= 0 && now !== place.index) outline.scroller.scrollTop = place.top + (now - place.index) * place.height;
        const note = outline.scroller.querySelector('.cs-files-note');
        note.hidden = !!rows.length;
        setText(note, rows.length ? '' : isSourceTab(tab) ? tr('codeStudio.noOutline', 'No symbols found in this file.') : tr('codeStudio.noFileOpen', 'No file open'));
        if (other) showCurrentSymbol();
    }

    // The first visible row of a list that was scrolled. The answer of a server has rows that the scan did not find, and they
    // must not push away what somebody is reading.
    function outlinePlace() {
        const { rows, scroller } = state.outline;
        const row = scroller.querySelector('[data-row]');
        const height = row ? row.offsetHeight : 0;
        const top = scroller.scrollTop;
        const index = height && top ? Math.floor(top / height) : -1;
        return rows[index] ? { key: rows[index].key, index, top, height } : null;
    }

    // The row of the symbol the cursor is in: the innermost one that has a row.
    function outlineAtCaret(rows) {
        const tab = activeTab();
        if (!rows.length || !focusedEditorView(tab)) return '';
        const around = DOC.symbolPath(symbolsOfTab(tab), codeStudioCursor().line);
        const row = rows.filter(item => around.includes(item.symbol)).pop();
        return row ? row.key : '';
    }

    function followOutline() {
        const { outline } = state;
        if (!outline || !outline.rows.length || !sectionIsOpen('outline') || !viewIsVisible('files')) return;
        const current = outlineAtCaret(outline.rows);
        if (current === outline.current) return;
        outline.current = current;
        outline.list.refresh();
        showCurrentSymbol();
    }

    // Keeps the row in sight, unless somebody is busy with the list.
    function showCurrentSymbol() {
        const { outline } = state;
        if (outline.current && !outline.scroller.matches(':hover, :focus-within')) outline.list.reveal(outline.current);
    }

    // Opens the files view with the outline unfolded and puts the keyboard into it. Pressed there again it folds it.
    function toggleOutline() {
        const { outline } = state;
        if (viewIsVisible('files') && sectionIsOpen('outline') && outline && outline.scroller.contains(document.activeElement)) {
            setSectionOpen('outline', false);
            renderOutline();
            focusEditor();
            return;
        }
        setSectionOpen('outline', true);
        showView('files');
        renderOutline();
        const { list, rows, current } = state.outline;
        if (!rows.length) filesSection('outline').querySelector('[data-section]').focus();
        else list.focus(Math.max(0, rows.findIndex(row => row.key === current)));
    }

    function scheduleOutline() {
        clearTimeout(state.outlineTimer);
        state.outlineTimer = setTimeout(bind(renderOutline), 350);
    }

    on('file-change', ({ tab }) => { if (tab === activeTab()) scheduleOutline(); });
    on('symbols', ({ tab }) => { if (tab === activeTab()) renderOutline(); });
    ['selection', 'editor-focus'].forEach(event => on(event, ({ tab }) => {
        if (tab !== activeTab()) return;
        clearTimeout(state.outlineCaretTimer);
        state.outlineCaretTimer = setTimeout(bind(followOutline), 90);
    }));

    /* ---- Jumping ---- */

    function jumpToLine(line, column, track = true) {
        const tab = activeTab();
        if (!tab) return;
        const lineNumber = Math.max(1, Number(line) || 1);
        const columnNumber = Math.max(1, Number(column) || 1);
        // Jump in the editor pane the user worked in last (a linked split keeps two views).
        const view = focusedEditorView(tab);
        if (view && view.state && view.state.doc && state.cmModule && state.cmModule.EditorView) {
            const doc = view.state.doc;
            const docLine = doc.line(Math.min(lineNumber, doc.lines));
            const pos = Math.min(docLine.to, docLine.from + columnNumber - 1);
            if (track && pos !== view.state.selection.main.head) rememberTabLocation();
            view.dispatch({
                selection: { anchor: pos },
                effects: state.cmModule.EditorView.scrollIntoView(pos, { y: 'center' })
            });
            view.focus();
        } else if (view && view.textarea) {
            const rows = view.textarea.value.split('\n');
            const row = Math.min(lineNumber, rows.length);
            const base = rows.slice(0, row - 1).join('\n').length + (row > 1 ? 1 : 0);
            const offset = base + Math.min(columnNumber - 1, (rows[row - 1] || '').length);
            if (track && offset !== view.textarea.selectionStart) rememberTabLocation();
            view.textarea.focus();
            view.textarea.setSelectionRange(offset, offset);
        }
        renderStatus();
    }

    function openGoToLine() { window.CodeStudioCommandPalette.open(state.windowId, ':'); }

    function openGoToSymbol() { window.CodeStudioCommandPalette.open(state.windowId, '@'); }

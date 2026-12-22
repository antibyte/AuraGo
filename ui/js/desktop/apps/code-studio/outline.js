    // Document outline. A real IDE shows the symbols of the active file next to the tree so the
    // user can navigate a large file without scrolling. The scanner is intentionally simple:
    // it recognises the declaration shapes of the languages the studio can edit.

    const JAVASCRIPT_RULES = [
        { kind: 'function', regex: /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/ },
        { kind: 'class', regex: /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/ },
        { kind: 'function', regex: /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/ },
        { kind: 'variable', regex: /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/ }
    ];

    const TYPESCRIPT_RULES = [
        ...JAVASCRIPT_RULES,
        { kind: 'type', regex: /^\s*(?:export\s+)?(?:declare\s+)?interface\s+([A-Za-z_$][\w$]*)/ },
        { kind: 'type', regex: /^\s*(?:export\s+)?(?:declare\s+)?type\s+([A-Za-z_$][\w$]*)/ },
        { kind: 'type', regex: /^\s*(?:export\s+)?(?:declare\s+)?(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)/ }
    ];

    const OUTLINE_RULES = {
        javascript: JAVASCRIPT_RULES,
        jsx: JAVASCRIPT_RULES,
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
            { kind: 'function', regex: /^\s*(?:static\s+|inline\s+|extern\s+)*[A-Za-z_][\w\s*]*?\b([A-Za-z_][\w]*)\s*\([^;]*\)\s*\{?\s*$/ },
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

    function outlineLanguage(tab) {
        if (!tab) return '';
        const language = tab.language || languageForPath(tab.path);
        return OUTLINE_RULES[language] ? language : '';
    }

    function scanDocumentSymbols(tab) {
        const code = editorValue(tab);
        if (!code) return [];
        const language = outlineLanguage(tab);
        if (!language) return [];
        const rules = OUTLINE_RULES[language];
        const lines = code.split('\n');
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
                if (!match) continue;
                symbols.push({
                    name: match[1],
                    kind: rule.kind,
                    line: index + 1,
                    column: raw.length - raw.trimStart().length + 1,
                    level: Math.max(0, level)
                });
                break;
            }
            depth += countBrackets(raw);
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
        return { function: 'ƒ', class: 'C', type: 'T', variable: 'v' }[kind] || '·';
    }

    function wireOutline(section) {
        const head = section.querySelector('[data-section]');
        const list = section.querySelector('[data-outline]');
        head.addEventListener('click', bind(() => {
            setSectionOpen('outline', !sectionIsOpen('outline'));
            renderOutline();
        }));
        list.addEventListener('click', bind(event => {
            const item = event.target.closest('[data-outline-line]');
            if (item) jumpToLine(Number(item.dataset.outlineLine), Number(item.dataset.outlineColumn));
        }));
        list.addEventListener('keydown', bind(event => moveInToolbar(event, list, '[data-outline-line]')));
    }

    // The section below the tree. Closed it costs nothing: the file is only scanned while the list is on screen.
    function renderOutline() {
        const host = viewHost('files');
        const section = host && host.querySelector('[data-outline-section]');
        if (!section) return;
        const open = sectionIsOpen('outline');
        const list = section.querySelector('[data-outline]');
        setAttribute(section.querySelector('[data-section]'), 'aria-expanded', open ? 'true' : 'false');
        section.classList.toggle('is-open', open);
        if (!open || !viewIsVisible('files')) return;
        const tab = activeTab();
        const symbols = isSourceTab(tab) ? scanDocumentSymbols(tab) : [];
        const signature = JSON.stringify([tab && tab.path, symbols]);
        if (list.dataset.signature === signature) return;
        const samePath = list.dataset.path === (tab ? tab.path : '');
        const top = samePath ? list.scrollTop : 0;
        list.dataset.signature = signature;
        list.dataset.path = tab ? tab.path : '';
        list.innerHTML = symbols.length ? symbols.map((symbol, index) => `
            <button type="button" class="cs-outline-item cs-row" role="treeitem" tabindex="${index ? -1 : 0}" data-outline-line="${symbol.line}" data-outline-column="${symbol.column}" style="--cs-depth:${Math.min(symbol.level, 8)}" title="${esc(symbol.name)}">
                <span class="cs-outline-sign" data-kind="${esc(symbol.kind)}" aria-hidden="true">${esc(outlineSymbolSign(symbol.kind))}</span><span class="cs-outline-name cs-row-label">${esc(symbol.name)}</span>
            </button>`).join('') : `<div class="cs-tree-empty">${esc(isSourceTab(tab) ? tr('codeStudio.noOutline', 'No symbols found in this file.') : tr('codeStudio.noFileOpen', 'No file open'))}</div>`;
        list.scrollTop = top;
    }

    // Opens the files view with the outline unfolded and puts the keyboard into it. Pressed there again it folds it.
    function toggleOutline() {
        const list = () => viewHost('files') && viewHost('files').querySelector('[data-outline]');
        if (viewIsVisible('files') && sectionIsOpen('outline') && list() && list().contains(document.activeElement)) {
            setSectionOpen('outline', false);
            renderOutline();
            focusEditor();
            return;
        }
        setSectionOpen('outline', true);
        showView('files');
        renderOutline();
        const first = list() && list().querySelector('[data-outline-line]');
        if (first) first.focus();
        else focusView('files');
    }

    on('file-change', () => scheduleOutline());

    function scheduleOutline() {
        clearTimeout(state.outlineTimer);
        state.outlineTimer = setTimeout(bind(renderOutline), 350);
    }

    function jumpToLine(line, column, track = true) {
        const tab = activeTab();
        if (!tab) return;
        const lineNumber = Math.max(1, Number(line) || 1);
        const columnNumber = Math.max(1, Number(column) || 1);
        // IDE package 1A: jump in the editor pane the user worked in last (a linked split keeps two views).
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

    // IDE package 1A: Go to Line (Ctrl+G) and Go to Symbol open the command palette in their prefix mode.
    function openGoToLine() {
        if (window.CodeStudioCommandPalette && typeof window.CodeStudioCommandPalette.open === 'function') {
            window.CodeStudioCommandPalette.open(state.windowId, ':');
        }
    }

    function openGoToSymbol() {
        if (window.CodeStudioCommandPalette && typeof window.CodeStudioCommandPalette.open === 'function') {
            window.CodeStudioCommandPalette.open(state.windowId, '@');
        }
    }

    // Snippets: pieces of code with places to fill in, at the end of the suggestions and in a list of their own. Tab goes from
    // place to place, Escape ends that. Which ones there are is in snippets-data.js, when they fit in snippets-model.js.

    const SNIPPETS = window.CodeStudioSnippets;
    const SNIPPET_MODEL = window.CodeStudioSnippetsModel;
    const NO_SNIPPETS_IN = /String|Comment|RegExp|CharLiteral|TemplateContent/;

    // The language at a place: a page has scripts and style sheets in it.
    function snippetLanguageAt(cm, editorState, pos, language) {
        if (language !== 'html') return language;
        for (let node = cm.syntaxTree(editorState).resolveInner(pos, -1); node; node = node.parent) {
            if (node.name === 'Script' && node.type.isTop) return 'javascript';
            if (node.name === 'StyleSheet' || node.name === 'Styles') return 'css';
        }
        return 'html';
    }

    // Whether code can begin here: not in a string, a comment or the text of a JSX element.
    function snippetCanStart(cm, editorState, pos, language, explicit) {
        if (language === 'wasbas') {
            const { text, from } = editorState.doc.lineAt(pos);
            const before = text.slice(0, pos - from).replace(/"[^"]*"/g, '');
            return !/["']|^\s*rem\s/i.test(before);
        }
        for (let node = cm.syntaxTree(editorState).resolveInner(pos, -1); node; node = node.parent) {
            if (NO_SNIPPETS_IN.test(node.name) && (node.to > pos || /Line|^Comment$/.test(node.name)) || (node.name === 'JSXText' && !explicit)) return false;
        }
        return true;
    }

    // In the braces of a rule stand properties, around it and in @media stand rules.
    function styleSheetPlace(cm, editorState, pos) {
        for (let node = cm.syntaxTree(editorState).resolveInner(pos, -1); node; node = node.parent) {
            if (node.name === 'Block') return node.parent && node.parent.name === 'RuleSet' ? 'value' : 'rule';
        }
        return 'rule';
    }

    // { list, place, from, wordFrom } for a place in an editor, or null. from: with the "<" of a tag.
    function snippetsAt(cm, editorState, pos, tabLanguage, explicit) {
        if (editorState.readOnly) return null;
        const language = snippetLanguageAt(cm, editorState, pos, tabLanguage);
        const all = SNIPPETS[language];
        if (!all) return null;
        const line = editorState.doc.lineAt(pos);
        const html = language === 'html';
        const word = SNIPPET_MODEL.wordBefore(line.text.slice(Math.max(0, pos - line.from - 400), pos - line.from), html);
        if (!word || !snippetCanStart(cm, editorState, pos, language, explicit)) return null;
        const place = language === 'css' ? styleSheetPlace(cm, editorState, pos) : '';
        const list = SNIPPET_MODEL.fittingSnippets(all, word, { explicit, html, place });
        return list.length ? { list, place, from: pos - word.word.length - (word.tag ? 1 : 0), wordFrom: pos - word.word.length } : null;
    }

    const insertSnippet = (cm, view, text, from, to, completion = null) => cm.snippet(SNIPPET_MODEL.numberedFields(text))(view, completion, from, to);

    const snippetSource = onceForEditor(cm => {
        const parts = new Map(); // by text: what the list needs of a snippet
        const option = ([label, text]) => {
            if (!parts.has(text)) {
                parts.set(text, {
                    label, detail: SNIPPET_MODEL.snippetLine(text), type: 'snippet',
                    info() {
                        const element = document.createElement('pre');
                        element.className = 'cs-snippet-text';
                        element.textContent = SNIPPET_MODEL.snippetText(text).replace(/\t/g, '    ');
                        return element;
                    },
                    // A tag is written with its "<", which the text has as well.
                    apply(view, completion, from, to) {
                        const tag = text.startsWith('<') && view.state.sliceDoc(from - 1, from) === '<' ? 1 : 0;
                        insertSnippet(cm, view, text, from - tag, to, completion);
                    }
                });
            }
            return parts.get(text);
        };
        return language => {
            const source = context => {
                const found = snippetsAt(cm, context.state, context.pos, language, context.explicit);
                if (!found) return null;
                // Among the hundreds of properties of a style sheet nobody would see them below the others.
                const section = found.place === 'value' ? undefined : { name: tr('codeStudio.snippets', 'Snippets'), rank: 100 };
                return { from: found.wordFrom, options: found.list.map(snippet => ({ ...option(snippet), section })), update: (_result, _from, _to, next) => source(next) };
            };
            return source;
        };
    });

    registerSwitchedExtension('snippets', 'snippets', {
        create(tab, cm) {
            if (!SNIPPETS[tab.language]) return [];
            const data = [{ autocomplete: snippetSource(cm)(tab.language) }];
            return cm.EditorState.languageData.of(() => data);
        }
    });

    /* ---- The list of its own: menu and command search ---- */

    function snippetsAtCaret() {
        const tab = activeTab();
        const view = isSourceTab(tab) && SNIPPETS[tab.language] ? focusedEditorView(tab) : null;
        const cm = state.cmModule;
        if (!view || !view.state || !cm) return null;
        const { main } = view.state.selection;
        const found = snippetsAt(cm, view.state, main.empty ? main.head : main.from, tab.language, true);
        return found && { ...found, cm, view, to: main.empty ? main.head : main.to, from: main.empty ? found.from : main.from };
    }

    function openSnippetList() {
        const found = snippetsAtCaret();
        if (!found) return;
        const { cm, view, list, from, to } = found;
        const { doc } = view.state;
        const at = view.coordsAtPos(from) || view.contentDOM.getBoundingClientRect();
        openMenu({ x: at.left, y: at.bottom }, list.map(([label, text]) => ({
            label, detail: SNIPPET_MODEL.snippetLine(text, 42),
            run() {
                view.focus();
                if (view.state.doc === doc && !view.state.readOnly) insertSnippet(cm, view, text, from, to);
            }
        })), { enter: true, maxHeight: 340, label: tr('codeStudio.snippets', 'Snippets') });
    }

    registerStudioCommands('edit', [
        ['insert-snippet', () => tr('codeStudio.insertSnippet', 'Insert snippet…'), {
            icon: 'snippet', words: ['template', 'code block', 'baustein', 'vorlage', 'codebaustein'], writes: true, needsFile: true,
            when: () => !!snippetsAtCaret(), why: () => tr('codeStudio.noSnippetsHere', 'No snippets for this place'), run: () => openSnippetList()
        }]
    ]);

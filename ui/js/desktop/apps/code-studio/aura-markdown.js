    // Aura: the text of the model on the page. It is untrusted. markdown-it only cuts it into tokens; every element is built here
    // from a fixed list and every text goes in as text, so no HTML of the model can come to life. Pictures are never loaded.

    const AURA_ELEMENTS = {
        paragraph: 'p', bullet_list: 'ul', ordered_list: 'ol', list_item: 'li', blockquote: 'blockquote', strong: 'strong', em: 'em', s: 's',
        table: 'table', thead: 'thead', tbody: 'tbody', tr: 'tr', th: 'th', td: 'td'
    };
    const AURA_COLOUR_LIMIT = 60000; // characters of a code block that still get their colours

    let auraMarkdownParser = null;

    function auraParser() {
        if (!auraMarkdownParser && typeof window.markdownit === 'function') {
            auraMarkdownParser = window.markdownit({ html: false, linkify: true });
            auraMarkdownParser.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
        }
        return auraMarkdownParser;
    }

    // Draws the text into host. Finished blocks stay untouched, so a selection in them and the place on the page hold while the
    // rest streams in. live says that the text still grows.
    function renderAuraMarkdown(host, source, live) {
        const parser = auraParser();
        if (!parser) {
            host.classList.add('is-plain');
            setText(host, source);
            return;
        }
        const { closed, tail } = AURA_MODEL.splitMarkdown(source);
        const blocks = tail ? [...closed, tail] : closed;
        const drawn = host.auraBlocks || (host.auraBlocks = []);
        blocks.forEach((text, index) => {
            const growing = live && index === blocks.length - 1;
            const old = drawn[index];
            if (old && old.text === text && old.growing === growing) return;
            const element = old ? old.element : document.createElement('div');
            const tokens = parser.parse(growing ? AURA_MODEL.healTail(text) : text, {});
            const figure = old && element.firstElementChild;
            if (tokens.length === 1 && tokens[0].type === 'fence' && figure && figure.matches('.cs-code')) fillAuraCode(figure, tokens[0], growing);
            else {
                const fragment = document.createDocumentFragment();
                buildAuraNodes(tokens, fragment, growing);
                element.replaceChildren(fragment);
            }
            if (!old) {
                element.className = 'cs-md-block';
                host.append(element);
            }
            drawn[index] = { text, growing, element };
        });
        drawn.splice(blocks.length).forEach(item => item.element.remove());
    }

    function buildAuraNodes(tokens, root, growing) {
        const stack = [root];
        for (const token of tokens) {
            const parent = stack[stack.length - 1];
            if (token.nesting === -1) {
                stack.pop();
                continue;
            }
            if (token.nesting === 1) {
                const element = token.hidden ? parent : openAuraElement(token, parent);
                stack.push(element);
                continue;
            }
            switch (token.type) {
                case 'inline': buildAuraNodes(token.children || [], parent, growing); break;
                case 'softbreak': parent.append('\n'); break;
                case 'hardbreak': parent.append(document.createElement('br')); break;
                case 'hr': parent.append(document.createElement('hr')); break;
                case 'code_inline': parent.append(auraInlineCode(token.content)); break;
                case 'fence':
                case 'code_block': parent.append(fillAuraCode(createAuraCode(), token, growing)); break;
                case 'image': parent.append([token.content, token.attrGet('src')].filter(Boolean).join(' ')); break;
                default: parent.append(token.content || '');
            }
        }
    }

    // Returns the element that takes the content; for a table that is not the one that was appended.
    function openAuraElement(token, parent) {
        const type = token.type.replace(/_open$/, '');
        if (type === 'link') {
            const link = auraLink(AURA_MODEL.linkTarget(token.attrGet('href')));
            parent.append(link);
            return link;
        }
        const level = type === 'heading' ? Number(token.tag.slice(1)) : 0;
        // The window has headings of its own, so those of an answer start at the third level.
        const element = document.createElement(level ? 'h' + Math.min(6, level + 2) : AURA_ELEMENTS[type] || 'span');
        const align = /^text-align:(left|right|center)$/.exec(token.attrGet('style') || '');
        if (align) element.style.textAlign = align[1];
        if (type === 'ordered_list' && token.attrGet('start')) element.start = Number(token.attrGet('start')) || 1;
        if (type === 'table') {
            const frame = document.createElement('div');
            frame.className = 'cs-md-table';
            frame.append(element);
            parent.append(frame);
        } else parent.append(element);
        return element;
    }

    function auraLink(target) {
        if (!target) return document.createElement('span');
        const link = document.createElement('a');
        if (target.kind === 'file') {
            link.href = '#';
            link.title = target.path;
            link.addEventListener('click', bind(event => {
                event.preventDefault();
                openAuraFile(target);
            }));
            return link;
        }
        link.href = target.url;
        link.title = target.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        return link;
    }

    function openAuraFile({ path, line }) {
        const target = state;
        runAsyncStep(target, () => openFile(path, true, () => { if (line) jumpToLine(line, 1, true); })).catch(err => {
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
        });
    }

    // A file name in the text opens the file when Code Studio knows it.
    function auraInlineCode(text) {
        const code = document.createElement('code');
        code.textContent = text;
        const target = /^[\w@./-]+\.\w{1,8}(?::\d+)?$/.test(text) ? AURA_MODEL.linkTarget(text) : null;
        const path = target && target.kind === 'file' ? auraKnownFile(target.path) : '';
        if (!path) return code;
        const link = auraLink({ kind: 'file', path, line: target.line });
        link.className = 'cs-md-file';
        link.append(code);
        return link;
    }

    function auraKnownFile(path) {
        const known = new Set(state.openTabs.filter(isSourceTab).map(tab => tab.path).concat(state.recentFiles));
        Object.values(state.treeCache).forEach(entries => (entries || []).forEach(entry => { if (entry.type !== 'directory') known.add(entry.path); }));
        const full = normalizeCodeStudioPath(path);
        if (known.has(full)) return full;
        const ending = '/' + path.replace(/^\/+/, '');
        const matches = [...known].filter(item => item.endsWith(ending));
        return matches.length === 1 ? matches[0] : '';
    }

    /* ---- Code blocks ---- */

    function createAuraCode() {
        const figure = document.createElement('div');
        figure.className = 'cs-code';
        const head = document.createElement('div');
        head.className = 'cs-code-head';
        const badge = document.createElement('span');
        badge.className = 'cs-code-badge';
        const name = document.createElement('span');
        name.className = 'cs-row-label';
        const copy = studioButton('cs-iconbtn is-small', () => copyTextToClipboard(figure.auraSource));
        copy.dataset.agentCopy = '';
        setIcon(copy, 'copy', 14);
        setAttribute(copy, 'title', tr('desktop.copy'));
        setAttribute(copy, 'aria-label', tr('desktop.copy'));
        const insert = studioButton('cs-iconbtn is-small', () => insertAuraCode(figure.auraSource));
        insert.dataset.codeInsert = '';
        setIcon(insert, 'enter', 14);
        head.append(badge, name, insert, copy);
        const pre = document.createElement('pre');
        pre.className = 'cs-scroll';
        pre.tabIndex = 0;
        pre.append(document.createElement('code'));
        figure.append(head, pre);
        return figure;
    }

    function fillAuraCode(figure, token, growing) {
        const info = AURA_MODEL.codeInfo(token.info);
        const source = String(token.content || '').replace(/\n$/, '');
        const language = languageForPath(info.name);
        const code = figure.querySelector('code');
        if (figure.dataset.name !== info.name) {
            figure.dataset.name = info.name;
            figure.querySelector('.cs-code-badge').innerHTML = fileBadge(info.name || 'x.txt');
            const label = info.path || (language ? languageName(language) : info.word);
            setText(figure.querySelector('.cs-row-label'), label);
            setAttribute(figure.querySelector('.cs-row-label'), 'title', info.path || null);
            setAttribute(figure.querySelector('pre'), 'aria-label', label || tr('codeStudio.auraCode', 'Code'));
        }
        figure.auraSource = source;
        figure.classList.toggle('is-growing', !!growing);
        figure.querySelectorAll('button').forEach(button => { button.disabled = !!growing; });
        if (!growing) updateAuraInsert(figure.querySelector('[data-code-insert]'));
        if (info.word === 'diff' || info.word === 'patch') colourAuraDiff(code, source);
        else colourAuraCode(code, source, language);
        return figure;
    }

    // The colours of the editor, from the same highlighter and the same variables.
    function colourAuraCode(code, source, language) {
        const cm = state.cmModule;
        const support = cm && cm.highlightTree && source.length <= AURA_COLOUR_LIMIT ? languageExtension(cm, language)[0] : null;
        if (!support) {
            setText(code, source);
            return;
        }
        const fragment = document.createDocumentFragment();
        let at = 0;
        try {
            const style = studioHighlight(cm);
            mountAuraColours(style);
            cm.highlightTree((support.language || support).parser.parse(source), style, (from, to, classes) => {
                if (from > at) fragment.append(source.slice(at, from));
                const part = document.createElement('span');
                part.className = classes;
                part.textContent = source.slice(from, to);
                fragment.append(part);
                at = to;
            });
        } catch (err) {
            console.warn('Code Studio: colours of a code block failed', err);
            fragment.replaceChildren();
            at = 0;
        }
        fragment.append(source.slice(at));
        code.replaceChildren(fragment);
    }

    // An editor brings the rules of these classes with it. The chat also has code when no file was opened yet.
    function mountAuraColours(style) {
        if (!style.module || document.head.querySelector('style[data-cs-aura-colours]')) return;
        const sheet = document.createElement('style');
        sheet.dataset.csAuraColours = '';
        sheet.textContent = style.module.getRules();
        document.head.append(sheet);
    }

    function colourAuraDiff(code, source) {
        code.replaceChildren(...source.split('\n').map((line, index, all) => {
            const row = document.createElement('span');
            row.className = /^\+(?!\+\+)/.test(line) ? 'is-added' : /^-(?!--)/.test(line) ? 'is-removed' : line.startsWith('@@') ? 'is-place' : '';
            row.textContent = line + (index < all.length - 1 ? '\n' : '');
            return row;
        }));
    }

    function auraInsertReason() {
        if (!canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        return isSourceTab(activeTab()) && focusedEditorView(activeTab()) ? '' : tr('codeStudio.noFileOpen', 'No file open');
    }

    function updateAuraInsert(button) {
        const reason = auraInsertReason();
        const title = tr('codeStudio.auraInsert', 'Insert at the cursor');
        button.disabled = !!reason;
        setAttribute(button, 'title', reason ? `${title}\n${reason}` : title);
        setAttribute(button, 'aria-label', title);
    }

    // Goes in where the cursor stands, or takes the place of the selection, as one step for undo.
    function insertAuraCode(source) {
        if (auraInsertReason()) return;
        const view = focusedEditorView(activeTab());
        if (view.state && view.state.doc) {
            view.dispatch(view.state.replaceSelection(source), { scrollIntoView: true, userEvent: 'input.paste' });
        } else if (view.textarea) {
            const { selectionStart, selectionEnd, value } = view.textarea;
            view.setValue(value.slice(0, selectionStart) + source + value.slice(selectionEnd));
        }
        view.focus();
    }

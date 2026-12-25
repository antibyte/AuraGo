    // Aura: the code blocks of an answer, with their colours, and the texts that are too long to be drawn as what they are. Both are
    // untrusted: a sign that nobody sees is a point here, and whoever takes such a text hears about it first.

    const AURA_CODE_WEIGHT = 14;   // elements of a code block, and one more for so many signs of its text
    const AURA_COLOUR_SIGNS = 8;
    const AURA_LONG_FIRST = 6000;  // signs of a long text that are shown at first
    const AURA_LONG_SLICE = 20000; // and those of each slice when all of it is wanted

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
        const copy = studioButton('cs-iconbtn is-small', () => copyAuraText(copy, figure.auraSource));
        copy.dataset.agentCopy = '';
        setIcon(copy, 'copy', 14);
        setAttribute(copy, 'title', tr('desktop.copy'));
        setAttribute(copy, 'aria-label', tr('desktop.copy'));
        const insert = studioButton('cs-iconbtn is-small', () => askAboutSigns(insert, figure.auraSource, {
            without: tr('codeStudio.signInsertWithout', 'Insert without them'), asIs: tr('codeStudio.signInsertAsIs', 'Insert as it is'), run: insertAuraCode
        }));
        insert.dataset.codeInsert = '';
        setIcon(insert, 'enter', 14);
        head.append(badge, name, insert, copy);
        const signs = document.createElement('p');
        signs.className = 'cs-code-signs';
        signs.hidden = true;
        signs.innerHTML = `${csIcon('warning', 13)}<span></span>`;
        const pre = document.createElement('pre');
        pre.className = 'cs-scroll';
        pre.tabIndex = 0;
        pre.append(document.createElement('code'));
        figure.append(head, signs, pre);
        return figure;
    }

    function copyAuraText(button, text) {
        askAboutSigns(button, text, {
            without: tr('codeStudio.signCopyWithout', 'Copy without them'), asIs: tr('codeStudio.signCopyAsIs', 'Copy as it is'), run: copyTextToClipboard
        });
    }

    function nameAuraCode(figure, info) {
        const language = languageForPath(info.name);
        if (figure.dataset.name === info.name) return language;
        figure.dataset.name = info.name;
        figure.querySelector('.cs-code-badge').innerHTML = fileBadge(info.name || 'x.txt');
        const label = info.path || (language ? languageName(language) : info.word);
        setSignText(figure.querySelector('.cs-row-label'), label);
        setAttribute(figure.querySelector('.cs-row-label'), 'title', info.path ? signText(info.path) : null);
        setAttribute(figure.querySelector('pre'), 'aria-label', label ? signText(label) : tr('codeStudio.auraCode', 'Code'));
        return language;
    }

    // While it is written it is plain text, and only what is new goes in: a long file would be drawn from its start again and again.
    function growAuraCode(figure, { info, code }) {
        nameAuraCode(figure, AURA_MODEL.codeInfo(info));
        figure.classList.add('is-growing');
        figure.querySelectorAll('.cs-code-head > button').forEach(button => { button.disabled = true; });
        const element = figure.querySelector('code');
        const { firstChild } = element;
        const known = figure.auraSource || '';
        figure.auraSource = code;
        if (isLongCode(code)) drawAuraLong(element, code);
        else if (firstChild && firstChild === element.lastChild && firstChild.nodeType === Node.TEXT_NODE && code.startsWith(known) && firstChild.length === known.length) firstChild.appendData(signText(code.slice(known.length)));
        else setText(element, signText(code));
    }

    function isLongCode(code) { return code.length > AURA_MODEL.LIMITS.code || AURA_MODEL.longestLine(code) > AURA_MODEL.LIMITS.line; }

    // bare: without colours, because there is so much in the answer already.
    function fillAuraCode(figure, token, growing, bare) {
        const info = AURA_MODEL.codeInfo(token.info);
        const source = String(token.content || '').replace(/\n$/, '');
        const language = nameAuraCode(figure, info);
        const code = figure.querySelector('code');
        figure.auraSource = source;
        figure.classList.toggle('is-growing', !!growing);
        figure.querySelectorAll('.cs-code-head > button').forEach(button => { button.disabled = !!growing; });
        if (!growing) updateAuraInsert(figure.querySelector('[data-code-insert]'));
        const sum = growing ? '' : signSum(source);
        const signs = figure.querySelector('.cs-code-signs');
        signs.hidden = !sum;
        setText(signs.lastElementChild, sum);
        if (isLongCode(source)) drawAuraLong(code, source);
        else if (growing || bare) setText(code, signText(source));
        else if (info.word === 'diff' || info.word === 'patch') colourAuraDiff(code, source);
        else colourAuraCode(code, source, language);
        return figure;
    }

    // The colours of the editor, from the same highlighter and the same variables.
    function colourAuraCode(code, source, language) {
        const cm = state.cmModule;
        const support = cm && cm.highlightTree ? languageExtension(cm, language)[0] : null;
        let fragment = document.createDocumentFragment();
        let write = signWriter(source);
        let at = 0;
        try {
            const style = support && studioHighlight(cm);
            if (support) {
                mountAuraColours(style);
                cm.highlightTree((support.language || support).parser.parse(source), style, (from, to, classes) => {
                    if (from > at) write(fragment, at, from);
                    const part = document.createElement('span');
                    part.className = classes;
                    write(part, from, to);
                    fragment.append(part);
                    at = to;
                });
            }
        } catch (err) {
            console.warn('Code Studio: colours of a code block failed', err);
            fragment = document.createDocumentFragment();
            write = signWriter(source);
            at = 0;
        }
        write(fragment, at, source.length);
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
        const write = signWriter(source);
        let at = 0;
        code.replaceChildren(...source.split('\n').map((line, index, all) => {
            const row = document.createElement('span');
            row.className = /^\+(?!\+\+)/.test(line) ? 'is-added' : /^-(?!--)/.test(line) ? 'is-removed' : line.startsWith('@@') ? 'is-place' : '';
            const end = at + line.length + (index < all.length - 1 ? 1 : 0);
            write(row, at, end);
            at = end;
            return row;
        }));
    }

    /* ---- Long texts ---- */

    // A part of an answer as the text it is made of. first: how much of a longer text is shown at once.
    function drawAuraPlain(element, text, first = AURA_LONG_FIRST) {
        let plain = element.firstElementChild;
        if (!plain || !plain.matches('.cs-md-plain')) {
            plain = document.createElement('div');
            plain.className = 'cs-md-plain';
            element.replaceChildren(plain);
        }
        if (text.length > first || AURA_MODEL.wrapsUntil(text) < text.length) drawAuraLong(plain, text, first);
        else {
            plain.auraLong = null;
            setSignText(plain, text);
        }
    }

    // The beginning of the text, and a button for all of it. Then it comes in slices with a pause after each, so the page goes on
    // meanwhile. The text may have grown since the last call.
    function drawAuraLong(host, text, first = AURA_LONG_FIRST) {
        let long = host.auraLong;
        if (!long || !text.startsWith(long.shown)) {
            const more = studioButton('cs-btn is-small cs-long-more', () => {
                long.all = true;
                more.disabled = true;
                addAuraSlices(host);
            });
            long = host.auraLong = { text, shown: '', all: false, more, timer: 0 };
            host.csSigned = null;
            host.replaceChildren(more);
            addAuraSlice(host, first);
        }
        long.text = text;
        const size = formatBytes(new Blob([text]).size);
        setText(long.more, long.all ? tr('codeStudio.auraShowsAll', 'Showing all of it ({{size}})\u2026', { size }) : tr('codeStudio.auraShowAll', 'Show all of it ({{size}})', { size }));
        if (long.all) addAuraSlices(host);
    }

    function addAuraSlice(host, size) {
        const { auraLong: long } = host;
        const [part] = AURA_MODEL.pieces(long.text.slice(long.shown.length, long.shown.length + size + 1), size);
        const slice = document.createElement('div');
        slice.append(...signNodes(part));
        long.shown += part;
        // An element ends its line. A sign says that the text does not.
        slice.classList.toggle('is-cut', !part.endsWith('\n') && long.shown.length < long.text.length);
        long.more.before(slice);
    }

    function addAuraSlices(host) {
        const { auraLong: long } = host;
        clearTimeout(long.timer);
        long.timer = setTimeout(bind(() => {
            if (!host.isConnected || host.auraLong !== long) return;
            if (long.shown.length < long.text.length) {
                if (long.more.previousElementSibling && !long.shown.endsWith('\n')) long.more.previousElementSibling.classList.add('is-cut'); // It may have grown.
                addAuraSlice(host, AURA_LONG_SLICE);
                addAuraSlices(host);
            }
            long.more.hidden = long.shown.length >= long.text.length;
        }), 0);
    }

    /* ---- Into the editor ---- */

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
            const annotations = state.cmModule.isolateHistory.of('full');
            view.dispatch(view.state.replaceSelection(source), { scrollIntoView: true, userEvent: 'input.paste', annotations });
        } else if (view.textarea) {
            const { selectionStart, selectionEnd, value } = view.textarea;
            view.setValue(value.slice(0, selectionStart) + source + value.slice(selectionEnd));
        }
        view.focus();
    }

    // "@" in the field of Aura: a list of the files and symbols of the project. What is chosen stands in the text by its name, and
    // goes along as a chip for as long as the name is there. A file sends its path, because Aura reads it herself; a symbol sends
    // the lines it stands in.

    const AURA_MENTION_FILES = 8;
    const AURA_MENTION_SYMBOLS = 6;
    const AURA_MENTION_REST_MS = 250;

    // The keyboard stays in the field, the list only shows where it is.
    function createAuraMentions(panel) {
        const { form, box } = panel;
        const list = document.createElement('div');
        list.className = 'cs-aura-mentions';
        list.id = studioDomId();
        list.hidden = true;
        setAttribute(list, 'role', 'listbox');
        setAttribute(list, 'aria-label', tr('codeStudio.auraMentions', 'Files and symbols'));
        list.addEventListener('mousedown', event => event.preventDefault());
        form.prepend(list);
        setAttribute(box, 'aria-autocomplete', 'list');
        setAttribute(box, 'aria-haspopup', 'listbox');
        panel.mentions = { list, from: -1, query: '', rows: [], active: '', dismissed: -1, control: null, timer: 0 };
        const follow = bind(event => { if (!event.isComposing) updateAuraMentions(); });
        box.addEventListener('input', follow);
        box.addEventListener('compositionend', bind(updateAuraMentions));
        box.addEventListener('click', follow);
        box.addEventListener('keyup', bind(event => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) updateAuraMentions(); }));
        box.addEventListener('blur', bind(closeAuraMentions));
        form.addEventListener('keydown', bind(onAuraMentionKey), true); // before Enter sends the message
        registerDisposer(closeAuraMentions);
    }

    function updateAuraMentions() {
        const { box, mentions } = state.auraPanel;
        const found = box.selectionStart === box.selectionEnd ? AURA_CONTEXT.mentionAt(box.value, box.selectionStart) : null;
        if (!found || found.from !== mentions.dismissed) mentions.dismissed = -1;
        if (!found || found.from === mentions.dismissed) {
            closeAuraMentions();
            return;
        }
        const known = mentions.from === found.from && mentions.query === found.query && !mentions.list.hidden;
        Object.assign(mentions, found);
        if (known) return;
        mentions.active = '';
        renderAuraMentions();
        lookUpAuraMentions(mentions);
    }

    function closeAuraMentions() {
        const mentions = state && state.auraPanel && state.auraPanel.mentions;
        if (!mentions) return;
        clearTimeout(mentions.timer);
        if (mentions.control) mentions.control.abort();
        Object.assign(mentions, { from: -1, query: '', rows: [], control: null });
        mentions.list.hidden = true;
        const { box } = state.auraPanel;
        setAttribute(box, 'aria-controls', null);
        setAttribute(box, 'aria-activedescendant', null);
    }

    // What is not known yet comes while the list is open: the names of all files, and the symbols of the project.
    function lookUpAuraMentions(mentions) {
        const instance = state;
        const { query } = mentions;
        const current = () => isLiveInstance(instance) && instance.auraPanel.mentions === mentions && mentions.from >= 0 && mentions.query === query;
        const draw = () => { if (current()) runWithInstance(instance, renderAuraMentions); };
        clearTimeout(mentions.timer);
        if (mentions.control) mentions.control.abort();
        const control = mentions.control = new AbortController();
        refreshProjectIndex().then(draw);
        if (query.length < 2 || knownProjectSymbols(query).complete) return;
        mentions.timer = setTimeout(() => {
            if (current()) runWithInstance(instance, () => lookUpProjectSymbols(query, { signal: control.signal, came: draw })).then(draw, () => {}); // Without them there are still the files.
        }, AURA_MENTION_REST_MS);
    }

    // Files first: the open ones and those used last without a word, else what fits.
    function auraMentionRows(query) {
        const open = state.openTabs.filter(isSourceTab).map(tab => tab.path);
        const last = [...new Set([...open.slice().reverse(), ...state.recentFiles])].map(codeStudioDesktopPath);
        const index = projectIndex().files;
        const files = !query ? last : index ? PALETTE_MODEL.findFiles(index, query, { recent: new Map(last.map((path, at) => [path, at])), limit: AURA_MENTION_FILES }).rows.map(row => row.path)
            : last.filter(path => path.toLowerCase().includes(query.toLowerCase()));
        const symbols = query ? PALETTE_MODEL.findSymbols(knownProjectSymbols(query).symbols, query, AURA_MENTION_SYMBOLS).rows.map(row => row.symbol) : [];
        const rows = files.slice(0, AURA_MENTION_FILES).map(path => ({ key: 'file:' + path, path: normalizeCodeStudioPath(path), name: baseName(path), detail: path.slice(0, -baseName(path).length - 1) }));
        // An exact name of a symbol is meant, not a file that has the same letters somewhere.
        const exact = symbols.filter(symbol => symbol.name.toLowerCase() === query.toLowerCase());
        const named = symbol => ({ key: `symbol:${symbol.path}:${symbol.line}:${symbol.name}`, path: symbol.path, name: symbol.name, symbol, detail: `${baseName(symbol.path)}:${symbol.line}` });
        return [...exact.map(named), ...rows, ...symbols.filter(symbol => !exact.includes(symbol)).map(named)];
    }

    function renderAuraMentions() {
        const { box, mentions } = state.auraPanel;
        const { list, query } = mentions;
        const rows = mentions.rows = auraMentionRows(query);
        if (!rows.some(row => row.key === mentions.active)) mentions.active = rows.length ? rows[0].key : '';
        const waits = !!projectIndex().loading && !projectIndex().files;
        const items = rows.length ? rows.map((row, at) => ({ key: row.key, row, at }))
            : [{ key: 'note', text: waits ? tr('codeStudio.auraFilesLoading', 'The files are being read…') : tr('codeStudio.auraNoMatch', 'Nothing with that name') }];
        syncChildren(list, items, ({ row }) => {
            const option = document.createElement(row ? 'div' : 'p');
            option.className = row ? 'cs-row cs-aura-mention' : 'cs-aura-list-note';
            if (!row) return option;
            option.id = studioDomId();
            setAttribute(option, 'role', 'option');
            option.innerHTML = `<span class="cs-aura-mention-sign">${row.symbol ? symbolSign(row.symbol) : fileBadge(row.path)}</span><span class="cs-row-label"></span><span class="cs-aura-mention-place"></span>`;
            option.addEventListener('click', bind(() => chooseAuraMention(option.auraRow)));
            option.addEventListener('mousemove', bind(() => { if (mentions.active !== option.auraRow.key) moveAuraMention(option.auraRow.key); }));
            return option;
        }, (option, { row, text }) => {
            if (!row) {
                setText(option, text);
                return;
            }
            option.auraRow = row;
            const label = option.children[1];
            const drawn = `${row.name}|${query}`;
            if (label.dataset.drawn !== drawn) {
                label.dataset.drawn = drawn;
                label.replaceChildren(...auraMarked(row.name, query));
            }
            setSignText(option.lastElementChild, row.detail);
            setAttribute(option, 'title', signText(codeStudioDesktopPath(row.path)));
            setAttribute(option, 'aria-selected', String(row.key === mentions.active));
            option.classList.toggle('is-active', row.key === mentions.active);
        });
        list.hidden = false;
        setAttribute(box, 'aria-controls', list.id);
        const active = list.querySelector('.is-active');
        setAttribute(box, 'aria-activedescendant', active ? active.id : null);
        if (active) active.scrollIntoView({ block: 'nearest' });
    }

    function auraMarked(name, query) {
        const parts = [];
        let at = 0;
        PALETTE_MODEL.marks(name, query).forEach(([from, to]) => {
            parts.push(...signNodes(name.slice(at, from)), Object.assign(document.createElement('b'), { textContent: signText(name.slice(from, to)) }));
            at = to;
        });
        return [...parts, ...signNodes(name.slice(at))];
    }

    function moveAuraMention(key) {
        state.auraPanel.mentions.active = key;
        renderAuraMentions();
    }

    function onAuraMentionKey(event) {
        const { mentions, box } = state.auraPanel;
        if (event.isComposing || event.target !== box || mentions.list.hidden) return;
        const { rows, active } = mentions;
        const at = rows.findIndex(row => row.key === active);
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (event.key === 'Escape') {
            mentions.dismissed = mentions.from;
            closeAuraMentions();
        } else if (step && rows.length) moveAuraMention(rows[(at + step + rows.length) % rows.length].key);
        else if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey && at >= 0) chooseAuraMention(rows[at]);
        else return;
        event.preventDefault();
        event.stopPropagation();
    }

    function chooseAuraMention({ path, name, symbol }) {
        const { box, mentions } = state.auraPanel;
        const { aura } = state;
        const { from } = mentions;
        const caret = box.selectionStart;
        const others = aura.attachments.filter(item => item.mention && AURA_CONTEXT.hasMention(aura.draft, item.mention));
        const same = others.find(item => item.path === path && (symbol ? item.kind === 'symbol' && item.from === symbol.line : item.kind === 'file'));
        const long = symbol ? `${baseName(path)}:${name}` : codeStudioDesktopPath(path);
        const mention = same ? same.mention : AURA_CONTEXT.mentionName(name, long, others.map(item => item.mention));
        closeAuraMentions();
        if (!same) {
            const item = symbol ? { kind: 'symbol', path, from: symbol.line, to: symbol.endLine || 0, label: name, mention, loading: ++auraTurnIds } : { kind: 'file', path, label: '', mention };
            aura.attachments = [...aura.attachments.filter(other => other.mention !== mention), item];
            if (symbol) readAuraSymbol(item);
        }
        typeIntoAura(from, caret, mention + ' ');
    }

    // As if it was typed, so that one step back takes it out again.
    function typeIntoAura(from, to, text) {
        const { box } = state.auraPanel;
        box.focus({ preventScroll: true });
        box.setSelectionRange(from, to);
        if (document.execCommand('insertText', false, text)) return;
        box.setRangeText(text, from, to, 'end');
        box.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function startAuraMention() {
        if (!state.auraPanel) return;
        const { box } = state.auraPanel;
        const { selectionStart: from, selectionEnd: to, value } = box;
        typeIntoAura(from, to, from && !/\s/.test(value[from - 1]) ? ' @' : '@');
        updateAuraMentions();
    }

    // The lines of a symbol, from the tab when the file is open, else from the disk. Aura gets the path and the line in any case.
    async function readAuraSymbol(item) {
        const target = state;
        const { aura } = target;
        const { path, from, label } = item;
        const read = { ...item, loading: 0 };
        const ask = requestsOf(target);
        try {
            if (!SENSITIVE_MODEL.isSensitivePath(path)) {
                let tab = textTabOf(path);
                if (!tab || tab.problem) {
                    const { file } = await ask(() => readTabFile(target, path, true)) || {};
                    tab = file ? Object.assign(newFileTab(path, ''), { text: DOC.plainText(String(file.content || '')).text }) : null;
                }
                const symbol = tab && runWithInstance(target, () => symbolsOfTab(tab).find(other => other.name === label && Math.abs(other.line - from) < 3));
                const lines = tab ? editorValue(tab).split('\n') : [];
                const last = symbol && symbol.endLine || item.to || from;
                const text = lines.slice(from - 1, last).join('\n');
                Object.assign(read, { to: last, text: AI_MODEL.firstCharacters(text, AURA_CONTEXT.SYMBOL_CHARACTERS) });
                read.cut = read.text.length < text.length;
            }
        } catch (_) { /* Then only its place goes along. */ }
        if (!ask.here()) return;
        runWithInstance(target, () => {
            aura.attachments = aura.attachments.map(other => (other === item ? read : other));
            auraAttachmentCame();
        });
    }

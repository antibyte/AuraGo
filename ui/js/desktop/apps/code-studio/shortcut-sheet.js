    // The overview of all shortcuts, made from the command registry. The search in it finds a command by its name, by other words
    // for it and by its keys, as they stand on the keyboard ("Strg B") or as they are spoken ("Strg + B").

    // Keys that belong to no command: they act inside of a list or together with the mouse.
    function shortcutExtras() {
        return {
            edit: [{ label: tr('codeStudio.addCursor', 'Add Cursor'), keys: ['Alt+Click'] }],
            go: [
                { label: tr('codeStudio.clickDefinition', 'Go to the definition while the language server is running, otherwise add a cursor'), keys: ['Ctrl+Click'] },
                { label: tr('codeStudio.openToSide', 'Open to the Side'), keys: ['Ctrl+Enter'] },
                { label: tr('codeStudio.askFromSearch', 'Ask Aura from the command palette'), keys: ['Shift+Enter'] }
            ],
            explorer: [
                { label: tr('codeStudio.treeNavigate', 'Navigate with arrow keys'), keys: ['Up', 'Down', 'Left', 'Right'] },
                { label: tr('codeStudio.renameFile', 'Rename File'), keys: ['F2'] },
                { label: tr('desktop.delete', 'Delete'), keys: ['Delete'] }
            ]
        };
    }

    // [{ title, rows: [{ label, keys, words }] }]. A category that a package brings along gets a section of its own.
    function shortcutSections() {
        const extras = shortcutExtras();
        const sections = new Map(['file', 'tabs', 'edit', 'view', 'go', 'run', 'debug', 'git', 'aura', 'ai'].map(category => [category, []]));
        commandTable.forEach(command => {
            const keys = [command.shortcut, ...(command.moreShortcuts || [])].filter(Boolean);
            if (!keys.length) return;
            if (!sections.has(command.category)) sections.set(command.category, []);
            sections.get(command.category).push({ label: commandLabel(command.id), keys, words: command.words });
        });
        sections.set('explorer', []);
        return Array.from(sections, ([category, rows]) => ({
            title: category === 'explorer' ? tr('codeStudio.shortcutsExplorer', 'Explorer') : commandCategory(category) || category,
            rows: rows.concat(extras[category] || [])
        })).filter(section => section.rows.length);
    }

    // The keys that work while the terminal has the focus, one example for each kind.
    function terminalNote() {
        const key = shortcut => shortcutText(shortcut);
        return tr('codeStudio.shortcutsTerminal', 'In the terminal the keys belong to the shell. These still work there: {{keys}} and everything with {{shift}} or {{alt}}.', {
            keys: ['Control+`', 'Ctrl+J', 'Ctrl+P', 'F5', 'Shift+F5', 'Ctrl+=', 'Ctrl+-'].map(key).join(', '), shift: key('Ctrl+Shift+A').replace(/\s?A$/, ''), alt: key('Ctrl+Alt+A').replace(/\s?A$/, '')
        });
    }

    // Only what really stands there counts. A single letter means the key of that name, not every word it occurs in.
    function shortcutListHtml(sections, query) {
        const wanted = PALETTE_MODEL.fold(query).split(/[\s+]+/).filter(Boolean);
        const has = (text, word) => (word.length > 1 ? text.includes(word) : text.split(/[\s+]+/).includes(word));
        const keyText = keys => PALETTE_MODEL.fold(`${shortcutText(keys)} ${shortcutSpoken(keys)}`);
        const fits = (row, title) => {
            const text = [PALETTE_MODEL.fold(`${row.label} ${title}`), ...row.keys.map(keyText)].join(' ');
            const others = ' ' + PALETTE_MODEL.fold((row.words || []).join(' ')); // These count from the beginning of a word on.
            return wanted.every(word => has(text, word) || (word.length > 1 && others.includes(' ' + word)));
        };
        // Marked is the name when the words stand in it, otherwise the keys that have them.
        const name = label => {
            const text = PALETTE_MODEL.fold(label);
            const word = wanted.filter(item => item.length > 1 && text.includes(item)).sort((a, b) => b.length - a.length)[0];
            return markedHTML(label, word ? [[text.indexOf(word), text.indexOf(word) + word.length]] : []);
        };
        const keyHits = (row, keys) => {
            const rest = wanted.filter(word => !has(PALETTE_MODEL.fold(row.label), word));
            return rest.length > 0 && rest.every(word => has(keyText(keys), word));
        };
        const html = sections.map(section => {
            const rows = section.rows.filter(row => fits(row, section.title));
            return rows.length ? `<section class="cs-shortcut-section"><h4>${esc(section.title)}</h4><dl>${rows.map(row => `<div class="cs-shortcut-row">
                <dt>${name(row.label)}</dt><dd>${row.keys.map(keys => `<span${keyHits(row, keys) ? ' class="is-hit"' : ''}>${shortcutKbd(keys)}</span>`).join('')}</dd></div>`).join('')}</dl></section>` : '';
        }).join('');
        return html ? `<div class="cs-shortcut-columns">${html}</div>` : `<p class="cs-shortcut-empty">${esc(tr('codeStudio.noShortcutFound', 'No shortcut fits. The command palette also finds commands without one:'))} ${shortcutKbd(commandTable.get('command-palette').shortcut)}</p>`;
    }

    function showShortcutOverlay() {
        const instance = state;
        if (instance.shortcutClose) { instance.shortcutClose(); return; }
        const close = tr('desktop.close', 'Close');
        const search = tr('codeStudio.searchShortcuts', 'Search commands or keys');
        const sections = shortcutSections();
        const overlay = document.createElement('div');
        overlay.className = 'cs-shortcut-overlay';
        overlay.innerHTML = `<div class="cs-shortcut-modal" role="dialog" aria-modal="true" aria-labelledby="cs-shortcut-title">
            <div class="cs-shortcut-modal-head">
                <h3 id="cs-shortcut-title">${esc(tr('codeStudio.keyboardShortcuts', 'Keyboard Shortcuts'))}</h3>
                <div class="cs-field">${csIcon('search', 14)}<input type="text" data-shortcut-search placeholder="${esc(search)}" aria-label="${esc(search)}" autocomplete="off" spellcheck="false" inputmode="search" enterkeyhint="search"></div>
                <button type="button" class="cs-iconbtn" data-close-overlay title="${esc(close)}" aria-label="${esc(close)}">${csIcon('close', 16)}</button>
            </div>
            <div class="cs-shortcut-modal-body cs-scroll" tabindex="0" data-shortcut-list>${shortcutListHtml(sections, '')}</div>
            <p class="cs-shortcut-note">${esc(terminalNote())}</p>
            <div class="cs-sr" role="status" data-shortcut-count></div>
        </div>`;
        document.body.appendChild(overlay);
        const releaseFocus = trapDialogFocus(overlay);
        const input = overlay.querySelector('[data-shortcut-search]');
        const list = overlay.querySelector('[data-shortcut-list]');
        let unregister = () => {};
        const done = () => {
            unregister();
            instance.shortcutClose = null;
            overlay.remove();
            releaseFocus();
        };
        const filter = bind(() => {
            list.innerHTML = shortcutListHtml(sections, input.value.trim());
            list.scrollTop = 0;
            const empty = list.querySelector('.cs-shortcut-empty');
            setText(overlay.querySelector('[data-shortcut-count]'), empty ? empty.textContent : input.value.trim() ? tr('codeStudio.resultCount', 'Results: {{count}}', { count: list.querySelectorAll('.cs-shortcut-row').length }) : '');
        });
        unregister = registerDisposer(done);
        instance.shortcutClose = done;
        input.addEventListener('input', filter);
        overlay.addEventListener('keydown', event => {
            if (event.isComposing) return;
            if (event.key === 'Escape') {
                // One step back: first the search, then the overview.
                if (input.value) { input.value = ''; filter(); input.focus(); } else done();
            } else if (event.target === input && PALETTE_STEPS[event.key]) list.scrollBy({ top: Math.sign(PALETTE_STEPS[event.key]) * (event.key.startsWith('Page') ? list.clientHeight - 40 : 52) });
            else return;
            event.preventDefault();
            event.stopPropagation();
        });
        overlay.querySelector('[data-close-overlay]').addEventListener('click', done);
        overlay.addEventListener('mousedown', event => { if (event.target === overlay) done(); });
        input.focus();
    }

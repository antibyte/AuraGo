// The palette shares the toolbar's enabled states and CodeMirror's command implementations.
(function () {
    'use strict';
    let serial = 0;
    window.WasBasIDE.createCommands = function ({ root, t, state, layout, showBuffer, projectFiles, jumpTo, isBas, readStore, writeStore, getEditor }) {
        const part = name => root.querySelector('[data-wb="' + name + '"]');
        const label = name => t('wasbas.library.' + name);
        const dialog = document.createElement('dialog');
        const input = document.createElement('input');
        const list = document.createElement('div');
        const wrapKey = 'aurago.wasbas.wrap.v1';
        let wrap = readStore(wrapKey) === '1';
        let searchFiles = null;
        let entries = [];
        let results = [];
        let selected = 0;
        dialog.className = 'wb-palette';
        dialog.setAttribute('aria-label', label('commands'));
        list.id = 'wb-palette-' + (++serial);
        list.setAttribute('role', 'listbox');
        input.type = 'search';
        input.setAttribute('role', 'combobox');
        input.setAttribute('aria-controls', list.id);
        input.setAttribute('aria-expanded', 'true');
        input.setAttribute('aria-label', label('commands'));
        input.autocomplete = 'off';
        dialog.append(input, list);
        root.append(dialog);

        function edit(action) {
            layout.editor();
            const editor = getEditor();
            if (action === 'wrap') {
                wrap = !wrap;
                writeStore(wrapKey, wrap ? '1' : '');
                editor.setWrap(wrap);
                editor.focus();
            } else editor.command(action);
        }

        function open(filesOnly, projectSearch = false) {
            if (dialog.open) return;
            searchFiles = projectSearch ? projectFiles().files.filter(file => isBas(file.path)) : null;
            entries = [];
            const add = (name, hint, run) => entries.push({ name, hint, run });
            if (!filesOnly) {
                if (state.current && getEditor()) {
                    add(label('search'), 'Ctrl+Shift+F', () => open(true, true));
                    for (const [key, hint] of Object.entries({ find: 'Ctrl+F', line: 'Ctrl+Alt+G', undo: 'Ctrl+Z',
                        redo: 'Ctrl+Y', comment: 'Ctrl+/', wrap: 'Alt+Z' })) {
                        add(label(key) + (key === 'wrap' && wrap ? ' ✓' : ''), hint, () => edit(key));
                    }
                }
                for (const key of ['new-project', 'generate', 'add-form', 'new-file', 'insert-asset', 'keep', 'save', 'format', 'run', 'stop', 'restart',
                    'view-code', 'view-design', 'view-split', 'view-preview', 'install', 'export', 'handbook']) {
                    const el = part(key);
                    if (!el || el.hidden || el.disabled || (!state.project && key.startsWith('view-'))) continue;
                    add(el.getAttribute('aria-label') || el.title, '', () => el.click());
                }
            }
            for (const { path } of state.buffers) {
                if (!isBas(path)) continue;
                add(path, path === state.current ? '✓' : '', () => { layout.editor(); showBuffer(path); getEditor()?.focus(); });
            }
            for (const el of root.querySelectorAll('[data-wb="project"], [data-wb="example"]')) {
                const group = el.closest('details')?.querySelector('summary')?.firstChild?.textContent;
                add(el.querySelector('.wb-item-title').textContent, group || t('wasbas.project.heading'), () => el.click());
            }
            dialog.dataset.mode = projectSearch ? 'search' : 'commands';
            input.placeholder = projectSearch ? label('search') : filesOnly ? label('quick') : label('commands');
            input.setAttribute('aria-label', input.placeholder);
            input.value = '';
            dialog.showModal();
            filter();
            input.focus();
        }

        function select(index) {
            if (!results.length) return;
            list.children[selected]?.setAttribute('aria-selected', 'false');
            selected = (index + results.length) % results.length;
            const row = list.children[selected];
            row.setAttribute('aria-selected', 'true');
            row.scrollIntoView({ block: 'nearest' });
            input.setAttribute('aria-activedescendant', row.id);
        }

        // Search the current buffers including edits, with a bounded result list even for generated data.
        function matches(query) {
            const found = [];
            for (const file of searchFiles) {
                const lines = file.text.split(/\r?\n/);
                for (let i = 0; i < lines.length; i++) {
                    const col = lines[i].toLocaleLowerCase().indexOf(query);
                    if (col < 0) continue;
                    const start = Math.max(0, col - 30);
                    const name = (start ? '…' : '') + lines[i].slice(start, col + 72).trim();
                    found.push({ name, hint: file.path + ':' + (i + 1), run: () => jumpTo({ file: file.path, line: i + 1, col: col + 1 }) });
                    if (found.length >= 100) return found;
                }
            }
            return found;
        }

        function filter() {
            const query = input.value.toLocaleLowerCase().trim();
            const words = query.split(/\s+/);
            results = searchFiles ? (query ? matches(query) : []) : entries.filter(entry => words.every(word => (entry.name + ' ' + entry.hint).toLocaleLowerCase().includes(word)));
            list.replaceChildren();
            input.removeAttribute('aria-activedescendant');
            if (!results.length) list.textContent = searchFiles && !query ? label('searchHint') : t('wasbas.layout.none');
            results.forEach(({ name, hint }, index) => {
                const row = document.createElement('div');
                row.setAttribute('role', 'option');
                row.id = list.id + '-' + index;
                const note = document.createElement('kbd');
                note.textContent = hint;
                row.append(name);
                if (hint) row.append(note);
                row.onclick = () => execute(index);
                list.append(row);
            });
            select(0);
        }

        function execute(index) {
            const entry = results[index];
            if (!entry) return;
            dialog.close();
            entry.run();
        }

        function keydown(event) {
            if (event.isComposing || event.defaultPrevented) return;
            if (dialog.open) {
                if (event.key === 'Enter') execute(selected);
                else if (event.key === 'ArrowDown') select(selected + 1);
                else if (event.key === 'ArrowUp') select(selected - 1);
                else if (event.key === 'Escape') dialog.close();
                else {
                    event.stopPropagation();
                    return;
                }
            } else if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'p') {
                open(!event.shiftKey);
            } else if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.code === 'KeyF' && state.current) {
                open(true, true);
            } else if (event.altKey && event.code === 'KeyZ' && state.current && getEditor()) {
                edit('wrap');
            } else return;
            event.preventDefault();
            event.stopPropagation();
        }

        dialog.onclose = () => {
            if (dialog.open) return;
            searchFiles = null;
            entries = [];
            results = [];
            list.replaceChildren();
        };
        input.oninput = filter;
        dialog.onclick = event => {
            if (event.target !== dialog) return;
            const box = dialog.getBoundingClientRect();
            if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
        };
        part('commands').onclick = () => open(false);
        root.addEventListener('keydown', keydown, true);
        return {
            ready: () => getEditor().setWrap(wrap),
            dispose() { dialog.close(); root.removeEventListener('keydown', keydown, true); }
        };
    };
})();

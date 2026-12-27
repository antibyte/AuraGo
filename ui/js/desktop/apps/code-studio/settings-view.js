    // The settings as a tab: a search, the sections, and one row for each setting with its control and the way back to the
    // default. A change acts at once, there is nothing to apply. The values are in settings.js, the colour themes and the
    // sample in settings-appearance.js, what concerns Aura in settings-ai.js.
    //
    // A row: { id, label, hint, words, control(row) => element, update(), isStandard(), standardText(), reset() }. Rows of
    // editorSettings() are made by settingRow(), which needs only the key and the kind of control.

    registerEditorKind('settings', { title: () => tr('desktop.app_settings', 'Settings'), icon: () => 'settings', mount: mountSettings });

    // The command toggles nothing: it brings the settings to the front and puts the keyboard into the search.
    function openEditorSettings() {
        openEditorKind('settings', {});
        focusEditor();
    }

    /* ---- Rows ---- */

    function settingRow(key, texts, kind) {
        const change = value => updateEditorSettings({ [key]: value });
        const standard = () => normalizeEditorSettings(null)[key];
        const value = () => editorSettings()[key];
        const control = kind.build({ key, value, change, label: texts.label });
        return Object.assign({
            id: key, isStandard: () => value() === standard(), reset: () => change(standard()),
            standardText: () => kind.textOf(standard())
        }, texts, control, { words: [...(texts.words || []), ...(control.words || [])] });
    }

    // One of a few values, all visible.
    function choiceSetting(options) {
        const list = () => (typeof options === 'function' ? options() : options);
        const textOf = value => (list().find(option => option.value === value) || {}).label || String(value);
        return {
            textOf,
            build({ key, value, change, label }) {
                let group;
                const buttons = () => Array.from(group.children);
                return {
                    words: list().map(option => option.label),
                    control() {
                        group = document.createElement('div');
                        group.className = 'cs-seg';
                        group.dataset.setting = key;
                        setAttribute(group, 'role', 'radiogroup');
                        setAttribute(group, 'aria-label', label);
                        list().forEach(option => {
                            const button = studioButton('', () => change(option.value));
                            button.dataset.value = option.value;
                            button.textContent = option.label;
                            setAttribute(button, 'role', 'radio');
                            group.append(button);
                        });
                        group.addEventListener('keydown', bind(event => moveInToolbar(event, group, 'button', true)));
                        return group;
                    },
                    update() {
                        buttons().forEach((button, index) => {
                            const checked = list()[index].value === value();
                            setAttribute(button, 'aria-checked', String(checked));
                            button.tabIndex = checked ? 0 : -1;
                        });
                    }
                };
            }
        };
    }

    // On or off.
    function switchSetting(on = true, off = false) {
        return {
            textOf: value => (value === on ? tr('desktop.on', 'On') : tr('desktop.off', 'Off')),
            build({ key, value, change, label }) {
                let button;
                return {
                    control() {
                        button = studioButton('cs-settings-switch', () => change(value() === on ? off : on));
                        button.dataset.setting = key;
                        setAttribute(button, 'role', 'switch');
                        setAttribute(button, 'aria-label', label);
                        return button;
                    },
                    update: () => setAttribute(button, 'aria-checked', String(value() === on))
                };
            }
        };
    }

    // Every section with its rows. A section can also bring content of its own: extra() => element, with update(query).
    function settingsSections() {
        const plainNumber = value => ({ value, label: formatNumber(value) });
        return [
            { id: 'appearance', icon: 'theme', title: tr('desktop.settings_category_appearance', 'Appearance'), rows: appearanceRows() },
            {
                id: 'editor', icon: 'code', title: tr('codeStudio.shortcutsEditor', 'Editor'), rows: [
                    settingRow('tabSize', { label: tr('codeStudio.settingsTabSize', 'Tab size'), hint: tr('codeStudio.settingsTabSizeHint', 'How many columns one step of the indentation takes.'), words: ['indent'] }, choiceSetting(EDITOR_TAB_SIZES.map(plainNumber))),
                    settingRow('insertSpaces', { label: tr('codeStudio.settingsIndentation', 'Indentation'), hint: tr('codeStudio.settingsIndentationHint', 'What the Tab key inserts.') }, choiceSetting([
                        { value: true, label: tr('codeStudio.settingsIndentSpaces', 'Spaces') }, { value: false, label: tr('codeStudio.settingsIndentTabs', 'Tabs') }])),
                    settingRow('wordWrap', { label: tr('codeStudio.settingsWordWrap', 'Word wrap'), hint: tr('codeStudio.settingsWordWrapHint', 'Long lines go on below instead of scrolling to the side.') }, switchSetting()),
                    settingRow('codeIntelligence', { label: tr('codeStudio.settingsCodeIntelligence', 'Code intelligence (LSP)'), hint: tr('codeStudio.settingsCodeIntelligenceHint', 'Errors while you type, suggestions, going to the definition and renaming, from the language servers.') }, switchSetting()),
                    ...editorFeatureRows(),
                    ...languageHintRows(),
                    ...debugValueRows(),
                    settingRow('changeMarks', {
                        label: tr('codeStudio.settingsChangeMarks', 'Marks for changed lines'), hint: tr('codeStudio.settingsChangeMarksHint', 'A bar beside the line numbers shows what differs from the last commit. A click opens the old lines.'),
                        words: ['git', 'diff', 'gutter', 'changes', 'änderungen', 'randmarken']
                    }, switchSetting()),
                    settingRow('blameLine', {
                        label: tr('codeStudio.settingsBlameLine', 'Who wrote this line'), hint: tr('codeStudio.settingsBlameLineHint', 'Author, date and commit in pale text behind the line of the caret.'),
                        words: ['git', 'blame', 'annotate', 'author', 'autor', 'commit']
                    }, switchSetting())
                ]
            },
            {
                id: 'files', icon: 'save', title: tr('codeStudio.files', 'Files'), rows: [
                    settingRow('autoSave', { label: tr('codeStudio.settingsAutoSave', 'Auto save'), hint: tr('codeStudio.settingsAutoSaveHint', 'Writes a changed file one second after the last key.') }, switchSetting('afterDelay', 'off')),
                    ...draftSettingRows(),
                    settingRow('formatOnSave', { label: tr('codeStudio.settingsFormatOnSave', 'Format on save'), hint: tr('codeStudio.settingsFormatOnSaveHint', 'Runs the formatter of the language when you save. Auto save leaves the text as it is.') }, switchSetting()),
                    settingRow('trimTrailingWhitespace', { label: tr('codeStudio.settingsTrimWhitespace', 'Trim trailing whitespace on save'), hint: tr('codeStudio.settingsTrimWhitespaceHint', 'Removes spaces and tabs at the end of every line.') }, switchSetting()),
                    settingRow('insertFinalNewline', { label: tr('codeStudio.settingsFinalNewline', 'Insert final newline on save'), hint: tr('codeStudio.settingsFinalNewlineHint', 'The last line ends with a line break, as many tools expect it.') }, switchSetting()),
                    settingRow('taskTags', { label: taskTagsLabel(), hint: tr('codeStudio.settingsTaskTagsHint', 'Words in comments that mark something to do, with commas between them. Upper and lower case count.') }, taskTagsSetting()),
                    ...viewerSettingRows(),
                    ...historySettingRows()
                ]
            },
            {
                id: 'git', icon: 'git', title: 'Git', words: ['git', 'commit', 'branch'], rows: [
                    settingRow('gitGraph', { label: tr('codeStudio.settingsGitGraph', 'Branch lines in the history'), hint: tr('codeStudio.settingsGitGraphHint', 'Shows which commits belong together. Without them the history is a plain list.'), words: ['graph'] }, switchSetting()),
                    settingRow('gitCommitOpen', { label: tr('codeStudio.settingsGitOpen', 'A click on a commit opens'), hint: tr('codeStudio.settingsGitOpenHint', 'The details stand beside the list. A tab shows all changes at once.') }, choiceSetting([
                        { value: 'details', label: tr('codeStudio.settingsGitDetails', 'Details') }, { value: 'tab', label: tr('codeStudio.settingsGitTab', 'Tab') }])),
                    settingRow('diffMode', {
                        label: tr('codeStudio.settingsDiffMode', 'Comparisons'), hint: tr('codeStudio.settingsDiffModeHint', 'How two versions stand in a new window. In narrow windows they always stand in one column.'), words: ['diff', 'split', 'inline', 'vergleich', 'nebeneinander']
                    }, choiceSetting([{ value: 'unified', label: tr('codeStudio.diffUnified', 'Unified') }, { value: 'split', label: tr('codeStudio.diffSplit', 'Side by side') }])),
                    settingRow('diffFold', {
                        label: tr('codeStudio.settingsDiffFold', 'Hide unchanged lines'), hint: tr('codeStudio.settingsDiffFoldHint', 'A comparison shows the changes with some lines around them. A click brings the others back.'), words: ['diff', 'collapse', 'vergleich', 'einklappen']
                    }, switchSetting()),
                    settingRow('diffBlank', {
                        label: tr('codeStudio.settingsDiffBlank', 'Ignore white space'), hint: tr('codeStudio.settingsDiffBlankHint', 'Lines that differ only in spaces and tabs do not count as changed in a comparison.'), words: ['diff', 'whitespace', 'vergleich', 'leerzeichen']
                    }, switchSetting())
                ]
            },
            { id: 'ai', icon: 'spark', title: tr('codeStudio.settingsAI', 'AI'), words: ['AI', 'KI', 'Aura', 'agent'], rows: aiSettingRows(), extra: auraSettingsText },
            { id: 'keyboard', icon: 'keyboard', title: tr('codeStudio.settingsKeyboard', 'Keyboard'), rows: [], extra: keyboardSettings }
        ];
    }

    /* ---- The page ---- */

    function mountSettings(host, tab) {
        const page = document.createElement('div');
        page.className = 'cs-settings';
        page.dataset.csSettings = '';
        const search = tr('codeStudio.settingsSearch', 'Search settings');
        const sections = settingsSections();
        page.innerHTML = `<div class="cs-settings-frame"><header class="cs-settings-head">
                <h2>${esc(tr('desktop.app_settings', 'Settings'))}</h2>
                <div class="cs-field">${csIcon('search', 14)}<input type="text" data-settings-search placeholder="${esc(search)}" aria-label="${esc(search)}" autocomplete="off" spellcheck="false" inputmode="search" enterkeyhint="search">
                    <button type="button" class="cs-iconbtn is-small" data-settings-clear title="${esc(tr('desktop.gallery_search_clear', 'Clear search'))}" aria-label="${esc(tr('desktop.gallery_search_clear', 'Clear search'))}" hidden>${csIcon('close', 13)}</button></div>
                <button type="button" class="cs-btn is-ghost" data-settings-reset>${csIcon('undo', 14)}<span>${esc(tr('codeStudio.settingsResetAll', 'Reset all'))}</span></button>
            </header>
            <div class="cs-settings-body">
                <select class="cs-field cs-settings-picker" aria-label="${esc(tr('codeStudio.settingsSections', 'Sections'))}"></select>
                <nav class="cs-settings-nav" aria-label="${esc(tr('codeStudio.settingsSections', 'Sections'))}"></nav>
                <div class="cs-settings-list cs-scroll" tabindex="-1"></div>
            </div></div>
            <div class="cs-sr" role="status" data-settings-count></div>`;
        const view = {
            page, sections, tab, frame: page.firstChild, input: page.querySelector('input'), list: page.querySelector('.cs-settings-list'), nav: page.querySelector('nav'), picker: page.querySelector('.cs-settings-picker'),
            remembered: tab.settingsPage || { query: '', top: 0 }
        };
        sections.forEach(section => buildSettingsSection(view, section));
        const empty = document.createElement('div');
        empty.className = 'cs-empty cs-settings-empty';
        empty.innerHTML = `${csIcon('search', 28)}<div class="cs-empty-title"></div><div class="cs-empty-actions"></div>`;
        const clear = studioButton('cs-btn', () => clearSettingsSearch(view));
        clear.textContent = tr('desktop.gallery_search_clear', 'Clear search');
        empty.lastChild.append(clear);
        view.list.append(empty);
        host.append(page);
        wireSettings(view);
        state.settingsPage = view;
        view.input.value = view.remembered.query;
        refreshSettingsPage();
        settingsScroller(view).scrollTop = view.remembered.top;
        markSettingsSection(view);
        return {
            focus: () => view.input.focus({ preventScroll: true }),
            find: () => {
                view.input.focus({ preventScroll: true });
                view.input.select();
            },
            dispose: () => {
                tab.settingsPage = { query: view.input.value, top: settingsScroller(view).scrollTop };
                sections.forEach(section => { if (section.content && section.content.dispose) section.content.dispose(); });
                restoreAppearance(); // A preview of a colour theme ends with its page.
                if (state.settingsPage === view) state.settingsPage = null;
            }
        };
    }

    function buildSettingsSection(view, section) {
        const id = `cs-settings-${section.id}-${studioDomId()}`;
        const element = section.element = document.createElement('section');
        element.className = 'cs-settings-section';
        element.dataset.settingsSection = section.id;
        setAttribute(element, 'aria-labelledby', id);
        const title = document.createElement('h3');
        title.id = id;
        title.textContent = section.title;
        element.append(title, ...section.rows.map(buildSettingRow));
        section.content = section.extra ? section.extra() : null;
        if (section.content) element.append(section.content.element);
        view.list.append(element);
        const link = section.link = studioButton('cs-row', () => {
            const scroller = settingsScroller(view); // scrollIntoView() would also move the parts around it.
            scroller.scrollTop += element.getBoundingClientRect().top - settingsTop(view, scroller);
            markSettingsSection(view, section);
        });
        link.innerHTML = `${csIcon(section.icon, 15)}<span class="cs-row-label">${esc(section.title)}</span>`;
        view.nav.append(link);
        section.option = new Option(section.title, section.id);
        view.picker.add(section.option);
    }

    // In a low window the head scrolls away with the list, see code-studio-settings.css.
    function settingsScroller(view) { return getComputedStyle(view.frame).overflowY === 'auto' ? view.frame : view.list; }

    // Where a section begins to be read: below the strip of the sections when that stays at the top.
    function settingsTop(view, scroller) {
        const strip = scroller === view.frame ? view.picker.offsetHeight : 0;
        return scroller.getBoundingClientRect().top + strip;
    }

    function buildSettingRow(row) {
        const element = row.element = document.createElement('div');
        element.className = ['cs-settings-row', row.wide && 'is-wide'].filter(Boolean).join(' ');
        element.dataset.settingRow = row.id;
        element.innerHTML = `<div class="cs-settings-text"><span class="cs-settings-label">${esc(row.label)}</span>${row.hint ? `<span class="cs-settings-hint">${esc(row.hint)}</span>` : ''}</div>`;
        const control = document.createElement('div');
        control.className = 'cs-settings-control';
        const field = row.control(row);
        control.append(field);
        if (row.reset) {
            row.back = studioButton('cs-iconbtn is-small cs-settings-back', () => {
                row.reset();
                // The button goes away with the change.
                const next = field.matches(OVERLAY_FOCUSABLE) ? field : field.querySelector('[tabindex="0"], input, select');
                if (next) next.focus({ preventScroll: true });
            });
            setIcon(row.back, 'undo', 13);
            (row.wide ? element.firstChild : control).append(row.back);
        }
        element.append(control);
        const hint = element.querySelector('.cs-settings-hint');
        if (hint) {
            hint.id = `cs-setting-${row.id}-${studioDomId()}`;
            setAttribute(field, 'aria-describedby', hint.id);
        }
        return element;
    }

    // Brings every control in line with the settings. Nothing is built again, so the keyboard stays where it is.
    function refreshSettingsPage() {
        const view = state && state.settingsPage;
        if (!view) return;
        view.sections.forEach(section => {
            section.rows.forEach(row => {
                row.update();
                if (!row.back) return;
                const text = tr('codeStudio.settingReset', 'Reset to default: {{value}}', { value: row.standardText() });
                row.back.classList.toggle('is-off', row.isStandard());
                row.back.disabled = row.isStandard();
                setAttribute(row.back, 'title', text);
                setAttribute(row.back, 'aria-label', `${row.label}: ${text}`);
            });
        });
        const reset = view.page.querySelector('[data-settings-reset]');
        const changed = settingsToReset(view).length;
        setAttribute(reset, 'aria-disabled', changed ? null : 'true');
        setAttribute(reset, 'title', changed ? tr('codeStudio.settingsChanged', 'Changed settings: {{count}}', { count: formatNumber(changed) }) : tr('codeStudio.settingsAllStandard', 'Everything is set to its default'));
        filterSettings(view);
    }

    // The language model of Aura belongs to the whole desktop, so it is not among them.
    function settingsToReset(view) {
        return view.sections.flatMap(section => section.rows).filter(row => row.reset && !row.shared && !row.isStandard());
    }

    // agreed: the settings that the user has read about in the question. Another window can have changed more since.
    async function resetAllSettings(view, agreed = null) {
        const target = state;
        const rows = settingsToReset(view);
        if (!rows.length) return;
        const ids = rows.map(row => row.id);
        if (agreed && !PLACE.listSince(agreed, ids).fresh.length) {
            updateEditorSettings(normalizeEditorSettings(null));
            if (ids.includes('fontSize')) setEditorFontSize(DEFAULT_EDITOR_FONT_SIZE);
            return;
        }
        const names = rows.map(row => row.label).join(', ');
        const yes = await confirmValue(tr('codeStudio.settingsResetAllConfirm', 'Reset these settings to their defaults: {{names}}?', { names }), { confirmLabel: tr('desktop.default_apps_reset', 'Reset'), confirmIcon: 'undo' });
        if (yes && isLiveInstance(target)) await runWithInstance(target, () => resetAllSettings(view, ids));
    }

    /* ---- Search and sections ---- */

    // Every word has to occur in the name, the description, the values or the section of a row.
    function filterSettings(view) {
        const query = view.input.value.trim();
        const words = PALETTE_MODEL.fold(query).split(/\s+/).filter(Boolean);
        const fits = parts => {
            const text = PALETTE_MODEL.fold(parts.flat().filter(Boolean).join(' '));
            return words.every(word => text.includes(word));
        };
        let count = 0;
        view.sections.forEach(section => {
            const shown = section.rows.filter(row => {
                const hit = fits([section.title, section.words, row.label, row.hint, row.words]);
                row.element.hidden = !hit;
                return hit;
            }).length + (section.content ? section.content.update(query, fits([section.title, section.words])) : 0);
            section.element.hidden = !shown;
            section.link.hidden = section.option.hidden = section.option.disabled = !shown;
            count += shown;
        });
        const empty = view.list.querySelector('.cs-settings-empty');
        empty.hidden = count > 0;
        setText(empty.querySelector('.cs-empty-title'), tr('codeStudio.settingsNothing', 'No setting fits "{{query}}"', { query }));
        view.page.querySelector('[data-settings-clear]').hidden = !query;
        view.nav.classList.toggle('is-off', count === 0);
        setText(view.page.querySelector('[data-settings-count]'), !query ? '' : count ? tr('codeStudio.resultCount', 'Results: {{count}}', { count }) : empty.querySelector('.cs-empty-title').textContent);
        keepOneTabStop(view.nav, '.cs-row', '[aria-current="true"]');
    }

    function clearSettingsSearch(view) {
        view.input.value = '';
        filterSettings(view);
        markSettingsSection(view);
        view.input.focus();
    }

    // The section at the top of the list is the current one. chosen: the user went there, also when it is too short to
    // reach the top.
    function markSettingsSection(view, chosen) {
        const shown = view.sections.filter(section => !section.element.hidden);
        const scroller = settingsScroller(view);
        const edge = settingsTop(view, scroller) + 48;
        const passed = shown.filter(section => section.element.getBoundingClientRect().top <= edge);
        const current = chosen || passed[passed.length - 1] || shown[0];
        view.sections.forEach(section => {
            section.link.classList.toggle('is-active', section === current);
            setAttribute(section.link, 'aria-current', section === current ? 'true' : null);
        });
        view.picker.disabled = !current;
        view.picker.value = current ? current.id : '';
        view.chosenAt = chosen ? scroller.scrollTop : null;
        keepOneTabStop(view.nav, '.cs-row', '[aria-current="true"]');
    }

    function wireSettings(view) {
        const { page, input, list, frame, nav } = view;
        input.addEventListener('input', bind(() => {
            filterSettings(view);
            settingsScroller(view).scrollTop = 0;
            markSettingsSection(view);
        }));
        page.querySelector('[data-settings-clear]').addEventListener('click', bind(() => clearSettingsSearch(view)));
        page.querySelector('[data-settings-reset]').addEventListener('click', bind(() => resetAllSettings(view)));
        [list, frame].forEach(scroller => scroller.addEventListener('scroll', bind(() => {
            if (![scroller.scrollTop, Math.round(scroller.scrollTop)].includes(view.chosenAt)) markSettingsSection(view);
        }), { passive: true }));
        view.picker.addEventListener('change', bind(() => view.sections.find(section => section.id === view.picker.value)?.link.click()));
        nav.addEventListener('keydown', bind(event => moveInToolbar(event, nav, '.cs-row')));
        page.addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape' || event.defaultPrevented || !input.value) return;
            event.preventDefault();
            event.stopPropagation();
            clearSettingsSearch(view);
        }));
    }

    on('settings', () => refreshSettingsPage());

    /* ---- Keyboard ---- */

    // The same list as the overview of the shortcuts.
    function keyboardSettings() {
        const element = document.createElement('div');
        element.className = 'cs-settings-keys';
        element.innerHTML = '<div data-settings-keys></div><p class="cs-settings-hint"></p>';
        const list = element.firstChild;
        element.lastChild.textContent = terminalNote();
        const sections = shortcutSections();
        return {
            element,
            // Found by the name of the section all of them are there, otherwise those that fit. Returns how many.
            update(query, whole) {
                const wanted = whole ? '' : query;
                if (list.dataset.query !== wanted) {
                    list.dataset.query = wanted;
                    list.innerHTML = shortcutListHtml(sections, wanted);
                }
                const count = list.querySelectorAll('.cs-shortcut-row').length;
                element.lastChild.hidden = !!wanted;
                return count;
            }
        };
    }

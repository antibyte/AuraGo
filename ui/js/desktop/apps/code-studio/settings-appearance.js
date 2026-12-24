    // The settings of the appearance: colour themes as samples of real code, the density, and the font of the code with a
    // sample that shows every change at once. And the command "Color theme", which shows each theme in the open file while
    // you walk through the list.

    const THEME_SAMPLE = '// next pass\nlet at: Time = 7;\nif (at < now()) {\n  send("up");\n}'; // short enough for four cards in a row
    const TEXT_SAMPLE = '// 0O 1lI i| {} [] () => != === ">="\nexport function altitude(orbit: Orbit): number {\n  if (!orbit.points.length) throw new Error("no points");\n  return Math.round(orbit.points[0].z * 1.5);\n}';

    function sampleCode(source) {
        const code = document.createElement('code');
        code.className = 'cs-settings-code';
        setAttribute(code, 'aria-hidden', 'true');
        colourAuraCode(code, source, 'typescript');
        return code;
    }

    function appearanceRows() {
        return [
            Object.assign(settingRow('colorTheme', {
                label: tr('codeStudio.colorTheme', 'Color theme'), hint: tr('codeStudio.settingsColorThemeHint', 'The colors of the code. Everything around it follows the desktop.')
            }, themeCardsSetting()), { wide: true }),
            { id: 'sample', wide: true, label: tr('codeStudio.settingsSample', 'Sample'), words: [tr('codeStudio.settingsFontSize', 'Font size'), tr('codeStudio.settingsCodeFont', 'Font of the code')], control: textSample, update: () => {} },
            settingRow('codeFont', { label: tr('codeStudio.settingsCodeFont', 'Font of the code'), hint: tr('codeStudio.settingsCodeFontHint', 'All of them give every letter the same width.') },
                choiceSetting(() => EDITOR_FONTS.map(font => ({ value: font.id, label: font.label() })))),
            fontSizeRow(),
            settingRow('lineHeight', { label: tr('codeStudio.settingsLineHeight', 'Line height'), hint: tr('codeStudio.settingsLineHeightHint', 'The space from one line to the next.') }, choiceSetting([
                { value: 1.35, label: tr('codeStudio.lineTight', 'Tight') }, { value: 1.55, label: tr('codeStudio.lineNormal', 'Normal') },
                { value: 1.75, label: tr('codeStudio.lineRelaxed', 'Relaxed') }, { value: 2, label: tr('codeStudio.lineWide', 'Wide') }])),
            settingRow('density', { label: tr('codeStudio.settingsDensity', 'Density'), hint: tr('codeStudio.settingsDensityHint', 'Compact shows more rows and closes the gaps between the panels.') },
                choiceSetting(() => STUDIO_DENSITIES.map(density => ({ value: density.id, label: density.label() }))))
        ];
    }

    function textSample() {
        const box = document.createElement('div');
        box.className = 'cs-settings-sample';
        box.append(sampleCode(TEXT_SAMPLE));
        return box;
    }

    // The size of the code is the zoom of the editor.
    function fontSizeRow() {
        const label = tr('codeStudio.settingsFontSize', 'Font size');
        const text = size => tr('codeStudio.settingsPixels', '{{count}} px', { count: size });
        let box, less, more, shown;
        const step = (icon, name, delta) => {
            const button = studioButton('cs-iconbtn is-small', () => setEditorFontSize(state.editorFontSize + delta));
            setIcon(button, icon, 13);
            setAttribute(button, 'title', name);
            setAttribute(button, 'aria-label', name);
            button.tabIndex = -1; // The arrow keys in the field do the same.
            return button;
        };
        return {
            id: 'fontSize', label, hint: tr('codeStudio.settingsFontSizeHint', '{{ctrl}} and the mouse wheel in the editor change it too.', { ctrl: shortcutText('Ctrl+A').replace(/\s?A$/, '') }),
            words: ['zoom'],
            control() {
                box = document.createElement('div');
                box.className = 'cs-settings-stepper';
                box.dataset.setting = 'fontSize';
                box.tabIndex = 0;
                setAttribute(box, 'role', 'spinbutton');
                setAttribute(box, 'aria-label', label);
                setAttribute(box, 'aria-valuemin', MIN_EDITOR_FONT_SIZE);
                setAttribute(box, 'aria-valuemax', MAX_EDITOR_FONT_SIZE);
                shown = document.createElement('span');
                box.append(less = step('minimize', tr('codeStudio.smaller', 'Smaller'), -1), shown, more = step('plus', tr('codeStudio.larger', 'Larger'), 1));
                box.addEventListener('keydown', bind(event => {
                    const size = { ArrowUp: state.editorFontSize + 1, ArrowRight: state.editorFontSize + 1, ArrowDown: state.editorFontSize - 1, ArrowLeft: state.editorFontSize - 1, Home: MIN_EDITOR_FONT_SIZE, End: MAX_EDITOR_FONT_SIZE }[event.key];
                    if (size === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
                    event.preventDefault();
                    setEditorFontSize(size);
                }));
                return box;
            },
            update() {
                const size = state.editorFontSize;
                setText(shown, text(size));
                setAttribute(box, 'aria-valuenow', size);
                setAttribute(box, 'aria-valuetext', text(size));
                less.disabled = size <= MIN_EDITOR_FONT_SIZE;
                more.disabled = size >= MAX_EDITOR_FONT_SIZE;
            },
            isStandard: () => state.editorFontSize === DEFAULT_EDITOR_FONT_SIZE, standardText: () => text(DEFAULT_EDITOR_FONT_SIZE), reset: () => setEditorFontSize(DEFAULT_EDITOR_FONT_SIZE)
        };
    }

    /* ---- The colour themes as cards ---- */

    // The arrow keys and the pointer show a theme everywhere, a click or Enter takes it. Leaving the cards or Escape brings
    // back the one that is set.
    function themeCardsSetting() {
        const textOf = id => COLOR_THEMES.find(theme => theme.id === id).label();
        return {
            textOf,
            build({ key, value, change, label }) {
                let grid;
                const cards = () => Array.from(grid.children);
                const card = event => event.target.closest('.cs-theme-card');
                const show = element => applyColorTheme(element.dataset.csColors, { preview: true });
                return {
                    words: COLOR_THEMES.map(theme => theme.label()),
                    control() {
                        grid = document.createElement('div');
                        grid.className = 'cs-theme-cards';
                        grid.dataset.setting = key;
                        setAttribute(grid, 'role', 'radiogroup');
                        setAttribute(grid, 'aria-label', label);
                        COLOR_THEMES.forEach(theme => {
                            const element = studioButton('cs-theme-card', () => change(theme.id));
                            element.dataset.csColors = theme.id;
                            setAttribute(element, 'role', 'radio');
                            element.innerHTML = `<span class="cs-theme-name"><span>${esc(theme.label())}</span>${csIcon('check', 14)}</span>`;
                            element.prepend(sampleCode(THEME_SAMPLE));
                            grid.append(element);
                        });
                        grid.addEventListener('keydown', bind(event => {
                            if (event.key === 'Escape' && document.body.getAttribute('data-cs-colors') !== (value() === DEFAULT_COLOR_THEME ? null : value())) {
                                event.preventDefault();
                                restoreAppearance();
                                cards().find(element => element.getAttribute('aria-checked') === 'true').focus();
                                return;
                            }
                            moveInToolbar(event, grid, '.cs-theme-card');
                        }));
                        grid.addEventListener('focusin', bind(event => { if (card(event)) show(card(event)); }));
                        grid.addEventListener('focusout', bind(event => { if (!grid.contains(event.relatedTarget)) restoreAppearance(); }));
                        grid.addEventListener('pointerover', bind(event => { if (event.pointerType === 'mouse' && card(event)) show(card(event)); }));
                        grid.addEventListener('pointerleave', bind(() => {
                            if (grid.contains(document.activeElement) && document.activeElement.matches(':focus-visible')) show(document.activeElement);
                            else restoreAppearance();
                        }));
                        return grid;
                    },
                    update() {
                        cards().forEach(element => {
                            const checked = element.dataset.csColors === value();
                            setAttribute(element, 'aria-checked', String(checked));
                            if (!grid.contains(document.activeElement)) element.tabIndex = checked ? 0 : -1;
                        });
                    }
                };
            }
        };
    }

    /* ---- The command "Color theme" ---- */

    // It lies in the corner of the editor, so that the code beside it shows the theme. Closing it shows what is set.
    function openColorThemePicker() {
        const label = tr('codeStudio.colorTheme', 'Color theme');
        const area = shellPart('[data-editor]').getBoundingClientRect();
        return openPopover({ x: area.right - 14, y: area.top + 10 }, (body, handle) => colorThemeList(label, () => handle.close()), {
            label, title: label, className: 'cs-theme-picker', placement: 'bottom-end', gap: 0, sheet: true, focus: '[aria-selected="true"]',
            onClose: () => {
                restoreAppearance();
                if (document.activeElement === document.body) keyboardToEditor(); // Nothing had the focus before.
            }
        });
    }

    // A finger cannot look at a theme without tapping on it. So a tap takes the theme and the list stays open.
    function colorThemeList(label, done) {
        let tapped = false;
        const list = document.createElement('div');
        list.className = 'cs-theme-list';
        setAttribute(list, 'role', 'listbox');
        setAttribute(list, 'aria-label', label);
        const rows = COLOR_THEMES.map(theme => {
            const row = studioButton('cs-row', () => {
                show(row); // Not every browser gives the focus to a button that is tapped.
                applyColorTheme(theme.id);
                markSet();
                if (!tapped) done();
            });
            row.dataset.colorTheme = theme.id;
            setAttribute(row, 'role', 'option');
            row.innerHTML = `<span class="cs-row-label">${esc(theme.label())}</span><span class="cs-theme-colors" data-cs-colors="${theme.id}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
                <span class="cs-theme-now">${csIcon('check', 14)}</span>`;
            return row;
        });
        const isSet = row => row.dataset.colorTheme === editorSettings().colorTheme;
        const markSet = () => rows.forEach(row => { row.lastElementChild.hidden = !isSet(row); });
        markSet();
        const show = row => {
            rows.forEach(other => {
                setAttribute(other, 'aria-selected', String(other === row));
                other.tabIndex = other === row ? 0 : -1;
            });
            applyColorTheme(row.dataset.colorTheme, { preview: true });
        };
        rows.forEach(row => {
            row.addEventListener('focus', bind(() => show(row)));
            row.addEventListener('pointermove', event => { if (event.pointerType === 'mouse' && document.activeElement !== row) row.focus({ preventScroll: true }); });
        });
        show(rows.find(isSet));
        list.addEventListener('pointerdown', event => { tapped = event.pointerType === 'touch'; });
        list.addEventListener('keydown', bind(event => {
            tapped = false;
            moveInToolbar(event, list, '.cs-row');
        }));
        list.append(...rows);
        const box = document.createElement('div');
        const hint = document.createElement('p');
        hint.className = 'cs-theme-hint';
        hint.textContent = tr('codeStudio.colorThemeHint', 'Enter takes it, Escape brings the old one back.');
        box.append(list, hint);
        return box;
    }

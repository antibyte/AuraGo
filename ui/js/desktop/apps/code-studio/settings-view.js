    // The editor settings dialog. The settings themselves live in settings.js.

    function openEditorSettings() {
        const instance = state;
        if (!instance || instance.settingsClose) return;
        const settings = editorSettings();
        const title = tr('codeStudio.settingsTitle', 'Editor Settings');
        const option = (value, label, selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
        const checkbox = (key, label) => `<label class="cs-settings-check"><input type="checkbox" data-setting="${key}"${settings[key] ? ' checked' : ''}><span>${esc(label)}</span></label>`;
        const overlay = document.createElement('div');
        overlay.className = 'cs-modal-backdrop';
        overlay.innerHTML = `<form class="cs-modal cs-settings-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}" data-cs-settings>
            <h3 class="cs-settings-title">${esc(title)}</h3>
            <div class="cs-settings-grid">
                <label class="cs-settings-row"><span>${esc(tr('codeStudio.settingsTabSize', 'Tab size'))}</span>
                    <select data-setting="tabSize">${EDITOR_TAB_SIZES.map(size => option(size, String(size), settings.tabSize === size)).join('')}</select></label>
                <label class="cs-settings-row"><span>${esc(tr('codeStudio.settingsIndentation', 'Indentation'))}</span>
                    <select data-setting="insertSpaces">${option('spaces', tr('codeStudio.settingsIndentSpaces', 'Spaces'), settings.insertSpaces)}${option('tabs', tr('codeStudio.settingsIndentTabs', 'Tabs'), !settings.insertSpaces)}</select></label>
                <label class="cs-settings-row"><span>${esc(tr('codeStudio.settingsFontSize', 'Font size'))}</span>
                    <input type="number" data-setting="fontSize" min="${MIN_EDITOR_FONT_SIZE}" max="${MAX_EDITOR_FONT_SIZE}" step="1" value="${esc(String(clampEditorFontSize(instance.editorFontSize)))}"></label>
                <label class="cs-settings-row"><span>${esc(tr('codeStudio.settingsAutoSave', 'Auto save'))}</span>
                    <select data-setting="autoSave">${option('off', tr('codeStudio.settingsAutoSaveOff', 'Off'), settings.autoSave !== 'afterDelay')}${option('afterDelay', tr('codeStudio.settingsAutoSaveDelay', 'After a 1 second pause'), settings.autoSave === 'afterDelay')}</select></label>
                ${checkbox('wordWrap', tr('codeStudio.settingsWordWrap', 'Word wrap'))}
                ${checkbox('trimTrailingWhitespace', tr('codeStudio.settingsTrimWhitespace', 'Trim trailing whitespace on save'))}
                ${checkbox('insertFinalNewline', tr('codeStudio.settingsFinalNewline', 'Insert final newline on save'))}
                ${checkbox('formatOnSave', tr('codeStudio.settingsFormatOnSave', 'Format on save'))}
                ${checkbox('codeIntelligence', tr('codeStudio.settingsCodeIntelligence', 'Code intelligence (LSP)'))}
            </div>
            <div class="cs-modal-actions">
                <button type="submit" class="cs-button primary" data-settings-close>${buttonIcon('check-square', 'Y')}<span>${esc(tr('desktop.close', 'Close'))}</span></button>
            </div>
        </form>`;
        document.body.appendChild(overlay);
        const releaseFocus = trapDialogFocus(overlay);
        let unregister = () => {};
        let closed = false;
        const close = () => {
            if (closed) return;
            closed = true;
            unregister();
            instance.settingsClose = null;
            releaseFocus();
            overlay.remove();
        };
        unregister = registerDisposer(close);
        instance.settingsClose = close;
        overlay.querySelector('form').addEventListener('submit', event => {
            event.preventDefault();
            close();
        });
        overlay.addEventListener('mousedown', event => {
            if (event.target === overlay) close();
        });
        overlay.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            close();
        });
        // Every change applies at once; the dialog has no separate apply step.
        overlay.addEventListener('change', bindInstance(instance, event => {
            const control = event.target && typeof event.target.closest === 'function' ? event.target.closest('[data-setting]') : null;
            if (!control) return;
            const key = control.dataset.setting;
            if (key === 'fontSize') {
                setEditorFontSize(control.value);
                control.value = String(state.editorFontSize);
            } else if (key === 'tabSize') {
                updateEditorSettings({ tabSize: Number(control.value) });
            } else if (key === 'insertSpaces') {
                updateEditorSettings({ insertSpaces: control.value !== 'tabs' });
            } else if (key === 'autoSave') {
                updateEditorSettings({ autoSave: control.value });
            } else {
                updateEditorSettings({ [key]: control.checked === true });
            }
        }));
        const first = overlay.querySelector('[data-setting]');
        if (first) first.focus();
    }

    // What the Tab key writes. A file that is indented already goes on the way it began, whatever the settings say: a Makefile
    // with spaces does not run, and Go is written with tabs. The settings decide for everything else.

    const INDENT_SIZES = [2, 4, 8];
    const INDENT_SAMPLE = 40000;

    function tabIndent(tab) {
        if (tab.indent === undefined) {
            const text = tab.text && tab.text.sliceString ? tab.text.sliceString(0, INDENT_SAMPLE) : String(tab.content || '').slice(0, INDENT_SAMPLE);
            tab.indent = DOC.detectIndent(text) || (tab.language === 'go' || /(^|\/)(gnu)?makefile$|\.mk$/i.test(tab.path) ? { tabs: true } : null);
        }
        const { insertSpaces, tabSize } = editorSettings();
        return tab.indent ? { tabs: tab.indent.tabs, size: tab.indent.size || tabSize } : { tabs: !insertSpaces, size: tabSize };
    }

    function indentUnitOf(tab) {
        const { tabs, size } = tabIndent(tab);
        return tabs ? '\t' : ' '.repeat(size);
    }

    // In front of the extensions of the settings, so the file wins.
    function tabIndentExtensions(cm, tab) {
        const unit = indentUnitOf(tab);
        return tab.indent ? [cm.indentUnit.of(unit)] : [];
    }

    function setTabIndent(tab, indent) {
        tab.indent = indent;
        const cm = state.cmModule;
        (tab.views || []).forEach(view => { if (view && view.csIndent) view.dispatch({ effects: view.csIndent.reconfigure(tabIndentExtensions(cm, tab)) }); });
        renderStatus();
    }

    function indentText({ tabs, size }) {
        return tabs ? tr('codeStudio.statusTabs', 'Tabs: {{size}}', { size }) : tr('codeStudio.statusSpaces', 'Spaces: {{size}}', { size });
    }

    function openIndentMenu(anchor, tab) {
        const { tabSize } = editorSettings();
        const choice = indent => {
            const now = tabIndent(tab);
            return { label: indentText({ size: tabSize, ...indent }), type: 'radio', checked: now.tabs === indent.tabs && (indent.tabs || now.size === indent.size), run: () => setTabIndent(tab, indent) };
        };
        openMenu(anchor, () => [
            { header: tr('codeStudio.indentOfFile', 'Indentation of new lines in this file') },
            choice({ tabs: true }), ...INDENT_SIZES.map(size => choice({ tabs: false, size })),
            { type: 'separator' }, ...commandMenu(['open-settings'])
        ], { label: tr('codeStudio.indentOfFile', 'Indentation of new lines in this file') });
    }

    registerStatusItem({
        id: 'indent', side: 'right', order: 20,
        render() {
            const tab = activeTab();
            if (!isSourceTab(tab) || tab.problem || !tab.view) return null;
            return {
                text: indentText(tabIndent(tab)), title: tr('codeStudio.indentation', 'Indentation'), className: 'cs-status-extra', dataset: { statusIndent: '' }, menu: true,
                run: element => openIndentMenu(element, tab)
            };
        }
    });

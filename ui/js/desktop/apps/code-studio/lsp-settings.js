    // What the language servers show inside the code, each with a switch: the names of the parameters, the types and the
    // numbers of references. The switches are in the settings under "Editor" and in the menu "View"; the parts themselves are
    // in lsp-hints.js and lsp-counts.js.

    const PARAMETER_HINTS = ['all', 'values', 'off'];

    // For normalizeEditorSettings(). hintsBefore is what the command in the menu brings back; it has no row of its own.
    function normalizeLanguageHints(value) {
        const kinds = (source, standard) => ({
            parameterHints: PARAMETER_HINTS.includes(source.parameterHints) ? source.parameterHints : standard, typeHints: source.typeHints === true
        });
        return { ...kinds(value, 'values'), hintsBefore: kinds(value.hintsBefore || {}, 'values'), referenceCounts: value.referenceCounts !== false };
    }

    const codeHintsShown = () => editorSettings().parameterHints !== 'off' || editorSettings().typeHints;

    // Both kinds together. Back come the kinds that were on, or the standard when somebody has switched off one after the other.
    function toggleCodeHints() {
        const { parameterHints, typeHints, hintsBefore } = editorSettings();
        if (codeHintsShown()) updateEditorSettings({ parameterHints: 'off', typeHints: false, hintsBefore: { parameterHints, typeHints } });
        else updateEditorSettings(hintsBefore.parameterHints === 'off' && !hintsBefore.typeHints ? { parameterHints: 'values' } : hintsBefore);
    }

    const languageServersOff = () => (editorSettings().codeIntelligence ? '' : tr('codeStudio.lspSwitchedOff', 'Code intelligence is switched off in the settings'));

    registerStudioCommands('view', [
        ['toggle-code-hints', () => tr('codeStudio.codeHints', 'Hints in the code'), {
            icon: 'inlay-hints', words: ['inlay hints', 'parameter names', 'type hints', 'hinweise im code', 'parameternamen', 'typhinweise'],
            checked: () => codeHintsShown(), when: () => !languageServersOff(), why: () => languageServersOff(), run: () => toggleCodeHints()
        }],
        ['toggle-reference-counts', () => tr('codeStudio.referenceCounts', 'Number of references'), {
            icon: 'lens', words: ['code lens', 'codelens', 'reference count', 'usages', 'anzahl der verweise', 'verweiszähler', 'verwendungen'],
            checked: () => editorSettings().referenceCounts, when: () => !languageServersOff(), why: () => languageServersOff(), run: () => updateEditorSettings({ referenceCounts: !editorSettings().referenceCounts })
        }]
    ]);

    // The rows for settingsSections(). They need the switch above them, which starts the language servers at all.
    function languageHintRows() {
        const words = command => commandTable.get(command).words;
        return [
            settingRow('parameterHints', {
                label: tr('codeStudio.parameterHints', 'Names of parameters'), hint: tr('codeStudio.parameterHintsHint', 'Small names inside a call say what a value stands for.'), words: words('toggle-code-hints')
            }, choiceSetting([
                { value: 'all', label: tr('codeStudio.parameterHintsAll', 'Always') }, { value: 'values', label: tr('codeStudio.parameterHintsValues', 'At fixed values') },
                { value: 'off', label: tr('desktop.off', 'Off') }])),
            settingRow('typeHints', {
                label: tr('codeStudio.typeHints', 'Types of variables'), hint: tr('codeStudio.typeHintsHint', 'Shows the type behind a variable where the code does not name it.'), words: words('toggle-code-hints')
            }, switchSetting()),
            settingRow('referenceCounts', {
                label: commandLabel('toggle-reference-counts'), hint: tr('codeStudio.referenceCountsHint', 'How often a function or type is used stands above it. A click lists the places.'), words: words('toggle-reference-counts')
            }, switchSetting())
        ].map(row => {
            let buttons = [];
            return {
                ...row,
                control() {
                    const element = row.control();
                    buttons = element.matches('button') ? [element] : Array.from(element.children);
                    return element;
                },
                update() {
                    const reason = languageServersOff();
                    row.update();
                    buttons.forEach(button => {
                        button.disabled = !!reason;
                        setAttribute(button, 'title', reason || null);
                    });
                }
            };
        });
    }

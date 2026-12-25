    // Values behind the code while the program stands still. Package D4.
    //   debugValueRows() -> [row]     for the settings, see settingsSections(). The setting is `debugValues`, at first on

    function debugValueRows() { return []; }

    registerStudioCommands('debug', [
        ['debug-values', () => tr('codeStudio.debugValues', 'Values in the code while debugging'), {
            icon: 'inlay-hints', why: notAvailable, when: () => false, checked: () => editorSettings().debugValues, run: () => updateEditorSettings({ debugValues: !editorSettings().debugValues })
        }]
    ]);

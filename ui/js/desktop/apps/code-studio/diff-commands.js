    // The commands for comparisons. Those for a single change (next, previous, stage, unstage, discard) are the ones of the
    // editor, see change-commands.js.

    const diffOpen = () => !!activeDiff();
    const patchOfFiles = () => { const tab = activeTab(); return !!activePatch() && !tab.diff; }; // the tab of a commit or a stash
    const openSource = () => (isSourceTab(activeTab()) && !activeTab().problem ? activeTab() : null);

    registerStudioCommands('git', [
        ['next-changed-file', () => tr('codeStudio.diffNextChanged', 'Next changed file'), {
            icon: 'change-next', shortcut: 'Alt+F6', words: ['next file in diff', 'review next file', 'nächste geänderte datei'], why: () => diffCommandReason('next-changed-file'),
            when: () => patchOfFiles() || (diffOpen() && !diffCommandReason('next-changed-file')), run: () => (patchOfFiles() ? activePatch().stepFile(1) : openDiffNeighbour(1))
        }],
        ['previous-changed-file', () => tr('codeStudio.diffPreviousChanged', 'Previous changed file'), {
            icon: 'change-previous', shortcut: 'Shift+Alt+F6', words: ['previous file in diff', 'vorherige geänderte datei'], why: () => diffCommandReason('previous-changed-file'),
            when: () => patchOfFiles() || (diffOpen() && !diffCommandReason('previous-changed-file')), run: () => (patchOfFiles() ? activePatch().stepFile(-1) : openDiffNeighbour(-1))
        }],
        ['diff-file', () => tr('codeStudio.diffWithCommit', 'Compare with the last commit'), {
            icon: 'diff', needsFile: true, words: ['git diff file', 'compare with head', 'open changes', 'änderungen der datei', 'mit head vergleichen'], why: () => tr('codeStudio.blameNothing', 'This file is not in Git'),
            when: () => { const { gitBase } = openSource() || {}; return !!gitBase && gitBase.state !== 'none'; }, run: () => compareWithCommit(openSource())
        }],
        ['compare-saved', () => tr('codeStudio.diffWithSaved', 'Compare with saved'), {
            icon: 'compare', needsFile: true, words: ['show unsaved changes', 'unsaved diff', 'compare with disk', 'ungespeicherte änderungen'], why: () => tr('codeStudio.diffAllSaved', 'Everything is saved'),
            when: () => !!openSource() && openSource().modified, run: () => compareWithSaved(openSource())
        }],
        ['compare-with', () => tr('codeStudio.diffWithFile', 'Compare with another file…'), {
            icon: 'compare', needsFile: true, words: ['compare active file with', 'diff two files', 'zwei dateien vergleichen'], run: () => chooseFileToCompare(activeTab().path)
        }],
        ['diff-mode', () => tr('codeStudio.diffSideBySide', 'Comparison: side by side'), {
            icon: 'diff-split', words: ['toggle inline view', 'unified diff', 'split diff', 'nebeneinander', 'vereint'], checked: () => diffMode() === 'split', run: () => setDiffMode(diffMode() === 'split' ? 'unified' : 'split')
        }],
        ['diff-fold', () => tr('codeStudio.diffFoldCommand', 'Comparison: hide unchanged lines'), {
            icon: 'collapse-all', words: ['collapse unchanged regions', 'gleiche zeilen ausblenden'], checked: () => editorSettings().diffFold, run: () => updateEditorSettings({ diffFold: !editorSettings().diffFold })
        }],
        ['diff-blank', () => tr('codeStudio.diffBlankCommand', 'Comparison: ignore white space'), {
            icon: 'diff', words: ['ignore whitespace', 'trim whitespace', 'leerraum ignorieren', 'leerzeichen'], checked: () => editorSettings().diffBlank, run: () => updateEditorSettings({ diffBlank: !editorSettings().diffBlank })
        }]
    ]);

    function compareWithCommit(tab) {
        const { repository, file } = tab.gitBase;
        return openDiff(...gitDiffSides('head', repository, file), { repository, gitPath: file });
    }

    // The files that are open stand first, every other one is found by its name.
    function chooseFileToCompare(path) {
        const others = state.openTabs.filter(tab => isSourceTab(tab) && !tab.problem && tab.path !== path).map(tab => tab.path);
        return pickWorkspaceFile({ title: tr('codeStudio.diffChoose', 'Compare {{name}} with…', { name: baseName(path) }), verb: tr('codeStudio.diffChooseKey', 'compare'), first: others, without: path, run: other => compareFiles(path, other) });
    }

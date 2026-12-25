    // The commands for changed lines, for who wrote a line and for conflicts, and their part of the menu on the text. What they
    // work on is where the caret stands, or the change whose old lines are shown.

    const noChangeHere = () => tr('codeStudio.changeNoneHere', 'The line of the caret has not changed');
    const noConflictHere = () => tr('codeStudio.conflictNoneHere', 'The caret is not in a conflict');
    const activeSource = () => (isSourceTab(activeTab()) ? activeTab() : null);
    const chosenIs = test => { const chosen = chosenChange(); return !!chosen && test(chosen.change); };
    const changeWhy = () => {
        const chosen = chosenChange();
        return !chosen ? noChangeHere() : gitLastingReason() || changeStageReason(chosen.tab);
    };
    const onChange = run => () => { const chosen = chosenChange(); return chosen ? run(chosen) : false; };
    const onConflict = run => () => { const chosen = chosenConflict(); return chosen ? run(chosen) : false; };
    // In a comparison the same commands work on the change of the caret there.
    const alsoInDiff = (id, options) => ({
        ...options, tabAction: 'step', when: () => (activeDiff() ? diffCan(id) : options.when()), why: () => (activeDiff() ? diffWhy(id) : options.why()), run: () => (activeDiff() ? runInDiff(id) : options.run())
    });
    const canStageHere = test => () => chosenIs(test) && !changeWhy();

    registerStudioCommands('git', [
        ['next-change', () => tr('codeStudio.nextChange', 'Next change'), {
            icon: 'change-next', shortcut: 'Alt+F5', needsFile: true, tabAction: 'step', repeats: true, words: ['next diff', 'next hunk', 'go to next change', 'nächste änderung', 'geänderte zeilen'],
            why: () => tr('codeStudio.changeNone', 'Nothing differs from the last commit'), when: () => !!activePatch() || !!activeDiff() || tabChanges(activeSource()).length > 0, run: () => (activePatch() ? activePatch().step(1) : activeDiff() ? stepInDiff(activeDiff(), 1) : goToChange(1))
        }],
        ['previous-change', () => tr('codeStudio.previousChange', 'Previous change'), {
            icon: 'change-previous', shortcut: 'Shift+Alt+F5', needsFile: true, tabAction: 'step', repeats: true, words: ['previous diff', 'previous hunk', 'go to previous change', 'vorherige änderung', 'vorige änderung'],
            why: () => tr('codeStudio.changeNone', 'Nothing differs from the last commit'), when: () => !!activePatch() || !!activeDiff() || tabChanges(activeSource()).length > 0, run: () => (activePatch() ? activePatch().step(-1) : activeDiff() ? stepInDiff(activeDiff(), -1) : goToChange(-1))
        }],
        ['change-show', () => tr('codeStudio.changeShow', 'Show the old lines'), {
            icon: 'diff', needsFile: true, words: ['peek change', 'show diff here', 'inline diff', 'alte fassung', 'was stand hier'],
            why: noChangeHere, when: () => chosenIs(() => true), run: onChange(({ tab, view, change }) => openChangePeek(tab, view, change))
        }],
        ['change-stage', () => tr('codeStudio.changeStage', 'Stage this change'), alsoInDiff('stage', {
            icon: 'stage', needsFile: true, writes: true, words: ['stage hunk', 'stage selected lines', 'git add -p', 'block vormerken', 'zeilen vormerken'],
            why: () => changeWhy() || tr('codeStudio.changeAlreadyStaged', 'This change is staged already'), when: canStageHere(change => change.base === 'head' && change.state !== 'staged'),
            run: onChange(({ tab, change }) => stageChange(tab, change, true))
        })],
        ['change-unstage', () => tr('codeStudio.changeUnstage', 'Unstage this change'), alsoInDiff('unstage', {
            icon: 'unstage', needsFile: true, writes: true, words: ['unstage hunk', 'unstage selected lines', 'block nicht mehr vormerken', 'vormerkung aufheben'],
            why: () => changeWhy() || tr('codeStudio.changeNotStaged', 'This change is not staged'), when: canStageHere(change => change.state !== 'open'),
            run: onChange(({ tab, change }) => stageChange(tab, change, false))
        })],
        ['change-discard', () => tr('codeStudio.changeDiscardThis', 'Discard this change'), alsoInDiff('revert', {
            icon: 'discard', needsFile: true, writes: true, words: ['revert hunk', 'restore old lines', 'git restore', 'zeilen zurücksetzen', 'änderung verwerfen'],
            why: noChangeHere, when: () => chosenIs(change => change.base === 'head'), run: onChange(({ tab, view, change }) => discardChange(tab, view, change))
        })],
        ['change-marks', () => tr('codeStudio.settingsChangeMarks', 'Marks for changed lines'), {
            icon: 'diff', words: ['git gutter', 'change bars', 'dirty diff', 'randmarken', 'änderungen am rand'], checked: () => changeMarksOn(), run: () => updateEditorSettings({ changeMarks: !changeMarksOn() })
        }],
        ['blame-line', () => tr('codeStudio.settingsBlameLine', 'Who wrote this line'), {
            icon: 'blame', words: ['inline blame', 'current line blame', 'gitlens', 'autor der zeile', 'blame in der zeile'], checked: () => blameLineOn(), run: () => updateEditorSettings({ blameLine: !blameLineOn() })
        }],
        ['git-line-commit', () => tr('codeStudio.blameCard', 'Commit of this line'), {
            icon: 'commit', needsFile: true, words: ['blame', 'who changed this line', 'last change of line', 'letzter commit der zeile', 'wer hat das geschrieben'],
            why: () => tr('codeStudio.blameNothing', 'This file is not in Git'), when: () => { const { gitBase } = activeSource() || {}; return !!gitBase && gitBase.state === 'ready' && !gitBase.head.missing; }, run: () => showLineCommit()
        }],
        ['next-conflict', () => tr('codeStudio.conflictNext', 'Next conflict'), {
            icon: 'conflict', needsFile: true, repeats: true, words: ['next merge conflict', 'nächster merge-konflikt'],
            why: () => tr('codeStudio.conflictNoneLeft', 'No conflicts left in this file'), when: () => conflictsOf(focusedEditorView(activeSource())).length > 0, run: () => goToConflict(1)
        }],
        ['previous-conflict', () => tr('codeStudio.conflictPrevious', 'Previous conflict'), {
            icon: 'conflict', needsFile: true, repeats: true, words: ['previous merge conflict', 'voriger merge-konflikt'],
            why: () => tr('codeStudio.conflictNoneLeft', 'No conflicts left in this file'), when: () => conflictsOf(focusedEditorView(activeSource())).length > 0, run: () => goToConflict(-1)
        }],
        ...[
            { keep: 'ours', icon: 'ours', label: () => tr('codeStudio.conflictTakeOurs', 'Conflict: keep the current version'), words: ['accept current', 'take ours', 'aktuelle fassung übernehmen'] },
            { keep: 'theirs', icon: 'theirs', label: () => tr('codeStudio.conflictTakeTheirs', 'Conflict: keep the incoming version'), words: ['accept incoming', 'take theirs', 'eingehende fassung übernehmen'] },
            { keep: 'both', icon: 'both', label: () => tr('codeStudio.conflictTakeBoth', 'Conflict: keep both versions'), words: ['accept both', 'beide fassungen übernehmen'] }
        ].map(({ keep, icon, label, words }) => ['conflict-' + keep, label, {
            icon, needsFile: true, writes: true, words, why: noConflictHere, when: () => !!chosenConflict(),
            run: onConflict(({ tab, view, block }) => resolveConflict(tab, view, block, keep))
        }]),
        ['conflict-compare', () => tr('codeStudio.conflictCompareBoth', 'Conflict: compare both versions'), {
            icon: 'compare', needsFile: true, words: ['compare ours and theirs', 'merge diff', 'beide fassungen vergleichen'],
            why: noConflictHere, when: () => !!chosenConflict(), run: onConflict(({ tab, view, block }) => compareConflict(tab, view, block))
        }],
        ['conflict-resolved', () => tr('codeStudio.conflictMarkResolved', 'Conflict: mark this file as resolved'), {
            icon: 'check', needsFile: true, writes: true, words: ['git add conflict', 'resolve conflict', 'konflikt gelöst', 'als gelöst markieren'],
            why: () => { const facts = activeSource() && conflictStateOf(activeSource()); return facts && facts.left ? conflictCountText(facts.left) : tr('codeStudio.conflictNotWaiting', 'Git reports no conflict for this file'); },
            when: () => { const facts = activeSource() && conflictStateOf(activeSource()); return !!facts && !facts.left; }, run: () => finishConflict(activeTab(), 'mark')
        }]
    ]);

    // For the menu on the text: only what makes sense at the caret.
    function gitLineMenuItems() {
        const ids = chosenConflict() ? ['conflict-ours', 'conflict-theirs', 'conflict-both', 'conflict-compare']
            : chosenChange() ? ['change-show', 'change-stage', 'change-unstage', 'change-discard'] : [];
        const items = ids.filter(id => commandAvailable(id)).map(id => ({ id, label: commandLabel(id), icon: commandTable.get(id).icon, action: bind(() => runCommand(id)) }));
        return items.length ? [...items, { separator: true }] : [];
    }

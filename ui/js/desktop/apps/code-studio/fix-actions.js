    // "Fix it with Aura" at a problem, at a failed run and at a failed test. The places that offer it ask the functions in the
    // second part, each time they draw or open. What returns nothing is not shown there.
    //
    // A problem is solved in the lines around it, as a change that the user takes or not. What has failed as a whole is a task for
    // the panel, because the reason is often in another file.
    //
    // The task itself is a sentence of ours, with the path of a file at most. What a compiler, a program, a test or Aura herself has
    // written never stands in it: it goes along as something attached, and the server hands that over as data (task-path-model.js).

    const FIX_MODEL = window.CodeStudioFixModel;
    const { quotedPath } = window.CodeStudioTaskPath;

    const fixText = () => tr('codeStudio.fixWithAura', 'Fix it with Aura');
    const linesLeftOut = count => (count === 1 ? tr('codeStudio.fixLineLeftOut', '[… 1 line left out …]') : tr('codeStudio.fixLinesLeftOut', '[… {{count}} lines left out …]', { count: formatNumber(count) }));

    // As the user has seen it: without colours, long ones shortened, and with a cover over what looks like a password.
    const outputExcerpt = output => DEBUG_VALUES.coverOutput(FIX_MODEL.excerpt(window.CodeStudioProblemsModel.outputLines(output).join('\n'), linesLeftOut));
    const problemForAura = problem => FIX_MODEL.problemAttachment({ ...problem, message: DEBUG_VALUES.coverOutput(problem.message) }, WORKSPACE_ROOT);

    // Says why Aura cannot do it, with the way out of that. false: she can.
    function auraIsMissing(feature) {
        const { available, reason, action } = aiState(feature);
        if (available) return false;
        showNotice({ text: reason, tone: 'warning', actions: action ? [action] : [] });
        return true;
    }

    // A task for the panel. While Aura works it waits in the field there.
    function giveAuraTask(text, attachments, { send = true } = {}) {
        if (auraIsMissing('agent')) return false;
        askAura({ text, mode: send ? 'agent' : '', attachments, send });
        return true;
    }

    /* ---- What is fixed ---- */

    // A problem of state.problems. Resolves with false when nothing was started.
    function fixProblem(problem) { return fixProblems([problem]); }

    // Problems of one place: the file opens there, and what Aura writes stands in it as a change to take. now() says once the file
    // is open what is to be fixed: a line that was known before it may be another one by then. [] is nothing.
    async function fixProblems(problems, now = () => problems) {
        const [first] = problems;
        if (!first || auraIsMissing('edit')) return false;
        const target = state;
        const here = sameWorkspace(target);
        if (first.file && first.file !== WORKSPACE_ROOT) {
            await jumpToProblem(first);
            if (!here()) return false;
        }
        return runWithInstance(target, () => {
            const found = now();
            if (!found.length) return false;
            const tab = activeTab();
            const view = isSourceTab(tab) && tab.path === first.file && !tab.problem ? focusedEditorView(tab) : null;
            if (view && view.state && startFix(view, found)) return true;
            // Nothing to change here: the problem belongs to the whole project, or the file has no editor. Nothing goes off by itself then.
            return giveAuraTask(problemsTask(found), found.map(problemForAura), { send: false });
        });
    }

    function startFix(view, problems) {
        const { doc } = view.state;
        const { from, to } = FIX_MODEL.fixRange(problems, symbolsOfTab(activeTab()), { lines: doc.lines, lineText: line => doc.line(line).text });
        return startInlineEdit(view, { from: doc.line(from).from, to: doc.line(to).to, send: true, diagnostics: FIX_MODEL.reportsOf(problems), instruction: fixReportedText(problems.length) });
    }

    function fixReportedText(count) {
        return count === 1 ? tr('codeStudio.fixReportedOne', 'Fix the reported problem') : tr('codeStudio.barAskFixProblems', 'Fix the reported problems');
    }

    function problemsTask(problems, left = 0) {
        const [{ file }] = problems;
        const name = file && file !== WORKSPACE_ROOT ? quotedPath(searchResultLabel(file)) : '';
        const [count, all] = [formatNumber(problems.length), formatNumber(problems.length + left)];
        const what = problems.length === 1 ? (name ? tr('codeStudio.fixTaskOne', 'Fix the problem in {{file}}.', { file: name }, { exact: true }) : tr('codeStudio.fixTaskProject', 'Fix the attached problem.'))
            : left ? (name ? tr('codeStudio.fixTaskFirst', 'Fix the {{count}} worst problems in {{file}}. There are {{all}} in all.', { count, all, file: name }, { exact: true })
                : tr('codeStudio.fixTaskFirstAttached', 'Fix the {{count}} attached problems. They are the worst ones of {{all}}.', { count, all }))
            : name ? tr('codeStudio.fixTaskMany', 'Fix the {{count}} problems in {{file}}.', { count, file: name }, { exact: true }) : tr('codeStudio.fixTaskAttached', 'Fix the {{count}} attached problems.', { count });
        return `${what} ${tr('codeStudio.fixTaskCare', 'Change only what this needs, and check afterwards that it is gone.')}`;
    }

    // All problems of a file, whatever the filter of the list hides.
    function fixFile(file) {
        const { problems, left } = FIX_MODEL.chooseProblems(problemsForFile(file));
        return problems.length > 0 && giveAuraTask(problemsTask(problems, left), problems.map(problemForAura));
    }

    // A command that has failed: { command, cwd, exitCode, output, secrets }, output with its last lines. secrets: values that are
    // covered wherever they stand, because nothing in front of them says what they are. false: nothing was started.
    function fixRun({ command = '', cwd = '', exitCode, output = '', secrets = [] } = {}) {
        const cover = text => DEBUG_VALUES.coverOutput(text, secrets);
        const name = FIX_MODEL.shorten(cover(command).split('\n').find(line => line.trim()), 160);
        if (!name) return false;
        const place = cwd && cwd !== WORKSPACE_ROOT ? tr('codeStudio.fixRunFolder', 'Folder: {{folder}}', { folder: searchResultLabel(cwd) }, { exact: true }) : '';
        const end = Number.isInteger(exitCode) ? tr('codeStudio.fixRunExit', 'Exit code: {{code}}', { code: exitCode }) : '';
        const text = ['$ ' + FIX_MODEL.shorten(cover(command), 4000), place, end, '', cover(outputExcerpt(output)) || tr('codeStudio.fixRunSilent', 'It has printed nothing.')].filter((line, index) => line || index === 3).join('\n');
        return giveAuraTask(tr('codeStudio.fixRunAttached', 'The attached command has failed. Find the reason, fix it, and run it again.'), [{ kind: 'output', label: name, text }]);
    }

    // A test that has failed: { name, path, line, message, output }. path is '' and line is 0 where they are not known. false:
    // nothing was started.
    function fixTest({ name = '', path = '', line = 0, message = '', output = '' } = {}) {
        const label = FIX_MODEL.shorten(name, 160) || (path ? baseName(path) : '');
        if (!label) return false;
        const printed = outputExcerpt(output);
        const place = path ? { path, ...(line > 0 ? { from: line, to: line } : {}) } : {};
        return giveAuraTask(tr('codeStudio.fixTestAttached', 'The attached test fails. Find the reason and fix it. Leave the test as it is, unless the test itself is wrong.'), [
            { kind: 'problem', ...place, label, text: FIX_MODEL.shorten(DEBUG_VALUES.coverOutput(message), 4000) || label },
            ...(printed ? [{ kind: 'output', label, text: printed }] : [])
        ]);
    }

    /* ---- Where it is offered ---- */

    // A button that is always in its place: what it does is found when it is pressed, because rows are used again for another
    // problem. drawAuraFix() keeps it right.
    function auraFixButton(label, run) {
        const button = studioButton('cs-iconbtn is-small cs-aura-fix', event => {
            event.stopPropagation();
            if (button.getAttribute('aria-disabled') === 'true') return;
            const item = state.problemsList.items.find(entry => entry.key === button.closest('[data-row]').dataset.key);
            if (item) run(item);
        });
        button.innerHTML = csIcon('ai-fix', 14);
        button.dataset.problemAura = '';
        button.tabIndex = -1;
        button.setAttribute('aria-label', label);
        return button;
    }

    function drawAuraFix(cell, feature, label, run) {
        let button = cell.querySelector('[data-problem-aura]');
        if (!button) cell.append(button = auraFixButton(label, run));
        const { reason } = aiState(feature);
        setAttribute(button, 'aria-disabled', reason ? 'true' : null);
        setAttribute(button, 'title', [label, reason].filter(Boolean).join('\n'));
    }

    // The buttons at the end of a row of the problems. Called for every row that is drawn, also again for the same one.
    function drawProblemFix(cell) { drawAuraFix(cell, 'edit', fixText(), ({ problem }) => fixProblem(problem)); }

    // The same for the row of a file.
    function drawFileFix(cell) { drawAuraFix(cell, 'agent', fixFileText(), ({ path }) => fixFile(path)); }

    function fixFileText() { return tr('codeStudio.fixAllWithAura', 'Fix all with Aura'); }

    function auraFixItem(label, feature, run) {
        const { available, reason } = aiState(feature);
        return { id: 'aura-fix', label, icon: 'ai-fix', disabled: !available, reason, run };
    }

    // Entries for the menu of such a row: [{ label, icon, disabled, reason, run }].
    function problemFixItems(problem) { return [auraFixItem(fixText(), 'edit', () => fixProblem(problem))]; }

    function fileFixItems(file) { return [auraFixItem(fixFileText(), 'agent', () => fixFile(file))]; }

    // The last entries of Ctrl+. at a line, also where the language server has nothing to offer.
    function lineFixItems(view, line) {
        const tab = state.openTabs.find(item => isSourceTab(item) && [item.view, item.secondaryView, item.focusedView].includes(view));
        const problems = tab ? problemsForFile(tab.path).filter(problem => problem.line <= line && line <= Math.max(problem.line, problem.endLine || 0)) : [];
        return problems.length ? [auraFixItem(fixText(), 'edit', () => fixProblems(problems.slice(0, FIX_MODEL.PROBLEMS_MOST)))] : [];
    }

    // Ctrl+. in a file without a language server. Where there is one it answers first, and its menu ends with the same entries.
    registerEditorExtension('fix-key', {
        order: 120,
        create: (_tab, cm) => cm.keymap.of([{
            key: 'Mod-.', run: bind(view => {
                const { head } = view.state.selection.main;
                const line = view.state.doc.lineAt(head).number;
                if (!lineFixItems(view, line).length) return false;
                lspActShowFixMenu(state, view, head, [], line);
                return true;
            })
        }])
    });

    // What the hint at an underlined place offers: the actions of a CodeMirror diagnostic, [{ name, apply(view, from, to) }].
    function hintFixActions(problem) {
        return aiState('edit').available ? [{ name: fixText(), markClass: 'cs-aura-hint', apply: bind(() => { fixProblem(problem); }) }] : [];
    }

    // The hints are made with the problems, so they are made anew when Aura comes or goes.
    on('ai', ({ kind }) => {
        if (kind !== 'state') return;
        const { available } = aiState('edit');
        if (state.fixOffered === available) return;
        state.fixOffered = available;
        applyDiagnosticsToOpenTabs();
        renderProblemsPanel();
        refreshHeads();
    });

    // Buttons in the head of the output: [{ id, icon, title, disabled, run }]. There is something to fix after a check that failed.
    function outputFixActions() {
        const { failedRun } = state;
        if (!failedRun || !state.outputLines.length) return [];
        const { available, reason } = aiState('agent');
        return [{ id: 'aura-fix', icon: 'ai-fix', text: fixText(), title: [fixText(), FIX_MODEL.shorten(failedRun.command, 160), reason].filter(Boolean).join('\n'), disabled: !available, run: () => fixRun(failedRun) }];
    }

    // Entries for the menu on the text of a terminal. selected is '' without a selection. The user writes what to do with it.
    function terminalFixItems(session, selected) {
        const { available, reason } = aiState('agent');
        return [{
            id: 'aura-output', label: tr('codeStudio.giveToAura', 'Give it to Aura'), icon: 'spark', disabled: !available || !selected.trim(), reason: reason || tr('codeStudio.giveToAuraNothing', 'Nothing is selected.'),
            run: () => giveAuraTask('', [{ kind: 'output', label: session.title || tr('codeStudio.panelTerminal', 'Terminal'), text: outputExcerpt(selected) }], { send: false })
        }];
    }

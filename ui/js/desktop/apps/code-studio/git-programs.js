    // Programs that the settings of a repository want Git to start when it compares or converts files. Whoever made the project
    // can have written them. The server therefore starts none of them only to show something, unless the user has allowed
    // exactly these commands for this repository. Without them a file can look changed that is not. What the user starts
    // himself, a commit for example, runs them as in the terminal, whatever he has said.
    //
    // As long as there is no answer, a card at the top of the Git view asks. Afterwards one line says what holds and leads back
    // to the card.
    //
    // state.gitReview.programs = { list: [{ name, kind, command, cut }], count, id, answer: 'ask' | 'allowed' | 'refused' | '',
    //   changed: they are others than those that were on screen, open: the user wants to see the card }

    registerStudioCommands('git', [
        ['git-programs', () => tr('codeStudio.gitProgramsCommand', 'Git: Programs of this repository'), {
            icon: 'trust', why: gitWhy(() => tr('codeStudio.gitProgramsNone', 'The settings of this repository name no programs.')), when: () => state.gitReview.programs.count > 0, run: () => showGitPrograms()
        }]
    ]);

    // From the answer of the status. Other programs than before ask again, whatever was said about the old ones.
    function takeGitPrograms(result) {
        const review = state.gitReview;
        const before = review.programs;
        const list = Array.isArray(result.programs) ? result.programs : [];
        const count = Math.max(Number(result.programs_count) || 0, list.length);
        const id = String(result.programs_id || '');
        review.programs = { ...before, list, count, id, answer: count ? result.programs_state || 'ask' : '', open: before.open && before.id === id };
        if (!count || review.programs.answer !== 'ask') review.programs.changed = false;
    }

    function showGitPrograms() {
        state.gitReview.programs.open = true;
        showView('git', { focus: true });
        renderGitPanel();
        const part = selector => viewHost('git').querySelector(selector);
        const first = part('[data-git-do="programs-yes"], [data-git-do="programs-no"]') || part('[data-git-programs] [data-git-note-close]');
        if (first) first.focus();
    }

    // Back to the line, and with the focus on it if that was in the card.
    function closeGitPrograms() {
        const inside = viewHost('git').contains(document.activeElement);
        state.gitReview.programs.open = false;
        renderGitNotes();
        const line = viewHost('git').querySelector('[data-git-do="programs"]');
        if (inside && line) line.focus();
    }

    const gitProgramsTitle = () => tr('codeStudio.gitProgramsTitle', 'This repository names programs of its own');
    const gitProgramsState = answer => ({
        allowed: tr('codeStudio.gitProgramsAllowed', 'Git runs the programs of this repository.'), refused: tr('codeStudio.gitProgramsRefused', 'The programs of this repository are switched off.')
    }[answer] || gitProgramsTitle());

    // What is not on screen in full cannot be allowed. Returns why, or an empty text.
    function gitProgramsHiddenReason({ list, count }) {
        const why = [
            count > list.length && tr('codeStudio.gitProgramsTooMany', 'There are {{count}} of them, and only {{shown}} can be shown.', { count, shown: list.length }),
            list.some(program => program.cut) && tr('codeStudio.gitProgramsTooLong', 'At least one command is too long to be shown.')
        ].filter(Boolean);
        return why.length ? [...why, tr('codeStudio.gitProgramsHidden', 'These programs cannot be shown completely, so you cannot allow them here. Put the settings that you trust into your own Git settings.')].join(' ') : '';
    }

    // The card, or the line that leads to it. whole: the card in any case.
    function gitProgramsNote(whole) {
        const { programs } = state.gitReview;
        if (!programs.count) return null;
        const { answer, open } = programs;
        const may = canWrite();
        const asks = answer === 'ask' && may;
        if (!asks && !open && !whole) {
            const short = { allowed: tr('codeStudio.gitProgramsLineAllowed', 'Programs allowed'), refused: tr('codeStudio.gitProgramsLineRefused', 'Programs refused') }[answer];
            return { id: 'programs-line', icon: 'trust', quiet: true, text: short || tr('codeStudio.gitProgramsLine', 'Programs'), title: gitProgramsState(answer), actions: [{ id: 'programs', label: may ? tr('codeStudio.gitProgramsChange', 'Change') : tr('codeStudio.show', 'Show'), run: showGitPrograms }] };
        }
        const allowed = answer === 'allowed';
        const hidden = allowed ? '' : gitProgramsHiddenReason(programs);
        const always = tr('codeStudio.gitProgramsStarts', 'To stage, to switch the branch and to commit, Git always starts them, as in the terminal.');
        return {
            id: 'programs', icon: 'trust', attribute: 'data-git-programs', tone: programs.changed ? 'warning' : 'info', place: state.gitReview.found.list.length > 1 ? gitRepositoryName(state.gitRepository) : '',
            text: programs.changed ? tr('codeStudio.gitProgramsChanged', 'The programs of this repository have changed in the meantime. Look at them again.') : gitProgramsState(answer),
            detail: answer === 'ask' ? tr('codeStudio.gitProgramsHint', 'Its settings tell Git to start these programs when it compares or converts files. Whoever made the project can have written them. Allow them only if you know them.') : '',
            programs: { list: programs.list, count: programs.count },
            after: (allowed ? [gitProgramsScope()] : !may ? [tr('codeStudio.gitProgramsReadOnly', 'The desktop is read-only, so Git does not start them. A file can therefore look changed that is not.')]
                : [hidden, `${tr('codeStudio.gitProgramsWithout', 'Until then Code Studio shows the repository without them. Some files can look changed that are not.')} ${always}`, !hidden && gitProgramsScope()]).filter(Boolean),
            closes: !asks && !whole, close: closeGitPrograms,
            actions: !may ? [] : [
                !allowed && !hidden && { id: 'programs-yes', icon: 'check', label: tr('codeStudio.gitProgramsAllow', 'Allow these programs'), write: 'old', run: () => answerGitPrograms(true) },
                answer !== 'refused' && { id: 'programs-no', label: tr('codeStudio.gitProgramsRefuse', 'Do not run them'), write: 'old', run: () => answerGitPrograms(false) }
            ].filter(Boolean)
        };
    }

    // The answer is for the commands and not for what is in a file that they start.
    const gitProgramsScope = () => tr('codeStudio.gitProgramsScope', 'Your permission is for these commands, not for what is in the scripts that they start.');

    // Git could not even read the changes without them.
    function gitProgramsPage(retry) {
        const note = state.gitReview.programs.answer !== 'allowed' && gitProgramsNote(true);
        return note && { ...note, title: note.text, hint: `${state.gitReview.error} ${note.detail}`.trim(), actions: [...note.actions, retry] };
    }

    // Every word of a command stays together where a line ends: a browser would cut "--quiet" behind its hyphens.
    function gitProgramsHTML({ list, count }) {
        const words = command => String(command).split(/( +)/).map((word, index) => (index % 2 ? word : `<span>${esc(word)}</span>`)).join('');
        const rows = list.map(({ name, kind, command, cut }) =>
            `<li><small dir="auto">${esc([name, kind].filter(Boolean).join(' · '))}</small><code dir="ltr">${words(command)}${cut ? '…' : ''}</code></li>`);
        if (count > list.length) rows.push(`<li><small>${esc(countedText('codeStudio.gitProgramsMore', ['and 1 more', '', 'and {{count}} more'], count - list.length))}</small></li>`);
        return `<ul class="cs-git-programs cs-scroll" tabindex="0" aria-label="${esc(tr('codeStudio.gitProgramsList', 'Programs of this repository'))}">${rows.join('')}</ul>`;
    }

    // The answer is for exactly the commands that were on screen; with any other ones the server refuses it.
    function answerGitPrograms(allow) {
        const { id } = state.gitReview.programs;
        return gitMutation(tr('codeStudio.gitProgramsSaving', 'Saving your answer'), () => apiClient.gitPrograms(id, allow), result => {
            takeGitPrograms(result);
            state.gitReview.programs.changed = false;
            closeGitPrograms();
        });
    }

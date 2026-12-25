    // Programs that the settings of a repository want Git to start when it compares or converts files. Whoever made the project
    // can have written them. The server therefore starts none of them only to show something, unless the user has allowed
    // exactly these commands for this repository. Without them a file can look changed that is not. What the user starts
    // himself, a commit for example, runs them as in the terminal.
    //
    // state.gitReview.programs = { list: [{ name, kind, command, cut }], count, id, answer: 'ask' | 'allowed' | 'refused' | '',
    //   changed: they are others than those that were on screen, open: the user wants to see them, closed: the id that was put away on a read-only desktop }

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
        const { programs } = state.gitReview;
        programs.open = true;
        programs.closed = '';
        showView('git', { focus: true });
        renderGitPanel();
        const [first] = viewHost('git').querySelectorAll('[data-git-do="programs-yes"], [data-git-do="programs-no"]');
        if (first) first.focus();
    }

    function closeGitPrograms() {
        const { programs } = state.gitReview;
        programs.open = false;
        programs.closed = programs.id;
        renderGitNotes();
    }

    // needed: also when the user has refused them or put the message away.
    function gitProgramsNote(needed) {
        const { programs } = state.gitReview;
        const may = canWrite();
        const hidden = programs.answer === 'ask' ? !may && programs.closed === programs.id : !programs.open;
        if (!programs.count || (hidden && !needed)) return null;
        const allowed = programs.answer === 'allowed';
        // What cannot be seen in full cannot be allowed either.
        const whole = programs.count === programs.list.length && !programs.list.some(program => program.cut);
        const meaning = tr('codeStudio.gitProgramsMeaning', 'If you allow them, Git starts them as soon as it shows changes. If not, only when you stage, switch or commit, and until then a file can look changed that is not.');
        const detail = allowed ? tr('codeStudio.gitProgramsRun', 'It starts them as soon as it shows changes.')
            : !may ? tr('codeStudio.gitProgramsReadOnly', 'The desktop is read-only, so Git does not start them. A file can therefore look changed that is not.')
                : whole ? `${meaning} ${tr('codeStudio.gitProgramsKnow', 'Allow only what you know.')}`
                    : tr('codeStudio.gitProgramsHidden', 'These programs cannot be shown completely, so you cannot allow them here. Put the settings that you trust into your own Git settings.');
        return {
            id: 'programs', icon: 'trust', tone: programs.changed ? 'warning' : 'info', detail, programs: { list: programs.list, count: programs.count },
            text: allowed ? tr('codeStudio.gitProgramsAllowed', 'Git runs the programs of this repository.')
                : programs.changed ? tr('codeStudio.gitProgramsChanged', 'The programs of this repository have changed in the meantime. Look at them again.')
                    : programs.answer === 'refused' ? tr('codeStudio.gitProgramsRefused', 'The programs of this repository are switched off.')
                        : countedText('codeStudio.gitProgramsWant', ['This project wants to start a program of its own', '', 'This project wants to start programs of its own'], programs.count),
            closes: !may || programs.answer !== 'ask', close: closeGitPrograms,
            actions: !may ? [] : [
                !allowed && whole && { id: 'programs-yes', icon: 'check', label: tr('codeStudio.gitProgramsYes', 'Allow'), write: 'old', run: () => answerGitPrograms(true) },
                programs.answer !== 'refused' && { id: 'programs-no', label: allowed ? tr('codeStudio.gitProgramsNoMore', 'No longer allow') : tr('codeStudio.gitProgramsNo', 'Do not allow'), write: 'old', run: () => answerGitPrograms(false) }
            ].filter(Boolean)
        };
    }

    // Git could not even read the changes without them.
    function gitProgramsPage(retry) {
        const note = state.gitReview.programs.answer !== 'allowed' && gitProgramsNote(true);
        return note && { ...note, title: note.text, hint: `${state.gitReview.error} ${note.detail}`, actions: [...note.actions, retry] };
    }

    function gitProgramsHTML({ list, count }) {
        const rows = list.map(({ name, kind, command, cut }) =>
            `<li><small dir="auto">${esc([name, kind].filter(Boolean).join(' · '))}</small><code dir="ltr">${esc(command)}${cut ? '…' : ''}</code></li>`);
        if (count > list.length) rows.push(`<li><small>${esc(countedText('codeStudio.gitProgramsMore', ['and 1 more', '', 'and {{count}} more'], count - list.length))}</small></li>`);
        return `<ul class="cs-git-programs cs-scroll" tabindex="0" aria-label="${esc(tr('codeStudio.gitProgramsList', 'Programs of this repository'))}">${rows.join('')}</ul>`;
    }

    // The answer is for exactly the commands that were on screen; with any other ones the server refuses it.
    function answerGitPrograms(allow) {
        const { id } = state.gitReview.programs;
        return gitMutation(tr('codeStudio.gitProgramsSaving', 'Saving your answer'), () => apiClient.gitPrograms(id, allow), result => {
            takeGitPrograms(result);
            Object.assign(state.gitReview.programs, { open: false, changed: false });
            flashStatus(allow ? tr('codeStudio.gitProgramsAllowed', 'Git runs the programs of this repository.')
                : `${tr('codeStudio.gitProgramsRefused', 'The programs of this repository are switched off.')} ${tr('codeStudio.gitProgramsLater', 'You can change that in the menu of the Git view.')}`, 8000);
        });
    }

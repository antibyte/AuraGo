    // Programs that the settings of a repository want Git to start when it compares or converts files. Whoever made the project
    // can have written them. The server therefore starts none of them only to show something, unless the user has allowed
    // exactly these commands for this repository. Without them a file can look changed that is not. What the user starts
    // himself, a commit for example, runs them as in the terminal, whatever he has said.
    //
    // As long as there is no answer, a card at the top of the Git view asks. Afterwards one line says what holds and leads back
    // to the card. Where Git shows nothing at all without a permission (review.shut), the card is all there is in the view.
    //
    // kind 'path' is no program but a file from which the repository reads more settings, command is its path. A permission holds
    // for the file, whatever will be in it.
    //
    // state.gitReview.programs = { list: [{ name, kind, command, cut }], count, id, answer: 'ask' | 'allowed' | 'refused' | '',
    //   changed: they are others than those that were on screen, open: the user wants to see the card }, and what
    //   git-programs-seen.js needs to know what was in view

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
        const same = before.id === id;
        if (!same && before.close) before.close();
        review.programs = { ...before, list, count, id, answer: count ? result.programs_state || 'ask' : '', open: before.open && same, seen: same ? before.seen : [] };
        if (!count || review.programs.answer !== 'ask') review.programs.changed = false;
    }

    function showGitPrograms() {
        state.gitReview.programs.open = true;
        showView('git', { focus: true });
        renderGitPanel();
        if (state.gitReview.programs.low) {
            openGitProgramsDialog();
            return;
        }
        const first = firstOfGitPrograms(viewHost('git'));
        if (first) first.focus();
        else focusGitView();
    }

    // Back to the line, and with the focus on it if that was in the card.
    function closeGitPrograms() {
        const inside = viewHost('git').contains(document.activeElement);
        state.gitReview.programs.open = false;
        renderGitNotes();
        const line = viewHost('git').querySelector('[data-git-do="programs"]');
        if (inside && line) line.focus();
    }

    const isGitSettingsFile = program => program.kind === 'path';
    const gitProgramsAreFiles = () => state.gitReview.programs.list.every(isGitSettingsFile);
    const gitProgramsTitle = () => (gitProgramsAreFiles() ? tr('codeStudio.gitProgramsFilesTitle', 'This repository reads more Git settings') : tr('codeStudio.gitProgramsTitle', 'This repository names programs of its own'));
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
        const { answer, open, low } = programs;
        const may = canWrite();
        const asks = answer === 'ask' && may;
        if (!asks && !(open && !low) && !whole) {
            const short = { allowed: tr('codeStudio.gitProgramsLineAllowed', 'Programs allowed'), refused: tr('codeStudio.gitProgramsLineRefused', 'Programs refused') }[answer];
            return { id: 'programs-line', icon: 'trust', quiet: true, text: short || tr('codeStudio.gitProgramsLine', 'Programs'), title: gitProgramsState(answer), actions: [{ id: 'programs', label: may ? tr('codeStudio.gitProgramsChange', 'Change') : tr('codeStudio.show', 'Show'), run: showGitPrograms }] };
        }
        return low ? gitProgramsLowNote(whole) : { ...gitProgramsCard(), closes: !asks && !whole, card: !!whole };
    }

    function gitProgramsCard() {
        const { programs, shut } = state.gitReview;
        const { answer, list, count } = programs;
        const may = canWrite();
        const allowed = answer === 'allowed';
        const hidden = allowed ? '' : gitProgramsHiddenReason(programs);
        const files = list.some(isGitSettingsFile);
        const alone = gitProgramsAreFiles();
        const always = tr('codeStudio.gitProgramsStarts', 'To stage, to switch the branch and to commit, Git always starts them, as in the terminal.');
        const until = shut ? tr('codeStudio.gitProgramsNothing', 'Until you agree, Code Studio shows no changes here.')
            : tr('codeStudio.gitProgramsWithout', 'Until then Code Studio shows the repository without them. Some files can look changed that are not.');
        const readOnly = shut ? tr('codeStudio.gitProgramsReadOnlyNothing', 'The desktop is read-only, so you cannot agree here, and Code Studio shows no changes.')
            : tr('codeStudio.gitProgramsReadOnly', 'The desktop is read-only, so Git does not start them. A file can therefore look changed that is not.');
        return {
            id: 'programs', icon: 'trust', attribute: 'data-git-programs', tone: programs.changed ? 'warning' : 'info', place: state.gitReview.found.list.length > 1 ? gitRepositoryName(state.gitRepository) : '',
            text: programs.changed ? tr('codeStudio.gitProgramsChanged', 'The programs of this repository have changed in the meantime. Look at them again.') : gitProgramsState(answer),
            detail: answer !== 'ask' ? '' : alone ? tr('codeStudio.gitProgramsFilesHint', 'They can name programs that Git starts when it compares or converts files. Whoever made the project can have written them. Allow them only if you know them.')
                : tr('codeStudio.gitProgramsHint', 'Its settings tell Git to start these programs when it compares or converts files. Whoever made the project can have written them. Allow them only if you know them.'),
            programs: { list, count },
            after: [
                hidden,
                files && tr('codeStudio.gitProgramsFileHint', 'A file with more Git settings can change at any time and then name new programs for Git.'),
                allowed ? '' : !may ? readOnly : alone ? until : `${until} ${always}`,
                may && !hidden && !alone && gitProgramsScope()
            ].filter(Boolean),
            close: closeGitPrograms,
            actions: !may ? [] : [
                !allowed && !hidden && { id: 'programs-yes', icon: 'check', label: gitProgramsAllowText(), write: 'old', run: pressGitPrograms },
                answer !== 'refused' && { id: 'programs-no', label: alone ? tr('codeStudio.gitProgramsFilesRefuse', 'Do not allow') : tr('codeStudio.gitProgramsRefuse', 'Do not run them'), write: 'old', run: refuseGitPrograms }
            ].filter(Boolean)
        };
    }

    const gitProgramsAllowText = () => (gitProgramsAreFiles() ? tr('codeStudio.gitProgramsFilesAllow', 'Allow these settings') : tr('codeStudio.gitProgramsAllow', 'Allow these programs'));

    // The answer is for the commands and not for what is in a file that they start.
    const gitProgramsScope = () => tr('codeStudio.gitProgramsScope', 'Your permission is for these commands, not for what is in the scripts that they start.');

    // Every word of a command stays together where a line ends: a browser would cut "--quiet" behind its hyphens. A sign that
    // nobody sees stands there with its number.
    function gitProgramsHTML({ list, count }) {
        const shown = (text, html) => window.CodeStudioHiddenSigns.parts(text).map(part => (part.sign ? `<mark>${esc(part.sign)}</mark>` : html(part.text))).join('');
        const words = text => text.split(/( +)/).map((word, index) => (index % 2 ? word : `<span>${esc(word)}</span>`)).join('');
        const rows = list.map(program => {
            const { name, kind, command, cut } = program;
            const file = isGitSettingsFile(program);
            const about = (file ? [tr('codeStudio.gitProgramsFile', 'File with more Git settings'), String(name).startsWith('includeif.') && name] : [name, kind]).filter(Boolean).join(' · ');
            const end = cut ? '…' : '';
            return `<li><small dir="auto">${shown(about, esc)}</small>${file ? `<span class="cs-git-programs-file" dir="ltr">${csIcon('file', 13)}<span>${shown(command, esc)}${end}</span></span>` : `<code dir="ltr">${shown(command, words)}${end}</code>`}</li>`;
        });
        if (count > list.length) rows.push(`<li><small>${esc(countedText('codeStudio.gitProgramsMore', ['and 1 more', '', 'and {{count}} more'], count - list.length))}</small></li>`);
        return `<ul class="cs-git-programs" aria-label="${esc(tr('codeStudio.gitProgramsList', 'Programs of this repository'))}">${rows.join('')}</ul>`;
    }

    function refuseGitPrograms() {
        const { close } = state.gitReview.programs;
        if (close) close();
        return answerGitPrograms(false);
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

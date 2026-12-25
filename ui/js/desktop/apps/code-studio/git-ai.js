    // Aura and Git: a message for the commit, and a look at the changes before it. Both only read. Nothing is committed here.
    //
    //   suggestCommitMessage()                      writes into the empty message field, or beside what stands there
    //   startReview(scope, { repository, base })    'staged', 'worktree' or 'branch'; what comes back is kept in review-marks.js
    //
    // What all three questions about a repository share, also the one of pull-request.js:
    //   askAboutGit(kind, body, options)            the request, from its first moment to its end
    //   drawAIWait(place, job)                      what happens and how long already, with "Stop"
    //   aiTrouble(error, draw), drawAITrouble(...)  what went wrong, with the way out of it

    const AI_GATHERING_MS = 3000;

    /* ---- A question about a repository ---- */

    // draw is called every second, because the time is shown. job.answer is the answer of aiRequest().
    function askAboutGit(kind, body, { label, repository, show, draw }) {
        const target = state;
        const control = new AbortController();
        const job = { startedAt: Date.now(), stop: () => control.abort(), answer: null };
        const work = beginAIWork({ kind, label, stop: job.stop, show });
        const clock = setInterval(bindInstance(target, draw), 1000);
        job.answer = aiRequest(kind, body, { signal: control.signal, repo: repository }).finally(() => {
            clearInterval(clock);
            work.done();
        });
        return job;
    }

    // The server first lets Git collect the changes and then asks the model, but it answers only once. So it is the time that
    // decides about the words.
    function drawAIWait(place, job) {
        let row = place.firstElementChild;
        if (!row || row.csJob !== job) {
            row = document.createElement('div');
            row.className = 'cs-ai-wait';
            row.csJob = job;
            row.innerHTML = '<span class="cs-loader" aria-hidden="true"></span><span role="status"></span><span class="cs-aura-time"></span>';
            const stop = studioButton('cs-btn is-small', job.stop);
            stop.textContent = tr('codeStudio.stop', 'Stop');
            stop.dataset.aiStop = '';
            row.append(stop);
            place.replaceChildren(row);
        }
        const waited = Date.now() - job.startedAt;
        setText(row.children[1], waited < AI_GATHERING_MS ? tr('codeStudio.aiGathering', 'Collecting the changes…') : tr('codeStudio.aiReading', 'Aura is reading…'));
        setText(row.children[2], auraDuration(waited));
    }

    // What a failed request leaves: the error, and until when the server does not want to hear of this window.
    function aiTrouble(error, draw) {
        const wait = Number(error.retryAfter) > 0 ? error.retryAfter * 1000 : 0;
        const trouble = { error, until: wait && Date.now() + wait };
        if (wait) {
            const clock = setInterval(bind(draw), 1000);
            setTimeout(() => clearInterval(clock), wait + 1500);
        }
        return trouble;
    }

    // ways: see aiErrorInfo(). A way gets the button, for a menu that opens at it.
    function drawAITrouble(place, trouble, feature, ways, close) {
        const { name, message, status, code, body } = trouble.error;
        const left = Math.max(0, Math.ceil((trouble.until - Date.now()) / 1000));
        const { text, action } = aiErrorInfo({ name, message, status, code, body, retryAfter: left }, feature, ways);
        let row = place.firstElementChild;
        if (!row || row.csTrouble !== trouble) {
            row = document.createElement('div');
            row.className = 'cs-ai-trouble';
            row.csTrouble = trouble;
            row.innerHTML = `${csIcon('warning', 15)}<span role="status"></span>`;
            if (action) {
                const button = studioButton('cs-btn is-small', () => { if (button.getAttribute('aria-disabled') !== 'true') action.run(button); });
                button.dataset.aiWay = action.id;
                button.textContent = action.label;
                row.append(button);
            }
            const shut = studioButton('cs-iconbtn is-small', close);
            shut.innerHTML = csIcon('close', 14);
            shut.title = tr('codeStudio.closeNotice', 'Close message');
            shut.setAttribute('aria-label', shut.title);
            row.append(shut);
            place.replaceChildren(row);
        }
        setText(row.querySelector('[role="status"]'), text);
        const button = row.querySelector('[data-ai-way]');
        if (button) setAttribute(button, 'aria-disabled', left ? 'true' : null);
    }

    // The way out of "too much at once": the list from which the user takes something.
    function showChangesFor(repository, kind) {
        withGitRepository(repository, () => {
            showView('git');
            const list = state.gitLists && state.gitLists[kind];
            if (list && list.items.length) list.focus(0);
            else focusView('git');
        });
    }

    // What the model has not seen, as sentences: [] when it has seen everything.
    function aiReadNotes({ truncated, skipped }) {
        return [truncated ? tr('codeStudio.aiReadPart', 'There was too much for one look, so Aura has only read a part.') : '', aiSkippedText(skipped)].filter(Boolean);
    }

    // What Aura has written for a field: { texts, notes }. Nobody would see that there is more in it than it shows, so that part is
    // left out, and a note says so.
    function aiProposal(answer, names) {
        const parts = names.map(name => REVIEW_MODEL.cleaned(answer[name]));
        const hidden = parts.reduce((sum, part) => sum + part.hidden, 0);
        const note = hidden ? countedText('codeStudio.aiCleaned', ['There was 1 invisible character in it. It was left out.', '', 'There were {{count}} invisible characters in it. They were left out.'], hidden, hidden) : '';
        return { texts: parts.map(({ text }) => text), notes: [...aiReadNotes(answer), note].filter(Boolean) };
    }

    // The branches that changes can be compared with: the local ones, and those of the server without its name.
    async function chooseGitBase(anchor, repository, current, pick) {
        const target = state;
        const ask = requestsOf(target);
        let names;
        try {
            const answer = await ask(() => gitApi('/api/code-studio/git/branch', null, undefined, repository));
            names = REVIEW_MODEL.baseBranches(answer && answer.branches, answer && answer.current);
        } catch (err) {
            if (ask.here()) runWithInstance(target, () => showNotice({ text: tr('codeStudio.baseUnread', 'The branches could not be read'), detail: errorText(err), tone: 'warning' }));
            return;
        }
        if (!ask.here()) return;
        runWithInstance(target, () => {
            const label = tr('codeStudio.baseChoose', 'Compare with');
            if (!names.length) showNotice({ text: tr('codeStudio.baseNone', 'There is no other branch here.'), tone: 'warning' });
            else openMenu(anchor.isConnected ? anchor : studioRoot(), names.map(name => ({ type: 'radio', label: name, checked: name === current, run: () => pick(name) })), { label });
        });
    }

    /* ---- A message for the commit ---- */

    // review.suggested  null, or what the row below the commit button shows:
    //   job, trouble    see above
    //   text, notes     a proposal that waits beside the message of the user, and what Aura has not seen
    //   fresh           it came while another repository was shown, and is looked at when this one is back
    //   head            the last commit when it was asked for: after the next one it describes nothing any more

    const gitHead = () => (state.gitLog[0] && state.gitLog[0].hash) || '';

    // Why there is nothing to propose at the moment, '' when there is.
    function suggestReason() {
        const { what } = gitCommitPlan();
        return aiState('commit-message').reason || (gitAmending() ? tr('codeStudio.suggestNotAmend', 'Aura only sees what is staged, not the commit that you amend.')
            : ['nothing', 'conflicts'].includes(what) ? gitCommitReason() : what === 'continue' ? tr('codeStudio.suggestNotRebase', 'A rebase keeps the messages of its commits.') : '');
    }

    const suggestText = () => tr('codeStudio.suggestMessage', 'Suggest a message');

    async function suggestCommitMessage() {
        const target = state;
        const review = target.gitReview;
        const repository = target.gitRepository;
        if (review.suggested && review.suggested.job) return;
        if (auraIsMissing('commit-message') || suggestReason()) return;
        const draw = () => { if (state.gitReview === review) renderGitCommit(); };
        // What is staged, or null when Git does not say it.
        const ask = requestsOf(target);
        const staged = () => ask(() => apiClient.gitDiff('', true, false, repository)).then(({ diff }) => String(diff || ''), () => null);
        const own = review.suggested = { head: gitHead() };
        const fail = err => {
            own.job = null;
            if (aiErrorInfo(err, 'commit-message').silent) review.suggested = null;
            else own.trouble = aiTrouble(err, draw);
        };
        if (!gitChangeGroups().staged.length) fail(aiError('ai_nothing_to_do', 422));
        else {
            own.job = askAboutGit('commit-message', {}, {
                label: tr('codeStudio.suggestWork', 'Commit message'), repository, draw, show: () => withGitRepository(repository, () => showView('git', { focus: true }))
            });
            draw();
            const before = staged();
            try {
                const answer = await own.job.answer;
                const [asked, now] = await Promise.all([before, staged()]);
                own.job = null;
                const { texts, notes } = aiProposal(answer, ['subject', 'body']);
                own.text = texts.filter(Boolean).join('\n\n');
                own.notes = asked !== null && now !== null && asked !== now ? [...notes, tr('codeStudio.suggestMoved', 'Something else is staged now than what Aura has read.')] : notes;
                own.fresh = !!own.text;
                if (!own.text) fail(aiError('ai_unreadable', 502));
            } catch (err) {
                fail(err);
            }
        }
        if (gitOwnerLive(target, review)) runWithInstance(target, draw);
    }

    // The text goes into the field when the field is empty. What somebody has written is never touched: the proposal waits
    // below it then. After a commit it is about something that is done.
    function takeFreshProposal(own) {
        own.fresh = false;
        if (own.head !== gitHead()) {
            state.gitReview.suggested = null;
            return;
        }
        if ((state.gitCommitMessage || '').trim() || gitAmending()) return;
        state.gitCommitMessage = own.text;
        followCommitDraft();
        own.text = '';
        if (!own.notes.length) state.gitReview.suggested = null;
        sayInStudio(tr('codeStudio.suggestIsIn', 'The proposal stands in the message field.'));
        renderGitCommit();
    }

    // Only a click gets here. The message of before comes back with the notice, or with Ctrl+Z in the field.
    function useProposal(own) {
        const box = shellPart('[data-git-commit-msg]');
        const before = state.gitCommitMessage || '';
        const { text } = own;
        if (own.notes.length) own.text = '';
        else state.gitReview.suggested = null;
        box.focus();
        box.select();
        // Typed by the browser, so that the field can undo it. It answers with an event "input".
        if (!document.execCommand('insertText', false, text) || box.value !== text) {
            state.gitCommitMessage = text;
            followCommitDraft();
        }
        renderGitCommit();
        if (!before.trim()) return;
        const review = state.gitReview;
        showNotice({
            text: tr('codeStudio.suggestReplaced', 'The proposal has replaced your message'), actions: [{
                id: 'message-back', label: tr('codeStudio.undo', 'Undo'), icon: 'undo', run() {
                    if (state.gitReview !== review) return;
                    const now = state.gitCommitMessage || '';
                    state.gitCommitMessage = now === text || !now.trim() ? before : `${before}\n\n${now}`;
                    followCommitDraft();
                    renderGitCommit();
                }
            }]
        });
    }

    async function stageAndSuggest() {
        const target = state;
        const review = target.gitReview;
        review.suggested = null;
        renderGitCommit();
        if (await stageGitPaths(gitChangeGroups().changes.map(change => change.path)) && gitOwnerLive(target, review)) runWithInstance(target, () => suggestCommitMessage());
    }

    // Beside the button that commits: place gets what asks for a message, below what came of it. Called each time
    // renderGitCommit() draws, so both only change where something is different.
    function drawCommitProposal(place, below) {
        const review = state.gitReview;
        const own = review.suggested;
        if (own && own.fresh) {
            takeFreshProposal(own);
            return drawCommitProposal(place, below);
        }
        if (own && proposalIsOver(own)) review.suggested = null;
        drawSuggestButton(place);
        drawReviewButtons();
        const had = below.contains(document.activeElement);
        drawSuggested(below, review.suggested);
        if (had && !below.contains(document.activeElement)) shellPart('[data-git-commit-msg]').focus();
        return undefined;
    }

    // The commit it was meant for is made, or what it says is no longer so.
    function proposalIsOver(own) {
        if (own.job) return false;
        if (own.head !== gitHead()) return true;
        if (own.trouble) return own.trouble.error.code === 'ai_nothing_to_do' && gitChangeGroups().staged.length > 0;
        return !own.text && !(state.gitCommitMessage || '').trim();
    }

    function drawSuggestButton(place) {
        if (!place.firstChild) {
            const button = studioButton('cs-btn cs-git-suggest', () => {
                if (!auraIsMissing('commit-message')) suggestCommitMessage();
            });
            button.dataset.gitSuggest = '';
            button.innerHTML = csIcon('spark', 15);
            place.append(button);
            place.hidden = false;
        }
        const [button] = place.children;
        const label = suggestText();
        const reason = state.gitReview.suggested && state.gitReview.suggested.job ? tr('codeStudio.aiReading', 'Aura is reading…') : suggestReason();
        setAttribute(button, 'aria-label', label);
        setAttribute(button, 'title', [label, reason].filter(Boolean).join('\n'));
        setAttribute(button, 'aria-disabled', reason ? 'true' : null);
    }

    function drawSuggested(place, own) {
        place.hidden = !own;
        if (!own) place.replaceChildren();
        else if (own.job) drawAIWait(place, own.job);
        else if (own.trouble) {
            drawAITrouble(place, own.trouble, 'commit-message', {
                'again': () => suggestCommitMessage(), 'stage-all': { label: tr('codeStudio.suggestStageAll', 'Stage everything and suggest'), run: () => stageAndSuggest() },
                'show-changes': () => showChangesFor(state.gitRepository, 'staged')
            }, forgetProposal);
        } else if (place.csProposal !== own.text + own.notes.join('\n') || !place.firstChild || place.querySelector('.cs-ai-wait, .cs-ai-trouble')) {
            place.csProposal = own.text + own.notes.join('\n');
            place.replaceChildren(...(own.text ? [proposalCard(own)] : []), ...own.notes.map(note => Object.assign(document.createElement('p'), { className: 'cs-ai-note', textContent: note })));
        }
    }

    function forgetProposal() {
        state.gitReview.suggested = null;
        renderGitCommit();
    }

    // Plain text, whatever the model wrote.
    function proposalCard(own) {
        const card = document.createElement('div');
        const text = document.createElement('div');
        const actions = document.createElement('div');
        const end = own.text.indexOf('\n');
        const label = tr('codeStudio.suggestProposal', 'Proposal by Aura');
        card.className = 'cs-card cs-git-suggested';
        card.setAttribute('role', 'group');
        card.setAttribute('aria-label', label);
        text.className = 'cs-git-suggested-text cs-scroll';
        text.append(Object.assign(document.createElement('b'), { textContent: end < 0 ? own.text : own.text.slice(0, end) }));
        if (end >= 0) text.append(Object.assign(document.createElement('span'), { textContent: own.text.slice(end).trim() }));
        actions.className = 'cs-git-suggested-actions';
        const use = studioButton('cs-btn is-small is-ai', () => useProposal(own));
        use.dataset.gitUse = '';
        use.textContent = tr('codeStudio.suggestUse', 'Use it');
        const drop = studioButton('cs-btn is-small is-ghost', forgetProposal);
        drop.textContent = tr('codeStudio.suggestDrop', 'Discard');
        actions.append(use, drop);
        card.append(text, actions);
        return card;
    }

    /* ---- A look at the changes ---- */

    const reviewText = () => tr('codeStudio.reviewAsk', 'Review');

    function reviewScopeText(scope, base) {
        return scope === 'staged' ? tr('codeStudio.reviewStaged', 'What is staged') : scope === 'worktree' ? tr('codeStudio.reviewWorktree', 'All changes since the last commit')
            : base ? tr('codeStudio.reviewBranchBase', 'The branch compared with {{base}}', { base }) : tr('codeStudio.reviewBranch', 'The whole branch');
    }

    // One at a time in a window. The result of the one before stays until the next one is there, and also when it fails.
    async function startReview(scope, { repository = state.gitRepository, base = '' } = {}) {
        const target = state;
        const review = auraReview();
        if (review.job) {
            showView('review');
            return;
        }
        if (auraIsMissing('review')) return;
        // Git reads the disk, and what is only in a tab is not there.
        const unsaved = scope === 'worktree' ? state.openTabs.filter(tab => !isVirtualTab(tab) && tabHasLocalState(tab) && gitRepositoryFor(tab.path) === repository) : [];
        const asked = review.asked = { scope, repository, base, unsaved: fileNames(unsaved) };
        const live = () => isLiveInstance(target) && runWithInstance(target, auraReview) === review;
        review.trouble = null;
        review.job = askAboutGit('review', base ? { scope, base } : { scope }, {
            label: tr('codeStudio.reviewWork', 'Review: {{what}}', { what: reviewScopeText(scope, base) }), repository, draw: renderReview, show: () => showView('review', { focus: true })
        });
        reviewChanged();
        showView('review');
        try {
            const answer = await review.job.answer;
            review.job = null;
            if (live()) runWithInstance(target, () => takeReview(answer, asked));
        } catch (err) {
            review.job = null;
            if (!live()) return;
            runWithInstance(target, () => {
                review.trouble = aiErrorInfo(err, 'review-' + scope).silent ? null : aiTrouble(err, renderReview);
                reviewChanged();
            });
        }
    }

    // What the user means who has not said more: what is staged when something is, because that is what goes into the commit.
    function startReviewHere() { return startReview(gitChangeGroups().staged.length ? 'staged' : 'worktree'); }

    function reviewReason() {
        return aiState('review').reason || (auraReview().job ? tr('codeStudio.reviewRuns', 'Aura is already reviewing.') : '');
    }

    function changesToReview() {
        const { staged, changes, conflicts } = gitChangeGroups();
        return state.gitIsRepo === true && staged.length + changes.length + conflicts.length > 0;
    }

    registerStudioCommands('ai', [
        ['ai-commit-message', () => tr('codeStudio.suggestCommand', 'Suggest a commit message'), {
            icon: 'ai-commit', writes: true, why: gitWhy(() => suggestReason()), when: () => state.gitIsRepo === true && !suggestReason(), run: () => { showView('git'); suggestCommitMessage(); }
        }],
        ['ai-review', () => tr('codeStudio.reviewCommand', 'Have Aura review the changes'), {
            icon: 'ai-review', writes: true, why: gitWhy(() => reviewReason() || gitCommitReason()), when: () => changesToReview() && !reviewReason(), run: () => startReviewHere()
        }],
        ['ai-review-branch', () => tr('codeStudio.reviewBranchCommand', 'Have Aura review the whole branch'), {
            icon: 'ai-review', writes: true, why: gitWhy(() => reviewReason()), when: () => state.gitIsRepo === true && !reviewReason(), run: () => startReview('branch')
        }]
    ]);

    // Entries for the menu in the head of the Git view: [{ label, icon, disabled, reason, run }].
    function gitReviewItems() {
        return [{ type: 'separator' }, ...commandMenu(['ai-review', 'ai-review-branch'])];
    }

    // In the heads of the two lists, at the right edge: what is staged, or everything since the last commit.
    function drawReviewButtons() {
        const lists = state.gitLists;
        if (!lists) return;
        const reason = reviewReason();
        [['staged', 'staged'], ['changes', 'worktree']].forEach(([kind, scope]) => {
            const bar = lists[kind].element.querySelector('.cs-git-section-bar');
            let button = bar.querySelector('[data-git-review]');
            if (!button) {
                button = studioButton('cs-iconbtn is-small cs-git-review', () => startReview(scope));
                button.dataset.gitReview = scope;
                button.innerHTML = csIcon('ai-review', 14);
                bar.append(button);
            }
            const label = `${reviewText()}: ${reviewScopeText(scope)}`;
            setAttribute(button, 'aria-label', label);
            setAttribute(button, 'title', [label, reason].filter(Boolean).join('\n'));
            setAttribute(button, 'aria-disabled', reason ? 'true' : null);
        });
    }

    // Which review a comparison stands for, '' for one that has nothing to do with what is not committed yet.
    function diffReviewScope({ kind }) { return kind === 'staged' ? 'staged' : kind === 'unstaged' || kind === 'head' ? 'worktree' : ''; }

    const reviewOfDiff = diff => startReview(diffReviewScope(diff), { repository: diff.tab.repository || '' });

    // In the head of a comparison (diff-head.js), at every drawing. place is hidden until it gets something. diff.tab.repository
    // names the repository and diff.kind the two versions, see pairKind() in diff-model.js.
    function drawDiffReview(place, diff) {
        if (isCheckpointDiff(diff)) {
            drawCheckpointNote(place, diff);
            return;
        }
        const scope = diffReviewScope(diff);
        place.hidden = !scope;
        if (!scope) return;
        if (!place.firstChild) {
            place.dataset.ai = 'review';
            const button = studioButton('cs-btn is-small cs-diff-review', () => reviewOfDiff(diff));
            button.innerHTML = `${csIcon('spark', 14)}<span></span>`;
            place.append(button);
        }
        const [button] = place.children;
        const reason = reviewReason();
        setText(button.lastElementChild, reviewText());
        setAttribute(button, 'aria-label', reviewText());
        setAttribute(button, 'title', [`${reviewText()}: ${reviewScopeText(scope)}`, reason].filter(Boolean).join('\n'));
        setAttribute(button, 'aria-disabled', reason ? 'true' : null);
    }

    // The same for the menu of a comparison: [{ label, icon, disabled, reason, run }].
    function diffReviewItems(diff) {
        if (isCheckpointDiff(diff)) return checkpointDiffItems(diff);
        if (!diffReviewScope(diff)) return [];
        const reason = reviewReason();
        const item = (label, run) => ({ label, icon: 'ai-review', disabled: !!reason, reason, run });
        return [item(tr('codeStudio.reviewCommand', 'Have Aura review the changes'), () => reviewOfDiff(diff)),
            item(tr('codeStudio.reviewBranchCommand', 'Have Aura review the whole branch'), () => startReview('branch', { repository: diff.tab.repository || '' }))];
    }

    // All of these buttons say whether Aura can do it now.
    on('ai', ({ kind }) => {
        if (kind !== 'state') return;
        renderGitCommit();
        drawPullRequestSection(shellPart('[data-git-pull-request]'));
        reviewChanged();
    });

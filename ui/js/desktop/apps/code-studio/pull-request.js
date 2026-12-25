    // A pull request from the branch: its title and its text, written by Aura and changed by the user, and the way to the page
    // on which it is opened. AuraGo creates nothing there. The draft of a branch stays as long as the window is open.
    //
    //   preparePullRequest({ base })    opens the tab of the current branch and lets Aura write, if there is no draft yet

    const TRUNKS = ['main', 'master', 'trunk'];   // nobody asks to take one of these into itself
    const HOST_NAMES = { github: 'GitHub', gitlab: 'GitLab', gitea: 'Gitea' };

    // key, repository, branch   whose draft it is
    // base            the branch that it goes into: '' until the server has found one
    // job, trouble    see askAboutGit() and aiTrouble()
    // text            null, or { title, body } as they stand in the fields
    // written         the same as Aura has written them, to know whether somebody has worked on them
    // links           by provider, '' for the only one; provider: the one that counts, '' while the user has to choose; chosen: what
    //                 the user has said, for the next time
    // pushed, notes; head: the last commit then; onServer: what the branch is called on the server, which can be another name
    function pullDraft(repository, branch) {
        const drafts = state.pullDrafts = state.pullDrafts || new Map();
        const key = JSON.stringify([state.workspaceId, repository, branch]);
        if (!drafts.has(key)) {
            drafts.set(key, { key, repository, branch, base: '', job: null, trouble: null, text: null, written: null, links: {}, provider: '', pushed: true, head: '', onServer: '', notes: [], chosen: '' });
        }
        return drafts.get(key);
    }

    const pullIsOwn = ({ text, written }) => !!text && (text.title !== written.title || text.body !== written.body);
    const pullIsHere = ({ repository, branch }) => state.gitRepository === repository && state.gitBranch === branch;

    // Why there can be no pull request at the moment, '' when there can.
    function pullReason() {
        return aiState('pull-request').reason || (!state.gitBranch ? errorText(aiError('ai_no_branch', 409)) : !state.gitLog.length ? tr('codeStudio.pullNoCommit', 'This branch has no commit yet.') : '');
    }

    registerStudioCommands('ai', [
        ['ai-pull-request', () => tr('codeStudio.pullCommand', 'Prepare a pull request'), {
            icon: 'pull-request', writes: true, why: gitWhy(() => pullReason()), when: () => state.gitIsRepo === true && !pullReason(), run: () => preparePullRequest()
        }]
    ]);

    function preparePullRequest({ base = '' } = {}) {
        if (auraIsMissing('pull-request') || pullReason()) return;
        const draft = pullDraft(state.gitRepository, state.gitBranch);
        openPullRequest(draft);
        if (!draft.job && (!draft.text || base)) writePullRequest(draft, base);
    }

    const upstreamBranch = ({ upstream = '', remotes = [] } = {}) => {
        const remote = remotes.find(name => upstream.startsWith(name + '/'));
        return remote ? upstream.slice(remote.length + 1) : '';
    };

    const openPullRequest = draft => openEditorKind('pull-request', { key: draft.key, repository: draft.repository, branch: draft.branch });

    function pullChanged(draft) {
        state.openTabs.forEach(tab => { if (tab.kind === 'pull-request' && tab.key === draft.key && tab.redraw) tab.redraw(); });
        drawPullRequestSection(shellPart('[data-git-pull-request]'));
    }

    // Aura reads the branch that is checked out. Another one than that of the draft would give it a text about other work.
    async function writePullRequest(draft, base = draft.base) {
        const target = state;
        if (draft.job || auraIsMissing('pull-request')) return;
        if (state.gitRepository === draft.repository && state.gitBranch !== draft.branch) {
            showNotice({ text: pullOtherBranch(draft), tone: 'warning' });
            return;
        }
        const before = draft.text;
        const place = placeOf(target, state.gitRepository === draft.repository ? ['repository', 'branch'] : []);
        if (pullIsOwn(draft) && !await confirmValue(tr('codeStudio.pullReplace', 'Aura writes title and text anew. What you have changed is replaced.'), { confirmLabel: tr('codeStudio.pullAgain', 'Write anew'), confirmIcon: 'spark', danger: false })) return;
        // In another repository the draft keeps its own, and the answer names the branch that was read.
        const moved = PLACE.movedOn(place, placeNow(target));
        if (moved === 'branch') runWithInstance(target, () => showNotice({ text: pullOtherBranch(draft), tone: 'warning' }));
        if ((moved && moved !== 'repository') || draft.job) return;
        const inside = fn => { if (isLiveInstance(target)) runWithInstance(target, fn); };
        // The answer names the branch as the server of the project does. That is no sign that Aura has read another one, but
        // somebody who has switched meanwhile is.
        const names = [draft.branch];
        let switched = false;
        const look = () => { switched = switched || (state.gitRepository === draft.repository && state.gitBranch !== draft.branch); };
        let off = () => {};
        const fail = err => inside(() => { draft.trouble = aiErrorInfo(err, 'pull-request').silent ? null : aiTrouble(err, () => pullChanged(draft)); });
        inside(() => {
            draft.trouble = null;
            draft.wanted = base;
            names.push(upstreamBranch(state.gitReview.tracking || undefined));
            off = on('git-status', look);
            draft.job = askAboutGit('pull-request', base ? { base } : {}, {
                label: tr('codeStudio.pullWork', 'Pull request for {{branch}}', { branch: draft.branch }), repository: draft.repository, draw: () => pullChanged(draft), show: () => openPullRequest(draft)
            });
            pullChanged(draft);
        });
        try {
            const answer = await draft.job.answer;
            // It may have happened in a terminal, so Git is asked once more.
            if (!switched && !names.includes(answer.head) && isLiveInstance(target)) await runAsyncStep(target, () => refreshGitStatus());
            if (switched && !names.includes(answer.head)) throw Object.assign(new Error('branch'), { code: 'pull_other_branch' });
            inside(() => {
                takePullRequest(draft, answer);
                if (before && pullIsOwn({ text: before, written: draft.written })) offerOldPullText(draft, before);
            });
        } catch (err) {
            if (err.code === 'pull_other_branch') inside(() => { draft.trouble = { error: err, until: 0 }; });
            else fail(err);
        }
        off();
        draft.job = null;
        inside(() => pullChanged(draft));
    }

    function takePullRequest(draft, answer) {
        const { texts: [title, body], notes } = aiProposal(answer, ['title', 'body']);
        const text = { title: title.replace(/\s+/g, ' '), body };
        const links = answer.compare_url ? { [answer.provider || '']: answer.compare_url } : answer.compare_urls || {};
        const known = Object.keys(links);
        Object.assign(draft, {
            text, written: { ...text }, base: String(answer.base || ''), links, pushed: answer.pushed !== false, head: pullIsHere(draft) ? gitHead() : '', onServer: String(answer.head || ''), notes,
            provider: known.length === 1 ? known[0] : known.includes(draft.chosen) ? draft.chosen : ''
        });
    }

    function offerOldPullText(draft, before) {
        showNotice({
            text: tr('codeStudio.pullReplaced', 'Aura has written title and text anew'), actions: [{
                id: 'pull-back', label: tr('codeStudio.undo', 'Undo'), icon: 'undo', run() {
                    if (draft.job || pullIsOwn(draft)) {
                        const why = draft.job ? tr('codeStudio.pullWritesAgain', 'Aura is writing title and text once more.') : tr('codeStudio.pullTypedSince', 'You have changed the new text since.');
                        showNotice({ text: tr('codeStudio.nothingChanged', 'Nothing was changed'), detail: why, tone: 'warning' });
                        return;
                    }
                    draft.text = before;
                    pullChanged(draft);
                }
            }]
        });
    }

    const pullOtherBranch = ({ branch }) => tr('codeStudio.pullOtherBranch', 'Another branch is checked out now. Switch back to {{branch}} for this.', { branch });

    /* ---- In the Git view ---- */

    // The last section of the Git view, below the stashes. It is hidden while there is nothing to prepare.
    function buildPullRequestSection(host) {
        const { element, body } = gitSection(host, 'pull', tr('codeStudio.pullTitle', 'Pull request'), []);
        element.querySelector('.cs-count').remove();
        element.hidden = true;
        const button = studioButton('cs-btn', () => { if (!auraIsMissing('pull-request')) preparePullRequest(); });
        button.dataset.pullPrepare = '';
        button.append(document.createElement('span'));
        const place = document.createElement('div');
        place.className = 'cs-git-pull';
        place.dataset.gitPullRequest = '';
        place.append(button);
        body.append(place);
    }

    // Called each time the view draws.
    function drawPullRequestSection(place) {
        if (!place) return;
        const draft = state.gitBranch ? pullDraft(state.gitRepository, state.gitBranch) : null;
        const { tracking } = state.gitReview;
        const remotes = tracking && tracking.remotes || [];
        const wanted = !!draft && (!!draft.text || !!draft.job || !!draft.trouble || (state.gitLog.length > 0 && remotes.length > 0 && !TRUNKS.includes(state.gitBranch)));
        place.closest('[data-git-section]').hidden = !wanted;
        if (!wanted) return;
        const button = place.firstElementChild;
        const reason = pullReason();
        const label = draft.job ? tr('codeStudio.aiReading', 'Aura is reading…') : draft.text ? tr('codeStudio.pullOpen', 'Open the draft') : tr('codeStudio.pullPrepare', 'Prepare from this branch');
        setText(button.firstChild, label);
        setAttribute(button, 'aria-disabled', reason && !draft.text ? 'true' : null);
        setAttribute(button, 'title', reason && !draft.text ? reason : null);
    }

    /* ---- The tab ---- */

    registerEditorKind('pull-request', {
        title: tab => tr('codeStudio.pullTab', 'Pull request: {{branch}}', { branch: tab.branch || '' }),
        icon: () => 'pull-request',
        mount: mountPullRequest
    });

    function mountPullRequest(host, tab) {
        const draft = pullDraft(tab.repository || '', tab.branch || '');
        host.innerHTML = `<div class="cs-pull cs-scroll" tabindex="-1"><div class="cs-pull-page">
                <header><h2>${esc(tr('codeStudio.pullTitle', 'Pull request'))}</h2>
                    <p class="cs-pull-way"><span class="cs-pull-branch"></span><span aria-hidden="true">→</span><button type="button" class="cs-btn is-small" data-pull-base aria-haspopup="menu"><span></span>${csIcon('chevron-down', 12)}</button></p>
                    <button type="button" class="cs-btn is-small cs-pull-again" data-pull-again>${csIcon('spark', 14)}<span>${esc(tr('codeStudio.pullAgain', 'Write anew'))}</span></button></header>
                <div data-pull-wait hidden></div>
                <div class="cs-empty" data-pull-empty hidden></div>
                <form data-pull-form hidden>
                    <label><span>${esc(tr('codeStudio.pullSubject', 'Title'))}</span><input class="cs-field" name="title" maxlength="300" spellcheck="true" autocomplete="off"></label>
                    <label><span>${esc(tr('codeStudio.pullBody', 'Text'))}</span><textarea class="cs-field" name="body" rows="8" spellcheck="true"></textarea></label>
                    <div class="cs-pull-notes" data-pull-notes hidden></div>
                    <div class="cs-pull-push" data-pull-push hidden>${csIcon('info', 15)}<span></span><button type="button" class="cs-btn is-small" data-pull-upload>${csIcon('push', 14)}<span>${esc(tr('codeStudio.pullUpload', 'Push now'))}</span></button></div>
                    <div class="cs-pull-host" data-pull-host hidden><span aria-hidden="true">${esc(tr('codeStudio.pullWhich', 'What does this server run?'))}</span><span class="cs-seg" role="group" aria-label="${esc(tr('codeStudio.pullWhich', 'What does this server run?'))}">${Object.entries(HOST_NAMES).map(([id, name]) =>
                        `<button type="button" data-pull-provider="${id}">${name}</button>`).join('')}</span></div>
                    <div class="cs-pull-actions"><button type="button" class="cs-btn is-primary" data-pull-go>${csIcon('external', 14)}<span></span></button><button type="button" class="cs-btn" data-pull-copy>${csIcon('copy', 14)}<span>${esc(tr('codeStudio.pullCopy', 'Copy the text'))}</span></button></div>
                    <p class="cs-pull-hint" data-pull-hint></p>
                </form>
            </div></div>`;
        const part = name => host.querySelector(`[data-pull-${name}]`);
        const form = part('form');
        const { title, body } = form.elements;
        const grow = growingField(body, 560);
        const page = host.querySelector('.cs-pull');
        const press = (name, run) => part(name).addEventListener('click', bind(event => {
            if (event.currentTarget.getAttribute('aria-disabled') !== 'true') run(event.currentTarget);
        }));
        const write = bind(() => {
            draft.text = { title: title.value, body: body.value };
            grow();
        });
        form.addEventListener('submit', event => event.preventDefault());
        title.addEventListener('input', write);
        title.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
        body.addEventListener('input', write);
        press('base', button => chooseGitBase(button, draft.repository, draft.base, base => { if (base !== draft.base) writePullRequest(draft, base); }));
        press('again', () => writePullRequest(draft));
        press('upload', () => uploadPullBranch(draft));
        press('copy', () => copyTextToClipboard(draft.text.body));
        press('go', () => openPullPage(draft));
        host.querySelectorAll('[data-pull-provider]').forEach(button => button.addEventListener('click', bind(() => {
            draft.provider = draft.chosen = button.dataset.pullProvider;
            pullChanged(draft);
        })));
        const redraw = bind(() => {
            const had = page.contains(document.activeElement);
            drawPullRequest(host, draft, part);
            grow();
            if (had && !page.contains(document.activeElement)) page.focus({ preventScroll: true });
        });
        tab.redraw = redraw;
        redraw();
        const off = on('git-status', redraw);
        const again = on('ai', ({ kind }) => { if (kind === 'state') redraw(); });
        return {
            focus: () => (form.hidden ? page.querySelector('button:not([hidden])') || page : title).focus({ preventScroll: true }),
            dispose() {
                off();
                again();
                if (tab.redraw === redraw) tab.redraw = null;
            }
        };
    }

    function drawPullRequest(host, draft, part) {
        const { job, trouble, text, base } = draft;
        const reason = aiState('pull-request').reason;
        const form = part('form');
        const wait = part('wait');
        setText(host.querySelector('.cs-pull-branch'), draft.branch);
        host.querySelector('.cs-pull-way').hidden = !base;
        setText(part('base').firstElementChild, base);
        setAttribute(part('base'), 'aria-label', tr('codeStudio.pullBase', 'Goes into: {{base}}', { base }));
        [part('base'), part('again')].forEach(button => {
            setAttribute(button, 'aria-disabled', job || reason ? 'true' : null);
            setAttribute(button, 'title', reason || null);
        });
        part('again').hidden = !text;
        wait.hidden = !job && !trouble;
        if (job) drawAIWait(wait, job);
        else if (trouble && trouble.error.code === 'pull_other_branch') drawPullStray(wait, draft);
        else if (trouble) {
            drawAITrouble(wait, trouble, 'pull-request', {
                'again': () => writePullRequest(draft, draft.wanted), 'choose-base': button => chooseGitBase(button, draft.repository, base, name => writePullRequest(draft, name))
            }, () => {
                draft.trouble = null;
                pullChanged(draft);
            });
        } else wait.replaceChildren();
        drawPullEmpty(part('empty'), draft, reason);
        form.hidden = !text;
        if (!text) return;
        const { title, body } = form.elements;
        if (title.value !== text.title) title.value = text.title;
        if (body.value !== text.body) body.value = text.body;
        // What is typed now would be gone with the answer.
        title.readOnly = body.readOnly = !!job;
        const moved = draft.head && pullIsHere(draft) && draft.head !== gitHead() ? tr('codeStudio.pullMoved', 'The branch has got new commits since then. The text does not know them.') : '';
        const notes = [...draft.notes, moved].filter(Boolean);
        part('notes').hidden = !notes.length;
        syncChildren(part('notes'), notes.map(words => ({ key: words, words })), () => document.createElement('p'), (element, { words }) => setText(element, words));
        const pushed = pullIsPushed(draft);
        const several = Object.keys(draft.links).length > 1;
        const target = REVIEW_MODEL.comparePage(draft.links[draft.provider], draft.provider, text.title);
        part('push').hidden = pushed;
        setText(part('push').querySelector('span'), tr('codeStudio.pullNotPushed', 'The branch is not on the server yet.'));
        const upload = part('upload');
        const blocked = !pullIsHere(draft) ? pullOtherBranch(draft) : gitPushReason() || gitBlockedReason();
        setAttribute(upload, 'aria-disabled', blocked ? 'true' : null);
        setAttribute(upload, 'title', blocked || null);
        part('host').hidden = !several;
        host.querySelectorAll('[data-pull-provider]').forEach(button => {
            button.hidden = !draft.links[button.dataset.pullProvider];
            setAttribute(button, 'aria-pressed', String(button.dataset.pullProvider === draft.provider));
        });
        const go = part('go');
        const why = !pushed ? tr('codeStudio.pullPushFirst', 'Push the branch first. Without it the page has nothing to show.') : several && !draft.provider ? tr('codeStudio.pullWhichFirst', 'Choose first what the server runs.') : '';
        go.hidden = !target && !several;
        setText(go.lastElementChild, target ? tr('codeStudio.pullGo', 'Copy the text and open {{host}}', { host: target.host }) : tr('codeStudio.pullGoAny', 'Copy the text and open the page'));
        setAttribute(go, 'aria-disabled', why ? 'true' : null);
        setAttribute(go, 'title', why || (target ? target.url : null));
        setText(part('hint'), go.hidden ? tr('codeStudio.pullNoHost', 'This repository has no address on the Internet, so there is no page to open.')
            : tr('codeStudio.pullHint', 'The page opens with the title. Paste the text there and look at it once more: only you create the pull request.'));
    }

    // The branch was changed while Aura was reading, so what she wrote is about another one.
    function drawPullStray(place, draft) {
        const here = pullIsHere(draft);
        const row = document.createElement('div');
        row.className = 'cs-ai-trouble';
        row.innerHTML = `${csIcon('warning', 15)}<span role="status"></span>`;
        setText(row.lastElementChild, here ? tr('codeStudio.pullSwitched', 'Another branch was checked out while Aura was reading, so her text was about that one.') : pullOtherBranch(draft));
        const again = studioButton('cs-btn is-small', () => { if (pullIsHere(draft)) writePullRequest(draft, draft.wanted); });
        again.dataset.aiWay = 'again';
        again.textContent = tr('codeStudio.tryAgain', 'Try again');
        setAttribute(again, 'aria-disabled', here ? null : 'true');
        setAttribute(again, 'title', here ? null : pullOtherBranch(draft));
        row.append(again);
        place.replaceChildren(row);
    }

    function drawPullEmpty(empty, draft, reason) {
        const why = draft.text ? '' : draft.job ? 'reading' : draft.trouble ? 'trouble' : `start ${reason}`;
        empty.hidden = !why;
        if (empty.dataset.shown === why) return;
        empty.dataset.shown = why;
        if (!why) empty.replaceChildren();
        else if (why === 'reading') empty.innerHTML = emptyPageParts('pull-request', tr('codeStudio.pullReading', 'Aura is reading your branch'), tr('codeStudio.pullReadingHint', 'Title and text stand here in a moment. You can change both.'));
        else {
            empty.innerHTML = emptyPageParts('pull-request', tr('codeStudio.pullStart', 'Title and text for a pull request'), (why !== 'trouble' && reason) || tr('codeStudio.pullStartHint', 'Aura reads what this branch changes and writes both. Nothing is sent to the server of the project.'), why === 'trouble' ? '' : ' ');
            if (why === 'trouble') return; // The way out stands above.
            const start = studioButton('cs-btn is-ai', () => { if (!auraIsMissing('pull-request')) writePullRequest(draft); });
            start.innerHTML = `${csIcon('spark', 14)}<span>${esc(tr('codeStudio.pullWrite', 'Let Aura write'))}</span>`;
            setAttribute(start, 'aria-disabled', reason ? 'true' : null);
            empty.querySelector('.cs-empty-actions').replaceChildren(start);
        }
    }

    /* ---- On the way to the page ---- */

    // It may have been pushed by any other way since the draft was written.
    function pullIsPushed(draft) {
        if (draft.pushed || !pullIsHere(draft)) return draft.pushed;
        const { tracking } = state.gitReview;
        const plan = gitSyncPlan();
        return !!tracking && plan.kind === 'sync' && !plan.ahead && [draft.branch, draft.onServer].includes(upstreamBranch(tracking));
    }

    // The push of the Git view, which asks itself where to.
    async function uploadPullBranch(draft) {
        const target = state;
        if (!pullIsHere(draft) || !await synchronizeGit({ only: 'push' })) return;
        draft.pushed = true;
        if (isLiveInstance(target)) runWithInstance(target, () => pullChanged(draft));
    }

    // The page opens in the moment of the click. A browser that has to wait for the clipboard first may take it for an
    // advertisement and open nothing.
    async function openPullPage(draft) {
        const target = state;
        const page = REVIEW_MODEL.comparePage(draft.links[draft.provider], draft.provider, draft.text.title);
        if (!page) return;
        const copying = writeClipboardText(draft.text.body, document.activeElement);
        window.open(page.url, '_blank', 'noopener,noreferrer');
        const copied = await copying;
        if (isLiveInstance(target)) runWithInstance(target, () => flashStatus(copied ? tr('codeStudio.pullCopied', 'The text is in the clipboard. Paste it on the page.') : tr('codeStudio.copyFailed', 'The browser does not allow copying here'), 8000));
    }

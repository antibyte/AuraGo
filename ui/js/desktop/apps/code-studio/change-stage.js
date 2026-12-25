    // Single changes on their way into the next commit, out of it, and back to the old lines.
    //
    //   stageChange(tab, change, on)          on: into the index, else the lines of HEAD go there again
    //   discardChange(tab, view, change)      the old lines come back into the editor, as one step of undo; the disk stays as it is
    //
    // The text of the index is put together here (composeStage() in change-model.js) and handed over with the blob it was made
    // from: when something else has written the index in between, the server refuses it.

    // Why the button is there but cannot be used; '' when it can.
    function changeStageReason(tab) {
        const base = tab.gitBase;
        if (base && base.unlisted) return tr('codeStudio.changeUnlisted', 'Git no longer tracks this file. Stage the whole file first.');
        return '';
    }

    // Who stages change after change is faster than Git: the next one waits until the last one is through.
    async function whenGitIsFree(target, review) {
        for (let tries = 0; tries < 300 && gitOwnerLive(target, review); tries += 1) {
            if (!review.busy && !review.syncing && !review.moving) return true;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        return false;
    }

    async function stageChange(tab, change, on) {
        const target = state;
        const lasting = gitLastingReason();
        const reason = lasting || changeStageReason(tab);
        if (reason) {
            showNotice({ tone: 'warning', text: reason });
            return false;
        }
        const review = target.gitReview;
        const here = sameWorkspace(target);
        const { repository } = tab.gitBase;
        const same = sameChange(tab, change);
        if (tab.modified && !await saveTab(target, tab)) return false;
        if (!here() || !await whenGitIsFree(target, review)) return false;
        if (!target.openTabs.includes(tab)) return false;
        return runWithInstance(target, () => {
            const now = tab.gitBase.repository === repository ? tabChanges(tab).find(same) : null;
            if (!now) {
                showNotice({ tone: 'warning', text: tr('codeStudio.changeMoved', 'The lines have changed in the meantime. Look at the change again.') });
                return false;
            }
            return now.state === (on ? 'staged' : 'open') || sendStagedChange(tab, now, on);
        });
    }

    // Knows a change again after a save, after another one was staged and after edits elsewhere: the lines of HEAD do not move.
    function sameChange(tab, change) {
        const lines = docLines(tabDoc(tab), change.b0, change.b1).join('\n');
        return item => item.a0 === change.a0 && item.a1 === change.a1 && item.b1 - item.b0 === change.b1 - change.b0 && docLines(tabDoc(tab), item.b0, item.b1).join('\n') === lines;
    }

    async function sendStagedChange(tab, change, on) {
        const target = state;
        const base = tab.gitBase;
        const text = on
            ? CHANGES.composeStage({ indexRaw: base.index.raw, bufferText: tab.content, change, fallback: CHANGES.commonEnd(CHANGES.splitRaw(base.head.raw)) || tab.eol })
            : CHANGES.composeUnstage({ indexRaw: base.index.raw, headRaw: base.head.raw, change });
        // The first lines of an empty file, and the last ones that leave a new file: Git knows better which line ends it wants
        // and that the file is not in the index any more.
        const whole = on ? !base.index.raw.includes('\n') && tabChanges(tab).length === 1 : base.head.missing;
        const same = sameChange(tab, change);
        const { done, refused } = await sendIndexText({ repository: base.repository, file: base.file, blob: base.index.blob, text, whole, on });
        if (refused && refused !== 'git_filtered_file' && isLiveInstance(target)) runWithInstance(target, () => tellIndexMoved(tab, same, on));
        return done && !refused;
    }

    // Hands over the text that the index gets, made from the one with this blob; whole leaves it to Git. Everybody who shows
    // the index learns the new text at once, the look at Git that follows says the same. Answers { done, refused, blob }:
    // refused is the reason of the server when somebody else has written the index, or when the file can only go as a whole.
    async function sendIndexText({ repository, file, blob, text, whole, on }) {
        const target = state;
        const ask = requestsOf(target);
        const label = on ? tr('codeStudio.gitStaging', 'Staging') : tr('codeStudio.gitUnstaging', 'Unstaging');
        let refused = null;
        let answer = null;
        const done = await gitMutation(label, async () => {
            try {
                if (whole) await ask(() => (on ? apiClient.gitStage([file], repository) : apiClient.gitUnstage([file], repository)));
                else answer = await ask(() => apiClient.gitStageContent(file, blob, text, repository));
            } catch (err) {
                // These have their own answer.
                if (!['git_diff_changed', 'git_file_conflicted', 'git_filtered_file'].includes(GIT_MODEL.errorCode(err))) throw err;
                refused = GIT_MODEL.errorCode(err);
            }
        }, () => { if (answer) takeIndexText({ repository, file, blob, next: answer.blob, text }); });
        if (!isLiveInstance(target)) return { done: false, refused: null };
        if (refused === 'git_filtered_file') runWithInstance(target, () => offerWholeFile(repository, file));
        // A repository that is not the shown one is not read again by gitMutation().
        if (done && !refused && repository !== target.gitRepository) runWithInstance(target, () => {
            target.openTabs.forEach(tab => {
                if (!tab.gitBase || tab.gitBase.repository !== repository || tab.gitBase.file !== file) return;
                tab.gitBaseRead = null;
                loadGitBase(tab);
            });
        });
        return { done, refused, blob: answer ? answer.blob : '' };
    }

    function takeIndexText({ repository, file, blob, next, text }) {
        state.openTabs.forEach(tab => {
            const base = tab.gitBase;
            if (!base || base.repository !== repository || base.file !== file || !base.index || base.index.blob !== blob) return;
            tab.gitBaseRead = null; // What is on its way may still have the index of before.
            takeGitBase(tab, { ...base, index: next === base.head.blob ? base.head : gitBaseSide({ content: text, blob: next }) });
        });
        diffsTakeIndex({ repository, file, blob, next, text });
    }

    async function tellIndexMoved(tab, same, on) {
        const target = state;
        tab.gitBaseRead = null;
        await loadGitBase(tab);
        if (!isLiveInstance(target) || !target.openTabs.includes(tab)) return;
        runWithInstance(target, () => sayIndexMoved(tab, same, on));
    }

    function sayIndexMoved(tab, same, on) {
        const now = tabChanges(tab).find(same);
        if (now && now.state === (on ? 'staged' : 'open')) return; // It has done just that.
        showNotice({ tone: 'warning', text: tr('codeStudio.changeIndexMoved', 'Something else has staged this file in the meantime. The marks show it now, try again.') });
    }

    // Git changes such a file on its way into the index (Git LFS, another encoding): a part of it cannot be put together here.
    function offerWholeFile(repository, file) {
        const { name } = GIT_MODEL.splitPath(file);
        showNotice({
            tone: 'warning', text: tr('codeStudio.changeWholeOnly', 'Git converts {{name}} when it is staged. Only the whole file can be staged.', { name }),
            actions: [{ id: 'whole', label: tr('codeStudio.changeStageFile', 'Stage the whole file'), run: () => gitMutation(tr('codeStudio.gitStaging', 'Staging'), () => apiClient.gitStage([file], repository)) }]
        });
    }

    function discardChange(tab, view, change) {
        const base = tab.gitBase;
        if (!canWrite() || !base || base.state !== 'ready' || change.base !== 'head') return false;
        const doc = tabDoc(tab);
        let lines = docLines(base.head.doc, change.a0, change.a1);
        // In a text with several kinds of line ends "\r" is a part of the line.
        if (tab.mixed && base.head.raw.includes('\r\n')) {
            const { texts, ends } = CHANGES.splitRaw(base.head.raw);
            lines = texts.slice(change.a0, change.a1).map((text, index) => text + (ends[change.a0 + index] === '\r\n' ? '\r' : ''));
        }
        const open = state.changePeek && state.changePeek.tab === tab;
        if (open) closeChangePeek();
        if (!applyTabChanges(tab, CHANGES.replaceLines(doc, change.b0, change.b1, lines), 'input.discard')) return false;
        showTabChanges(tab);
        flashStatus(tr('codeStudio.changeDiscarded', 'The old lines are back. {{keys}} undoes it.', { keys: shortcutText('Ctrl+Z') }), 5000);
        if (view) view.focus();
        return true;
    }

    // The menu of a bar, with the right button.
    function openChangeMenu(tab, view, line, event) {
        const change = changeAt(tab, line);
        if (!change) return null;
        const reason = gitLastingReason() || changeStageReason(tab);
        const locked = canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        const old = change.base === 'head' ? [tab.gitBase.head.doc, change.a0, change.a1] : [tab.gitBase.index.doc, change.i0, change.i1];
        return openMenu(event, [
            { label: tr('codeStudio.changeShow', 'Show the old lines'), icon: 'diff', run: () => openChangePeek(tab, view, change) },
            { type: 'separator' },
            change.base === 'head' && change.state !== 'staged' && { label: tr('codeStudio.changeStage', 'Stage this change'), icon: 'stage', disabled: !!reason, reason, run: () => stageChange(tab, change, true) },
            change.state !== 'open' && { label: tr('codeStudio.changeUnstage', 'Unstage this change'), icon: 'unstage', disabled: !!reason, reason, run: () => stageChange(tab, change, false) },
            change.base === 'head' && { label: tr('codeStudio.changeDiscardThis', 'Discard this change'), icon: 'discard', disabled: !!locked, reason: locked, run: () => discardChange(tab, view, change) },
            { type: 'separator' },
            old[2] > old[1] && { label: tr('codeStudio.changeCopyOld', 'Copy the old lines'), icon: 'copy', run: () => copyTextToClipboard(docLines(...old).join('\n') + '\n') }
        ].filter(Boolean), { label: tr('codeStudio.changeMenu', 'This change') });
    }

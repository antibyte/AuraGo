    // What can be done with a change in a comparison (stage, unstage, bring back the old lines), with the whole file, and the way
    // to the next change and the next file. The text of the index is made and handed over in change-stage.js.

    const DIFF_ACTS = {
        stage: { icon: 'stage', title: () => tr('codeStudio.changeStage', 'Stage this change') },
        unstage: { icon: 'unstage', title: () => tr('codeStudio.changeUnstage', 'Unstage this change') },
        revert: { icon: 'discard', title: () => tr('codeStudio.diffRevert', 'Bring back the old lines') }
    };

    // A file that has come or gone is one change: all of it.
    function diffActTitle(diff, id) {
        if (!diff.single) return DIFF_ACTS[id].title();
        if (id === 'revert') return diff.left.missing ? tr('codeStudio.gitDeleteNew', 'Delete new file') : tr('codeStudio.gitDiscardOne', 'Discard changes');
        return id === 'stage' ? tr('codeStudio.diffStageFile', 'Stage the file') : tr('codeStudio.diffUnstageFile', 'Unstage the file');
    }

    // The comparison in front, null when another tab is.
    function activeDiff() {
        const tab = activeTab();
        return tab && tab.kind === 'diff' ? tab.diff || null : null;
    }

    /* ---- What is possible ---- */

    // Why an action cannot be used now, '' when it can, null when it has no place here.
    function diffActReason(diff, id) {
        const { kind, left, right, live } = diff;
        const offers = DIFF.pairOffers(kind, !!live);
        if (!left || !right || !offers[id]) return null;
        if (!canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        // A new or a deleted file goes as a whole. Outside of Git that is nothing to undo in a comparison.
        if (left.missing !== right.missing && kind !== 'unstaged' && kind !== 'staged') return null;
        if (id === 'revert') {
            if (left.missing !== right.missing && diff.tab.left.repository !== state.gitRepository) return tr('codeStudio.diffOtherRepository', 'Choose this repository in the source control first');
            return '';
        }
        return gitLastingReason();
    }

    function diffActs(diff) {
        const acts = Object.entries(DIFF_ACTS).map(([id, { icon }]) => {
            const title = diffActTitle(diff, id);
            const reason = diffActReason(diff, id);
            return reason === null ? null : { id, icon, title: reason ? `${title}\n${reason}` : title, reason };
        }).filter(Boolean);
        diff.actsDrawn = JSON.stringify(acts);
        return acts.length ? acts : null;
    }

    // Git is not up to date, or the desktop became read-only: the buttons say so.
    function refreshDiffActs(diff) {
        if (!diff.surface) {
            if (!diff.patch && diff.toldWith !== undefined && diff.toldWith !== gitLastingReason()) diff.show();
            return;
        }
        const before = diff.actsDrawn;
        const acts = diffActs(diff);
        if (diff.actsDrawn !== before) diff.surface.set({ acts });
    }

    function runDiffAct(diff, id, key, button) {
        const change = diff.surface.changeOf(key);
        if (!change) {
            showNotice({ tone: 'warning', text: tr('codeStudio.changeMoved', 'The lines have changed in the meantime. Look at the change again.') });
            return false;
        }
        if (id === 'menu') return openMenu(button, diffChangeMenu(diff, change), { label: button.title });
        return doInDiff(diff, id, change);
    }

    // The same in words: for a finger, and with the right button.
    function diffChangeMenu(diff, change) {
        const { a } = diff.surface.compared;
        const [doc, from, to] = diff.right.missing ? [diff.surface.compared.b, change.b0, change.b1] : [a, change.a0, change.a1];
        return [
            ...(diffActs(diff) || []).map(({ id, icon, reason }) => ({ label: diffActTitle(diff, id), icon, disabled: !!reason, reason, run: () => { if (diff.surface) doInDiff(diff, id, diff.surface.changeOf(change.key) || change); } })),
            to > from && { type: 'separator' },
            to > from && { label: tr('codeStudio.changeCopyOld', 'Copy the old lines'), icon: 'copy', run: () => copyTextToClipboard(docLines(doc, from, to).join('\n') + '\n') }
        ].filter(Boolean);
    }

    // The right button on the text: what can be done with the change under it, and with what is marked.
    function showDiffTextMenu(diff, event) {
        const { surface } = diff;
        const place = surface && surface.placeAt(event);
        if (!place) return;
        event.preventDefault();
        const { change, view, line } = place;
        const marked = view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);
        const items = change ? diffChangeMenu(diff, change) : [];
        const file = (diff.live || diff.tab.commitHash || diff.kind === 'staged') && !diff.right.missing;
        const rest = [
            marked && { label: tr('desktop.copy', 'Copy'), icon: 'copy', shortcut: shortcutText('Ctrl+C'), run: () => copyTextToClipboard(marked) },
            file && { label: diff.live ? tr('codeStudio.diffOpenHere', 'Open the file here') : tr('codeStudio.gitOpenFile', 'Open file'), icon: 'file', run: () => openDiffFile(diff, line) },
            { label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', run: () => copyTextToClipboard(diff.tab.path) }
        ].filter(Boolean);
        openMenu(event, [...items, ...(items.length ? [{ type: 'separator' }] : []), ...rest], { label: change ? diffChangeText(diff, change) : baseName(diff.tab.path) });
    }

    // For the commands: with the change the caret stands in.
    function diffCan(id) {
        const diff = activeDiff();
        return !!diff && !!diff.surface && diffActReason(diff, id) === '' && diff.surface.changeAt() >= 0;
    }

    function diffWhy(id) {
        const diff = activeDiff();
        if (!diff) return '';
        const reason = diff.left ? diffActReason(diff, id) : null;
        if (reason === null) return { stage: tr('codeStudio.diffNoStage', 'This comparison has nothing to stage'), unstage: tr('codeStudio.diffNoUnstage', 'This comparison has nothing to unstage'), revert: tr('codeStudio.diffNoRevert', 'This version cannot be changed') }[id];
        return reason || tr('codeStudio.changeNoneHere', 'The line of the caret has not changed');
    }

    function runInDiff(id) {
        const diff = activeDiff();
        const change = diff && diff.surface && diff.surface.changeHere();
        return !!change && doInDiff(diff, id, change);
    }

    function doInDiff(diff, id, change) {
        const reason = diffActReason(diff, id);
        if (reason === null) return false;
        if (reason) {
            showNotice({ tone: 'warning', text: reason });
            return false;
        }
        keepTab(diff.tab);
        if (diff.single) return diffWholeFile(diff, id);
        return id === 'revert' ? revertInDiff(diff, change) : stageInDiff(diff, change, id === 'stage');
    }

    /* ---- One change ---- */

    // The old lines come back into the text of the file, as one step of undo. Nothing is written to the disk.
    function revertInDiff(diff, change) {
        const { surface, left, live } = diff;
        let lines = docLines(surface.compared.a, change.a0, change.a1);
        // In a text with several kinds of line ends "\r" is a part of the line.
        if (live.tab.mixed && typeof left.raw === 'string' && left.raw.includes('\r\n')) {
            const { texts, ends } = CHANGES.splitRaw(left.raw);
            lines = texts.slice(change.a0, change.a1).map((text, index) => text + (ends[change.a0 + index] === '\r\n' ? '\r' : ''));
        }
        if (!live.change(CHANGES.replaceLines(tabDoc(live.tab), change.b0, change.b1, lines), 'input.discard')) return false;
        surface.changesNow();
        diff.hint({ text: tr('codeStudio.diffReverted', 'The old lines are back'), label: tr('codeStudio.undo', 'Undo'), keys: shortcutText('Ctrl+Z'), run: () => live.undo() });
        return true;
    }

    // Knows a change again after a save and after other changes went their way: the lines of the old text do not move.
    function sameDiffChange({ surface }, change) {
        const textOf = item => docLines(surface.editors.b.state.doc, item.b0, item.b1).join('\n');
        const text = textOf(change);
        return item => item.a0 === change.a0 && item.a1 === change.a1 && textOf(item) === text;
    }

    async function stageInDiff(diff, change, on) {
        const target = state;
        const review = target.gitReview;
        const { tab, surface } = diff;
        const { repository } = tab.left;
        const file = gitFileIn(repository, tab.right.path);
        const same = sameDiffChange(diff, change);
        const still = () => tab.diff === diff && diff.surface === surface && gitOwnerLive(target, review);
        // Git takes what is saved. The line of the caret counts from before the save, which may tidy the text up.
        if (on && diff.live.tab.modified && !await saveTab(target, diff.live.tab)) return false;
        if (!still() || !await whenGitIsFree(target, review) || !still()) return false;
        return runWithInstance(target, async () => {
            const list = surface.changesNow();
            const now = list.find(same);
            if (!now) {
                showNotice({ tone: 'warning', text: tr('codeStudio.changeMoved', 'The lines have changed in the meantime. Look at the change again.') });
                return false;
            }
            const { left, right } = diff;
            const part = on ? { indexRaw: left.raw, bufferText: diff.live.tab.content, change: { i0: now.a0, i1: now.a1, b0: now.b0, b1: now.b1 }, fallback: diff.live.tab.eol }
                : { indexRaw: right.raw, headRaw: left.raw, change: { i0: now.b0, i1: now.b1, a0: now.a0, a1: now.a1 } };
            const text = on ? CHANGES.composeStage(part) : CHANGES.composeUnstage(part);
            const { blob } = on ? left : right;
            // The first lines of an empty file: Git knows better which line ends it wants.
            const whole = on && !left.raw.includes('\n') && list.length === 1;
            const sent = { repository, file, blob, text, whole, on };
            const { done, refused } = await sendIndexText(sent);
            if (!isLiveInstance(target)) return false;
            if (refused && refused !== 'git_filtered_file') runWithInstance(target, () => {
                showNotice({ tone: 'warning', text: tr('codeStudio.changeIndexMoved', 'Something else has staged this file in the meantime. The marks show it now, try again.') });
                if (tab.diff === diff) diff.load({ quiet: true });
            });
            if (done && !refused && tab.diff === diff) runWithInstance(target, () => goOnAfterStage(diff, now, on));
            return done && !refused;
        });
    }

    // Who goes through a file stages one change after the other: the caret stands in the next one then.
    function goOnAfterStage(diff, change, on) {
        const { surface } = diff;
        sayInStudio(on ? tr('codeStudio.diffStaged', 'Staged') : tr('codeStudio.diffUnstaged', 'No longer staged'));
        if (!surface) return;
        const list = surface.changesNow();
        const next = list.find(item => item.b0 >= change.b0) || list[list.length - 1];
        if (next) surface.goToChange(next, { focus: diff.page.contains(document.activeElement), y: 'nearest' });
    }

    // The index has another text: every comparison with it shows it at once, one behind the others when it is shown again.
    function diffsTakeIndex({ repository, file, blob, next, text }) {
        const path = GIT_MODEL.workspacePath(repository, file);
        const fresh = { text: DOC.plainText(text).text, raw: text, blob: next, missing: false };
        state.openTabs.filter(tab => tab.kind === 'diff').forEach(tab => {
            const texts = tab.diff || tab.diffKept;
            if (!texts || !texts.left || !texts.right) return;
            [['a', 'left'], ['b', 'right']].forEach(([side, name]) => {
                const [source, answer] = [tab[name], texts[name]];
                if (source.type !== 'git' || source.ref !== ':0' || source.path !== path || answer.blob !== blob) return;
                if (tab.diff) tab.diff.takeSide(side, fresh);
                else texts[name] = { ...answer, ...fresh, doc: null };
            });
        });
    }

    /* ---- The whole file ---- */

    function gitListOf(repository, list) {
        return repository === state.gitRepository ? gitShownChanges(list) : GIT_MODEL.changeGroups(gitChangesOf(repository))[list];
    }

    function gitEntryOf(tab, list) {
        const { repository } = tab.left || {};
        if (typeof repository !== 'string') return null;
        const file = gitFileIn(repository, tab.path);
        return gitListOf(repository, list).find(change => change.path === file) || null;
    }

    function gitListHas(tab, list) {
        return !!gitEntryOf(tab, list);
    }

    function diffWholeFile(diff, id) {
        const { tab, kind } = diff;
        const { repository } = tab.left;
        const change = gitEntryOf(tab, kind === 'staged' ? 'staged' : 'changes');
        const file = gitFileIn(repository, tab.path);
        if (id === 'revert') return change ? discardGitChanges([change]) : false;
        if (repository === state.gitRepository) return id === 'stage' ? stageGitPaths([file]) : unstageGitChanges([change || { path: file, index: '' }]);
        return sendIndexText({ repository, file, whole: true, on: id === 'stage' }).then(({ done }) => done);
    }

    // For the menu and for the pages without lines.
    function diffFileActions(diff) {
        const { tab, kind } = diff;
        if (!['unstaged', 'staged'].includes(kind) || !gitListHas(tab, kind === 'staged' ? 'staged' : 'changes')) return [];
        const reason = gitLastingReason();
        const entry = (id, icon, label) => ({ label, icon, disabled: !!reason, reason, run: () => diffWholeFile(diff, id) });
        const change = gitEntryOf(tab, kind === 'staged' ? 'staged' : 'changes');
        if (kind === 'staged') return [entry('unstage', 'unstage', tr('codeStudio.diffUnstageFile', 'Unstage the file'))];
        return [
            entry('stage', 'stage', tr('codeStudio.diffStageFile', 'Stage the file')),
            tab.left.repository === state.gitRepository && entry('revert', 'discard', GIT_MODEL.isUntracked(change) ? tr('codeStudio.gitDeleteNew', 'Delete new file') : tr('codeStudio.gitDiscardOne', 'Discard changes'))
        ].filter(Boolean);
    }

    /* ---- The way through the changes ---- */

    // The next file of the same list, commit or stash: { path, open(where) }, null at the end.
    function diffNeighbour(diff, step) {
        const { tab, kind } = diff;
        const { repository } = tab.left || {};
        const pick = (files, own) => {
            const at = files.findIndex(own);
            // The file has left the list (everything is staged): the one that took its place is the next one.
            if (at < 0) return tab.diffPlace === undefined ? null : files[step > 0 ? tab.diffPlace : tab.diffPlace - 1];
            tab.diffPlace = at;
            return files[at + step];
        };
        if (kind === 'unstaged' || kind === 'staged') {
            const list = kind === 'staged' ? 'staged' : 'changes';
            const file = gitFileIn(repository, tab.path);
            const next = pick(gitListOf(repository, list), change => change.path === file);
            return next ? { path: next.path, open: where => openGitDiff(next.path, kind === 'staged', { preview: true, repository, reveal: typeof where === 'string' ? where : 'first' }) } : null;
        }
        if (!tab.commitHash) return null;
        const known = repository === state.gitRepository || tab.repository === state.gitRepository ? state.gitReview.history.commits.get(tab.commitHash) : null;
        const commit = known && known.commit;
        if (!commit || !commit.files) return null;
        const next = pick(commit.files, file => file.path === tab.gitPath);
        return next ? { path: next.path, open: where => openGitCommitFile(commit, next, { preview: true, reveal: typeof where === 'string' ? where : 'first' }) } : null;
    }

    // At the last change the first key says where it goes on, the second one goes there.
    function stepInDiff(diff, step, { focus = true } = {}) {
        const { surface } = diff;
        const neighbour = () => diffNeighbour(diff, step);
        if (!surface) {
            const next = neighbour();
            if (next) next.open(step > 0 ? 'first' : 'last');
            return !!next;
        }
        const next = surface.changeAfter(step);
        if (next) {
            surface.goToChange(next, { focus });
            sayInStudio(diffChangeText(diff, next));
            return true;
        }
        const id = step > 0 ? 'next' : 'previous';
        const file = neighbour();
        const { list } = surface;
        if (!file && list.length < 2) {
            if (list.length) surface.goToChange(list[0], { focus });
            diff.hint({ id, text: list.length ? tr('codeStudio.diffOnlyChange', 'This is the only change') : tr('codeStudio.diffNoChange', 'There is no change') });
            return !!list.length;
        }
        const go = () => (file ? file.open(step > 0 ? 'first' : 'last') : surface.goToChange(list[step > 0 ? 0 : list.length - 1], { focus }));
        if (diff.hinted() === id) {
            go();
            return true;
        }
        const name = file ? baseName(file.path) : '';
        diff.hint({
            id, text: step > 0 ? (file ? tr('codeStudio.diffLastHere', 'That was the last change in this file') : tr('codeStudio.diffLast', 'That was the last change')) : file ? tr('codeStudio.diffFirstHere', 'That was the first change in this file') : tr('codeStudio.diffFirst', 'That was the first change'),
            label: file ? tr('codeStudio.diffNextFile', 'Go on with {{name}}', { name }) : step > 0 ? tr('codeStudio.diffToFirst', 'To the first one') : tr('codeStudio.diffToLast', 'To the last one'),
            keys: focus ? shortcutText(commandTable.get(step > 0 ? 'next-change' : 'previous-change').shortcut) : '', run: go
        });
        return true;
    }

    // For somebody who does not see the colours: which change it is and how much of what.
    function diffChangeText(diff, change) {
        const { surface } = diff;
        const list = surface.list;
        const [removed, added] = diff.right.missing ? [change.b1 - change.b0, 0] : [change.a1 - change.a0, change.b1 - change.b0];
        const parts = [
            tr('codeStudio.diffChangeAt', 'Change {{number}} of {{count}}, line {{line}}', { number: list.indexOf(change) + 1, count: list.length, line: change.b0 + 1 }),
            added ? countedText('codeStudio.diffAdded', ['1 line added', '1 line added', '{{count}} lines added'], added) : '',
            removed ? countedText('codeStudio.diffRemoved', ['1 line removed', '1 line removed', '{{count}} lines removed'], removed) : ''
        ];
        const can = (diffActs(diff) || []).filter(act => !act.reason).map(act => act.title);
        return [...parts, ...can].filter(Boolean).join('. ');
    }

    // Straight to the next file, for the menu and the keys.
    function openDiffNeighbour(step) {
        const diff = activeDiff();
        const next = diff && diffNeighbour(diff, step);
        if (next) next.open('first');
        return !!next;
    }

    function diffCommandReason(id) {
        const diff = activeDiff();
        if (!diff) return tr('codeStudio.diffNoneOpen', 'No comparison is open');
        if (id === 'next-changed-file' || id === 'previous-changed-file') return diffNeighbour(diff, id === 'next-changed-file' ? 1 : -1) ? '' : tr('codeStudio.diffNoOtherFile', 'There is no other changed file');
        return '';
    }

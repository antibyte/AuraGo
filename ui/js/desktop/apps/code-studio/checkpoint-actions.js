    // The state of the files before a turn of Aura: keeping it, going back to it, forgetting it. What the server knows about a
    // turn is kept once in every window, for the card (change-card.js), the timeline and the comparisons (checkpoint-source.js).
    //
    //   createCheckpoint()                      before a turn
    //   checkpointEntry(id)                     what the window knows about one, see newCheckpointEntry()
    //   watchCheckpoint(entry, draw)            reads it, asks again until the turn is compared, and follows the files on disk
    //   keepChanges(entry)                      forgets the state before: the files stay as they are
    //   resetChanges(entry, path = '')          asks, and brings all files or one of them back
    //   reviewChanges(entry, path = '')         opens the comparisons
    //
    // Nothing that somebody else than Aura has written goes away without a question that names the file: the server refuses the
    // reset until then. Text that is not saved stays in its tab in any case, because only files on disk are written.

    const CHECKPOINT_MODEL = window.CodeStudioCheckpointModel;
    const CHECKPOINT_AGAIN_MS = 400;     // files that change together are looked at once
    const CHECKPOINT_TABS_MOST = 12;     // so many comparisons open with one click
    const checkpointURL = (id, more = '') => '/api/code-studio/checkpoints/' + encodeURIComponent(id) + more;

    // Keeps how the files are now, before Aura begins: resolves with { id }. The server names it after the task when that begins.
    // Rejects when it fails; the task has not begun then, and the user decides whether it goes on without a way back.
    async function createCheckpoint() {
        const answer = await requestsOf()(() => api('/api/code-studio/checkpoints', { method: 'POST', body: '{}' }));
        if (!answer || !answer.id) throw aiError('checkpoint_unavailable', 503);
        return { id: String(answer.id) };
    }

    /* ---- What the window knows ---- */

    // checkpoint  what readCheckpoint() of the model says, null before the first answer
    // over        '' | 'kept' | 'gone' (the server has forgotten it) | 'nothing' (Aura has changed nothing)
    // busy        '' | 'keep' | 'reset'
    // trouble     null | { error, again, look }: what went wrong, and what a button "Try again" does. look: it was only a look at the
    //             server, so that the next one that works settles it. Without error some files could not be reset, see failed
    // failed      Map of path to the code of a file that could not be reset
    // draws       who shows it; looks, timer, look: asking the server
    function newCheckpointEntry(id) {
        return { id, checkpoint: null, over: '', busy: '', trouble: null, failed: new Map(), draws: new Set(), looks: 0, timer: 0, look: null };
    }

    function checkpointStore() {
        const { workspaceId } = state;
        if (!state.checkpointStore || state.checkpointStore.workspaceId !== workspaceId) state.checkpointStore = { workspaceId, entries: new Map(), rows: new Map() };
        return state.checkpointStore;
    }

    function checkpointEntry(id) {
        const { entries } = checkpointStore();
        if (!entries.has(id)) entries.set(id, newCheckpointEntry(id));
        return entries.get(id);
    }

    function entryChanged(entry) { entry.draws.forEach(draw => draw()); }

    // draw is called whenever something about the entry is another one now. Returns the end of it.
    function watchCheckpoint(entry, draw) {
        entry.draws.add(draw);
        if (!entry.over && !entry.busy) lookAtCheckpoint(entry);
        return () => {
            entry.draws.delete(draw);
            if (!entry.draws.size) clearTimeout(entry.timer);
        };
    }

    // A later look replaces one that has not been answered. Nobody watches: nothing is asked again.
    function lookLater(entry, wait) {
        clearTimeout(entry.timer);
        if (entry.draws.size) entry.timer = setTimeout(bind(() => { lookAtCheckpoint(entry); }), wait);
    }

    async function lookAtCheckpoint(entry) {
        const target = state;
        const ask = requestsOf(target);
        const look = entry.look = Symbol();
        clearTimeout(entry.timer);
        let answer = null;
        let failure = null;
        try {
            answer = CHECKPOINT_MODEL.readCheckpoint(await ask(() => api(checkpointURL(entry.id))));
            if (!answer) failure = aiError('checkpoint_failed', 500);
        } catch (err) {
            failure = err;
        }
        if (entry.look !== look || !ask.here()) return;
        runWithInstance(target, () => {
            if (failure) checkpointFailed(entry, { error: failure, again: () => lookAtCheckpoint(entry), look: true });
            else takeCheckpoint(entry, answer);
        });
    }

    function takeCheckpoint(entry, checkpoint) {
        if (entry.trouble && entry.trouble.look) entry.trouble = null;
        entry.checkpoint = checkpoint;
        checkpoint.files.forEach(file => { if (file.restored) entry.failed.delete(file.path); });
        const now = CHECKPOINT_MODEL.stateOf(checkpoint);
        if (now === 'waiting') lookLater(entry, CHECKPOINT_MODEL.nextLook(entry.looks++));
        if (now === 'nothing') forgetUnused(entry);
        entryChanged(entry);
    }

    function checkpointFailed(entry, trouble) {
        const gone = trouble.error.code === 'checkpoint_not_found';
        entry.trouble = gone ? null : trouble;
        if (gone) {
            // A turn that has changed nothing: another tab of the browser was quicker to forget it, see forgetUnused().
            entry.over = entry.checkpoint && CHECKPOINT_MODEL.stateOf(entry.checkpoint) === 'waiting' ? 'nothing' : 'gone';
            tellCheckpoint(entry);
        }
        entryChanged(entry);
    }

    // A look that is still on its way tells about the time before.
    function beginCheckpointWork(entry, busy) {
        clearTimeout(entry.timer);
        Object.assign(entry, { busy, trouble: null, look: null });
        entryChanged(entry);
    }

    // A turn that has changed nothing leaves nothing behind.
    function forgetUnused(entry) {
        entry.over = 'nothing';
        if (canWrite()) requestsOf()(() => api(checkpointURL(entry.id), { method: 'DELETE' })).catch(() => {});
    }

    // The timeline, and the cards of the other windows.
    function tellCheckpoint(entry) {
        const from = state;
        const { id } = entry;
        const known = entry.checkpoint ? entry.checkpoint.state : '';
        windowsOnWorkspace(from.workspaceId).forEach(instance => runWithInstance(instance, () => emit('checkpoint', { id, state: known, over: entry.over, from: from.windowId })));
    }

    on('checkpoint', ({ id, over, from }) => {
        const { entries } = checkpointStore();
        turnsOfFilesAreOld();
        const entry = entries.get(id);
        if (!entry || from === state.windowId) return;
        if (over === 'kept' && !entry.over) {
            entry.over = 'kept';
            entryChanged(entry);
        } else if (!entry.over && entry.draws.size) {
            entry.looks = 0;
            lookAtCheckpoint(entry);
        }
    });

    // For the timeline, see checkpointRows().
    function turnsOfFilesAreOld() {
        checkpointStore().rows.forEach(known => { known.old = true; });
        renderTimeline();
    }

    // After a turn that was stopped nobody says that its files are compared: the card asks.
    on('agent-turn', ({ phase }) => {
        if (phase === 'end') turnsOfFilesAreOld();
        windowsOnWorkspace(state.workspaceId).forEach(instance => runWithInstance(instance, drawCheckpoints));
    });

    // A card stays true while its files are changed by others.
    function filesOfTurnsChanged(paths) {
        checkpointStore().entries.forEach(entry => {
            if (entry.over || entry.busy || !entry.draws.size || CHECKPOINT_MODEL.stateOf(entry.checkpoint) !== 'changed') return;
            if (!paths || CHECKPOINT_MODEL.openFiles(entry.checkpoint).some(file => paths.some(path => CHECKPOINT_MODEL.concerns(path, file)))) lookLater(entry, CHECKPOINT_AGAIN_MS);
        });
    }

    on('files-changed', ({ paths }) => filesOfTurnsChanged(paths));
    on('file-save', ({ path }) => filesOfTurnsChanged([path]));

    /* ---- Keeping ---- */

    async function keepChanges(entry) {
        const target = state;
        if (!mayActOnCheckpoint(entry)) return;
        const ask = requestsOf(target);
        beginCheckpointWork(entry, 'keep');
        let failure = null;
        try {
            await ask(() => api(checkpointURL(entry.id), { method: 'DELETE' }));
        } catch (err) {
            // Forgotten already is what was wanted.
            if (err.code !== 'checkpoint_not_found' && !(err.code === 'workspace_changed' && err.sent)) failure = err;
        }
        entry.busy = '';
        if (!ask.here()) return;
        runWithInstance(target, () => {
            if (failure) {
                checkpointFailed(entry, { error: failure, again: () => keepChanges(entry) });
                return;
            }
            entry.over = 'kept';
            entry.failed.clear();
            entryChanged(entry);
            tellCheckpoint(entry);
            sayInStudio(keptChangesText());
        });
    }

    function keptChangesText() { return tr('codeStudio.changesKept', 'Kept. Single files are in the timeline.'); }

    // Says why not, when something is in the way.
    function mayActOnCheckpoint(entry) {
        if (entry.busy || entry.over) return false;
        if (canWrite()) return true;
        flashStatus(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), 5000);
        return false;
    }

    /* ---- Taking back ---- */

    async function resetChanges(entry, path = '') {
        const target = state;
        const here = sameWorkspace(target);
        const rows = CHECKPOINT_MODEL.openFiles(entry.checkpoint).filter(file => !path || file.path === path);
        if (!mayActOnCheckpoint(entry) || (!rows.length && !CHECKPOINT_MODEL.canReset(entry.checkpoint))) return;
        if (auraInTheWay()) {
            tellAuraBusy();
            return;
        }
        // The buttons go by what the page has heard. Before the question the server is asked as well.
        const working = await findAuraAtWork(target.workspaceId);
        if (!here() || entry.busy || entry.over) return;
        if (working) {
            runWithInstance(target, () => tellAuraBusy());
            return;
        }
        const { tabs, names } = await unsavedTexts(target, rows.flatMap(file => [file.path, file.from]).filter(Boolean).map(name => ({ path: name })));
        if (!here() || entry.busy || entry.over) return;
        const unsaved = Array.from(new Set([...tabs.map(tab => tab.path), ...names]));
        const wanted = await runWithInstance(target, () => askReset(entry, rows, unsaved));
        if (!wanted || !here() || entry.busy || entry.over) return;
        runWithInstance(target, () => runReset(entry, rows, { all: !path }));
    }

    // rows: what the user has agreed to. all: those are all there are, and folders without files go along. unchangedOnly: what
    // others have changed since is left out without another question.
    async function runReset(entry, rows, { all = false, force = false, unchangedOnly = false } = {}) {
        const target = state;
        const ask = requestsOf(target);
        const { workspaceId } = target;
        const body = { ...(all ? {} : { paths: rows.map(file => file.path) }), ...(force ? { force: true } : {}) };
        const at = runsNow();
        const replaced = force ? rows.filter(file => file.stale).map(file => knownFile(file.path)) : [];
        beginCheckpointWork(entry, 'reset');
        const end = beginReset(workspaceId); // From here on no turn begins, so one that is not there now does not come either.
        let answer = null;
        let failure = null;
        let working = null;
        try {
            working = await findAuraAtWork(workspaceId);
            if (!working) {
                answer = await askSurely(ask, () => api(checkpointURL(entry.id, '/restore'), { method: 'POST', body: JSON.stringify(body) }), async () => {
                    const now = CHECKPOINT_MODEL.readCheckpoint(await ask(() => api(checkpointURL(entry.id))));
                    const landed = now && CHECKPOINT_MODEL.answerFromLook(rows, now);
                    return landed && { ...landed, ...await keptSince(ask, replaced.filter(({ path }) => landed.restored.includes(path)), at) };
                }) || {};
            }
        } catch (err) {
            failure = err;
            if (AURA_IN_THE_WAY.includes(err.code)) await findAuraAtWork(workspaceId); // Whoever it is can be stopped.
        }
        entry.busy = '';
        end();
        if (!isLiveInstance(target)) return;
        const refused = failure && AURA_IN_THE_WAY.includes(failure.code) ? failure : null;
        if (working || refused) {
            // The card is as it was, so the same button does it when she is done.
            runWithInstance(target, () => {
                entryChanged(entry);
                tellAuraBusy(refused);
            });
            return;
        }
        if (failure && failure.code === 'workspace_changed') {
            // The server has done it all the same: what it kept can be brought back once the workspace shows again.
            if (failure.answer) runWithInstance(target, () => keepUndo(workspaceId, resetNotice(entry, rows, failure.answer)));
            return;
        }
        runWithInstance(target, () => {
            if (answer) takeReset(entry, rows, answer);
            else if (failure.code === 'checkpoint_stale') answerConflict(entry, rows, failure.body || {}, { all, unchangedOnly });
            // Not with force: what has been written since then is asked for again.
            else checkpointFailed(entry, { error: failure, again: () => runReset(entry, rows, { all }) });
        });
    }

    async function answerConflict(entry, rows, { conflicts, not_kept: notKept }, { all, unchangedOnly }) {
        const target = state;
        const here = sameWorkspace(target);
        const conflict = CHECKPOINT_MODEL.readConflict(rows, conflicts, notKept);
        entryChanged(entry);
        lookLater(entry, 0); // The rows tell which files are meant.
        let answer = { force: false, ticked: new Set() };
        if (!unchangedOnly) {
            answer = await askResetConflict(conflict);
            if (!answer || !here() || entry.busy || entry.over) return;
        }
        runWithInstance(target, () => {
            const paths = CHECKPOINT_MODEL.chosenPaths(conflict, answer);
            if (!paths.length) {
                showNotice({ text: tr('codeStudio.resetNothing', 'Nothing was reset'), detail: tr('codeStudio.resetAllChanged', 'Every one of these files was changed since then.') });
                return;
            }
            runReset(entry, rows.filter(file => paths.includes(file.path)), { all: all && paths.length === rows.length, force: answer.force, unchangedOnly: !answer.force });
        });
    }

    // What is said after a reset, as offerUndo() and keepUndo() take it. Undo brings back what others had written.
    function resetNotice(entry, rows, answer) {
        const restored = Array.isArray(answer.restored) ? answer.restored : [];
        const failed = Array.isArray(answer.failed) ? answer.failed : [];
        const kept = Array.isArray(answer.kept) ? answer.kept.map(item => item.path) : [];
        const folders = Array.isArray(answer.kept_folders) ? answer.kept_folders : [];
        const done = formatNumber(restored.length);
        const known = entry.checkpoint ? entry.checkpoint.files : [];
        const text = !restored.length && failed.length ? tr('codeStudio.resetNothing', 'Nothing was reset')
            : failed.length ? tr('codeStudio.resetSome', '{{done}} of {{count}} files reset', { done, count: formatNumber(restored.length + failed.length) })
            : restored.length === 1 ? tr('codeStudio.resetDoneOne', '{{name}} is as it was before the task', { name: checkpointName(restored[0], known) })
            : !restored.length ? tr('codeStudio.resetDoneAll', 'Reset') : tr('codeStudio.resetDone', '{{count}} files are as they were before the task', { count: done });
        const detail = [
            failed.length ? tr('codeStudio.resetSeeCard', 'The card says why.') : '',
            kept.length ? tr('codeStudio.resetUndoes', 'Undo brings back what was changed after Aura: {{names}}.', { names: checkpointNames(kept, known) }) : '',
            folders.length ? tr('codeStudio.resetFolderStays', 'This folder stays, because something else is in it: {{names}}.', { names: checkpointNames(folders) }) : ''
        ].filter(Boolean).join(' ');
        return { text, detail, tone: failed.length ? 'warning' : 'success', answers: [answer] };
    }

    function takeReset(entry, rows, answer) {
        const { workspaceId } = state;
        const before = entry.checkpoint;
        Object.assign(entry, CHECKPOINT_MODEL.afterReset(before, answer, entry.failed));
        const lost = Array.from(entry.failed.values()).find(CHECKPOINT_MODEL.isLost);
        const open = CHECKPOINT_MODEL.openFiles(entry.checkpoint).filter(file => entry.failed.has(file.path) && file.restorable);
        entry.trouble = open.length ? { error: lost ? aiError(lost, 502) : null, again: () => runReset(entry, open) } : null;
        // Of a file that could not be reset nobody knows what is left of it.
        const { paths } = CHECKPOINT_MODEL.touchedBy(before, [...(answer.restored || []), ...entry.failed.keys()]);
        const { gone } = CHECKPOINT_MODEL.touchedBy(before, answer.restored || []);
        if (paths.length) filesChangedOnDisk(paths, { gone, workspaceId });
        const notice = resetNotice(entry, rows, answer);
        if (lost) notice.detail = [tr('codeStudio.resetLost', 'The connection broke in the middle of it.'), notice.detail].filter(Boolean).join(' ');
        offerUndo(notice);
        entryChanged(entry);
        tellCheckpoint(entry);
        if (!lost) lookLater(entry, 0);
    }

    /* ---- The questions ---- */

    const checkpointPath = path => signName(searchResultLabel(path));

    const resetRow = (file, end = '') => `<li class="cs-reset-row" title="${esc(checkpointPath(file.path))}">${fileBadge(file.path)}<span class="cs-row-label">${esc(checkpointPath(file.path))}</span>${end ? `<span class="cs-row-end">${esc(end)}</span>` : ''}</li>`;

    function resetList(rows, ends) {
        return `<ul class="cs-ask-list cs-reset-list"${rows.length > 7 ? ' tabindex="0"' : ''}>${rows.map(file => resetRow(file, ends(file))).join('')}</ul>`;
    }

    // What happens to a file of the question.
    function resetEffect(file) {
        if (!file.restorable) return tr('codeStudio.resetNotPossible', 'stays');
        switch (file.kind) {
            case 'created': return tr('codeStudio.resetDeletes', 'is deleted');
            case 'deleted': return tr('codeStudio.resetBringsBack', 'comes back');
            case 'moved': return tr('codeStudio.resetMovesBack', 'back to {{path}}', { path: checkpointPath(file.from) });
            default: return '';
        }
    }

    function askReset(entry, rows, unsaved) {
        const one = rows.length === 1 ? rows[0] : null;
        const all = entry.checkpoint.files;
        const stays = rows.filter(file => !file.restorable);
        const noCopy = rows.filter(CHECKPOINT_MODEL.leavesNoCopy);
        const stale = rows.filter(file => file.stale && file.restorable);
        const effect = one && {
            created: tr('codeStudio.resetCreatedHint', 'Aura has made this file. It is deleted.'), deleted: tr('codeStudio.resetDeletedHint', 'Aura has deleted this file. It comes back.'),
            moved: tr('codeStudio.resetMovedHint', 'Afterwards it is called {{path}} again.', { path: checkpointPath(one.from) })
        }[one.kind];
        const lines = [
            !rows.length ? tr('codeStudio.resetFoldersHint', 'Aura has made or deleted folders. They are as before afterwards.')
                : one ? effect || tr('codeStudio.resetHintOne', 'Afterwards it is as it was before the task.') : tr('codeStudio.resetHint', 'Afterwards they are as they were before the task.'),
            unsaved.length ? tr('codeStudio.resetUnsaved', 'What is not saved stays in its tab: {{names}}.', { names: checkpointNames(unsaved, all) }) : '',
            stale.length ? tr('codeStudio.resetStale', 'Changed since then: {{names}}. You are asked again before that is lost.', { names: checkpointNames(stale, all) }) : '',
            noCopy.length ? tr('codeStudio.resetNoCopy', 'Of what Aura has made there is no copy afterwards: {{names}}.', { names: checkpointNames(noCopy, all) }) : '',
            stays.length ? tr('codeStudio.resetStays', 'The old content was never kept, so this stays as it is: {{names}}.', { names: checkpointNames(stays, all) }) : '',
            auraDoubtsIn(state.workspaceId).length ? tr('codeStudio.resetDoubt', 'Whether Aura still works on a question from before, this page does not know. What she writes afterwards stays.') : ''
        ].filter(Boolean);
        return openStudioDialog({
            role: 'alertdialog', className: 'cs-ask cs-reset', cancelValue: false,
            markup: `<h2 class="cs-ask-title" data-dialog-title>${esc(!rows.length ? tr('codeStudio.resetFoldersTitle', 'Reset the folders?')
                    : one ? tr('codeStudio.resetTitleOne', 'Reset {{name}}?', { name: checkpointName(one.path, all) }) : tr('codeStudio.resetTitle', 'Reset {{count}} files?', { count: formatNumber(rows.length) }))}</h2>
                <div data-dialog-text>${lines.map(line => `<p>${esc(line)}</p>`).join('')}</div>
                ${rows.length > 1 ? resetList(rows, resetEffect) : ''}
                <div class="cs-modal-actions"><button type="button" class="cs-btn" data-choice="cancel" data-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                    <button type="button" class="cs-btn is-danger" data-choice="reset">${csIcon('checkpoint-reset', 15)}<span>${esc(tr('codeStudio.changesReset', 'Reset'))}</span></button></div>`,
            wire(box, close) {
                box.querySelector('[data-choice="reset"]').addEventListener('click', () => close(true));
                box.querySelector('[data-cancel]').addEventListener('click', () => close(false));
                return box.querySelector('[data-cancel]');
            }
        });
    }

    // Resolves with { force, ticked } for chosenPaths() of the model, or null.
    function askResetConflict(conflict) {
        const { changed, others, lost, more, safe } = conflict;
        const count = changed.length;
        const goesToHistory = changed.some(file => !lost.some(item => item.row === file.path));
        const lines = [
            count === 1 ? tr('codeStudio.resetConflictHintOne', 'A reset also takes back what came after Aura.') : tr('codeStudio.resetConflictHint', 'A reset also takes back what came after Aura in them.'),
            goesToHistory ? tr('codeStudio.resetConflictKept', 'How they are now goes into their local history first.') : '',
            others.length ? tr('codeStudio.resetConflictOthers', 'This is not from Aura and stays where it is, and with it the folder: {{names}}.', { names: checkpointNames(others) }) : ''
        ].filter(Boolean);
        const tick = item => `<li><label class="cs-reset-tick"><input type="checkbox" data-tick="${esc(item.row)}">${fileBadge(item.path)}<span class="cs-reset-lost"><span>${esc(checkpointPath(item.path))}</span><small>${esc([
            item.changed ? tr('codeStudio.resetLostChanged', 'changed since then') : tr('codeStudio.resetLostMade', 'made by Aura'), keptReasonText(item.reason)].filter(Boolean).join('. '))}</small></span></label></li>`;
        return openStudioDialog({
            role: 'alertdialog', className: 'cs-ask cs-reset', cancelValue: null,
            markup: `<h2 class="cs-ask-title" data-dialog-title>${esc(count === 1 ? tr('codeStudio.resetConflictTitleOne', '{{name}} was changed since then', { name: checkpointName(changed[0].path) })
                    : tr('codeStudio.resetConflictTitle', '{{count}} files were changed since then', { count: formatNumber(count) }))}</h2>
                <div data-dialog-text>${lines.map(line => `<p>${esc(line)}</p>`).join('')}</div>
                ${count > 1 ? resetList(changed, () => '') : ''}
                ${lost.length || more ? `<div class="cs-reset-gone" data-cs-tone="warning"><p>${csIcon('warning', 15)}<span><b>${esc(tr('codeStudio.resetLostTitle', 'Of these there is no copy afterwards.'))}</b> ${esc(tr('codeStudio.resetLostHint', 'Without a tick the file stays as it is.'))}</span></p>
                    <ul${lost.length > 4 ? ' tabindex="0"' : ''}>${lost.map(tick).join('')}${more ? `<li><label class="cs-reset-tick"><input type="checkbox" data-tick-more><span>${esc(tr('codeStudio.resetLostMore', 'And {{count}} more that have no name here', { count: formatNumber(more) }))}</span></label></li>` : ''}</ul></div>` : ''}
                <div class="cs-modal-actions"><button type="button" class="cs-btn" data-choice="cancel" data-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                    <button type="button" class="cs-btn is-danger" data-choice="all">${esc(safe.length ? tr('codeStudio.resetThese', 'These as well') : tr('codeStudio.resetAnyway', 'Reset anyway'))}</button>
                    ${safe.length ? `<button type="button" class="cs-btn is-primary" data-choice="unchanged">${esc(tr('codeStudio.resetUnchanged', 'Only the unchanged'))}</button>` : ''}</div>`,
            wire(box, close) {
                const answer = force => ({ force, ticked: new Set(Array.from(box.querySelectorAll('[data-tick]:checked'), input => input.dataset.tick)) });
                const agreed = () => !more || box.querySelector('[data-tick-more]').checked;
                const buttons = [['unchanged', false], ['all', true]].map(([id, force]) => [box.querySelector(`[data-choice="${id}"]`), force]).filter(([button]) => button);
                // A button that would do nothing cannot be pressed.
                const draw = () => buttons.forEach(([button, force]) => { button.disabled = !agreed() || !CHECKPOINT_MODEL.chosenPaths(conflict, answer(force)).length; });
                buttons.forEach(([button, force]) => button.addEventListener('click', () => close(answer(force))));
                box.addEventListener('change', draw);
                box.querySelector('[data-cancel]').addEventListener('click', () => close(null));
                draw();
                return box.querySelector('[data-cancel]');
            }
        });
    }

    /* ---- Looking ---- */

    function reviewChanges(entry, path = '') {
        const { checkpoint } = entry;
        const open = checkpoint ? CHECKPOINT_MODEL.openFiles(checkpoint) : [];
        const files = path ? checkpoint.files.filter(file => file.path === path) : open.length ? open : checkpoint ? checkpoint.files : [];
        const shown = files.slice(0, CHECKPOINT_TABS_MOST);
        shown.forEach(file => openCheckpointDiff(entry.id, file, { preview: !!path }));
        if (shown.length > 1) openCheckpointDiff(entry.id, shown[0]);
        if (shown.length < files.length) {
            showNotice({ text: tr('codeStudio.reviewFirst', 'The first {{count}} of {{all}} files are open', { count: formatNumber(shown.length), all: formatNumber(files.length) }), detail: tr('codeStudio.reviewRest', 'The others open with a click on their row.') });
        }
    }

    /* ---- Commands ---- */

    // The last turn whose card is there and still open.
    function lastChanges() {
        const open = Array.from(checkpointStore().entries.values()).filter(entry => !entry.over && CHECKPOINT_MODEL.stateOf(entry.checkpoint) === 'changed');
        return open.sort((a, b) => b.checkpoint.created - a.checkpoint.created)[0] || null;
    }

    const noChangesOfAura = () => tr('codeStudio.noChangesOfAura', 'There are no changes by Aura to decide on');

    registerStudioCommands('ai', [
        ['checkpoint-review', () => tr('codeStudio.changesReviewCommand', "Look at Aura's changes"), { icon: 'compare', why: () => noChangesOfAura(), when: () => !!lastChanges(), run: () => reviewChanges(lastChanges()) }],
        ['checkpoint-keep', () => tr('codeStudio.changesKeepCommand', "Keep Aura's changes"), { icon: 'check', writes: true, why: () => noChangesOfAura(), when: () => !!lastChanges(), run: () => keepChanges(lastChanges()) }],
        ['checkpoint-reset', () => tr('codeStudio.changesResetCommand', "Reset Aura's changes…"), {
            icon: 'checkpoint-reset', writes: true, why: () => (lastChanges() ? auraInTheWay() : noChangesOfAura()), when: () => !!lastChanges() && !auraInTheWay(), run: () => resetChanges(lastChanges())
        }]
    ]);

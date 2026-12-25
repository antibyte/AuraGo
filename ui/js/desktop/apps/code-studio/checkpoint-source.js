    // A file as it was before and after a turn of Aura, for the comparison and for the timeline.
    //
    //   openCheckpointDiff(id, file, { after, preview, reuse })   before the turn beside the file as it is now, which can be
    //                                                             changed there; after: beside what Aura has left
    //   drawCheckpointNote(place, diff)                           in the head of such a comparison
    //   checkpointRows(path)                                      for the timeline

    const CHECKPOINT_TEXTS_KEPT = 24;  // files of a window whose two texts stay at hand
    const CHECKPOINT_ROWS_KEPT = 40;
    const CHECKPOINT_NOT_SHOWN = ['checkpoint_file_sensitive', 'checkpoint_file_binary', 'checkpoint_file_too_large', 'checkpoint_file_not_found', 'checkpoint_content_missing', 'checkpoint_content_lost'];

    function checkpointSide(id, path, side) {
        return { type: 'checkpoint', id, path, side, name: side === 'before' ? tr('codeStudio.checkpointBefore', 'Before the task') : tr('codeStudio.checkpointAfter', 'After the task') };
    }

    // Both texts of a file: { kind, before, after, afterKnown }. They never change, and one answer has both of them.
    function checkpointTexts(id, path) {
        const texts = state.checkpointTexts = state.checkpointTexts || new Map();
        const key = JSON.stringify([state.workspaceId, id, path]);
        const known = texts.get(key);
        if (known) return known.promise;
        const entry = { promise: null, value: null };
        const forget = () => { if (texts.get(key) === entry) texts.delete(key); };
        entry.promise = api(checkpointURL(id, '?path=' + encodeURIComponent(path))).then(answer => {
            entry.value = { kind: String(answer.kind || ''), before: String(answer.before || ''), after: String(answer.after || ''), afterKnown: answer.after_known !== false };
            return entry.value;
        }).catch(err => {
            forget();
            throw err;
        });
        texts.set(key, entry);
        if (texts.size > CHECKPOINT_TEXTS_KEPT) texts.delete(texts.keys().next().value);
        return entry.promise;
    }

    // What is known without asking, null when it is not here.
    function knownCheckpointTexts(id, path) {
        const entry = state.checkpointTexts && state.checkpointTexts.get(JSON.stringify([state.workspaceId, id, path]));
        return entry ? entry.value : null;
    }

    // gone: the server has forgotten the turn, or the user has kept its changes. reason: why the text is not shown.
    registerDocSource('checkpoint', async ({ id, path, side, name }, { known }) => {
        if (known && !known.gone) return known;
        const target = state;
        const label = name || checkpointSide(id, path, side).name;
        try {
            const { kind, before, after, afterKnown } = await checkpointTexts(id, path);
            if (side === 'after' && !afterKnown) return { label, missing: true, reason: runWithInstance(target, () => tr('codeStudio.checkpointAfterUnknown', 'Nobody knows what Aura has left there, because the task broke off.')) };
            const missing = side === 'before' ? kind === 'created' : kind === 'deleted';
            const text = side === 'before' ? before : after;
            return missing ? { label, missing } : { label, text, raw: text };
        } catch (err) {
            if (err.code === 'checkpoint_not_found') return { label, missing: true, gone: true };
            if (CHECKPOINT_NOT_SHOWN.includes(err.code)) return { label, missing: true, reason: runWithInstance(target, () => errorText(err)) };
            throw err;
        }
    });

    /* ---- Comparing ---- */

    function openCheckpointDiff(id, file, { after = false, preview = false, reuse = null } = {}) {
        const { path } = file;
        const right = after ? checkpointSide(id, path, 'after') : { type: 'file', path };
        return openDiff(checkpointSide(id, path, 'before'), right, { path, preview, reuse, title: tr('codeStudio.checkpointTab', '{{name}} (Aura)', { name: baseName(path) }) });
    }

    const isCheckpointDiff = ({ tab }) => !!tab.left && tab.left.type === 'checkpoint';

    // Does the comparison show more than what Aura has done? By the texts themselves, so that it is also true while somebody
    // types in it.
    function showsOwnChanges({ tab, right }) {
        if (tab.right.type !== 'file' || !right) return false;
        const texts = knownCheckpointTexts(tab.left.id, tab.path);
        if (!texts || !texts.afterKnown) return false;
        if (right.missing) return texts.kind !== 'deleted';
        if (texts.kind === 'deleted') return true;
        if (!texts.doc) texts.doc = state.cmModule.Text.of(DOC.plainText(texts.after).text.split('\n'));
        return !right.doc.eq(texts.doc);
    }

    function switchCheckpointDiff(diff, after) {
        openCheckpointDiff(diff.tab.left.id, { path: diff.tab.path }, { after, reuse: diff.tab, preview: !!diff.tab.preview });
    }

    // Hidden while there is nothing but the work of Aura.
    function drawCheckpointNote(place, diff) {
        const onlyAura = diff.tab.right.type === 'checkpoint';
        const own = !onlyAura && showsOwnChanges(diff);
        if (!place.firstChild) {
            const button = studioButton('cs-btn is-small is-ghost', () => switchCheckpointDiff(diff, button.dataset.after === 'true'));
            button.append(document.createElement('span'));
            place.append(Object.assign(document.createElement('span'), { className: 'cs-diff-own' }), button);
        }
        const [text, button] = place.children;
        const words = own ? tr('codeStudio.diffOwnChanges', 'Also holds your changes') : onlyAura ? tr('codeStudio.diffOnlyAura', 'Only the changes by Aura') : '';
        setText(text, words);
        setAttribute(text, 'title', words || null);
        button.dataset.after = String(own);
        setText(button.firstChild, own ? tr('codeStudio.diffShowOnlyAura', 'Only the changes by Aura') : tr('codeStudio.diffShowNow', 'Compare with the file now'));
        place.hidden = !own && !onlyAura;
    }

    // For the menu of the comparison.
    function checkpointDiffItems(diff) {
        const { tab } = diff;
        const entry = checkpointStore().entries.get(tab.left.id);
        const file = entry && entry.checkpoint && entry.checkpoint.files.find(item => item.path === tab.path);
        const onlyAura = tab.right.type === 'checkpoint';
        return [
            { label: onlyAura ? tr('codeStudio.diffShowNow', 'Compare with the file now') : tr('codeStudio.diffShowOnlyAura', 'Only the changes by Aura'), icon: onlyAura ? 'compare' : 'spark', run: () => switchCheckpointDiff(diff, !onlyAura) },
            ...(file ? [checkpointResetItem(entry, file)] : [])
        ];
    }

    function checkpointResetItem(entry, file) {
        const reason = !canWrite() ? tr('codeStudio.readOnlyReason', 'The desktop is read-only.') : file.restored ? tr('codeStudio.resetIsDone', 'It is reset already.')
            : !file.restorable ? errorText(aiError('checkpoint_content_missing', 409)) : auraWritesHere() ? auraBusyText() : '';
        return { label: tr('codeStudio.resetFile', 'Reset this file…'), icon: 'checkpoint-reset', disabled: !!reason || !!entry.over || !!entry.busy, reason, run: () => resetChanges(entry, file.path) };
    }

    /* ---- In the timeline ---- */

    // Rows for the turns that have changed the file: [{ key, kind: 'aura', time, text, span, open(), menu() }], time in
    // milliseconds, menu() returns menu items. span: from when to when Aura worked, so that the timeline can put the version she
    // has left into the same row. renderTimeline() asks each time it draws: this answers at once with what is known and calls it
    // again when there is more.
    function checkpointRows(path) {
        const { rows } = checkpointStore();
        if (!rows.has(path)) {
            rows.set(path, { list: [], old: true });
            if (rows.size > CHECKPOINT_ROWS_KEPT) rows.delete(rows.keys().next().value);
        }
        const known = rows.get(path);
        if (known.old) {
            known.old = false;
            readCheckpointRows(path, known);
        }
        return known.list.map(({ id, label, created, sealed, state: was }) => ({
            key: 'checkpoint/' + id, kind: 'aura', time: sealed || created, text: TIMELINE_MODEL.shortTask(label), span: [created, sealed || created],
            // What was reset is no difference to the file any more.
            open: () => openCheckpointDiff(id, { path }, { after: was === 'restored', preview: true }), menu: () => checkpointRowItems(id, path)
        }));
    }

    // The rows of before stay until the new ones are there. A list that cannot be read is left out: the timeline is as useful
    // without it, and it says itself when the server does not answer.
    async function readCheckpointRows(path, known) {
        const target = state;
        const ask = requestsOf(target);
        let list = [];
        try {
            const answer = await ask(() => api('/api/code-studio/checkpoints?path=' + encodeURIComponent(path)));
            list = (answer && Array.isArray(answer.checkpoints) ? answer.checkpoints : []).map(CHECKPOINT_MODEL.readCheckpoint).filter(checkpoint => checkpoint && checkpoint.state !== 'open');
        } catch (_) {
            return;
        }
        if (!ask.here() || (!list.length && !known.list.length)) return;
        known.list = list;
        runWithInstance(target, renderTimeline);
    }

    function checkpointRowItems(id, path) {
        return [
            { id: 'aura-changes', label: tr('codeStudio.timelineAuraChanges', 'Show the changes by Aura'), icon: 'diff', run: () => openCheckpointDiff(id, { path }, { after: true, preview: true }) },
            { id: 'aura-now', label: tr('codeStudio.timelineAuraNow', 'Compare the file before the task with now'), icon: 'compare', run: () => openCheckpointDiff(id, { path }, { preview: true }) },
            { id: 'aura-reset', label: tr('codeStudio.resetFile', 'Reset this file…'), icon: 'checkpoint-reset', disabled: !canWrite() || !!auraWritesHere(), reason: canWrite() ? auraBusyText() : tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), run: () => resetFromTimeline(id, path) }
        ];
    }

    // The row knows the turn, but not what is left of it.
    async function resetFromTimeline(id, path) {
        const target = state;
        const here = sameWorkspace(target);
        const entry = checkpointEntry(id);
        await lookAtCheckpoint(entry);
        if (!here()) return;
        runWithInstance(target, () => {
            const file = entry.checkpoint && entry.checkpoint.files.find(item => item.path === path);
            const reason = entry.over || !file ? errorText(aiError('checkpoint_not_found', 404)) : entry.trouble && entry.trouble.error ? errorText(entry.trouble.error) : checkpointResetItem(entry, file).reason;
            if (reason) showNotice({ text: tr('codeStudio.resetNothing', 'Nothing was reset'), detail: reason });
            else resetChanges(entry, path);
        });
    }

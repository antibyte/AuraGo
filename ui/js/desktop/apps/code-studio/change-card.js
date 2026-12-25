    // The card at the end of a turn: the files that Aura has changed, to look at, to keep and to take back. What it shows is in
    // the entry of checkpoint-actions.js, so that a card that is built again, or a second one, says the same.

    const CARD_FILES = 6;       // the others come with "more"

    // turn: { checkpointId }. Builds the card in the element. Returns { update(), dispose() }, or null when there is nothing to
    // show. A turn that has changed nothing leaves the element empty and hidden.
    function mountChangeCard(host, { checkpointId } = {}) {
        if (!checkpointId) return null;
        const entry = checkpointEntry(String(checkpointId));
        const card = document.createElement('section');
        card.className = 'cs-card cs-changes';
        card.tabIndex = -1;
        card.setAttribute('aria-label', tr('codeStudio.changesByAura', 'Changes by Aura'));
        card.innerHTML = `<div class="cs-card-head cs-changes-head"><span class="cs-changes-sign" aria-hidden="true"></span><span class="cs-row-label" role="status"></span><span class="cs-git-numbers" dir="ltr"></span><button type="button" class="cs-btn is-small" data-changes-stop hidden></button></div>
            <ul class="cs-changes-files"></ul>
            <button type="button" class="cs-row cs-changes-more" hidden></button>
            <div class="cs-changes-notes"></div>
            <div class="cs-changes-actions"></div>`;
        const [head, files, more, notes, actions] = card.children;
        const [sign, title, numbers, stop] = head.children;
        let all = false;
        more.addEventListener('click', bind(() => {
            all = !all;
            draw();
        }));
        stop.append(tr('codeStudio.stop', 'Stop'));
        stop.addEventListener('click', bind(stopAura));
        const button = (id, className, label, run) => {
            const element = studioButton('cs-btn is-small ' + className, () => { if (element.getAttribute('aria-disabled') !== 'true') run(); });
            element.dataset.changes = id;
            element.append(label);
            return element;
        };
        const reset = button('reset', 'is-ghost', tr('codeStudio.changesReset', 'Reset'), () => resetChanges(entry));
        // It is grey while Aura works, and a click says what can be done about it.
        reset.addEventListener('click', bind(() => { if (reset.getAttribute('aria-disabled') === 'true' && canWrite() && auraInTheWay()) tellAuraBusy(); }));
        actions.append(
            button('keep', 'is-ai', tr('codeStudio.changesKeep', 'Keep'), () => keepChanges(entry)),
            button('review', '', tr('codeStudio.changesReview', 'Review'), () => reviewChanges(entry)),
            reset, Object.assign(document.createElement('small'), { className: 'cs-changes-why' })
        );
        host.replaceChildren(card);

        function draw() {
            const now = entry.over || CHECKPOINT_MODEL.stateOf(entry.checkpoint);
            const focused = card.contains(document.activeElement);
            // As long as Aura works on it in another place there is nothing to put together, and the panel says who works.
            host.hidden = now === 'nothing' || (now === 'waiting' && !!auraElsewhere() && !(entry.trouble && entry.trouble.error));
            card.dataset.changes = entry.busy || now;
            drawHead(now);
            const rows = now === 'changed' ? entry.checkpoint.files : [];
            const shown = all || rows.length <= CARD_FILES + 1 ? rows : rows.slice(0, CARD_FILES);
            syncAuraParts(files, shown.map(file => ({ key: file.path, file })), () => changedFileRow(entry), (row, item) => drawChangedFile(entry, row, item.file), ({ file }) => file.path);
            files.hidden = !shown.length;
            more.hidden = rows.length <= CARD_FILES + 1;
            if (!more.hidden) setText(more, all ? tr('codeStudio.changesFewer', 'Show fewer') : tr('codeStudio.changesMore', 'Show all {{count}} files', { count: formatNumber(rows.length) }));
            const lines = changeNotes(entry, now);
            syncChildren(notes, lines, createChangeNote, drawChangeNote);
            notes.hidden = !lines.length;
            actions.hidden = now !== 'changed';
            if (!actions.hidden) drawActions();
            // The button that had the keyboard is gone with what it was for.
            if (focused && (!card.contains(document.activeElement) || !document.activeElement.offsetParent)) card.focus();
        }

        function drawHead(now) {
            const { checkpoint, busy } = entry;
            const waits = now === 'waiting' && !(entry.trouble && entry.trouble.error);
            const running = state.aura.running;
            const own = now === 'waiting' && !!running && running.checkpointId === entry.id;
            const icon = { reset: 'checkpoint-reset', kept: 'check', gone: 'clock', empty: 'info', waiting: 'warning' }[now] || '';
            setIcon(sign, busy || waits ? '' : icon, 15);
            sign.classList.toggle('cs-loader', !!busy || waits);
            sign.hidden = !busy && !waits && !icon;
            setText(title, busy === 'reset' ? tr('codeStudio.changesResetting', 'Resetting\u2026') : changesTitle(now, checkpoint, own));
            stop.hidden = !own;
            const counted = now === 'changed' ? CHECKPOINT_MODEL.totals(CHECKPOINT_MODEL.openFiles(checkpoint)) : { known: 0 };
            drawLineNumbers(numbers, counted.known ? counted : null);
        }

        function drawActions() {
            const readOnly = canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
            const reasons = {
                keep: readOnly, review: '',
                reset: readOnly || auraInTheWay() || (CHECKPOINT_MODEL.canReset(entry.checkpoint) ? '' : tr('codeStudio.resetNoneKept', 'The old contents of these files were never kept.'))
            };
            actions.querySelectorAll('[data-changes]').forEach(element => {
                const reason = reasons[element.dataset.changes];
                setAttribute(element, 'aria-disabled', reason || entry.busy ? 'true' : null);
                setAttribute(element, 'title', reason || null);
            });
            // It is grey for a while only, so the reason stands beside it.
            setText(actions.lastElementChild, readOnly || entry.busy ? '' : auraInTheWay() || '');
        }

        const unwatch = watchCheckpoint(entry, bind(draw));
        draw();
        return {
            update: bind(draw),
            dispose() {
                unwatch();
                card.remove();
            }
        };
    }

    function changesTitle(now, checkpoint, own) {
        switch (now) {
            case 'waiting': return own ? tr('codeStudio.auraStillWorks', 'Aura is still working.') : tr('codeStudio.changesWaiting', 'Putting the changes together');
            case 'kept': return keptChangesText();
            case 'gone': return errorText(aiError('checkpoint_not_found', 404));
            case 'reset': return tr('codeStudio.changesAreReset', 'Reset. The files are as they were before the task.');
            case 'empty': return tr('codeStudio.changesNone', 'No files changed');
            case 'changed': {
                const { files, folders } = checkpoint;
                if (!files.length) return folders.length === 1 ? tr('codeStudio.changesFoldersOne', '1 folder made or deleted') : tr('codeStudio.changesFolders', '{{count}} folders made or deleted', { count: formatNumber(folders.length) });
                return files.length === 1 ? tr('codeStudio.changesFilesOne', '1 file changed') : tr('codeStudio.changesFiles', '{{count}} files changed', { count: formatNumber(files.length) });
            }
            default: return '';
        }
    }

    // counted: { added, deleted }, null for nothing. A number that is zero is no news.
    function drawLineNumbers(element, counted) {
        const { added = 0, deleted = 0 } = counted || {};
        const drawn = `${added}/${deleted}`;
        element.hidden = !added && !deleted;
        if (element.dataset.numbers === drawn) return;
        element.dataset.numbers = drawn;
        element.innerHTML = (added ? `<b>+${formatNumber(added)}</b>` : '') + (deleted ? `<i>−${formatNumber(deleted)}</i>` : '');
        setAttribute(element, 'aria-label', added || deleted ? tr('codeStudio.diffCounts', '{{added}} lines added, {{removed}} removed', { added: formatNumber(added), removed: formatNumber(deleted) }) : null);
        setAttribute(element, 'role', added || deleted ? 'img' : null);
    }

    /* ---- One file ---- */

    function changedFileRow(entry) {
        const row = document.createElement('li');
        row.className = 'cs-changes-file';
        const open = studioButton('cs-row', () => reviewChanges(entry, row.dataset.key));
        open.innerHTML = '<span class="cs-changes-badge"></span><span class="cs-changes-name"><span></span><small></small></span><span class="cs-changes-state"></span><span class="cs-git-numbers" dir="ltr"></span>';
        const back = studioButton('cs-iconbtn is-small', () => { if (back.getAttribute('aria-disabled') !== 'true') resetChanges(entry, row.dataset.key); });
        back.innerHTML = csIcon('checkpoint-reset', 14);
        row.append(open, back, Object.assign(document.createElement('small'), { className: 'cs-changes-trouble' }));
        row.addEventListener('contextmenu', bind(event => {
            const file = entry.checkpoint.files.find(item => item.path === row.dataset.key);
            if (!file) return;
            event.preventDefault();
            openMenu(event, changedFileItems(entry, file));
        }));
        return row;
    }

    function changedFileState(file) {
        if (file.restored) return tr('codeStudio.changedReset', 'reset');
        const kind = { created: tr('codeStudio.changedNew', 'new'), deleted: tr('codeStudio.changedDeleted', 'deleted'), moved: tr('codeStudio.changedMoved', 'was {{path}}', { path: signText(searchResultLabel(file.from)) }) }[file.kind] || '';
        const since = file.mixed ? tr('codeStudio.changedMixed', 'also changed by others') : file.stale ? tr('codeStudio.changedSince', 'changed since then') : '';
        return [kind, since].filter(Boolean).join(', ');
    }

    // Why the file could not be reset.
    function changedFileReason(entry, file) {
        const code = entry.failed.get(file.path);
        if (file.restored) return '';
        if (!file.restorable) return errorText(aiError('checkpoint_content_missing', 409));
        if (!code) return '';
        if (code === 'skipped' && Array.from(entry.failed.values()).some(CHECKPOINT_MODEL.isLost)) return tr('codeStudio.resetNotReached', 'Not reset: the connection broke before it was its turn.');
        return errorText(aiError(code, 409));
    }

    function drawChangedFile(entry, row, file) {
        const [open, back, why] = row.children;
        const [badge, name, what, numbers] = open.children;
        const label = signText(searchResultLabel(file.path));
        if (badge.dataset.path !== file.path) {
            badge.dataset.path = file.path;
            badge.innerHTML = fileBadge(file.path);
        }
        if (HIDDEN_SIGNS.has(baseName(file.path))) setSignText(name.firstElementChild, baseName(file.path));
        else drawFileName(name.firstElementChild, baseName(file.path));
        const folder = CHECKPOINT_MODEL.folderFor(searchResultLabel(file.path), entry.checkpoint.files.flatMap(item => [item.path, item.from]).filter(Boolean).map(path => searchResultLabel(path)));
        setText(name.lastElementChild, signText(folder));
        row.dataset.state = file.restored ? 'reset' : file.kind;
        const words = changedFileState(file);
        setText(what, words);
        what.dataset.csTone = file.stale || file.mixed ? 'warning' : 'muted';
        setAttribute(open, 'title', [label, words].filter(Boolean).join('\n'));
        drawLineNumbers(numbers, file.restored || file.added === null ? null : file);
        const { reason } = checkpointResetItem(entry, file);
        const action = tr('codeStudio.resetFile', 'Reset this file…');
        back.hidden = file.restored || !file.restorable;
        setAttribute(back, 'aria-disabled', reason || entry.busy ? 'true' : null);
        setAttribute(back, 'title', reason || action);
        setAttribute(back, 'aria-label', `${action} ${label}`);
        const text = changedFileReason(entry, file);
        setText(why, text);
        why.hidden = !text;
    }

    function changedFileItems(entry, file) {
        const gone = (file.kind === 'deleted') !== file.restored && file.kind !== 'changed';
        return [
            { id: 'compare', label: tr('codeStudio.timelineAuraNow', 'Compare the file before the task with now'), icon: 'compare', run: () => reviewChanges(entry, file.path) },
            { id: 'aura', label: tr('codeStudio.timelineAuraChanges', 'Show the changes by Aura'), icon: 'diff', run: () => openCheckpointDiff(entry.id, file, { after: true, preview: true }) },
            { id: 'open', label: tr('codeStudio.gitOpenFile', 'Open file'), icon: 'file', disabled: gone, reason: tr('codeStudio.diffFileGone', 'The file is deleted'), run: () => openFile(file.path, true) },
            { type: 'separator' },
            checkpointResetItem(entry, file)
        ];
    }

    /* ---- What there is to say about it ---- */

    // [{ key, text, tone, action }] below the files.
    function changeNotes(entry, now) {
        const { checkpoint, trouble, failed } = entry;
        const lines = [];
        const add = (key, text, more) => lines.push({ key, text, ...more });
        const again = trouble && trouble.again && { label: tr('codeStudio.tryAgain', 'Try again'), run: trouble.again };
        if (trouble && trouble.error) {
            const lost = trouble.error.code !== 'answer_lost' && (CHECKPOINT_MODEL.isLost(trouble.error.code) || !trouble.error.status);
            const why = errorText(trouble.error);
            const says = why.includes(hostOrContainerText()); // "No connection to dev@host" needs nothing in front of it.
            add('trouble', [lost && !says ? tr('codeStudio.changesLost', 'The connection is lost.') : '', why].filter(Boolean).join(' '), { tone: 'warning', action: again });
        } else if (trouble && now === 'changed') {
            const count = CHECKPOINT_MODEL.openFiles(checkpoint).filter(file => failed.has(file.path)).length;
            add('trouble', count === 1 ? tr('codeStudio.resetLeftOne', 'One file could not be reset.') : tr('codeStudio.resetLeft', '{{count}} files could not be reset.', { count: formatNumber(count) }), { tone: 'warning', action: again });
        }
        if (!checkpoint || entry.over) return lines;
        const { unlisted } = checkpoint;
        const texts = {
            unlisted: () => (unlisted === 1 ? tr('codeStudio.changesUnlistedOne', 'One more file was changed than fits here. It cannot be reset.')
                : tr('codeStudio.changesUnlisted', '{{count}} more files were changed than fit here. They cannot be reset.', { count: formatNumber(unlisted) })),
            truncated: () => tr('codeStudio.changesTruncated', 'Not everything could be recorded. What is missing here cannot be reset.'),
            interrupted: () => tr('codeStudio.changesInterrupted', 'The task broke off. What Aura did last may be missing here.'),
            uncompared: () => tr('codeStudio.changesUncompared', 'The workspace does not answer. Nobody knows whether these files were changed since then.')
        };
        CHECKPOINT_MODEL.notesOf(checkpoint).forEach(name => add(name, texts[name]()));
        if (now === 'empty' && checkpoint.commands) add('commands', tr('codeStudio.changesCommands', 'Commands ran. What they do outside the project, Aura does not see.'));
        return lines;
    }

    function createChangeNote() {
        const line = document.createElement('p');
        line.append(document.createElement('span'), studioButton('cs-btn is-small', () => { if (line.csRun) line.csRun(); }));
        return line;
    }

    function drawChangeNote(line, { text, tone, action }) {
        const [words, button] = line.children;
        setText(words, text);
        setAttribute(line, 'data-tone', tone || null);
        setAttribute(line, 'role', tone ? 'alert' : null);
        button.hidden = !action;
        line.csRun = action ? action.run : null;
        if (action) setText(button, action.label);
    }

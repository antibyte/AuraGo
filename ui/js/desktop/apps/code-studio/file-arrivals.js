    // Things that arrive in a folder, moved or uploaded, and the question that comes when a name is taken already: replace,
    // keep both or skip. Whether a name is taken decides the server, in the same step that would take it. So nothing is
    // replaced that appeared a moment ago, and no folder is read before. What the tree shows is asked about at once, what
    // only the server knows after it has refused. The rules are in file-move-model.js.

    // items: [{ name, folder, type, size?, modified?, ... }]. send({ item, to, replaces }) moves or uploads one; what it
    // throws goes to failed(step, error), unless the name is taken or the window has left the workspace.
    // Resolves with the number of items the user wanted to skip. Those that are neither sent nor skipped nor failed were left
    // alone, because the user gave up or stopped, or because the workspace was changed.
    async function bringIntoFolders(target, job, items, { send, failed, parallel = 1 }) {
        const ask = requestsOf(target);
        const going = () => ask.here() && canWrite(target) && !job.stopped;
        const plan = FILE_MOVES.newArrivals(items, folder => target.treeCache[folder]);
        let skipped = 0;
        while (plan.waiting() && going()) {
            for (let conflicts = plan.conflicts(); conflicts.length; conflicts = plan.conflicts()) {
                job.asks(true);
                const answered = await askAboutTakenNames(target, conflicts);
                job.asks(false);
                if (!answered) return skipped;
                skipped += conflicts.filter(conflict => conflict.answer === 'skip').length;
            }
            const refusedIn = new Set();
            await treeInParallel(plan.steps(), going, async step => {
                try {
                    await send(step);
                } catch (err) {
                    if (err.code === 'workspace_changed' || job.stopped) return;
                    if (err.code === 'file_exists') {
                        plan.refused(step, err.body && err.body.type);
                        refusedIn.add(step.item.folder);
                        return;
                    }
                    failed(step, err);
                }
                job.step();
            }, parallel);
            // For the question: how old and how large is what is there, and which names are free.
            for (const folder of refusedIn) {
                const listing = going() ? await ask(() => apiClient.files(folder)).catch(() => null) : null;
                plan.learn(folder, listing && listing.files || []);
            }
        }
        return skipped;
    }

    // Asks for one after the other, until an answer is meant for all of them. False when the user gave up. Only files can be
    // replaced, so "replace all" still asks about folders.
    async function askAboutTakenNames(target, conflicts) {
        const ask = requestsOf(target);
        const files = conflicts.filter(({ item, old }) => FILE_MOVES.canReplace(item, old));
        const outlook = files.length ? await ask(() => removalOutlook(files.map(({ old }) => ({ path: old.path, size: old.size })))).catch(() => '') : '';
        let rule = '';
        for (const [index, conflict] of conflicts.entries()) {
            if (!ask.here()) return false;
            const replaceable = files.includes(conflict);
            if (!rule || (rule === 'replace' && !replaceable)) {
                const { id, all } = await runWithInstance(target, () => askTakenName(conflict, { outlook: replaceable ? outlook : '', replaceable, left: conflicts.length - index - 1 }));
                if (id === 'cancel') return false;
                conflict.answer = id;
                if (all) rule = id;
            } else {
                conflict.answer = rule;
            }
        }
        return true;
    }

    function askTakenName({ item, old }, { outlook, replaceable, left }) {
        const folder = parentPath(old.path);
        const vars = { name: old.name, folder: folder === WORKSPACE_ROOT ? projectName() : baseName(folder) };
        const facts = entry => [entry.type === 'directory' ? tr('codeStudio.folder', 'Folder') : Number.isFinite(entry.size) ? formatBytes(entry.size) : tr('codeStudio.file', 'File'),
            entry.modified ? gitRelativeDate(entry.modified) : ''].filter(Boolean).join(', ');
        const unsaved = replaceable && state.openTabs.some(tab => tab.path === old.path && tab.modified);
        const text = [
            !replaceable && item.type === 'directory' ? tr('codeStudio.takenFolder', 'Folders are not merged.') : '',
            unsaved ? tr('codeStudio.takenUnsaved', 'It is open and has changes that are not saved.') : '',
            outlook ? tr('codeStudio.takenOutlook', 'If you replace it: {{outlook}}', { outlook }) : ''
        ].filter(Boolean).join(' ');
        const button = (id, tone, label) => `<button type="button" class="cs-btn${tone}" data-choice="${id}"><span>${esc(label)}</span></button>`;
        return openStudioDialog({
            role: 'alertdialog', className: 'cs-ask cs-taken', cancelValue: { id: 'cancel' },
            markup: `<h2 class="cs-ask-title" data-dialog-title>${esc(tr('codeStudio.takenTitle', '{{name}} is already in {{folder}}', vars))}</h2>
                <dl class="cs-taken-facts"><div><dt>${esc(tr('codeStudio.takenOld', 'There now'))}</dt><dd>${esc(facts(old))}</dd></div><div><dt>${esc(tr('codeStudio.takenNew', 'New'))}</dt><dd>${esc(facts(item))}</dd></div></dl>
                ${text ? `<p data-dialog-text>${esc(text)}</p>` : ''}
                ${left ? `<label class="cs-taken-all"><input type="checkbox"><span>${esc(left === 1 ? tr('codeStudio.takenAllOne', 'Do the same with the other name that is taken') : tr('codeStudio.takenAll', 'Do the same with the other {{count}} names that are taken', { count: formatNumber(left) }))}</span></label>` : ''}
                <div class="cs-modal-actions">${replaceable ? button('replace', ' is-danger', tr('codeStudio.takenReplace', 'Replace')) : ''}${button('skip', '', tr('codeStudio.takenSkip', 'Skip'))}${button('keep', ' is-primary', tr('codeStudio.takenKeep', 'Keep both'))}${button('cancel', ' is-ghost', tr('desktop.cancel', 'Cancel'))}</div>`,
            wire(box, close) {
                const all = box.querySelector('input');
                box.querySelectorAll('[data-choice]').forEach(element => element.addEventListener('click', () => close({ id: element.dataset.choice, all: !!all && all.checked })));
                box.querySelector('[data-choice="keep"]').focus(); // Enter on a dialog nobody has read does no harm.
            }
        });
    }

    /* ---- What was replaced ---- */

    // Another text lies at these paths. Tabs that show them read them again; unsaved text stays and the tab says what happened.
    function filesWereReplaced(workspaceId, paths) {
        windowsOnWorkspace(workspaceId).forEach(instance => {
            instance.openTabs.filter(tab => isSourceTab(tab) && paths.includes(tab.path)).forEach(tab => { reloadCleanTabFromDisk(instance, tab); });
        });
    }

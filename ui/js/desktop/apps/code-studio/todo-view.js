    // The view "Tasks in the code" of the left dock: a filter, a switch for each tag, and below them the tasks by file. The
    // list comes from todo-store.js, what is shown of it from todo-model.js. The rows are those of the search and the
    // problems (.cs-search-list), the tags are a setting.

    const TASK_TONES = { FIXME: 'danger', BUG: 'danger', XXX: 'danger', TODO: 'warning' };

    // What the user has chosen in the list. It lasts as long as the window. at: the task that was opened last. While words are
    // in the filter, files are folded for themselves, so nothing that was found is hidden by a file folded before.
    function codeTaskChoice() {
        if (!state.codeTaskChoice) state.codeTaskChoice = { query: '', hidden: new Set(), folded: new Set(), foldedHits: new Set(), at: '' };
        return state.codeTaskChoice;
    }

    function foldedTaskFiles() {
        const { query, folded, foldedHits } = codeTaskChoice();
        return query.trim() ? foldedHits : folded;
    }

    function taskTone(tag) { return TASK_TONES[tag] || 'info'; }
    function taskKey(task) { return `${task.path}:${task.line}`; }
    function taskPlaceLabel(task) { return `${searchResultLabel(task.path)}:${task.line}`; }
    function taskWords() { return PALETTE_MODEL.fold(codeTaskChoice().query).split(/\s+/).filter(Boolean); }
    function noTaskText() { return tr('codeStudio.tasksNone', 'No open tasks'); }

    function shownCodeTasks() {
        return TODO_MODEL.findTasks(codeTasks().files, { words: taskWords(), hidden: codeTaskChoice().hidden, fold: PALETTE_MODEL.fold });
    }

    registerView({
        id: 'tasks', dock: 'left', order: 60, icon: 'todo',
        title: () => tr('codeStudio.tasks', 'Tasks'),
        heading: () => tr('codeStudio.tasksInCode', 'Tasks in the code'),
        mount: mountCodeTasks
    });

    // While the tasks are not known yet, stepping reads them first.
    function mayStepCodeTasks() { return !codeTasks().known || codeTasks().files.length > 0; }

    registerStudioCommands('view', [
        ['tasks-panel', () => tr('codeStudio.tasksInCode', 'Tasks in the code'), {
            icon: 'todo', words: ['todo', 'fixme', 'hack', 'todo tree', 'task list', 'aufgaben', 'offene aufgaben', 'aufgabenliste'], checked: () => viewIsVisible('tasks'), run: () => toggleView('tasks')
        }]
    ]);
    registerStudioCommands('go', [
        ['task-next', () => tr('codeStudio.taskNext', 'Next task in the code'), {
            icon: 'change-next', repeats: true, words: ['next todo', 'next fixme', 'nächstes todo', 'nächste aufgabe'], why: () => noTaskText(), when: () => mayStepCodeTasks(), run: () => stepCodeTask(1)
        }],
        ['task-previous', () => tr('codeStudio.taskPrevious', 'Previous task in the code'), {
            icon: 'change-previous', repeats: true, words: ['previous todo', 'vorheriges todo', 'vorherige aufgabe'], why: () => noTaskText(), when: () => mayStepCodeTasks(), run: () => stepCodeTask(-1)
        }]
    ]);

    /* ---- The view ---- */

    function mountCodeTasks(host) {
        const filter = tr('codeStudio.tasksFilter', 'Filter tasks');
        const clear = tr('codeStudio.clearFilter', 'Clear the filter');
        host.classList.add('cs-tasks');
        host.dataset.tasks = '';
        host.innerHTML = `<div class="cs-tasks-bar">
                <div class="cs-field">${csIcon('filter', 14)}<input type="text" data-tasks-filter placeholder="${esc(filter)}" aria-label="${esc(filter)}" spellcheck="false" autocomplete="off" autocapitalize="off" enterkeyhint="search"><button type="button" class="cs-iconbtn is-small" data-tasks-clear title="${esc(clear)}" aria-label="${esc(clear)}" hidden>${csIcon('close', 12)}</button></div>
                <div class="cs-tasks-tags" role="group" aria-label="${esc(tr('codeStudio.tasksTags', 'Tags that are shown'))}"></div>
            </div>
            <div class="cs-tasks-summary" role="status"></div>
            <div class="cs-tasks-hint" data-tasks-hint hidden></div>
            <div class="cs-tasks-scroll cs-scroll"><div class="cs-search-list cs-tasks-list" role="treegrid" aria-label="${esc(tr('codeStudio.tasksInCode', 'Tasks in the code'))}"></div></div>
            <div class="cs-empty" data-tasks-empty tabindex="-1" hidden></div>`;
        const input = host.querySelector('[data-tasks-filter]');
        const tags = host.querySelector('.cs-tasks-tags');
        input.addEventListener('input', bind(() => filterCodeTasks(input.value)));
        input.addEventListener('keydown', bind(onTaskFilterKey));
        host.querySelector('[data-tasks-clear]').addEventListener('click', bind(() => {
            filterCodeTasks('');
            input.focus();
        }));
        tags.addEventListener('keydown', bind(event => moveInToolbar(event, tags, 'button')));
        tags.addEventListener('contextmenu', bind(event => {
            const chip = event.target.closest('[data-task-tag]');
            if (!chip) return;
            event.preventDefault();
            openMenu(event, () => taskTagMenu(chip.dataset.taskTag));
        }));
        state.codeTaskView = {
            host, input, tags, drawn: '',
            list: createRowList(host.querySelector('.cs-tasks-list'), {
                scroller: host.querySelector('.cs-tasks-scroll'),
                sticky: item => item.kind === 'file',
                kind: item => item.kind,
                create: createTaskRow,
                update: updateTaskRow,
                activate: activateTaskRow,
                menu: (event, item) => openMenu(event, () => taskRowMenu(item)),
                key: onTaskRowKey,
                leave: step => { if (step < 0) input.focus(); }
            })
        };
        // The file of a double click stays open, like one in the tree.
        host.querySelector('.cs-tasks-list').addEventListener('pointerover', bind(explainTaskRow));
        host.querySelector('.cs-tasks-list').addEventListener('dblclick', bind(event => { if (event.target.closest('.cs-task')) keepTab(); }));
        codeTasksOpened();
        renderCodeTasks();
        return {
            update() {
                codeTasksOpened();
                renderCodeTasks();
            },
            focus: focusCodeTasks,
            actions: codeTaskActions,
            dispose() {
                state.codeTaskView.list.dispose();
                state.codeTaskView = null;
            }
        };
    }

    // The list, or what stands in its place. While the files are read that is only a sentence; the list takes the keyboard
    // from it. Never the field: with a finger it would bring up the keyboard of the screen.
    function focusCodeTasks() {
        const { host, list } = state.codeTaskView;
        const empty = host.querySelector('[data-tasks-empty]');
        if (list.items.length) list.focus(list.active);
        else (empty.querySelector('button') || empty).focus({ preventScroll: true });
    }

    function codeTaskActions() {
        const { loading, files } = codeTasks();
        const folded = foldedTaskFiles();
        const all = files.length > 0 && files.every(file => folded.has(file.path));
        return [
            { id: 'tags', icon: 'settings', title: tr('codeStudio.tasksChangeTags', 'Change the tags…'), run: changeTaskTags },
            {
                id: 'fold', icon: all ? 'expand-all' : 'collapse-all', disabled: !files.length, title: all ? tr('codeStudio.expandAll', 'Expand all') : tr('codeStudio.collapseAll', 'Collapse all'),
                run() {
                    folded.clear();
                    if (!all) files.forEach(file => folded.add(file.path));
                    renderCodeTasks();
                }
            },
            { id: 'refresh', icon: loading ? 'loading' : 'refresh', disabled: !!loading, title: tr('codeStudio.refresh', 'Refresh'), run: () => { refreshCodeTasks(); } }
        ];
    }

    function filterCodeTasks(query) {
        Object.assign(codeTaskChoice(), { query, foldedHits: new Set() });
        const { host } = state.codeTaskView;
        host.querySelector('.cs-tasks-scroll').scrollTop = 0;
        renderCodeTasks();
    }

    // Down goes into the list, Enter to the first task.
    function onTaskFilterKey(event) {
        const { list, input } = state.codeTaskView;
        if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || !['Escape', 'Enter', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'ArrowDown') list.focus(0);
        else if (event.key === 'Enter') openCodeTask((list.items.find(item => item.task) || {}).task, { keep: true });
        else if (input.value) filterCodeTasks('');
        else focusEditor();
    }

    /* ---- The switches for the tags ---- */

    function toggleTaskTag(tag, only) {
        const choice = codeTaskChoice();
        const { tags } = codeTaskTags();
        if (only) choice.hidden = new Set(taskTagIsAlone(tag) ? [] : tags.filter(other => other !== tag));
        else if (!choice.hidden.delete(tag)) choice.hidden.add(tag);
        renderCodeTasks();
    }

    function taskTagIsAlone(tag) {
        const { hidden } = codeTaskChoice();
        return codeTaskTags().tags.every(other => hidden.has(other) === (other !== tag));
    }

    function taskTagMenu(tag) {
        const { hidden } = codeTaskChoice();
        return [
            { label: tr('codeStudio.tasksOnly', 'Only {{tag}}', { tag }), icon: 'filter', disabled: taskTagIsAlone(tag), run: () => toggleTaskTag(tag, true) },
            { label: tr('codeStudio.tasksAllTags', 'Show all tags'), disabled: !codeTaskTags().tags.some(other => hidden.has(other)), run: showAllTaskTags },
            { type: 'separator' },
            { label: tr('codeStudio.tasksChangeTags', 'Change the tags…'), icon: 'settings', run: changeTaskTags }
        ];
    }

    function showAllTaskTags() {
        codeTaskChoice().hidden.clear();
        renderCodeTasks();
    }

    function renderTaskTags(counts) {
        const { tags: host } = state.codeTaskView;
        const { hidden } = codeTaskChoice();
        const modifier = shortcutText('Ctrl+X').replace(/\W?X$/, '');
        syncChildren(host, codeTaskTags().tags.map(tag => ({ key: tag })), ({ key }) => {
            const chip = studioButton('cs-chip cs-task-chip', event => toggleTaskTag(key, event.ctrlKey || event.metaKey));
            chip.dataset.taskTag = key;
            chip.innerHTML = '<b></b><span class="cs-task-count"></span>';
            chip.firstChild.dataset.csTone = taskTone(key);
            chip.firstChild.textContent = key;
            return chip;
        }, (chip, { key }) => {
            const count = counts.get(key) || 0;
            setText(chip.lastChild, formatNumber(count));
            setAttribute(chip, 'aria-pressed', String(!hidden.has(key)));
            setAttribute(chip, 'aria-label', `${key}, ${formatNumber(count)}`);
            setAttribute(chip, 'title', `${hidden.has(key) ? tr('codeStudio.problemsShow', 'Hidden. Click to show them') : tr('codeStudio.problemsHide', 'Click to hide them')}\n${tr('codeStudio.tasksOnlyHint', 'With {{key}}: only {{tag}}', { key: modifier, tag: key })}`);
            chip.classList.toggle('is-none', !count);
        });
        keepOneTabStop(host, 'button');
    }

    /* ---- Rows ---- */

    function createTaskRow(item) {
        const row = document.createElement('div');
        row.setAttribute('role', 'row');
        if (item.kind === 'file') {
            row.className = 'cs-row cs-search-file';
            row.innerHTML = `<span class="cs-search-main" role="gridcell"><span class="cs-search-fold">${csIcon('chevron-down', 12)}</span><i></i><strong></strong><span class="cs-row-label"></span></span><span class="cs-count" role="gridcell"></span>`;
            return row;
        }
        row.className = 'cs-row cs-task';
        row.innerHTML = '<span class="cs-task-tag" role="gridcell"></span><span class="cs-task-text" role="gridcell"></span><span class="cs-task-line" role="gridcell"></span>';
        return row;
    }

    function updateTaskRow(row, item) {
        setAttribute(row, 'aria-level', item.kind === 'file' ? 1 : 2);
        if (item.kind === 'file') {
            const label = searchResultLabel(item.path);
            setAttribute(row, 'aria-expanded', String(item.open));
            const badge = fileBadge(item.path);
            if (row.csBadge !== badge) {
                row.csBadge = badge;
                row.querySelector('.cs-search-fold').nextElementSibling.outerHTML = badge;
            }
            drawFileName(row.querySelector('strong'), baseName(item.path));
            setText(row.querySelector('.cs-row-label'), label.includes('/') ? label.slice(0, label.lastIndexOf('/')) : '');
            setText(row.querySelector('.cs-count'), formatNumber(item.count));
            return;
        }
        const { task, words } = item;
        const [tag, text, line] = row.children;
        row.classList.toggle('is-active', item.key === codeTaskChoice().at);
        setText(tag, task.tag);
        setAttribute(tag, 'data-cs-tone', taskTone(task.tag));
        setText(line, String(task.line));
        const pieces = (value, name) => TODO_MODEL.markWords(value, words, PALETTE_MODEL.fold).map(part => [part.hit ? 'MARK' : name, part.text]);
        drawTaskPieces(text, [
            ...(task.author ? [...pieces(task.author, 'SPAN'), ['SPAN', ': ']] : []),
            ...(task.text || task.code ? pieces(task.text || task.code, '#text') : [['EM', tr('codeStudio.taskNoText', 'without text')]])
        ]);
        text.classList.toggle('is-code', !task.text && !!task.code);
    }

    // The text of a row in pieces: [name of the node, text]. With every key in the filter all rows get other marks, and an
    // element that is made anew costs far more than one that gets another text. So the nodes that fit are used again.
    function drawTaskPieces(host, pieces) {
        let next = host.firstChild;
        pieces.forEach(([name, text]) => {
            let node = next;
            while (node && node.nodeName !== name) node = node.nextSibling;
            while (node && next !== node) {
                const wrong = next;
                next = next.nextSibling;
                wrong.remove();
            }
            if (!node) node = host.insertBefore(name === '#text' ? document.createTextNode('') : document.createElement(name), next);
            setText(node, text);
            next = node.nextSibling;
        });
        while (next) {
            const wrong = next;
            next = next.nextSibling;
            wrong.remove();
        }
    }

    // The place and the whole text, when the pointer comes. Set for every row at once it would cost more than the rest.
    function explainTaskRow(event) {
        const row = event.target.closest('.cs-search-file, .cs-task');
        const item = row && state.codeTaskView && state.codeTaskView.list.items.find(entry => entry.key === row.dataset.key);
        if (item) setAttribute(row, 'title', item.task ? `${taskPlaceLabel(item.task)}\n${taskSentence(item.task)}` : searchResultLabel(item.path));
    }

    function taskSentence(task) {
        return `${task.tag}${task.author ? `(${task.author})` : ''}${task.text ? ': ' + task.text : ''}`;
    }

    // A click shows the place, Enter opens the file to stay.
    function activateTaskRow(item, event) {
        if (item.kind === 'file') foldTaskFile(item.path, !item.open);
        else openCodeTask(item.task, { keep: event.type === 'keydown' });
    }

    function foldTaskFile(path, open) {
        if (open) foldedTaskFiles().delete(path);
        else foldedTaskFiles().add(path);
        renderCodeTasks();
    }

    // Like in a tree: Left folds or goes to the head, Right unfolds. Space shows a task and stays in the list.
    function onTaskRowKey(event, item, index) {
        const { list, input } = state.codeTaskView;
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
        if (event.key === 'Escape') {
            input.focus();
            return true;
        }
        if (event.key === ' ') {
            if (item.kind === 'file') foldTaskFile(item.path, !item.open);
            else openCodeTask(item.task).then(bind(() => { if (state.codeTaskView) list.focus(list.items.findIndex(row => row.key === item.key)); }));
            return true;
        }
        if (event.key === 'ArrowLeft') {
            if (item.kind !== 'file') list.focus(list.items.findLastIndex((row, at) => at < index && row.kind === 'file'));
            else if (item.open) foldTaskFile(item.path, false);
            return true;
        }
        if (event.key === 'ArrowRight' && item.kind === 'file' && !item.open) {
            foldTaskFile(item.path, true);
            return true;
        }
        return false;
    }

    function taskRowMenu(item) {
        const { path, task } = item;
        const copy = { label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', run: () => copyTextToClipboard(task ? taskPlaceLabel(task) : searchResultLabel(path)) };
        if (!task) return [{ label: item.open ? tr('codeStudio.collapse', 'Collapse') : tr('codeStudio.expand', 'Expand'), run: () => foldTaskFile(path, !item.open) }, copy];
        return [
            { label: tr('codeStudio.openPlace', 'Open the place'), icon: 'file', run: () => openCodeTask(task, { keep: true }) },
            { label: tr('codeStudio.openToSide', 'Open to the Side'), icon: 'split-right', run: () => openCodeTask(task, { side: true }) },
            { type: 'separator' },
            { label: tr('codeStudio.taskForAura', 'Let Aura do it'), icon: 'aura', run: () => giveTaskToAura(task) },
            { type: 'separator' },
            copy,
            { label: tr('codeStudio.taskCopy', 'Copy the text'), icon: 'copy', run: () => copyTextToClipboard(taskSentence(task)) },
            { type: 'separator' },
            { label: tr('codeStudio.tasksOnly', 'Only {{tag}}', { tag: task.tag }), icon: 'filter', disabled: taskTagIsAlone(task.tag), run: () => toggleTaskTag(task.tag, true) }
        ];
    }

    // Only written into the field of Aura: the user looks at it and sends it.
    function giveTaskToAura(task) {
        const { path, line } = task;
        askAura({
            text: tr('codeStudio.taskAuraAttached', 'Do the attached task and take the comment out afterwards.'),
            attachments: [{ kind: 'problem', path, from: line, to: line, label: `${baseName(path)}:${line}`, text: taskSentence(task) }]
        });
    }

    /* ---- The view around the rows ---- */

    function renderCodeTasks() {
        const view = state && state.codeTaskView;
        if (!view || !viewIsVisible('tasks')) return; // It catches up when it is shown.
        const entry = codeTasks();
        if (entry.stale && !entry.loading) {
            refreshCodeTasks(); // draws
            return;
        }
        const { host, input, list } = view;
        const scroller = host.querySelector('.cs-tasks-scroll');
        const inside = host.contains(document.activeElement);
        const { query } = codeTaskChoice();
        const folded = foldedTaskFiles();
        const words = taskWords();
        const total = TODO_MODEL.countTasks(entry.files);
        const { files, counts, shown } = shownCodeTasks();
        const longest = Math.max(4, ...Array.from(counts.keys(), tag => Array.from(tag).length));
        host.style.setProperty('--cs-task-tag', Math.min(12, longest) + 'ch');
        if (input.value !== query) input.value = query;
        host.querySelector('[data-tasks-clear]').hidden = !query;
        host.querySelector('.cs-tasks-bar').hidden = !total;
        renderTaskTags(counts);
        renderTaskSummary(host.querySelector('.cs-tasks-summary'), total, shown, files.length);
        renderTaskHint(host.querySelector('[data-tasks-hint]'), entry, total);
        scroller.hidden = !files.length;
        // Last, because the list measures its place: what changes above it afterwards would have to be laid out twice.
        list.set(files.flatMap(file => {
            const open = !folded.has(file.path);
            const head = { key: file.path, kind: 'file', path: file.path, count: file.tasks.length, open };
            return open ? [head, ...file.tasks.map(task => ({ key: taskKey(task), kind: 'task', path: file.path, task, words }))] : [head];
        }));
        renderNoTasks(host.querySelector('[data-tasks-empty]'), entry, total, shown);
        // What had the keyboard can be gone or hidden now.
        if (inside && (!host.contains(document.activeElement) || document.activeElement.closest('[hidden]'))) focusCodeTasks();
        const drawn = [!!entry.loading, !!files.length, folded.size].join();
        if (view.drawn === drawn) return;
        view.drawn = drawn;
        refreshHeads();
    }

    function renderTaskSummary(element, total, shown, files) {
        const all = shown === total;
        setText(element, !total ? '' : all ? countedText('codeStudio.tasksCount', ['1 task', '{{count}} tasks in 1 file', '{{count}} tasks in {{files}} files'], total, files)
            : tr('codeStudio.tasksShown', '{{shown}} of {{count}} tasks', { shown: formatNumber(shown), count: formatNumber(total) }));
        element.hidden = !total;
    }

    // What the user has to know about the list: that it is old, that it is not complete, or that it can hold too much.
    function renderTaskHint(element, { error, known, cut, loose }, total) {
        const lines = [
            error && known && tr('codeStudio.tasksOld', 'Not up to date: {{reason}}', { reason: errorText(error) }),
            cut && tr('codeStudio.tasksCut', 'There were too many places to read all of them. Some tasks can be missing.'),
            loose && total && tr('codeStudio.tasksLoose', 'Without Git, tasks from ignored folders can be here too.')
        ].filter(Boolean);
        element.hidden = !lines.length;
        setAttribute(element, 'data-cs-tone', error && known ? 'danger' : null);
        setText(element, lines.join('\n'));
    }

    // Nothing in the list: because it is being read, could not be read, nothing is there, or the filter hides everything.
    function renderNoTasks(empty, { known, error, loading }, total, shown) {
        const why = shown ? '' : !known && loading ? 'reading' : !known && error ? 'failed ' + errorText(error) : total ? 'filter' : known ? 'none ' + codeTaskTags().text : 'reading';
        empty.hidden = !why;
        if (empty.dataset.shown === why) return;
        empty.dataset.shown = why;
        const action = (label, run) => {
            const actions = document.createElement('div');
            const button = studioButton('cs-btn is-small', run);
            actions.className = 'cs-empty-actions';
            button.textContent = label;
            actions.append(button);
            empty.append(actions);
        };
        setAttribute(empty, 'role', why.startsWith('failed') ? 'alert' : null);
        if (why === 'reading') {
            empty.innerHTML = `<span class="cs-loader" aria-hidden="true"></span><div class="cs-empty-hint" role="status">${esc(tr('codeStudio.tasksReading', 'Looking for tasks in the files…'))}</div>`;
        } else if (why === 'filter') {
            empty.innerHTML = emptyPageParts('filter', '', tr('codeStudio.tasksFiltered', 'The filter hides all tasks'));
            action(tr('codeStudio.clearFilter', 'Clear the filter'), () => {
                codeTaskChoice().hidden.clear();
                filterCodeTasks('');
                focusCodeTasks();
            });
        } else if (why.startsWith('failed')) {
            empty.innerHTML = emptyPageParts('error', tr('codeStudio.tasksFailed', 'The tasks could not be read'), errorText(error));
            action(tr('codeStudio.tryAgain', 'Try again'), () => { refreshCodeTasks(); });
        } else if (why) {
            empty.innerHTML = emptyPageParts('todo', noTaskText(), tr('codeStudio.tasksNoneHint', 'Comments that begin with one of these words are listed here: {{tags}}', { tags: codeTaskTags().text }));
            action(tr('codeStudio.tasksChangeTags', 'Change the tags…'), changeTaskTags);
        } else empty.replaceChildren();
    }

    /* ---- Opening ---- */

    // keep: the file gets a tab that stays, otherwise the one for looking. side: beside the file that is open.
    async function openCodeTask(task, { keep = false, side = false } = {}) {
        const target = state;
        if (!task) return;
        codeTaskChoice().at = taskKey(task);
        if (state.codeTaskView) state.codeTaskView.list.refresh();
        const previous = activeTab();
        const show = tab => {
            const document = tabDocument(tab);
            const lines = document && document.lines ? null : String(document || '').split('\n');
            const line = TODO_MODEL.currentLine(task, lines ? lines.length : document.lines, number => (lines ? lines[number - 1] : document.line(number).text));
            jumpToLine(line, task.column, previous === tab);
            const view = focusedEditorView(tab);
            if (!view || !view.state || !view.state.doc) return;
            const { from } = view.state.selection.main;
            view.dispatch({ selection: { anchor: from, head: Math.min(from + task.tag.length, view.state.doc.lineAt(from).to) } });
        };
        try {
            if (side) {
                await openToSide(task.path);
                const tab = isLiveInstance(target) && runWithInstance(target, activeTab);
                if (tab && tab.path === task.path) runWithInstance(target, () => show(tab));
            } else await (keep ? openFile(task.path, true, show) : openFilePreview(task.path, show));
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
        }
    }

    // From the cursor to the next task of those the view shows, through all files and round and round.
    async function stepCodeTask(step) {
        const target = state;
        if (!codeTasks().known) await refreshCodeTasks();
        if (!isLiveInstance(target)) return;
        const opened = runWithInstance(target, () => {
            const { error, known } = codeTasks();
            const { files } = shownCodeTasks();
            const tab = activeTab();
            const view = isSourceTab(tab) ? focusedEditorView(tab) : null;
            const cursor = view && view.state && view.state.doc ? view.state.doc.lineAt(view.state.selection.main.head).number : 1;
            const task = TODO_MODEL.nextTask(files, isSourceTab(tab) ? { path: tab.path, line: cursor } : null, step);
            if (!task) {
                flashStatus(!known && error ? errorText(error) : noTaskText(), 5000);
                return null;
            }
            foldedTaskFiles().delete(task.path);
            const done = openCodeTask(task);
            renderCodeTasks();
            if (state.codeTaskView && viewIsVisible('tasks')) state.codeTaskView.list.reveal(taskKey(task));
            return done;
        });
        await opened;
    }

    /* ---- The setting ---- */

    // The settings with nothing but the tags, and the keyboard in their field.
    function changeTaskTags() {
        openEditorSettings();
        const page = state.settingsPage;
        const field = page && page.page.querySelector('[data-setting="taskTags"]');
        if (!field) return;
        page.input.value = taskTagsLabel();
        filterSettings(page);
        field.focus({ preventScroll: true });
        field.select();
    }

    function taskTagsLabel() { return tr('codeStudio.settingsTaskTags', 'Tags of tasks in the code'); }

    // A field with the words. They act when it is left or with Enter, because half a word would search the whole project.
    function taskTagsSetting() {
        return {
            textOf: value => value,
            build({ key, value, change, label }) {
                let field;
                let note;
                const take = () => {
                    const { text, refused } = TODO_MODEL.readTags(field.value);
                    setText(note, refused.length ? tr('codeStudio.settingsTaskTagsRefused', 'Left out: {{names}}. A tag begins with a letter, and there are at most 12.', { names: refused.join(', ') }) : '');
                    field.value = text;
                    if (text !== value()) change(text);
                };
                return {
                    words: ['TODO', 'FIXME', 'HACK', 'XXX', 'todo tree', 'Aufgaben'],
                    control() {
                        const element = document.createElement('div');
                        element.className = 'cs-task-tags-field';
                        element.innerHTML = '<div class="cs-field"><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"></div><span role="alert"></span>';
                        field = element.querySelector('input');
                        note = element.lastChild;
                        field.dataset.setting = key;
                        setAttribute(field, 'aria-label', label);
                        field.addEventListener('change', bind(take));
                        field.addEventListener('keydown', bind(event => { if (event.key === 'Enter' && !event.isComposing) take(); }));
                        return element;
                    },
                    update() {
                        if (document.activeElement !== field || !field.value) field.value = value();
                        setAttribute(field, 'aria-describedby', note.parentNode.getAttribute('aria-describedby'));
                    }
                };
            }
        };
    }

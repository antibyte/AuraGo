    // Threads and callers. Package D3. The rows: debug-stack-model.js.
    //   mountDebugStack(host) -> { show(sheet), draw(), load(), loadThreads(), focus(), dispose() }     host scrolls. sheet: see debug-view.js
    //   debugStackText(frames) -> text     the callers for the clipboard and for Aura

    const DEBUG_STACK = window.CodeStudioDebugStackModel;

    // Files of a package in the folder of the project are no code of the user either.
    function isOwnDebugFrame({ source, hint, path }) {
        return DAP_ADAPTERS.ownFrame([{ source: source || {}, presentationHint: hint }]) === 0 && !/\/(?:node_modules|site-packages|vendor|\.venv|venv)\//.test(path);
    }

    // npm and its like only start the program behind them.
    function debugProcesses(program) {
        const own = program.adapter === 'node' ? program.sessions.filter(({ parent, name, stops }) => parent && (stops.length || !DAP_ADAPTERS.isPackageManager(name))) : program.sessions;
        return own.map(({ id, name, stops, threads }) => ({ id, stops, threads, name: name || (threads[0] && threads[0].name) || program.label }));
    }

    // Go writes the whole path of a package before a function. The last part of it is the name that stands in the code.
    function debugFunctionName(program, name) {
        const own = program.adapter === 'go' ? name.replace(/^[^\s([]*\//, '') : name;
        return DEBUG_VALUES.coverText(own); // Some adapters write the arguments behind it.
    }

    function debugStackText(frames) {
        return DEBUG_VALUES.coverText(DEBUG_STACK.stackText(frames, ({ path, source, line }) => {
            const place = path || (source && (source.path || source.name)) || '';
            return place && line ? `${place}:${line}` : place;
        }));
    }

    function mountDebugStack(host) {
        host.innerHTML = '<div class="cs-debug-stack" role="tree"></div>';
        const box = host.firstElementChild;
        box.setAttribute('aria-label', tr('codeStudio.debugStack', 'Call stack'));
        const stack = { host, box, sheet: null, rows: [], typed: debugTyping() };
        stack.list = createRowList(box, {
            scroller: host, create: createStackRow, update: (element, row) => drawStackRow(stack, element, row), kind: ({ kind }) => kind,
            activate: (row, event) => activateStackRow(stack, row, event), key: (event, row, index) => keyInStack(stack, event, row, index), menu: (event, row) => openStackMenu(stack, event, row)
        });
        return {
            show(sheet) { stack.sheet = sheet; },
            draw: () => drawStack(stack),
            load: () => loadStacks(stack),
            loadThreads: () => loadThreads(stack),
            focus() {
                const at = stack.rows.findIndex(({ chosen }) => chosen);
                return stack.list.focus(at < 0 ? stack.list.active : at);
            },
            dispose: () => stack.list.dispose()
        };
    }

    function drawStack(stack) {
        const { sheet } = stack;
        const { program } = sheet;
        if (!program) {
            stack.rows = [];
            stack.list.set(stack.rows);
            return;
        }
        // What is there belongs to the last stop, until the callers of the next one are known.
        if (program.focus.frame) {
            sheet.focus = program.focus;
            sheet.processes = debugProcesses(program);
            // Whoever looks at another thread does not change which one stands at the top.
            if (!sheet.stopped || sheet.stopped.stops !== program.stops) {
                const { session = program.focus.session, thread = program.focus.thread } = program.stopped || {};
                sheet.stopped = { session, thread, stops: program.stops };
            }
        }
        const { adapter } = program;
        const { processes, stopped, stacks, open, shut, filter, focus } = sheet;
        stack.rows = DEBUG_STACK.stackRows({ adapter, processes, stopped, stacks, open, shut, filter, focus: focus || {}, isOwn: isOwnDebugFrame }).map(row => ({ ...row, parts: row.open !== undefined }));
        stack.list.set(stack.rows);
    }

    /* ---- What is asked ---- */

    // The callers of the thread that has stopped are known already, see loadDebugSheet(). Here are those of the threads that are open.
    function loadStacks(stack) {
        const { sheet } = stack;
        stack.rows.filter(({ kind, open }) => kind === 'thread' && open).forEach(({ process, thread }) => {
            const known = sheet.stacks.get(DEBUG_STACK.stackKey(process.id, thread));
            if (!known || known.round !== sheet.round) askForStack(stack, process, thread, 0);
        });
    }

    function askForStack(stack, process, thread, start) {
        const { sheet } = stack;
        const { round, program } = sheet;
        const key = DEBUG_STACK.stackKey(process.id, thread);
        const before = sheet.stacks.get(key);
        sheet.stacks.set(key, { frames: [], total: 0, note: null, ...before, round });
        program.stack(thread, { start, count: DEBUG_STACK.PAGE, session: process.id }).then(bind(answer => {
            if (sheet.round !== round || answer.why === 'old') return;
            const now = sheet.stacks.get(key);
            if (answer.ok) sheet.stacks.set(key, { frames: [...now.frames.slice(0, start), ...answer.value.frames], total: answer.value.total, note: '', round });
            else sheet.stacks.set(key, { ...now, note: answer.why === 'silent' ? 'silent' : answer.text || 'refused' });
            if (stack.sheet === sheet) drawStack(stack);
        }));
    }

    // The last question after a stop. Of a program with one thread it says that there is only one.
    function loadThreads(stack) {
        const { sheet } = stack;
        const { round, program } = sheet;
        const halted = debugProcesses(program).filter(({ stops }) => stops.length);
        halted.forEach(({ id }) => {
            program.threads(id).then(bind(answer => {
                if (!answer.ok || sheet.round !== round || stack.sheet !== sheet) return;
                drawStack(stack);
                loadStacks(stack);
            }));
        });
    }

    /* ---- Rows ---- */

    function createStackRow({ kind }) {
        const element = document.createElement('div');
        element.className = 'cs-row cs-debug-call';
        element.setAttribute('role', 'treeitem');
        element.dataset.kind = kind;
        const fold = ['process', 'others', 'thread'].includes(kind) ? `<span class="cs-debug-fold">${csIcon('chevron-right', 12)}</span>` : '';
        element.innerHTML = kind === 'filter' ? `<label class="cs-field cs-debug-filter">${csIcon('search', 13)}<input type="text" spellcheck="false" autocomplete="off" autocapitalize="off"></label>`
            : `${fold}<span class="cs-row-label"></span><span class="cs-row-end"></span>`;
        return element;
    }

    function othersText({ count, all }, adapter) {
        const vars = { count: formatNumber(count) };
        const one = count === 1;
        if (adapter === 'go') {
            if (all) return one ? tr('codeStudio.debugGoroutinesOne', '1 goroutine') : tr('codeStudio.debugGoroutines', '{{count}} goroutines', vars);
            return one ? tr('codeStudio.debugOtherGoroutinesOne', '1 more goroutine') : tr('codeStudio.debugOtherGoroutines', '{{count}} more goroutines', vars);
        }
        if (all) return one ? tr('codeStudio.debugThreadsOne', '1 thread') : tr('codeStudio.debugThreads', '{{count}} threads', vars);
        return one ? tr('codeStudio.debugOtherThreadsOne', '1 more thread') : tr('codeStudio.debugOtherThreads', '{{count}} more threads', vars);
    }

    function stackNoteText(note) {
        switch (note) {
            case null: return tr('codeStudio.loading', 'Loading…');
            case '': return tr('codeStudio.debugNothingFound', 'Nothing found');
            case 'running': return tr('codeStudio.debugStateRunning', 'Running');
            case 'silent': return tr('codeStudio.debugNoAnswer', 'No answer');
            case 'refused': return tr('codeStudio.debugNoCallers', 'The callers are not known');
            default: return note;
        }
    }

    // [text, right, title]
    function stackRowWords(program, row) {
        switch (row.kind) {
            case 'process': return [row.name, row.halted ? row.mark && tr('codeStudio.debugPid', 'PID {{pid}}', { pid: row.mark }) : tr('codeStudio.debugStateRunning', 'Running'), [row.name, row.mark].filter(Boolean).join('\n')];
            case 'others': return [othersText(row, program.adapter), '', ''];
            case 'thread': return [debugFunctionName(program, row.name), row.mark && `#${row.mark}`, [row.name, row.mark && program.adapter === 'go' ? tr('codeStudio.debugGoroutine', 'Goroutine {{number}}', { number: row.mark }) : row.mark].filter(Boolean).join('\n')];
            case 'fold': return [tr('codeStudio.debugFold', '+ {{count}} more', { count: formatNumber(row.count) }), '', tr('codeStudio.debugFoldTitle', 'Calls inside of libraries')];
            case 'more': return [tr('codeStudio.debugMoreCallers', 'Load more'), '', ''];
            case 'note': return [stackNoteText(row.note), '', ''];
            default: return [debugFunctionName(program, row.frame.name), debugPlace(row.frame), debugStackText([row.frame]).replace('  ', '\n')];
        }
    }

    function drawStackRow(stack, element, row) {
        const { program, filter } = stack.sheet;
        setAttribute(element, 'aria-level', row.level);
        setAttribute(element, 'aria-setsize', row.size);
        setAttribute(element, 'aria-posinset', row.place);
        setAttribute(element, 'aria-expanded', row.parts ? String(row.open) : null);
        element.style.setProperty('--cs-depth', String(row.level - 1));
        if (row.kind === 'filter') {
            drawStackFilter(stack, element.querySelector('input'), filter);
            return;
        }
        const [text, right, title] = stackRowWords(program, row);
        setText(element.querySelector('.cs-row-label'), debugMark(text));
        setText(element.querySelector('.cs-row-end'), debugMark(right || ''));
        setAttribute(element, 'title', title ? debugMark(title) : null);
        element.classList.toggle('is-foreign', row.kind === 'frame' && !row.own);
        element.classList.toggle('is-late', row.kind === 'note' && row.note === null);
        if (row.kind === 'frame') setAttribute(element, 'aria-selected', String(row.chosen));
    }

    function drawStackFilter(stack, input, filter) {
        if (!input.csWired) {
            input.csWired = true;
            const label = tr('codeStudio.debugFilterThreads', 'Filter by function or number');
            input.placeholder = label;
            input.setAttribute('aria-label', label);
            input.addEventListener('input', bind(() => {
                stack.sheet.filter = input.value;
                drawStack(stack);
            }));
            input.addEventListener('keydown', bind(event => {
                keepDebugFieldKeys(event);
                const at = stack.rows.findIndex(({ kind }) => kind === 'filter');
                const next = { ArrowDown: at + 1, ArrowUp: at - 1, Escape: at }[event.key];
                if (next === undefined || event.isComposing) return;
                event.preventDefault();
                if (event.key === 'Escape' && input.value) {
                    stack.sheet.filter = input.value = '';
                    drawStack(stack);
                } else {
                    stack.list.focus(next);
                }
            }));
        }
        if (input.value !== filter) input.value = filter;
    }

    /* ---- Mouse, keyboard and menu ---- */

    function toggleStackRow(stack, row) {
        const { open, shut } = stack.sheet;
        (row.open ? shut : open).add(row.key);
        (row.open ? open : shut).delete(row.key);
        drawStack(stack);
        loadStacks(stack);
    }

    function activateStackRow(stack, row, event) {
        const { program } = stack.sheet;
        const typed = event && event.type === 'keydown';
        if (row.parts) toggleStackRow(stack, row);
        else if (row.kind === 'frame') chooseDebugFrame(program, row);
        else if (row.kind === 'more') askForStack(stack, row.process, row.thread, row.start);
        else if (row.kind === 'note' && row.note === 'silent') askAgainForStacks(stack);
        else if (row.kind === 'filter' && typed) event.target.querySelector('input').focus();
    }

    function askAgainForStacks(stack) {
        const { stacks, processes, round } = stack.sheet;
        stacks.forEach((known, key) => {
            const process = processes.find(({ id }) => key.startsWith(id + ' '));
            const thread = process && process.threads.find(({ id }) => key === DEBUG_STACK.stackKey(process.id, id));
            if (known.note === 'silent' && known.round === round && thread) askForStack(stack, process, thread.id, known.frames.length);
        });
        drawStack(stack);
    }

    // The line comes at once. What the program knows of the frame follows when it stands still.
    function chooseDebugFrame(program, { frame, process, thread }) {
        if (frame.hint === 'label') return;
        const { focus } = program;
        if (program.state === 'paused' && !(focus.session === process.id && focus.thread === thread && focus.frame && focus.frame.index === frame.index)) {
            program.select({ session: process.id, thread, frame });
        }
        revealFrame(frame, { focus: false });
    }

    function keyInStack(stack, event, row, index) {
        const { list, rows, sheet } = stack;
        if (foldWithKeys(list, rows, event, row, index, other => toggleStackRow(stack, other))) return true;
        if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'c') {
            copyStack(stack, row);
            return true;
        }
        if (event.ctrlKey || event.metaKey || event.altKey) return false;
        if (event.key === ' ' && !stack.typed.goesOn()) {
            activateStackRow(stack, row, event);
            return true;
        }
        const next = stack.typed(event, rows.map(other => (['frame', 'thread', 'process'].includes(other.kind) ? stackRowWords(sheet.program, other)[0] : '')), index);
        if (next >= 0) list.focus(next);
        return next !== -1;
    }

    function framesOfRow(stack, row) {
        const { stacks, stopped } = stack.sheet;
        const at = row.thread !== undefined ? { session: row.process.id, thread: row.thread } : stopped;
        const known = at && stacks.get(DEBUG_STACK.stackKey(at.session, at.thread));
        return known ? known.frames : [];
    }

    function copyStack(stack, row) {
        const frames = framesOfRow(stack, row);
        if (frames.length) copyDebugText(debugStackText(frames));
    }

    function openStackMenu(stack, event, row) {
        if (row.kind === 'filter') return;
        const { program } = stack.sheet;
        const none = !framesOfRow(stack, row).length;
        openMenu(event, [
            { id: 'line', label: tr('codeStudio.debugShowPlace', 'Show the line'), icon: 'arrow-right', hidden: row.kind !== 'frame', run: () => chooseDebugFrame(program, row) },
            { id: 'open', label: row.open ? tr('codeStudio.collapse', 'Collapse') : tr('codeStudio.debugOpenValue', 'Open'), icon: row.open ? 'chevron-down' : 'chevron-right', hidden: !row.parts, run: () => toggleStackRow(stack, row) },
            { type: 'separator' },
            { id: 'copy', label: tr('codeStudio.debugCopyStack', 'Copy call stack'), icon: 'copy', shortcut: shortcutText('Ctrl+C'), hidden: none, run: () => copyStack(stack, row) }
        ], { label: tr('codeStudio.debugStack', 'Call stack') });
    }

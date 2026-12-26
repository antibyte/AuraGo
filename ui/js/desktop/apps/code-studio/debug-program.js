    // The programs that are being debugged in this window. dap-state.js decides everything; here its events come in and its
    // effects go out, and nothing of it is drawn. When nothing is debugged there is no socket, no timer and no request.
    //
    //   debugPrograms() -> [program]     the newest last. One that has ended stays until the next one starts
    //   debugProgram() -> program|null   the one the controls belong to: the chosen one, and when that has ended another one that
    //                                    still lives. The keys, the bar and the line of the stop are never those of a dead program
    //   shownDebugProgram() -> program|null   the chosen one or the last one, also after its end. Only for what tells of a
    //                                    program: the Debug view with its card and the console
    //   takeDebugProgram() -> program|null    debugProgram(), and it is the chosen one from now on. For whoever does something with it
    //   chooseDebugProgram(id) -> bool
    //   startDebugProgram({ adapter, cwd, launch, label, entryKey, respawn, stopAt }) -> program     only for debug-start.js
    //     respawn({ id })    saves, asks and builds the launch anew: { launch, cwd, label, stopAt }, or null when nothing shall
    //                        start; also as a promise. For every restart, and for the first start when launch is not given
    //     stopAt             { path, line } or { name } of a function: stops there once
    //     It is 'preparing' until the breakpoints are known, and their lines in files that are not open: nothing runs past one
    //     because the browser was slow to read them.
    //   debugEndText(end), debugNoticeText(code), debugActionText(id)     the words for debug-ends.js, '' when there are none
    //
    //   program   { id, label, adapter, cwd, entryKey, state, note, pausing, stepping, stopped, stops, sessions, focus, can, startedAt, endedAt, exitCode, end }
    //     state, focus, can …   see viewOf() in dap-state.js. note: 'slow', 'no-process' or ''. stops: how often it has stopped
    //     stopped               null while it runs, else { reason, description, text, hits: [id of a breakpoint], thread, session, frame },
    //                           frame is null until it is known
    //     stepping              'over', 'into' or 'out' while a step is on its way, else ''. Most steps take a few milliseconds:
    //                           at 'resume' a view leaves its line and its values where they are when this is not '', dims them
    //                           after 200 ms, and at 'stop' puts the new ones in their place. Only at 'resume' without a step,
    //                           and at 'end', does it take them away. What it shows meanwhile is of the last stop: a question
    //                           about it answers 'old'
    //     resume() pause() step('over'|'into'|'out') restart() stop() select({ session, thread, frame })     do nothing where
    //                           `can` says no. The second stop() after two seconds does not wait for the debugger any more
    //     Questions. Each resolves to { ok: true, value } or { ok: false, why, text, code } and never rejects. why: 'old' the
    //     program has gone on, 'silent', 'over', 'closed', 'refused' with the text of the adapter, 'large' over 1 MiB
    //     threads(session) stack(thread, { start, count, session }) scopes(frame) exception(thread, session)
    //     variables(item, { filter, start, count })     item: a scope, a value or an output with ref > 0
    //     evaluate(text, { context, frame })     context: 'repl' what the user has typed; 'watch', 'hover', 'clipboard'
    //     completions(text, column, frame) setVariable(item, text) jump(path, line)
    //     source(frame)         { content, path }: a file outside of the workspace, or text that only the adapter has
    //     breakpoint(id)        { state, line, message } or null, see dap-breakpoints.js; also after the end
    //     sendBreakpoints()     tells the debugger at once what is different. After a change of the store that happens by itself
    //     onOutput(fn) -> off   fn(item) for every output, see outputOf() in dap-items.js. Not on the bus: there are too many
    //
    //   emit('debug-state', { program, change, quiet })     state, stop, resume, focus, threads, breakpoints, values, end
    //     quiet     the focus is there because another program has ended by itself: nobody's page moves for that

    const DAP = window.CodeStudioDAPState;
    const DAP_ADAPTERS = window.CodeStudioDAPAdapters;
    const DEBUG_ENDS = window.CodeStudioDebugEnds;
    const DEBUG_COLLECT_MS = 50;
    const DEBUG_LOOK_MS = 10000;
    const DEBUG_TYPED_MS = 30000;
    // Of these there can be hundreds in a second.
    const DEBUG_OFTEN = ['threads', 'breakpoints'];
    const debugDesks = new WeakMap(); // instance -> { entries, chosen, events, busy, timer, resend }

    function debugDesk() {
        const instance = state;
        let desk = debugDesks.get(instance);
        if (!desk) {
            desk = { instance, entries: [], chosen: '', events: [], busy: false, timer: 0, resend: Infinity };
            debugDesks.set(instance, desk);
            registerDisposer(() => leaveDebugPrograms(desk, desk.entries));
            on('workspace', () => leaveDebugPrograms(desk, desk.entries.filter(entry => entry.workspaceId !== instance.workspaceId)));
            on('debug-state', ({ change }) => {
                if (change !== 'store' || !desk.entries.some(entry => !DAP.isOver(entry.machine))) return;
                desk.resend = Math.min(desk.resend, debugNow() + DEBUG_COLLECT_MS);
                wakeDebug(desk);
            });
        }
        return desk;
    }

    // Does not jump when the clock of the computer is set.
    function debugNow() { return Math.round(performance.timeOrigin + performance.now()); }

    function newDebugId() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''); }

    /* ---- The programs of a window ---- */

    function debugPrograms() { return debugDesk().entries.map(entry => entry.program); }

    function debugEntryNow(desk) { return desk.entries.find(entry => entry.program.id === desk.chosen) || desk.entries.at(-1) || null; }

    function debugEntryAtHand(desk) {
        const chosen = debugEntryNow(desk);
        if (!chosen || !DAP.isOver(chosen.machine)) return chosen;
        const live = desk.entries.filter(({ machine }) => !DAP.isOver(machine)).reverse();
        return live.find(({ machine }) => machine.state === 'paused') || live[0] || chosen;
    }

    function debugProgram() {
        const entry = debugEntryAtHand(debugDesk());
        return entry ? entry.program : null;
    }

    function shownDebugProgram() {
        const entry = debugEntryNow(debugDesk());
        return entry ? entry.program : null;
    }

    function takeDebugProgram() {
        const program = debugProgram();
        if (program) chooseDebugProgram(program.id);
        return program;
    }

    function chooseDebugProgram(id) {
        const desk = debugDesk();
        const entry = desk.entries.find(other => other.program.id === id);
        if (!entry) return false;
        if (debugEntryNow(desk) !== entry) {
            desk.chosen = id;
            emit('debug-state', { program: entry.program, change: 'focus' });
        }
        return true;
    }

    function startDebugProgram(options) {
        const { adapter, cwd, launch = null, label = '', entryKey = '', respawn = null, stopAt = null } = options;
        const desk = debugDesk();
        const id = newDebugId();
        const entry = {
            machine: DAP.newProgram({ id, adapter, cwd, launch, label, entryKey, stopAt, wanted: adapterBreakpoints(adapter), asksAgain: !!respawn }),
            view: null, respawn, workspaceId: state.workspaceId, sockets: new Map(), questions: new Map(), tickets: 0, listeners: new Set(), often: new Set(), oftenAt: Infinity, program: null
        };
        entry.program = debugProgramOf(desk, entry);
        desk.entries = [...desk.entries.filter(other => !DAP.isOver(other.machine)), entry];
        desk.chosen = id;
        rememberDebugOpen(true);
        const wait = debugStore().known ? breakpointsAreReady(adapter)
            : debugStoreIsRead().then(() => (desk.entries.includes(entry) ? runWithInstance(desk.instance, () => breakpointsAreReady(adapter)) : null));
        if (wait) wait.then(() => beginLateDebug(desk, entry));
        else tellDebugEntry(desk, entry, { type: 'start' });
        return entry.program;
    }

    // Whoever has ended it in the meantime has ended it: the machine starts nothing any more.
    function beginLateDebug(desk, entry) {
        if (!desk.entries.includes(entry)) return;
        tellDebugEntry(desk, entry, { type: 'breakpoints', wanted: runWithInstance(desk.instance, () => adapterBreakpoints(entry.machine.adapter)) });
        tellDebugEntry(desk, entry, { type: 'start' });
    }

    // The window closes or shows another workspace. The server ends what nobody is connected to any more.
    function leaveDebugPrograms(desk, entries) {
        if (!entries.length) return;
        desk.entries = desk.entries.filter(entry => !entries.includes(entry));
        entries.forEach(entry => {
            rememberDebugOpen(false, entry.workspaceId);
            entry.sockets.forEach(socket => socket.close());
            entry.sockets.clear();
            entry.questions.forEach(resolve => resolve({ ok: false, why: 'closed', text: '', code: '' }));
            entry.questions.clear();
            entry.listeners.clear();
        });
        wakeDebug(desk);
    }

    /* ---- Events and effects ---- */

    // A listener may do the next thing at once. It waits until this one is through, so that everything has one order.
    function tellDebugEntry(desk, entry, event) {
        desk.events.push([entry, event]);
        if (desk.busy) return;
        desk.busy = true;
        try {
            while (desk.events.length) {
                const [own, next] = desk.events.shift();
                if (desk.entries.includes(own)) runWithInstance(desk.instance, () => reduceDebugEntry(desk, own, next));
            }
        } finally {
            desk.busy = false;
        }
        wakeDebug(desk);
    }

    function reduceDebugEntry(desk, entry, event) {
        const { program, effects } = DAP.reduce(entry.machine, { ...event, now: debugNow() });
        entry.machine = program;
        entry.view = null;
        effects.forEach(effect => DEBUG_EFFECTS[effect.type](desk, entry, effect));
    }

    const DEBUG_EFFECTS = {
        open(desk, entry, { socket, ...place }) {
            const tell = event => tellDebugEntry(desk, entry, { ...event, socket });
            entry.sockets.set(socket, openDapSocket(place, {
                onOpen: () => tell({ type: 'opened' }),
                onMessage: message => tell({ type: 'message', message, fresh: message && message.type === 'request' ? newDebugId() : '' }),
                onClose: end => {
                    entry.sockets.delete(socket);
                    tell({ type: 'closed', ...end });
                }
            }));
        },
        send(desk, entry, { socket, text }) { entry.sockets.get(socket)?.send(text); },
        close(desk, entry, { socket }) { entry.sockets.get(socket)?.close(); },
        settle(desk, entry, { ticket, answer }) {
            const resolve = entry.questions.get(ticket);
            entry.questions.delete(ticket);
            resolve(answer);
        },
        output(desk, entry, { item }) { [...entry.listeners].forEach(listener => callExtension('a listener of the output', listener, undefined, item)); },
        async respawn(desk, entry, { turn }) {
            let plan = null;
            try {
                plan = await entry.respawn({ id: entry.program.id });
            } catch (err) {
                if (!(err && err.name === 'AbortError') && isLiveInstance(desk.instance)) runWithInstance(desk.instance, () => showOperationError(err));
            }
            if (plan && isLiveInstance(desk.instance)) await runWithInstance(desk.instance, () => breakpointsAreReady(entry.machine.adapter));
            if (!isLiveInstance(desk.instance)) return;
            const wanted = runWithInstance(desk.instance, () => adapterBreakpoints(entry.machine.adapter));
            tellDebugEntry(desk, entry, { type: 'respawned', turn, plan: plan ? { ...plan, wanted } : null });
        },
        tell(desk, entry, { change }) {
            if (DEBUG_OFTEN.includes(change)) {
                entry.often.add(change);
                entry.oftenAt = Math.min(entry.oftenAt, debugNow() + DEBUG_COLLECT_MS);
                return;
            }
            if (change === 'end') {
                flushDebugOften(entry);
                rememberDebugOpen(desk.entries.some(other => !DAP.isOver(other.machine)));
            }
            // Whoever waits for a stop of the other program gets to see it, unless there is something to look at here.
            const now = debugEntryNow(desk);
            if (change === 'stop' && now !== entry && now.machine.state !== 'paused') desk.chosen = entry.program.id;
            if (change === 'state' && entry.machine.state === 'connecting') rememberDebugOpen(true);
            // Who has ended one of them goes back to the other. After any other end that one waits, and this one can be read.
            const after = change === 'end' && now === entry ? debugEntryAtHand(desk) : entry;
            if (after !== entry && (entry.program.end || {}).kind === 'stopped') desk.chosen = after.program.id;
            emit('debug-state', { program: entry.program, change });
            if (after !== entry && desk.entries.includes(after)) emit('debug-state', { program: after.program, change: 'focus', quiet: desk.chosen !== after.program.id });
        }
    };

    function flushDebugOften(entry) {
        const changes = DEBUG_OFTEN.filter(change => entry.often.has(change));
        entry.often.clear();
        entry.oftenAt = Infinity;
        changes.forEach(change => emit('debug-state', { program: entry.program, change }));
    }

    // One timer for everything that waits, and none when nothing does.
    function wakeDebug(desk) {
        clearTimeout(desk.timer);
        desk.timer = 0;
        if (desk.busy || !isLiveInstance(desk.instance)) return;
        const due = desk.entries.reduce((first, entry) => Math.min(first, DAP.dueAt(entry.machine), entry.oftenAt), desk.resend);
        if (due !== Infinity) desk.timer = setTimeout(() => runWithInstance(desk.instance, () => debugTimeIsUp(desk)), Math.max(0, due - debugNow()));
    }

    function debugTimeIsUp(desk) {
        const now = debugNow();
        if (now >= desk.resend) {
            desk.resend = Infinity;
            desk.entries.filter(entry => !DAP.isOver(entry.machine)).forEach(entry => tellDebugEntry(desk, entry, { type: 'breakpoints', wanted: adapterBreakpoints(entry.machine.adapter, entry.program) }));
        }
        desk.entries.forEach(entry => {
            if (now >= entry.oftenAt) flushDebugOften(entry);
            if (now >= DAP.dueAt(entry.machine)) tellDebugEntry(desk, entry, { type: 'tick' });
        });
        wakeDebug(desk);
    }

    /* ---- A program ---- */

    function debugProgramOf(desk, entry) {
        const { id, adapter } = entry.machine;
        const view = () => entry.view || (entry.view = DAP.viewOf(entry.machine));
        const does = (type, more) => { tellDebugEntry(desk, entry, { type, ...more }); };
        // The first session of js-debug has no program that could answer.
        const sessionId = given => given || entry.machine.focus.session || (entry.machine.sessions.find(session => session.parent) || entry.machine.sessions[0] || { id: '' }).id;
        const ask = (command, asked, { session, at = null, level, urgency, wait = DEBUG_LOOK_MS, more }) => new Promise(resolve => {
            if (!desk.entries.includes(entry)) {
                resolve({ ok: false, why: 'closed', text: '', code: '' });
                return;
            }
            const ticket = ++entry.tickets;
            entry.questions.set(ticket, resolve);
            does('ask', { ticket, session: sessionId(at ? at.session : session), command, arguments: asked, level, at, urgency, wait, more });
        });
        const focusFrame = () => entry.machine.focus.frame;
        // Asked a moment too late: what it was about is gone.
        const gone = () => Promise.resolve({ ok: false, why: 'old', text: '', code: '' });

        const program = {
            id, adapter,
            resume: () => does('resume'), pause: () => does('pause'), step: kind => does('step', { kind }), stop: () => does('stop'),
            // Without another launch it starts again with what the disk has now. With one, `respawned` brings the breakpoints.
            restart() {
                if (!entry.respawn) does('breakpoints', { wanted: runWithInstance(desk.instance, () => adapterBreakpoints(adapter)) });
                does('restart');
            },
            sendBreakpoints: () => does('breakpoints', { wanted: runWithInstance(desk.instance, () => adapterBreakpoints(adapter, program)) }),
            select: wanted => does('select', wanted),
            threads: session => ask('threads', undefined, { session, level: 'stack', urgency: 4 }),
            stack: (thread, { start = 0, count = 20, session } = {}) => ask('stackTrace', { threadId: thread, startFrame: start, levels: count }, { session, level: 'stack', urgency: 1 }),
            async scopes(frame = focusFrame()) {
                if (!frame) return gone();
                const answer = await ask('scopes', { frameId: frame.id }, { at: frame.at, level: 'values', urgency: 2 });
                if (answer.ok && DAP_ADAPTERS.adapterInfo(adapter).snapshots) {
                    const kept = answer.value.filter(({ name }) => name !== 'Global');
                    kept.forEach((scope, i) => { scope.snapshot = { frameId: frame.id, within: kept.slice(0, i) }; });
                }
                return answer;
            },
            variables(item, { filter, start, count } = {}) {
                // debugpy does not know the last three and always sends everything it wants to show.
                const cut = count === undefined ? null : { start: start || 0, count };
                const paged = DAP_ADAPTERS.adapterInfo(adapter).pages;
                const asked = paged ? { variablesReference: item.ref, filter, ...cut } : { variablesReference: item.ref };
                const answer = ask('variables', asked, { at: item.at, level: item.at.level, urgency: 3, more: { cut: paged ? null : cut, level: item.at.level } });
                const session = item.snapshot && entry.machine.sessions.find(({ socket }) => socket === item.at.socket);
                return session && session.assigned === session.wire.marks.stack ? answer.then(values => debugValuesNow(ask, item, values)) : answer;
            },
            evaluate(text, { context = 'repl', frame = focusFrame() } = {}) {
                const typed = context === 'repl';
                return ask('evaluate', { expression: text, frameId: frame ? frame.id : undefined, context }, {
                    at: frame ? frame.at : null, level: 'run', urgency: typed ? undefined : 3, wait: typed ? DEBUG_TYPED_MS : DEBUG_LOOK_MS
                });
            },
            completions: (text, column, frame = focusFrame()) => ask('completions', { text, column, frameId: frame ? frame.id : undefined }, { at: frame ? frame.at : null, level: 'run' }),
            setVariable: (item, text) => ask('setVariable', { variablesReference: item.inside, name: item.name, value: text }, { at: item.at, level: 'run', more: { item } }),
            exception: (thread, session) => ask('exceptionInfo', { threadId: thread }, { session, level: 'stack', urgency: 2 }),
            async jump(path, line) {
                const { thread } = entry.machine.focus;
                if (!focusFrame()) return gone();
                const targets = await ask('gotoTargets', { source: { path }, line }, { level: 'run' });
                if (!targets.ok) return targets;
                const [target] = targets.value;
                return target ? ask('goto', { threadId: thread, targetId: target.id }, { at: target.at }) : gone();
            },
            source: frame => debugSourceOf(desk, entry, ask, frame),
            breakpoint: breakpointId => DAP.markOf(entry.machine, breakpointId),
            onOutput(listener) {
                entry.listeners.add(listener);
                return () => { entry.listeners.delete(listener); };
            }
        };
        const show = (name, get) => Object.defineProperty(program, name, { get, enumerable: true });
        ['state', 'note', 'pausing', 'stepping', 'stops', 'sessions', 'focus', 'can', 'startedAt', 'endedAt', 'exitCode', 'end'].forEach(name => show(name, () => view()[name]));
        ['label', 'cwd', 'entryKey'].forEach(name => show(name, () => entry.machine[name]));
        show('stopped', () => view().stop); // stop() ends it.
        return program;
    }

    // js-debug goes on showing a scope as it was when the program stopped, also after `x = 5` or a value set in the view. So the
    // program is asked for all variables of the scope at once, and for those that differ once more, each by its name. A name that
    // a scope further inside has too would give the value from there.
    const DEBUG_NAME = /^(?!(?:this|arguments)$)[\p{ID_Start}$_][\p{ID_Continue}$]*$/u;

    async function debugValuesNow(ask, { at, snapshot: { frameId, within } }, answer) {
        if (!answer.ok) return answer;
        const look = { at, level: 'values', urgency: 3 };
        const evaluate = expression => ask('evaluate', { expression, frameId, context: 'watch' }, look);
        const parts = (ref, more) => ask('variables', { variablesReference: ref, ...more }, look);
        const inner = await Promise.all(within.map(({ ref }) => parts(ref)));
        const hidden = new Set(inner.flatMap(({ ok, value }) => (ok ? value.map(({ name }) => name) : [])));
        const names = answer.value.map(({ path }) => path).filter(path => DEBUG_NAME.test(path) && !hidden.has(path)).slice(0, 100);
        if (!names.length) return answer;
        const all = await evaluate(`[${names.map(name => `(()=>{try{return ${name}}catch{}})()`)}]`);
        const now = all.ok ? await parts(all.value.ref, { filter: 'indexed', start: 0, count: names.length }) : all;
        if (!now.ok) return now.why === 'old' ? now : answer;
        const values = new Map(now.value.map(({ name, value }) => [names[name], value]));
        return {
            ...answer,
            value: await Promise.all(answer.value.map(async item => {
                if (!values.has(item.path) || values.get(item.path) === item.value) return item;
                const own = await evaluate(item.path);
                if (!own.ok) return item;
                const { value, type, shown, ref, named, indexed } = own.value;
                return { ...item, value, type, shown, ref, named, indexed, at: own.value.at };
            }))
        };
    }

    // The text of a frame that is no file of the workspace. A number means that only the adapter has it.
    async function debugSourceOf(desk, entry, ask, { source, session }) {
        const reference = source && Number(source.sourceReference) || 0;
        const path = source && source.path || '';
        if (reference > 0 || !path.startsWith('/')) {
            const answer = await ask('source', { source, sourceReference: reference }, { session });
            return answer.ok ? { ok: true, value: { content: answer.value.content, path } } : answer;
        }
        const query = new URLSearchParams({ session: entry.program.id, path });
        try {
            const { content } = await runWithInstance(desk.instance, () => requestsOf(desk.instance)(() => api(`/api/code-studio/debug/source?${query}`)));
            return { ok: true, value: { content, path } };
        } catch (err) {
            return { ok: false, why: 'refused', text: isLiveInstance(desk.instance) ? runWithInstance(desk.instance, () => errorText(err)) : '', code: err && err.code || '' };
        }
    }

    /* ---- Words ---- */

    function debugEndText(end) {
        const label = DEBUG_ENDS.endLabel(end);
        if (!label) return '';
        const err = Object.assign(new Error(end.detail), { code: end.code });
        if (label.general === 'workspace') return workspaceErrorText(workspaceErrorKind(err));
        return label.general ? errorText(err) : runText(label);
    }

    function debugNoticeText(code) { return runText(DEBUG_ENDS.noticeLabel(code)); }

    function debugActionText(id) {
        switch (id) {
            case 'run': return tr('codeStudio.debugRunWithout', 'Run without the debugger');
            case 'problems': return tr('codeStudio.debugFirstError', 'Go to the first error');
            case 'install': return tr('codeStudio.debugInstall', 'Install the debugger…');
            case 'workspace': return tr('codeStudio.debugStartWorkspace', 'Start the workspace');
            case 'reload': return tr('codeStudio.debugReloadPage', 'Reload Code Studio');
            case 'sign-in': return tr('codeStudio.signIn', 'Sign in');
            default: return runActionText(id);
        }
    }

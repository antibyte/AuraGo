    // "Explain this stop": what Aura gets to see. Package D5.
    //   explainStop()     opens Aura with what is known about the stop. Nothing is sent without the user: a sentence waits in the
    //                     field, and a chip for each part shows word for word what would go along and can be taken out
    //
    // What foreign programs have said goes along as an attachment, never as a part of the sentence. What looks like login data stays
    // here, and the chip names it: debug-explain-model.js.

    const DEBUG_EXPLAIN = window.CodeStudioDebugExplainModel;
    const DEBUG_EXPLAIN_FRAMES = 10;
    const DEBUG_EXPLAIN_STACK = 20;

    async function explainStop() {
        const instance = state;
        const program = debugProgram();
        if (!program || program.state !== 'paused' || !program.focus.frame) {
            flashStatus(debugWaitText() || tr('codeStudio.debugNothing', 'Nothing is being debugged'));
            return;
        }
        if (auraIsMissing('ask')) return;
        const { stops, focus: { frame }, stopped } = program;
        const frames = await debugFramesToExplain(program);
        const own = isOwnDebugFrame(frame) && frame.path ? frame : frames.find(other => other.path);
        const [values, code, reason] = await Promise.all([
            debugValuesToExplain(program), own ? runWithInstance(instance, () => debugCodeToExplain(own)) : null, stopped.reason === 'exception' ? debugReasonToExplain(program) : ''
        ]);
        if (!isLiveInstance(instance) || program.stops !== stops || program.state !== 'paused') return;
        runWithInstance(instance, () => {
            const items = [debugReasonItem(reason), code, debugStackItem(program, frames), debugValuesItem(values)].filter(Boolean).map(item => ({ ...item, stop: true }));
            const task = reason ? tr('codeStudio.debugExplainError', 'The program has stopped at this error. Explain with what is attached what went wrong, where it comes from and how to repair it.')
                : tr('codeStudio.debugExplainStop', 'The program is paused here. Explain with what is attached how it got here and what the values say, and whether something about them is wrong.');
            const { aura } = instance;
            // What was put there about another stop would only be wrong now.
            aura.attachments.filter(item => item.stop).forEach(dropAuraAttachment);
            leaveOutExplainedFile(code);
            askAura({ text: aura.draft.includes(task) ? '' : task, mode: 'ask', attachments: items, send: false });
        });
    }

    // Its lines around the stop are there already. For the next message the file comes along again by itself.
    function leaveOutExplainedFile(code) {
        const { aura } = state;
        const tab = activeTab();
        if (!code || !tab || tab.path !== code.path || aura.leftOut.file) return;
        aura.leftOut = { ...aura.leftOut, file: tab.path };
        state.debugExplainedFile = tab.path;
    }

    on('agent-turn', ({ phase }) => {
        const { aura, debugExplainedFile: path } = state;
        if (phase !== 'start' || !path) return;
        state.debugExplainedFile = '';
        if (aura.leftOut.file === path) aura.leftOut = { ...aura.leftOut, file: '' };
    });

    /* ---- The parts ---- */

    async function debugFramesToExplain(program) {
        const { thread, session, frame } = program.focus;
        const answer = await program.stack(thread, { start: 0, count: DEBUG_EXPLAIN_STACK, session });
        const own = answer.ok ? answer.value.frames.filter(isOwnDebugFrame) : [];
        return (own.length ? own : [frame]).slice(0, DEBUG_EXPLAIN_FRAMES);
    }

    // js-debug has to be asked what it was.
    async function debugReasonToExplain(program) {
        const { text, description, thread, session } = program.stopped;
        const answer = text ? { ok: false } : await program.exception(thread, session);
        const { id = '', description: words = '' } = answer.ok ? answer.value : {};
        return id || words || DEBUG_BOOK.errorWords({ text, description });
    }

    // What is on the screen is there already, with the parts that somebody has opened. Else the variables of the function.
    async function debugValuesToExplain(program) {
        const { values } = debugSheet(program);
        const rows = debugKnowsValues(program) ? DEBUG_VALUES.rowsOf(values).filter(({ kind, node }) => kind === 'value' && node.item) : [];
        if (rows.length) {
            return rows.map(({ key, parent, node }) => ({
                key, parent: values.nodes.has(parent) && values.nodes.get(parent).kind === 'value' ? parent : '', name: node.name, path: node.item.path, type: node.item.shown.type, value: node.item.shown.value,
                secret: DEBUG_VALUES.shownOf(values, node).secret
            }));
        }
        return (await debugNearItems(program)).map(item => ({ key: item.name, parent: '', name: item.name, path: item.path, type: item.shown.type, value: item.shown.value, secret: false }));
    }

    // The view reads the values only while it can be seen.
    function debugKnowsValues(program) {
        const { known, round } = debugSheet(program);
        return !!known && known === round;
    }

    async function debugNearItems(program) {
        const scopes = await program.scopes();
        const near = scopes.ok ? scopes.value.filter(({ name, kind, expensive }) => !expensive && kind !== 'registers' && !/^globals?$/i.test(name)) : [];
        const answers = await Promise.all(near.map(scope => program.variables(scope)));
        return answers.flatMap(answer => (answer.ok ? answer.value : []));
    }

    async function debugCodeToExplain(frame) {
        const target = state;
        const { path } = frame;
        const place = debugPlace(frame);
        const label = tr('codeStudio.debugCodeAround', 'Code around {{place}}', { place }, { exact: true }); // It goes along.
        // A file with login data is only named, as everywhere.
        if (SENSITIVE_MODEL.isSensitivePath(path)) return { kind: 'range', path, from: frame.line, to: frame.line, label, text: '', secret: true };
        let content = null;
        const open = textTabOf(path);
        if (open && !open.problem) content = editorValue(open);
        else {
            const { file } = await requestsOf(target)(() => readTabFile(target, path, true)).catch(() => null) || {};
            if (file) content = String(file.content || '');
        }
        if (content === null) return null;
        const { text, from, to, covered } = DEBUG_EXPLAIN.explainCode(content, runWithInstance(target, () => debugLineOnScreen(path, frame.line)) || frame.line);
        // An answer may only take the place of text that is there word for word.
        return { kind: covered ? 'output' : 'range', path, from, to, label, text, left: covered ? [debugLeftWords()] : [] };
    }

    /* ---- The chips ---- */

    function debugLeftWords() { return tr('codeStudio.debugLooksSecret', 'what looks like login data'); }

    function debugWordsItem(label, words) {
        const { text, covered } = DEBUG_EXPLAIN.explainWords(words);
        return { kind: 'output', path: '', label, text, left: covered ? [debugLeftWords()] : [] };
    }

    function debugReasonItem(reason) { return reason ? debugWordsItem(tr('codeStudio.debugErrorText', 'Error message'), reason) : null; }

    function debugStackItem(_program, frames) { return debugWordsItem(tr('codeStudio.debugStack', 'Call stack'), DEBUG_STACK.stackText(frames, ({ path, line }) => (path && line ? `${path}:${line}` : path))); }

    // Aura hears how many are missing, and the user which ones.
    function debugValuesItem(entries) {
        const { text, count, left } = DEBUG_EXPLAIN.explainValues(entries);
        if (!count && !left.length) return null;
        const vars = { count: formatNumber(count), left: formatNumber(left.length) };
        return {
            kind: 'output', path: '', text, left,
            label: left.length ? tr('codeStudio.debugValuesLeft', 'Values ({{count}}, {{left}} left out)', vars) : tr('codeStudio.debugValuesCount', 'Values ({{count}})', vars)
        };
    }

    registerStudioCommands('debug', [
        ['debug-explain', () => tr('codeStudio.debugExplain', 'Explain this stop'), {
            icon: 'spark', why: () => debugWaitText(), when: () => debugIsOn() && debugProgram().state === 'paused' && !!debugProgram().focus.frame, run: () => explainStop()
        }]
    ]);

    // The line at the bottom of the console, where an expression is evaluated. Package D5.
    //   evaluateInConsole(text)       shows the console and evaluates it there. Only for what the user has just asked for
    //   mountDebugInput(host) -> { update(), focus() -> bool }     focus: false when there is no field now
    // An expression is code that runs in the program, so it runs on Enter and never by itself. While somebody types, only names are
    // asked for: from the adapter when it can complete, else those of the loaded values, and the parts of a value behind a dot.
    // What was evaluated is remembered in this window until the page is left, and nowhere else.

    const DEBUG_INPUT_LINES = 6;
    const DEBUG_COMPLETE_MS = 120;

    function mountDebugInput(host) {
        const element = document.createElement('div');
        element.className = 'cs-debug-entry';
        element.innerHTML = `<span class="cs-debug-prompt" aria-hidden="true">${String.fromCodePoint(0x203a)}</span>
            <textarea rows="1" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false"></textarea>
            <div class="cs-debug-choices cs-scroll" role="listbox" hidden></div>`;
        const box = element.querySelector('textarea');
        const list = element.querySelector('.cs-debug-choices');
        const label = tr('codeStudio.debugExpression', 'Expression to evaluate');
        list.id = studioDomId();
        box.setAttribute('aria-label', label);
        box.setAttribute('aria-controls', list.id);
        list.setAttribute('aria-label', tr('codeStudio.debugCompletions', 'Suggestions'));
        const pause = studioButton('cs-btn is-small cs-debug-entry-pause', () => runCommand('debug-continue'));
        pause.innerHTML = `${csIcon('pause', 13)}<span></span>`;
        element.append(pause);
        host.append(element);
        const input = {
            element, box, list, pause, page: null, choices: [], active: -1, chosen: false, turn: 0, timer: 0, known: null, near: null, late: 0, grow: growingField(box, DEBUG_INPUT_LINES * 18 + 8),
            update: () => updateDebugInput(input),
            focus() {
                if (element.hidden) return false;
                box.focus({ preventScroll: true });
                return true;
            }
        };
        state.debugHistory = state.debugHistory || DEBUG_BOOK.newHistory();
        box.addEventListener('keydown', bind(event => keyInDebugInput(input, event)));
        box.addEventListener('input', bind(event => {
            input.grow();
            clearTimeout(input.timer);
            if (event.isComposing) return;
            input.timer = setTimeout(bind(() => completeDebugInput(input, false)), DEBUG_COMPLETE_MS);
        }));
        box.addEventListener('blur', bind(() => closeDebugChoices(input)));
        list.addEventListener('mousedown', event => event.preventDefault()); // the keyboard stays in the field
        list.addEventListener('click', bind(event => {
            const row = event.target.closest('[role="option"]');
            if (row) takeDebugChoice(input, [...list.children].indexOf(row));
        }));
        element.addEventListener('click', event => { if (event.target === element) box.focus(); });
        registerDisposer(() => {
            clearTimeout(input.timer);
            clearTimeout(input.late);
        });
        return input;
    }

    // A step takes a few milliseconds, and nothing blinks for that. What stands in the field stays there in any case.
    function updateDebugInput(input) {
        const program = shownDebugProgram();
        const over = !program || DEBUG_OVER.includes(program.state);
        clearTimeout(input.late);
        if (!over && program.stepping && !input.element.hidden) {
            input.late = setTimeout(bind(() => drawDebugInput(input, program)), DEBUG_LATE_MS);
            return;
        }
        drawDebugInput(input, over ? null : program);
    }

    function drawDebugInput(input, program) {
        const { element, box, pause } = input;
        const hadFocus = document.activeElement === box;
        element.hidden = !program;
        if (!program) {
            closeDebugChoices(input);
            // What was typed would be gone for the next program too.
            if (hadFocus) state.debugConsole.scroller.focus({ preventScroll: true });
            return;
        }
        const open = program.can.evaluate;
        const waits = program.can.pause || program.pausing;
        box.readOnly = !open;
        element.classList.toggle('is-waiting', !open);
        if (!open) closeDebugChoices(input);
        const hint = open ? tr('codeStudio.debugExpression', 'Expression to evaluate') : waits ? tr('codeStudio.debugPauseFirst', 'Pause first to evaluate something') : debugWaitText() || tr('codeStudio.debugNothingHere', 'Nothing can be evaluated here');
        if (box.placeholder !== hint) {
            box.placeholder = hint;
            input.grow();
        }
        pause.hidden = open || !waits;
        pause.disabled = program.pausing;
        setText(pause.lastElementChild, tr('codeStudio.debugPause', 'Pause'));
        setAttribute(pause, 'title', commandTitle('debug-continue'));
    }

    /* ---- Keys ---- */

    function keyInDebugInput(input, event) {
        if (event.isComposing) return;
        const { box, choices } = input;
        const { key } = event;
        const plain = !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey;
        const done = act => {
            event.preventDefault();
            event.stopPropagation();
            act();
        };
        keepDebugFieldKeys(event);
        if (key === ' ' && event.ctrlKey) return done(() => completeDebugInput(input, true));
        if (choices.length && plain) {
            if (key === 'ArrowDown' || key === 'ArrowUp') return done(() => chooseDebugChoice(input, (input.active + (key === 'ArrowDown' ? 1 : choices.length - 1)) % choices.length));
            if (key === 'Tab' || (key === 'Enter' && input.chosen)) return done(() => takeDebugChoice(input, input.active));
            if (key === 'Escape') return done(() => closeDebugChoices(input));
        }
        if (key === 'Enter' && plain) return done(() => sendDebugInput(input));
        if (key === 'Escape' && plain) return done(focusEditor);
        // With nothing to complete the key goes on through the page, as everywhere.
        if (key === 'Tab' && plain && !box.readOnly && DEBUG_BOOK.wordBefore(box.value, box.selectionStart).word) return done(() => completeDebugInput(input, true, true));
        if ((key === 'ArrowUp' || key === 'ArrowDown') && plain && box.selectionStart === box.selectionEnd) {
            const up = key === 'ArrowUp';
            const other = up ? box.value.lastIndexOf('\n', box.selectionStart - 1) >= 0 && box.selectionStart > 0 : box.value.indexOf('\n', box.selectionEnd) >= 0;
            if (!other) return done(() => recallDebugInput(input, up ? -1 : 1));
        }
        return undefined;
    }

    function putDebugInput(input, text, caret = text.length) {
        input.box.value = text;
        input.box.setSelectionRange(caret, caret);
        input.grow();
        if (caret === text.length) input.box.scrollTop = input.box.scrollHeight;
    }

    function recallDebugInput(input, step) {
        const text = DEBUG_BOOK.recall(state.debugHistory, step, input.box.value);
        if (text !== null) putDebugInput(input, text);
    }

    function sendDebugInput(input) {
        const { box } = input;
        const text = box.value.trim();
        closeDebugChoices(input);
        if (!text) return;
        if (box.readOnly) {
            flashStatus(box.placeholder);
            return;
        }
        putDebugInput(input, '');
        evaluateDebugText(text);
    }

    /* ---- Evaluating ---- */

    function evaluateInConsole(text) {
        const program = debugProgram();
        if (!text.trim() || !program || !program.can.evaluate) {
            flashStatus(debugWaitText() || tr('codeStudio.debugNothingHere', 'Nothing can be evaluated here'));
            return;
        }
        chooseDebugProgram(program.id);
        showView('debug-console', { focus: true });
        evaluateDebugText(text.trim());
    }

    async function evaluateDebugText(text) {
        const instance = state;
        const program = shownDebugProgram();
        const page = debugPageOf(program);
        const { book } = page;
        DEBUG_BOOK.remember(state.debugHistory, text);
        const asked = DEBUG_BOOK.addLine(book, 'input', { text, busy: true });
        if (instance.debugConsole) followDebugConsole(instance.debugConsole);
        DEBUG_VALUES.forgetConfirmed(debugSheet(program).values); // it may set any of them once more
        const answer = await program.evaluate(text, { context: 'repl' });
        if (!isLiveInstance(instance)) return;
        runWithInstance(instance, () => {
            const spoke = book.last !== asked.id;
            DEBUG_BOOK.changeLine(book, asked, { busy: false });
            const line = debugResultLine(program, text, answer, spoke);
            if (line) {
                DEBUG_BOOK.addLine(book, 'result', line);
                sayDebug(line.text.slice(0, 200));
            }
            drawDebugConsoleSoon();
        });
    }

    // What looks like a password is covered here as well, and the row of the tree has an eye to look at it.
    function debugResultLine(program, text, answer, spoke) {
        if (!answer.ok) return { text: DEBUG_VALUES.coverRefusal(text, debugRefusedText(answer)), tone: 'danger' };
        const { value: item } = answer;
        const { value } = item.shown;
        const covered = DEBUG_VALUES.coverValue(text, value);
        if (item.ref > 0 || covered !== value) return { text: [DEBUG_VALUES.typeBeside(item), covered].filter(Boolean).join(' '), item, tree: true, program, name: signCode(text).slice(0, 120) };
        if (value) return { text: value, look: DEBUG_VALUES.toneOf(value) };
        // print() has said something itself.
        return spoke ? null : { text: tr('codeStudio.debugNoResult', 'Done, without a result'), look: 'muted' };
    }

    function debugRefusedText({ why, text }) {
        switch (why) {
            case 'silent': return tr('codeStudio.debugNoAnswer', 'No answer');
            case 'large': return tr('codeStudio.debugTooLarge', 'That is too much for one answer');
            case 'old': return tr('codeStudio.debugWentOnBefore', 'The program went on before there was an answer');
            case 'refused': return text || tr('codeStudio.debugNoValue', 'The debugger does not say');
            default: return tr('codeStudio.debugEndedBefore', 'The program ended before there was an answer');
        }
    }

    /* ---- Completion ---- */

    async function completeDebugInput(input, asked, takeOnly = false) {
        const { box } = input;
        const program = shownDebugProgram();
        const turn = ++input.turn;
        if (!program || box.readOnly || box.selectionStart !== box.selectionEnd || document.activeElement !== box) return;
        const caret = box.selectionStart;
        const from = box.value.lastIndexOf('\n', caret - 1) + 1;
        const line = box.value.slice(from).split('\n')[0];
        const at = caret - from;
        const { word, inside } = DEBUG_BOOK.wordBefore(line, at);
        if (!asked && !word && !inside) {
            closeDebugChoices(input);
            return;
        }
        const instance = state;
        const choices = program.can.completions ? await debugTargetsAt(input, program, line, at, word) : await debugNamesAt(input, program, line, at, inside);
        if (turn !== input.turn || !isLiveInstance(instance)) return;
        runWithInstance(instance, () => {
            // The whole word is there already.
            const useful = choices.filter(choice => asked || line.slice(choice.from, at) !== choice.insert);
            input.place = { from, line, at };
            if (takeOnly && useful.length === 1) {
                input.choices = useful;
                takeDebugChoice(input, 0);
            } else showDebugChoices(input, useful);
        });
    }

    // While a word grows the first answer holds. A shorter one may have more.
    async function debugTargetsAt(input, program, line, at, word) {
        const before = [program.id, program.stops, program.focus.frame && program.focus.frame.index, line.slice(0, at - word.length)].join('\n');
        const { known } = input;
        if (!known || known.before !== before || !word.startsWith(known.word)) {
            const answer = await program.completions(line, at + 1);
            input.known = { before, word, targets: answer.ok ? answer.value : [] };
        }
        return DEBUG_BOOK.targetsFor(input.known.targets, line, at);
    }

    // Delve completes nothing. What is loaded has names, and the parts of a value can be read: that runs no code.
    async function debugNamesAt(input, program, line, at, inside) {
        const named = item => ({ name: item.name, path: item.path || item.name, type: item.shown.type });
        const items = debugKnowsValues(program) ? [...debugSheet(program).values.nodes.values()].filter(node => node.item && node.item.shown).map(node => node.item) : await debugItemsNear(input, program);
        const found = DEBUG_BOOK.namesFor(items.map(named), line, at);
        const whole = !found.length && inside && items.find(item => item.path === inside && item.ref > 0);
        if (!whole) return found;
        let parts = await program.variables(whole);
        // What a pointer points at.
        if (parts.ok && parts.value.length === 1 && !parts.value[0].name && parts.value[0].ref > 0) parts = await program.variables(parts.value[0]);
        return parts.ok ? DEBUG_BOOK.namesFor(parts.value.map(item => ({ ...named(item), path: `${inside}.${item.name}` })), line, at) : [];
    }

    // While the view with the values is closed they are asked for here, once for each place.
    function debugItemsNear(input, program) {
        const place = [program.id, program.stops, program.focus.frame && program.focus.frame.index].join(' ');
        if (!input.near || input.near.place !== place) input.near = { place, items: debugNearItems(program) };
        return input.near.items;
    }

    function showDebugChoices(input, choices) {
        Object.assign(input, { choices, active: choices.length ? 0 : -1, chosen: false });
        const { list, box } = input;
        list.replaceChildren(...choices.map((choice, i) => {
            const row = document.createElement('div');
            row.className = 'cs-row';
            row.id = `${list.id}-${i}`;
            row.setAttribute('role', 'option');
            row.append(debugSpan('cs-row-label', signCode(choice.label)), debugSpan('cs-row-end', signCode(choice.detail).slice(0, 80)));
            return row;
        }));
        list.hidden = !choices.length;
        if (choices.length) placeDebugChoices(input);
        box.setAttribute('aria-expanded', String(!!choices.length));
        list.scrollTop = 0;
        markDebugChoice(input);
    }

    // Below the field when there is room for all of them, else on the side that has more.
    function placeDebugChoices({ list, element, choices }) {
        const [field, view] = [element, element.parentElement].map(box => box.getBoundingClientRect());
        const [above, below] = [field.top - view.top, view.bottom - field.bottom];
        const up = above > below && below < Math.min(186, choices.length * 22 + 12);
        list.classList.toggle('is-above', up);
        list.style.setProperty('--cs-room', `${Math.max(56, Math.min(186, (up ? above : below) - 4))}px`);
    }

    function markDebugChoice(input) {
        const { list, box, active } = input;
        [...list.children].forEach((row, i) => setAttribute(row, 'aria-selected', String(i === active)));
        setAttribute(box, 'aria-activedescendant', active >= 0 ? `${list.id}-${active}` : null);
        const row = list.children[active];
        if (row) row.scrollIntoView({ block: 'nearest' });
    }

    function chooseDebugChoice(input, active) {
        Object.assign(input, { active, chosen: true });
        markDebugChoice(input);
    }

    function closeDebugChoices(input) {
        input.turn++;
        clearTimeout(input.timer);
        if (input.choices.length) showDebugChoices(input, []);
    }

    function takeDebugChoice(input, index) {
        const { box, place, choices } = input;
        const { text, caret } = DEBUG_BOOK.take(place.line, choices[index]);
        const { value } = box;
        closeDebugChoices(input);
        putDebugInput(input, value.slice(0, place.from) + text + value.slice(place.from + place.line.length), place.from + caret);
    }

    // Ctrl+I: an instruction for the selected lines, and the answer as a proposal that is taken or not. The card and the lines are
    // drawn by inline-edit-card.js, the states are in inline-edit-model.js.
    //
    //   startInlineEdit(view, { from, to, instruction, diagnostics, send })
    //                      asks for an instruction for the text from `from` to `to`, or takes the given one; with send it goes off
    //                      at once. diagnostics: [{ line, message, source }] that the answer has to solve
    //   showInlineDiff(view, { from, to, replacement, note, source })
    //                      the same card without a question to a model: a proposal for the place of the text from `from` to `to`.
    //                      note: a sentence of the one who made it, source: who that is
    // Both return false when nothing was opened: the file cannot be changed, or a proposal in this file still waits for a decision.
    // startInlineEdit() with send returns true only when the task went off. showInlineDiff() says in the status bar why it did not
    // open; who starts an edit has to say it, or to do something else.
    //
    // tab.inlineEdit is the one edit of a file. It outlives the editor: the request goes on in a tab that is not in front, and the
    // card comes back with it. When the tab closes, the request ends, and an open proposal waits in inline-edit-closed.js.

    const INLINE_MODEL = window.CodeStudioInlineEditModel;
    const INLINE_REMEMBERED = 20;

    // Why no instruction can be given for this tab, or ''.
    function inlineReason(tab, feature = 'edit') {
        if (tab && tab.diff) return tr('codeStudio.inlineNotInDiff', 'Not in a comparison. Open the file for it.');
        if (!isSourceTab(tab) || tab.problem || !editorViewsOf(tab).length) return tr('codeStudio.inlineNoFile', 'No file is open that can be changed');
        if (!canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        if (holdsCredentials(tab.path, '')) return errorText(aiError('ai_secret_file', 422));
        return feature ? aiState(feature).reason : '';
    }

    function startInlineEdit(view, task = {}) {
        return !(task.send && !inlineTaskFits(view, task)) && openInlineTask(view, task);
    }

    // Whether a task can go off without anybody looking at it first.
    function inlineTaskFits(view, { from, to = from, instruction = '' }) {
        const tab = view && tabOfEditor(view);
        const { LIMITS, countCharacters } = AI_MODEL;
        if (!instruction.trim() || countCharacters(instruction) > LIMITS.instruction || inlineReason(tab)) return false;
        const doc = tabDoc(tab);
        const lines = INLINE_MODEL.wholeLines(doc, from, to);
        const selection = doc.sliceString(lines.from, lines.to);
        return countCharacters(selection) <= LIMITS.selection
            && !aiRefusal('edit', { path: tab.path, ...INLINE_MODEL.editContext(doc, lines.from, lines.to, AI_MODEL), selection, instruction });
    }

    // The card opens in any case. What keeps the task from going off stands in it, with the way out.
    function openInlineTask(view, { from, to = from, instruction = '', diagnostics = [], send = false }) {
        const edit = openInlineEdit(view, from, to, inlineReason(view && tabOfEditor(view)));
        if (!edit) return false;
        const { tab, card: { field } } = edit;
        Object.assign(edit, { diagnostics, choice: instruction ? null : inlineChoiceOf(edit) });
        field.value = instruction || tab.inlineDraft || '';
        if (!instruction) tab.inlineDraft = ''; // The card has it now.
        showInlineEdit(edit);
        if (!instruction) field.select();
        if (send && instruction) {
            sendInlineEdit(edit);
            edit.card.stop.focus({ preventScroll: true }); // No keyboard opens on a phone for it.
        }
        return true;
    }

    function showInlineDiff(view, { from, to = from, replacement, note = '', source = '' } = {}) {
        const tab = view && tabOfEditor(view);
        const doc = tab && tabDoc(tab);
        const text = INLINE_MODEL.cleanAnswer(replacement, tab && tab.mixed);
        const reason = inlineReason(tab, '') || (doc.sliceString(from, to) === text ? tr('codeStudio.inlineUnchanged', 'Aura would not change anything here.') : '');
        if (reason) flashStatus(reason);
        const edit = openInlineEdit(view, from, to, reason);
        if (!edit) return false;
        const original = doc.sliceString(edit.from, edit.to);
        edit.source = source;
        edit.model = INLINE_MODEL.step(INLINE_MODEL.step(edit.model, { type: 'ask', instruction: '', first: true, original }), {
            type: 'answer', note, replacement: doc.sliceString(edit.from, from) + text + doc.sliceString(to, Math.max(to, edit.to))
        });
        showInlineEdit(edit, { focus: false });
        edit.card.take.focus({ preventScroll: true });
        return true;
    }

    // Nothing that waits for a decision is thrown away for another question.
    function openInlineEdit(view, from, to, reason) {
        const tab = view && tabOfEditor(view);
        if (!tab || reason || !inlineParts()) return null;
        if (tab.inlineEdit && ['waiting', 'result'].includes(tab.inlineEdit.model.phase)) {
            showInlineEdit(tab.inlineEdit);
            flashStatus(tr('codeStudio.inlineStillOpen', 'Decide about the open change first'));
            return null;
        }
        if (tab.inlineEdit) endInlineEdit(tab.inlineEdit);
        closeChangePeek();
        const lines = INLINE_MODEL.wholeLines(tabDoc(tab), from, to);
        const edit = tab.inlineEdit = {
            tab, instance: state, place: view === tab.secondaryView ? 1 : 0, from: lines.from, to: lines.to, model: INLINE_MODEL.newEdit(),
            diagnostics: [], choice: null, source: '', control: null, startedAt: 0, retryAt: 0, height: 0, held: null, told: ''
        };
        buildInlineCard(edit);
        keepTab(tab); // The next preview does not take the place of a file in which something is open.
        // Once for each tab: a tab in which a hundred fields were open holds none of them.
        if (!tab.inlineKept) keepForTab(tab, () => { tab.inlineKept = false; if (tab.inlineEdit) endInlineEdit(tab.inlineEdit); });
        tab.inlineKept = true;
        return edit;
    }

    // Brings the tab, the card and the keyboard together.
    function showInlineEdit(edit, { focus = true } = {}) {
        const { tab, card } = edit;
        if (!state.openTabs.includes(tab)) return;
        if (!tabIsShown(tab)) activateTab(state.openTabs.indexOf(tab));
        drawInlineCard(edit);
        if (!mountInlineCard(edit)) return;
        revealInlineCard(edit);
        if (focus) (edit.model.phase === 'result' ? card.take : card.field).focus({ preventScroll: true });
    }

    // Takes the card and the request away. The text of the file stays as it is.
    function endInlineEdit(edit) {
        const { tab, card, model } = edit;
        const words = card.field.value.trim();
        const known = INLINE_MODEL.shownAttempt(model);
        // Words that were not sent wait for the next time.
        if (words && !(known && known.instruction === words) && !(state.inlineAsked || []).includes(words)) {
            if (tab.inlineDraft) rememberInstruction(tab.inlineDraft); // ArrowUp brings it back.
            tab.inlineDraft = words;
        }
        if (edit.control) edit.control.abort();
        edit.control = null;
        clearInterval(edit.clock);
        if (tab.inlineEdit === edit) tab.inlineEdit = null;
        const inside = card.host.contains(document.activeElement);
        const view = inlineViewOf(edit);
        unmountInlineCard(edit);
        renderTabs();
        return inside && view ? view : null;
    }

    /* ---- What it is about ---- */

    // Without a selection an instruction can be about the line or about the function around it.
    function inlineChoiceOf({ tab, from, to }) {
        const doc = tabDoc(tab);
        const line = doc.lineAt(from);
        if (to > line.to || !codeSelectionEmpty(tab)) return null;
        const found = INLINE_MODEL.functionAround(symbolsOfTab(tab), line.number);
        if (!found || found.endLine > doc.lines || found.endLine === found.line) return null;
        return { chosen: 'line', name: found.name, line: { from: line.from, to: line.to }, function: { from: doc.line(found.line).from, to: doc.line(found.endLine).to } };
    }

    function codeSelectionEmpty(tab) {
        const view = focusedEditorView(tab);
        return !view || !view.state || view.state.selection.main.empty;
    }

    function chooseInlineRange(edit, chosen) {
        if (!edit.choice || edit.choice.chosen === chosen) return;
        edit.choice.chosen = chosen;
        Object.assign(edit, { from: edit.choice[chosen].from, to: edit.choice[chosen].to });
        redrawInlineEdit(edit);
        revealInlineCard(edit);
        edit.card.field.focus({ preventScroll: true });
    }

    // Every change of the text goes past here, also in a tab that is not in front.
    on('file-change', ({ tab, changes }) => {
        const edit = tab.inlineEdit;
        const doc = edit && tabDoc(tab);
        if (!edit) return;
        if (!changes || !doc) {
            endInlineEdit(edit);
            return;
        }
        const map = ({ from, to }) => {
            const [start, end] = [changes.mapPos(from, 1), changes.mapPos(to, -1)];
            return { from: Math.min(start, end), to: Math.max(start, end) };
        };
        const moved = map(edit);
        const lines = INLINE_MODEL.wholeLines(doc, moved.from, moved.to);
        const text = lines.from === moved.from && lines.to === moved.to && edit.model.original !== null ? doc.sliceString(moved.from, moved.to) : null;
        Object.assign(edit, { from: lines.from, to: lines.to });
        if (edit.choice) Object.assign(edit.choice, { line: map(edit.choice.line), function: map(edit.choice.function) });
        const known = edit.model;
        edit.model = INLINE_MODEL.step(known, { type: 'text', text });
        if (edit.model !== known && known.phase === 'waiting') giveUpInlineRequest(edit);
        // The editor is still busy with this change.
        queueMicrotask(bind(() => { if (tab.inlineEdit === edit) redrawInlineEdit(edit); }));
    });

    // An editor that is built again gets the card back, and a second one beside it none.
    on('editor-mount', ({ tab }) => {
        const edit = tab.inlineEdit;
        if (edit) {
            drawInlineCard(edit);
            mountInlineCard(edit);
        } else editorViewsOf(tab).forEach(clearInlineView);
    });

    function redrawInlineEdit(edit) {
        drawInlineCard(edit);
        mountInlineCard(edit);
        renderTabs();
    }

    /* ---- Asking ---- */

    function stepInlineEdit(edit, event) {
        const { card } = edit;
        const known = edit.model;
        const next = INLINE_MODEL.step(known, event);
        if (next === known) return;
        edit.model = next;
        // The words in the field belong to the attempt that is shown, unless somebody has gone on writing.
        const [before, after] = [known, next].map(INLINE_MODEL.shownAttempt);
        if (event.type === 'show' && after && before && card.field.value.trim() === before.instruction) {
            card.field.value = after.instruction;
            growInlineField(edit);
        }
        const inside = card.host.contains(document.activeElement);
        const typing = document.activeElement === card.field && !!known.asked && card.field.value.trim() !== known.asked.instruction;
        redrawInlineEdit(edit);
        if (!inside) return;
        if (event.type !== 'show') revealInlineCard(edit);
        if (typing || event.type === 'show') return;
        (next.phase === 'result' && !next.trouble ? card.take : next.phase === 'waiting' && document.activeElement !== card.field ? card.stop : card.field).focus({ preventScroll: true });
    }

    async function sendInlineEdit(edit, again = false) {
        const { tab, card, instance, model } = edit;
        const instruction = card.field.value.trim();
        const reason = inlineReason(tab);
        if (!instruction || model.phase === 'waiting' || edit.retryAt > Date.now() || inlineTooLarge(edit, again)) {
            if (!instruction) card.field.focus({ preventScroll: true });
            return;
        }
        if (reason) {
            flashStatus(reason);
            return;
        }
        const doc = tabDoc(tab);
        const { base, first } = INLINE_MODEL.nextAsk(model, instruction, again);
        const original = doc.sliceString(edit.from, edit.to);
        rememberInstruction(instruction);
        Object.assign(edit, { choice: null, startedAt: Date.now(), retryAt: 0 });
        clearInterval(edit.clock);
        const control = edit.control = new AbortController();
        stepInlineEdit(edit, { type: 'ask', instruction, base, first, original });
        edit.clock = setInterval(bindInstance(instance, () => drawInlineCard(edit)), 1000);
        const work = beginAIWork({
            kind: 'edit', label: `${baseName(tab.path)}: ${TIMELINE_MODEL.shortTask(instruction)}`, show: () => showInlineEdit(edit),
            stop: () => stopInlineEdit(edit)
        });
        const { asked } = edit.model;
        const end = event => { if (isLiveInstance(instance) && edit.control === control) runWithInstance(instance, () => finishInlineRequest(edit, event)); };
        try {
            const answer = await aiRequest('edit', {
                path: tab.path, language: tab.language || '', ...INLINE_MODEL.editContext(doc, edit.from, edit.to, AI_MODEL), selection: asked.base, instruction,
                diagnostics: first ? edit.diagnostics.slice(0, AI_MODEL.LIMITS.problems) : []
            }, { signal: control.signal });
            end({ type: 'answer', replacement: INLINE_MODEL.cleanAnswer(answer.replacement, tab.mixed), note: String(answer.note || '').trim() });
        } catch (err) {
            end(err.name === 'AbortError' || err.code === 'workspace_changed' ? { type: 'stop' } : { type: 'fail', error: err });
        } finally {
            work.done();
        }
    }

    function finishInlineRequest(edit, event) {
        clearInterval(edit.clock);
        edit.control = null;
        edit.retryAt = event.type === 'fail' ? aiErrorInfo(event.error, 'edit').retryAt : 0;
        stepInlineEdit(edit, event);
        if (!edit.retryAt) return;
        edit.clock = setInterval(bindInstance(edit.instance, () => {
            if (edit.retryAt <= Date.now()) clearInterval(edit.clock);
            drawInlineCard(edit);
        }), 1000);
    }

    function giveUpInlineRequest(edit) {
        clearInterval(edit.clock);
        const { control } = edit;
        edit.control = null;
        if (control) control.abort();
    }

    // At once: the next request does not wait for the end of this one.
    function stopInlineEdit(edit) {
        if (edit.model.phase !== 'waiting') return;
        giveUpInlineRequest(edit);
        if (edit.tab.inlineEdit === edit) stepInlineEdit(edit, { type: 'stop' });
    }

    function rememberInstruction(text) {
        state.inlineAsked = [text, ...(state.inlineAsked || []).filter(known => known !== text)].slice(0, INLINE_REMEMBERED);
    }

    /* ---- Taking it, leaving it ---- */

    // The last step of pressInlineTake(). clean: without the signs that nobody sees. One step of undo with only the parts that
    // differ, so that breakpoints and folds beside them stay where they are.
    function takeInlineEdit(edit, clean = false) {
        const { tab, model, from, to } = edit;
        const { replacement, drawn } = INLINE_MODEL.shownAttempt(model);
        const cm = state.cmModule;
        const text = clean ? SEEN.withoutHidden(drawn.hunks, model.original.split('\n'), replacement.split('\n')) : replacement;
        const [before, after] = [model.original, text].map(part => cm.Text.of(part.split('\n')));
        const { length } = tabDoc(tab);
        // Lines that shall go take their line break along.
        const changes = after.length ? docChanges(before, after).map(change => ({ ...change, from: from + change.from, to: from + change.to }))
            : [{ from: to === length ? Math.max(0, from - 1) : from, to: Math.min(length, to + 1), insert: '' }];
        const numbers = inlineNumbers(edit).text;
        const view = inlineViewOf(edit);
        const { head } = view.state.selection.main;
        endInlineEdit(edit);
        applyTabChanges(tab, changes, 'input.ai');
        // Who has gone on somewhere else finds the caret there.
        if (head >= from && head <= to) {
            const last = changes.reduce((end, change) => Math.max(end, change.to), from);
            view.dispatch({ selection: { anchor: cm.ChangeSet.of(changes, length).mapPos(last, 1) }, scrollIntoView: true, userEvent: 'select' });
        }
        view.focus();
        if (before.eq(after)) flashStatus(tr('codeStudio.inlineNothingLeft', 'Without the invisible characters nothing is different here.'));
        else sayInStudio(tr('codeStudio.inlineTaken', 'Taken over: {{numbers}}', { numbers }));
    }

    // Escape means the innermost thing: the request, the question, the proposal, the card.
    function escapeInlineEdit(edit) {
        if (edit.model.phase === 'waiting') {
            stopInlineEdit(edit);
            return true;
        }
        if (edit.asks) {
            edit.asks = null;
            drawInlineCard(edit);
            edit.card.take.focus({ preventScroll: true });
            return true;
        }
        const view = inlineViewOf(edit);
        endInlineEdit(edit);
        if (view) view.focus();
        return true;
    }

    function onInlineKey(edit, event) {
        const { field } = edit.card;
        const typing = event.target === field;
        const word = event.ctrlKey || event.metaKey;
        if (event.isComposing) return;
        const plain = !word && !event.shiftKey && !event.altKey;
        if (event.key === 'Escape') escapeInlineEdit(edit);
        else if (event.key === 'Enter' && word && edit.model.phase === 'result' && !inlineWish(edit)) {
            const { clean, take } = edit.card;
            // With the question open it is the button with the keyboard that is meant.
            if (!event.repeat) pressInlineTake(edit, !edit.asks ? '' : event.target === clean ? 'without' : event.target === take ? 'with' : '');
        }
        else if (event.key === 'Enter' && (word || (typing && plain))) sendInlineEdit(edit, !inlineWish(edit));
        else if (typing && word && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'i') field.select();
        else if (!typing && !word && !event.altKey && event.key.length === 1 && event.key !== ' ' && edit.model.phase !== 'waiting') {
            // Who goes on writing after an answer means the next instruction. The sign itself lands in the field.
            field.focus({ preventScroll: true });
            field.select();
            return;
        } else if (!(typing && plain && ['ArrowUp', 'ArrowDown'].includes(event.key) && recallInstruction(edit, event.key === 'ArrowUp' ? 1 : -1))) return;
        event.preventDefault();
        event.stopPropagation();
    }

    // What is in the field and was not asked yet, or ''.
    function inlineWish({ card, model }) {
        const words = card.field.value.trim();
        const known = INLINE_MODEL.shownAttempt(model);
        return known && known.instruction === words ? '' : words;
    }

    // The arrow keys bring earlier instructions back, while the field is empty or shows one of them.
    function recallInstruction(edit, step) {
        const { field } = edit.card;
        const known = state.inlineAsked || [];
        const at = known.indexOf(field.value);
        if (!known.length || (field.value && at < 0)) return false;
        const next = at + step;
        if (next < -1 || next >= known.length) return false;
        field.value = next < 0 ? '' : known[next];
        growInlineField(edit);
        drawInlineCard(edit);
        return true;
    }

    // While the card is open in an editor, two keys of the editor are about it, wherever the caret is.
    function inlineKeys(tab, cm) {
        const own = run => bind(view => {
            const edit = tab.inlineEdit;
            return !!edit && view.csInline === edit && run(edit, view);
        });
        const held = event => event.repeat && event.key === 'Enter' && (event.ctrlKey || event.metaKey);
        return [cm.Prec.highest(cm.EditorView.domEventHandlers({
            // A key that is held down has seen nothing.
            keydown: (event, view) => held(event) && !!tab.inlineEdit && view.csInline === tab.inlineEdit && tab.inlineEdit.model.phase === 'result'
        })), cm.Prec.highest(cm.keymap.of([
            { key: 'Mod-Enter', run: own(edit => edit.model.phase === 'result' && (pressInlineTake(edit), true)) },
            { key: 'Escape', run: own((edit, view) => (cm.completionStatus(view.state) || !view.state.selection.main.empty && view.state.selection.ranges.length > 1 ? false : escapeInlineEdit(edit))) }
        ]))];
    }

    /* ---- What the card says ---- */

    // The characters of what the next question is about when there are too many of them, else 0. A wish goes on from the proposal.
    function inlineTooLarge(edit, again = false) {
        const { from, to, tab, model, card } = edit;
        const { base } = INLINE_MODEL.nextAsk(model, card.field.value.trim(), again);
        if ((base === null ? to - from : base.length) <= AI_MODEL.LIMITS.selection) return 0;
        const count = AI_MODEL.countCharacters(base === null ? tabDoc(tab).sliceString(from, to) : base);
        return count > AI_MODEL.LIMITS.selection ? count : 0;
    }

    // What has been reported about these lines: the instruction only says that it shall be fixed.
    function inlineAbout({ diagnostics, tab }) {
        const [first] = diagnostics;
        if (!first) return '';
        const text = `${baseName(tab.path)}:${first.line}: ${FIX_MODEL.shorten(first.message, 200)}`;
        const more = new Set(diagnostics.map(({ line }) => line)).size - 1;
        return window.CodeStudioHiddenSigns.mark(more > 0 ? `${text} (+${formatNumber(more)})` : text).text;
    }

    function inlineNumbers(edit) {
        const attempt = INLINE_MODEL.shownAttempt(edit.model);
        const view = inlineViewOf(edit);
        const hunks = attempt && (view ? inlineHunks(edit, attempt, view) : attempt.drawn && attempt.drawn.hunks);
        const { plus, minus } = hunks ? INLINE_MODEL.numbersOf(hunks, edit.model.original) : { plus: 0, minus: 0 };
        return { plus, minus, text: inlineNumbersText(plus, minus) };
    }

    function inlineNumbersText(plus, minus) {
        return [plus && countedText('codeStudio.inlinePlus', ['1 new line', '1 new line', '{{count}} new lines'], plus), minus && countedText('codeStudio.inlineMinus', ['1 old line gone', '1 old line gone', '{{count}} old lines gone'], minus)]
            .filter(Boolean).join(', ');
    }

    function inlineRangeText({ tab, from, to }) {
        const doc = tabDoc(tab);
        if (!doc) return '';
        const [first, last] = [doc.lineAt(from).number, doc.lineAt(to).number];
        return first === last ? tr('codeStudio.inlineLine', 'Line {{line}}', { line: formatNumber(first) }) : tr('codeStudio.inlineLines', 'Lines {{from}} to {{to}}', { from: formatNumber(first), to: formatNumber(last) });
    }

    // Everything that drawInlineCard() writes, out of the state.
    function inlineFace(edit) {
        const { model, card, source, choice } = edit;
        const { phase, trouble } = model;
        const attempt = INLINE_MODEL.shownAttempt(model);
        const range = inlineRangeText(edit);
        const blank = edit.from === edit.to;
        const wish = inlineWish(edit);
        const waiting = phase === 'waiting';
        const result = phase === 'result';
        const large = waiting ? 0 : inlineTooLarge(edit, result && !wish);
        const left = result ? inlineSeenFace(edit) : null;
        const writing = tr('codeStudio.inlineWriting', 'Aura is writing\u2026');
        const face = {
            label: tr('codeStudio.inlineLabel', 'Change with Aura: {{range}}', { range }), range: phase === 'input' && !choice || phase === 'stale' ? range : '',
            placeholder: attempt ? tr('codeStudio.inlineRefine', 'What else should be different?') : blank ? tr('codeStudio.inlineInsert', 'What should be written here?') : tr('codeStudio.inlineAsk', 'What should change?'),
            close: waiting ? tr('codeStudio.stop', 'Stop') : result ? tr('codeStudio.inlineReject', 'Reject') : tr('desktop.close', 'Close'),
            choice: phase === 'input' && choice ? [
                { id: 'line', label: inlineRangeText({ tab: edit.tab, ...choice.line }), chosen: choice.chosen === 'line' },
                { id: 'function', label: tr('codeStudio.inlineFunction', 'Function {{name}}', { name: choice.name }), chosen: choice.chosen === 'function' }
            ] : null,
            say: '', tone: '', way: null, told: '', time: '', numbers: null, tries: null, buttons: {}
        };
        const again = { text: tr('codeStudio.inlineAgain', 'Another try'), title: tr('codeStudio.inlineAgainHint', 'Asks once more, from the lines as they are in the file') };
        const send = { text: attempt ? tr('codeStudio.inlineRefineNow', 'Refine') : blank ? tr('codeStudio.inlineInsertNow', 'Write') : tr('codeStudio.inlineSend', 'Change'), title: shortcutText('Enter'), reason: '' };
        if (large && (!result || wish)) {
            const numbers = { count: formatNumber(large), most: formatNumber(AI_MODEL.LIMITS.selection) };
            Object.assign(face, {
                tone: 'warning', way: { label: tr('codeStudio.aiAskInstead', 'Ask in the panel'), run: () => askInlineInPanel(edit) },
                say: result ? tr('codeStudio.inlineProposalTooLarge', 'The proposal is too large for another wish ({{count}} of {{most}} characters).', numbers)
                    : tr('codeStudio.inlineTooLarge', 'The selection is too large ({{count}} of {{most}} characters).', numbers)
            });
        } else if (phase === 'stale') face.say = face.told = tr('codeStudio.inlineStale', 'These lines have changed in the meantime.');
        else if (trouble && trouble.kind === 'unchanged') face.say = face.told = [tr('codeStudio.inlineUnchanged', 'Aura would not change anything here.'), trouble.note].filter(Boolean).join(' ');
        else if (trouble) {
            const error = edit.retryAt ? Object.assign(Object.create(trouble.error), { retryAfter: Math.max(0, Math.ceil((edit.retryAt - Date.now()) / 1000)) }) : trouble.error;
            const info = aiErrorInfo(error, 'edit', { ask: () => askInlineInPanel(edit) });
            // A screen reader hears the first count and not every second of it.
            Object.assign(face, { tone: 'danger', say: info.text, told: errorText(trouble.error), way: info.action });
        } else if (result) face.say = [source, window.CodeStudioHiddenSigns.mark(attempt.note).text].filter(Boolean).join(': ');
        if (waiting || result) face.say = [inlineAbout(edit), ...(left ? left.notes : []), face.say].filter(Boolean).join('\n');
        if (left && left.notes.length) Object.assign(face, { tone: face.tone || 'warning', way: left.way || face.way });
        send.reason = again.reason = edit.retryAt > Date.now() ? face.say : '';
        if (waiting) {
            Object.assign(face, { time: `${writing} ${auraDuration(Date.now() - edit.startedAt)}`, told: writing });
            face.buttons.stop = { text: tr('codeStudio.stop', 'Stop'), title: shortcutText('Escape') };
        } else if (result) {
            face.numbers = inlineNumbers(edit);
            if (!trouble) face.told = [tr('codeStudio.inlineReady', 'Ready: {{numbers}}', { numbers: face.numbers.text }), ...left.notes].join('. ');
            if (model.attempts.length > 1) face.tries = { text: `${formatNumber(model.at + 1)}/${formatNumber(model.attempts.length)}`, first: !model.at, last: model.at === model.attempts.length - 1 };
            if (!large && !left.asks && (attempt.instruction || wish)) face.buttons.again = again;
            if (!large && !left.asks && wish) face.buttons.send = send;
            Object.assign(face.buttons, left.buttons);
        } else if (phase === 'stale') face.buttons.again = again;
        else {
            if (trouble) send.text = again.text;
            if (!send.reason && !large && !card.field.value.trim()) send.reason = tr('codeStudio.inlineNothing', 'Say first what should change');
            if (!large) face.buttons.send = send;
        }
        return face;
    }

    function askInlineInPanel(edit) {
        const { field } = edit.card;
        const text = field.value.trim();
        const { tab: { path }, diagnostics } = edit;
        // "Fix the reported problems" says nothing without them.
        const attachments = [inlineAttachment(edit.tab, edit), ...diagnostics.map(({ line, message, source }) => FIX_MODEL.problemAttachment({ file: path, line, message, source }, WORKSPACE_ROOT))];
        field.value = ''; // The panel has it.
        endInlineEdit(edit);
        askAura({ text, mode: 'agent', attachments: attachments.slice(0, FIX_MODEL.PROBLEMS_MOST) });
    }

    // Lines of a file for askAura().
    function inlineAttachment(tab, { from, to }) {
        const doc = tabDoc(tab);
        return { kind: 'range', path: tab.path, from: doc.lineAt(from).number, to: doc.lineAt(to).number, label: `${baseName(tab.path)}, ${inlineRangeText({ tab, from, to })}`, text: doc.sliceString(from, to) };
    }

    // A tab whose card cannot be seen says that something waits there. '' without.
    function inlineTabText(tab) {
        const { model } = tab.inlineEdit || {};
        if (!model || tabIsShown(tab)) return '';
        return model.phase === 'waiting' ? tr('codeStudio.inlineWriting', 'Aura is writing\u2026') : model.phase === 'result' ? tr('codeStudio.inlineWaits', 'A proposal of Aura waits here') : '';
    }

    /* ---- The key ---- */

    // For the selection of the editor with the keyboard, or the line of its caret. An open card gets the keyboard; while it still
    // waits for its first instruction, it goes along to another selection.
    function editWithAura() {
        const tab = activeTab();
        const view = focusedEditorView(tab);
        const edit = tab.inlineEdit;
        const { from, to, empty } = view.state.selection.main;
        if (!edit) return startInlineEdit(view, { from, to });
        const lines = INLINE_MODEL.wholeLines(view.state.doc, from, to);
        const moves = view.hasFocus && edit.model.phase === 'input' && !edit.model.trouble && (!empty || lines.from > edit.to || lines.to < edit.from);
        if (moves) {
            Object.assign(edit, { from: lines.from, to: lines.to, place: view === tab.secondaryView ? 1 : 0, diagnostics: [] });
            edit.choice = inlineChoiceOf(edit);
        }
        showInlineEdit(edit);
        return true;
    }

    registerStudioCommands('ai', [
        ['ai-edit', () => tr('codeStudio.aiEdit', 'Change with Aura'), {
            icon: 'ai-edit', shortcut: 'Ctrl+I', scope: 'text', writes: true, words: ['inline edit', 'edit code', 'rewrite', 'generate code', 'instruction', 'copilot', 'umschreiben', 'code schreiben', 'anweisung'],
            why: () => inlineReason(activeTab()), when: () => !inlineReason(activeTab()), run: () => editWithAura()
        }]
    ]);

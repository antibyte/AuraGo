    // Aura: what can be done with the code of an answer. It takes the place of the text that went along with the question, for as
    // long as that text stands in the file exactly once, and the comparison of the editor shows it before anything changes. Under
    // other answers to a question Aura can be asked to do it herself. Every code block can be copied and inserted besides.

    const AURA_OFFER_REST_MS = 400;

    // Under a turn: null | { kind: 'take', source } | { kind: 'do' }.
    function auraOffer(turn, last) {
        if (turn.status !== 'done') return null;
        const blocks = AURA_MODEL.codeBlocks(AURA_MODEL.turnText(turn)).filter(Boolean);
        const { along, intent, mode } = turn.request;
        const source = along && along.source;
        turn.hadPlace = !!source && !!auraPlaceOf(source); // what is drawn, see updateSuggestionStatus()
        // A whole file is only replaced when the task was to rewrite it, and nothing by its tests or by what explains it.
        const fits = source && (source.file ? ['refactor', 'comments'].includes(intent) : !['tests', 'explain'].includes(intent));
        if (turn.hadPlace && blocks.length === 1 && fits) return { kind: 'take', source };
        return last && blocks.length && mode === 'ask' ? { kind: 'do' } : null;
    }

    // Where the text of the question stands now: { from, to }, or null. A file that is closed is looked at when it is needed.
    function auraPlaceOf(source, sure = false) {
        const tab = textTabOf(source.path);
        if (!tab) return sure ? null : { from: 0, to: 0 };
        const { place } = source;
        if (!place || place.tab !== tab || place.revision !== (tab.revision || 0)) {
            const text = editorValue(tab);
            // A whole file is the same or it is not: a line that was added at its top would stay above the new text.
            const at = source.file && text !== source.text ? null : AURA_CONTEXT.onlyPlace(text, source.text);
            source.place = { tab, revision: tab.revision || 0, at };
        }
        return source.place.at;
    }

    function createAuraOffer(turn) {
        const element = document.createElement('div');
        element.className = 'cs-agent-suggestion';
        const button = studioButton('cs-btn is-small', () => {
            if (button.dataset.offer === 'take') askAboutSigns(button, auraCodeOf(turn), { without: tr('codeStudio.signTakeWithout', 'Take over without them'), asIs: tr('codeStudio.signTakeAsIs', 'Take over as it is'), run: code => takeAuraCode(turn, code) });
            else askAura({ text: tr('codeStudio.auraDoItTask', 'Carry out what you have suggested in your last answer.'), mode: 'agent', send: true });
        });
        const note = document.createElement('small');
        note.dataset.agentSuggestionNote = '';
        element.append(button, note);
        return element;
    }

    function updateAuraOffer(element, { kind, source }) {
        const [button, note] = element.children;
        const takes = kind === 'take';
        const block = takes ? null : auraBlock('agent');
        button.dataset.offer = kind;
        setAttribute(button, 'data-agent-apply', takes ? '' : null);
        setAttribute(button, 'data-agent-do', takes ? null : '');
        button.classList.toggle('is-ai', takes);
        setText(button, takes ? tr('codeStudio.auraApply', 'Take over') : tr('codeStudio.auraDoIt', 'Let Aura do it'));
        setAttribute(button, 'title', !takes && !block && auraHold() || null);
        button.disabled = !canWrite() || (!takes && (!!block || !!auraHold()));
        const file = takes ? signText(baseName(source.path)) : '';
        setText(note, !takes ? (block ? block.text : '') : source.file ? tr('codeStudio.auraReplacesFile', 'Replaces the text of {{file}}', { file })
            : source.line ? tr('codeStudio.auraReplacesFrom', 'In {{file}} from line {{line}} on', { file, line: formatNumber(source.line) }) : tr('codeStudio.auraReplacesPart', 'Replaces the part in {{file}}', { file }));
    }

    function auraCodeOf(turn) { return AURA_MODEL.codeBlocks(AURA_MODEL.turnText(turn)).filter(Boolean)[0] || ''; }

    async function takeAuraCode(turn, code) {
        const target = state;
        const { source } = turn.request.along;
        const ask = requestsOf(target);
        if (activeTab() !== textTabOf(source.path) || !activeTab()) {
            try { await ask(() => openFile(source.path, true)); } catch (err) {
                if (ask.here()) runWithInstance(target, () => showOperationError(err));
                return;
            }
        }
        if (!ask.here()) return;
        runWithInstance(target, () => {
            const tab = textTabOf(source.path);
            const place = tab && !tab.problem && canWrite() && auraPlaceOf(source, true);
            const replacement = AURA_CONTEXT.fitCode(code, source.text, source.lineStart);
            if (!place || replacement === source.text) {
                flashStatus(place ? tr('codeStudio.auraSameCode', 'It already stands like this in the file') : tr('codeStudio.auraTextGone', 'The text in {{file}} is another one by now', { file: baseName(source.path) }));
                redrawAuraTurn(turn);
                return;
            }
            const view = focusedEditorView(tab);
            // Without the editor there is no comparison. One step back takes it out again.
            if (view && view.state && view.state.doc) showInlineDiff(view, { ...place, replacement, note: turn.user.text.slice(0, 200), source: 'Aura' });
            else applyTabChanges(tab, { ...place, insert: replacement }, 'input.ai');
        });
    }

    // The text of a tab has changed, or another tab is in front: once the typing rests, the offers are looked at again.
    function updateSuggestionStatus() {
        const panel = state.auraPanel;
        if (!panel) return;
        clearTimeout(panel.offerTimer);
        const offers = state.aura.turns.filter(turn => turn.status === 'done' && turn.request.along && turn.request.along.source);
        if (!offers.length) return;
        panel.offerTimer = setTimeout(bind(() => {
            offers.forEach(turn => {
                if (turn.hadPlace !== !!auraPlaceOf(turn.request.along.source)) turn.version = (turn.version || 0) + 1;
            });
            renderAuraLog();
        }), AURA_OFFER_REST_MS);
    }

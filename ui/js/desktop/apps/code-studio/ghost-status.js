    // What the status bar says about the suggestions, and the only place that says why there are none: on, off, or a pause with its
    // reason. A click opens the switch, the model, what goes to it, and the way out of a pause. See editor-ghost.js.

    const GHOST_KEYS = [['Tab', 'ghostTake', 'Take over'], ['Ctrl+Right', 'ghostWord', 'Word'], ['Escape', 'ghostReject', 'Reject']];

    // What stops them now: { text, more, action, file }, or null. file: only in this file. text is short, more a sentence or ''.
    function ghostTrouble(tab) {
        const { pacer, error } = ghostMemory();
        const ready = aiState('complete');
        if (!ready.available) return { text: ready.reason, more: '', action: ready.action };
        const now = Date.now();
        const again = { label: tr('codeStudio.tryAgain', 'Try again'), run: resumeGhosts };
        if (pacer.pausedUntil === Infinity) {
            const { text, action } = aiErrorInfo(error, '', { again: resumeGhosts });
            return { text, more: '', action: action && action.id !== 'again' ? action : null, again };
        }
        if (pacer.pausedUntil > now) {
            const time = new Date(pacer.pausedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const limited = pacer.cause === 'limited';
            return {
                text: tr('codeStudio.ghostPauseUntil', 'Pause until {{time}}', { time }), again: limited ? null : again, action: null,
                more: limited ? tr('codeStudio.ghostLimited', 'There were too many questions.') : errorText(error)
            };
        }
        const code = tab ? ghostRefusal(tab) : '';
        if (!code) return null;
        const why = {
            ai_ignored_file: tr('codeStudio.ghostFileIgnored', 'Not in this file: Git ignores it'), ai_secret_file: tr('codeStudio.ghostFileSecret', 'Not in this file: it looks like login data')
        }[code];
        return { text: why || errorText(aiError(code, 409)), more: '', action: null, file: true };
    }

    // For somebody who has asked by hand.
    function ghostReasonText(tab) {
        const trouble = ghostTrouble(tab);
        return trouble ? [trouble.text, trouble.more].filter(Boolean).join('. ') : '';
    }

    function resumeGhosts() {
        const memory = ghostMemory();
        memory.pacer.resume();
        memory.error = null;
        clearAITrouble();
        drawGhostStatus();
    }

    registerStatusItem({
        id: 'suggestions', side: 'right', order: 70,
        render() {
            const tab = activeTab();
            if (!isSourceTab(tab) || !ghostParts()) return null;
            const on = editorSettings().aiSuggestions;
            const trouble = on ? ghostTrouble(tab) : null;
            watchGhostPause(trouble);
            return {
                icon: 'spark', short: '', menu: 'dialog', tone: on && !trouble ? 'ai' : 'muted', className: 'cs-status-suggestions', dataset: { ghost: !on ? 'off' : !trouble ? 'on' : trouble.file ? 'file' : 'pause' },
                text: !on ? tr('codeStudio.ghostIsOff', 'Suggestions off') : !trouble ? tr('codeStudio.ghostIsOn', 'Suggestions on')
                    : trouble.file ? tr('codeStudio.ghostNoneHere', 'No suggestions here') : tr('codeStudio.ghostPause', 'Suggestions paused'),
                title: trouble ? trouble.text : tr('codeStudio.settingsAISuggest', 'Suggestions while you type'), run: element => showGhostSettings(element)
            };
        }
    });

    // A pause ends by itself, and then the status bar has to know.
    function watchGhostPause(trouble) {
        const memory = ghostMemory();
        const { pausedUntil } = memory.pacer;
        if (memory.ends === (trouble ? pausedUntil : 0)) return;
        clearTimeout(memory.endTimer);
        memory.ends = trouble ? pausedUntil : 0;
        if (trouble && pausedUntil && pausedUntil < Infinity) memory.endTimer = setTimeout(bind(drawGhostStatus), pausedUntil - Date.now() + 50);
    }

    function drawGhostStatus() {
        renderStatus();
        const { popover } = ghostMemory();
        if (popover) popover.draw();
    }

    /* ---- The popover ---- */

    function showGhostSettings(anchor, { placement = 'top-end', closed } = {}) {
        const memory = ghostMemory();
        const make = (tag, className, ...children) => {
            const element = document.createElement(tag);
            element.className = className;
            element.append(...children);
            return element;
        };
        const id = 'cs-ghost-' + state.windowId;
        const toggle = switchSetting().build({
            key: 'aiSuggestions', value: () => editorSettings().aiSuggestions, change: value => updateEditorSettings({ aiSuggestions: value }), label: tr('codeStudio.settingsAISuggest', 'Suggestions while you type')
        });
        const model = providerSelect({
            id: 'aiSuggestModel', label: tr('codeStudio.settingsAISuggestModel', 'Language model for suggestions'), standard: tr('codeStudio.settingsLikeAura', 'Same as Aura'),
            value: () => editorSettings().aiSuggestModel || '', change: value => updateEditorSettings({ aiSuggestModel: value || null })
        });
        const field = model.control();
        const trouble = make('div', 'cs-ghost-trouble', make('p', ''), make('span', 'cs-ghost-ways'));
        trouble.setAttribute('role', 'status');
        const cost = make('p', '');
        const notes = make('p', 'cs-ghost-notes');
        const count = make('span', '');
        const keys = make('span', 'cs-ghost-keys', ...GHOST_KEYS.map(([key, name, english]) => make('span', '', make('kbd', 'cs-kbd', shortcutText(key)), tr('codeStudio.' + name, english))));
        const content = make('div', 'cs-ghost-settings',
            make('div', 'cs-popover-head', make('span', '', tr('codeStudio.settingsAISuggest', 'Suggestions while you type')), toggle.control()),
            make('div', 'cs-ghost-body', trouble, cost, make('label', 'cs-ghost-model', make('span', '', tr('codeStudio.ghostModel', 'Language model')), field), notes, keys),
            make('div', 'cs-popover-foot', count));
        content.id = id;

        const draw = () => {
            const stops = ghostTrouble(activeTab());
            const { pacer, skipped } = memory;
            const name = aiState('complete').model;
            toggle.update();
            model.update();
            trouble.hidden = !stops;
            if (stops) {
                setText(trouble.firstChild, [stops.text, stops.more].filter(Boolean).join('. '));
                syncChildren(trouble.lastChild, [stops.action, stops.again].filter(Boolean).map((way, index) => ({ key: way.label, way, index })), ({ way }) => {
                    const button = studioButton('cs-btn is-small', () => button.csRun());
                    button.textContent = way.label;
                    return button;
                }, (button, { way }) => { button.csRun = bind(way.run); });
                trouble.lastChild.hidden = !trouble.lastChild.childElementCount;
            }
            setText(cost, name ? tr('codeStudio.ghostCost', 'With every pause in typing the code around the cursor goes to {{model}}. That costs tokens.', { model: name })
                : tr('codeStudio.settingsAISuggestHint', 'With every pause the code around the cursor goes to the language model. That costs tokens.'));
            setText(notes, [pacer.slow && tr('codeStudio.ghostSlow', 'This model thinks before each answer. A fast one fits better for suggestions.'), skipped].filter(Boolean).join('\n'));
            notes.hidden = !notes.textContent;
            setText(count, countedText('codeStudio.ghostCount', ['In this session: 1 question', '', 'In this session: {{count}} questions'], pacer.count));
        };
        const handle = openPopover(anchor, content, {
            placement, label: tr('codeStudio.settingsAISuggest', 'Suggestions while you type'), className: 'cs-ghost-popover',
            onClose: () => {
                memory.popover = null;
                if (closed) closed();
            }
        });
        if (!handle) return;
        memory.popover = { handle, draw };
        draw();
        loadAuraProviders();
    }

    /* ---- The start page ---- */

    const GHOST_HINT_KEY = 'aurago.codeStudio.suggestionsSeen';

    // They are off until somebody wants them, so one line on the start page says that they exist. It goes for good once it was opened.
    function ghostHint() {
        let seen = false;
        let opened = false; // It holds the popover, so it stays as long as that is there.
        try { seen = !!localStorage.getItem(GHOST_HINT_KEY); } catch (_) { /* no storage: it comes back */ }
        const button = studioButton('cs-start-hint', () => {
            try { localStorage.setItem(GHOST_HINT_KEY, '1'); } catch (_) { /* as above */ }
            opened = true;
            showGhostSettings(button, { placement: 'bottom-start', closed: () => requestAnimationFrame(bind(() => {
                [seen, opened] = [true, false];
                const focused = document.activeElement === button;
                draw();
                if (focused) focusStartPage();
            })) });
        });
        button.innerHTML = csIcon('spark', 14);
        button.append(tr('codeStudio.ghostHint', 'Aura can suggest the next lines while you type'));
        const draw = bind(() => { button.hidden = !opened && (seen || editorSettings().aiSuggestions || !aiState('complete').available); });
        draw();
        on('settings', draw);
        on('ai', draw);
        return button;
    }

    on('ai', ({ kind }) => {
        const { ghost } = state;
        if (!ghost) return;
        // Another feature got an answer, so the way to the model is open again.
        if (kind === 'state' && ghost.pacer.cause === 'hard' && ghost.pacer.pausedUntil && !state.aiTrouble && aiState('complete').available) ghost.pacer.resume();
        if (ghost.popover) ghost.popover.draw();
    });

    // Aura: the field for the next message with its chips, the mode, what can be added, dictation, send and stop, and the line above
    // it that says what stands in the way. The field is built once, so typed and dictated text, the cursor and the undo steps
    // outlive everything that happens around it.

    const AURA_FIELD_HEIGHT = 200;
    const AURA_TASKS = ['explain', 'tests', 'comments', 'refactor'];

    function createAuraComposer(host) {
        const gate = document.createElement('div');
        gate.className = 'cs-aura-gate';
        gate.hidden = true;
        setAttribute(gate, 'role', 'group');
        const form = document.createElement('form');
        form.className = 'cs-agent-form';
        form.dataset.agentForm = '';
        const chips = document.createElement('div');
        chips.className = 'cs-agent-context';
        chips.dataset.agentContext = '';
        setAttribute(chips, 'role', 'group');
        setAttribute(chips, 'aria-label', tr('codeStudio.auraGoesAlong', 'Goes along with the message'));
        const box = document.createElement('textarea');
        Object.assign(box, { name: 'message', rows: 1, autocomplete: 'off', spellcheck: false, enterKeyHint: 'send', placeholder: tr('codeStudio.auraPlaceholder', 'Task or question, @ for files') });
        setAttribute(box, 'aria-label', tr('codeStudio.agentPlaceholder', 'Task or question'));
        const tools = document.createElement('div');
        tools.className = 'cs-agent-tools';
        const plus = studioButton('cs-iconbtn', () => openMenu(plus, auraPlusItems, { placement: 'top-start', label: plus.title }));
        plus.dataset.auraPlus = '';
        setIcon(plus, 'plus', 15);
        setAttribute(plus, 'title', tr('codeStudio.auraPlus', 'Add'));
        setAttribute(plus, 'aria-label', plus.title);
        setAttribute(plus, 'aria-haspopup', 'menu');
        const mode = studioButton('cs-btn is-ghost is-small', () => openMenu(mode, auraModeItems, { placement: 'top-start', label: tr('codeStudio.auraModeLabel', 'What Aura may do') }));
        mode.dataset.auraMode = '';
        mode.innerHTML = `<span></span>${csIcon('chevron-down', 11)}`;
        setAttribute(mode, 'aria-haspopup', 'menu');
        const space = document.createElement('span');
        space.className = 'cs-agent-space';
        const send = document.createElement('button');
        send.className = 'cs-iconbtn is-ai cs-agent-send';
        setIcon(send, 'send', 15);
        const stop = studioButton('cs-iconbtn cs-agent-stop', () => {
            stopAura();
            box.focus();
        });
        stop.dataset.agentStop = '';
        stop.innerHTML = '<span class="cs-aura-icon"></span>';
        tools.append(plus, mode, space);
        if (window.AuraDictation) tools.append(window.AuraDictation.createButton({ target: '[name="message"]', scope: '[data-agent-form]' }));
        tools.append(send, stop);
        form.append(chips, box, tools);
        host.append(gate, form);
        Object.assign(state.auraPanel, { gate, form, chips, box, mode, send, stop, grow: growingField(box, AURA_FIELD_HEIGHT) });
        wireAuraComposer(state.auraPanel);
        createAuraMentions(state.auraPanel);
        setAuraDraft(state.aura.draft);
    }

    function wireAuraComposer({ form, box }) {
        box.addEventListener('input', bind(() => {
            state.aura.draft = box.value;
            state.auraPanel.grow();
            updateAuraComposer();
            followAuraDraft();
            renderAuraChips(); // A name behind "@" that is gone from the text does not go along any more.
        }));
        box.addEventListener('keydown', bind(event => {
            if (event.isComposing || event.defaultPrevented) return; // The list of names comes first, see aura-mention.js.
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                form.requestSubmit();
            } else if (event.key === 'ArrowUp' && !box.value) {
                const last = state.aura.turns.at(-1);
                if (!last) return;
                event.preventDefault();
                setAuraDraft(last.user.text);
            }
        }));
        form.addEventListener('submit', bind(event => {
            event.preventDefault();
            state.aura.draft = box.value; // Dictation and extensions of the browser may write without an event.
            sendAuraDraft();
        }));
        // A reload ends the turn, and the server does not say why. The next page does. Some browsers cut the connection before they
        // tell the page that it goes, so the first word about leaving counts as well.
        const ways = { beforeunload: bind(() => { state.aura.leaving = Date.now(); }), pagehide: bind(() => { if (state.aura.running) rememberAuraCut(state.aura.running); }) };
        Object.entries(ways).forEach(([type, listener]) => window.addEventListener(type, listener));
        registerDisposer(() => Object.entries(ways).forEach(([type, listener]) => window.removeEventListener(type, listener)));
    }

    function setAuraDraft(text) {
        state.aura.draft = text;
        followAuraDraft();
        if (!state.auraPanel) return; // The panel takes it when it is built.
        state.auraPanel.box.value = text;
        state.auraPanel.grow();
        updateAuraComposer();
        renderAuraChips();
    }

    // A task from another part of the studio goes below what is already in the field, where it can be read before it is sent.
    function addAuraTask(task) {
        const { draft } = state.aura;
        if (task) setAuraDraft((draft.trim() ? draft.trimEnd() + '\n\n' : '') + task);
        if (!state.auraPanel) return;
        const { box } = state.auraPanel;
        box.focus({ preventScroll: true });
        box.setSelectionRange(box.value.length, box.value.length);
        box.scrollTop = box.scrollHeight;
    }

    // What goes off now. The field is empty then.
    function takeAuraField() {
        const field = { text: state.aura.draft.trim(), attachments: auraFieldAttachments() };
        state.aura.attachments = [];
        setAuraDraft('');
        return field;
    }

    function focusAgentInput() {
        if (state.auraPanel) state.auraPanel.box.focus({ preventScroll: true });
    }

    /* ---- Mode ---- */

    function auraModeItems() {
        const item = (mode, label, hint) => {
            const block = auraBlock(mode);
            return { type: 'radio', id: mode, label, hint, checked: auraMode() === mode, disabled: !!block, reason: block ? block.text : '', run: () => setAuraMode(mode) };
        };
        return [
            item('ask', tr('codeStudio.auraModeAsk', 'Ask'), tr('codeStudio.auraModeAskHint', 'Reads, changes nothing')),
            item('agent', tr('codeStudio.auraModeAgent', 'Agent'), tr('codeStudio.auraModeAgentHint', 'Changes files, you can reset them'))
        ];
    }

    /* ---- What stands in the way ---- */

    // The line above the field: { id, text, works, title, note, actions: [{ id, label, run, kind, disabled }] }, or null.
    function auraGate() {
        const { conversation, running, waiting } = state.aura;
        const stopAction = (work, run) => ({ id: 'stop', label: work && work.stopping ? tr('codeStudio.aiStopping', 'Stopping…') : tr('codeStudio.stop', 'Stop'), disabled: !!(work && work.stopping), run });
        const off = auraBlock('ask');
        if (off) return { id: 'off', text: off.text, actions: [aiAction(off.action)].filter(Boolean) };
        const place = auraElsewhere();
        if (place) {
            return {
                id: 'elsewhere', works: true, actions: [stopAction(conversation.running, stopAuraElsewhere)],
                text: place === 'window' ? tr('codeStudio.auraOtherWindow', 'Aura works on this in another window') : tr('codeStudio.auraOtherPage', 'Aura works on this in another tab or on another device')
            };
        }
        if (running && running.conversation !== conversation) {
            return {
                id: 'busy', works: true, text: tr('codeStudio.auraBusyIn', 'Aura is still working in “{{title}}”', { title: TIMELINE_MODEL.shortTask(running.conversation.title, 36) }),
                actions: [{ id: 'go', label: tr('codeStudio.auraGoThere', 'Go there'), run: () => showConversation(running.conversation) }, stopAction(running, () => stopAura())]
            };
        }
        if (waiting) return auraWaitingGate(waiting);
        if (openAuraQuestion()) return { id: 'question', text: tr('codeStudio.auraHasQuestion', 'Aura has a question'), actions: [{ id: 'answer', label: tr('codeStudio.auraToQuestion', 'To the question'), kind: '', run: goToAuraQuestion }] };
        const alone = state.aura.mode === 'agent' && auraBlock('agent');
        return alone ? { id: 'only-ask', text: tr('codeStudio.auraOnlyAsks', 'Aura may not control the desktop. You can ask her.'), title: alone.text, actions: [aiAction(alone.action)].filter(Boolean) } : null;
    }

    function auraWaitingGate({ request, saving }) {
        const files = auraUnsavedFiles();
        const button = (id, label, kind = '') => ({ id, label, kind, disabled: saving, run: () => answerAuraWaiting(id) });
        const gate = {
            id: 'unsaved', works: saving, title: files.map(codeStudioDesktopPath).join('\n'), note: request.field ? '' : TIMELINE_MODEL.shortTask(request.text),
            text: saving ? tr('codeStudio.auraSaving', 'Saving…') : files.length ? auraUnsavedText() : tr('codeStudio.auraAllSaved', 'Everything is saved now'), cancel: () => answerAuraWaiting('cancel')
        };
        gate.actions = !files.length && !saving ? [button('send', tr('desktop.send', 'Send'), 'ai')] : [
            button('save', tr('codeStudio.auraSaveAndSend', 'Save and send'), 'ai'), button('send', tr('codeStudio.auraSendUnsaved', 'Send without saving')), button('always', tr('codeStudio.auraAlwaysSave', 'Always save'))
        ];
        return gate;
    }

    function renderAuraGate() {
        const { gate, box } = state.auraPanel;
        const now = auraGate();
        const hadFocus = gate.contains(document.activeElement);
        gate.hidden = !now;
        gate.auraGate = now;
        if (!now) {
            if (hadFocus) box.focus({ preventScroll: true });
            return;
        }
        if (gate.dataset.gate !== now.id) {
            gate.dataset.gate = now.id;
            gate.innerHTML = '<span class="cs-aura-icon"></span><div class="cs-aura-gate-text"><p></p><small></small></div><div class="cs-aura-gate-actions"></div>';
            const cancel = studioButton('cs-iconbtn is-small', () => gate.auraGate && gate.auraGate.cancel && gate.auraGate.cancel());
            cancel.dataset.gateCancel = '';
            setIcon(cancel, 'close', 13);
            setAttribute(cancel, 'title', tr('codeStudio.notNow', 'Not now'));
            setAttribute(cancel, 'aria-label', cancel.title);
            gate.append(cancel);
        }
        const [icon, text, actions, cancel] = gate.children;
        icon.classList.toggle('is-running', !!now.works);
        setIcon(icon, now.works ? '' : { unsaved: 'save', question: 'ask' }[now.id] || 'info', 14);
        setText(text.firstElementChild, now.text);
        setText(text.lastElementChild, now.note || '');
        setAttribute(text, 'title', now.title || null);
        setAttribute(gate, 'aria-label', now.text);
        cancel.hidden = !now.cancel;
        cancel.disabled = !!now.works;
        syncChildren(actions, now.actions.map(action => ({ key: action.id, action })), ({ action }) => {
            const button = studioButton('cs-btn is-small', () => button.auraRun());
            button.dataset.gateAction = action.id;
            return button;
        }, (button, { action }) => {
            button.auraRun = action.run;
            button.classList.toggle('is-ai', action.kind === 'ai');
            setText(button, action.label);
            button.disabled = !!action.disabled;
        });
        if (hadFocus && !gate.contains(document.activeElement)) box.focus({ preventScroll: true });
    }

    function focusAuraGate() {
        const button = state.auraPanel && state.auraPanel.gate.querySelector('button:not(:disabled)');
        if (button) button.focus();
    }

    function updateAuraComposer() {
        if (!state.auraPanel) return;
        const { box, mode, send, stop } = state.auraPanel;
        const { running, conversation, waiting } = state.aura;
        const works = !!running && running.conversation === conversation;
        const focused = document.activeElement === stop;
        renderAuraGate();
        send.hidden = works;
        stop.hidden = !works;
        if (focused && stop.hidden) box.focus();
        const off = !!auraBlock('ask');
        send.disabled = off || !box.value.trim() || !!auraElsewhere() || (!!running && !works) || !!(waiting && waiting.saving);
        const label = tr('desktop.send', 'Send');
        setAttribute(send, 'title', label);
        setAttribute(send, 'aria-label', label);
        if (works) {
            const text = running.stopping ? tr('codeStudio.aiStopping', 'Stopping…') : tr('codeStudio.stop', 'Stop');
            const icon = stop.firstElementChild;
            icon.classList.toggle('is-running', running.stopping);
            setIcon(icon, running.stopping ? '' : 'stop', 14);
            setAttribute(stop, 'title', text);
            setAttribute(stop, 'aria-label', text);
            setAttribute(stop, 'aria-disabled', running.stopping ? 'true' : null);
        }
        const agent = auraMode() === 'agent';
        setText(mode.firstElementChild, agent ? tr('codeStudio.auraModeAgent', 'Agent') : tr('codeStudio.auraModeAsk', 'Ask'));
        setAttribute(mode, 'title', agent ? tr('codeStudio.auraModeAgentHint', 'Changes files, you can reset them') : tr('codeStudio.auraModeAskHint', 'Reads, changes nothing'));
        mode.disabled = off;
    }

    /* ---- A copy of the field ---- */

    // What nobody has but this page: the field, a task that waits, and a message that has not reached the server. It is kept like
    // the text of a tab (drafts.js) for each window and workspace, unless it holds credentials.
    function auraDraftValue(aura = state.aura) {
        const { running, waiting, draft } = aura;
        const onTheWay = new Set([...aura.turns, ...(running ? [running.turn] : [])].filter(turn => !turn.heard).map(turn => turn.user.text));
        const text = [...onTheWay, waiting && waiting.request.text, draft].filter(part => part && part.trim()).join('\n\n');
        const attachments = aura.attachments.filter(item => !item.loading && !holdsCredentials('', item.text));
        return text || attachments.length ? { text, attachments } : null;
    }

    function hasAuraDraft(instance) { return !!instance.aura.draft.trim() || !!auraDraftValue(instance.aura); }

    function followAuraDraft() {
        const owner = state.aura.field;
        if (!hasAuraDraft(state)) dropDraft(owner);
        else if (draftsWanted() && isLiveInstance(state)) scheduleDraft(owner, writeAuraDraft);
    }

    function writeAuraDraft() {
        const owner = state.aura.field;
        clearTimeout(owner.draftTimer);
        owner.draftSince = 0;
        const value = auraDraftValue();
        if (value && draftsWanted() && state.sessionPlace && !holdsCredentials('', value.text)) writeDraft(owner, 'aura', String(state.sessionPlace), JSON.stringify(value), {});
        else dropDraft(owner);
    }

    // The window or the workspace goes: what still waits for a pause is written now.
    function leaveAuraDraft() { if (state.aura.field.draftSince) writeAuraDraft(); }

    // What has no copy, because it holds credentials or no copies are wanted, stays in the page while the window is elsewhere.
    const auraLeftFields = new Map(); // workspace#place -> { text, attachments }

    function keepAuraField() {
        const place = `${state.workspaceId}#${state.sessionPlace}`;
        const value = auraDraftValue();
        if (value) auraLeftFields.set(place, value);
        else auraLeftFields.delete(place);
    }

    async function takeAuraDraft(target) {
        const here = sameWorkspace(target);
        const place = `${target.workspaceId}#${target.sessionPlace}`;
        const left = auraLeftFields.get(place);
        const found = await draftsFor(target, 'aura');
        // Another window that has closed leaves its text to the last one that is there.
        const mine = found.get(String(target.sessionPlace)) || (windowsOnWorkspace(target.workspaceId).length === 1 ? Array.from(found.values())[0] : null);
        if ((!mine && !left) || !here() || hasAuraDraft(target)) return;
        let value = left;
        try { value = value || JSON.parse(mine.text); } catch (_) { /* not from here */ }
        if (!value || typeof value.text !== 'string') return;
        runWithInstance(target, () => {
            auraLeftFields.delete(place);
            if (mine) state.aura.field.draft = { key: mine.draft.key, id: mine.draft.id };
            state.aura.attachments = (Array.isArray(value.attachments) ? value.attachments : []).filter(item => item && AURA_KINDS.includes(item.kind));
            setAuraDraft(value.text);
        });
    }

    on('workspace', (_detail, instance) => { takeAuraDraft(instance); });

    /* ---- The ready-made tasks ---- */

    function auraTaskLabel(id) {
        return {
            explain: () => tr('codeStudio.explain', 'Explain'), tests: () => tr('codeStudio.generateTests', 'Generate Tests'),
            comments: () => tr('codeStudio.generateComments', 'Generate Comments'), refactor: () => tr('codeStudio.refactor', 'Refactor')
        }[id]();
    }

    AURA_TASKS.forEach(id => registerCommand({
        id, category: 'aura', writes: true, label: () => auraTaskLabel(id), icon: { explain: 'ai-explain', tests: 'ai-test', comments: 'ai-document', refactor: 'ai-edit' }[id],
        when: () => !state.aura.running && isSourceTab(activeTab()), run: () => runCodeAction(id)
    }));

    // An empty conversation offers up to three things that fit what is open.
    function auraStarters() {
        const tab = activeTab();
        if (!isSourceTab(tab)) {
            return [
                { id: 'project', icon: 'ai-explain', label: tr('codeStudio.auraStartProject', 'Explain this project'), text: tr('codeStudio.auraStartProjectTask', 'Explain what this project does and how it is built.') },
                { id: 'begin', icon: 'run', label: tr('codeStudio.auraStartRun', 'How do I start it?'), text: tr('codeStudio.auraStartRunTask', 'How is this project started and tested? Name the commands.') }
            ];
        }
        const file = baseName(tab.path);
        const wrong = problemsForFile(tab.path).some(problem => problem.severity === 'error');
        const path = quotedPath(searchResultLabel(tab.path));
        const fixThis = path ? tr('codeStudio.auraStartFixTask', 'Fix the errors in {{path}}.', { path }) : tr('codeStudio.auraStartFixOpen', 'Fix the errors in the open file.');
        return [
            ...(wrong ? [{ id: 'fix', icon: 'ai-fix', mode: 'agent', label: tr('codeStudio.auraStartFix', 'Fix the errors in {{file}}', { file }), text: fixThis }] : []),
            { id: 'explain', icon: 'ai-explain', label: tr('codeStudio.auraStartExplain', 'Explain {{file}}', { file }) }, { id: 'tests', icon: 'ai-test', label: tr('codeStudio.auraStartTests', 'Write tests for {{file}}', { file }) },
            ...(wrong ? [] : [{ id: 'refactor', icon: 'ai-edit', label: tr('codeStudio.auraStartRefactor', 'Tidy up {{file}}', { file }) }])
        ];
    }

    function createAuraWelcome() {
        const welcome = document.createElement('div');
        welcome.className = 'cs-agent-welcome';
        const text = document.createElement('p');
        text.textContent = tr('codeStudio.auraWelcome', 'Ask something about your code or give Aura a task.');
        const list = document.createElement('div');
        welcome.append(text, list);
        return welcome;
    }

    function updateAuraWelcome(welcome) {
        syncChildren(welcome.lastElementChild, auraStarters().map(starter => ({ key: starter.id, starter })), ({ starter }) => {
            const button = studioButton('cs-quick-action cs-row', () => {
                const { id, text, mode = 'ask' } = button.auraStarter;
                if (text) askAura({ text, mode, send: true });
                else runCodeAction(id);
            });
            button.dataset.codeAction = starter.id;
            button.innerHTML = `${csIcon(starter.icon, 15)}<span class="cs-row-label"></span>`;
            return button;
        }, (button, { starter }) => {
            button.auraStarter = starter;
            setText(button.lastElementChild, starter.label);
            button.disabled = !!auraBlock(starter.mode === 'agent' ? 'agent' : 'ask') || !!state.aura.running;
        });
    }

    function updateQuickActions() {
        if (!state || !state.auraPanel) return;
        const welcome = state.auraPanel.list.querySelector('.cs-agent-welcome');
        if (welcome) updateAuraWelcome(welcome);
        updateAuraComposer();
    }

    on('ai', ({ kind }) => { if (kind === 'state') updateQuickActions(); });

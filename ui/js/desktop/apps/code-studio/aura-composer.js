    // Aura: the field for the next message with its chips, the ready-made tasks, dictation, send and stop. It is built once, so
    // typed and dictated text, the cursor and the undo steps of the field outlive everything that happens around it.

    const AURA_DRAFT_KEY = 'aurago.codeStudio.auraDraft.v1';
    const AURA_DRAFT_LIMIT = 20000;
    const AURA_FIELD_HEIGHT = 200;
    const AURA_TASKS = ['explain', 'tests', 'comments', 'refactor'];

    function createAuraComposer(host) {
        const form = document.createElement('form');
        form.className = 'cs-agent-form';
        form.dataset.agentForm = '';
        const chips = document.createElement('div');
        chips.className = 'cs-agent-context';
        chips.dataset.agentContext = '';
        setAttribute(chips, 'role', 'group');
        setAttribute(chips, 'aria-label', tr('codeStudio.auraGoesAlong', 'Goes along with the message'));
        const box = document.createElement('textarea');
        Object.assign(box, { name: 'message', rows: 1, autocomplete: 'off', spellcheck: false, enterKeyHint: 'send', placeholder: tr('codeStudio.agentPlaceholder', 'Task or question') });
        setAttribute(box, 'aria-label', box.placeholder);
        const note = document.createElement('p');
        note.className = 'cs-agent-note';
        note.hidden = true;
        const tools = document.createElement('div');
        tools.className = 'cs-agent-tools';
        const tasks = studioButton('cs-btn is-ghost is-small', () => openMenu(tasks, () => commandMenu(AURA_TASKS), { label: tr('codeStudio.auraTasks', 'Tasks') }));
        tasks.dataset.auraTasks = '';
        tasks.innerHTML = `<span>${esc(tr('codeStudio.auraTasks', 'Tasks'))}</span>${csIcon('chevron-down', 11)}`;
        setAttribute(tasks, 'aria-haspopup', 'menu');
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
        setIcon(stop, 'stop', 14);
        setAttribute(stop, 'title', tr('codeStudio.stop', 'Stop'));
        setAttribute(stop, 'aria-label', tr('codeStudio.stop', 'Stop'));
        tools.append(tasks, space);
        if (window.AuraDictation) tools.append(window.AuraDictation.createButton({ target: '[name="message"]', scope: '[data-agent-form]' }));
        tools.append(send, stop);
        form.append(chips, box, note, tools);
        host.append(form);
        Object.assign(state.aura, { form, chips, box, note, tasks, send, stop });
        wireAuraComposer(state.aura);
        setAuraDraft(state.agentDraft || takeStoredDraft());
    }

    function wireAuraComposer({ form, box }) {
        box.addEventListener('input', bind(() => {
            state.agentDraft = box.value;
            growAuraField();
            updateAuraComposer();
        }));
        box.addEventListener('keydown', bind(event => {
            if (event.isComposing) return;
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                form.requestSubmit();
            } else if (event.key === 'ArrowUp' && !box.value) {
                const last = state.agentMessages.filter(message => message.role === 'user').at(-1);
                if (!last) return;
                event.preventDefault();
                setAuraDraft(last.text);
            }
        }));
        form.addEventListener('submit', bind(event => {
            event.preventDefault();
            const message = box.value.trim();
            if (!message || !canWrite()) return;
            if (state.agentBusy) {
                flashStatus(tr('codeStudio.auraStillBusy', 'Aura is still working. Your text stays here.'));
                return;
            }
            setAuraDraft('');
            sendAgentMessage(message);
        }));
        // A page that reloads and a window that closes leave the unsent text for the next window of the same workspace.
        const keep = bind(storeAuraDraft);
        window.addEventListener('pagehide', keep);
        registerDisposer(() => {
            window.removeEventListener('pagehide', keep);
            keep();
        });
    }

    function setAuraDraft(text) {
        state.agentDraft = text;
        state.aura.box.value = text;
        growAuraField();
        updateAuraComposer();
    }

    // A task from another part of the studio goes below what is already in the field, where it can be read before it is sent.
    function addAuraTask(task) {
        const { box } = state.aura;
        setAuraDraft((box.value.trim() ? box.value.trimEnd() + '\n\n' : '') + task);
        box.focus({ preventScroll: true });
        box.setSelectionRange(box.value.length, box.value.length);
        box.scrollTop = box.scrollHeight;
    }

    function storeAuraDraft() {
        const text = state && state.agentDraft;
        if (!text || !text.trim()) return;
        try { sessionStorage.setItem(AURA_DRAFT_KEY, JSON.stringify({ workspace: agentWorkspaceId(), text: text.slice(0, AURA_DRAFT_LIMIT) })); } catch (_) { /* storage is full or off */ }
    }

    function takeStoredDraft() {
        try {
            const stored = JSON.parse(sessionStorage.getItem(AURA_DRAFT_KEY) || 'null');
            if (!stored || stored.workspace !== agentWorkspaceId() || typeof stored.text !== 'string') return '';
            sessionStorage.removeItem(AURA_DRAFT_KEY);
            return stored.text;
        } catch (_) { return ''; }
    }

    function growAuraField() {
        const { box } = state.aura;
        if (!box.offsetParent) return; // hidden: update() of the view does it when the field shows again
        box.style.height = 'auto';
        box.style.height = Math.min(AURA_FIELD_HEIGHT, box.scrollHeight) + 'px';
    }

    function updateAuraComposer() {
        const { box, note, send, stop, tasks } = state.aura;
        const reason = canWrite() ? '' : tr('codeStudio.auraReadOnly', 'The desktop is read-only. Aura is off here.');
        const label = tr('desktop.send', 'Send');
        const focused = document.activeElement === stop;
        send.hidden = state.agentBusy;
        stop.hidden = !state.agentBusy;
        if (focused && stop.hidden) box.focus();
        send.disabled = !!reason || !box.value.trim();
        setAttribute(send, 'title', reason ? `${label}\n${reason}` : label);
        setAttribute(send, 'aria-label', label);
        note.hidden = !reason;
        setText(note, reason);
        tasks.disabled = state.agentBusy;
    }

    function focusAgentInput() {
        if (state.aura) state.aura.box.focus({ preventScroll: true });
    }

    /* ---- The ready-made tasks ---- */

    function auraTaskLabel(id) {
        return {
            explain: () => tr('codeStudio.explain', 'Explain'), tests: () => tr('codeStudio.generateTests', 'Generate Tests'),
            comments: () => tr('codeStudio.generateComments', 'Generate Comments'), refactor: () => tr('codeStudio.refactor', 'Refactor')
        }[id]();
    }

    AURA_TASKS.forEach(id => registerCommand({
        id, category: 'aura', writes: true, label: () => auraTaskLabel(id), icon: { explain: 'ai-explain', tests: 'ai-test', comments: 'ai-document', refactor: 'ai-edit' }[id],
        when: () => !state.agentBusy && isSourceTab(activeTab()), run: () => runCodeAction(id)
    }));

    // An empty conversation offers the tasks with their names.
    function createAuraWelcome() {
        const welcome = document.createElement('div');
        welcome.className = 'cs-agent-welcome';
        const text = document.createElement('p');
        text.textContent = tr('codeStudio.agentWelcome', 'Ask about this project or give a task. Aura sees the open file and your selection.');
        welcome.append(text);
        AURA_TASKS.forEach(id => {
            const button = studioButton('cs-quick-action cs-row', () => runCodeAction(id));
            button.dataset.codeAction = id;
            button.innerHTML = `${csIcon(commandTable.get(id).icon, 15)}<span class="cs-row-label">${esc(auraTaskLabel(id))}</span>`;
            welcome.append(button);
        });
        return welcome;
    }

    function updateQuickActions() {
        const aura = state && state.aura;
        if (!aura) return;
        aura.list.querySelectorAll('[data-code-action]').forEach(button => {
            const reason = unavailableReason(button.dataset.codeAction);
            button.disabled = !!reason || state.agentBusy;
            setAttribute(button, 'title', reason || null);
        });
        updateAuraComposer();
    }

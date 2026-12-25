// Stand-ins for what Aura's panel gets from other parts of Code Studio: keeping the state of the files, the card of the changes
// and the comparison in the editor. A test or a preview server puts this text into the bundle, before "window.CodeStudioApp =";
// what they were asked for stands in window.csLab. window.au finds the parts of the panel for the tests.
window.csLab = { cards: [], disposed: 0, diffs: [], checkpoints: 0, refuse: '', hold: null, inline: true };

createCheckpoint = async () => {
    csLab.checkpoints += 1;
    const ask = requestsOf(state);
    if (csLab.hold) await csLab.hold;
    if (csLab.refuse) throw aiError(csLab.refuse, 503);
    return { id: (await ask(() => api('/api/code-studio/checkpoints', { method: 'POST', body: '{}' }))).id };
};

mountChangeCard = (host, { checkpointId }) => {
    const card = document.createElement('section');
    card.className = 'cs-card cs-changes';
    card.dataset.labCard = checkpointId;
    card.innerHTML = '<div class="cs-card-head" style="display:flex;align-items:center;gap:8px;padding:8px 10px;font-weight:600"><span style="flex:1">2 Dateien geändert</span><span style="font:11.5px var(--cs-mono-font)"><span style="color:var(--cs-success)">+11</span> <span style="color:var(--cs-danger)">−1</span></span></div>'
        + '<div style="display:flex;gap:6px;padding:8px 10px;border-top:1px solid var(--cs-line)"><button type="button" class="cs-btn is-small is-ai">Behalten</button><button type="button" class="cs-btn is-small">Prüfen</button><button type="button" class="cs-btn is-small is-ghost">Zurücksetzen</button></div>';
    host.append(card);
    csLab.cards.push(checkpointId);
    return { update() { card.dataset.updates = String(Number(card.dataset.updates || 0) + 1); }, dispose() { csLab.disposed += 1; card.remove(); } };
};

showInlineDiff = (view, change) => {
    const tab = tabOfEditor(view);
    csLab.diffs.push({ ...change, path: tab.path, second: view === tab.secondaryView, old: view.state.sliceDoc(change.from, change.to) });
    return csLab.inline;
};

window.au = {
    words: (key, text, vars) => tr(key, text, vars),
    window: (index = 0) => [...CodeStudioApp.instances.values()][index],
    aura: index => au.window(index).aura,
    view: index => au.window(index).root.querySelector('.cs-view[data-view="aura"]'),
    $: (selector, index) => au.view(index).querySelector(selector),
    $$: (selector, index) => [...au.view(index).querySelectorAll(selector)],
    log: index => au.$('[role="log"]', index),
    box: index => au.$('[name="message"]', index),
    turn: (back = 1, index = 0) => au.aura(index).turns.at(-back),
    last: index => au.$$('.cs-agent-message.agent', index).at(-1),
    asked: index => au.$$('.cs-agent-message.user', index).map(element => element.textContent),
    gate: index => { const gate = au.$('.cs-aura-gate', index); return gate.hidden ? '' : gate.dataset.gate; },
    chips: index => au.$$('.cs-chip', index).map(chip => [chip.dataset.chip, chip.dataset.sends || ''].filter(Boolean).join(' ')),
    end: index => { const rows = au.last(index) ? [...au.last(index).querySelectorAll('.cs-aura-end')].filter(row => !row.hidden) : []; return rows.length ? rows[0].textContent : ''; },
    mode: mode => { if (au.aura().mode !== mode) setAuraMode(mode); },
    ask: (options, index) => runWithInstance(au.window(index), () => askAura(options)),
    show: index => csLab.within(() => showView('aura'), index),
    remember: change => changeAuraMemory(memory => change(memory, AURA_HISTORY)),
    // Nothing of a conversation is known on this page any more.
    forget: () => csLab.within(() => { newAuraConversation(); auraConversations.clear(); }),
    open: (id, index) => csLab.within(() => openAuraConversation(id), index),
    // From now on every function that draws a part throws when the word is in what it gets. broke names those that have done it.
    breaks(word) {
        au.broke = new Set();
        const throws = (name, own, of = args => args) => (...args) => {
            const holds = (value, depth = 0) => typeof value === 'string' ? value.includes(word)
                : !!value && typeof value === 'object' && !value.nodeType && value !== window && depth < 6 && Object.values(value).some(one => holds(one, depth + 1));
            if (!of(args).some(arg => holds(arg))) return own(...args);
            au.broke.add(name);
            throw new Error('the test breaks ' + name);
        };
        auraLink = throws('link', auraLink);
        fillAuraCode = throws('code', fillAuraCode);
        updateAuraStep = throws('step', updateAuraStep);
        auraOption = throws('option', auraOption, args => args.slice(2, 3)); // the others of the question are not its fault
        createAuraChip = throws('chip', createAuraChip);
        createConversationRow = throws('conversation', createConversationRow);
        mountChangeCard = throws('card', mountChangeCard);
        AURA_MODEL.stepSum = throws('sum', AURA_MODEL.stepSum);
    },
    // The page says each of them to the console, where a test takes it for a fault.
    mended() { fixtureErrors.splice(0, fixtureErrors.length, ...fixtureErrors.filter(text => !text.includes('the test breaks'))); },
    // All that the status line has said since it was asked for.
    listen() {
        au.said = [];
        const line = au.$('[data-agent-status]');
        new MutationObserver(() => au.said.push(line.textContent)).observe(line, { childList: true, characterData: true, subtree: true });
    },
    about: index => ({ memory: [...readAuraMemory().turns.values()].flat().map(({ mode, cut }) => mode + (cut ? ' cut' : '')), turns: au.aura(index).turns.map(turn => turn.status), gate: au.gate(index), chips: au.chips(index), box: au.box(index).value, text: au.log(index).innerText.slice(-600), status: au.$('[data-agent-status]', index).textContent })
};
csLab.within = (run, index) => runWithInstance(au.window(index), run);

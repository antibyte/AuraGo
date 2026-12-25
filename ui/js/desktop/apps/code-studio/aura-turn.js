    // Aura: one turn on the page, with everything that is not text: its parts, how it ended, what it has changed. The words of an
    // answer are in aura-markdown.js, the steps in aura-steps.js, a question in aura-questions.js.

    // Nothing of a turn that is over changes by itself, so it is only looked at when something around it is another one.
    function updateAuraTurn(element, turn) {
        const { conversation } = state.aura;
        const last = conversation.turns.at(-1) === turn;
        const doubt = last ? auraDoubt(turn) : '';
        const stamp = turn.status === 'running' ? '' : [turn.status, last, doubt, auraHold(), canWrite(), auraMode(), turn.checkpointId, turn.version || 0].join();
        if (stamp && element.auraStamp === stamp) return;
        element.auraStamp = stamp;
        const items = [];
        const steps = auraStepPlan(turn);
        turn.parts.forEach(part => {
            if (part.kind === 'steps') {
                if (steps.head && steps.first === part) items.push({ key: 'steps', steps });
                items.push({ key: 'p' + part.id, part, steps });
            } else if (part.kind !== 'text' || AURA_MODEL.visibleText(part.text)) items.push({ key: 'p' + part.id, part });
        });
        const offer = tryAura(() => auraOffer(turn, last), null);
        if (offer) items.push({ key: 'offer', offer });
        // A turn that somebody else still works on has no end yet.
        if (['stopped', 'failed', 'interrupted'].includes(turn.status) && !(last && auraElsewhere() === 'page')) items.push({ key: 'end', last });
        if (turn.checkpointId && turn.heard && turn.status !== 'running') items.push({ key: 'card' });
        if (turn.status === 'done' && (AURA_MODEL.turnText(turn) || turn.tokens)) items.push({ key: 'foot', last });
        syncAuraParts(element, items, item => createAuraPart(item, turn), (part, item) => updateAuraPart(part, item, turn), auraPartWords);
        // A guess for as long as the browser has not laid it out.
        const lines = turn.parts.reduce((sum, { kind, text }) => sum + (kind === 'text' ? text.length / 45 + 1 : 2), 1);
        setAttribute(element, 'style', `contain-intrinsic-block-size: auto ${Math.round(Math.min(lines, 2000)) * 20}px`);
    }

    // '' when it is known what became of the last turn, or a word that changes with what can be said about it.
    function auraDoubt(turn) {
        const { conversation } = state.aura;
        const session = auraSessionOf(conversation);
        return session && session.doubt && ['failed', 'interrupted'].includes(turn.status) ? `${conversation.phase || 'read'}:${conversation.readAt}` : '';
    }

    function redrawAuraTurn(turn) {
        turn.version = (turn.version || 0) + 1;
        auraWindows(state.aura.conversation).forEach(instance => runWithInstance(instance, renderAuraLog));
    }

    function auraPartWords({ part, steps }) {
        if (!part) return '';
        if (part.kind === 'steps') return part.steps.map(({ tool, subject }) => [tool, subject].filter(Boolean).join(': ')).join('\n');
        return [part.text, ...(part.options || []).map(({ label }) => label)].join('\n');
    }

    function createAuraPart({ key, part }, turn) {
        if (key === 'steps') return createAuraStepHead(turn);
        if (key === 'offer') return createAuraOffer(turn);
        if (key === 'end') return createAuraEnd();
        if (key === 'card') return createAuraCard(turn);
        if (key === 'foot') return createAuraFoot(turn);
        const element = document.createElement('div');
        element.className = { text: 'cs-md', steps: 'cs-steps-fold', question: 'cs-aura-question cs-card', note: 'cs-aura-note', file: 'cs-aura-file' }[part.kind];
        if (part.kind === 'steps') element.append(Object.assign(document.createElement('ul'), { className: 'cs-steps' }));
        if (part.kind === 'question') fillAuraQuestion(element, part);
        if (part.kind === 'note' || part.kind === 'file') {
            element.innerHTML = `<span class="cs-aura-icon">${csIcon(part.kind === 'note' ? 'warning' : 'file', 14)}</span><p></p>`;
            drawAuraPlain(element.lastElementChild, part.text);
        }
        return element;
    }

    // The text itself is drawn by drawAuraTexts().
    function updateAuraPart(element, { key, part, steps, offer, last }, turn) {
        if (key === 'steps') updateAuraStepHead(element, steps, turn);
        else if (key === 'offer') updateAuraOffer(element, offer);
        else if (key === 'end') updateAuraEnd(element, turn, last);
        else if (key === 'foot') updateAuraFoot(element, turn, last);
        else if (!part) return;
        else if (part.kind === 'text') element.auraText = { text: part.text, live: !part.closed };
        else if (part.kind === 'steps') renderAuraSteps(element, part, steps);
        else if (part.kind === 'question') updateAuraQuestion(element, part);
    }

    /* ---- The end of a turn ---- */

    // { text, detail, tone, icon, actions: [{ id, label, run }] }. last: it is the last turn of the conversation that is shown.
    function auraFailure(turn, last = false) {
        const again = () => retryAuraTurn(turn);
        const resend = { ...aiAction('resend', { again }), ...(auraResendLabel(turn) && { label: auraResendLabel(turn) }) };
        const ways = { again, resend: again, 'send-anyway': () => retryAuraTurn(turn, { unkept: true }), ask: { label: tr('codeStudio.auraOnlyAsk', 'Only ask'), run: () => retryAuraTurn(turn, { mode: 'ask' }) } };
        const doubt = last && auraDoubt(turn) ? auraDoubtText() : null;
        if (turn.status === 'stopped') return { text: tr('codeStudio.auraStopped', 'Stopped'), tone: 'muted', icon: 'stop', actions: [resend] };
        if (doubt && !turn.closed && turn.status === 'interrupted') return { ...doubt, tone: 'plain', icon: 'info', actions: [auraLookAction(), resend] };
        if (turn.status === 'interrupted') {
            const text = !turn.closed ? tr('codeStudio.auraNoAnswer', 'No answer was kept for this.') : turn.checkpointId
                ? tr('codeStudio.auraClosedChanges', 'Broken off, because the window was closed. The changes are below.') : tr('codeStudio.auraClosed', 'Broken off, because the window was closed.');
            return { text, tone: 'muted', icon: 'warning', actions: [resend] };
        }
        // The words of a message that Aura never heard of are the user's to take away.
        const drop = turn.heard ? null : { id: 'drop', label: tr('codeStudio.auraDrop', 'Remove'), run: () => dropAuraTurn(turn) };
        const { code } = turn.error || {};
        if (code === 'message_unsent') return { text: tr('codeStudio.auraUnsent', 'This message did not reach Aura.'), tone: 'danger', icon: 'error', actions: [resend, drop] };
        const info = aiErrorInfo(turn.error, 'chat', ways);
        if (turn.lacksCheckpoint) {
            return {
                text: tr('codeStudio.auraNotKept', 'The state before the task could not be kept, so these changes could not be reset.'), detail: info.code === 'checkpoint_unavailable' ? '' : info.text,
                tone: 'danger', icon: 'error', actions: [resend, aiAction('send-anyway', ways), aiAction('ask', ways), drop].filter(Boolean)
            };
        }
        // Whatever the reason was: the words are the user's, so they can always go off again.
        const { action } = info;
        const other = action && !['again', 'resend'].includes(action.id) ? action : null;
        return {
            text: info.text || tr('codeStudio.aiError_turn_failed', 'The task broke off. What happened until then is above.'), detail: doubt ? doubt.text : '', tone: 'danger', icon: 'error',
            actions: [doubt ? auraLookAction() : null, other, resend, drop].filter(Boolean)
        };
    }

    function auraDoubtText() {
        const { readAt } = state.aura.conversation;
        return {
            text: tr('codeStudio.auraDoubt', 'There is no answer yet. Whether Aura is still working on it, this page does not know.'),
            detail: readAt ? tr('codeStudio.auraDoubtAt', 'Last looked at {{time}}. An answer appears here by itself.', { time: new Intl.DateTimeFormat(document.documentElement.lang || undefined, { timeStyle: 'short' }).format(readAt) }) : ''
        };
    }

    function auraLookAction() {
        const { conversation } = state.aura;
        const looks = conversation.phase === 'loading';
        return { id: 'look', label: looks ? tr('codeStudio.auraLooking', 'Looking…') : tr('codeStudio.auraLook', 'Look again'), disabled: looks, run: () => loadConversation(conversation) };
    }

    function createAuraEnd() {
        const element = document.createElement('div');
        element.className = 'cs-aura-end';
        element.innerHTML = '<span class="cs-aura-icon"></span><p><span></span><small></small></p><div class="cs-aura-end-actions"></div>';
        return element;
    }

    function updateAuraEnd(element, turn, last) {
        const { text, detail, tone, icon, actions } = auraFailure(turn, last);
        const [sign, words, buttons] = element.children;
        element.dataset.csTone = tone;
        setIcon(sign, icon, 14);
        setText(words.firstElementChild, text);
        setText(words.lastElementChild, detail || '');
        const hold = auraHold();
        syncChildren(buttons, actions.map(action => ({ key: action.id, action })), ({ action }) => {
            const button = studioButton('cs-btn is-small', () => button.auraRun());
            if (action.id === 'resend') button.dataset.agentAgain = '';
            button.dataset.endAction = action.id;
            return button;
        }, (button, { action }) => {
            button.auraRun = action.run;
            setText(button, action.label);
            const sends = ['resend', 'send-anyway', 'ask'].includes(action.id);
            const block = sends ? auraBlock('ask') : null;
            button.disabled = !!action.disabled || (sends && (!!hold || !!block));
            setAttribute(button, 'title', block ? block.text : sends && hold || null);
        });
    }

    function createAuraFoot(turn) {
        const element = document.createElement('div');
        element.className = 'cs-aura-foot';
        const copy = studioButton('cs-iconbtn is-small', () => copyAuraText(copy, AURA_MODEL.turnText(turn)));
        setIcon(copy, 'copy', 14);
        setAttribute(copy, 'title', tr('codeStudio.auraCopyAnswer', 'Copy the answer'));
        setAttribute(copy, 'aria-label', copy.title);
        const tokens = document.createElement('span');
        tokens.className = 'cs-aura-tokens';
        element.append(copy, tokens);
        return element;
    }

    function updateAuraFoot(element, turn, last) {
        const [copy, tokens] = element.children;
        copy.hidden = !AURA_MODEL.turnText(turn);
        element.classList.toggle('is-quiet', !last);
        const { count = 0, estimated = false } = turn.tokens || {};
        const text = tr('codeStudio.auraTokens', '{{count}} tokens', { count: formatNumber(count) });
        setText(tokens, !count ? '' : estimated ? tr('codeStudio.auraAbout', 'about {{text}}', { text }) : text);
    }

    // What Aura has changed. An ended turn whose files are not compared yet gets its card with the event of the server.
    function createAuraCard(turn) {
        const host = document.createElement('div');
        host.className = 'cs-aura-card';
        state.auraPanel.cards.set(turn.id, { host, turn, card: mountAuraCard(host, turn) });
        return host;
    }

    function mountAuraCard(host, { checkpointId }) {
        const card = mountChangeCard(host, { checkpointId });
        if (!card) host.hidden = true;
        return card;
    }

    on('checkpoint', ({ id }) => {
        if (!state.auraPanel) return;
        state.auraPanel.cards.forEach(entry => {
            if (entry.turn.checkpointId !== id) return;
            if (entry.card) entry.card.update();
            else {
                entry.host.hidden = false;
                entry.card = mountAuraCard(entry.host, entry.turn);
            }
        });
    });

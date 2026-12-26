    // Aura: a question in the middle of a task. The task waits on the server until it is answered, runs out of time or is stopped.
    // The question and its answers are words of a model: what a button sends stands on it, or below it when it is something else.

    const AURA_ANSWER_LENGTH = 300; // signs of an answer that are shown at first

    // The question that waits for an answer in this conversation, or null.
    function openAuraQuestion(conversation = state.aura.conversation) {
        const { running } = conversation;
        const part = running && running.turn.parts.at(-1);
        return part && part.kind === 'question' && part.state === 'open' ? part : null;
    }

    // One comes with the stream: from now on its time runs.
    function askedByAura(running, part) {
        const { conversation } = running;
        part.until = Date.now() + part.seconds * 1000;
        part.sessionId = part.sessionId || auraSessionId(conversation.workspaceId, conversation.id);
        const text = tr('codeStudio.auraHasQuestion', 'Aura has a question');
        const seen = viewIsVisible('aura') && state.aura.conversation === conversation;
        if (seen) sayAura(text);
        else {
            // The task stands still and the time runs, so it must be seen from everywhere.
            const element = showNotice({
                text, detail: signText(part.text.slice(0, 200)), stays: true, actions: [{
                    id: 'answer', label: tr('codeStudio.auraReply', 'Reply'), run() {
                        showConversation(conversation);
                        showView('aura');
                        goToAuraQuestion();
                    }
                }]
            });
            part.notice = { element, instance: state };
        }
        drawAuraWindows(conversation);
        refreshHeads();
    }

    function forgetAuraNotice(part) {
        const { element, instance } = part.notice || {};
        part.notice = null;
        if (element && element.isConnected && isLiveInstance(instance)) runWithInstance(instance, hideNotice);
    }

    // Called every second while a turn runs. The server goes on without an answer then.
    function expireAuraQuestion(running) {
        const part = openAuraQuestion(running.conversation);
        if (!part || Date.now() < part.until) return;
        part.state = 'expired';
        forgetAuraNotice(part);
        drawAuraWindows(running.conversation);
        refreshHeads();
    }

    function fillAuraQuestion(card, part) {
        const id = `cs-aura-question-${studioDomId()}-${part.id}`;
        setAttribute(card, 'role', 'group');
        setAttribute(card, 'aria-labelledby', id);
        const head = Object.assign(document.createElement('p'), { className: 'cs-aura-question-head', textContent: tr('codeStudio.auraAsksHead', 'Aura asks. The question and the answers are her words.') });
        const question = document.createElement('div');
        question.id = id;
        question.className = 'cs-aura-question-text';
        if (!tryAura(() => { drawAuraPlain(question, part.text); return true; }, false)) question.textContent = part.text;
        const options = document.createElement('div');
        options.className = 'cs-aura-options';
        card.append(head, question, options);
        syncAuraParts(options, part.options.map((option, index) => ({ key: 'o' + index, option })), item => auraOption(card, part, item, id), () => {}, ({ option }) => [option.label, option.value].join('\n'));
        if (part.more) options.append(Object.assign(document.createElement('p'), { className: 'cs-aura-question-note', textContent: tr('codeStudio.auraMoreAnswers', 'More answers that do not fit here: {{count}}', { count: formatNumber(part.more) }) }));
        if (part.freeText) card.append(auraAnswerForm(card, part));
        const note = document.createElement('p');
        note.className = 'cs-aura-question-note';
        setAttribute(note, 'role', 'status');
        const time = document.createElement('p');
        time.className = 'cs-aura-question-time';
        card.append(note, time);
        card.addEventListener('keydown', bind(event => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            const all = Array.from(card.querySelectorAll('[data-question-option], input'));
            const at = all.indexOf(document.activeElement);
            if (!step || at < 0 || event.isComposing) return;
            event.preventDefault();
            all[(at + step + all.length) % all.length].focus();
        }));
    }

    // The button shows what Aura gets. When that is something else than its label, or too long for a button, it stands below, whole.
    function auraOption(card, part, { key, option }, id) {
        const { value, label: words, description } = option;
        const host = document.createElement('div');
        host.className = 'cs-aura-option';
        host.auraValue = value;
        const button = studioButton('cs-row', () => answerAuraQuestion(card, part, value, '', words));
        button.dataset.questionOption = value;
        const label = auraSigned('span', words.length > AURA_ANSWER_LENGTH ? words.slice(0, AURA_ANSWER_LENGTH) + '\u2026' : words);
        label.className = 'cs-row-label';
        if (description) label.append(auraSigned('small', description.length > AURA_ANSWER_LENGTH ? description.slice(0, AURA_ANSWER_LENGTH) + '\u2026' : description));
        button.append(label);
        host.append(button);
        if (value !== words || words.length > AURA_ANSWER_LENGTH) {
            const sends = document.createElement('div');
            sends.className = 'cs-aura-option-sends';
            sends.id = `${id}-${key}`;
            const text = document.createElement('span');
            drawAuraPlain(text, value, AURA_ANSWER_LENGTH);
            sends.append(Object.assign(document.createElement('span'), { textContent: tr('codeStudio.auraGets', 'Aura gets:') }), ' ', text);
            setAttribute(button, 'aria-describedby', sends.id);
            host.append(sends);
        }
        return host;
    }

    function auraAnswerForm(card, part) {
        const form = document.createElement('form');
        form.className = 'cs-aura-question-form';
        const input = document.createElement('input');
        Object.assign(input, { className: 'cs-field', name: 'answer', autocomplete: 'off', placeholder: tr('codeStudio.auraOwnAnswer', 'Your answer') });
        setAttribute(input, 'aria-label', input.placeholder);
        const send = document.createElement('button');
        send.className = 'cs-btn is-ai';
        send.textContent = tr('codeStudio.auraReply', 'Reply');
        send.disabled = true;
        input.addEventListener('input', () => { send.disabled = !input.value.trim(); });
        input.addEventListener('keydown', event => { if (event.key === 'Enter' && event.isComposing) event.preventDefault(); });
        form.append(input, send);
        form.addEventListener('submit', bind(event => {
            event.preventDefault();
            const text = input.value.trim();
            if (text) answerAuraQuestion(card, part, '', text, text);
        }));
        return form;
    }

    function updateAuraQuestion(card, part) {
        card.dataset.state = part.state;
        const open = part.state === 'open';
        card.querySelectorAll('[data-question-option], form :is(button, input)').forEach(control => {
            if (!open || part.sending) control.disabled = true;
            else if (control.type !== 'submit') control.disabled = false;
        });
        // What was not chosen has done its work; the question and the answer stay.
        card.querySelectorAll('[data-question-option], form, .cs-aura-question-head, .cs-aura-options > .cs-aura-question-note').forEach(control => { control.hidden = !open; });
        card.querySelectorAll('.cs-aura-option').forEach(option => { option.hidden = !open && !(part.state === 'answered' && option.auraValue === part.value && option.children.length > 1); });
        const note = card.querySelector('.cs-aura-question-note');
        note.classList.toggle('is-error', !!part.failed && open);
        setText(note, {
            answered: tr('codeStudio.auraAnswered', 'Your answer: {{answer}}', { answer: part.answer }), expired: tr('codeStudio.auraQuestionExpired', 'No answer in time. Aura goes on without it.'),
            closed: tr('codeStudio.auraQuestionClosed', 'The question is not open any more.'), open: part.failed ? tr('codeStudio.auraAnswerFailed', 'Your answer did not arrive. Try again.') : ''
        }[part.state]);
        const left = Math.max(0, Math.ceil(((part.until || 0) - Date.now()) / 1000));
        setText(card.querySelector('.cs-aura-question-time'), open && part.until ? tr('codeStudio.auraTimeLeft', 'Time to answer: {{time}}', { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` }) : '');
    }

    async function answerAuraQuestion(card, part, value, text, words) {
        const target = state;
        if (part.state !== 'open' || part.sending) return;
        const hadFocus = card.contains(document.activeElement);
        Object.assign(part, { sending: true, failed: false });
        updateAuraQuestion(card, part);
        try {
            await api('/api/desktop/integrations/agent/question-response', {
                method: 'POST', body: JSON.stringify({ session_id: part.sessionId, question_id: part.questionId, selected_value: value, free_text: text })
            });
            if (part.state === 'open') Object.assign(part, { state: 'answered', value, answer: words });
        } catch (err) {
            // Answered in another window, or the time was over: the card can only close.
            if (err.status === 409 || err.status === 404) part.state = part.state === 'open' ? 'closed' : part.state;
            else part.failed = true;
        }
        part.sending = false;
        if (part.state !== 'open') forgetAuraNotice(part);
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => {
            updateAuraQuestion(card, part);
            drawAuraWindows(target.aura.conversation);
            refreshHeads();
            if (!hadFocus) return;
            if (part.state !== 'open') focusAgentInput();
            else (card.querySelector('input:not(:disabled), button:not(:disabled)') || card).focus();
        });
    }

    // From the line above the field to the question.
    function goToAuraQuestion() {
        followAura();
        const field = state.auraPanel.list.querySelector('.cs-aura-question[data-state="open"] :is([data-question-option], input):not(:disabled)');
        if (field) field.focus({ preventScroll: true });
    }

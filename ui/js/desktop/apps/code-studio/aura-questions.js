    // Aura: a question in the middle of a task. The task waits on the server until it is answered, runs out of time or is stopped.

    function fillAuraQuestion(card, part) {
        const id = `cs-aura-question-${studioDomId()}-${part.id}`;
        setAttribute(card, 'role', 'group');
        setAttribute(card, 'aria-labelledby', id);
        const question = document.createElement('p');
        question.id = id;
        question.className = 'cs-aura-question-text';
        question.textContent = part.text;
        card.append(question);
        part.options.forEach(option => {
            const button = studioButton('cs-row', () => answerAuraQuestion(card, part, option.value, '', option.label));
            button.dataset.questionOption = option.value;
            const label = document.createElement('span');
            label.className = 'cs-row-label';
            label.textContent = option.label;
            if (option.description) label.append(Object.assign(document.createElement('small'), { textContent: option.description }));
            button.append(label);
            card.append(button);
        });
        if (part.freeText) {
            const form = document.createElement('form');
            form.className = 'cs-aura-question-form';
            const input = document.createElement('input');
            input.className = 'cs-field';
            input.name = 'answer';
            input.autocomplete = 'off';
            setAttribute(input, 'aria-label', tr('codeStudio.auraOwnAnswer', 'Your answer'));
            input.placeholder = tr('codeStudio.auraOwnAnswer', 'Your answer');
            const send = document.createElement('button');
            send.className = 'cs-btn is-ai';
            send.textContent = tr('codeStudio.auraReply', 'Reply');
            send.disabled = true;
            input.addEventListener('input', () => { send.disabled = !input.value.trim(); });
            form.append(input, send);
            form.addEventListener('submit', bind(event => {
                event.preventDefault();
                const text = input.value.trim();
                if (text) answerAuraQuestion(card, part, '', text, text);
            }));
            card.append(form);
        }
        const note = document.createElement('p');
        note.className = 'cs-aura-question-note';
        setAttribute(note, 'role', 'status');
        card.append(note);
        part.until = Date.now() + part.seconds * 1000;
        const timer = setTimeout(bind(() => {
            if (part.state !== 'open') return;
            part.state = 'expired';
            renderAuraLog();
        }), part.seconds * 1000);
        registerDisposer(() => clearTimeout(timer));
    }

    function updateAuraQuestion(card, part) {
        card.dataset.state = part.state;
        const open = part.state === 'open';
        card.querySelectorAll('button, input').forEach(control => {
            if (!open || part.sending) control.disabled = true;
            else if (control.type !== 'submit') control.disabled = false;
        });
        // What was not chosen has done its work; the question and the answer stay.
        card.querySelectorAll('[data-question-option], form').forEach(control => { control.hidden = !open; });
        const note = card.querySelector('.cs-aura-question-note');
        note.classList.toggle('is-error', !!part.failed && open);
        setText(note, part.state === 'answered' ? tr('codeStudio.auraAnswered', 'Your answer: {{answer}}', { answer: part.answer })
            : part.state === 'expired' ? tr('codeStudio.auraQuestionExpired', 'No answer in time. Aura goes on without it.')
                : open && part.failed ? tr('codeStudio.auraAnswerFailed', 'Your answer did not arrive. Try again.') : '');
    }

    async function answerAuraQuestion(card, part, value, text, words) {
        const target = state;
        if (part.state !== 'open' || part.sending) return;
        part.sending = true;
        part.failed = false;
        updateAuraQuestion(card, part);
        try {
            await api('/api/desktop/integrations/agent/question-response', {
                method: 'POST', body: JSON.stringify({ session_id: part.sessionId || AURA_SESSION, question_id: part.questionId, selected_value: value, free_text: text })
            });
            if (part.state === 'open') Object.assign(part, { state: 'answered', value, answer: words });
        } catch (_) {
            part.failed = true;
        }
        part.sending = false;
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => {
            updateAuraQuestion(card, part);
            if (part.state === 'answered') focusAgentInput();
            else (card.querySelector('input:not(:disabled), button:not(:disabled)') || card).focus();
        });
    }

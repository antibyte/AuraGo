    // Aura: the conversation on the page. Messages keep their elements for as long as they exist; only what changed is drawn.
    // The log follows the end while the reader is there and stays where it is as soon as the reader scrolls up.

    const AURA_FOLLOW_RANGE = 32; // px above the end that still count as being at the end
    const AURA_DRAW_MS = 60;
    const AURA_STEPS_SHOWN = 5;

    function createAuraLog(host) {
        const frame = document.createElement('div');
        frame.className = 'cs-aura-frame';
        const log = document.createElement('div');
        log.className = 'cs-agent-log cs-scroll';
        log.tabIndex = 0;
        // The stream would be read out piece by piece. The line below it says when an answer is there.
        setAttribute(log, 'role', 'log');
        setAttribute(log, 'aria-live', 'off');
        setAttribute(log, 'aria-label', tr('codeStudio.auraConversation', 'Conversation'));
        const list = document.createElement('div');
        list.className = 'cs-aura-list';
        log.append(list);
        const jump = studioButton('cs-iconbtn cs-aura-jump', () => {
            followAura();
            focusAgentInput();
        });
        jump.hidden = true;
        setIcon(jump, 'down', 15);
        setAttribute(jump, 'title', tr('codeStudio.auraToEnd', 'To the end'));
        setAttribute(jump, 'aria-label', tr('codeStudio.auraToEnd', 'To the end'));
        const status = document.createElement('div');
        status.className = 'cs-sr';
        status.dataset.agentStatus = '';
        setAttribute(status, 'role', 'status');
        frame.append(log, jump);
        host.append(frame, status);
        Object.assign(state.aura, { log, list, jump, status, follow: true, top: 0, drawTimer: 0 });
        watchAuraScroll(state.aura);
    }

    function watchAuraScroll(aura) {
        const { log, list, jump } = aura;
        const atEnd = () => log.scrollHeight - log.clientHeight - log.scrollTop <= AURA_FOLLOW_RANGE;
        const showJump = () => { jump.hidden = aura.follow || atEnd(); };
        log.addEventListener('scroll', () => {
            if (!log.clientHeight) return; // hidden: the browser reports 0
            if (atEnd()) aura.follow = true;
            else if (log.scrollTop < aura.top - 1) aura.follow = false; // only a reader scrolls up
            aura.top = log.scrollTop;
            showJump();
        }, { passive: true });
        // The answer grows, the field below gets a second line, the dock gets wider: the end stays the end.
        const observer = new ResizeObserver(() => {
            if (!log.clientHeight) return;
            if (aura.follow) log.scrollTop = log.scrollHeight;
            else if (Math.abs(log.scrollTop - aura.top) > 1 && aura.top <= log.scrollHeight - log.clientHeight) log.scrollTop = aura.top;
            aura.top = log.scrollTop;
            showJump();
        });
        observer.observe(log);
        observer.observe(list);
        registerDisposer(() => {
            observer.disconnect();
            clearTimeout(aura.drawTimer);
        });
    }

    function followAura() {
        const { log, jump } = state.aura;
        state.aura.follow = true;
        log.scrollTop = log.scrollHeight;
        jump.hidden = true;
    }

    function sayAura(text) {
        if (state.aura) state.aura.status.textContent = text;
    }

    /* ---- Drawing ---- */

    // During a stream events come faster than anybody reads.
    function scheduleAuraDraw() {
        const aura = state.aura;
        if (!aura || aura.drawTimer) return;
        aura.drawTimer = setTimeout(bind(() => {
            aura.drawTimer = 0;
            renderAuraLog();
        }), AURA_DRAW_MS);
    }

    function renderAuraLog() {
        const aura = state.aura;
        if (!aura) return;
        const messages = state.agentMessages;
        const items = messages.map(message => ({ key: 'm' + message.id, message }));
        if (!messages.length) items.push({ key: 'welcome' });
        const activity = messages.length && state.agentBusy ? AURA_MODEL.turnActivity(messages.at(-1).turn) : '';
        if (activity) items.push({ key: 'activity', activity });
        syncChildren(aura.list, items, createAuraItem, updateAuraItem);
    }

    function createAuraItem(item) {
        if (item.key === 'welcome') return createAuraWelcome();
        const element = document.createElement('div');
        if (item.key === 'activity') {
            element.className = 'cs-aura-activity';
            element.innerHTML = '<span class="cs-loader" aria-hidden="true"></span><span data-activity-text></span><span class="cs-aura-time"></span>';
            return element;
        }
        element.className = 'cs-agent-message ' + (item.message.role === 'user' ? 'user' : 'agent');
        if (item.message.role === 'user') {
            element.tabIndex = -1;
            element.textContent = item.message.text;
        }
        return element;
    }

    function updateAuraItem(element, item) {
        if (item.key === 'activity') {
            setText(element.querySelector('[data-activity-text]'), item.activity === 'preparing'
                ? tr('codeStudio.auraPreparing', 'Preparing the next step') : tr('codeStudio.auraThinking', 'Thinking'));
            const seconds = Math.floor((Date.now() - state.aura.started) / 1000);
            setText(element.querySelector('.cs-aura-time'), seconds >= 10 ? auraDuration(seconds * 1000) : '');
            return;
        }
        if (item.message && item.message.role !== 'user') updateAuraTurn(element, item.message);
    }

    function auraDuration(ms) {
        const seconds = Math.round(ms / 1000);
        return seconds < 60 ? tr('codeStudio.auraSeconds', '{{count}} s', { count: seconds })
            : tr('codeStudio.auraMinutes', '{{minutes}} min {{seconds}} s', { minutes: Math.floor(seconds / 60), seconds: seconds % 60 });
    }

    function updateAuraTurn(element, message) {
        const { turn } = message;
        const last = state.agentMessages.at(-1) === message;
        const items = turn.parts.map(part => ({ key: 'p' + part.id, part })).filter(({ part }) => part.kind !== 'text' || AURA_MODEL.visibleText(part.text));
        const suggestion = state.pendingSuggestion;
        if (suggestion && suggestion.messageId === message.id && suggestion.canReplace) items.push({ key: 'suggestion', suggestion });
        if (turn.status === 'stopped' || turn.status === 'failed') items.push({ key: 'end' });
        else if (turn.status === 'done' && last && message.text) items.push({ key: 'foot' });
        syncChildren(element, items, item => createAuraPart(item, message), (part, item) => updateAuraPart(part, item, turn));
    }

    function createAuraPart(item, message) {
        if (item.key === 'suggestion') return createAuraSuggestion();
        const element = document.createElement(item.part && item.part.kind === 'steps' ? 'ul' : 'div');
        if (item.key === 'end') {
            element.className = 'cs-aura-end';
            const again = studioButton('cs-btn is-small', () => sendAgentMessage(message.request.message, message.request.intent));
            again.textContent = tr('codeStudio.auraAgain', 'Send again');
            again.dataset.agentAgain = '';
            const icon = document.createElement('span');
            icon.className = 'cs-aura-icon';
            const text = document.createElement('p');
            element.append(icon, text, again);
            return element;
        }
        if (item.key === 'foot') {
            element.className = 'cs-aura-foot';
            const copy = studioButton('cs-iconbtn is-small', () => copyTextToClipboard(message.text));
            setIcon(copy, 'copy', 14);
            setAttribute(copy, 'title', tr('codeStudio.auraCopyAnswer', 'Copy the answer'));
            setAttribute(copy, 'aria-label', tr('codeStudio.auraCopyAnswer', 'Copy the answer'));
            element.append(copy);
            return element;
        }
        element.className = { text: 'cs-md', steps: 'cs-steps', question: 'cs-aura-question cs-card', note: 'cs-aura-note' }[item.part.kind];
        if (item.part.kind === 'question') fillAuraQuestion(element, item.part);
        if (item.part.kind === 'note') {
            element.innerHTML = `<span class="cs-aura-icon">${csIcon('warning', 14)}</span>`;
            element.append(Object.assign(document.createElement('p'), { textContent: item.part.text }));
        }
        return element;
    }

    function updateAuraPart(element, item, turn) {
        if (item.key === 'suggestion') return updateAuraSuggestion(element, item.suggestion);
        if (item.key === 'end') return updateAuraEnd(element, turn);
        if (!item.part) return undefined;
        if (item.part.kind === 'text') renderAuraMarkdown(element, AURA_MODEL.visibleText(item.part.text), !item.part.closed);
        if (item.part.kind === 'steps') renderAuraSteps(element, item.part);
        if (item.part.kind === 'question') updateAuraQuestion(element, item.part);
        return undefined;
    }

    function updateAuraEnd(element, turn) {
        const stopped = turn.status === 'stopped';
        const failure = stopped ? { text: tr('codeStudio.auraStopped', 'Stopped'), retry: true } : auraFailure(turn.error);
        element.dataset.csTone = stopped ? 'muted' : 'danger';
        setIcon(element.querySelector('.cs-aura-icon'), stopped ? 'stop' : 'error', 14);
        setText(element.querySelector('p'), failure.text);
        const again = element.querySelector('[data-agent-again]');
        again.hidden = !failure.retry;
        again.disabled = state.agentBusy || !canWrite();
    }

    /* ---- Steps ---- */

    // A long run shows its last steps; the ones before wait behind one line.
    function renderAuraSteps(element, part) {
        const lines = AURA_MODEL.stepLines(part.steps);
        const hidden = part.open || lines.length <= AURA_STEPS_SHOWN ? 0 : lines.length - AURA_STEPS_SHOWN + 1;
        const items = lines.slice(hidden).map(line => ({ key: line.id, line }));
        if (hidden) items.unshift({ key: 'more', count: hidden });
        syncChildren(element, items, item => createAuraStep(item, part), updateAuraStep);
    }

    function createAuraStep(item, part) {
        const row = document.createElement('li');
        if (item.key === 'more') {
            const button = studioButton('cs-btn is-ghost is-small', () => {
                part.open = true;
                renderAuraLog();
                focusAuraLog();
            });
            row.append(button);
            return row;
        }
        row.className = 'cs-step';
        row.innerHTML = '<span class="cs-aura-icon"></span><span class="cs-step-text"></span><span class="cs-aura-time"></span>';
        return row;
    }

    function updateAuraStep(row, { line, count }) {
        if (!line) {
            setText(row.firstElementChild, count === 1 ? tr('codeStudio.auraEarlierStep', '1 earlier step') : tr('codeStudio.auraEarlierSteps', '{{count}} earlier steps', { count }));
            return;
        }
        const states = { running: tr('codeStudio.auraStateRunning', 'Running'), waiting: tr('codeStudio.auraStateWaiting', 'Waits for your approval'),
            failed: tr('codeStudio.auraStateFailed', 'Failed'), cancelled: tr('codeStudio.auraStateCancelled', 'Not finished'), done: tr('codeStudio.auraStateDone', 'Done') };
        const icon = row.querySelector('.cs-aura-icon');
        row.dataset.state = line.state;
        icon.classList.toggle('is-running', line.state === 'running');
        setIcon(icon, { running: '', waiting: 'lock', failed: 'error', cancelled: 'skipped', done: 'check' }[line.state], 14);
        setAttribute(icon, 'role', 'img');
        setAttribute(icon, 'aria-label', states[line.state]);
        const text = row.querySelector('.cs-step-text');
        const { key, code } = line.label;
        const words = key ? tr(key, line.label.text, line.label.vars) : '';
        const note = line.state === 'failed' ? line.error : line.state === 'waiting' ? states.waiting : '';
        const signature = words + '|' + (code || '') + '|' + note;
        if (text.dataset.signature !== signature) {
            text.dataset.signature = signature;
            text.replaceChildren();
            if (code) text.append(Object.assign(document.createElement('code'), { textContent: code }));
            else text.append(words);
            if (note) text.append(Object.assign(document.createElement('small'), { textContent: note }));
            setAttribute(text, 'title', line.steps.map(step => step.subject).filter(Boolean).join('\n') || null);
        }
        setText(row.querySelector('.cs-aura-time'), line.ms >= 3000 ? auraDuration(line.ms) : '');
    }

    function focusAuraLog() {
        state.aura.log.focus({ preventScroll: true });
    }

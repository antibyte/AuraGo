    // Aura: the conversation on the page. Messages keep their elements for as long as they exist; only what changed is drawn.
    // The log follows the end while the reader is there and stays where it is as soon as the reader scrolls up.

    const AURA_FOLLOW_RANGE = 32;   // px above the end that still count as being at the end
    const AURA_DRAW_MS = 100;
    const AURA_STEPS_SHOWN = 4;     // of a turn that runs
    const AURA_QUIET_MS = 4000;     // no word for that long, in the middle of a text
    const AURA_LONG_MS = 3000;      // from there on the time of a step is worth a number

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
        Object.assign(state.auraPanel, { log, list, jump, status, follow: true, top: 0, away: false, drawTimer: 0, cost: 0, cards: new Map() });
        watchAuraScroll(state.auraPanel);
    }

    function watchAuraScroll(panel) {
        const { log, list, jump } = panel;
        const atEnd = () => log.scrollHeight - log.clientHeight - log.scrollTop <= AURA_FOLLOW_RANGE;
        const showJump = () => { jump.hidden = panel.follow || atEnd(); };
        log.addEventListener('scroll', () => {
            if (!log.clientHeight) return; // hidden: the browser reports 0
            if (atEnd()) panel.follow = true;
            else if (log.scrollTop < panel.top - 1) panel.follow = false; // only a reader scrolls up
            panel.top = log.scrollTop;
            showJump();
        }, { passive: true });
        // The answer grows, the field below gets a second line, the dock gets wider: the end stays the end. A panel that was
        // hidden has forgotten its place.
        const observer = new ResizeObserver(() => {
            if (!log.clientHeight) {
                panel.away = true;
                return;
            }
            if (panel.follow) log.scrollTop = log.scrollHeight;
            else if (panel.away) log.scrollTop = panel.top;
            panel.away = false;
            panel.top = log.scrollTop;
            showJump();
        });
        observer.observe(log);
        observer.observe(list);
        registerDisposer(() => {
            observer.disconnect();
            clearTimeout(panel.drawTimer);
            panel.cards.forEach(({ card }) => { if (card) card.dispose(); });
        });
    }

    function followAura() {
        if (!state.auraPanel) return;
        const { log, jump } = state.auraPanel;
        state.auraPanel.follow = true;
        log.scrollTop = log.scrollHeight;
        jump.hidden = true;
    }

    // Draws and keeps what the reader looks at where it is, also when something above it grows or folds.
    function keepAuraPlace(draw) {
        const { log, list, follow } = state.auraPanel;
        const edge = log.getBoundingClientRect().top;
        const inSight = parent => Array.from(parent.children).find(child => child.getBoundingClientRect().bottom > edge + 1);
        const anchors = [];
        if (!follow && log.clientHeight) for (let at = inSight(list); at && anchors.length < 4; at = inSight(at)) anchors.push({ at, top: at.getBoundingClientRect().top });
        draw();
        const anchor = anchors.reverse().find(({ at }) => at.isConnected && at.offsetParent);
        const moved = anchor ? anchor.at.getBoundingClientRect().top - anchor.top : 0;
        if (Math.abs(moved) < 1) return;
        log.scrollTop += moved;
        state.auraPanel.top = log.scrollTop;
    }

    // What a screen reader hears, and nothing else of the stream. Without the panel it stands in the status bar.
    function sayAura(text) {
        if (state.auraPanel && viewIsVisible('aura')) state.auraPanel.status.textContent = text;
        else flashStatus(text.includes('Aura') ? text : `Aura: ${text}`, 6000);
    }

    /* ---- Drawing ---- */

    // During a stream events come faster than anybody reads. A page that needs long for a drawing gets more time in between.
    function scheduleAuraDraw() {
        const panel = state.auraPanel;
        if (!panel || panel.drawTimer) return;
        panel.drawTimer = setTimeout(bind(() => {
            panel.drawTimer = 0;
            const start = performance.now();
            renderAuraLog();
            panel.cost = performance.now() - start;
        }), Math.max(AURA_DRAW_MS, Math.min(1000, panel.cost * 5)));
    }

    // The log, the chips and the field.
    function renderAura() {
        if (!state.auraPanel) return;
        renderAuraLog();
        renderAuraChips();
        updateAuraComposer();
    }

    function renderAuraLog() {
        if (!state.auraPanel || !viewIsVisible('aura')) return; // It catches up when it is shown.
        keepAuraPlace(() => syncChildren(state.auraPanel.list, auraLogItems(), createAuraItem, updateAuraItem));
        const { cards } = state.auraPanel;
        cards.forEach(({ host, card }, id) => {
            if (host.isConnected) return;
            if (card) card.dispose();
            cards.delete(id);
        });
    }

    function auraLogItems() {
        const { conversation } = state.aura;
        const { turns, phase, running } = conversation;
        const items = turns.slice(-conversation.shown).flatMap(turn => [{ key: 'q' + turn.id, turn, asked: true }, { key: 'a' + turn.id, turn }]);
        if (turns.length > conversation.shown) items.unshift({ key: 'earlier', count: turns.length - conversation.shown });
        if (phase === 'failed') items.unshift({ key: 'unread' });
        if (!turns.length && phase === 'loading') return Date.now() - conversation.since < AURA_LOAD_NOTE_MS ? [] : [{ key: 'loading' }];
        if (!turns.length && !phase) items.push({ key: 'welcome' });
        const activity = running ? auraActivity(running) : '';
        if (activity) items.push({ key: 'activity', activity, running });
        return items;
    }

    // What she does when neither a step nor the text shows it.
    function auraActivity({ turn, connection, stopping, heardAt }) {
        if (stopping) return tr('codeStudio.aiStopping', 'Stopping…');
        if (!connection) return tr('codeStudio.auraKeepsState', 'Keeping the state of your files');
        const activity = AURA_MODEL.turnActivity(turn);
        if (activity === 'preparing') return tr('codeStudio.auraPreparing', 'Preparing the next step');
        if (activity) return tr('codeStudio.auraThinking', 'Thinking');
        const part = turn.parts.at(-1);
        return part && part.kind === 'text' && Date.now() - heardAt > AURA_QUIET_MS ? tr('codeStudio.auraStillThere', 'Still on it') : '';
    }

    function createAuraItem({ key, turn, asked }) {
        if (key === 'welcome') return createAuraWelcome();
        const element = document.createElement(turn ? 'article' : 'div');
        if (key === 'activity') {
            element.className = 'cs-aura-activity';
            element.innerHTML = '<span class="cs-loader" aria-hidden="true"></span><span data-activity-text></span><span class="cs-aura-time"></span>';
        } else if (key === 'loading') {
            element.className = 'cs-aura-loading';
            setAttribute(element, 'aria-label', tr('codeStudio.loading', 'Loading…'));
            element.innerHTML = '<span class="cs-skeleton"></span>'.repeat(3);
        } else if (key === 'earlier') {
            element.className = 'cs-aura-earlier';
            element.append(studioButton('cs-btn is-ghost is-small', () => {
                state.aura.conversation.shown += AURA_SHOWN;
                renderAuraLog();
                focusAuraLog();
            }));
        } else if (key === 'unread') {
            element.className = 'cs-aura-end';
            element.dataset.csTone = 'danger';
            const again = studioButton('cs-btn is-small', () => loadConversation(state.aura.conversation));
            again.textContent = tr('codeStudio.tryAgain', 'Try again');
            element.innerHTML = `<span class="cs-aura-icon">${csIcon('error', 14)}</span><p></p>`;
            element.append(again);
        } else if (asked) {
            element.className = 'cs-aura-asked';
            const text = Object.assign(document.createElement('div'), { className: 'cs-agent-message user', textContent: turn.user.text });
            setAttribute(element, 'aria-label', tr('codeStudio.auraYou', 'You'));
            element.append(text);
            if (turn.user.chips.length) {
                const along = Object.assign(document.createElement('small'), { textContent: turn.user.chips.join(', '), title: turn.user.chips.join('\n') });
                element.append(along);
            }
        } else {
            element.className = 'cs-agent-message agent';
            setAttribute(element, 'aria-label', 'Aura');
        }
        return element;
    }

    function updateAuraItem(element, item) {
        const { key, turn, asked } = item;
        if (key === 'welcome') updateAuraWelcome(element);
        else if (key === 'activity') {
            setText(element.querySelector('[data-activity-text]'), item.activity);
            const seconds = Math.floor((Date.now() - item.running.startedAt) / 1000);
            setText(element.querySelector('.cs-aura-time'), seconds >= 10 ? auraDuration(seconds * 1000) : '');
        } else if (key === 'earlier') {
            setText(element.firstElementChild, tr('codeStudio.auraEarlier', 'Show earlier messages ({{count}})', { count: formatNumber(item.count) }));
        } else if (key === 'unread') {
            setText(element.querySelector('p'), aiErrorInfo(state.aura.conversation.error, 'chat').text);
        } else if (turn && !asked) updateAuraTurn(element, turn);
    }

    function auraDuration(ms) {
        const seconds = Math.round(ms / 1000);
        return seconds < 60 ? tr('codeStudio.auraSeconds', '{{count}} s', { count: seconds })
            : tr('codeStudio.auraMinutes', '{{minutes}} min {{seconds}} s', { minutes: Math.floor(seconds / 60), seconds: seconds % 60 });
    }

    /* ---- A turn ---- */

    // Nothing of a turn that is over changes by itself, so it is only looked at when something around it is another one.
    function updateAuraTurn(element, turn) {
        const { conversation, running } = state.aura;
        const last = conversation.turns.at(-1) === turn;
        const stamp = turn.status === 'running' ? '' : [turn.status, last, !!running, auraElsewhere(), canWrite(), turn.checkpointId, turn.version || 0].join();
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
        const offer = auraOffer(turn, last);
        if (offer) items.push({ key: 'offer', offer });
        // A turn that somebody else still works on has no end yet.
        if (['stopped', 'failed', 'interrupted'].includes(turn.status) && !(last && conversation.remote)) items.push({ key: 'end' });
        if (turn.checkpointId && turn.heard && turn.status !== 'running') items.push({ key: 'card' });
        if (turn.status === 'done' && (AURA_MODEL.turnText(turn) || turn.tokens)) items.push({ key: 'foot', last });
        syncChildren(element, items, item => createAuraPart(item, turn), (part, item) => updateAuraPart(part, item, turn));
    }

    function redrawAuraTurn(turn) {
        turn.version = (turn.version || 0) + 1;
        auraWindows(state.aura.conversation).forEach(instance => runWithInstance(instance, renderAuraLog));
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
            element.innerHTML = `<span class="cs-aura-icon">${csIcon(part.kind === 'note' ? 'warning' : 'file', 14)}</span>`;
            element.append(Object.assign(document.createElement('p'), { textContent: part.text }));
        }
        return element;
    }

    function updateAuraPart(element, { key, part, steps, offer, last }, turn) {
        if (key === 'steps') updateAuraStepHead(element, steps, turn);
        else if (key === 'offer') updateAuraOffer(element, offer);
        else if (key === 'end') updateAuraEnd(element, turn);
        else if (key === 'foot') updateAuraFoot(element, turn, last);
        else if (!part) return;
        else if (part.kind === 'text') renderAuraMarkdown(element, part.text, !part.closed);
        else if (part.kind === 'steps') renderAuraSteps(element, part, steps);
        else if (part.kind === 'question') updateAuraQuestion(element, part);
    }

    /* ---- The end of a turn ---- */

    // { text, detail, tone, icon, actions: [{ id, label, run }] }
    function auraFailure(turn) {
        const again = () => retryAuraTurn(turn);
        const ways = { again, resend: again, 'send-anyway': () => retryAuraTurn(turn, { unkept: true }), ask: { label: tr('codeStudio.auraOnlyAsk', 'Only ask'), run: () => retryAuraTurn(turn, { mode: 'ask' }) } };
        const resend = aiAction('resend', ways);
        if (turn.status === 'stopped') return { text: tr('codeStudio.auraStopped', 'Stopped'), tone: 'muted', icon: 'stop', actions: [resend] };
        if (turn.status === 'interrupted') {
            const text = !turn.closed ? tr('codeStudio.auraNoAnswer', 'No answer was kept for this.') : turn.checkpointId
                ? tr('codeStudio.auraClosedChanges', 'Broken off, because the window was closed. The changes are below.') : tr('codeStudio.auraClosed', 'Broken off, because the window was closed.');
            return { text, tone: 'muted', icon: 'warning', actions: [resend] };
        }
        const info = aiErrorInfo(turn.error, 'chat', ways);
        if (turn.lacksCheckpoint) {
            return {
                text: tr('codeStudio.auraNotKept', 'The state before the task could not be kept, so these changes could not be reset.'), detail: info.code === 'checkpoint_unavailable' ? '' : info.text,
                tone: 'danger', icon: 'error', actions: [aiAction('send-anyway', ways), aiAction('ask', ways)]
            };
        }
        const { action } = info;
        const retry = turn.heard || !action || ['again', 'resend'].includes(action.id) ? resend : null;
        return {
            text: info.text || tr('codeStudio.aiError_turn_failed', 'The task broke off. What happened until then is above.'), detail: '', tone: 'danger', icon: 'error',
            actions: [action && !['again', 'resend'].includes(action.id) ? action : null, retry].filter(Boolean)
        };
    }

    function createAuraEnd() {
        const element = document.createElement('div');
        element.className = 'cs-aura-end';
        element.innerHTML = '<span class="cs-aura-icon"></span><p><span></span><small></small></p><div class="cs-aura-end-actions"></div>';
        return element;
    }

    function updateAuraEnd(element, turn) {
        const { text, detail, tone, icon, actions } = auraFailure(turn);
        const [sign, words, buttons] = element.children;
        element.dataset.csTone = tone;
        setIcon(sign, icon, 14);
        setText(words.firstElementChild, text);
        setText(words.lastElementChild, detail || '');
        const busy = !!state.aura.running || !!auraElsewhere();
        syncChildren(buttons, actions.map(action => ({ key: action.id, action })), ({ action }) => {
            const button = studioButton('cs-btn is-small', () => button.auraRun());
            if (action.id === 'resend') button.dataset.agentAgain = '';
            button.dataset.endAction = action.id;
            return button;
        }, (button, { action }) => {
            button.auraRun = action.run;
            setText(button, action.label);
            button.disabled = ['resend', 'send-anyway', 'ask'].includes(action.id) && (busy || !!auraBlock('ask'));
        });
    }

    function createAuraFoot(turn) {
        const element = document.createElement('div');
        element.className = 'cs-aura-foot';
        const copy = studioButton('cs-iconbtn is-small', () => copyTextToClipboard(AURA_MODEL.turnText(turn)));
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

    /* ---- Steps ---- */

    // Which lines are shown: the last ones while the turn runs, none when it is over, all when somebody has opened them. One line
    // needs no line above it.
    function auraStepPlan(turn) {
        const parts = turn.parts.filter(part => part.kind === 'steps').map(part => ({ part, lines: AURA_MODEL.stepLines(part.steps) }));
        const count = parts.reduce((sum, { lines }) => sum + lines.length, 0);
        const runs = turn.status === 'running';
        const most = turn.open || count < 2 ? count : runs ? AURA_STEPS_SHOWN : 0;
        let before = 0;
        const shown = new Map(parts.map(({ part, lines }) => {
            const from = Math.max(0, count - most - before);
            before += lines.length;
            return [part, { lines, from }];
        }));
        return { shown, first: parts.length ? parts[0].part : null, head: count > 1 && (!runs || count > AURA_STEPS_SHOWN), sum: AURA_MODEL.stepSum(turn), open: !!turn.open };
    }

    function createAuraStepHead(turn) {
        const button = studioButton('cs-steps-head', () => {
            turn.open = !turn.open;
            redrawAuraTurn(turn);
        });
        button.dataset.auraSteps = '';
        button.innerHTML = `<span class="cs-aura-icon">${csIcon('chevron-right', 12)}</span><span></span>`;
        return button;
    }

    function updateAuraStepHead(button, { sum, open }, turn) {
        const steps = sum.count === 1 ? tr('codeStudio.auraOneStep', '1 step') : tr('codeStudio.auraSteps', '{{count}} steps', { count: formatNumber(sum.count) });
        setAttribute(button, 'aria-expanded', String(open));
        const failed = !sum.failed ? '' : sum.failed === 1 ? tr('codeStudio.auraOneFailed', '1 failed') : tr('codeStudio.auraFailedSteps', '{{count}} failed', { count: formatNumber(sum.failed) });
        setText(button.children[1], [steps, turn.took >= 1000 ? auraDuration(turn.took) : '', failed].filter(Boolean).join(', '));
    }

    function renderAuraSteps(element, part, { shown }) {
        const { lines, from } = shown.get(part);
        element.classList.toggle('is-folded', from >= lines.length);
        element.inert = from >= lines.length;
        // Folded lines stay until the fold is closed, so nothing vanishes in the middle of it.
        const first = from >= lines.length ? Math.max(0, lines.length - AURA_STEPS_SHOWN) : from;
        syncChildren(element.firstElementChild, lines.slice(first).map(line => ({ key: line.id, line })), createAuraStep, updateAuraStep);
    }

    function createAuraStep({ line }) {
        const row = document.createElement('li');
        row.className = 'cs-step';
        row.innerHTML = `<div class="cs-step-line"><span class="cs-aura-icon"></span><span class="cs-step-text"></span><span class="cs-aura-time"></span></div>`;
        row.auraSince = line.state === 'running' ? Date.now() : 0;
        const more = studioButton('cs-iconbtn is-small cs-step-more', () => toggleAuraStep(row));
        setIcon(more, 'chevron-down', 12);
        const head = row.firstElementChild;
        head.append(more);
        head.addEventListener('click', bind(event => {
            if (more.hidden || event.target.closest('a, button') || String(window.getSelection())) return;
            toggleAuraStep(row);
        }));
        return row;
    }

    function updateAuraStep(row, { line }) {
        row.auraLine = line;
        const [icon, text, time, more] = row.firstElementChild.children;
        const states = { running: tr('codeStudio.auraStateRunning', 'Running'), waiting: tr('codeStudio.auraStateWaiting', 'Waits for your approval'),
            failed: tr('codeStudio.auraStateFailed', 'Failed'), cancelled: tr('codeStudio.auraStateCancelled', 'Not finished'), done: tr('codeStudio.auraStateDone', 'Done') };
        row.dataset.state = line.state;
        icon.classList.toggle('is-running', line.state === 'running');
        setIcon(icon, { running: '', waiting: 'lock', failed: 'error', cancelled: 'skipped', done: 'check' }[line.state], 14);
        setAttribute(icon, 'role', 'img');
        setAttribute(icon, 'aria-label', states[line.state]);
        const note = line.state === 'failed' ? line.error : line.state === 'waiting' ? states.waiting : '';
        const { key, code, vars } = line.label;
        const words = code || tr(key, line.label.text, vars);
        const drawn = words + '|' + note;
        if (text.dataset.drawn !== drawn) {
            text.dataset.drawn = drawn;
            text.replaceChildren(...(code ? [Object.assign(document.createElement('code'), { textContent: code })] : auraStepWords(line)));
            if (note) text.append(Object.assign(document.createElement('small'), { textContent: note }));
        }
        const ms = line.state === 'running' && row.auraSince ? Date.now() - row.auraSince : line.ms;
        setText(time, ms >= AURA_LONG_MS ? auraDuration(ms) : '');
        const details = AURA_MODEL.stepDetails(line);
        more.hidden = !details.length;
        setAttribute(more, 'aria-label', tr('codeStudio.auraStepDetails', 'Details: {{step}}', { step: words }));
        setAttribute(more, 'aria-expanded', String(!!row.children[1]));
        if (row.children[1]) fillAuraStep(row, details);
    }

    // The sentence with the names of its files as links to them. The place of a name in it is a matter of the language.
    function auraStepWords({ verb, steps, label }) {
        const { key, text, vars = {} } = label;
        if (!['read', 'write'].includes(verb)) return [tr(key, text, vars)];
        const names = Object.keys(vars).filter(name => name !== 'count');
        const mark = String.fromCharCode(1);
        const parts = tr(key, text, { ...vars, ...Object.fromEntries(names.map(name => [name, mark + name + mark])) }).split(mark);
        return parts.map((part, index) => {
            if (index % 2 === 0) return part;
            const step = steps.find(item => baseName(item.subject) === vars[part]);
            return step ? auraFileLink(step.subject, vars[part]) : vars[part];
        });
    }

    // A file that a step or the answer names. What leads out of the workspace is only its name.
    function auraFileLink(path, text) {
        const target = AURA_MODEL.linkTarget(path);
        if (!target || target.kind !== 'file') return text;
        const link = auraLink(target);
        link.className = 'cs-md-file';
        link.textContent = text;
        return link;
    }

    function toggleAuraStep(row) {
        keepAuraPlace(() => {
            if (row.children[1]) row.children[1].remove();
            else {
                row.append(Object.assign(document.createElement('div'), { className: 'cs-step-details' }));
                fillAuraStep(row, AURA_MODEL.stepDetails(row.auraLine));
            }
        });
        setAttribute(row.querySelector('.cs-step-more'), 'aria-expanded', String(!!row.children[1]));
    }

    function fillAuraStep(row, details) {
        const host = row.children[1];
        const drawn = JSON.stringify(details);
        if (host.auraDrawn === drawn) return;
        host.auraDrawn = drawn;
        host.replaceChildren(...details.flatMap(({ path, text }) => {
            const name = path ? document.createElement('p') : null;
            if (name) name.append(auraFileLink(path, codeStudioDesktopPath(path)));
            const body = text ? Object.assign(document.createElement('pre'), { textContent: text, tabIndex: 0 }) : null;
            return [name, body].filter(Boolean);
        }));
    }

    function focusAuraLog() {
        state.auraPanel.log.focus({ preventScroll: true });
    }

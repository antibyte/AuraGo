    // Aura: the conversation on the page. Messages keep their elements for as long as they exist; only what changed is drawn. What
    // is out of sight is not laid out, see .cs-agent-message in the styles. The log follows the end while the reader is there and
    // stays where it is as soon as the reader scrolls up.
    //
    // All of it comes from a model or a server. What cannot be drawn is the text it is made of, see syncAuraParts(); it never stops
    // what stands beside it, sending, or the end of a turn.

    const AURA_FOLLOW_RANGE = 32;   // px above the end that still count as being at the end
    const AURA_DRAW_MS = 100;
    const AURA_QUIET_MS = 4000;     // no word for that long, in the middle of a text
    const AURA_READER_MS = 400;     // so long after a wheel or a key a scroll is that of the reader
    const AURA_NO_ANCHORS = ['earlier', 'unread', 'loading'];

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
        Object.assign(state.auraPanel, { log, list, jump, status, follow: true, top: 0, height: 0, away: false, drawTimer: 0, textTimer: 0, cost: 0, cards: new Map(), place: null, placeTurn: 0, near: [] });
        watchAuraScroll(state.auraPanel);
    }

    function watchAuraScroll(panel) {
        const { log, list, jump } = panel;
        const atEnd = () => log.scrollHeight - log.clientHeight - log.scrollTop <= AURA_FOLLOW_RANGE;
        const showJump = () => { jump.hidden = panel.follow || atEnd(); };
        let readerAt = 0;
        ['wheel', 'touchmove', 'keydown', 'pointerdown'].forEach(type => log.addEventListener(type, () => { readerAt = performance.now(); }, { passive: true }));
        // Only a reader scrolls up. Messages above that turn out lower than they were thought to be move the page as well.
        const byReader = () => log.scrollTop < panel.top - 1 && (log.scrollHeight === panel.height || performance.now() - readerAt < AURA_READER_MS);
        const note = () => {
            panel.top = log.scrollTop;
            panel.height = log.scrollHeight;
            showJump();
        };
        log.addEventListener('scroll', () => {
            if (!log.clientHeight) return; // hidden: the browser reports 0
            if (atEnd()) panel.follow = true;
            else if (byReader()) panel.follow = false;
            note();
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
            else holdAuraPlace(panel);
            panel.away = false;
            note();
        });
        observer.observe(log);
        observer.observe(list);
        registerDisposer(() => {
            observer.disconnect();
            clearTimeout(panel.drawTimer);
            clearTimeout(panel.textTimer);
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

    // Draws and keeps what the reader looks at where it is, also when something above it comes, grows or folds. For these frames the
    // log does it alone: a browser that corrects the same shift as well would move the page by twice of it.
    function keepAuraPlace(draw) {
        const panel = state.auraPanel;
        const { log, follow } = panel;
        if (follow || !log.clientHeight) {
            draw();
            return;
        }
        log.style.overflowAnchor = 'none';
        holdAuraPlace(panel); // what has grown since the last drawing
        const places = auraPlaces(panel);
        draw();
        panel.place = places.find(({ at }) => at.isConnected && at.offsetParent) || null;
        // What comes into sight has only a guess for a height, and gets its real one here instead of in the next frame.
        for (let round = 0; holdAuraPlace(panel) && round < 6; round += 1) {
            const fresh = freshAuraTurns(panel);
            fresh.forEach(turn => turn.classList.add('is-near'));
            panel.near.push(...fresh);
        }
        Object.assign(panel, { top: log.scrollTop, height: log.scrollHeight });
        const turn = panel.placeTurn += 1;
        const later = (frames, run) => requestAnimationFrame(() => { if (turn === panel.placeTurn) (frames > 1 ? () => later(frames - 1, run) : run)(); });
        later(2, () => {
            panel.near.splice(0).forEach(near => near.classList.remove('is-near'));
            later(1, () => {
                panel.place = null;
                log.style.overflowAnchor = '';
            });
        });
    }

    // What the eye may rest on: the best is what begins in sight, next to the upper edge. Drawing may replace some of it. Where it is
    // counts from the start of the page, so a reader who scrolls on in the meantime does so. A long conversation comes in many
    // drawings: the place of the first one stays while it is in sight, because the turns above it are still without their text.
    function auraPlaces({ log, list, place }) {
        const edge = log.getBoundingClientRect().top;
        const inSight = parent => Array.from(parent.children).filter(child => !AURA_NO_ANCHORS.includes(child.dataset.key)).find(child => child.getBoundingClientRect().bottom > edge + 1);
        const places = [];
        for (let at = inSight(list), depth = 0; at && depth < 4; at = inSight(at), depth += 1) {
            for (let next = at, count = 0; next && count < 4; next = next.nextElementSibling, count += 1) places.push({ at: next, top: offsetInAuraLog(log, next), off: next.getBoundingClientRect().top - edge });
        }
        const far = ({ off }) => (off < -1 ? 1e6 : 0) + Math.abs(off);
        places.sort((one, other) => far(one) - far(other));
        const kept = place && place.at.isConnected ? place.top - log.scrollTop : -1;
        return kept >= 0 && kept < log.clientHeight ? [place, ...places] : places;
    }

    function offsetInAuraLog(log, at) {
        return at.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop;
    }

    // true: something above has moved the place, and the page with it.
    function holdAuraPlace({ log, place }) {
        if (!place || !place.at.isConnected) return false;
        const top = offsetInAuraLog(log, place.at);
        const moved = top - place.top;
        if (Math.abs(moved) < 0.5) return false;
        place.top = top;
        log.scrollTop += moved;
        return true;
    }

    function freshAuraTurns({ log, list }) {
        const { top, bottom } = log.getBoundingClientRect();
        return Array.from(list.children).filter(turn => {
            if (!turn.classList.contains('agent') || turn.classList.contains('is-near')) return false;
            const place = turn.getBoundingClientRect();
            return place.bottom > top && place.top < bottom;
        });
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
        [renderAuraLog, renderAuraChips, updateAuraComposer].forEach(draw => tryAura(draw));
    }

    function renderAuraLog() {
        if (!state.auraPanel || !viewIsVisible('aura')) return; // It catches up when it is shown.
        const start = performance.now();
        keepAuraPlace(() => {
            syncAuraParts(state.auraPanel.list, auraLogItems(), createAuraItem, updateAuraItem, auraItemWords);
            drawAuraTexts(start + AURA_TASK_MS);
        });
        const { cards } = state.auraPanel;
        cards.forEach(({ host, card }, id) => {
            if (host.isConnected) return;
            if (card) card.dispose();
            cards.delete(id);
        });
    }

    // The answers, the newest first. What does not fit into this task comes in the next ones.
    function drawAuraTexts(until) {
        const panel = state.auraPanel;
        clearTimeout(panel.textTimer);
        const waiting = Array.from(panel.list.querySelectorAll('.cs-md')).reverse();
        if (waiting.every(host => drawAuraText(host, until))) return;
        panel.textTimer = setTimeout(bind(() => {
            if (viewIsVisible('aura')) keepAuraPlace(() => drawAuraTexts(performance.now() + AURA_TASK_MS));
        }), 0);
    }

    function drawAuraText(host, until) {
        const { auraText: wanted } = host;
        if (!wanted || host.auraFailed === wanted.text) return true;
        try { return renderAuraMarkdown(host, wanted.text, wanted.live, until); } catch (err) {
            console.error('Code Studio: an answer cannot be drawn', err);
            host.auraFailed = wanted.text;
            host.auraBlocks = null;
            plainAuraPart(host, wanted.text);
            return true;
        }
    }

    /* ---- What cannot be drawn ---- */

    function tryAura(run, instead) {
        try { return run(); } catch (err) {
            console.error('Code Studio: a part of the conversation cannot be drawn', err);
            return instead;
        }
    }

    // syncChildren() for what comes from outside. An item whose create() or update() fails is its words(item) as plain text, until
    // the words are other ones.
    function syncAuraParts(host, items, create, update, words) {
        const wordsOf = item => tryAura(() => String(words(item) || ''), '');
        const failed = new Map(Array.from(host.children).filter(element => element.auraPlain !== undefined).map(element => [element.dataset.key, element]));
        if (failed.size) items.forEach(item => { if (failed.has(item.key) && failed.get(item.key).auraPlain !== wordsOf(item)) failed.get(item.key).remove(); });
        const plain = (element, item) => {
            element.auraPlain = wordsOf(item);
            plainAuraPart(element, element.auraPlain);
            return element;
        };
        const sorry = Symbol();
        syncChildren(host, items, item => {
            const element = tryAura(() => create(item), sorry);
            return element === sorry ? plain(document.createElement(host.matches('ul') ? 'li' : 'div'), item) : element;
        }, (element, item) => {
            if (element.auraPlain === undefined && tryAura(() => update(element, item), sorry) === sorry) plain(element, item);
        });
    }

    function plainAuraPart(element, text) {
        const words = text || tr('codeStudio.auraCannotShow', 'This part cannot be shown.');
        const line = document.createElement('div');
        line.className = 'cs-md-plain';
        element.replaceChildren(line);
        if (tryAura(() => { drawAuraPlain(line, words); return true; }, false)) return;
        line.replaceChildren(words);
    }

    // What an item of the log is made of, for syncAuraParts().
    function auraItemWords({ turn, asked, activity }) { return !turn ? activity : asked ? turn.user.text : AURA_MODEL.turnText(turn); }

    function auraLogItems() {
        const { conversation } = state.aura;
        const { turns, phase, running } = conversation;
        const items = turns.slice(-conversation.shown).flatMap(turn => [{ key: 'q' + turn.id, turn, asked: true }, { key: 'a' + turn.id, turn }]);
        if (turns.length > conversation.shown) items.unshift({ key: 'earlier', count: turns.length - conversation.shown });
        if (phase === 'failed') items.unshift({ key: 'unread' });
        if (!turns.length && phase === 'loading') return Date.now() - conversation.since < AURA_LOAD_NOTE_MS ? [] : [{ key: 'loading' }];
        if (!turns.length && !phase) items.push({ key: 'welcome' });
        const activity = running ? tryAura(() => auraActivity(running), '') : '';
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
            const text = Object.assign(document.createElement('div'), { className: 'cs-agent-message user' });
            setAttribute(element, 'aria-label', tr('codeStudio.auraYou', 'You'));
            drawAuraPlain(text, turn.user.text);
            element.append(text);
            if (turn.user.chips.length) {
                const along = document.createElement('small');
                setSignText(along, turn.user.chips.join(', '));
                along.title = signText(turn.user.chips.join('\n'));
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

    function focusAuraLog() {
        state.auraPanel.log.focus({ preventScroll: true });
    }

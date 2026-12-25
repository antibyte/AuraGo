/* Code Studio, Aura: a conversation as the server keeps it, and what this page knows about it, without DOM access. Runs in the
   code-studio bundle (window.CodeStudioAuraHistoryModel) and under node (aura-history-model.test.cjs).

   The server keeps question and answer of a turn, the question from its beginning, the answer at its end; no steps, no reasons. A long
   conversation loses its oldest rows there. The page knows steps and reasons, but only of what it has seen itself. mergeTurns()
   makes one list of both, for each turn by this table. What a turn was here:

     refused   the server has never answered this page about it        silent   read from the server as a question without an answer
     running   its stream is open                                      ended    its end was seen here, or read with its answer
     cut       its stream broke, or its window was closed

                 the server has nothing    the question only                 question and answer
     refused     stays                     it has begun there: silent        the answer of the server
     running     stays                     stays                             stays, its end comes by the stream
     cut         stays                     stays                             the answer of the server, below the steps seen here; that it was
                                                                             stopped is no answer when the reason is known here
     silent      stays                     stays                             the answer of the server
     ended       stays                     stays                             stays

   In every cell a turn takes the names that the server has for it: the time, the state of the files, the message. "Stays" with a
   question only is not the last word: whether somebody still works on it says fateOf(). */
(function (root, factory) {
    'use strict';
    const api = factory(root.CodeStudioAuraModel);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    root.CodeStudioAuraHistoryModel = api;
})(window, TURNS => {
    'use strict';

    const LABEL_CHARACTERS = 160;   // codeStudioTurnLabel of the server
    const LONGEST_TURN_MS = 31 * 60 * 1000; // The server ends a turn after 30 minutes. A second one in a conversation waits as long.
    const NEAR_MS = 60 * 1000;
    const CLOCK_MS = 2000;          // The times of messages have whole seconds.
    const SILENCE_MS = 45 * 1000;
    const REDACTED = /\[redacted\]/i;
    const STOP_NOTE = /^\s*\u23f9\ufe0f?\s*Stopped\.\s*$/;

    /* ---- The same turn ---- */

    // The name the server gives to the state of the files before a task: its first words. Its white space is that of Unicode.
    function checkpointLabel(text) {
        const signs = Array.from(TURNS.sentText(text).split(/\p{White_Space}+/u).filter(Boolean).join(' '));
        return signs.length > LABEL_CHARACTERS ? signs.slice(0, LABEL_CHARACTERS).join('') + '\u2026' : signs.join('');
    }

    const wordsOf = turn => TURNS.sentText(turn.user ? turn.user.text : turn.text).trim();
    const bare = text => String(text || '').replace(/\s+/g, '');

    // The server takes secrets out of what it gives back.
    function sameWords(own, stored, parts) {
        if (own === stored) return true;
        if (parts.length < 2 || !own.startsWith(parts[0]) || !own.endsWith(parts[parts.length - 1])) return false;
        let at = 0;
        return parts.every(part => {
            const found = own.indexOf(part, at);
            at = found + part.length;
            return found >= 0;
        });
    }

    // How sure it is that both are one turn, 0 when they are two. Names say it for certain. Words can be said twice, then the time decides.
    function likeness(turn, other, words, { text, parts }) {
        for (const name of ['messageId', 'checkpointId']) if (turn[name] && other[name]) return turn[name] === other[name] ? 8 : 0;
        if (other.lost || turn.lost) return bare(TURNS.turnText(turn)) === bare(TURNS.turnText(other)) ? 2 : 0;
        if (!sameWords(words, text, parts)) return 0;
        if (turn.status === 'running' && other.status !== 'interrupted') return 1;
        const apart = turn.at && other.at ? Math.abs(turn.at - other.at) : -1;
        return apart < 0 ? 2 : apart < NEAR_MS ? 4 : apart < LONGEST_TURN_MS ? 1 : 0;
    }

    // The pairs [index, index] of two lists in the same order that fit best. Of several that fit as well it is the latest.
    function pairsOf(known, stored) {
        const words = known.map(wordsOf);
        const others = stored.map(other => ({ text: wordsOf(other), parts: wordsOf(other).split(REDACTED) }));
        const like = known.map((turn, i) => stored.map((other, j) => likeness(turn, other, words[i], others[j])));
        const best = Array.from({ length: known.length + 1 }, () => new Float64Array(stored.length + 1));
        for (let i = 1; i <= known.length; i += 1) {
            for (let j = 1; j <= stored.length; j += 1) {
                const sure = like[i - 1][j - 1];
                best[i][j] = Math.max(best[i - 1][j], best[i][j - 1], sure && best[i - 1][j - 1] + sure);
            }
        }
        const pairs = [];
        for (let i = known.length, j = stored.length; i && j;) {
            const sure = like[i - 1][j - 1];
            if (sure && best[i][j] === best[i - 1][j - 1] + sure) pairs.unshift([i -= 1, j -= 1]);
            else if (best[i][j] === best[i - 1][j]) i -= 1;
            else j -= 1;
        }
        return pairs;
    }

    /* ---- What the server has ---- */

    // messages: [{ id, role, content, timestamp }] as the server keeps them; an older one gives no id. checkpoints: the states of
    // the files of this conversation, in any order. seen: what this browser remembers of its turns, see recall().
    // A turn: { text, at, messageId, checkpointId, mode: '' when nobody knows it, lost: its question is not there any more, ... }.
    // Steps are not kept, so none are shown.
    function storedTurns(messages, checkpoints = [], seen = []) {
        const turns = [];
        const begin = (text, more) => turns.push(Object.assign(TURNS.newTurn(), { heard: true, status: 'interrupted', text, at: 0, messageId: '', checkpointId: '', mode: '', lost: false, ...more }));
        (Array.isArray(messages) ? messages : []).forEach(message => {
            const { id, role, content, timestamp } = message || {};
            const at = Date.parse(timestamp) || 0;
            if (role === 'user') begin(TURNS.shownText(content), { at, messageId: String(id || '') });
            if (role !== 'assistant') return;
            // The oldest rows go one by one, so an answer can be the first that is left.
            if (!turns.length) begin('', { at, lost: true });
            const turn = turns[turns.length - 1];
            if (STOP_NOTE.test(content)) turn.status = 'stopped';
            else if (TURNS.visibleText(content)) {
                TURNS.addPart(turn, { kind: 'text', text: String(content), closed: true });
                turn.status = 'done';
            }
        });
        findCheckpoints(turns, checkpoints);
        recall(turns, seen);
        return turns;
    }

    // A state of the files is made right before its turn, and closed at its end. Its name is the same words, unless a secret was
    // taken out of them: then the only turn of that time is the one.
    function findCheckpoints(turns, checkpoints) {
        const states = (Array.isArray(checkpoints) ? checkpoints : []).map(({ id, label, created_at: from, sealed_at: to }) => {
            const begin = Date.parse(from) || 0;
            return { id, label: String(label || '').trim(), begin, end: Date.parse(to) || begin + LONGEST_TURN_MS };
        }).sort((a, b) => a.begin - b.begin);
        const labels = turns.map(turn => checkpointLabel(turn.text));
        const within = (state, turn) => !state.begin || !turn.at || (turn.at >= state.begin - CLOCK_MS && turn.at <= state.end + CLOCK_MS);
        let next = 0;
        const left = states.filter(state => {
            const at = turns.findIndex((turn, index) => index >= next && !turn.lost && labels[index] === state.label && within(state, turn));
            if (at < 0) return true;
            turns[at].checkpointId = state.id;
            next = at + 1;
            return false;
        });
        left.filter(state => state.begin).forEach(state => {
            const fits = turns.filter(turn => turn.at && within(state, turn));
            if (fits.length === 1 && !fits[0].checkpointId) fits[0].checkpointId = state.id;
        });
    }

    /* ---- What the browser remembers of its turns ---- */

    // A short sign for the words of a turn: enough to find it again, and nobody can read them in it.
    function markOf(text) {
        let sum = 0x811c9dc5;
        for (const unit of TURNS.sentText(text).trim()) sum = Math.imul(sum ^ unit.codePointAt(0), 0x01000193) >>> 0;
        return sum.toString(36);
    }

    // seen: [{ mark, at, mode, cut }] of turns that did not end well: how they were sent, and whether their window went away.
    function recall(turns, seen) {
        const marks = turns.map(turn => markOf(turn.text));
        const taken = new Set();
        seen.slice().reverse().forEach(({ mark, at, mode, cut }) => {
            let found = -1;
            turns.forEach((turn, index) => {
                if (taken.has(index) || turn.lost || marks[index] !== mark) return;
                const apart = at && turn.at ? Math.abs(turn.at - at) : 0;
                if (apart < LONGEST_TURN_MS && (found < 0 || !at || apart <= Math.abs(turns[found].at - at))) found = index;
            });
            if (found < 0) return;
            taken.add(found);
            turns[found].mode = mode || '';
            if (cut) Object.assign(turns[found], { status: 'interrupted', closed: true }); // The words of a half answer are kept.
        });
        turns.forEach(turn => { if (turn.checkpointId) turn.mode = 'agent'; });
    }

    /* ---- One list ---- */

    // The first column of the table.
    function lifeOf(turn) {
        if (turn.status === 'running') return 'running';
        if (!turn.heard) return 'refused';
        if (turn.status === 'interrupted') return turn.closed || turn.parts.length ? 'cut' : 'silent';
        return turn.unseen ? 'cut' : 'ended';
    }

    // The turn of this page with what the server knows of it.
    function adopt(turn, other) {
        const life = lifeOf(turn);
        ['messageId', 'checkpointId'].forEach(name => { turn[name] = turn[name] || other[name]; });
        turn.at = other.at || turn.at || 0;
        if (life === 'running' || life === 'ended') return turn;
        const answered = other.status !== 'interrupted' || other.parts.length > 0;
        if (life === 'refused') Object.assign(turn, { heard: true, status: 'interrupted', error: null, lacksCheckpoint: false });
        if (!answered) return turn;
        if (other.status === 'stopped' && (turn.error || turn.closed)) return Object.assign(turn, { unseen: false });
        TURNS.finalText(turn, TURNS.turnText(other));
        return Object.assign(turn, { status: other.status, closed: !!other.closed, unseen: false, error: null, version: (turn.version || 0) + 1 });
    }

    // known: the turns of this page, the text of one that was sent here is in user.text. stored: those of storedTurns(). What only
    // one side has stays in the order of time; without one, what this page knows comes first.
    function mergeTurns(known, stored) {
        const merged = [];
        let [i, j] = [0, 0];
        const upTo = (endKnown, endStored) => {
            while (i < endKnown || j < endStored) {
                const [turn, other] = [known[i], stored[j]];
                const first = i >= endKnown ? false : j >= endStored ? true : turn.status !== 'running' && !(turn.at && other.at && other.at < turn.at);
                merged.push(first ? known[i++] : stored[j++]);
            }
        };
        pairsOf(known, stored).forEach(([own, other]) => {
            upTo(own, other);
            merged.push(adopt(known[i++], stored[j++]));
        });
        upTo(known.length, stored.length);
        return merged;
    }

    /* ---- A question without an answer ---- */

    // 'runs' when somebody works on it, 'over' when nobody does, and 'unsure' when nobody has said it. That it is quiet is no end:
    // a question that is only read about, or a long command, says nothing for minutes.
    //   running      what the server says about the conversation, undefined when it does not
    //   checkpoint   the state of the files of the turn: 'open', any other word for a closed one, '' without one
    //   quiet        ms since anything was heard of it. age: ms since it began, 0 when nobody knows
    function fateOf({ running, checkpoint = '', quiet = Infinity, age = 0 }) {
        if (typeof running === 'boolean') return running ? 'runs' : 'over';
        if (checkpoint) return checkpoint === 'open' ? 'runs' : 'over';
        if (age > LONGEST_TURN_MS) return 'over';
        return quiet < SILENCE_MS ? 'runs' : 'unsure';
    }

    // The conversations by day: [{ id: 'today' | 'yesterday' | 'older', items }], without empty groups.
    function conversationGroups(list, now = new Date()) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        const groups = { today: [], yesterday: [], older: [] };
        list.forEach(item => {
            const at = Date.parse(item.last_active_at || item.created_at) || 0;
            groups[at >= day.getTime() ? 'today' : at >= before.getTime() ? 'yesterday' : 'older'].push(item);
        });
        return Object.keys(groups).filter(id => groups[id].length).map(id => ({ id, items: groups[id] }));
    }

    return { checkpointLabel, storedTurns, markOf, lifeOf, mergeTurns, fateOf, conversationGroups };
});

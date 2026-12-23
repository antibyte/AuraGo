// Chat director of the ThreeDee duel: turns chat activity and typing into commands for the two robots.
// Pure: no DOM, no timers, no THREE. Time is only what update() is given (real seconds, not slow-motion time).
//
//   command = { hold, tempo, thinking, lookAtChat, truce, newRound, gestures: {blue, red}|null, waveRing, gridFlicker }
// blue is the white robot, red the red one. The same command object is returned on every frame.

export const TIMING = Object.freeze({
    safeWait: 2.5,      // a reaction that has not started by then looks unrelated to its cause
    holdCap: 4,         // longest gesture: the wait before it is no standstill, running attacks still finish
    minGesture: 0.8,    // shorter than this reads as a twitch, so nothing cuts a gesture earlier
    cooldown: 10,       // more than error + received + sent in a row (8 s): an endless event storm still leaves fighting
    typingPause: 1.5,   // bridges the gaps between words
    typingCap: 12,      // long typing must not freeze the show
    typingRearm: 5,     // only this much silence starts a new typing spell; shorter pauses share one cap
    glanceEvery: 4,
    glanceFor: 1.2,
    thinkAfter: 0.3,    // the dots would flicker in the single safe frames between two shots
    busyCeiling: 630,   // silence after which a lost end event is assumed: the chat aborts a request after 600 s
    flicker: 1.2,
    truceAfter: 60,
    truceMin: 45,
    truceMax: 90,
    truceFirstMin: 2,
    truceFirstMax: 4,
    truceGapMin: 5,
    truceGapMax: 11,
    truceTail: 4        // the longest truce gesture, so that none runs on into the next round
});

const BUSY_TEMPO = 1.35;
const PRIORITY = { error: 3, sent: 2, received: 1 };
// Everything else is ignored: the scene's own 'scene:*' sound events travel on the same channel.
const ACTIVITY = { sent: 1, start: 1, received: 1, done: 1, error: 1, busy: 1, idle: 1 };

const pair = (blue, red, seconds) => Object.freeze({ blue, red, seconds });

// Within one moment every blue and every red gesture is different. With three or more pairs that guarantees
// one that repeats neither robot's last gesture: each robot can rule out at most one.
export const GESTURE_TABLE = Object.freeze({
    sent: Object.freeze([
        pair('salute', 'crackFists', 2.2),
        pair('nod', 'taunt', 2.0),
        pair('wave', 'crossArms', 2.2),
        pair('cheer', 'nod', 2.0)
    ]),
    received: Object.freeze([
        pair('cheer', 'crossArms', 2.8),
        pair('wave', 'nod', 2.4),
        pair('dance', 'shrug', 3.0),
        pair('salute', 'wave', 2.4)
    ]),
    error: Object.freeze([
        pair('facepalm', 'laugh', 3.0),
        pair('shrug', 'taunt', 2.6),
        pair('lookAround', 'dance', 3.0)
    ]),
    truce: Object.freeze([
        pair('rest', 'lookAround', 4.0),
        pair('lookAround', 'rest', 4.0),
        pair('wave', 'nod', 2.4),
        pair('dance', 'crossArms', 3.5),
        pair('nod', 'shrug', 2.2),
        pair('shrug', 'taunt', 2.6)
    ])
});

export function createDirector({ random = Math.random } = {}) {
    const command = {
        hold: false, tempo: 1, thinking: false, lookAtChat: false, truce: false,
        newRound: false, gestures: null, waveRing: false, gridFlicker: 0
    };
    const used = { sent: 0, received: 0, error: 0, truce: 0 };   // shuffle bags as bit masks
    const startedAt = { sent: -Infinity, received: -Infinity, error: -Infinity };

    let now = 0;
    let state = 'fight';
    let lastActivity = 0;
    let busy = false;
    let busySeen = 0;
    let calm = 0;           // seconds of uninterrupted safe moments

    let lastKey = -Infinity;
    let typed = 0;          // seconds of this typing spell

    let pending = null;     // moment waiting for its gesture
    let pendingAt = 0;
    let running = null;     // moment of the running gesture
    let runningStart = 0;
    let runningEnd = 0;

    let truce = false;
    let truceEnd = 0;
    let truceNext = 0;
    let restUntil = 0;      // end of the current truce gesture
    let restStart = -Infinity;

    let lastBlue = '';
    let lastRed = '';
    let ring = false;
    let round = false;
    let errorAt = -Infinity;

    const between = (min, max) => min + random() * (max - min);
    const fits = (entry) => entry.blue !== lastBlue && entry.red !== lastRed;

    function choose(moment) {
        const table = GESTURE_TABLE[moment];
        let count = 0;
        for (let i = 0; i < table.length; i++) if (!(used[moment] & (1 << i)) && fits(table[i])) count++;
        if (!count) {
            used[moment] = 0;
            for (let i = 0; i < table.length; i++) if (fits(table[i])) count++;
        }
        let skip = Math.min(count - 1, Math.floor(random() * count));
        let index = 0;
        for (; index < table.length; index++) {
            if (!(used[moment] & (1 << index)) && fits(table[index]) && skip-- === 0) break;
        }
        used[moment] |= 1 << index;
        const entry = table[index];
        lastBlue = entry.blue;
        lastRed = entry.red;
        return entry;
    }

    function endTruce(at) {
        truce = false;
        round = true;
        lastActivity = at;
    }

    function request(moment) {
        if (now - startedAt[moment] < TIMING.cooldown) return;
        const priority = PRIORITY[moment];
        // Bursts merge: one slot, the more important moment wins, an equal one keeps the older deadline.
        if (pending && PRIORITY[pending] >= priority) return;
        pending = moment;
        pendingAt = now;
    }

    function activity(type) {
        if (!Object.prototype.hasOwnProperty.call(ACTIVITY, type)) return;
        if (truce) endTruce(now);
        lastActivity = now;
        busySeen = now;
        if (type === 'busy') {
            busy = true;
        } else if (type === 'idle' || type === 'done') {
            busy = false;
        } else if (type === 'sent') {
            lastKey = -Infinity;    // the input is empty again
            typed = 0;
            request('sent');
        } else if (type === 'received') {
            ring = true;
            request('received');
        } else if (type === 'error') {
            errorAt = now;
            request('error');
        }
    }

    function typing() {
        if (truce) endTruce(now);
        if (now - lastKey > TIMING.typingRearm) typed = 0;
        lastKey = now;
        lastActivity = now;
    }

    function expire() {
        if (running && now >= runningEnd) running = null;
        if (pending && now - pendingAt > TIMING.safeWait) pending = null;
        if (busy && now - busySeen > TIMING.busyCeiling) {
            busy = false;
            lastActivity = now;     // no instant truce after a lost end event
        }
    }

    function startPending() {
        const moment = pending;
        if (now - restStart < TIMING.minGesture) return;    // a truce gesture has only just begun
        if (running && (PRIORITY[moment] <= PRIORITY[running] || now - runningStart < TIMING.minGesture)) return;
        const entry = choose(moment);
        pending = null;
        running = moment;
        runningStart = now;
        runningEnd = now + Math.min(entry.seconds, TIMING.holdCap);
        startedAt[moment] = now;
        command.gestures = entry;
    }

    // Due times are kept exact (not "now"), so the frame rate does not shift the schedule.
    function runTruce(safe) {
        if (!truce) {
            const due = lastActivity + TIMING.truceAfter;
            if (busy || running || pending || now < due) return;
            truce = true;
            truceEnd = due + between(TIMING.truceMin, TIMING.truceMax);
            truceNext = due + between(TIMING.truceFirstMin, TIMING.truceFirstMax);
            restUntil = due;
        }
        if (now >= truceEnd) {
            endTruce(truceEnd);
            return;
        }
        if (!safe || now < truceNext || now < restUntil || truceEnd - now < TIMING.truceTail) return;
        const entry = choose('truce');
        command.gestures = entry;
        restStart = now;
        restUntil = now + entry.seconds;
        truceNext = (now - truceNext < 0.1 ? truceNext : now) + between(TIMING.truceGapMin, TIMING.truceGapMax);
    }

    function update(dt, { safe = false } = {}) {
        const step = dt > 0 ? dt : 0;
        now += step;
        calm = safe ? calm + step : 0;
        command.gestures = null;

        const keys = now - lastKey < TIMING.typingPause;
        if (keys) typed += step;
        const typingHold = keys && typed < TIMING.typingCap;

        expire();
        if (pending && safe) startPending();
        runTruce(safe);

        if (running) state = 'gesture';
        else if (truce) state = 'truce';
        else if (pending || typingHold) state = safe && !pending ? 'attend' : 'holdRequested';
        else state = busy ? 'busy' : 'fight';

        command.hold = state !== 'fight' && state !== 'busy';
        command.tempo = busy ? BUSY_TEMPO : 1;
        command.thinking = busy && !running && calm >= TIMING.thinkAfter;
        command.lookAtChat = !running && keys &&
            (typingHold || (typed - TIMING.typingCap) % TIMING.glanceEvery >= TIMING.glanceEvery - TIMING.glanceFor);
        command.truce = truce;
        command.newRound = round;
        command.waveRing = ring;
        round = false;
        ring = false;
        const fade = Math.max(0, 1 - (now - errorAt) / TIMING.flicker);
        command.gridFlicker = fade * fade;
        return command;
    }

    function snapshot() {
        return {
            state, busy, truce, time: now,
            pending, gesture: running,
            quiet: now - lastActivity,
            typed
        };
    }

    return { activity, typing, update, snapshot };
}

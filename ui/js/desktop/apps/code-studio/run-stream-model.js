/* One connection to the output of a run, as rules: which byte comes next, and what to do when the connection ends. The
   server keeps the last 2 MB of the output and counts every byte from the start on, so a page that was away goes on at the
   exact byte it has. Pure functions without DOM access; run-stream.js has the socket. Runs in the code-studio bundle
   (window.CodeStudioRunStreamModel) and under node (run-stream-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioRunStreamModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const DELAYS = [1000, 2000, 4000, 8000];
    const DELAY_MAX = 15000;
    const STEADY_MS = 5000;   // A connection that lasted this long was a good one: the next break starts from the beginning.
    const REFUSED_MAX = 3;    // After so many refusals without a reason it is the user who tries again.

    // phase: 'connecting', 'live', 'waiting' (for the next attempt), 'asking' (GET /runs has to say what is true), 'ended',
    //        'signed-out', 'refused' (reason: the words of the server) or 'gone' (the server does not know the run)
    // offset: of the next byte. skipped: bytes that nobody has any more, in all.
    function newStream(from = 0) { return { offset: from, skipped: 0, phase: 'connecting', attempt: 0, refused: 0, restarted: false, openedAt: 0, exited: false, reason: '' }; }

    function retry(stream) {
        const wait = stream.attempt < DELAYS.length ? DELAYS[stream.attempt] : DELAY_MAX;
        stream.attempt += 1;
        stream.phase = 'waiting';
        return { retryIn: wait };
    }

    function rest(stream, phase, answer) {
        stream.phase = phase;
        return answer;
    }

    // A frame of the server: the length of the bytes, or the message. => { gap } when output is missing before the next
    // byte, { run } or { exit } when the state of the run changed, else {}.
    function onFrame(stream, frame, now = Date.now()) {
        if (typeof frame === 'number') {
            stream.offset += frame;
            return {};
        }
        const type = frame && frame.type;
        if (type === 'hello' || type === 'gap') {
            const skipped = Math.max(0, Number(frame.skipped) || 0);
            if (Number.isFinite(frame.offset)) stream.offset = frame.offset;
            stream.skipped += skipped;
            if (type === 'hello') Object.assign(stream, { phase: 'live', openedAt: now, refused: 0 });
            return { ...(skipped ? { gap: skipped } : {}), ...(frame.run ? { run: frame.run } : {}) };
        }
        if (type === 'run' && frame.run) return { run: frame.run };
        if (type === 'exit') {
            stream.exited = true;
            const { state, exit_code = null, reason = '', reason_code = '', left = null, ended_at = null } = frame;
            return { exit: { state, exit_code, reason, reason_code, left, ended_at, stopping: false } };
        }
        return {};
    }

    // The connection ended. => what to do:
    //   { done }            the run is over, and the page has all of it
    //   { login }           nobody is signed in: the user signs in, then the window connects again
    //   { refused }         a setting does not allow it: nothing changes that before the setting does
    //   { retryIn }         connect again after so many milliseconds
    //   { reconcile }       only GET /runs knows; onAnswer() goes on from there
    function onClose(stream, code, reason, now = Date.now()) {
        const wasLive = stream.phase === 'live';
        if (stream.exited) return rest(stream, 'ended', { done: true });
        if (wasLive && now - stream.openedAt >= STEADY_MS) Object.assign(stream, { attempt: 0, restarted: false });
        if (code === 4401) return rest(stream, 'signed-out', { login: true });
        if (code === 4403) {
            stream.reason = String(reason || '');
            return rest(stream, 'refused', { refused: stream.reason });
        }
        // The settings were changed. The new ones allow it, or they refuse the next attempt with a reason.
        if (code === 1012 && !stream.restarted) {
            stream.restarted = true;
            stream.phase = 'waiting';
            return { retryIn: 0 };
        }
        if (wasLive && code !== 1012 && code !== 1000 && code !== 1008 && code !== 1011) return retry(stream);
        return rest(stream, 'asking', { reconcile: true });
    }

    // What GET /runs said after { reconcile }: 'active', 'ended', 'gone' or, when it did not answer, 'offline'. An ended run
    // is fetched once more, because its last output is still missing here.
    function onAnswer(stream, answer) {
        if (answer === 'gone') return rest(stream, 'gone', { done: true });
        if (answer === 'offline') return retry(stream);
        stream.refused += 1;
        if (stream.refused >= REFUSED_MAX) return rest(stream, 'refused', { refused: '' });
        return retry(stream);
    }

    // The user, a new login or a returning network wants it to be tried now.
    function again(stream) { Object.assign(stream, { phase: 'connecting', attempt: 0, refused: 0, restarted: false, reason: '' }); }

    const isOver = stream => ['ended', 'gone'].includes(stream.phase);
    const waitsForUser = stream => ['signed-out', 'refused'].includes(stream.phase);

    return { newStream, onFrame, onClose, onAnswer, again, isOver, waitsForUser };
});

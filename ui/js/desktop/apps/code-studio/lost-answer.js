/* A request whose answer never came. The server may have carried it out all the same, so "it did not work" would be a guess: who
   sent it looks first at what the server has now.
     isLost(err)                 nobody knows whether it was carried out: the connection broke off, something between here and
                                 AuraGo has given up waiting, or the answer was cut off. False for every refusal
     requestId(bytes)            the name of one start, from 16 random bytes. A server that knows it gives the same run for it
                                 when the browser or the user sends the start again
     ownStart(runs, sent)        the runs of the list that this start has made: { run, twins }, or null. sent: { request, known,
                                 kind, entry, command, cwd, sentAt }, known: a Set of the ids that were there before, sentAt: the
                                 time of the server. twins: started by the same request, because the browser has sent it twice
   Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioLostAnswer) and under node. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioLostAnswer = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const GAVE_UP = [408, 502, 504];                      // a proxy, without a word of AuraGo
    const UNKNOWN = ['workspace_timeout', 'answer_unreadable'];
    const CLOCK_MS = 3000;                                // so much can lie between the clocks of the page and the server

    function isLost(err) {
        if (!err || err.name === 'AbortError') return false;
        return err.code ? UNKNOWN.includes(err.code) : !err.status || GAVE_UP.includes(err.status);
    }

    function requestId(bytes) { return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''); }

    const isActive = run => ['starting', 'running'].includes(run.state);

    function ownStart(runs, { request, known, kind, entry = '', command = '', cwd = '', sentAt }) {
        const sameStart = run => run.kind === kind && String(run.entry || '') === String(entry || '') && (!command || !run.command || run.command === command) && (!cwd || !run.cwd || run.cwd === cwd);
        const mine = runs.filter(run => !known.has(run.id) && (run.request ? run.request === request : sameStart(run) && !(Date.parse(run.started_at) < sentAt - CLOCK_MS)));
        if (!mine.length) return null;
        // The first one that lives has taken the port. Any other could only fail because of it.
        const [run, ...twins] = mine.sort((a, b) => isActive(b) - isActive(a) || Date.parse(a.started_at) - Date.parse(b.started_at));
        return { run, twins };
    }

    return { isLost, requestId, ownStart };
});

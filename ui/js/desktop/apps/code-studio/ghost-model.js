// Suggestions while typing: what is asked, what is remembered, how one is typed through or taken in parts, and when it stays
// quiet. Pure functions, see ghost-model.test.cjs. doc is a document of CodeMirror (Text).
//
//   buildRequest({ path, language, doc, pos, tabs, ai })   the body for /ai/complete. tabs: [{ path, language, doc, pos, usedAt }],
//                                          the other open files that a model may see. ai: CodeStudioAIModel
//   createCache(size)                      { find(path, before, after) -> text | '' | null, put(path, before, after, text) }
//   follow(ghost, change)                  the rest of a suggestion after somebody has typed, or null
//   placesOf(ghost)                        [{ at, text }]: where its parts stand, around brackets that the editor has closed itself
//   changesFor(ghost, length)              { changes, caret } that take all of it, or the first characters of it
//   nextWord(text)                         how many characters one word further is
//   readAnswer(text, hasHidden)            the suggestion in an answer, or ''. hasHidden: has() of CodeStudioHiddenSigns
//   fitsLine(text, rest)                   what of a suggestion can be shown in front of the rest of a line
//   quiet(facts)                           why nothing is asked, or ''
//   createPacer()                          when the next question may go out, and how long it is quiet after trouble
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioGhostModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const PAUSE_MS = 350;
    const SLOW_PAUSE_MS = 800;
    const PER_MINUTE = 30;
    const FAILS = 3;                    // so many in a row make a rest
    const REST_MS = 60000;
    const MOST_REST_MS = 600000;
    const KNOWN_BEFORE = 1500;          // characters that tell a place in a file from another one
    const KNOWN_AFTER = 500;

    /* ---- The question ---- */

    function buildRequest({ path, language, doc, pos, tabs = [], ai }) {
        const { LIMITS, SPARE } = ai;
        const [before, after] = [LIMITS.prefix + SPARE, LIMITS.suffix + SPARE];
        return {
            path, language: language || '', prefix: ai.clipBefore(doc.sliceString(Math.max(0, pos - 2 * before), pos), before),
            suffix: ai.clipAfter(doc.sliceString(pos, Math.min(doc.length, pos + 2 * after)), after), related: relatedFiles(tabs, language, ai)
        };
    }

    // Files of the same language first, then those that were used last.
    function relatedFiles(tabs, language, ai) {
        const near = tab => (tab.language === language ? 0 : 1);
        return tabs.filter(tab => tab.doc && tab.doc.length).sort((a, b) => near(a) - near(b) || (b.usedAt || 0) - (a.usedAt || 0))
            .map(tab => ({ path: tab.path, text: excerptAround(tab.doc, tab.pos || 0, ai.LIMITS.excerpt, ai) })).filter(item => item.text.trim()).slice(0, ai.LIMITS.related);
    }

    // Whole lines around a place, two thirds of them before it. What is not used on one side goes to the other.
    function excerptAround(doc, pos, max, ai) {
        const { from } = doc.lineAt(Math.min(Math.max(0, pos), doc.length));
        const sliceAfter = room => ai.clipAfter(doc.sliceString(from, Math.min(doc.length, from + 2 * room)), room);
        const least = ai.countCharacters(sliceAfter(Math.ceil(max / 3)));
        const before = ai.clipBefore(doc.sliceString(Math.max(0, from - 2 * max), from), max - least);
        return before + sliceAfter(max - ai.countCharacters(before));
    }

    /* ---- What is known already ---- */

    // An answer also fits when somebody has typed the start of it in the meantime. '' says that there was nothing to suggest.
    function createCache(size = 50) {
        const known = []; // the newest last
        const cut = (before, after) => [before.slice(-KNOWN_BEFORE), after.slice(0, KNOWN_AFTER)];
        return {
            find(path, before, after) {
                const [head, tail] = cut(before, after);
                for (let index = known.length - 1; index >= 0; index -= 1) {
                    const entry = known[index];
                    if (entry.path !== path || entry.after !== tail) continue;
                    if (entry.before === head) return entry.text;
                    const typed = typedOf(entry, head);
                    if (typed) return entry.text.slice(typed);
                }
                return null;
            },
            put(path, before, after, text) {
                const [head, tail] = cut(before, after);
                const at = known.findIndex(entry => entry.path === path && entry.before === head && entry.after === tail);
                if (at >= 0) known.splice(at, 1);
                known.push({ path, before: head, after: tail, text });
                if (known.length > size) known.shift();
            }
        };
    }

    // How many characters of the text stand at the end of head by now. 0 when head is another place.
    function typedOf({ before, text }, head) {
        const whole = before + text;
        for (let typed = 1; typed < text.length; typed += 1) {
            if (whole[before.length + typed - 1] === head[head.length - 1] && whole.slice(0, before.length + typed).slice(-KNOWN_BEFORE) === head) return typed;
        }
        return 0;
    }

    /* ---- Typing it, taking it ---- */

    // A suggestion: { pos, text, closed }. closed: brackets and quotes behind the caret that the editor has set by itself while the
    // text was typed through.

    // change: { pos, before, after }: the caret now, what stands between the place of the suggestion and the caret, and what has come
    // to stand behind the caret since the suggestion was made.
    function follow(ghost, { pos, before, after }) {
        if (!before || !ghost.text.startsWith(before)) return null;
        const text = ghost.text.slice(before.length);
        // A bracket that the text does not close stays behind it. With more than one line that place is not in its last one.
        if (!text || (after && text.includes('\n') && closerAt(text, after) < 0)) return null;
        return { ...ghost, pos, text, closed: after };
    }

    const OPENERS = { ')': '(', ']': '[', '}': '{', '>': '<' };

    // Where the text itself closes what is open: the place of `closed` in it, or -1.
    function closerAt(text, closed) {
        const sign = closed[0];
        const opener = OPENERS[sign];
        let depth = 0;
        for (let at = 0; at < text.length; at += 1) {
            if (opener && text[at] === opener) depth += 1;
            else if (text[at] === sign && depth) depth -= 1;
            else if (text[at] === sign) return text.startsWith(closed, at) ? at : -1;
        }
        return -1;
    }

    function placesOf({ pos, text, closed = '' }) {
        const at = closed ? closerAt(text, closed) : -1;
        if (at < 0) return [{ at: pos, text }];
        return [{ at: pos, text: text.slice(0, at) }, { at: pos + closed.length, text: text.slice(at + closed.length) }].filter(part => part.text);
    }

    // length: only so many characters of it. The brackets that are there already are stepped over.
    function changesFor(ghost, length = ghost.text.length) {
        const { pos, text, closed = '' } = ghost;
        const taken = text.slice(0, length);
        const at = closed ? closerAt(text, closed) : -1;
        if (at < 0 || length <= at) return { changes: [{ from: pos, insert: taken }], caret: pos + taken.length };
        const behind = at + closed.length;
        const [first, second] = [text.slice(0, at), text.slice(behind, Math.max(length, behind))];
        const changes = [{ from: pos, insert: first }, { from: pos + closed.length, insert: second }].filter(change => change.insert);
        return { changes, caret: pos + closed.length + first.length + second.length };
    }

    // The blanks in front and a word, or a run of signs. A line break takes the indentation of the next line along.
    function nextWord(text) {
        const [found] = /^(?:\r?\n[ \t]*|[ \t]*(?:[\p{L}\p{N}\p{M}_$]+|[^\s\p{L}\p{N}\p{M}_$]+|))/u.exec(text);
        return found.length || Math.min(1, text.length);
    }

    // A suggestion is taken with one key, so one with signs that nobody sees is none, not even its first word. What a model writes can
    // be steered by a file that goes along.
    function readAnswer(text, hasHidden) {
        return hasHidden(text) ? '' : fitsLine(text, '');
    }

    // More than one line only goes where the line ends.
    function fitsLine(text, rest) {
        const value = String(text || '').replace(/\r\n?/g, '\n');
        const shown = rest.trim() ? value.split('\n', 1)[0] : value;
        return shown.trim() ? shown.trimEnd() : '';
    }

    /* ---- When it is quiet ---- */

    // The first that is true. asked: somebody wants one now, whatever the switch says.
    function quiet({ on, asked, writable, editor, secret, ignored, focus, composing, completion, snippet, carets, empty, folded, typed, before, after, rejected }) {
        if (!editor) return 'editor';
        if (!writable) return 'read-only';
        if (secret) return 'secret';
        if (ignored) return 'ignored';
        if (!on && !asked) return 'off';
        if (!focus) return 'focus';
        if (composing) return 'composing';
        if (carets > 1 || !empty) return 'selection';
        if (completion) return 'completion';
        if (snippet) return 'snippet';
        if (folded) return 'folded'; // Nobody would see where the text goes.
        if (asked) return '';
        if (!typed) return 'not-typed';
        if (rejected) return 'rejected';
        return /[\p{L}\p{N}_$]$/u.test(before) && /^[\p{L}\p{N}_$]/u.test(after) ? 'word' : '';
    }

    // What the last answers mean for the next question. Times in milliseconds.
    //   delay()                    the pause after a key
    //   wait(now, asked)           how long no question may go out: 0, a time, or Infinity until resume()
    //   sent(now)                  one goes out
    //   result(kind, now, until)   'ok' | 'slow' | 'limited' | 'hard' | 'failed'; until: for 'limited'
    //   resume(), changed()        somebody wants to try again; there is another model
    //   pausedUntil, count, slow   0 | time | Infinity; the questions of this window; the model thinks before it answers
    function createPacer() {
        const fresh = { pausedUntil: 0, cause: '', fails: 0, rest: REST_MS };
        let sent = [];
        const pacer = {
            ...fresh, slow: false, count: 0,
            delay: () => (pacer.slow ? SLOW_PAUSE_MS : PAUSE_MS),
            wait(now, asked = false) {
                if (pacer.pausedUntil && pacer.pausedUntil <= now) pacer.pausedUntil = 0;
                // Who asks for one by hand does not wait for a rest that was only meant to keep it quiet.
                if (pacer.pausedUntil && !(asked && pacer.cause !== 'limited')) return pacer.pausedUntil - now;
                sent = sent.filter(time => now - time < 60000);
                return sent.length < PER_MINUTE ? 0 : 60000 - (now - sent[0]);
            },
            sent(now) {
                sent.push(now);
                pacer.count += 1;
            },
            result(kind, now, until = 0) {
                if (kind === 'ok' || kind === 'slow') {
                    pacer.slow = kind === 'slow';
                    pacer.resume();
                    return;
                }
                if (kind === 'failed') pacer.fails += 1;
                if (kind === 'failed' && pacer.fails < FAILS) return;
                pacer.cause = kind;
                if (kind === 'hard') pacer.pausedUntil = Infinity;
                else if (kind === 'limited') pacer.pausedUntil = until > now ? until : now + REST_MS;
                else {
                    pacer.pausedUntil = now + pacer.rest;
                    pacer.rest = Math.min(MOST_REST_MS, pacer.rest * 2);
                    pacer.fails = FAILS - 1; // After the rest one more is enough.
                }
            },
            resume: () => Object.assign(pacer, fresh),
            changed() {
                pacer.slow = false;
                if (pacer.cause === 'hard') pacer.resume();
            }
        };
        return pacer;
    }

    return { buildRequest, createCache, follow, placesOf, changesFor, nextWord, readAnswer, fitsLine, quiet, createPacer };
});

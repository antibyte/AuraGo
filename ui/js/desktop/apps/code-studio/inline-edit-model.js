// Ctrl+I: what goes along with an instruction, what a proposal changes, and which state the card is in. Pure functions, see
// inline-edit-model.test.cjs. doc is a document of CodeMirror (Text), lines count from one, hunks from zero.
//
//   wholeLines(doc, from, to)        { from, to, first, last } in whole lines, without the line break at the end
//   functionAround(symbols, line)    the innermost function of symbolsOfTab() that the line lies in, or null
//   editContext(doc, from, to, ai)   { before, after }: the lines around, as much as the server uses. ai: CodeStudioAIModel
//   cleanAnswer(text, keepReturns)   the text of a model with the line ends of the editor
//   newEdit(), step(edit, event)     the states of the card, see below
//   nextAsk(edit, text, again)       { base, first } of the next request
//   numbersOf(hunks, original)       { plus, minus } for the card
//   placeOf(doc, from, to)           { from, text, before, after }: these lines and their neighbours
//   findPlace(doc, place)            where the same lines begin in a document that was opened later, or -1
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioInlineEditModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    // A selection that ends at the start of a line does not mean that line.
    function wholeLines(doc, from, to = from) {
        const [start, end] = [Math.max(0, Math.min(from, to)), Math.min(doc.length, Math.max(from, to))];
        const first = doc.lineAt(start);
        let last = doc.lineAt(end);
        if (last.number > first.number && end === last.from) last = doc.line(last.number - 1);
        return { from: first.from, to: last.to, first: first.number, last: last.number };
    }

    function functionAround(symbols, line) {
        const around = (symbols || []).filter(symbol => symbol.kind === 'function' && symbol.line <= line && symbol.endLine >= line);
        return around.length ? around.reduce((best, symbol) => (symbol.line >= best.line && symbol.endLine <= best.endLine ? symbol : best)) : null;
    }

    // The server cuts what surrounds the lines itself. It gets a little more, so that it knows that the file goes on there.
    function editContext(doc, from, to, ai) {
        const most = ai.LIMITS.around + ai.SPARE;
        return {
            before: ai.clipBefore(doc.sliceString(Math.max(0, from - 2 * most), from), most),
            after: ai.clipAfter(doc.sliceString(to, Math.min(doc.length, to + 2 * most)), most)
        };
    }

    // keepReturns: the file mixes its line ends, and the editor has the "\r" in its text.
    function cleanAnswer(text, keepReturns = false) {
        const value = String(text === undefined || text === null ? '' : text);
        return keepReturns ? value : value.replace(/\r\n?/g, '\n');
    }

    /* ---- The states ----

       phase      'input'    waits for an instruction
                  'waiting'  asked: { instruction, base, first } is on its way
                  'result'   attempts[at] is shown
                  'stale'    the lines are not those any more that were asked about; the attempts are of the old ones
       attempts   [{ instruction, base, first, replacement, note }]. base is the text that was sent, first says that it is the one
                  of the file and not an earlier attempt
       trouble    null, { kind: 'unchanged', note } or { kind: 'error', error }: what came of the last request
       original   the text of the lines as they were when they were asked about first */

    function newEdit() {
        return { phase: 'input', attempts: [], at: -1, asked: null, trouble: null, original: null };
    }

    const shownAttempt = edit => edit.attempts[edit.at] || null;
    const settled = edit => ({ ...edit, phase: edit.attempts.length ? 'result' : 'input', asked: null });

    // What makes no sense in a state changes nothing: the same object comes back.
    //   { type: 'ask', instruction, base, first, original }
    //   { type: 'answer', replacement, note }, { type: 'fail', error }, { type: 'stop' }
    //   { type: 'show', step }          another attempt
    //   { type: 'text', text }          the lines of the range read like this now
    function step(edit, event) {
        const waiting = edit.phase === 'waiting';
        if (event.type === 'ask') {
            if (waiting) return edit;
            const kept = edit.phase === 'stale' ? { attempts: [], at: -1 } : {};
            const original = edit.phase === 'result' ? edit.original : event.original;
            return { ...edit, ...kept, phase: 'waiting', trouble: null, original, asked: { instruction: event.instruction, base: event.first ? original : event.base, first: !!event.first } };
        }
        if (event.type === 'answer' && waiting) {
            const { replacement, note = '' } = event;
            if (replacement === edit.asked.base || replacement === edit.original) return { ...settled(edit), trouble: { kind: 'unchanged', note } };
            const attempts = [...edit.attempts, { ...edit.asked, replacement, note }];
            return { ...edit, phase: 'result', attempts, at: attempts.length - 1, asked: null, trouble: null };
        }
        if (event.type === 'fail' && waiting) return { ...settled(edit), trouble: { kind: 'error', error: event.error } };
        if (event.type === 'stop' && waiting) return settled(edit);
        if (event.type === 'show' && edit.phase === 'result') {
            const at = Math.min(edit.attempts.length - 1, Math.max(0, edit.at + event.step));
            return at === edit.at ? edit : { ...edit, at, trouble: null };
        }
        if (event.type === 'text') return afterEdit(edit, event.text);
        return edit;
    }

    function afterEdit(edit, text) {
        const same = text === edit.original;
        if (edit.phase === 'input') return edit.trouble && edit.trouble.kind === 'unchanged' && !same ? { ...edit, trouble: null } : edit;
        // Undo has brought the lines back that the attempts are for.
        if (edit.phase === 'stale') return same && edit.attempts.length ? { ...edit, phase: 'result' } : edit;
        return same ? edit : { ...edit, phase: 'stale', asked: null, trouble: null };
    }

    // Enter goes on from what is shown: a wish such as "shorter" is about the proposal. again: the button for another attempt. It
    // repeats the question of the attempt that is shown, or asks the new text about the lines of the file.
    function nextAsk(edit, text, again = false) {
        const attempt = edit.phase === 'result' ? shownAttempt(edit) : null;
        if (!attempt) return { base: null, first: true };
        if (!again) return { base: attempt.replacement, first: false };
        return text === attempt.instruction && !attempt.first ? { base: attempt.base, first: false } : { base: null, first: true };
    }

    // hunks: [{ a0, a1, b0, b1 }]. An empty line that gets text has not lost anything.
    function numbersOf(hunks, original) {
        const plus = hunks.reduce((sum, hunk) => sum + hunk.b1 - hunk.b0, 0);
        return { plus, minus: original.trim() || !plus ? hunks.reduce((sum, hunk) => sum + hunk.a1 - hunk.a0, 0) : 0 };
    }

    // before and after are null at the ends of the file.
    function placeOf(doc, from, to) {
        const [first, last] = [doc.lineAt(from).number, doc.lineAt(to).number];
        const textOf = line => (line >= 1 && line <= doc.lines ? doc.line(line).text : null);
        return { from, text: doc.sliceString(from, to), before: textOf(first - 1), after: textOf(last + 1) };
    }

    // The same lines between the same neighbours: where they were, else in the only place. Without the neighbours only lines that
    // stand there once, and an empty line is nothing to look for.
    function findPlace(doc, { from, text, before, after }) {
        const whole = doc.toString();
        if (!text && before === null && after === null) return whole ? -1 : 0;
        const places = (head, tail) => {
            const [wanted, found] = [head + text + tail, []];
            for (let at = whole.indexOf(wanted); at >= 0; at = whole.indexOf(wanted, at + 1)) {
                const [start, end] = [at + head.length, at + head.length + text.length];
                if ((!start || whole[start - 1] === '\n') && (end === whole.length || whole[end] === '\n')) found.push(start);
            }
            return found;
        };
        const between = places(before === null ? '' : before + '\n', after === null ? '' : '\n' + after)
            .filter(at => (before !== null || at === 0) && (after !== null || at + text.length === whole.length));
        if (between.includes(from)) return from;
        const found = between.length || !text.trim() ? between : places('', '');
        return found.length === 1 ? found[0] : -1;
    }

    return { wholeLines, functionAround, editContext, cleanAnswer, newEdit, step, shownAttempt, nextAsk, numbersOf, placeOf, findPlace };
});

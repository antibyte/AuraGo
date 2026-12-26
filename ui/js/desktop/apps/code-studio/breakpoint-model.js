/* Breakpoints and the lines of code they belong to. A breakpoint is { id, line, text, enabled, condition, hit, log, once }, see
   debug-store-model.js. A text is { lines, textOf(line) }, lines from 1. Labels are { key, text, vars } for runText().
     lineText(raw)                       what is remembered of a line: without its indentation, at most 120 characters
     reanchor(items, text, taken) -> Map     { line, found } by id, for a text that nobody has watched changing. The same place,
                                         else the nearest line with the same text within 50 lines, else the number stays.
                                         Several that were moved by the same number of lines stay together. taken: lines that
                                         others have already
     claimLines(wanted, { ranges, textOf, taken }) -> Map     line by id. wanted: [{ id, text, was }] that a change has parted
                                         from their text. Who finds it in the lines that the same change has written goes there
     freeLine(line, lines, taken)        this line or the nearest one that nobody has
     isSameLine(before, after)           is this the same line, only edited?
     followed(items, about) -> items     as the marks of an editor say it; the same array when nothing is different
     moveFiles(files, moved) -> files    moved(path) says the new path
     takeFiles(files, isGone) -> { files, taken }
     listed(files) -> [{ path, name, folder, item }]          as a list shows them. folder only where two files have one name
     formOf(item)                        'log', 'condition', 'count' or 'plain': the form of the sign
     standingOf(item, about) -> { look, reason, detail, line }     what is true of it now
     countProblem(text), logProblem(text, adapter) -> label or null     said before it is sent: debugpy takes everything, and
                                         then never stops
     exceptionWords(choices, chosen)     labels for the row "Stop at errors"
   Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioBreakpointModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const LINE_TEXT = 120;
    const NEAR = 50;

    const label = (name, text, vars) => ({ key: 'codeStudio.' + name, text, vars });
    const lineText = raw => String(raw).trim().slice(0, LINE_TEXT);

    /* ---- Finding the line again ---- */

    // 0, 1, -1, 2, -2 …
    const STEPS = Array.from({ length: 2 * NEAR + 1 }, (_, i) => (i % 2 ? (i + 1) / 2 : -i / 2 || 0));

    function reanchor(items, { lines, textOf }, others = []) {
        const seen = new Map();
        const textAt = line => {
            if (line < 1 || line > lines) return null;
            if (!seen.has(line)) seen.set(line, lineText(textOf(line)));
            return seen.get(line);
        };
        const places = new Map();
        const taken = new Set(others);
        const put = (item, line, found) => { places.set(item.id, { line, found }); taken.add(line); };
        const fits = (item, step) => !taken.has(item.line + step) && textAt(item.line + step) === item.text;
        // An empty line says nothing about where it was.
        let left = items.filter(item => !!item.text);
        while (left.length) {
            const best = STEPS.reduce((most, step) => {
                const count = left.filter(item => fits(item, step)).length;
                return count > most.count ? { step, count } : most;
            }, { step: 0, count: 0 });
            if (!best.count) break;
            left = left.filter(item => {
                if (!fits(item, best.step)) return true;
                put(item, item.line + best.step, true);
                return false;
            });
        }
        items.filter(item => !places.has(item.id)).forEach(item => put(item, freeLine(item.line, lines, taken), !item.text));
        return places;
    }

    // Two on one line would be one, so the second takes the next free one. A number behind the end of the text stays as it is.
    function freeLine(line, lines, taken) {
        for (let step = 0; step <= lines + line; step += 1) {
            if (!taken.has(line + step) && (line + step <= lines || line > lines)) return line + step;
            if (line - step >= 1 && !taken.has(line - step)) return line - step;
        }
        return lines + taken.size + line;
    }

    // More than half of the longer one is left at the two ends.
    function isSameLine(before, after) {
        const most = Math.min(before.length, after.length);
        let head = 0, tail = 0;
        while (head < most && before[head] === after[head]) head += 1;
        while (tail < most - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
        return before === after || 2 * (head + tail) > Math.max(before.length, after.length);
    }

    // ranges: [first, last] of what the change has written, in lines of the text after it. was: where the line would be there.
    function claimLines(wanted, { ranges, textOf, taken }) {
        const places = new Map();
        const free = new Map(wanted.filter(({ text }) => text).map(({ text }) => [text, new Set()]));
        if (!free.size) return places;
        ranges.forEach(([first, last]) => {
            for (let line = first; line <= last; line += 1) {
                const text = lineText(textOf(line));
                if (free.has(text) && !taken.has(line)) free.get(text).add(line);
            }
        });
        wanted.filter(({ text }) => text && free.get(text).size).forEach(({ id, text, was }) => {
            const line = [...free.get(text)].reduce((best, other) => (Math.abs(other - was) < Math.abs(best - was) ? other : best));
            free.get(text).delete(line);
            places.set(id, line);
        });
        return places;
    }

    // about: { marks, gone, astray, known, textOf }. marks: [{ id, line }] of the editor. gone: ids whose line was deleted.
    // astray: id -> the text of the line it stands on for want of its own; until that line is edited it keeps the text it is
    // looking for. known(id): one that an undo has brought back.
    function followed(items, { marks, gone, astray, known, textOf }) {
        const places = new Map(marks.map(mark => [mark.id, mark.line]));
        const at = item => {
            const line = places.get(item.id);
            const now = lineText(textOf(line));
            const text = astray.get(item.id) === now ? item.text : now;
            return line === item.line && text === item.text ? item : { ...item, line, text };
        };
        const own = new Set(items.map(item => item.id));
        const kept = items.filter(item => places.has(item.id) || !gone.has(item.id)).map(item => (places.has(item.id) ? at(item) : item));
        const back = marks.filter(mark => !own.has(mark.id)).map(mark => known(mark.id)).filter(Boolean).map(at);
        // Where two lines have become one, the first breakpoint counts. The mark of the other one waits for an undo.
        const lines = new Set();
        const next = [...kept, ...back].filter(item => !lines.has(item.line) && !!lines.add(item.line));
        if (next.length === items.length && next.every((item, i) => item === items[i])) return items;
        return next.sort((a, b) => a.line - b.line);
    }

    /* ---- Files ---- */

    // Where a file has taken the place of another one, its own breakpoints count.
    function moveFiles(files, moved) {
        const all = Object.entries(files).map(([path, items]) => ({ path, to: moved(path), items }));
        const taken = new Set(all.filter(({ path, to }) => to !== path).map(({ to }) => to));
        return Object.fromEntries(all.filter(({ path, to }) => to !== path || !taken.has(path)).map(({ to, items }) => [to, items]));
    }

    function takeFiles(files, isGone) {
        const part = gone => Object.fromEntries(Object.entries(files).filter(([path]) => isGone(path) === gone));
        return { files: part(false), taken: part(true) };
    }

    function listed(files) {
        const own = Object.keys(files).map(path => { const at = path.lastIndexOf('/'); return { path, folder: path.slice(0, at), name: path.slice(at + 1) }; });
        const count = new Map();
        own.forEach(({ name }) => count.set(name, (count.get(name) || 0) + 1));
        return own.sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
            .flatMap(({ path, name, folder }) => files[path].map(item => ({ path, name, folder: count.get(name) > 1 ? folder : '', item })));
    }

    /* ---- What it is and how it stands ---- */

    function formOf({ condition, hit, log }) { return log ? 'log' : condition ? 'condition' : hit ? 'count' : 'plain'; }

    const REASONS = {
        off: label('breakpointIsOff', 'Switched off.'),
        muted: label('breakpointsAreOff', 'All breakpoints are switched off.'),
        missing: label('breakpointFileMissing', 'The file is missing.'),
        beyond: label('breakpointLineMissing', 'The file has fewer lines now.'),
        language: label('breakpointOtherLanguage', 'It does not belong to the program that is running.'),
        changed: label('breakpointChanged', 'Changed since the start. Active after a restart.'),
        loading: label('breakpointNotLoaded', 'Not active yet: the file has not been loaded.'),
        noCode: label('breakpointNoCode', 'There is no code here that can be run.'),
        noFile: label('breakpointNotBuilt', 'The program that is running does not use this file.'),
        refused: label('breakpointRefused', 'The debugger does not stop here.'),
        badCondition: label('breakpointBadCondition', 'The debugger does not understand the condition.'),
        conditionFails: label('breakpointConditionFails', 'It does not stop: the condition cannot be evaluated.'),
        badCount: label('breakpointBadCount', 'The debugger does not understand the count.'),
        badLog: label('breakpointBadLog', 'The debugger does not understand the log text.'),
        noConditions: label('breakpointNoConditions', 'This debugger cannot check conditions, so it does not stop here.'),
        noCounts: label('breakpointNoCounts', 'This debugger cannot count, so it does not stop here.'),
        noLogs: label('breakpointNoLogs', 'This debugger cannot write log texts, so it leaves this one out.'),
        noFunctions: label('breakpointNoFunctions', 'This debugger cannot stop at the name of a function.')
    };

    // No recording has a breakpoint on a line without code: "could not find statement" and "could not find file" are the words
    // in the source of Delve. js-debug has one sentence for everything, "Unbound breakpoint", also for a condition that is no
    // code.
    function reasonOf(item, message) {
        if (/could not find (?:statement|line)/i.test(message)) return 'noCode';
        if (/could not find file/i.test(message)) return 'noFile';
        if (/hit condition/i.test(message)) return 'badCount';
        if (/log ?(?:point|message)/i.test(message)) return 'badLog';
        return item.condition && message ? 'badCondition' : 'refused';
    }

    function unableReason(item, can) {
        if (item.name && !can.functions) return 'noFunctions';
        if (item.condition && !can.conditions) return 'noConditions';
        return item.hit && !can.counts ? 'noCounts' : 'noLogs';
    }

    const RANK = ['active', 'waiting', 'not-loaded', 'inactive', 'unable'];

    // about: { muted, missing, beyond, programs }. programs are those that run now, each { fits, sent, mark, can }: does the
    // language fit, the line it was told (0 when that did not exist at its start), what markOf() in dap-breakpoints.js knows,
    // and canDo() of dap-adapters.js.
    // look: 'on', 'waiting' (nobody has answered yet), 'off', 'muted', 'missing', or 'idle': not active in the program that
    // runs. detail: the words of the debugger. line: where the debugger has put it, 0 for its own line.
    function standingOf(item, { muted = false, missing = false, beyond = false, programs = [] }) {
        const is = (look, reason = '', detail = '', line = 0) => ({ look, reason: reason ? REASONS[reason] : null, detail, line });
        if (missing || beyond) return is(item.enabled ? 'missing' : 'off', missing ? 'missing' : 'beyond');
        if (!item.enabled) return is('off', 'off');
        if (muted) return is('muted', 'muted');
        if (!programs.length) return is('on');
        const own = programs.filter(({ fits }) => fits).map(({ sent, mark, can }) => ({ sent, can, mark: mark || { state: sent ? 'waiting' : 'changed', line: 0, message: '' } }));
        if (!own.length) return is('idle', 'language');
        // One that stops in any of the programs is active.
        const rank = ({ mark }) => (RANK.indexOf(mark.state) + RANK.length + 1) % (RANK.length + 1);
        const { sent, mark, can } = own.reduce((best, other) => (rank(other) < rank(best) ? other : best));
        switch (mark.state) {
            case 'active': {
                const line = mark.line && mark.line !== sent ? mark.line : 0;
                return mark.fails ? is('idle', 'conditionFails', mark.message, line) : is('on', '', '', line);
            }
            case 'waiting': return is('waiting');
            case 'changed': return is('idle', 'changed');
            case 'not-loaded': return is('idle', 'loading', mark.message);
            case 'unable': return is('idle', unableReason(item, can));
            default: return is('idle', reasonOf(item, mark.message), mark.message);
        }
    }

    /* ---- What is typed ---- */

    // The forms that all three debuggers understand, see the recordings *-breakpoints.
    function countProblem(text) {
        const found = /^(>=|<=|==|>|<|%)?\s*(\d{1,9})$/.exec(text.trim());
        if (!found) return label('breakpointCountForm', 'That is not a count. Write 5, >8 or %4.');
        const least = { '>': 0, '>=': 0, '<': 2 }[found[1]] ?? 1;
        return Number(found[2]) < least ? label('breakpointCountNever', 'With this count it would never stop.') : null;
    }

    // js-debug writes a brace without a partner as it is, the other two do not understand it.
    function logProblem(text, adapter) {
        if (adapter === 'node') return null;
        let open = 0;
        for (const sign of text) {
            open += sign === '{' ? 1 : sign === '}' ? -1 : 0;
            if (open < 0) break;
        }
        if (open) return label('breakpointLogBraces', 'A curly bracket has no partner.');
        return /\{\s*\}/.test(text) ? label('breakpointLogEmpty', 'There is nothing between the curly brackets.') : null;
    }

    /* ---- Errors ---- */

    const EVERY = label('exceptionsEvery', 'All');
    const EXCEPTIONS = { raised: EVERY, all: EVERY, uncaught: label('exceptionsUnhandled', 'Unhandled'), userUnhandled: label('exceptionsLeaving', 'Those that leave your code') };

    // choices as in exceptionChoices() of dap-adapters.js, chosen as in the store. What stops at every error stops at the rest.
    function exceptionWords(choices, chosen) {
        const free = choices.filter(choice => !choice.fixed);
        const on = free.filter(({ filter, on: usual }) => (Array.isArray(chosen) ? chosen.includes(filter) : usual));
        if (free.length && !on.length) return [label('exceptionsNever', 'Never')];
        const every = on.filter(({ filter }) => EXCEPTIONS[filter] === EVERY).slice(0, 1);
        return (every.length ? every : on).map(({ filter, label: words }) => EXCEPTIONS[filter] || words);
    }

    return { REASONS, lineText, reanchor, freeLine, isSameLine, claimLines, followed, moveFiles, takeFiles, listed, formOf, standingOf, countProblem, logProblem, exceptionWords };
});

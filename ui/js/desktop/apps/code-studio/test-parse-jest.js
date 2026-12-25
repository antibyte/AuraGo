/* Reads the runs of vitest and jest: the format 'jest-json' of test-events.js, where the events are described. The helper 'js'
   writes the lines of 'lines'. When a version of the tool does not know its reporter, it hands over the report that both tools
   write with --json or --reporter=json, in parts:
     { type: 'report', name, message, assertionResults: [{ ancestorTitles, title, status, duration, location, failureMessages }] }
   There the values stand in the message only (failure.from is 'text'), and so they do for the comparisons of jest that do not
   hand them over.
     jestCompared(message) -> { expected, actual } or null, for the sentences of both tools */
(function (events) {
    'use strict';

    if (!events) return;

    const STATES = { passed: 'passed', failed: 'failed', pending: 'skipped', skipped: 'skipped', todo: 'skipped', disabled: 'skipped' };

    // Of vitest: "expected 5 to be 4 // Object.is equality". Only values that can hold no "to be" of their own.
    const VALUE = '(-?[\\d.]+(?:e[+-]?\\d+)?|\'(?:[^\'\\\\]|\\\\.)*\'|true|false|null|undefined|NaN)';
    const VITEST = new RegExp(`^expected ${VALUE} to (?:be|equal|deeply equal|strictly equal) ${VALUE}(?: //.*)?$`);

    // "Expected: 4" and "Received: 5", also "Expected substring:" and "Received string:". Behind "not" it is no comparison.
    function jestCompared(message) {
        const short = VITEST.exec(message);
        if (short) return { expected: short[2], actual: short[1] };
        const side = name => new RegExp(`^${name}(?: [a-z ]+)?: +(?!not )(.+)$`, 'm').exec(message);
        const [expected, actual] = [side('Expected'), side('Received')];
        if (expected && actual) return { expected: expected[1], actual: actual[1] };
        const lines = message.split('\n');
        const from = lines.findIndex((line, at) => /^- Expected {2}- \d+$/.test(line) && /^\+ Received {2}\+ \d+$/.test(lines[at + 1] || ''));
        if (from < 0) return null;
        const body = lines.slice(lines[from + 2] === '' ? from + 3 : from + 2);
        // Only a part is shown when the values are long.
        if (body.some(line => /^@@ /.test(line))) return null;
        const half = sign => body.filter(line => line[0] !== sign).map(line => line.slice(2)).join('\n').trimEnd();
        return { expected: half('+'), actual: half('-') };
    }

    // The line in "    at name (file:line:column)" or "    at file:line:column".
    function placeIn(stack, file) {
        for (const line of stack.split('\n')) {
            const head = /^\s*at /.exec(line);
            const place = head && /:(\d+):\d+\)?$/.exec(line);
            if (!place) continue;
            const name = line.slice(Math.max(head[0].length, line.lastIndexOf('(', place.index) + 1), place.index);
            if (name && (name === file || !file && !/node_modules|^node:/.test(name))) return Number(place[1]);
        }
        return 0;
    }

    function readReport(data, tell, context) {
        if (typeof data.name !== 'string' || !Array.isArray(data.assertionResults)) return false;
        const cwd = String(context.cwd || '').replaceAll('\\', '/').replace(/\/$/, '');
        const name = data.name.replaceAll('\\', '/');
        const file = cwd && name.startsWith(cwd + '/') ? name.slice(cwd.length + 1) : name;
        // The parts of a file come one after the other.
        if (!context.report || context.report.file !== file) context.report = { file, seen: new Map() };
        const { seen } = context.report;
        for (const { ancestorTitles, title, status, duration, location, failureMessages } of data.assertionResults.filter(Boolean)) {
            const path = Array.isArray(ancestorTitles) ? ancestorTitles : [];
            const key = JSON.stringify([path, title]);
            const n = (seen.get(key) || 0) + 1;
            seen.set(key, n);
            const text = String((failureMessages || [])[0] || '');
            const from = text.search(/\n[^\S\n]+at /);
            const message = (from < 0 ? text : text.slice(0, from)).replace(/^(?:Assertion)?Error: /, '').trim();
            const failure = { message, file, line: placeIn(text, data.name), stack: text, ...jestCompared(message), from: 'text' };
            tell({ type: 'end', name: title, path, file, line: location ? location.line : 0, n, state: STATES[status], ms: duration, failure });
        }
        if (!data.assertionResults.length && data.message) tell({ type: 'notice', code: 'collection_error', text: data.message, file });
        return true;
    }

    // jest has the two values themselves for some comparisons only.
    function withValues(tell) {
        return found => {
            const { failure } = found;
            const compared = failure && failure.expected === undefined && jestCompared(String(failure.message || ''));
            return tell(compared ? { ...found, failure: { ...failure, ...compared, from: 'text' } } : found);
        };
    }

    const lines = events.linesFormat(readReport);
    events.registerTestFormat('jest-json', (buffer, context) => {
        const format = lines(buffer, context);
        return { ...format, read: (tell, say) => format.read(withValues(tell), say) };
    });

    const api = { jestCompared };
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (typeof window !== 'undefined') window.CodeStudioTestJest = api;
})(typeof window !== 'undefined' ? window.CodeStudioTestEvents : require('./test-events.js'));

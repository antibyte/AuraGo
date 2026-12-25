/* The events of a test run, whatever the tool: the parsers make them, test-model.js reads them.
     createTestParser(format, context) -> { push(text), gap(), end(run) }, each gives { events, text }: text is the output
     without the lines that were events and without the colours for a terminal. context comes from testCommand().
       push(text)  takes pieces of any size and keeps back only what could be the beginning of an event
       gap()       a part of the output is missing: what was half read is dropped
       end(run)    the run is over. run: { state, exit_code }
     format: 'lines' (the helpers of test-helpers.js) or one of registerTestFormat().
     An event is one of
       { type: 'start', id, name, path: [], file, line }
       { type: 'end', id, name, path, file, line, state: 'passed' | 'failed' | 'skipped', ms, cached, reason, failure }
       { type: 'output', id, text }
       { type: 'notice', code: 'build_failed' | 'collection_error' | 'run_error' | 'tool_missing' | 'no_tests' | 'incomplete',
         text, file, line, tool, place }
       { type: 'sum', failed }   so many failures the tool counts itself. Each command of a run can say it, and all of them count
     failure: { message, file, line, expected, actual, labels, from: 'runner' | 'text', stack, also }; file is as the tool names
     it, and workspaceFile(file, context) finds it. ms is null when the tool does not say. A test that has begun and has no end
     when the run is over has no result, whatever the exit code is.
     A test also has
       place   what its name belongs to: the file, for Go the folder of the package, for Rust the first file of the crate
       n       2, 3 ... for another test of the same name in the same place
       groups  how many names at the beginning of path are groups; the others are tests around this one. Missing: all
       group   true: a group that failed by itself, for example in a hook. It is no test
     and testId(place, path, name, n) is its id, the same in every run and in test-scan.js. A test that ends twice has run
     twice, and test-model.js keeps the failure: go test -count=3 does so, and the tests of package a and a_test share their
     names. A parser that only knows more about the same end, or knows better, says so with again: true. failure is null when only a test below this one failed. labels are ids for words: 'expected' and 'actual',
     or 'left' and 'right', where actual is the left one. also: [{ message, file, line }], what else failed in this test.
     nameParts(template) -> the parts of the name of a table test, "adds %i to $name", between which its values stand; one part
     when it has none. fitsParts(parts, name) says whether a name can be made from them
     createTestFeed(parser, onResult, { budget, now, schedule }) -> { push, gap, end, waiting() }: the same for a whole run.
     It reads for about budget ms (6) in each picture of the page, so that typing stays quick when a long output arrives.
     waiting() is the length of the text that is still to be read, 0 for none. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestEvents = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const SIGN = '\x1e';             // Record separator. No editor and no tool writes it by itself.
    const MAX_LINE = 1024 * 1024;    // A longer line is no event.
    const MAX_CONTROL = 4096;
    const PIECE = 4 * 1024;
    const NOT_STARTED = [126, 127];    // what a shell ends with then
    const NOTICES = ['build_failed', 'collection_error', 'run_error', 'tool_missing', 'no_tests', 'incomplete'];
    const formats = new Map();

    function registerTestFormat(format, create) { formats.set(format, create); }

    function testId(place, path, name, n) { return JSON.stringify([place, ...path, name]) + (n > 1 ? '#' + n : ''); }

    const PLACEHOLDER = /(%%|%[a-zA-Z#$]|\$\{[^}]*\}|\$[\w.#]+)/;

    function nameParts(template) {
        const parts = [''];
        template.split(PLACEHOLDER).forEach((part, at) => {
            if (at % 2 && part !== '%%') parts.push('');
            else parts[parts.length - 1] += at % 2 ? '%' : part;
        });
        return parts;
    }

    // Each part is looked for behind the one before it. That is enough, and an expression would try every way to share the name
    // among the values.
    function fitsParts(parts, name) {
        const [first] = parts;
        const last = parts[parts.length - 1];
        if (parts.length === 1) return name === first;
        const end = name.length - last.length;
        if (end < first.length || !name.startsWith(first) || !name.endsWith(last)) return false;
        let from = first.length;
        return parts.slice(1, -1).every(part => {
            const at = name.indexOf(part, from);
            from = at + part.length;
            return at >= 0 && from <= end;
        });
    }

    /* ---- Files ---- */

    // 'a/./b/../c' as 'a/c', null when it leads out of the folder it begins in.
    function cleanPath(path) {
        const parts = [];
        for (const part of path.split('/')) {
            if (part === '..') {
                if (!parts.length) return null;
                parts.pop();
            } else if (part && part !== '.') {
                parts.push(part);
            }
        }
        return parts.join('/');
    }

    // The path in the workspace of a file that a tool has named, '' when it lies outside. context.dir is the folder of the
    // project, context.cwd the same folder on the computer the tests ran on.
    function workspaceFile(file, context = {}) {
        if (!file) return '';
        const dir = context.dir || '';
        const name = file.replaceAll('\\', '/');
        if (!/^(?:\/|[A-Za-z]:\/)/.test(name)) return cleanPath(dir ? `${dir}/${name}` : name) || '';
        const cwd = String(context.cwd || (dir ? `/workspace/${dir}` : '/workspace')).replaceAll('\\', '/').replace(/\/+$/, '');
        if (dir && !cwd.endsWith('/' + dir)) return name.startsWith(cwd + '/') ? cleanPath(dir + name.slice(cwd.length)) || '' : '';
        const base = dir ? cwd.slice(0, -dir.length - 1) : cwd;
        return name.startsWith(base + '/') ? cleanPath(name.slice(base.length + 1)) || '' : '';
    }

    /* ---- Events ---- */

    const textOf = value => (typeof value === 'string' ? value : '');
    const numberOf = value => (Number.isFinite(value) && value > 0 ? value : 0);

    function failureOf(found) {
        if (!found || typeof found !== 'object') return null;
        const failure = { message: textOf(found.message), file: textOf(found.file), line: numberOf(found.line), from: found.from === 'text' ? 'text' : 'runner', stack: textOf(found.stack) };
        if (typeof found.expected === 'string' && typeof found.actual === 'string') {
            const isLeftRight = Array.isArray(found.labels) && found.labels[0] === 'left';
            Object.assign(failure, { expected: found.expected, actual: found.actual, labels: isLeftRight ? ['left', 'right'] : ['expected', 'actual'] });
        }
        if (Array.isArray(found.also) && found.also.length) failure.also = found.also;
        return failure;
    }

    // An event from what a tool has said, null when it is none. place is the file unless there is something better.
    function testEvent(found) {
        if (!found || typeof found !== 'object') return null;
        const { type, name, path, n } = found;
        const file = textOf(found.file);
        const line = numberOf(found.line);
        if (type === 'notice') return NOTICES.includes(found.code) ? { type, code: found.code, text: textOf(found.text), file, line, ...(typeof found.place === 'string' ? { place: found.place } : {}), ...(found.tool ? { tool: textOf(found.tool) } : {}) } : null;
        if (type === 'sum') return { type, failed: numberOf(found.failed) };
        if (typeof name !== 'string' || !Array.isArray(path) || !path.every(one => typeof one === 'string')) return null;
        const place = typeof found.place === 'string' ? found.place : file;
        const id = testId(place, path, name, n);
        if (type === 'output') return found.text ? { type, id, text: textOf(found.text) } : null;
        const test = { type, id, name, path, file, line, place };
        if (n > 1) test.n = n;
        if (Number.isInteger(found.groups) && found.groups < path.length) test.groups = found.groups;
        if (type === 'start') return test;
        if (type !== 'end' || !['passed', 'failed', 'skipped'].includes(found.state)) return null;
        if (found.group) test.group = true;
        return {
            ...test, state: found.state, ms: Number.isFinite(found.ms) ? found.ms : null, cached: !!found.cached,
            ...(found.again ? { again: true } : {}), ...(found.reason ? { reason: textOf(found.reason) } : {}), failure: found.state === 'failed' ? failureOf(found.failure) : null
        };
    }

    /* ---- Output ---- */

    // Takes the colours and other orders for a terminal out of a text that comes in pieces.
    function plainText() {
        let held = '';
        return {
            push(text) {
                const all = held + text;
                held = '';
                if (!all.includes('\x1b')) return all;
                const plain = all.replace(/\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[ -/]+[0-~]|[0-OQ-WYZ\\^_a-z{|}~])/g, '');
                // An order that has not come to its end yet. One that never will is none.
                const open = plain.search(/\x1b(?:\[[0-?]*[ -/]*|\][^\x07\x1b]*\x1b?|[ -/]+)?$/);
                if (open >= 0 && plain.length - open < MAX_CONTROL) held = plain.slice(open);
                return plain.slice(0, plain.length - held.length).replaceAll('\x1b', '');
            },
            drop() { held = ''; },
            end() {
                const rest = held.replaceAll('\x1b', '');
                held = '';
                return rest;
            }
        };
    }

    // What the parsers have in common. They give:
    //   read(tell, say)        reads from buffer.text and takes away what it has read. tell(found) is an event, say(text) output
    //   finished(run)          whether the tool came to its end
    //   atEnd(tell, say, run)  optional, before the last events
    function parserOf(create, context) {
        const buffer = { text: '' };
        const plain = plainText();
        let hasFailed = false;
        let hasTests = false;
        let isIncomplete = false;
        let isAfterGap = false;
        let result = { events: [], text: '' };

        function tell(found) {
            const event = testEvent(found);
            if (!event) return false;
            if (event.type === 'end' && event.state === 'failed' || event.type === 'notice') hasFailed = true;
            if (event.type === 'start' || event.type === 'end') hasTests = true;
            if (event.code === 'incomplete') {
                if (isIncomplete) return true;
                isIncomplete = true;
            }
            result.events.push(event);
            return true;
        }
        const say = text => { if (text) result.text += plain.push(text); };
        const format = create(buffer, context);

        function done() {
            const now = result;
            result = { events: [], text: '' };
            return now;
        }
        return {
            push(text) {
                buffer.text += text;
                if (isAfterGap) {
                    // It begins in the middle of a line, and maybe in the middle of an event.
                    const next = buffer.text.search(/[\n\x1e]/);
                    if (next < 0) {
                        buffer.text = '';
                        return done();
                    }
                    buffer.text = buffer.text.slice(buffer.text[next] === '\n' ? next + 1 : next);
                    isAfterGap = false;
                }
                format.read(tell, say);
                return done();
            },
            gap() {
                buffer.text = '';
                plain.drop();
                isAfterGap = true;
                if (format.gap) format.gap(tell, say);
                tell({ type: 'notice', code: 'incomplete' });
                return done();
            },
            end(run) {
                if (format.atEnd) format.atEnd(tell, say, run);
                say(buffer.text);
                buffer.text = '';
                result.text += plain.end();
                // The shell has not found what it was to start. The tools of the project say so themselves, see test-helpers.js.
                if (run && NOT_STARTED.includes(run.exit_code) && !hasTests && !hasFailed) tell({ type: 'notice', code: 'tool_missing', tool: context.tool || '' });
                else if (!format.finished(run)) tell({ type: 'notice', code: 'incomplete' });
                // The tool has something to complain about that is no test, for example too little coverage.
                else if (run && run.exit_code > 0 && !hasFailed) tell({ type: 'notice', code: 'run_error' });
                return done();
            }
        };
    }

    /* ---- Lines of the helpers ---- */

    // Lines of the form <SIGN>aurago-test:<key> <JSON>. They can begin behind half a line of a test, which goes on behind them.
    // A line with another key is output, so a test that prints one, or runs a tool that does, changes nothing.
    // readReport(data, tell): what to do with { type: 'report' }, see test-parse-jest.js.
    function linesFormat(readReport) {
        return (buffer, context) => {
            const mark = `${SIGN}aurago-test:${context.key || '?'} `;
            let searched = 0;
            let finished = 0;    // Each command of the run says it once.

            function readEvent(line, tell) {
                let data = null;
                try { data = JSON.parse(line); } catch (_) { return false; }
                if (!data || typeof data !== 'object') return false;
                if (data.type === 'run') {
                    context.cwd = textOf(data.cwd);
                    return true;
                }
                if (data.type === 'finish') {
                    finished += 1;
                    if (data.failed) tell({ type: 'sum', failed: data.failed });
                    return true;
                }
                if (data.code === 'tool_missing') finished += 1;
                return data.type === 'report' && readReport ? readReport(data, tell, context) : tell(data) || data.type === 'output';
            }

            function read(tell, say) {
                let { text } = buffer;
                let from = 0;
                for (;;) {
                    const at = text.indexOf(SIGN, from);
                    if (at < 0) {
                        say(text.slice(from));
                        text = '';
                        break;
                    }
                    say(text.slice(from, at));
                    const start = text.slice(at, at + mark.length);
                    if (start !== mark) {
                        if (mark.startsWith(start)) {
                            text = text.slice(at);
                            break;
                        }
                        say(SIGN);
                        from = at + 1;
                        continue;
                    }
                    const end = text.indexOf('\n', at + Math.max(mark.length, searched));
                    if (end < 0 && text.length - at < MAX_LINE) {
                        text = text.slice(at);
                        searched = text.length;
                        buffer.text = text;
                        return;
                    }
                    searched = 0;
                    if (end < 0 || !readEvent(text.slice(at + mark.length, end), tell)) {
                        // Something has cut into the line. What it said is lost.
                        say(text.slice(at, end < 0 ? text.length : end + 1));
                        tell({ type: 'notice', code: 'incomplete' });
                    }
                    from = end < 0 ? text.length : end + 1;
                }
                searched = 0;
                buffer.text = text;
            }
            return { read, gap: () => { searched = 0; }, finished: () => finished >= (context.runs || 1) };
        };
    }

    // An unknown format has no events: everything is output.
    const NO_FORMAT = buffer => ({
        read(tell, say) {
            say(buffer.text);
            buffer.text = '';
        },
        finished: () => true
    });

    function createTestParser(format, context) { return parserOf(formats.get(format) || NO_FORMAT, context || {}); }

    registerTestFormat('lines', linesFormat());

    /* ---- A whole run ---- */

    // Once in each picture of the page, so that the rest of the time belongs to the editor. A tab that nobody looks at has no
    // pictures and a timer waits there for a second, but a message comes at once.
    function soon() {
        if (typeof document === 'undefined') return run => setTimeout(run, 0);
        const channel = new MessageChannel();
        let next = null;
        let timer = 0;
        const work = () => {
            const run = next;
            next = null;
            clearTimeout(timer);
            if (run) run();
        };
        channel.port1.onmessage = work;
        return run => {
            next = run;
            if (document.hidden) {
                channel.port2.postMessage(0);
                return;
            }
            requestAnimationFrame(work);
            // The tab may be hidden before the picture comes.
            timer = setTimeout(work, 250);
        };
    }

    function createTestFeed(parser, onResult, { budget = 6, now = () => performance.now(), schedule = soon() } = {}) {
        let steps = [];
        let at = 0;
        let isPlanned = false;

        function add(step) {
            steps.push(step);
            if (isPlanned) return;
            isPlanned = true;
            schedule(work);
        }
        function work() {
            let time = now();
            const until = time + budget;
            const events = [];
            const texts = [];
            let isAtEnd = false;
            let longest = 0;
            // The next piece may take as long as the longest one so far.
            while (steps.length && time + longest < until) {
                const begun = time;
                const { text, call } = steps[0];
                const { events: some, text: more } = call ? call() : parser.push(text.slice(at, at + PIECE));
                at += PIECE;
                if (call || at >= text.length) {
                    isAtEnd = !!steps.shift().isEnd;
                    at = 0;
                }
                for (const event of some) events.push(event);
                texts.push(more);
                time = now();
                longest = Math.max(longest, time - begun);
            }
            isPlanned = steps.length > 0;
            if (isPlanned) schedule(work);
            onResult({ events, text: texts.join(''), isAtEnd });
        }
        return {
            push(text) { if (text) add({ text }); },
            gap() { add({ call: () => parser.gap() }); },
            end(run) { add({ call: () => parser.end(run), isEnd: true }); },
            waiting: () => steps.reduce((sum, { text }) => sum + (text ? text.length : 1), 0) - at
        };
    }

    return { createTestParser, createTestFeed, registerTestFormat, linesFormat, testId, testEvent, nameParts, fitsParts, workspaceFile, cleanPath };
});

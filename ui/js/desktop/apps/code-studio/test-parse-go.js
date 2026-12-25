/* Reads go test -json: the format 'go-json' of test-events.js, where the events are described. context.module is the name of the
   module, so that a package can be named by its folder. The output is that of go test -v without the lines of passed tests.
     goPackageDir(importPath, module) -> the folder of a package below that of go.mod
     goFailure(records, test) -> failure of test-events.js from what a test has written. records: [{ text, kind }], kind is
       OutputType of Go 1.27 ('frame', 'error', 'error-continue'), '' for everything else and undefined before it
     comparedIn(message) -> { expected, actual } or null, from sentences such as "got 2, want 3" and from cmp.Diff
   Go tells values only as text, so failure.from is always 'text'. */
(function (events) {
    'use strict';

    if (!events) return;

    const MAX_RECORDS = 400;
    const MAX_ALSO = 20;
    const MAX_ERRORS = 20;

    function goPackageDir(importPath, module) {
        // "a/b_test [a/b.test]" and "a/b [a/b.test]" belong to a/b.
        const built = /^\S+ \[(\S+)\.test\]$/.exec(importPath);
        const name = built ? built[1] : importPath;
        if (name === module) return '';
        if (module && name.startsWith(module + '/')) return name.slice(module.length + 1);
        return name.startsWith('./') ? name.slice(2) : name;
    }

    /* ---- What a message says ---- */

    const GOT = '(?:got|actual|received|have)';
    const WANT = '(?:want|wanted|expected)';
    const wordOf = (text, before) => new RegExp(`${before}${text}(?:\\s*[:=])?\\s+`, 'gi');
    // The words in front of the two values, and whether there has to be a comma between them.
    const SENTENCES = [
        { first: wordOf(GOT, '\\b'), second: wordOf(WANT, '\\s') },
        { first: wordOf(WANT, '\\b'), second: wordOf(GOT, '\\s'), isTurned: true },
        { first: /\s=\s+/g, second: wordOf(WANT, '\\s'), needsComma: true }
    ];
    const QUOTED = /"(?:[^"\\]|\\.)*"|`[^`]*`/y;

    // Where a value ends that has the next word behind it: before the spaces, "but" and one comma. -1 without the comma it needs.
    function endOfValue(text, from, next, needsComma) {
        const back = at => { while (at > from && /\s/.test(text[at - 1])) at -= 1; return at; };
        let to = back(next);
        if (to - 4 > from && /^\sbut$/i.test(text.slice(to - 4, to))) to = back(to - 3);
        const hasComma = to - 1 > from && (needsComma ? ',;' : ',;.').includes(text[to - 1]);
        return hasComma ? to - 1 : needsComma ? -1 : to;
    }

    // "got 2, want 3" as ['2', '3'], null when it is no such sentence. The first word that fits decides: what stands behind a
    // later one stands behind the first one too. So every sign is looked at once, however often a test repeats a word.
    function valuesIn(message, { first, second, needsComma }) {
        first.lastIndex = 0;
        if (!first.exec(message)) return null;
        const from = first.lastIndex;
        const nextFrom = at => {
            second.lastIndex = at;
            const next = second.exec(message);
            return next && second.lastIndex < message.length ? { at: next.index, to: endOfValue(message, from, next.index, needsComma), rest: second.lastIndex } : null;
        };
        const found = ({ to, rest }) => {
            let [value, last] = [message.slice(from, to).trim(), message.slice(rest).trim()];
            // "got status 201, want 200 (the body)": a number has its name in front of it and an explanation behind it.
            const plain = /^(-?\d[^\s()]*)\s+\([^]*\)$/.exec(last);
            if (plain) last = plain[1];
            const named = /^-?\d\S*$/.test(last) && /^[A-Za-z][\w-]*\s+(-?\d\S*)$/.exec(value);
            if (named) value = named[1];
            return [value, last];
        };
        // The words can stand inside of a value in quotes.
        QUOTED.lastIndex = from;
        const quoted = QUOTED.test(message) ? QUOTED.lastIndex : 0;
        const behind = quoted ? nextFrom(quoted) : null;
        if (behind && behind.to === quoted) return found(behind);
        for (let next = nextFrom(from + 1); next; next = nextFrom(next.at + 1)) if (next.to > from) return found(next);
        return null;
    }

    // Texts over several lines are compared line by line, not as one quoted line.
    function values(expected, actual) {
        const read = text => { try { return JSON.parse(text); } catch (_) { return null; } };
        const quoted = [expected, actual].map(text => (/^"[^]*"$/.test(text) ? read(text) : null));
        const areTexts = quoted.every(text => typeof text === 'string') && quoted.join('').includes('\n');
        return areTexts ? { expected: quoted[0], actual: quoted[1] } : { expected, actual };
    }

    const LEGEND = ['-', '\\+'].map(sign => new RegExp(`${sign}[ \\t]*(${WANT}|${GOT})\\b`, 'i'));

    // cmp.Diff has both sides in one text. Which one is which is only known when the message says so.
    function diffIn(message) {
        const all = message.replace(/\u00a0/g, ' ').split('\n');
        while (all.length && !all[all.length - 1]) all.pop();
        let isWantFirst = false;
        const legend = all.findIndex(line => {
            const minus = LEGEND[0].exec(line);
            const plus = minus && LEGEND[1].exec(line.slice(minus.index));
            isWantFirst = !!minus && /^[we]/i.test(minus[1]);
            return !!plus && isWantFirst !== /^[we]/i.test(plus[1]);
        });
        const lines = legend < 0 ? [] : all.slice(legend + 1);
        if (!lines.some(line => /^[-+] /.test(line))) return null;
        const side = sign => lines.filter(line => line[0] !== sign).map(line => line.slice(2)).join('\n');
        const [first, second] = [side('+'), side('-')];
        return isWantFirst ? { expected: first, actual: second } : { expected: second, actual: first };
    }

    function comparedIn(message) {
        const diff = diffIn(message);
        if (diff) return diff;
        for (const sentence of SENTENCES) {
            const found = valuesIn(message, sentence);
            if (found) return sentence.isTurned ? values(found[0], found[1]) : values(found[1], found[0]);
        }
        return null;
    }

    // What stands before and behind the first sign, null behind it when there is none.
    function splitAt(text, sign) {
        const at = text === null ? -1 : text.indexOf(sign);
        return at < 0 ? [text, null] : [text.slice(0, at), text.slice(at + sign.length)];
    }

    // testify writes a table: "\tError Trace:\t...", with more lines of a cell below it.
    function testifyIn(text) {
        const cells = new Map();
        let cell = null;
        for (const line of text.split('\n')) {
            const named = /^\s*\t([A-Z][A-Za-z ]*):\s*\t(.*)$/.exec(line);
            const more = /^\s*\t\s*\t(.*)$/.exec(line);
            if (named) cells.set(named[1], cell = [named[2]]);
            else if (more && cell) cell.push(more[1]);
        }
        if (!cells.has('Error Trace') || !cells.has('Error')) return null;
        const error = cells.get('Error').join('\n');
        const [head, sides] = splitAt('\n' + error, '\nexpected: ');
        const [expected, more] = splitAt(sides, '\nactual  : ');
        const found = more !== null;
        const message = [cells.has('Messages') ? cells.get('Messages').join('\n') : '', (found ? head : error).trim().replace(/^Not equal:$/, 'Not equal')];
        return { message: message.filter(Boolean).join(': '), trace: cells.get('Error Trace')[0], ...(found ? values(expected, more.split(/\n[^\S\n]*(?:\n|$)/, 1)[0]) : {}) };
    }

    /* ---- What a test has written ---- */

    const hasKindsIn = records => records.some(({ kind }) => kind !== undefined && kind !== 'frame');

    // The calls of t.Error and t.Fatal. Before Go 1.27 they look like t.Log.
    function blocksOf(records) {
        const hasKinds = hasKindsIn(records);
        const blocks = [];
        let block = null;
        for (const { text, kind } of records) {
            const head = (!hasKinds || kind === 'error') && /^( *)([^\s:]+\.go):(\d+): ([^]*)$/.exec(text);
            if (head) {
                blocks.push(block = { file: head[2], line: Number(head[3]), text: head[4], indent: ' '.repeat(head[1].length + 4) });
            } else if (block && (hasKinds ? kind === 'error-continue' : text.startsWith(block.indent))) {
                block.text += text.startsWith(block.indent) ? text.slice(block.indent.length) : text;
            } else {
                block = null;
            }
        }
        return blocks;
    }

    // The first place of a panic that is not in Go itself, and one in a test before all others.
    function panicIn(text) {
        const found = /^panic: ([^]*?)(?=\n\s*\n|\n\t?goroutine |\n\trunning tests:|\n*$)/m.exec(text);
        if (!found) return null;
        const places = [];
        const lines = text.slice(found.index).split('\n');
        lines.forEach((line, at) => {
            const place = /^\t(.+\.go):(\d+)(?: \+0x[0-9a-f]+)?$/.exec(line);
            if (place && !/^(?:testing|runtime|panic|time|created by)\b/.test(lines[at - 1])) places.push({ file: place[1], line: Number(place[2]) });
        });
        const place = places.find(({ file }) => file.endsWith('_test.go')) || places[0] || { file: '', line: 0 };
        return { message: 'panic: ' + found[1].replace(/ \[recovered(?:, repanicked)?\]/g, '').trim(), ...place };
    }

    function goFailure(records, { dir = '', name = '' } = {}) {
        const stack = records.filter(({ kind }) => kind !== 'frame').map(({ text }) => text).join('').trimEnd();
        const inPackage = file => (dir && !file.includes('/') ? `${dir}/${file}` : file);
        const read = block => {
            const known = testifyIn(block.text);
            const message = known ? known.message : block.text.trim();
            const trace = known && /^(.*):(\d+)$/.exec(known.trace.trim());
            // Only testify says where a helper from another package lies.
            const isElsewhere = trace && trace[1].endsWith('/' + block.file) && !trace[1].endsWith('/' + inPackage(block.file));
            const compared = known ? (known.expected === undefined ? null : { expected: known.expected, actual: known.actual }) : comparedIn(message);
            return { message, file: isElsewhere ? trace[1] : inPackage(block.file), line: block.line, compared };
        };
        const panic = panicIn(stack);
        if (panic) return { ...panic, from: 'text', stack };
        const [, example] = /^Example/.test(name) ? splitAt('\n' + stack, '\ngot:\n') : ['', null];
        const [actual, expected] = splitAt(example, '\nwant:\n');
        if (expected !== null) return { message: 'got:\n' + example, file: '', line: 0, expected, actual, from: 'text', stack };
        const found = blocksOf(records).map(read);
        if (!found.length) return { message: '', file: '', line: 0, from: 'text', stack };
        // Without the kinds nobody knows what was only a note: a comparison is a failure, and t.Fatal is the last thing said.
        const hasKinds = hasKindsIn(records);
        const main = hasKinds ? found[0] : found.find(({ compared }) => compared) || found[found.length - 1];
        const also = hasKinds ? found.slice(1, MAX_ALSO + 1).map(({ message, file, line }) => ({ message, file, line })) : [];
        return { message: main.message, file: main.file, line: main.line, ...main.compared, from: 'text', stack, ...(also.length ? { also } : {}) };
    }

    // One notice for each error of the compiler, which can come twice: for the package and for its test.
    function buildErrors(text, told) {
        const errors = [];
        for (const line of text.split('\n')) {
            const place = /^(?:vet: )?([^\s:][^:]*\.go):(\d+)(?::\d+)?: (.*)$/.exec(line);
            if (place) errors.push({ file: place[1].replace(/^\.\//, ''), line: Number(place[2]), text: place[3] });
            else if (errors.length && /^\s/.test(line)) errors[errors.length - 1].text += '\n' + line;
            else if (line.trim() && !line.startsWith('#')) errors.push({ file: '', line: 0, text: line });
        }
        return errors.filter(error => {
            const key = JSON.stringify(error);
            return !told.has(key) && told.add(key);
        }).slice(0, MAX_ERRORS);
    }

    /* ---- The format ---- */

    events.registerTestFormat('go-json', (buffer, context) => {
        const packages = new Map();
        const builds = new Map();
        const toldErrors = new Set();
        let tests = 0;
        let hasKinds = false;
        let searched = 0;
        let hasGap = false;

        function packageOf(name) {
            if (!packages.has(name)) packages.set(name, { dir: goPackageDir(name, context.module || ''), tests: new Map(), ended: [], text: '', isOpen: true, hasFailed: false, isCut: hasGap });
            return packages.get(name);
        }

        // The name of a test below another one can have a slash of its own: the longest test that is known is above it.
        function testOf(pack, full) {
            if (pack.tests.has(full)) return pack.tests.get(full);
            let above = null;
            // Nobody writes a name with more slashes, and each one is a look at the whole name.
            let tries = 100;
            for (let at = full.lastIndexOf('/'); at > 0 && !above && tries > 0; at = full.lastIndexOf('/', at - 1), tries -= 1) above = pack.tests.get(full.slice(0, at)) || null;
            const path = above ? [...above.path, above.name] : [];
            const test = { full, above, name: above ? full.slice(above.full.length + 1) : full, path, records: [], open: 0, hasEnded: false, hasFailedBelow: false };
            pack.tests.set(full, test);
            return test;
        }
        const identOf = (pack, { name, path }) => ({ name, path, place: pack.dir, file: '', line: 0, ...(path.length ? { groups: 0 } : {}) });

        // A test can print a line that looks like one of go test, but only with the name of another one.
        function isFrame(data, full) {
            if (data.OutputType) hasKinds = true;
            if (hasKinds) return data.OutputType === 'frame';
            const head = /^\s*(?:===|---) \w+:? +/.exec(data.Output);
            return !!head && (!full || data.Output.slice(head[0].length).replace(/\n$/, '').replace(/ \(\d[\d.]*s\)$/, '') === full);
        }

        function output(data, tell, say) {
            const text = String(data.Output);
            const pack = packageOf(data.Package);
            if (!data.Test) {
                if (data.OutputType) hasKinds = true;
                pack.text += pack.text.length < 8000 ? text : '';
                if (/^ok\s.*\t\(cached\)/.test(text)) pack.isCached = true;
                say(text);
                return;
            }
            const test = testOf(pack, data.Test);
            if (!test.open && !test.hasEnded) test.open = 1;    // Its beginning is missing.
            const isMeta = isFrame(data, data.Test);
            test.records.push({ text, kind: isMeta ? 'frame' : hasKinds ? data.OutputType || '' : undefined });
            if (test.records.length > MAX_RECORDS) test.records.splice(MAX_RECORDS / 2, MAX_RECORDS / 4);
            if (!isMeta) tell({ type: 'output', ...identOf(pack, test), text });
            if (!isMeta || /^\s*--- (?:FAIL|SKIP)/.test(text)) say(text);
        }

        function ends(pack, test, state, seconds, tell) {
            const end = { type: 'end', ...identOf(pack, test), state, ms: Number.isFinite(seconds) ? Math.round(seconds * 1000) : null };
            if (state === 'failed') {
                const failure = goFailure(test.records, { dir: pack.dir, name: test.full });
                end.failure = test.hasFailedBelow && !failure.message ? null : failure;
                pack.hasFailed = true;
                if (test.above) test.above.hasFailedBelow = true;
                if (end.failure && end.failure.file.startsWith(pack.dir) && end.failure.file.endsWith('_test.go')) end.file = end.failure.file;
            }
            if (state === 'skipped') {
                const said = test.records.filter(({ kind }) => kind !== 'frame').map(({ text }) => text).join('');
                end.reason = said.replace(/^\s*[^\s:]+\.go:\d+: /, '').trim();
            }
            // Two tests of this name can run at the same time, one in the package and one in its _test. They write into one another.
            test.open = Math.max(0, test.open - 1);
            test.hasEnded = true;
            if (!test.open) test.records = [];
            tests += 1;
            pack.ended.push(end);
            tell(end);
        }

        function packageEnds(pack, data, tell) {
            pack.isOpen = false;
            for (const test of pack.tests.values()) {
                // A panic for lack of time ends everything, and nobody says so about the test it happened in.
                if (test.open && data.Action === 'fail' && test.records.some(({ text, kind }) => kind !== 'frame' && /^panic: /.test(text))) ends(pack, test, 'failed', null, tell);
            }
            // With a gap the test that failed can be in what is missing.
            if (data.Action === 'fail' && !pack.hasFailed && !pack.isCut && !data.FailedBuild) tell({ type: 'notice', code: 'run_error', text: pack.text.trim(), place: pack.dir });
            if (pack.isCached) pack.ended.forEach(end => tell({ ...end, cached: true, again: true }));
            pack.ended = [];
        }

        function readEvent(data, tell, say) {
            const { Action: action, ImportPath: built, Package: name, Test: full } = data;
            if (built !== undefined && action === 'build-output') {
                builds.set(built, (builds.get(built) || '') + data.Output);
                say(String(data.Output));
                return true;
            }
            if (built !== undefined && action === 'build-fail') {
                buildErrors(builds.get(built) || '', toldErrors).forEach(error => tell({ type: 'notice', code: 'build_failed', ...error }));
                builds.delete(built);
                return true;
            }
            if (typeof action !== 'string' || typeof name !== 'string') return false;
            if (action === 'start') {
                packages.delete(name);
                packageOf(name).isCut = false;
            } else if (action === 'output') {
                output(data, tell, say);
            } else if (action === 'run') {
                if (!full) return false;
                const pack = packageOf(name);
                const test = testOf(pack, full);
                if (!test.open) test.hasFailedBelow = false;
                test.open += 1;
                tell({ type: 'start', ...identOf(pack, test) });
            } else if (['pass', 'fail', 'skip'].includes(action)) {
                const pack = packageOf(name);
                if (!full) packageEnds(pack, data, tell);
                else ends(pack, testOf(pack, full), { pass: 'passed', fail: 'failed', skip: 'skipped' }[action], data.Elapsed, tell);
            }
            return true;
        }

        // A line of the tool, which can stand behind half a line from somewhere else.
        const BEGIN = /\{"(?:Time|Action|ImportPath)":"/;
        const TEXTS = ['Action', 'Package', 'Test', 'Output', 'OutputType', 'ImportPath', 'FailedBuild'];
        const isEvent = data => !!data && !!data.Action && TEXTS.every(name => data[name] === undefined || typeof data[name] === 'string')
            && (data.Output !== undefined || !/output$/.test(data.Action));

        function readLine(line, tell, say) {
            const at = line.search(BEGIN);
            let data = null;
            if (at >= 0) try { data = JSON.parse(line.slice(at)); } catch (_) { /* It is output. */ }
            if (!isEvent(data)) return say(line);
            say(line.slice(0, at));
            return readEvent(data, tell, say) || say(line.slice(at));
        }

        return {
            read(tell, say) {
                let from = 0;
                for (let end = buffer.text.indexOf('\n', searched); end >= 0; end = buffer.text.indexOf('\n', from)) {
                    readLine(buffer.text.slice(from, end + 1), tell, say);
                    from = end + 1;
                }
                let rest = buffer.text.slice(from);
                // What cannot become a line of the tool any more is shown at once.
                const open = rest.indexOf('{');
                if (open !== 0 && rest) {
                    say(open < 0 ? rest : rest.slice(0, open));
                    rest = open < 0 ? '' : rest.slice(open);
                }
                searched = rest.length;
                buffer.text = rest;
            },
            gap() {
                searched = 0;
                // Whether a test that is open now had already ended is not known.
                hasGap = true;
                packages.forEach(pack => {
                    pack.isCut = true;
                    pack.tests.forEach(test => { test.records = []; });
                });
            },
            atEnd(tell, say, run) { if (!tests && !toldErrors.size && (!run || run.exit_code === 0)) tell({ type: 'notice', code: 'no_tests' }); },
            finished: run => ![...packages.values()].some(({ isOpen }) => isOpen) && (!run || Number.isInteger(run.exit_code) && run.exit_code < 128)
        };
    });

    const api = { goPackageDir, goFailure, comparedIn };
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (typeof window !== 'undefined') window.CodeStudioTestGo = api;
})(typeof window !== 'undefined' ? window.CodeStudioTestEvents : require('./test-events.js'));

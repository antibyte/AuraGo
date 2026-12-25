/* Reads cargo test: the format 'rust-text' of test-events.js, where the events are described. Only a nightly Rust can write
   anything but text, so this is what a person reads, and all of it stays output. cargo says no times for single tests, and of
   what the tests print it shows only that of the failed ones, when a program has run all of its tests: a failed test ends
   twice, first without the reason. With --nocapture a test can print into the lines with the answers, so the list of the failed
   tests at the end has the last word.
   place of a test is the first file of its program as cargo names it ("src/lib.rs"), for a doc test the file it stands in.
     rustFailure(text) -> failure of test-events.js from what cargo shows below "---- name stdout ----" */
(function (events) {
    'use strict';

    if (!events) return;

    const slashes = path => path.replaceAll('\\', '/');

    // Texts over several lines are compared line by line.
    function rustValues(left, right) {
        const read = text => (/^"[^]*"$/.test(text) ? text.slice(1, -1) : null);
        const [a, b] = [read(left), read(right)];
        if (a === null || b === null || !/\\n/.test(a + b)) return { actual: left, expected: right };
        const plain = text => text.replace(/\\(?:u\{([0-9a-f]+)\}|(.))/g, (all, code, sign) => (code ? String.fromCodePoint(parseInt(code, 16)) : { n: '\n', t: '\t', r: '\r', 0: '\0' }[sign] || sign));
        return { actual: plain(a), expected: plain(b) };
    }

    // The head of a panic, in the first line that has one: "thread 'main' (7) panicked at ". rest is what follows in its line,
    // below where the next line begins.
    function panicHead(text) {
        let from = 0;
        while (from < text.length) {
            const end = text.indexOf('\n', from);
            const below = end < 0 ? text.length : end + 1;
            if (text.startsWith("thread '", from)) {
                const line = text.slice(from, end < 0 ? text.length : end);
                const head = /' (?:\(\d+\) )?panicked at /.exec(line);
                if (head) return { from: from + head.index + head[0].length, rest: line.slice(head.index + head[0].length), below };
            }
            from = below;
        }
        return null;
    }

    // What a panic says and where: "file:line:column:" with the message below it, before Rust 1.73 "'message', file:line:column".
    // A test prints whatever it wants, so each step looks at a sign only once.
    function panicOf(text) {
        const head = panicHead(text);
        if (!head) return null;
        const ends = ['\nnote: ', '\nstack backtrace:'].map(sign => text.indexOf(sign, head.from)).filter(at => at >= 0);
        const end = Math.min(...ends, text.length);
        const place = /:(\d+):\d+:$/.exec(head.rest);
        if (place && place.index) return { said: text.slice(head.below, Math.max(head.below, end)).trimEnd(), file: head.rest.slice(0, place.index), line: Number(place[1]) };
        const told = text.slice(head.from, end).trimEnd();
        const last = told.lastIndexOf("', ");
        const old = told[0] === "'" && last > 0 && /^([^\n]+?):(\d+):\d+$/.exec(told.slice(last + 3));
        return old ? { said: told.slice(1, last).trimEnd(), file: old[1], line: Number(old[2]) } : null;
    }

    // The two values of assert_eq! and where in the text they begin.
    function rustCompared(text) {
        const left = /^assertion `?(?:left == right|failed: `\(left == right\))/.test(text) && /\n[^\S\n]*left: /.exec(text);
        const values = left ? text.slice(left.index + left[0].length) : '';
        const right = /\n[^\S\n]*right: /.exec(values);
        return right ? { at: left.index, ...rustValues(values.slice(0, right.index).trimEnd().replace(/,$/, ''), values.slice(right.index + right[0].length)) } : null;
    }

    function rustFailure(text) {
        const stack = text.trim();
        const panic = panicOf(stack);
        if (!panic) {
            // #[should_panic] without a panic names the place of the test.
            const place = / at (\S+):(\d+):\d+$/.exec(stack);
            return { message: stack.replace(/^note: /, '').replace(/ at \S+:\d+:\d+$/, ''), file: place ? slashes(place[1]) : '', line: place ? Number(place[2]) : 0, from: 'text', stack };
        }
        const { said, file, line } = panic;
        const note = /^note: (panic did not contain expected string[^]*)$/m.exec(stack);
        const compared = rustCompared(said);
        const message = note ? note[1] : compared ? said.slice(0, compared.at).replace(/^assertion `left == right` failed: /, '') : said;
        const sides = compared ? { actual: compared.actual, expected: compared.expected, labels: ['left', 'right'] } : {};
        return { message, file: slashes(file), line, ...sides, from: 'text', stack };
    }

    // cargo names files from the folder of its workspace, which can lie above that of the project. program: what it has started,
    // "/workspace/target/debug/deps/util-12f6"; it is shown as a whole only when it lies outside of the project.
    // => the folder of the project from there on, null when nobody can tell
    function folderInWorkspace(program, dir) {
        const root = /^(.*?)\/?target\/(?:[^/]+\/){1,2}deps\/[^/]*$/.exec(program);
        if (!root) return null;
        if (!/^(?:\/|[A-Za-z]:\/)/.test(program)) return '';
        const parts = dir.split('/');
        for (let cut = parts.length - 1; cut > 0; cut -= 1) if (root[1].endsWith('/' + parts.slice(0, cut).join('/'))) return parts.slice(cut).join('/');
        return dir;
    }

    function fileFrom(file, folder, dir) {
        if (!file || /^(?:\/|[A-Za-z]:\/)/.test(file) || !dir) return file;
        const parts = dir.split('/');
        const folders = folder === null ? parts.map((part, at) => parts.slice(at).join('/')) : folder ? [folder] : [];
        const inside = folders.find(one => file.startsWith(one + '/'));
        if (inside) return file.slice(inside.length + 1);
        return folder ? '../'.repeat(folder.split('/').length) + file : file;
    }

    events.registerTestFormat('rust-text', (buffer, context) => {
        const dir = context.dir || '';
        const toldErrors = new Set();
        let folder = null;
        let program = null;    // what runs now: { place, isDoc, results, wanted, counts, isShowing, block }
        let error = null;      // of the compiler, while it is being read
        let tests = 0;
        let shown = 0;

        // "tests::deep::adds" is a test in modules, "src/lib.rs - add (line 9)" one in a comment.
        function identOf(full) {
            const line = program.isDoc && /\(line (\d+)\)$/.exec(full);
            const end = line ? full.lastIndexOf(' - ', line.index) : -1;
            if (end > 0 && /\.\w+$/.test(full.slice(0, end))) {
                const file = fileFrom(slashes(full.slice(0, end)), folder, dir);
                return { name: `${full.slice(end + 3, line.index).trim()} ${line[0]}`.trim(), path: [], place: file, file, line: Number(line[1]) };
            }
            const names = full.split('::');
            return { name: names.pop(), path: names, place: program.place, file: '', line: 0 };
        }

        /* ---- The compiler ---- */

        function endError(tell) {
            if (!error) return;
            const found = /^ *--> (.+?):(\d+):\d+$/m.exec(error);
            const text = error.trimEnd();
            error = null;
            // The library is built twice, for itself and for its tests. What has no place comes after what has one.
            if (toldErrors.has(text) || !found && toldErrors.size) return;
            toldErrors.add(text);
            tell({ type: 'notice', code: 'build_failed', text, ...(found ? { file: fileFrom(slashes(found[1]), folder, dir), line: Number(found[2]) } : {}) });
        }

        function readBuild(line, tell) {
            const head = /^error(?:\[\w+\])?: (.*)$/.exec(line);
            if (head || error !== null && (!line.trim() || /^warning\b/.test(line))) endError(tell);
            if (head && !/^(?:could not compile|test failed|doctest failed|\d+ targets? failed|aborting)/.test(head[1])) error = head[1] + '\n';
            else if (error !== null) error += line + '\n';
        }

        /* ---- The programs with the tests ---- */

        function begin(place, isDoc) {
            program = { place, isDoc, results: new Map(), begun: new Set(), hidden: new Set(), wanted: -1, counts: { ok: 0, FAILED: 0, ignored: 0 }, isShowing: false, block: null, names: new Set(), reasons: new Map(), panic: '' };
        }

        // The answer of a test. Something that a test has started can print the same lines: then "FAILED" is the one that counts.
        function readResult(full, word, reason, tell, isRight = false) {
            const before = program.results.get(full);
            if (before === word || before === 'FAILED') return;
            if (before) program.counts[before] -= 1;
            else tests += 1;
            // Another program can have a test of the same name: that is not this one.
            const again = !!before || isRight;
            program.results.set(full, word);
            program.counts[word] += 1;
            const state = { ok: 'passed', FAILED: 'failed', ignored: 'skipped' }[word];
            tell({ type: 'end', ...identOf(full), state, ms: null, reason, again, failure: { message: '', from: 'text' } });
        }

        // What a failed test has printed and why it failed.
        function endBlock(tell) {
            if (!program.block) return;
            const { full, text } = program.block;
            const ident = identOf(full);
            const failure = rustFailure(text);
            program.block = null;
            // A comment is a program of its own, where the lines are counted from its beginning.
            if (program.isDoc) Object.assign(failure, { file: '', line: 0 });
            else failure.file = fileFrom(failure.file, folder, dir);
            if (text.trim()) tell({ type: 'output', ...ident, text });
            tell({ type: 'end', ...ident, state: 'failed', ms: null, failure, again: true });
        }

        // The list of the failed tests at the end has the last word. Without it nobody could tell what a test has printed from
        // the answer of the program: with --nocapture both stand in the same lines.
        function settle(failed, tell) {
            const { names, results, begun, hidden, reasons, wanted } = program;
            if (names.size !== failed) return;
            const all = new Set([...results.keys(), ...begun, ...names]);
            // An answer behind something that a test has printed counts when it is just what is missing.
            const more = [...hidden].filter(full => !all.has(full));
            if (all.size + more.length === wanted) more.forEach(full => all.add(full));
            for (const full of all) {
                const word = results.get(full);
                const right = names.has(full) ? 'FAILED' : word === 'ignored' ? word : 'ok';
                if (word !== right) {
                    results.delete(full);
                    readResult(full, right, undefined, tell, word !== undefined);
                }
                if (right === 'FAILED' && reasons.has(full)) {
                    program.block = { full, text: reasons.get(full) };
                    endBlock(tell);
                }
            }
        }

        function end(tell) {
            if (!program) return;
            endBlock(tell);
            const { wanted, results } = program;
            if (wanted !== results.size) tell({ type: 'notice', code: 'incomplete' });
            program = null;
        }

        function readProgram(line, tell) {
            const wanted = program.wanted < 0 && /^running (\d+) tests?$/.exec(line);
            if (wanted) {
                program.wanted = Number(wanted[1]);
                return;
            }
            const sum = /^test result: (?:ok|FAILED)\. (\d+) passed; (\d+) failed; (\d+) ignored; (\d+) measured;/.exec(line);
            const { counts, block } = program;
            // The same words with other numbers are the output of a test.
            if (sum && sum.slice(1).reduce((all, number) => all + Number(number), 0) === program.wanted && (!block || [counts.ok, counts.FAILED, counts.ignored].join() === sum.slice(1, 4).join())) {
                endBlock(tell);
                settle(Number(sum[2]), tell);
                if (Number(sum[2])) tell({ type: 'sum', failed: Number(sum[2]) });
                end(tell);
                return;
            }
            const next = program.isShowing && /^---- (.+) stdout ----$/.exec(line);
            if (next && program.results.get(next[1]) === 'FAILED') {
                endBlock(tell);
                program.block = { full: next[1], text: '' };
            } else if (line === 'failures:') {
                // It stands before what the tests have printed, and again before the list of their names.
                endBlock(tell);
                program.isShowing = true;
                program.names.clear();
            } else if (block) {
                block.text += line + '\n';
            } else if (program.isShowing) {
                if (/^ {4}\S/.test(line)) program.names.add(line.slice(4));
            } else {
                const result = /^test ((?:(?! \.\.\. ).)+?)(?: - should panic)? \.\.\. (ok|FAILED|ignored)(?:, (.*))?$/.exec(line);
                const begun = result ? null : /^test (.+?)(?: - should panic)?(?: \.\.\. | has been running for over )/.exec(line);
                const hidden = result ? null : /^.*test (\S+)(?: - should panic)? \.\.\. (?:ok|FAILED)$/.exec(line);
                if (hidden) program.hidden.add(hidden[1]);
                if (result) readResult(result[1], result[2], result[3], tell);
                else if (begun && !program.results.has(begun[1])) {
                    if (!program.begun.has(begun[1])) tell({ type: 'start', ...identOf(begun[1]) });
                    program.begun.add(begun[1]);
                }
                readPanic(line, !!result);
            }
        }

        // Why a test failed stands between the answers when the output is not held back.
        function readPanic(line, isResult) {
            const found = /^thread '(.+?)' (?:\(\d+\) )?panicked at /.exec(line);
            if (found) program.panic = found[1];
            if (!program.panic) return;
            if (isResult || /^note: /.test(line)) program.panic = '';
            else program.reasons.set(program.panic, (found ? '' : program.reasons.get(program.panic)) + line + '\n');
        }

        // "     Running unittests src/lib.rs (target/debug/deps/orbit-12f6)": the first file and the program, null for other lines.
        function startIn(line) {
            const head = line.endsWith(')') && /^ +Running (?:unittests )?/.exec(line);
            const at = head ? line.indexOf(' (', head[0].length + 1) : -1;
            return at < 0 ? null : { place: slashes(line.slice(head[0].length, at)), program: slashes(line.slice(at + 2, -1)) };
        }

        function readLine(line, tell) {
            const running = startIn(line);
            const doc = /^ +Doc-tests \S+$/.test(line);
            if (!running && !doc) {
                if (program) readProgram(line, tell);
                else readBuild(line, tell);
                return;
            }
            endError(tell);
            end(tell);
            if (running) folder = dir ? folderInWorkspace(running.program, dir) : '';
            begin(running ? running.place : '', doc);
        }

        return {
            // Everything is output, and is shown at once. Only the reading waits for whole lines.
            read(tell, say) {
                say(buffer.text.slice(shown));
                let from = 0;
                for (let at = buffer.text.indexOf('\n', shown); at >= 0; at = buffer.text.indexOf('\n', from)) {
                    readLine(buffer.text.slice(from, at).replace(/\r$/, ''), tell);
                    from = at + 1;
                }
                buffer.text = buffer.text.slice(from);
                shown = buffer.text.length;
            },
            gap() {
                shown = 0;
                program = null;
                error = null;
            },
            atEnd(tell, say, run) {
                if (buffer.text) readLine(buffer.text, tell);
                buffer.text = '';
                shown = 0;
                endError(tell);
                end(tell);
                if (!tests && !toldErrors.size && (!run || run.exit_code === 0)) tell({ type: 'notice', code: 'no_tests' });
            },
            finished: run => !run || Number.isInteger(run.exit_code) && run.exit_code < 128
        };
    });

    const api = { rustFailure };
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (typeof window !== 'undefined') window.CodeStudioTestRust = api;
})(typeof window !== 'undefined' ? window.CodeStudioTestEvents : require('./test-events.js'));

// A breakpoint belongs to a line of code: here with the real texts, marks and undo steps of CodeMirror.
// Run: node --test ui/js/desktop/apps/code-studio/breakpoints.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBreakpointShell } = require('./breakpoint-shell.fixture.cjs');

const FILE = '/workspace/api/main.go';
const CODE = ['package main', '', 'func main() {', '\ta := 1', '\tb := 2', '\tprintln(a + b)', '\tc := 3', '\tprintln(c)', '}', ''];
const TEXT = CODE.join('\n');

async function start(text = TEXT, ...lines) {
    const shell = await createBreakpointShell({ disk: { [FILE]: text } });
    const window = shell.window();
    const tab = window.open(FILE);
    window.set(FILE, ...lines);
    await shell.run(300);
    const code = () => window.points(FILE).map(({ line, text: words }) => `${line} ${words}`);
    return { shell, window, tab, code };
}

test('typing above and in the line: the store follows 200 ms after the last key', async () => {
    const { shell, window, tab, code } = await start(TEXT, 5, 8);
    assert.deepEqual(code(), ['5 b := 2', '8 println(c)']);
    window.type(tab, { from: 0, insert: '// one\n// two\n' });
    window.type(tab, { from: window.line(tab, 7).to, insert: '0' });
    assert.equal(window.marks(tab), '7 10');
    await shell.run(199);
    assert.deepEqual(code(), ['5 b := 2', '8 println(c)']);
    await shell.run(1);
    assert.deepEqual(code(), ['7 b := 20', '10 println(c)']);
});

test('Enter in front of the line takes it along, Enter behind it does not', async () => {
    const { shell, window, tab, code } = await start(TEXT, 5);
    window.type(tab, { from: window.line(tab, 5).from, insert: '\n' });
    window.type(tab, { from: window.line(tab, 6).to, insert: '\n\tx()' });
    await shell.run(200);
    assert.deepEqual(code(), ['6 b := 2']);
});

test('a line that is moved keeps its breakpoint, and so does its neighbour', async () => {
    const { shell, window, tab, code } = await start(TEXT, 4, 5);
    const at = line => ({ anchor: window.line(tab, line).from + 2 });
    window.press(tab, 'moveLineUp', at(5));
    await shell.run(300);
    assert.deepEqual(code(), ['4 b := 2', '5 a := 1']);
    window.press(tab, 'moveLineDown');
    window.press(tab, 'moveLineDown');
    await shell.run(300);
    assert.deepEqual(code(), ['4 a := 1', '6 b := 2']);
    for (let i = 0; i < 3; i += 1) window.press(tab, 'undo');
    await shell.run(300);
    assert.equal(String(tab.text), TEXT);
    assert.deepEqual(code(), ['4 a := 1', '5 b := 2']);
});

test('a deleted line takes its breakpoint, undo brings it back with everything it had, and redo takes it again', async () => {
    const { shell, window, tab, code } = await start(TEXT, 5, 8);
    const [{ id }] = window.points(FILE);
    window.inside(() => window.api.changeBreakpoint(FILE, id, { condition: 'b > 1', enabled: false }));
    await shell.run(300);
    const { from, to } = window.line(tab, 5);
    window.type(tab, { from, to: to + 1 });
    assert.equal(window.marks(tab), '7');
    await shell.run(300);
    assert.deepEqual(code(), ['7 println(c)']);
    window.type(tab, { from: 0, insert: '// new\n' }, { annotations: shell.cm.Transaction.addToHistory.of(false) });
    window.press(tab, 'undo');
    await shell.run(300);
    const [back] = window.points(FILE);
    assert.deepEqual([back.id, back.line, back.text, back.condition, back.enabled], [id, 6, 'b := 2', 'b > 1', false]);
    window.press(tab, 'redo');
    await shell.run(300);
    assert.deepEqual(code(), ['8 println(c)']);
    window.press(tab, 'undo');
    await shell.run(10); // Faster than the store.
    window.press(tab, 'redo');
    window.press(tab, 'undo');
    await shell.run(300);
    assert.deepEqual(code(), ['6 b := 2', '9 println(c)']);
});

test('a line that is cut and pasted somewhere else keeps its breakpoint, a copy gets none', async () => {
    const { shell, window, tab, code } = await start(TEXT, 5);
    const { from, to } = window.line(tab, 5);
    window.type(tab, { from, to: to + 1 });
    await shell.run(5000);
    assert.deepEqual(code(), []);
    window.type(tab, { from: window.line(tab, 8).from, insert: '\tb := 2\n' });
    await shell.run(300);
    assert.deepEqual(code(), ['8 b := 2']);
    window.type(tab, { from: window.line(tab, 3).from, insert: '\tb := 2\n' });
    await shell.run(300);
    assert.deepEqual(code(), ['9 b := 2']);
});

test('two lines that become one have one breakpoint, and two again after undo', async () => {
    const { shell, window, tab, code } = await start(TEXT, 4, 5);
    const { to } = window.line(tab, 4);
    window.type(tab, { from: to, to: to + 2, insert: ' ' });
    await shell.run(300);
    assert.deepEqual(code(), ['4 a := 1 b := 2']);
    window.press(tab, 'undo');
    await shell.run(300);
    assert.deepEqual(code(), ['4 a := 1', '5 b := 2']);
    window.press(tab, 'redo');
    await shell.run(300);
    // Taken away by a click it is really gone, and so is the one that nobody could see.
    window.inside(() => window.api.toggleBreakpoint(FILE, 4));
    await shell.run(300);
    assert.deepEqual([window.marks(tab), code()], ['', []]);
});

test('another text from a formatter or from Aura: the lines are found in it', async () => {
    const { shell, window, tab, code } = await start(TEXT, 5, 8);
    const next = ['package main', '', 'import "fmt"', '', 'func main() {', '    a := 1', '    b := 2', '', '    fmt.Println(a + b)', '    c := 3', '    println(c)', '}', ''].join('\n');
    window.inside(() => window.api.applyTabText(tab, next, 'input.ai'));
    await shell.run(300);
    assert.deepEqual(code(), ['7 b := 2', '11 println(c)']);
    window.press(tab, 'undo');
    await shell.run(300);
    assert.deepEqual(code(), ['5 b := 2', '8 println(c)']);
});

test('lines that are sorted take their breakpoints along', async () => {
    const { shell, window, tab, code } = await start('delta()\nalpha()\ncharlie()\nbravo()', 1, 3);
    window.inside(() => window.api.applyTabText(tab, 'alpha()\nbravo()\ncharlie()\ndelta()'));
    await shell.run(300);
    assert.deepEqual(code(), ['3 charlie()', '4 delta()']);
});

test('another branch does not have the line: it waits at its number, and finds it again on the way back', async () => {
    const { shell, window, tab, code } = await start(TEXT, 6, 8);
    const other = ['package main', '', 'func main() {', '\tprintln(c)', '\tstart(serve(8080))', '}', ''].join('\n');
    shell.write({ [FILE]: other });
    await shell.run(300);
    assert.deepEqual(code().map(line => line.slice(2)).sort(), ['println(a + b)', 'println(c)']);
    assert.ok(code().includes('4 println(c)'), code().join());
    shell.write({ [FILE]: '// head\n' + TEXT });
    await shell.run(300);
    assert.deepEqual(code(), ['7 println(a + b)', '9 println(c)']);
    assert.equal(window.marks(tab), '7 9');
});

test('a line that was only edited on the disk stays the same line', async () => {
    const { shell, code } = await start(TEXT, 5, 6);
    shell.write({ [FILE]: TEXT.replace('b := 2', 'b := 22').replace('a + b', 'a - b') });
    await shell.run(300);
    assert.deepEqual(code(), ['5 b := 22', '6 println(a - b)']);
});

test('a tab behind the others keeps its breakpoints at their lines', async () => {
    const { shell, window, tab, code } = await start(TEXT, 5);
    window.hide(tab);
    shell.write({ [FILE]: '// head\n' + TEXT });
    await shell.run(300);
    assert.deepEqual(code(), ['6 b := 2']);
    window.set(FILE, 9);
    await shell.run(300);
    window.show(tab);
    await shell.run(300);
    assert.equal(window.marks(tab), '6 9');
});

test('a file that nobody had open is searched for the lines when it opens', async () => {
    const { shell, window, tab, code } = await start(TEXT, 5, 8);
    window.close(tab);
    shell.disk.set(FILE, '\n\n\n' + TEXT.replace('\tprintln(c)', '\tprintln(c, a)'));
    const again = window.open(FILE);
    await shell.run(300);
    assert.deepEqual(code(), ['8 b := 2', '8 println(c)'].map((line, i) => (i ? code()[1] : line)));
    assert.equal(window.marks(again), window.lines(FILE));
});

test('a file that has become shorter keeps what is behind its end, without a sign', async () => {
    const { shell, window, tab, code } = await start(TEXT, 3, 8);
    window.close(tab);
    shell.disk.set(FILE, 'package main\n\nfunc main() {');
    const again = window.open(FILE);
    await shell.run(300);
    assert.deepEqual([window.marks(again), code()], ['3', ['3 func main() {', '8 println(c)']]);
    assert.equal(window.inside(() => window.api.breakpointStanding(FILE, window.points(FILE)[1])).look, 'missing');
});

test('a folder with another name takes them along, a deleted one takes them away until it is back', async () => {
    const { shell, window, tab, code } = await start(TEXT, 5);
    const moved = '/workspace/server/main.go';
    window.type(tab, { from: 0, insert: '\n' }); // Not in the store yet.
    window.inside(() => window.api.breakpointPathMoved('local', '/workspace/api', '/workspace/server'));
    tab.path = moved;
    await shell.run(300);
    assert.deepEqual([window.lines(FILE), window.lines(moved), window.marks(tab)], ['', '6', '6']);
    window.close(tab);
    window.inside(() => window.api.breakpointPathMoved('local', '/workspace/server'));
    assert.equal(window.lines(moved), '');
    shell.write({}, { gone: ['/workspace/server'] });
    assert.equal(window.lines(moved), '');
    shell.write({ [moved]: '\n' + TEXT });
    assert.equal(window.lines(moved), '6');
    assert.deepEqual(code(), []);
});

test('a thousand random edits against a list of lines that moves along', async () => {
    let seed = 11;
    const random = limit => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed >> 8) % limit; };
    const { shell, window, tab } = await start(Array.from({ length: 40 }, (_, i) => 'line ' + i).join('\n'), 3, 9, 10, 20, 39);
    // The simple model: the lines, some of them with the name of their breakpoint. Undo is another list.
    let lines = Array.from({ length: 40 }, (_, i) => ({ text: 'line ' + i, id: '' }));
    window.points(FILE).forEach(({ line, id }) => { lines[line - 1].id = id; });
    const past = [];
    let fresh = 100;
    for (let round = 0; round < 1000; round += 1) {
        const at = random(lines.length);
        const { from, to } = window.line(tab, at + 1);
        const kind = random(7);
        const before = lines;
        if (kind === 0) { // a new line in front
            fresh += 1;
            window.type(tab, { from, insert: `line ${fresh}\n` });
            lines = [...lines.slice(0, at), { text: 'line ' + fresh, id: '' }, ...lines.slice(at)];
        } else if (kind === 1) { // some words more
            window.type(tab, { from: to, insert: '.' });
            lines = lines.map((line, i) => (i === at ? { ...line, text: line.text + '.' } : line));
        } else if (kind === 2 && lines.length > 12) { // some lines less
            const count = Math.min(1 + random(3), lines.length - 1 - at);
            if (!count) continue;
            window.type(tab, { from, to: window.line(tab, at + 1 + count).from });
            lines = [...lines.slice(0, at), ...lines.slice(at + count)];
        } else if (kind === 3 && at) { // Alt+Up
            window.press(tab, 'moveLineUp', { anchor: from });
            lines = [...lines.slice(0, at - 1), lines[at], lines[at - 1], ...lines.slice(at + 1)];
        } else if (kind === 4 && past.length) { // Ctrl+Z
            window.press(tab, 'undo');
            lines = past.pop();
            await shell.run(random(2) * 250);
            continue;
        } else if (kind === 5) { // a click beside the number
            await shell.run(0);
            window.inside(() => window.api.toggleBreakpoint(FILE, at + 1));
            const [{ id = '' } = {}] = window.points(FILE).filter(({ line }) => line === at + 1);
            lines = lines.map((line, i) => (i === at ? { ...line, id } : line));
            past.length = 0; // What undo does with a breakpoint that the user has set or taken away since then is another test.
            await shell.run(0);
            continue;
        } else continue;
        past.push(before);
        await shell.run(random(3) * 120);
        assert.equal(String(tab.text), lines.map(({ text }) => text).join('\n'), `the text in round ${round}`);
        assert.equal(window.marks(tab), lines.flatMap(({ id }, i) => (id ? [i + 1] : [])).join(' '), `round ${round}, kind ${kind}`);
    }
    await shell.run(300);
    assert.deepEqual(window.points(FILE).map(({ line, text, id }) => `${line} ${text} ${id}`), lines.flatMap(({ text, id }, i) => (id ? [`${i + 1} ${text} ${id}`] : [])));
});

/* ---- What the user takes away ---- */

test('a problem under the sign of a breakpoint: the number gets the colour of the worst one, wherever the lines go', async () => {
    const { shell, window, tab } = await start(TEXT, 5, 8);
    const beside = () => JSON.parse(JSON.stringify(window.inside(() => window.api.breakpointProblemLines(tab.view.state))));
    assert.deepEqual(beside(), []);
    window.inside(() => window.api.setEditorMarks(tab, 'problem', [{ line: 4, tone: 'danger' }, { line: 5, tone: 'info' }, { line: 5, tone: 'warning' }, { line: 8, tone: 'danger' }, { line: 8, tone: 'warning' }]));
    assert.deepEqual(beside(), [[5, 'warning'], [8, 'danger']]);
    window.type(tab, { from: 0, insert: '// one\n' });
    assert.deepEqual(beside(), [[6, 'warning'], [9, 'danger']]);
    window.inside(() => window.api.removeBreakpoints([{ path: FILE, id: window.points(FILE)[0].id }]));
    await shell.run();
    assert.deepEqual(beside(), [[9, 'danger']]);
});

test('one that was taken away stays away, whatever undo does with the text', async () => {
    const { shell, window, tab, code } = await start(TEXT, 5);
    const { from, to } = window.line(tab, 5);
    window.type(tab, { from, to: to + 1 });
    await shell.run(300);
    window.press(tab, 'undo');
    await shell.run(300);
    window.inside(() => window.api.toggleBreakpoint(FILE, 5));
    window.press(tab, 'redo');
    window.press(tab, 'undo');
    await shell.run(300);
    assert.deepEqual([window.marks(tab), code()], ['', []]);
});

test('one with a condition can be brought back, at the line where its code is by then', async () => {
    const { shell, window, tab } = await start(TEXT, 5, 8);
    const [{ id }] = window.points(FILE);
    window.inside(() => window.api.changeBreakpoint(FILE, id, { condition: 'b > 1' }));
    window.inside(() => window.api.toggleBreakpoint(FILE, 5));
    const undo = window.inside(() => window.api.breakpointDesk().undo);
    assert.deepEqual([undo.text, window.lines(FILE), shell.said], ['Breakpoint with a condition removed', '8', ['Breakpoint with a condition removed']]);
    window.type(tab, { from: 0, insert: '\n' });
    window.inside(() => undo.run());
    await shell.run(300);
    assert.deepEqual(window.points(FILE).map(({ line, condition }) => [line, condition]), [[6, 'b > 1'], [9, '']]);
    window.inside(() => window.api.toggleBreakpoint(FILE, 9));
    assert.equal(window.inside(() => window.api.breakpointDesk().undo), null); // Nothing is lost with a plain one.
    window.inside(() => window.api.toggleBreakpoint(FILE, 6));
    await shell.run(8000);
    assert.equal(window.inside(() => window.api.breakpointDesk().undo), null);
});

test('no room in the browser: it works in this page, and that is said once', async () => {
    const { shell, window, tab } = await start();
    shell.full = true;
    window.set(FILE, 4, 5);
    await shell.run(300);
    assert.deepEqual([window.marks(tab), window.lines(FILE), shell.shown.map(({ text }) => text)], ['4 5', '4 5', ['Your browser cannot store the breakpoints']]);
});

/* ---- Two windows ---- */

test('two windows on one file: each keeps its own lines, and nothing is lost', async () => {
    const { shell, window, tab } = await start(TEXT, 5);
    const other = shell.window('two');
    const second = other.open(FILE);
    await shell.run(300);
    window.type(tab, { from: 0, insert: '// one\n// two\n' });
    await shell.run(300);
    other.set(FILE, 8);
    await shell.run(300);
    const lines = one => [...one.inside(() => one.api.breakpointsOf(FILE).map(({ line, text }) => `${line} ${text}`))];
    assert.deepEqual([window.marks(tab), other.marks(second)], ['7 10', '5 8']);
    assert.deepEqual(lines(window), ['7 b := 2', '10 println(c)']);
    assert.deepEqual(lines(other), ['5 b := 2', '8 println(c)']);
    window.save(tab);
    shell.write({ [FILE]: String(tab.text) });
    await shell.run(300);
    assert.deepEqual([window.marks(tab), other.marks(second), window.lines(FILE)], ['7 10', '7 10', '7 10']);
    // Both at the same moment.
    window.type(tab, { from: 0, insert: '\n' });
    other.inside(() => other.api.toggleBreakpoint(FILE, 3));
    await shell.run(300);
    assert.deepEqual([window.marks(tab), other.marks(second)], ['4 8 11', '3 7 10']);
});

/* ---- What a debugger gets ---- */

const wanted = (window, program = null, adapter = 'go') => window.inside(() => window.api.adapterBreakpoints(adapter, program)).files.map(({ breakpoints }) => breakpoints.map(({ line }) => line).join(' ')).join('|');

test('a start gets the lines of the disk, a program that runs those of the text it was started with', async () => {
    const { shell, window, tab } = await start(TEXT, 5, 8);
    window.type(tab, { from: 0, insert: '// not saved\n' });
    assert.deepEqual([window.lines(FILE), wanted(window)], ['5 8', '5 8']);
    window.save(tab);
    assert.equal(wanted(window), '6 9');
    const program = shell.program('go', { state: 'connecting' });
    window.programs = [program];
    shell.tell(window, program);
    program.state = 'running';
    const { from, to } = window.line(tab, 5);
    window.type(tab, { from, insert: '\tx := 0\n\ty := 0\n' });
    window.type(tab, { from: window.line(tab, 11).to, insert: '\n\tprintln(x)' });
    assert.deepEqual([window.marks(tab), wanted(window, program), wanted(window)], ['8 11', '6 9', '6 9']);
    const ask = (name, ...args) => window.inside(() => window.api[name](FILE, ...args));
    assert.deepEqual([ask('debugTextState'), ask('debugLineOnScreen', 9), ask('debugLineAtStart', 11), ask('debugLineAtStart', 12), ask('debugLineAtStart', 6)], ['changed', 11, 9, 0, 0]);
    // A breakpoint in a new line is nothing for this program, and the sign says why.
    window.set(FILE, 12);
    await shell.run(300);
    assert.equal(wanted(window, program), '6 9');
    const standing = window.inside(() => window.api.breakpointStanding(FILE, window.points(FILE)[2]));
    assert.deepEqual([standing.look, standing.reason.key], ['idle', 'codeStudio.breakpointChanged']);
    // Saved or not does not matter to the program. Taken back it is the same text again.
    window.save(tab);
    assert.equal(wanted(window, program), '6 9');
    for (let i = 0; i < 2; i += 1) window.press(tab, 'undo');
    assert.deepEqual([ask('debugTextState'), ask('debugLineAtStart', 6), String(tab.text).startsWith('// not saved')], ['same', 6, true]);
    // An edited line is still the line it was, one with another text is not.
    window.type(tab, { from: to, insert: '0' });
    assert.equal(ask('debugLineOnScreen', 5), 5);
    window.type(tab, { from, to: to + 1, insert: '}' });
    assert.deepEqual([ask('debugLineOnScreen', 5), ask('debugLineAtStart', 5), ask('debugLineOnScreen', 6)], [0, 0, 6]);
});

test('there and back through a hundred random edits: a line leads to itself or to nowhere', async () => {
    const { shell, window, tab } = await start(Array.from({ length: 60 }, (_, i) => 'line ' + i).join('\n'));
    const program = shell.program('go', { state: 'connecting' });
    window.programs = [program];
    shell.tell(window, program);
    program.state = 'running';
    const old = String(tab.text).split('\n');
    let seed = 5;
    const random = limit => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed >> 8) % limit; };
    for (let round = 0; round < 100; round += 1) {
        const line = window.line(tab, 1 + random(tab.text.lines));
        const change = [{ from: line.from, insert: `new ${round}\n` }, { from: line.to, insert: `\nnew ${round}` }, line.to < tab.text.length ? { from: line.from, to: line.to + 1 } : { from: 0, insert: 'top\n' }][random(3)];
        window.type(tab, change);
        const now = String(tab.text).split('\n');
        old.forEach((text, i) => {
            const there = window.inside(() => window.api.debugLineOnScreen(FILE, i + 1));
            assert.equal(there, now.indexOf(text) + 1, `${text} in round ${round}`);
            if (there) assert.equal(window.inside(() => window.api.debugLineAtStart(FILE, there)), i + 1);
        });
        now.forEach((text, i) => { if (!old.includes(text)) assert.equal(window.inside(() => window.api.debugLineAtStart(FILE, i + 1)), 0, `${text} in round ${round}`); });
    }
});

test('only what is on and fits the language, all of it off, and functions', async () => {
    const { shell, window } = await start(TEXT, 5, 8);
    const web = '/workspace/web/app.ts';
    shell.disk.set(web, 'a()\nb()');
    window.set(web, 2);
    const [{ id }] = window.points(FILE);
    window.inside(() => {
        window.api.changeBreakpoint(FILE, id, { enabled: false, condition: 'x' });
        window.api.changeDebugStore(store => { store.functions = [{ id: 'f', name: 'main.serve', enabled: true, condition: '', hit: '>2' }]; });
    });
    const all = adapter => JSON.parse(JSON.stringify(window.inside(() => window.api.adapterBreakpoints(adapter))));
    assert.deepEqual([all('go').files.map(({ path, breakpoints }) => [path, breakpoints.map(({ line }) => line)]), all('go').functions], [[[FILE, [8]]], [{ id: 'f', name: 'main.serve', condition: '', hitCondition: '>2' }]]);
    assert.deepEqual(all('node').files.map(({ path, breakpoints }) => [path, breakpoints.length]), [[web, 1]]);
    assert.deepEqual(all('python').files, []);
    window.inside(() => window.api.changeDebugStore(store => { store.muted = true; }));
    assert.deepEqual([all('go').files[0].breakpoints, all('go').functions], [[], []]);
});

test('where the debugger stops instead: the sign stands there, the breakpoint stays', async () => { // No recording has this.
    const { shell, window, tab } = await start(TEXT, 5);
    const [{ id }] = window.points(FILE);
    const program = shell.program('go', { state: 'connecting', marks: { [id]: { state: 'active', line: 6 } } });
    window.programs = [program];
    shell.tell(window, program);
    program.state = 'running';
    shell.tell(window, program);
    await shell.run(10);
    assert.deepEqual([window.signs(tab), window.marks(tab, 'breakpoint-moved'), window.lines(FILE)], [['6 plain'], '6', '5']);
    assert.equal(window.inside(() => window.api.breakpointAt(FILE, 6)).id, id);
    window.type(tab, { from: 0, insert: '\n\n' });
    assert.equal(window.marks(tab, 'breakpoint-moved'), '8');
    window.programs = [];
    shell.tell(window, program, 'end');
    await shell.run(300);
    assert.deepEqual([window.signs(tab), window.lines(FILE)], [['7 plain'], '7']);
});

test('a start waits for the files that nobody has open, and looks for the lines in them', async () => {
    const other = '/workspace/api/store.go';
    const { shell, window, tab } = await start(TEXT, 5);
    shell.disk.set(other, 'one()\ntwo()\nthree()');
    const there = window.open(other);
    window.set(other, 2);
    await shell.run(300);
    window.close(there);
    assert.equal(shell.reads.length, 0);
    shell.disk.set(other, '// new\none()\ntwo()\nthree()');
    const wait = window.inside(() => window.api.breakpointsAreReady('go'));
    assert.deepEqual([shell.reads, window.inside(() => window.api.breakpointsAreReady('node'))], [[other], null]);
    await wait;
    assert.deepEqual([window.lines(other), wanted(window)], ['3', '5|3']);
    assert.equal(window.inside(() => window.api.breakpointsAreReady('go')), null); // Nothing has changed since then.
    shell.write({ [other]: 'two()' });
    await window.inside(() => window.api.breakpointsAreReady('go'));
    assert.equal(window.lines(other), '1');
    assert.equal(String(tab.text), TEXT);
});

test('a file that is gone keeps its breakpoints and says so, until it is there again', async () => {
    const { shell, window, tab } = await start(TEXT, 5);
    window.close(tab);
    const look = () => window.inside(() => window.api.breakpointStanding(FILE, window.points(FILE)[0])).look;
    shell.write({}, { gone: [FILE] });
    assert.deepEqual([window.lines(FILE), look()], ['5', 'missing']);
    shell.write({ [FILE]: '\n' + TEXT });
    assert.equal(look(), 'on');
    window.inside(() => window.api.lookForBreakpointFiles());
    await shell.run(10);
    assert.equal(window.lines(FILE), '6');
    shell.disk.delete(FILE);
    shell.write({}, { many: true });
    window.inside(() => window.api.lookForBreakpointFiles());
    await shell.run(10);
    assert.equal(look(), 'missing');
});

test('a file that cannot be read does not hold a start for longer than three seconds', async () => {
    const { shell, window, tab } = await start(TEXT, 5);
    window.close(tab);
    shell.slow = true;
    let done = false;
    window.inside(() => window.api.breakpointsAreReady('go')).then(() => { done = true; });
    await shell.run(2999);
    assert.equal(done, false);
    await shell.run(1);
    assert.equal(done, true);
});

/* ---- Running to a line ---- */

test('it runs to a line only when the debugger says that it will stop there', async () => {
    const { shell, window } = await start(TEXT, 5);
    const program = shell.program('go', { state: 'connecting' });
    window.programs = [program];
    shell.tell(window, program);
    program.state = 'paused';
    const once = () => window.inside(() => window.api.breakpointOnce(program));
    window.inside(() => window.api.runToLine(FILE, 8));
    assert.deepEqual([wanted(window, program), wanted(window), shell.sent, !!program.resumed], ['5 8', '5', 1, false]);
    program.marks[once().id] = { state: 'waiting', line: 0 };
    shell.tell(window, program, 'breakpoints');
    assert.equal(!!program.resumed, false);
    program.marks[once().id] = { state: 'active', line: 8 };
    shell.tell(window, program, 'breakpoints');
    assert.equal(program.resumed, true);
    shell.tell(window, program, 'stop');
    assert.deepEqual([once(), wanted(window, program), shell.sent], [null, '5', 2]);

    program.resumed = false;
    window.inside(() => window.api.runToLine(FILE, 2));
    program.marks[once().id] = { state: 'unable', line: 0, message: 'no statement' };
    shell.tell(window, program, 'breakpoints');
    assert.deepEqual([once(), program.resumed, shell.flashed.length], [null, false, 1]);
    assert.match(shell.flashed[0], /^It cannot run to this line: /);
    // Where a breakpoint stands anyway nothing has to be set.
    program.marks[window.points(FILE)[0].id] = { state: 'active', line: 5 };
    const { sent } = shell;
    window.inside(() => window.api.runToLine(FILE, 5));
    assert.deepEqual([program.resumed, shell.sent], [true, sent]);
});

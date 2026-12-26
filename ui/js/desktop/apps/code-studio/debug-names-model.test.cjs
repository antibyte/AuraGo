// Which expressions only read, and which variable a name means, on the syntax trees that the editor has.
// Run: node --test ui/js/desktop/apps/code-studio/debug-names-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { Text } = require('@codemirror/state');
const { goLanguage } = require('@codemirror/lang-go');
const { pythonLanguage } = require('@codemirror/lang-python');
const { javascriptLanguage, tsxLanguage } = require('@codemirror/lang-javascript');

const own = { exports: {} };
new Function('module', 'window', fs.readFileSync(path.join(__dirname, 'debug-names-model.js'), 'utf8'))(own);
const NAMES = own.exports;
const SAMPLES = path.join(__dirname, '../../../../testdata/code-studio-debug/workspace');
const PARSERS = { go: goLanguage.parser, python: pythonLanguage.parser, js: javascriptLanguage.parser, tsx: tsxLanguage.parser };

// "|" in the text stands before the letter below the pointer, "[[" and "]]" stand around what is selected.
function textOf(language, marked) {
    const at = marked.indexOf('|');
    const open = marked.indexOf('[[');
    const close = marked.lastIndexOf(']]');
    const selected = open >= 0 && close > open;
    const text = selected ? marked.slice(0, open) + marked.slice(open + 2, close) + marked.slice(close + 2) : at < 0 ? marked : marked.slice(0, at) + marked.slice(at + 1);
    const doc = Text.of(text.split('\n'));
    return {
        text, doc, tree: PARSERS[language].parse(text), language: language === 'tsx' ? 'js' : language,
        pos: selected ? open + 1 : at, side: 1, selection: selected ? { from: open, to: close - 2 } : null
    };
}

function hover(language, marked) {
    const found = NAMES.readOnlyAt(textOf(language, marked));
    return found && found.text;
}

const inGo = line => `package a\nfunc f() {\n\t${line}\n}\n`;

test('names, members, literal and simple indexes are read', () => {
    assert.equal(hover('go', inGo('x := s|at')), 'sat');
    assert.equal(hover('go', inGo('x := sat.Se|en')), 'sat.Seen');
    assert.equal(hover('go', inGo('x := s|at.Seen')), 'sat');
    assert.equal(hover('go', inGo('x := list[1|]')), 'list[1]');
    assert.equal(hover('go', inGo('x := m["ke|y"].Name')), 'm["key"]');
    assert.equal(hover('go', inGo('x := m["key"].Na|me')), 'm["key"].Name');
    assert.equal(hover('go', inGo('x := list[|i]')), 'i');
    assert.equal(hover('go', inGo('x := list[i|]')), 'list[i]');
    assert.equal(hover('go', inGo('list[i].Na|me = "x"')), 'list[i].Name');
    assert.equal(hover('go', inGo('n|ew := 1')), 'new');
    assert.equal(hover('js', 'a?.b?.|c'), 'a?.b?.c');
    assert.equal(hover('js', 'this.#co|unt'), 'this.#count');
    assert.equal(hover('js', 'th|is.x'), 'this');
    assert.equal(hover('js', 'a?.[0|]'), 'a?.[0]');
    assert.equal(hover('js', 'const { fi|rst } = a'), 'first');
    assert.equal(hover('js', 'const o = { sh|ort }'), 'short');
    assert.equal(hover('js', '`x${na|me}`'), 'name');
    assert.equal(hover('python', 'x = a["k"].na|me\n'), 'a["k"].name');
    assert.equal(hover('python', 'x = a[i].na|me\n'), 'a[i].name');
    assert.equal(hover('python', 'def f(da|ta, more=1): pass\n'), 'data');
    // Spaces and line ends of the text do not come along.
    assert.equal(hover('js', 'a\n  .b\n  .|c'), 'a.b.c');
});

test('what could change something is never read', () => {
    const refused = {
        go: ['ru|n()', 's.mu.Lo|ck()', 'x := list[ne|xt()]', 'x := list[next()|]', 'x := list[next()].Na|me', 'x := |<-ch', 'x := a |+ b', 'x |= 1', 'x|=1', 'run|()', 'x := "te|xt"', 'x := Sat{Na|me: n}',
            'x := v.(ty|pe)', 'var x St|ore', 'x := (*p).na|me', 'x := list[a.b|]', 'x := list[1:|2]', 'x := list[1:2]|', 'go wo|rk()', 'x := Max[in|t](a)', '// na|me'],
        js: ['ru|n()', 'a.ru|n()', 'a?.ru|n()', 'a.b?.|()', 'new Fo|o()', 'new a.Fo|o(1)', 'ta|g`x`', 'a.ta|g`x${b}`', 'a[b(|)]', 'a[b()|]', 'a[b()].na|me', 'a /* c */ .|b', 'a[`k|`]', 'a[b.c|]', 'a[i++|]', '`te|xt`',
            'aw|ait a', 'a |= 1', 'a+|+', 'dele|te a.b', 'f().na|me', '(a, b).na|me', 'a.b().na|me', 'function na|me() {}', 'class Na|me {}', 'x = { ke|y: 1 }', 'import na|me from "x"', 'la|bel: for (;;) {}', 'imp|ort("x")', 'super.na|me',
            '"te|xt".length', 'x = function na|me() {}'],
        python: ['ru|n()', 'a.ru|n()', 'f(ke|y=a)', 'a[f(|)]', 'a[f()|]', 'a[f()].na|me', 'a[-1|]', 'a[1:|2]', 'a[f"x|"]', 'x |= 1', 'await| b', 'x: in|t = 1', 'def na|me(): pass', 'class Na|me: pass', 'import o|s', '@pro|perty\ndef f(): pass',
            'def f(a=de|fault): pass', '(n := f()).na|me', 'f"te|xt"', 'lam|bda: 1'],
        tsx: ['const a: Na|me = 1', 'a!.na|me', 'a as Na|me', '<di|v a={b}/>', 'interface Na|me {}', 'f<Ty|pe>(a)']
    };
    Object.entries(refused).forEach(([language, texts]) => texts.forEach(text => {
        assert.equal(hover(language, language === 'go' ? inGo(text) : text + '\n'), null, `${language}: ${text}`);
    }));
    assert.equal(hover('js', `${'a.'.repeat(200)}|a`), null, 'an endless expression');
    assert.equal(hover('js', 'a.b.|'), null, 'one that is not finished');
});

test('a selection counts only as a whole expression that reads', () => {
    assert.equal(hover('go', inGo('x := [[sat.Seen]]')), 'sat.Seen');
    assert.equal(hover('go', inGo('x := [[ sat.Seen ]]')), 'sat.Seen');
    assert.equal(hover('go', inGo('x := [[sat]].Seen')), 'sat');
    assert.equal(hover('js', '[[a["b"]]].c'), 'a["b"]');
    assert.equal(hover('js', 'x = [[a?.b]]'), 'a?.b');
    // A piece of a word is that word.
    assert.equal(hover('js', 'x = nu[[mbe]]rs'), 'numbers');
    const refused = {
        js: ['[[f()]]', '[[a.f()]]', '[[x = 1]]', '[[a + b]]', '[[await a]]', '[[a, b]]', '[[numbers.push(1)]]', '[[a?.b()]]', '[[a[b()]]]', '[[tag`x`]]', '[[`${f()}`]]', '[[new Foo]]', '[[a++]]', '[[!a]]', '[[a; b]]', '[[delete a.b]]',
            '[[a /* c */ .b]]', '[[a /* f() */]]', '[[a // c\n.b]]', '[[(a)]]', '[[a.b = 1]]', '[[a ? b : c]]', '[[() => a]]', '[[{ a }]]', '[[import("x")]]', '[[a.b.]]', '[[a.b]]()'],
        python: ['[[f()]]', '[[x = 1]]', '[[a + b]]', '[[(x := 1)]]', '[[a[f()]]]', '[[f"{f()}"]]', '[[await a]]', '[[not a]]', '[[a, b]]', '[[[n for n in a]]]', '[[lambda: a]]'],
        go: ['[[f()]]', '[[x = 1]]', '[[a + b]]', '[[<-ch]]', '[[*p]]', '[[&a]]', '[[a.(T)]]', '[[x++]]', '[[a[f()]]]', '[[func() {}]]']
    };
    Object.entries(refused).forEach(([language, texts]) => texts.forEach(text => {
        assert.equal(hover(language, language === 'go' ? inGo(text) : text + '\n'), null, `${language}: ${text}`);
    }));
});

function uses(language, text, line, frame = {}) {
    const doc = Text.of(text.split('\n'));
    const tree = PARSERS[language].parse(text);
    const place = NAMES.placeOf({ tree, doc, language, line, ...frame });
    return NAMES.usesUpTo({ tree, doc, language, place, line }).map(use => `${use.line}${use.head ? ' head' : ''}${use.defines ? ' defines' : ''} ${use.paths.map(NAMES.pathText).join(' ')}`);
}

const sample = name => fs.readFileSync(path.join(SAMPLES, name), 'utf8').replaceAll('\r\n', '\n');

test('the names of a function up to the line of the stop', () => {
    const store = sample('orbit/internal/store/store.go');
    assert.deepEqual(uses('go', store, 44), ['40 s', '40 head sat', '41 s s.mu', '42 s s.mu', '43 sat sat.Seen', '43 time', '43 time time.UTC', '44 s s.sats', '44 sat sat.ID', '44 sat']);
    const script = uses('js', sample('web/src/main.js'), 7);
    assert.ok(script.includes('4 head id') && script.includes('5 defines satellite') && script.includes('7 satellite') && script.includes('5 altitudes'), script.join('\n'));
    assert.ok(!script.some(use => use.startsWith('2 ')), script.join('\n'));
    const python = uses('python', sample('py/main.py'), 18);
    assert.deepEqual(python, ['17 head satellites', '17 head satellite', '18 satellites', '18 satellite satellite.ident', '18 satellite']);
});

test('a name that means something else is left out', () => {
    const go = uses('go', `package a
func f(x int) {
	if true {
		x := "inner"
		_ = x
	}
	func(x bool) { _ = x }(true)
	for _, x := range list {
		_ = x
	}
	switch y := v.(type) {
	case int:
		z := y
		_ = z
	case bool:
		z := y
		_ = x
	}
}
`, 17);
    assert.deepEqual(go, ['2 head x', '8 list', '11 defines y', '11 v', '13 y', '16 defines z', '16 y', '17 x'], go.join('\n'));
    const js = uses('js', `function f(x) {
  { const x = 'inner'; use(x); }
  [1].map(x => x + 1);
  for (const x of [1]) use(x);
  try { use(x); } catch (x) { use(x); }
  if (x) { var late = 1; }
  return x + late;
}`, 7);
    assert.deepEqual(js, ['1 head x', '5 x', '6 x', '6 defines late', '7 x', '7 late'], js.join('\n'));
    const python = uses('python', `n = 1
def f(a, b=n, *rest, c: int = 2):
    global n
    squares = [n * n for n in a if n]
    pairs = {a: b for a, b in rest}
    big = [y := 1 for _ in a]
    for i, (j, k) in a:
        print(i, j, k, key=n)
    with open(a) as file: pass
    x = lambda a: a
    return y
`, 11);
    assert.ok(python.includes('4 a') && python.includes('8 n') && python.includes('6 defines y') && python.includes('11 y') && python.includes('7 i') && python.includes('9 defines file'), python.join('\n'));
    assert.ok(!python.some(use => /^4 (?:defines )?n|^5 (?:defines )?[ab]$|^10 a|key|^2 n/.test(use)), python.join('\n'));
});

test('one variable at two places', () => {
    const same = (language, marked, name) => {
        const [first, second, third] = marked.split('|');
        const text = first + second + third;
        const doc = Text.of(text.split('\n'));
        return NAMES.isSameVariable({ tree: PARSERS[language].parse(text), doc, language, name, a: first.length, b: (first + second).length });
    };
    const go = 'package a\nvar total int\nfunc f(sat int) {\n\t_ = |sat\n}\nfunc g(sat int) {\n\t|_ = sat\n}\n';
    assert.equal(same('go', go, 'sat'), false, 'the parameter of another function');
    assert.equal(same('go', go, 'total'), true, 'a global one');
    assert.equal(same('go', 'package a\nfunc f(sat int) {\n\t_ = |sat\n}\nfunc g() {\n\t|_ = 1\n}\n', 'sat'), false);
    assert.equal(same('go', 'package a\nfunc f(x int) {\n\tgo func() { _ = |x }()\n\t|_ = x\n}\n', 'x'), true, 'a function inside sees the ones outside');
    assert.equal(same('go', 'package a\nfunc f(x int) {\n\tgo func(x int) { _ = |x }(x)\n\t|_ = x\n}\n', 'x'), false);
    assert.equal(same('go', 'package a\nfunc f(|x int) {\n\t|_ = x\n}\n', 'x'), true, 'at the head');
    const both = (first, second) => same('go', `package a\nfunc f() {\n\t${first}\n\tprintln(ok)\n}\nfunc g() {\n\t${second}\n}\n`, 'ok');
    assert.equal(both('_, |ok := m[1]', '|println()'), false, 'where another function defines it');
    assert.equal(both('_, |ok := m[1]\n\t|println()', 'println()'), true, 'where it is defined, seen from below');
    assert.equal(both('ok := 1\n\t_, |ok := m[1]\n\t|println()', 'println()'), true, 'the second := of a block takes the same one');
    assert.equal(same('js', 'let x = 1;\nfunction f() { { let x = 2; |x; } |x; }', 'x'), false);
    assert.equal(same('python', 'def f(|a):\n    b = 1\n    |return a\n', 'a'), true);
    assert.equal(same('python', 'q = 1\ndef f():\n    global q\n    |q = 2\ndef g():\n    |print(q)\n', 'q'), true);
    assert.equal(same('python', 'class A:\n    x = 1\n    def f(self):\n        |return x\n    |y = x\n', 'x'), false, 'a method does not see the names of its class');
});

test('the function in one line', () => {
    const text = 'package a\nfunc List() {\n\tsort.Slice(out, func(i, j int) bool { return out[i].A > out[j].A })\n\treturn\n}\n';
    assert.deepEqual(uses('go', text, 3, { name: 'store.(*Store).List.func1' }).filter(use => /head/.test(use)), ['3 head i', '3 head j']);
    assert.ok(uses('go', text, 3, { name: 'store.(*Store).List' }).includes('3 out'));
    assert.ok(!uses('go', text, 3, { name: 'store.(*Store).List' }).some(use => /head|\bi\b/.test(use)));
    const js = 'const twice = list.map(n => n * 2);\n';
    assert.deepEqual(uses('js', js, 1, { column: 29, name: '<anonymous>' }), ['1 head n', '1 n']);
    assert.deepEqual(uses('js', js, 1, { column: 1 }), ['1 defines twice', '1 list']);
    assert.deepEqual(uses('python', 'x = [n * n for n in a]\n', 1, { column: 1, name: '<listcomp>' }).filter(use => / n/.test(use)).length, 3);
    // In the line with "def" the function is made, it does not run.
    assert.deepEqual(uses('python', 'a = 1\ndef f(a):\n    return a\n', 2, { column: 1, name: '<module>' }), ['1 defines a']);
});

test('it stays fast in a file of 20,000 lines', () => {
    const functions = Array.from({ length: 2000 }, (_, i) => `func part${i}(sat Satellite, n int) int {\n\ttotal := n\n\tfor i := 0; i < n; i++ {\n\t\ttotal += sat.Altitude * i\n\t\tif total > 1000 {\n\t\t\ttotal = 0\n\t\t}\n\t}\n\treturn total + sat.ID\n}`).join('\n');
    const text = `package a\n${functions}\nfunc long(sat Satellite) {\n${'\tuse(sat.Altitude, sat.ID, sat.Name)\n'.repeat(5000)}}\n`;
    const doc = Text.of(text.split('\n'));
    const tree = PARSERS.go.parse(text);
    const time = line => {
        const times = [];
        for (let i = 0; i < 9; i++) {
            const start = performance.now();
            const place = NAMES.placeOf({ tree, doc, language: 'go', line });
            assert.ok(NAMES.usesUpTo({ tree, doc, language: 'go', place, line }).length > 5);
            times.push(performance.now() - start);
        }
        return times.sort((a, b) => a - b)[4];
    };
    // The bound is wide, because the machine of a test may have other things to do. In the browser it is measured.
    assert.ok(time(19991) < 40, 'a short function');
    assert.ok(time(24990) < 60, 'a function of 5,000 lines');
});

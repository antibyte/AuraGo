// Which lines are one simple command for the debugger, and that its words are those of a real shell.
// Run: node --test ui/js/desktop/apps/code-studio/debug-shell-line.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { spawnSync } = require('node:child_process');
const { pureModel } = require('./commands.fixture.cjs');

const LINE = pureModel('debug-shell-line.js');
const readShellLine = line => {
    const { env, ...rest } = LINE.readShellLine(line);
    return JSON.parse(JSON.stringify(env ? { env, ...rest } : rest));
};

const NBSP = String.fromCodePoint(0xa0);
const WIDE = String.fromCodePoint(0x3000);
const RLO = String.fromCodePoint(0x202e);
const BS = String.fromCharCode(92);

// Lines that are one simple command. Every one of them also goes through a real shell, see below.
const SIMPLE = [
    ['p run ./cmd/orbit --all "a b"', ['p', 'run', './cmd/orbit', '--all', 'a b']],
    [`p "it's" 'say "hi"' "say ${BS}"hi${BS}""`, ['p', "it's", 'say "hi"', 'say "hi"']],
    [`p 'a'${BS}''b' "a"'b'c`, ['p', "a'b", 'abc']],
    ["p '' \"\" ''\"\"", ['p', '', '', '']],
    [`p a${BS} b ${BS}$HOME '$HOME' "${BS}$HOME" "${BS}${BS}" "${BS}n"`, ['p', 'a b', '$HOME', '$HOME', '$HOME', BS, BS + 'n']],
    [`p "a${BS}\nb" c${BS}\nd ${BS}\n  e`, ['p', 'ab', 'cd', 'e']],
    ['p -- -c -x --out=- -', ['p', '--', '-c', '-x', '--out=-', '-']],
    ['p -c', ['p', '-c']],
    [`p a${NBSP}b ${WIDE}c d${RLO}e`, ['p', `a${NBSP}b`, `${WIDE}c`, `d${RLO}e`]],
    ['p "Grüße an Jürgen" ./Mein\\ Ordner/größe.py', ['p', 'Grüße an Jürgen', './Mein Ordner/größe.py']],
    ["p '\n' \"two\nlines\"", ['p', '\n', 'two\nlines']],
    ['  \t p\ta   b \n', ['p', 'a', 'b']],
    ['p a # the rest is a remark && rm -rf /', ['p', 'a']],
    ['p a#b x=#1', ['p', 'a#b', 'x=#1']],
    ['# first\np a\n# last\n\n', ['p', 'a']],
    ['p a=b "c=d" 1=2', ['p', 'a=b', 'c=d', '1=2']],
    ['p HEAD~1 a~ ./~x x=~y', ['p', 'HEAD~1', 'a~', './~x', 'x=~y']],
    ["p '~' \"*.py\" 'a?' '[a]' '{a,b}'", ['p', '~', '*.py', 'a?', '[a]', '{a,b}']],
    ['p {} {a} [ ] a] {a b}', ['p', '{}', '{a}', '[', ']', 'a]', '{a', 'b}']],
    ['p tests/test_main.py::test_far[535-True]', ['p', 'tests/test_main.py::test_far[535-True]']],
    ['p "100$" a$ $ "$ x" %s ^a !', ['p', '100$', 'a$', '$', '$ x', '%s', '^a', '!']],
    ["p '`id`' '$(id)' '${x}' 'a;b|c&d<e>f'", ['p', '`id`', '$(id)', '${x}', 'a;b|c&d<e>f']],
    ['p a\r', ['p', 'a\r']],
    ["p if then 'for' done", ['p', 'if', 'then', 'for', 'done']],
    ['A=1 p A=2', ['p', 'A=2'], { env: { A: '1' } }],
    ['A="x y" B=\'"\' C= D=a\\ b p', ['p'], { env: { A: 'x y', B: '"', C: '', D: 'a b' } }],
    ['A=* B=[a] C={a,b} D=a=b E=? p', ['p'], { env: { A: '*', B: '[a]', C: '{a,b}', D: 'a=b', E: '?' } }],
    ['A=1 A=2 p', ['p'], { env: { A: '2' } }],
    [`A=a${NBSP}b PATHS="~/x:~/y" p`, ['p'], { env: { A: `a${NBSP}b`, PATHS: '~/x:~/y' } }]
];

const REFUSED = [
    ['cd web && npm run dev', '&&'], ['a || b', '||'], ['a | b', '|'], ['a; b', ';'], ['a &', '&'], ['a > out', '>'], ['a 2>&1', '>&'], ['a >> x', '>>'], ['a < in', '<'], ['a << E', '<<'],
    ['(a)', '('], ['a $(id)', '$('], ['a `id`', '`'], ['a "`id`"', '`'], ['a "$(id)"', '$('], ['a $HOME/x', '$HOME'], ['a "$HOME"', '$HOME'], ['a ${HOME:-x}', '${HOME:-x}'], ['a $1', '$1'], ['a $$', '$$'], ['a $?', '$?'], ['a "$@"', '$@'],
    ["a $'x\\ny'", "$'"], ['a $"x"', '$"'], ['a $[1+2]', '$['], ['a *.py', '*'], ['a file?', '?'], ['a [ab].py', '[ab]'], ['a {b,c}', '{b,c}'], ['a x{1..3}', '{1..3}'], ['~/bin/a', '~'], ['a ~', '~'], ['a ~/x', '~'], ['A=~/x a', '~'], ['P=x:~/y a', '~'],
    ['if true', 'if'], ['! a', '!'], ['{ a', '{'], ['while', 'while'], ['time a', 'time'], ['A+=1 a', 'A+='], ['A=$B a', '$B'], ['a \0', '\\0'], ["a '\0'", '\\0'], ['a \\\0', '\\0']
];

test('one simple command becomes the words the shell would hand over', () => {
    SIMPLE.forEach(([line, words, { env = {} } = {}]) => assert.deepEqual(readShellLine(line), { env, words }, JSON.stringify(line)));
    assert.deepEqual(readShellLine('A=1 B=2'), { env: { A: '1', B: '2' }, words: [] });
    assert.deepEqual(Array.from(Object.keys(LINE.readShellLine('__proto__=1 a').env)), ['__proto__']);
});

test('what only a shell can do is a no that names the sign', () => {
    REFUSED.forEach(([line, part]) => assert.deepEqual(readShellLine(line), { no: 'part', part }, JSON.stringify(line)));
    ['a\nb', 'a\n\n  b c', 'A=1\na', 'a # x\nb', 'a\n&& b'].forEach(line => assert.deepEqual(readShellLine(line), { no: 'lines', part: '' }, JSON.stringify(line)));
    [["a 'b", "'"], ['a "b', '"'], ['a "b\\"', '"'], ['a \\', '\\']].forEach(([line, part]) => assert.deepEqual(readShellLine(line), { no: 'open', part }, JSON.stringify(line)));
    ['', '  \t', '\n\n', '# only a remark', undefined, null].forEach(line => assert.deepEqual(readShellLine(line), { no: 'empty', part: '' }));
    assert.equal(readShellLine('a ${' + 'x'.repeat(500) + '}').part.length, 40);
});

// The same lines in the shells that are here: the program is printf, so each argument comes back as it arrived. A line that is
// refused is never executed.
test('the words are those of a real /bin/sh', t => {
    // Git for Windows' dash changes Unicode arguments before the script sees them. Its sh is Bash.
    const candidates = process.platform === 'win32' ? [['bash'], ['sh']] : [['dash', 'bash'], ['sh']];
    const shells = candidates.map(some => some.filter(shell => spawnSync(shell, ['-c', 'exit 0']).status === 0)).find(some => some.length) || [];
    if (!shells.length) return t.skip('NOT CHECKED: there is no sh on this computer');
    for (const shell of shells) {
        // As sh does: bash reads some signs in another way when it is called by its own name.
        const run = script => spawnSync(shell, [...(shell === 'bash' ? ['--posix'] : []), '-c', script], { encoding: 'utf8' }).stdout;
        for (const [line, words, { env = {} } = {}] of SIMPLE) {
            if (line.includes('\r') && shell === 'bash' && process.platform === 'win32') continue; // Git Bash takes it away
            const command = line.replace(/(^|\s)p(?=\s|$)/, '$1cs_words');
            const arrived = run(`cs_words() { for one in "$0" "$@"; do printf '%s\\0' "$one"; done; }\n${command}`).split('\0').slice(1, -1);
            assert.deepEqual(arrived, words.slice(1), `${shell}: ${JSON.stringify(line)}`);
            const names = Object.keys(env);
            if (!names.length) continue;
            const script = line.replace(/(^|\s)p(?=\s|$)/, `$1sh -c '${names.map(name => `printf "%s\\0" "$${name}"`).join('; ')}'`);
            assert.deepEqual(run(script).split('\0').slice(0, -1), names.map(name => env[name]), `${shell}: ${JSON.stringify(line)}`);
        }
    }
    return undefined;
});

// Tests of what the terminal works out without a page. Run: node --test ui/js/desktop/apps/code-studio/terminal-model.test.cjs
const { deepEqual, equal, ok } = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// package.json has "type": "module": run the UMD source in a vm with a fake module, like the other model tests.
const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'terminal-model.js'), 'utf8'), { module: mod, window: {}, URL });
const model = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));
const assert = { deepEqual: (a, b) => deepEqual(json(a), json(b)), equal, ok };

const ESC = String.fromCharCode(27);
const links = text => model.findLinks(text).map(link => (link.url ? link.url : [link.path, link.line, link.column].join('|')));

test('web addresses end where the sentence goes on', () => {
    assert.deepEqual(links('see http://localhost:8080/api/satellites, or (https://example.com/a_(b)?x=1).'),
        ['http://localhost:8080/api/satellites', 'https://example.com/a_(b)?x=1']);
    assert.deepEqual(links('"https://example.com/x" <https://example.com/y>'), ['https://example.com/x', 'https://example.com/y']);
    assert.equal(model.findLinks('javascript:alert(1) ftp://example.com/x data:text/html,x file:///etc/passwd').some(link => link.url), false);
    assert.deepEqual(links('https:// http://'), []);
});

test('an address says where it really leads', () => {
    const says = (url, words) => { const { text, host } = model.describeAddress(url, words); return host ? `${text} -> ${host}` : text; };
    const sign = (...codes) => String.fromCodePoint(...codes);
    // Nothing to add to an address that shows its host.
    for (const url of ['http://localhost:8080/a', 'https://example.com/docs/file.txt?next=other.example', 'https://Example.com:443/', 'http://example.com:80', 'http://127.0.0.1:5173/', 'http://[::1]:3000/x']) assert.equal(says(url, url), url);
    assert.equal(says('https://example.com/a', 'the manual'), 'https://example.com/a');
    assert.equal(says('https://example.com/a', 'example.com'), 'https://example.com/a');
    // A name in front of @, other words, another way of writing.
    assert.equal(says('http://localhost:8080@evil.example/', 'http://localhost:8080@evil.example/'), 'http://localhost:8080@evil.example/ -> evil.example');
    assert.equal(says('http://localhost:8080@evil.example/'), 'http://localhost:8080@evil.example/ -> evil.example');
    assert.equal(says('https://evil.example/login', 'http://localhost:8080/'), 'https://evil.example/login -> evil.example');
    assert.equal(says('http://localhost:9090/', 'http://localhost:8080/'), 'http://localhost:9090/ -> localhost:9090');
    assert.equal(says('https://ex' + sign(0x430) + 'mple.com/'), 'https://ex' + sign(0x430) + 'mple.com/ -> xn--exmple-4nf.com');
    // Signs that turn the rest around, or that nobody sees.
    assert.equal(says('https://evil.example/?' + sign(0x202e) + '/0808:tsohlacol//:ptth' + sign(0x2066, 0x200b, 0x200d, 0xad, 0xfeff, 0x3164), 'x'), 'https://evil.example/?/0808:tsohlacol//:ptth');
    assert.equal(says('https://evil.example/', 'local' + sign(0x200b) + 'host:8080'), 'https://evil.example/ -> evil.example');
    assert.equal(says('no address'), 'no address');
});

test('files with their place, as compilers and test programs print them', () => {
    assert.deepEqual(links('internal/store/store.go:46:12: undefined: errrs'), ['internal/store/store.go|46|12']);
    assert.deepEqual(links('./main.go:7: message'), ['./main.go|7|0']);
    assert.deepEqual(links('web/src/orbit.ts(3,14): error TS2304'), ['web/src/orbit.ts|3|14']);
    assert.deepEqual(links('  File "scripts/seed.py", line 4, in <module>'), ['scripts/seed.py|4|0']);
    assert.deepEqual(links('    at put (/workspace/web/src/orbit.ts:3:1)'), ['/workspace/web/src/orbit.ts|3|1']);
    assert.deepEqual(links('--> src/main.rs:4:9'), ['src/main.rs|4|9']);
    assert.deepEqual(links('store_test.go:12: got 1'), ['store_test.go|12|0']);
});

test('files without a place need a folder or an ending', () => {
    assert.deepEqual(links('see README.md. Then docs/guide.'), ['README.md|0|0', 'docs/guide|0|0']);
    assert.deepEqual(links('ok done -- .. ./ / a.b.c 3.14'), ['a.b.c|0|0']);
    const text = 'x internal/a.go:4:2 y';
    const [link] = model.findLinks(text);
    assert.equal(text.slice(link.start, link.end), 'internal/a.go:4:2');
});

test('a printed name leads to a file that exists', () => {
    const files = ['main.go', 'internal/store/store.go', 'internal/store/store_test.go', 'web/store.go', 'web/index.html'];
    const find = (path, more) => model.resolveFile(path, { files, roots: ['/workspace', '/home/dev/orbit/'], ...more });
    assert.deepEqual(find('internal/store/store.go'), ['internal/store/store.go']);
    assert.deepEqual(find('./main.go'), ['main.go']);
    assert.deepEqual(find('/workspace/main.go'), ['main.go']);
    assert.deepEqual(find('file:///workspace/web/index.html'), ['web/index.html']);
    assert.deepEqual(find('/home/dev/orbit/web/index.html'), ['web/index.html']);
    assert.deepEqual(find('/etc/passwd'), []);
    assert.deepEqual(find('/workspace/../etc/main.go'), []);
    assert.deepEqual(find('../../store/store.go'), ['internal/store/store.go']);
    assert.deepEqual(find('b/internal/store/store.go'), ['internal/store/store.go']);
    assert.deepEqual(find('store_test.go'), ['internal/store/store_test.go']);
    assert.deepEqual(find('store.go'), ['internal/store/store.go', 'web/store.go']);
    assert.deepEqual(find('store.go', { base: 'web' }), ['web/store.go']);
    assert.deepEqual(find('nothing.go'), []);
    assert.deepEqual(find('constructor'), []);
});

test('pasted text cannot press keys or run by itself', () => {
    assert.deepEqual(model.cleanPaste('ls\r\n'), { text: 'ls', lines: 1 });
    assert.deepEqual(model.cleanPaste('a\r\nb\rc\n\td'), { text: 'a\nb\nc\n\td', lines: 4 });
    assert.deepEqual(model.cleanPaste(`x${ESC}[201~rm${String.fromCharCode(3)}`), { text: 'x[201~rm', lines: 1 });
    assert.deepEqual(model.cleanPaste(''), { text: '', lines: 0 });
});

test('a prepared command is one plain line', () => {
    assert.equal(model.plainCommand('  git status '), 'git status');
    for (const bad of ['', 'a\nb', 'a\rb', `a${ESC}[A`, 'a\tb', String.fromCharCode(0x9b) + 'A']) assert.equal(model.plainCommand(bad), '');
});

test('long input goes out in frames that keep every character whole', () => {
    const smile = String.fromCodePoint(0x1f600);
    const text = 'a' + smile.repeat(10);
    const frames = model.splitFrames(text, 4);
    assert.equal(frames.join(''), text);
    assert.ok(frames.every(frame => frame.length <= 4 && !/[\ud800-\udbff]$/.test(frame)));
    assert.deepEqual(model.splitFrames(''), []);
});

test('the prompt is known again after the folder, the branch or the time has changed', () => {
    const same = [
        ['developer@code-studio:/workspace$ ', 'developer@code-studio:/workspace/internal/store$ '],
        ['developer /workspace ', 'developer /workspace/web '],
        ['~/orbit (main) $ ', '~/orbit/web (feature/x) $ '],
        ['[dev@host orbit]$ ', '[dev@host web]$ '],
        ['12:04 dev> ', '12:59 dev> '],
        ['dev@host:~$ ', 'no line break at the enddev@host:~$ '],
        ['dev@host:~$ ', 'dev@host:~$ git st'],
        ['$ ', '$ ']
    ];
    same.forEach(([known, line]) => assert.ok(model.samePrompt(known, line), `${known} | ${line}`));
    const other = [['developer@code-studio:/workspace$ ', ''], ['developer@code-studio:/workspace$ ', '>>> '], ['$ ', 'costs 5 $ '], ['dev@host:~$ ', 'root@other:~# '], ['', '$ ']];
    other.forEach(([known, line]) => assert.ok(!model.samePrompt(known, line), `${known} | ${line}`));
});

// Plays keys and output like terminal.js does.
function play(steps) {
    const activity = model.newActivity();
    const seen = [];
    steps.forEach(([what, ...rest]) => {
        if (what === 'keys') model.activityInput(activity, ...rest);
        else {
            model.activityOutput(activity, rest[1] !== false);
            model.activityRest(activity, rest[0], rest[2]);
        }
        seen.push(activity.running);
    });
    return { activity, seen };
}

test('a program runs from Enter to the next prompt', () => {
    const prompt = 'dev@box:/workspace$ ';
    const { activity, seen } = play([
        ['keys', 'g', prompt], ['output', prompt + 'g', false], ['keys', 'o', prompt + 'g'], ['keys', '\r', prompt + 'go'],
        ['output', prompt + 'go', false], ['output', '', true], ['output', 'listening', true], ['keys', 'x', 'listening'], ['output', prompt, true]
    ]);
    assert.deepEqual(seen, [false, false, false, true, true, true, true, true, false]);
    assert.equal(activity.command, 'go');
});

test('a command sent at once, an empty line, and keys that start nothing', () => {
    const prompt = '$ ';
    assert.deepEqual(play([['keys', "cd '/workspace' && go run .\n", prompt], ['output', '', true], ['output', prompt, true]]).seen, [true, true, false]);
    assert.equal(play([['keys', 'make test\n', prompt]]).activity.command, 'make test');
    assert.deepEqual(play([['keys', '\r', prompt], ['output', prompt, true]]).seen, [true, false]);
    assert.deepEqual(play([['keys', 'ls', prompt], ['keys', '\x03', prompt + 'ls'], ['keys', `${ESC}[200~a\rb${ESC}[201~`, prompt]]).seen, [false, false, false]);
    assert.deepEqual(play([['keys', `${ESC}[1;5R`, ''], ['keys', `${ESC}[I`, '']]).seen, [false, false]);
});

test('full screen programs and other prompts keep running', () => {
    const prompt = 'dev@box:~$ ';
    assert.deepEqual(play([['keys', 'less x\r', prompt], ['output', prompt, true, true], ['output', prompt, true, false]]).seen, [true, true, false]);
    assert.deepEqual(play([['keys', 'python3\r', prompt], ['output', '>>> ', true]]).seen, [true, true]);
    // Typed before the prompt could be seen: any usual prompt counts.
    assert.deepEqual(play([['keys', 'ls\r', ''], ['output', 'a.txt', true], ['output', 'dev$ ', true]]).seen, [true, true, false]);
});

test('the command is known before the shell has shown it, and after keys that change the line', () => {
    const command = (...steps) => {
        const activity = model.newActivity();
        steps.forEach(([keys, line]) => model.activityInput(activity, keys, line));
        return activity.command;
    };
    assert.equal(command(['exit', 'dev$ '], ['\r', 'dev$ ']), 'exit');
    assert.equal(command(['ls', 'dev$ '], ['\x7f', 'dev$ ls'], ['\r', 'dev$ l']), 'l');
    assert.equal(command(['mak', 'dev$ '], ['\t', 'dev$ mak'], ['\r', 'dev$ make all']), 'make all');
    assert.equal(command(['\x1b[A', 'dev$ '], ['\r', 'dev$ go test ./...']), 'go test ./...');
    assert.equal(command(['\x1b[200~go vet\x1b[201~', 'dev$ '], ['\r', 'dev$ go vet']), 'go vet');
});

test('a shell without a screen: half a line is known, a sent one is gone', () => {
    const activity = model.newActivity();
    const typed = data => { model.activityLine(activity, data); return activity.keys; };
    assert.equal(typed('ma'), 'ma');
    assert.equal(typed('ke\x7f'), 'mak');
    assert.equal(typed('e\r'), '');
    assert.equal(typed('one\ntwo'), 'two');
    assert.equal(typed('\x03'), '');
    assert.equal(typed('a\t'), null);
    assert.equal(typed('b'), null);
    assert.equal(typed('\r'), '');
    assert.equal(activity.running, false);
});

test('a command that only looks at files writes none, and everything else may have written some', () => {
    ['ls', ' ls -la src', 'cd ..', 'cat a.txt | grep "x y" | wc -l', 'git status', 'git log --oneline'].forEach(line => assert.equal(model.onlyLooks(line), true, line));
    ['', 'make', 'gofmt -w .', 'echo a > b', 'cat a | tee b', 'ls; rm b', 'cat $(touch b)', 'cd src && touch b', 'git', 'git pull', 'git checkout main', 'FILE=b ls', 'lsx', 'constructor']
        .forEach(line => assert.equal(model.onlyLooks(line), false, line));
});

test('a new shell gets a new number', () => {
    assert.equal(model.nextNumber([]), 1);
    assert.equal(model.nextNumber([1, 3]), 4);
    assert.equal(model.nextNumber([2, 1]), 3);
});

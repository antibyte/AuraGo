// Addresses, the progress of Git and the next step after a failure. The addresses are those of TestCodeStudioCloneAddresses in
// internal/server/code_studio_clone_test.go. The recordings in ui/testdata/code-studio-clone are what Git 2.39 in the image of the
// workspace printed; slow.txt comes over a line of 2 MiB/s. Lines of Git LFS and of a server that packs are written after its
// source, they were not recorded.
// Run: node --test ui/js/desktop/apps/code-studio/clone-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const CLONE = pureModel('clone-model.js', 'hidden-signs.js', 'server-limits.js');
const RUNS = pureModel('run-model.js', 'run-codes.js', 'hidden-signs.js');
const CODES = pureModel('run-codes.js');
const recorded = name => fs.readFileSync(path.join(__dirname, '../../../../testdata/code-studio-clone', name + '.txt'), 'utf8');
const say = label => (label ? label.text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(label.vars[name])) : '');
const SECRET = 's3cr3tT0ken';

const GOOD = {
    'https://github.com/antibyte/AuraGo.git': 'AuraGo', 'HTTPS://github.com/a/b/': 'b', 'https://andi@example.org/a/b': 'b', 'https://example.org:8443/a/my%20repo.git': 'my repo',
    'ssh://git@example.org:2222/a/b.git': 'b', 'git@github.com:antibyte/AuraGo.git': 'AuraGo', 'git@host:repo': 'repo', 'http://127.0.0.1:3000/a/b': 'b', 'http://192.168.1.4/b': 'b',
    'http://[::1]:3000/b': 'b', 'http://gitea/b': 'b', 'http://git.home.arpa/b': 'b'
};
const BAD = {
    clone_url_invalid: ['', '/etc', '../other', 'file:///etc', 'git://example.org/a', 'ftp://example.org/a', 'ext::sh -c touch% /tmp/x', 'ext::sh', 'fd::7', '--upload-pack=touch /tmp/x', '-u',
        'ssh://-oProxyCommand=touch/x', 'ssh://-oProxyCommand=touch@host/x', '-oProxyCommand=touch@host:x', 'git@-oProxyCommand=touch:x', 'git@host:-x', 'https://example.org/a b',
        'https://example.org/a\nb', 'https://example.org/a\0b', 'https://example.org', 'https:\\\\example.org\\a', 'https://example.org/a?x=' + SECRET, 'https://example.org/a#b', 'https://example.org/%zz'],
    clone_credentials_in_url: [`https://user:${SECRET}@example.org/a`, `https://:${SECRET}@example.org/a`, `ssh://user:${SECRET}@example.org/a`, `https://ghp_${SECRET}@github.com/a/b`,
        `https://glpat-${SECRET}@gitlab.com/a/b`, `https://${SECRET}0123456789@example.org/a`],
    clone_http_public: ['http://example.org/a', 'http://8.8.8.8/a', 'http://134744072/a', 'http://0x8080808/a', 'http://169.254.169.254/latest', 'http://lan.example.org/a', 'http://10.0.0.300/a']
};

test('an address may have 2048 bytes', () => {
    const long = (letter, count) => CLONE.readAddress('https://example.org/' + letter.repeat(count)).code;
    assert.deepEqual([long('a', 2028), long('a', 2029), long(String.fromCodePoint(0x5024), 676), long(String.fromCodePoint(0x5024), 677)], ['', 'clone_url_invalid', '', 'clone_url_invalid']);
});

test('the addresses of the server', () => {
    for (const [address, name] of Object.entries(GOOD)) {
        const read = CLONE.readAddress(address);
        assert.deepEqual([read.code, read.name], ['', name], address);
        assert.equal(CLONE.addressHint(address), '', address);
    }
    for (const [code, addresses] of Object.entries(BAD)) for (const address of addresses) assert.equal(CLONE.readAddress(address).code, code, JSON.stringify(address));
    // The server refuses these because of the folder, which the page names itself: the field stays empty.
    for (const address of ['https://example.org/..', 'https://example.org/a/%2e%2e', 'https://example.org/a/.git']) assert.ok(['', '..'].includes(CLONE.readAddress(address).name), address);
});

test('while somebody types, only what is certain is said', () => {
    const typed = ['https://github.com/antibyte/AuraGo.git', 'git@github.com:antibyte/AuraGo.git', 'http://192.168.1.4/b', 'http://example.org', 'ssh://git@example.org:2222/a', 'https://andi@example.org:8443/a'];
    for (const address of typed) for (let end = 1; end <= address.length; end += 1) assert.equal(CLONE.addressHint(address.slice(0, end)), '', address.slice(0, end));
    for (const code of ['clone_credentials_in_url', 'clone_http_public']) {
        for (const address of BAD[code]) assert.equal(CLONE.addressHint(address), code, address);
    }
    for (const address of ['/etc', '../other', 'file:///etc', 'ext::sh', '-u', 'https://example.org/a b']) assert.equal(CLONE.addressHint(address), 'clone_url_invalid', address);
    assert.equal(CLONE.addressHint(`andi:${SECRET}@host:a`), 'clone_credentials_in_url');
    assert.equal(CLONE.addressHint(''), '');
});

test('what somebody copied', () => {
    const cases = {
        'git clone https://github.com/a/b.git': 'https://github.com/a/b.git', '$ git clone --depth 1 "git@github.com:a/b.git" here': 'git@github.com:a/b.git', '<https://example.org/a/b>': 'https://example.org/a/b',
        'https://github.com/a/b/tree/main/src?tab=readme-ov-file': 'https://github.com/a/b', 'https://github.com/a/b#readme': 'https://github.com/a/b', 'https://github.com/a/b.git': 'https://github.com/a/b.git',
        'https://gitlab.com/a/b/c': 'https://gitlab.com/a/b/c', 'https://gitlab.com/a/b/-/tree/main': 'https://gitlab.com/a/b', 'https://example.org/a/b/tree/main': 'https://example.org/a/b/tree/main', 'hello': 'hello', '': ''
    };
    for (const [text, address] of Object.entries(cases)) assert.equal(CLONE.pastedAddress(text), address, text);
});

test('the same repository in another way, only where that is certain', () => {
    const ways = {
        'https://github.com/a/b.git': 'git@github.com:a/b.git', 'git@github.com:a/b.git': 'https://github.com/a/b.git', 'ssh://git@codeberg.org/a/b': 'https://codeberg.org/a/b', 'https://gitlab.com/a/b/c': 'git@gitlab.com:a/b/c',
        'https://example.org/a/b': '', 'git@example.org:a/b': '', 'https://github.com:8443/a/b': '', 'other@github.com:a/b': '', 'https://github.com/a': '', 'https://github.com/a/b%20c': ''
    };
    for (const [address, other] of Object.entries(ways)) assert.equal(CLONE.otherWay(address), other, address);
});

test('a password leaves the address', () => {
    const cases = {
        [`https://andi:${SECRET}@example.org/a`]: 'https://andi@example.org/a', [`https://ghp_${SECRET}@github.com/a/b`]: 'https://github.com/a/b', [`https://:${SECRET}@example.org/a`]: 'https://example.org/a',
        [`https://andi:${SECRET}@with@example.org/a`]: 'https://andi@example.org/a', [`andi:${SECRET}@host:a/b`]: 'andi@host:a/b', [`https://${SECRET}0123456789@example.org/a`]: 'https://example.org/a'
    };
    for (const [address, clean] of Object.entries(cases)) {
        assert.equal(CLONE.withoutCredentials(address), clean);
        assert.notEqual(CLONE.addressHint(clean), 'clone_credentials_in_url', clean);
    }
});

test('names of branches', () => {
    for (const name of ['main', 'release/1.2', 'v1.0', 'grün', ' main ']) assert.ok(CLONE.isBranchName(name), name);
    for (const name of ['', '--upload-pack=x', 'a b', 'a..b', 'a//b', 'a/', 'a.', 'a.lock', 'a@{1}', 'a~1', 'x'.repeat(201)]) assert.ok(!CLONE.isBranchName(name), name);
});

const steps = text => {
    const progress = CLONE.createProgress();
    const seen = [];
    for (const part of text) {
        progress.write(part);
        const view = progress.view();
        if (seen.at(-1) !== view.step) seen.push(view.step);
    }
    progress.end();
    return { seen, view: progress.view() };
};

test('a slow clone, in pieces of any size', () => {
    const text = recorded('slow');
    const whole = steps([text]).view;
    for (const size of [1, 7, 4096]) {
        const { seen, view } = steps(text.match(new RegExp(`[^]{1,${size}}`, 'g')));
        assert.deepEqual(view, whole);
        if (size === 1) assert.deepEqual(seen, ['connect', 'count', 'pack', 'receive']);
    }
    assert.deepEqual([whole.step, whole.percent, whole.size], ['receive', 100, Math.round(8.61 * 1024 * 1024)]);
    // Git writes over its own line, so the end is what somebody would see in a terminal.
    assert.deepEqual(Array.from(whole.lines).map(line => line.replace(/\d+(\.\d+)?/g, 'n')), ["Cloning into 'orbit-slow'...", 'remote: Enumerating objects: n, done.', 'remote: Counting objects: n% (n/n), done.',
        'remote: Compressing objects: n% (n/n), done.', 'remote: Total n (delta n), reused n (delta n), pack-reused n', 'Receiving objects: n% (n/n), n MiB | n MiB/s, done.']);
});

test('the bar only goes forward', () => {
    const progress = CLONE.createProgress();
    let share = 0;
    const lines = [recorded('slow'), 'Resolving deltas:  40% (4/10)\r', 'Resolving deltas: 100% (10/10), done.\n', 'Updating files:   3% (3/100)\r', 'Updating files: 100% (100/100), done.\n', 'Filtering content:  45% (9/20), 12.30 MiB | 1.20 MiB/s\r',
        'remote: Counting objects:   1% (1/90)\r'];
    const said = lines.flatMap(text => text.split(/(?<=[\r\n])/)).map(line => {
        progress.write(line);
        const view = progress.view();
        assert.ok(view.share >= share && view.share <= 1);
        share = view.share;
        return say(CLONE.stepLabel(view, size => (size / 1048576).toFixed(1) + ' MB'));
    });
    for (const sentence of ['Connecting…', 'Counting objects', 'Transferring 100%, 8.6 MB', 'Putting changes together 40%', 'Writing files 3%', 'Getting large files 45%, 12.3 MB']) assert.ok(said.includes(sentence), sentence);
});

test('an empty repository, a warning and foreign text', () => {
    assert.ok(steps([recorded('empty')]).view.empty);
    const { view } = steps(['\x1b[31mremote: Receiving objects:  99% (1/2)\x1b[m\n', 'remote: Welcome' + String.fromCodePoint(0x202e) + '\x07\n', 'warning: redirecting\nhalf']);
    assert.equal(view.step, 'connect'); // a server cannot say how far Git is here
    assert.deepEqual(Array.from(view.lines), ['remote: Receiving objects:  99% (1/2)', 'remote: Welcome••', 'warning: redirecting', 'half']);
    const long = steps(['x'.repeat(100000), '\n', ...Array(30).fill('a line\n')]).view;
    assert.equal(long.lines.length, 20);
    // After a gap the rest of a line is no line.
    const progress = CLONE.createProgress();
    progress.write('Receiving obj');
    progress.gap();
    progress.write('ects:  12% (1/9)\rReceiving objects:  13% (1/9)\r');
    assert.equal(progress.view().percent, 13);
});

test('every code of the server has a sentence, a place and a step', () => {
    const at = (code, address = 'https://github.com/a/b.git') => { const { at: place, steps: list, note, output } = CLONE.nextStep(code, address); return [place, Array.from(list, step => step.id + (step.way ? ':' + step.way : '')).join(' '), !!note, output]; };
    assert.deepEqual(at('clone_auth_required'), ['address', 'sign-in use:ssh', true, false]);
    assert.deepEqual(at('clone_auth_required', 'https://example.org/a/b'), ['address', 'sign-in', true, false]);
    assert.deepEqual(at('clone_auth_required', 'git@github.com:a/b'), ['address', 'use:https', false, false]);
    assert.deepEqual(at('clone_host_key_unknown', 'git@example.org:a/b'), ['address', 'host-key', true, false]);
    assert.deepEqual(at('clone_host_key_changed', 'git@example.org:a/b'), ['address', 'host-key forget-key', true, false]);
    assert.deepEqual(at('clone_ssh_missing', 'git@github.com:a/b'), ['address', 'use:https', false, false]);
    assert.deepEqual(at('clone_ssh_missing', 'git@example.org:a/b'), ['address', '', false, false]);
    assert.deepEqual(at('clone_certificate', 'https://git.lan/a'), ['address', '', true, false]);
    assert.deepEqual(at('clone_certificate'), ['address', '', false, false]);
    assert.deepEqual(at('clone_http_public', 'http://example.org/a'), ['address', 'use:https', false, false]);
    assert.deepEqual(at('clone_http_public', 'http://example.org:3000/a'), ['address', '', false, false]);
    assert.equal(CLONE.nextStep('clone_http_public', 'http://example.org:80/a').steps[0].value, 'https://example.org/a');
    assert.deepEqual(at('clone_credentials_in_url', `https://andi:${SECRET}@example.org/a`), ['address', 'use:clean', false, false]);
    for (const code of ['clone_branch_not_found', 'clone_branch_invalid']) assert.deepEqual(at(code), ['branch', 'default', false, false]);
    for (const code of ['clone_url_invalid', 'clone_not_found', 'clone_redirected', 'clone_protocol_refused']) assert.deepEqual(at(code), ['address', '', false, false]);
    for (const code of ['clone_unreachable', 'clone_interrupted']) assert.deepEqual(at(code), ['', 'retry', false, false]);
    for (const code of ['disk_full', 'permission_denied', 'git_not_installed', 'target_not_empty', 'target_busy', 'invalid_path']) assert.deepEqual(at(code), ['folder', '', false, false]);
    assert.deepEqual(at('network_disabled'), ['', 'settings', false, false]);
    assert.deepEqual(at('network_not_yet'), ['', 'replace', false, false]);
    assert.deepEqual(at('clone_failed'), ['', 'retry', false, true]);
    assert.deepEqual(at('clone_stopped'), ['', '', false, false]);
    for (const code of CODES.codesOf('clone')) assert.ok(CODES.codeLabel(code, 'clone'), code);
});

test('the form never remembers a password, also not a half typed one', () => {
    const kept = CLONE.keepable;
    for (const address of ['https://andi:geheim@github.com/andi/orbit', 'https://andi:geheim@github.com', 'https://andi:geheim', 'https://andi:geh/eim', 'https://andi:12ab', 'andi:geheim', 'andi:geheim@github.com:andi/orbit',
        'https://ghp_geheimgeheimgeheimgeheim@github.com/a/b', 'https://geheim1geheim2geheim3geheim4geheim5geheim6@github.com/a/b']) {
        assert.doesNotMatch(kept(address), /geh|12ab/, address);
    }
    assert.equal(kept('https://andi:1234'), 'https://andi', 'a password of digits');
    for (const address of ['', 'https://github.com/andi/orbit.git', 'git@github.com:andi/orbit.git', 'ssh://git@server:2222/orbit', 'https://server.lan:8443/orbit', 'http://[fd00::1]:3000/a/b', 'https://git', 'github.com/andi']) {
        assert.equal(kept(address), address);
    }
});

test('a stopped clone says when something of it is left', () => {
    assert.equal(CLONE.hasLeftover({ reason: 'The clone was stopped. A part of it can still be in orbit. Clone into this folder again, or delete it.' }), true);
    assert.equal(CLONE.hasLeftover({ reason: 'The clone was stopped.' }), false);
    assert.equal(CLONE.hasLeftover(null), false);
});

test('commands for the terminal', () => {
    assert.equal(CLONE.signInCommand(" https://example.org/it's ", RUNS.shellQuote),
        "git config --get credential.helper || git config --global credential.helper 'cache --timeout=36000'; git ls-remote 'https://example.org/it'\"'\"'s' HEAD");
    assert.equal(CLONE.hostKeyCommand('git@github.com:a/b', RUNS.shellQuote), "ssh -T 'git@github.com'");
    assert.equal(CLONE.hostKeyCommand('ssh://git@example.org:2222/a', RUNS.shellQuote), "ssh -T -p 2222 'git@example.org'");
    assert.deepEqual(['git@github.com:a/b', 'ssh://git@example.org:2222/a', 'ssh://git@example.org:22/a'].map(address => CLONE.forgetKeyCommand(address, RUNS.shellQuote)),
        ["ssh-keygen -R 'github.com'", "ssh-keygen -R '[example.org]:2222'", "ssh-keygen -R 'example.org'"]);
});

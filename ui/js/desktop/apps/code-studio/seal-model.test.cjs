// Run: node --test ui/js/desktop/apps/code-studio/seal-model.test.cjs
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// In this context, because WebCrypto takes only the byte arrays of its own one.
const mod = { exports: {} };
vm.runInThisContext(`(function (module, window) {${fs.readFileSync(path.join(__dirname, 'seal-model.js'), 'utf8')}\n})`)(mod, {});
const S = mod.exports;

const keyOf = (fill, id) => ({ key: Buffer.alloc(32, fill).toString('base64'), id });
const mine = () => S.importKey(webcrypto, keyOf(7, 'aaaaaaaaaaaaaaaa'));
const other = () => S.importKey(webcrypto, keyOf(8, 'bbbbbbbbbbbbbbbb'));
const TEXT = 'package main\n\n// \u00e4\u20ac\u{1f680}\n';

test('only a key of the right size is one, and it cannot be read again', async () => {
    const key = await mine();
    assert.deepEqual([key.texts.extractable, key.names.extractable], [false, false]);
    await assert.rejects(webcrypto.subtle.exportKey('raw', key.texts));
    for (const wrong of [{}, keyOf(1, ''), { key: 'AAAA', id: 'aaaaaaaaaaaaaaaa' }, { ...keyOf(1, 'x y') }]) await assert.rejects(S.importKey(webcrypto, wrong));
});

test('a locked text opens again with its key in its place, and nowhere else', async () => {
    const key = await mine();
    const sealed = await S.seal(webcrypto, key, ['draft', 'local', 'a'], TEXT);
    assert.equal(Buffer.from(sealed.data).includes('package'), false);
    assert.equal(await S.open(webcrypto, key, ['draft', 'local', 'a'], sealed), TEXT);
    assert.equal(await S.open(webcrypto, key, ['draft', 'ws-1', 'a'], sealed), null, 'another workspace');
    assert.equal(await S.open(webcrypto, key, ['draft', 'locala'], sealed), null, 'parts that only look the same together');
    assert.equal(await S.open(webcrypto, await other(), ['draft', 'local', 'a'], sealed), null, 'another key');
    const damaged = new Uint8Array(sealed.data.slice(0));
    damaged[3] ^= 1;
    assert.equal(await S.open(webcrypto, key, ['draft', 'local', 'a'], { iv: sealed.iv, data: damaged }), null);
    assert.equal(await S.open(webcrypto, key, ['draft', 'local', 'a'], {}), null);
    const again = await S.seal(webcrypto, key, ['draft', 'local', 'a'], TEXT);
    assert.notDeepEqual(Buffer.from(again.iv), Buffer.from(sealed.iv));
    assert.notDeepEqual(Buffer.from(again.data), Buffer.from(sealed.data));
});

test('the name of a record says nothing and stays the same', async () => {
    const key = await mine();
    const name = await S.nameOf(webcrypto, key, ['file', '/workspace/secret-plan.md']);
    assert.match(name, /^[0-9a-f]{32}$/);
    assert.equal(await S.nameOf(webcrypto, await mine(), ['file', '/workspace/secret-plan.md']), name);
    assert.notEqual(await S.nameOf(webcrypto, key, ['file', '/workspace/secret-plan.m']), name);
    assert.notEqual(await S.nameOf(webcrypto, await other(), ['file', '/workspace/secret-plan.md']), name);
});

test('the check is Poly1305', () => {
    // RFC 8439, 2.5.2, and 0 for a key without a factor.
    const key = Buffer.from('85d6be7857556d337f4452fe42d506a80103808afb0db2fd4abff6af4149f51b', 'hex');
    assert.equal(Buffer.from(S.poly1305(new Uint8Array(key), new Uint8Array(Buffer.from('Cryptographic Forum Research Group')))).toString('hex'), 'a8061dc1305136c6c22b8baf0c0127a9');
    assert.equal(Buffer.from(S.poly1305(new Uint8Array(32), new Uint8Array(64))).toString('hex'), '0'.repeat(32));
    // RFC 8439, A.3, 7 to 11: sums that run over.
    const vectors = [
        ['02', '', 'f'.repeat(32), '03'], ['02', 'f'.repeat(32), '02' + '0'.repeat(30), '03'],
        ['01', '', 'f'.repeat(32) + 'f0' + 'f'.repeat(30) + '11' + '0'.repeat(30), '05'],
        ['01', '', 'f'.repeat(32) + 'fb' + 'fe'.repeat(15) + '01'.repeat(16), '00'],
        ['02', '', 'fd' + 'f'.repeat(30), 'fa' + 'f'.repeat(30)]
    ];
    for (const [r, s, message, tag] of vectors) {
        const bytes = new Uint8Array(Buffer.from(r.padEnd(32, '0') + s.padEnd(32, '0'), 'hex'));
        assert.equal(Buffer.from(S.poly1305(bytes, new Uint8Array(Buffer.from(message, 'hex')))).toString('hex'), tag.padEnd(32, '0'));
    }
});

test('a note is written without waiting and opens again', async () => {
    const key = await mine();
    const pad = await S.makePad(webcrypto, key, 4096);
    const about = ['left', 'page1'];
    const notes = [TEXT, '', 'x'.repeat(1000)].map((text, index) => [text, S.note(pad, about, text, 100 + index)]);
    for (const [text, value] of notes) assert.equal(await S.openNote(webcrypto, key, about, value), text);
    const [, first] = notes[0];
    assert.equal(first.includes('package'), false);
    assert.deepEqual(S.noteHead(first), { key: 'aaaaaaaaaaaaaaaa', at: 100, size: S.noteHead(first).size });
    assert.equal(await S.openNote(webcrypto, key, ['left', 'page2'], first), null, 'another page');
    assert.equal(await S.openNote(webcrypto, await other(), about, first), null, 'another key');
    const change = part => JSON.stringify({ ...JSON.parse(first), ...part });
    const data = Buffer.from(JSON.parse(first).data, 'base64');
    data[0] ^= 1;
    for (const part of [{ data: data.toString('base64') }, { at: 101 }, { from: 16 }, { check: JSON.parse(notes[2][1]).check }, { seed: 'AAAA' }]) assert.equal(await S.openNote(webcrypto, key, about, change(part)), null, JSON.stringify(part));
    for (const value of [null, '', '{', '[]', '{"v":1}', JSON.stringify([{ draft: {}, text: 'old' }])]) assert.deepEqual([S.noteHead(value), await S.openNote(webcrypto, key, about, value)], [null, null]);
});

test('no byte of a pad is used twice, and a text that does not fit is refused whole', async () => {
    const key = await mine();
    const pad = await S.makePad(webcrypto, key, 200);
    const [one, two] = ['a'.repeat(20), 'b'.repeat(20)].map((text, at) => JSON.parse(S.note(pad, ['x'], text, at)));
    assert.equal(two.from, one.from + S.roomFor(20));
    assert.ok(pad.stream.subarray(0, pad.at).every(byte => byte === 0), 'what was used is gone');
    const before = pad.at;
    assert.equal(S.note(pad, ['x'], 'c'.repeat(200), 3), '');
    assert.equal(pad.at, before);
    assert.notEqual(S.note(pad, ['x'], 'd', 4), '', 'a shorter one still fits');
});

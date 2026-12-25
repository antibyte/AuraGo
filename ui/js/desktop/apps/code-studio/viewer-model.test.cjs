// Run: node --test ui/js/desktop/apps/code-studio/viewer-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const mod = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, 'viewer-model.js'), 'utf8'))(mod);
const M = mod.exports;

const bytes = (...parts) => Uint8Array.from(parts.flatMap(part => (typeof part === 'string' ? Array.from(part, letter => letter.charCodeAt(0)) : part)));

test('the ending decides which view opens a file', () => {
    const views = Object.fromEntries(['a.png', 'A.JPG', 'x.svg', 'x.ico', 'x.avif', 'x.mp3', 'x.mp4', 'x.pdf'].map(name => [name, M.viewOf('/workspace/' + name).view]));
    assert.deepEqual(views, { 'a.png': 'picture', 'A.JPG': 'picture', 'x.svg': 'picture', 'x.ico': 'picture', 'x.avif': 'picture', 'x.mp3': 'audio', 'x.mp4': 'video', 'x.pdf': 'pdf' });
    // .ts is TypeScript here and never a film, .png is a hidden file without an ending, and names of Object.prototype are none.
    for (const name of ['main.go', 'x.ts', '.png', 'png', 'a.constructor', 'a.toString', '', null]) assert.equal(M.viewOf(name), null, String(name));
    assert.ok(M.hasSource('/a/b.SVG') && !M.hasSource('/a/b.png'));
    assert.deepEqual(['README.md', 'a.csv', 'a.tsv', 'a.svg', 'a.go', 'a.valueOf'].map(M.besideOf), ['markdown', 'table', 'table', 'picture', '', '']);
});

test('a type is never one that the browser runs', () => {
    for (const name of ['png', 'svg', 'mp3', 'pdf', 'webm', 'ico']) assert.doesNotMatch(M.viewOf('x.' + name).mime, /html|xhtml|javascript|text/);
});

test('the first bytes say what a file is', () => {
    const cases = [
        [bytes([0x89], 'PNG\r\n', [0x1a], '\n'), 'x', 'png', 'picture'], [bytes([0xff, 0xd8, 0xff, 0xe0]), 'x', 'jpeg', 'picture'],
        [bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 '), 'x', 'webp', 'picture'], [bytes('RIFF', [1, 2, 3, 4], 'WAVEfmt '), 'x', 'wav', 'audio'],
        [bytes([0, 0, 0, 32], 'ftypavif'), 'x', 'avif', 'picture'], [bytes([0, 0, 0, 32], 'ftypisom'), 'x', 'mp4', 'video'], [bytes([0, 0, 0, 32], 'ftypheic'), 'x', 'heic', ''],
        [bytes([0x7f], 'ELF', [2, 1]), 'orbit', 'elf', ''], [bytes('%PDF-1.7'), 'x', 'pdf', 'pdf'], [bytes('SQLite format 3', [0]), 'a.db', 'sqlite', ''],
        [bytes('PK', [3, 4]), 'a.docx', 'word', ''], [bytes('PK', [3, 4]), 'a.zip', 'zip', ''], [bytes([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 65]), 'A.class', 'class', ''],
        [bytes([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2]), 'tool', 'macho', ''], [bytes([0x1a, 0x45, 0xdf, 0xa3], '....webm'), 'x', 'webm', 'video'], [bytes([0, 1, 2, 3, 0]), 'a.bin', '', ''], [bytes(), 'a', '', '']
    ];
    for (const [data, path, name, view] of cases) {
        const found = M.sniff(data, path);
        assert.deepEqual([found.name, found.view], [name, view], path + ' ' + name);
    }
});

test('a text in another encoding is found', () => {
    const latin = M.sniff(bytes('Gr', [0xfc], 'n und bl', [0xe4], 'ulich\n'), 'notes.txt');
    assert.deepEqual([latin.name, latin.encoding], ['text', 'windows-1252']);
    assert.equal(M.firstText(bytes('Gr', [0xfc], 'n'), true, latin.encoding).text, 'Gr\u00fcn');
    const wide = bytes([0xff, 0xfe, 0x48, 0, 0x69, 0]);
    assert.equal(M.sniff(wide, 'a.txt').encoding, 'utf-16le');
    assert.equal(M.firstText(wide, true, 'utf-16le').text, 'Hi');
    assert.equal(M.encodingOf(bytes([1, 2, 3, 4, 5, 6, 7, 8])), '');
});

test('the first part of a text ends with a whole line and never in a letter', () => {
    const all = new TextEncoder().encode('first\nsecond\nthird line');
    assert.deepEqual(M.firstText(all, false), { text: 'first\nsecond\n', bytes: 13 });
    assert.deepEqual(M.firstText(all, true), { text: 'first\nsecond\nthird line', bytes: all.length });
    const one = new TextEncoder().encode('ab\u{1f680}');
    for (let cut = 3; cut < one.length; cut += 1) assert.equal(M.firstText(one.subarray(0, cut), false).text, 'ab', 'cut at ' + cut);
    assert.equal(M.firstText(one, false).text, 'ab\u{1f680}');
});

test('the hex view has a row for every sixteen bytes', () => {
    const data = bytes('Orbit', [0, 255, 10], 'abcdefghij');
    assert.equal(M.hexRowCount(data.length, 16), 2);
    assert.deepEqual(M.hexRow(data, 0, 8), { offset: '00000000', values: ['4F', '72', '62', '69', '74', '00', 'FF', '0A'], text: 'Orbit...' });
    assert.deepEqual(M.hexRow(data, 1, 16), { offset: '00000010', values: ['69', '6A'], text: 'ij' });
    assert.equal(M.hexRowCount(0, 16), 0);
});

test('an SVG tells its size', () => {
    assert.deepEqual(M.svgSize('<?xml version="1.0"?>\n<svg xmlns="a" width="40" height="20">'), { width: 40, height: 20, fixed: true });
    assert.deepEqual(M.svgSize("<svg viewBox='0 0 24 12'>"), { width: 24, height: 12, fixed: false });
    assert.deepEqual(M.svgSize('<svg width="100%" height="100%" viewBox="0,0,10,30">'), { width: 10, height: 30, fixed: false });
    assert.deepEqual(M.svgSize('<svg width="48" viewBox="0 0 24 12">'), { width: 48, height: 24, fixed: true });
    assert.deepEqual(M.svgSize('<svg width="1in" height="72pt" stroke-width="3">'), { width: 96, height: 96, fixed: true });
    assert.equal(M.svgSize('<svg stroke-width="3">'), null);
    assert.equal(M.svgSize('no picture'), null);
});

test('the point under the pointer stays where it is', () => {
    const room = { width: 800, height: 600 }, size = { width: 2000, height: 1000 };
    const zoom = M.fitZoom(size, room);
    assert.equal(zoom, 0.4);
    assert.equal(M.fitZoom({ width: 16, height: 16 }, room), 1, 'a small picture is not blown up');
    assert.equal(M.fitZoom({ width: 16, height: 16 }, room, true), 37.5);
    assert.equal(M.fitZoom({ width: 0, height: 0 }, room), 1);
    const place = M.settle({ x: 0, y: 0 }, { width: 800, height: 400 }, room);
    assert.deepEqual(place, { x: 0, y: 100 });
    const point = { x: 600, y: 300 }, next = M.stepZoom(zoom, 1, size);
    assert.equal(next, 0.5);
    const moved = M.zoomAt(place, point, zoom, next);
    const under = (at, factor) => [(point.x - at.x) / factor, (point.y - at.y) / factor];
    assert.deepEqual(under(moved, next).map(Math.round), under(place, zoom).map(Math.round));
});

test('zooming ends at its limits and comes back over the same steps', () => {
    const size = { width: 100, height: 100 };
    let zoom = 1;
    const up = [];
    for (let i = 0; i < 40; i += 1) up.push(zoom = M.stepZoom(zoom, 1, size));
    assert.equal(zoom, 64);
    while (zoom > 1) zoom = M.stepZoom(zoom, -1, size);
    assert.equal(zoom, 1);
    for (let i = 0; i < 40; i += 1) zoom = M.stepZoom(zoom, -1, size);
    assert.equal(zoom, 0.02);
    assert.equal(M.stepZoom(1, 1, { width: 100000, height: 10 }), 1.25);
    assert.equal(M.clampZoom(64, { width: 100000, height: 10 }), 2, 'no side gets longer than a browser draws');
    assert.ok(M.wheelZoom(1, -100, size) > 1.3 && M.wheelZoom(1, 100, size) < 0.8);
    assert.ok(Math.abs(M.wheelZoom(M.wheelZoom(1, 53, size), -53, size) - 1) < 1e-9);
});

test('a picture leaves no gap at an edge', () => {
    const room = { width: 100, height: 100 };
    assert.deepEqual(M.settle({ x: 30, y: -500 }, { width: 200, height: 300 }, room), { x: 0, y: -200 });
    assert.deepEqual(M.settle({ x: -900, y: 0 }, { width: 200, height: 50 }, room), { x: -100, y: 25 });
});

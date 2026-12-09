// AuraSaga asset suite: every shelf story passes checkAssets, the byte budgets hold, and each rule trips on a broken copy.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, summary, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { checkAssets, webpSize } from './aura-saga-assets.mjs';

const MIB = 1024 * 1024;
const V1 = path.join(ROOT_DIR, 'ui', '3d', 'aura-saga', 'v1');
const BUDGET = { story: 14 * MIB, fantasy: 18 * MIB, all: 75 * MIB, lang: 3 * MIB };

function dirBytes(dir) {
    if (!fs.existsSync(dir)) return 0;
    let total = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        total += entry.isDirectory() ? dirBytes(full) : fs.statSync(full).size;
    }
    return total;
}

const shelf = JSON.parse(fs.readFileSync(path.join(V1, 'shelf.json'), 'utf8'));
const stories = shelf.stories.map((s) => s.id);

await check('checkAssets is clean for every story on the shelf', () => {
    assert.ok(stories.length > 0, 'shelf lists a story');
    for (const id of stories) {
        const found = checkAssets(ROOT_DIR, id).filter((f) => f.level === 'error');
        assert.deepEqual(found, [], `${id}: ${found.map((f) => `${f.where}: ${f.text}`).join('; ')}`);
    }
});

await check('webpSize reads the probe pictures and the sheet alpha flag', () => {
    const steg = webpSize(fs.readFileSync(path.join(V1, 'probe', 'art', 'steg.webp')));
    assert.equal(steg.w, 1600);
    assert.equal(steg.h, 900);
    const boot = webpSize(fs.readFileSync(path.join(V1, 'probe', 'art', 'boot.webp')));
    assert.equal(boot.alpha, true);
    assert.throws(() => webpSize(Buffer.alloc(64)), /not a WebP/);
});

await check('art and audio of each story stay within budget', () => {
    for (const id of stories) {
        const bytes = dirBytes(path.join(V1, id, 'art')) + dirBytes(path.join(V1, id, 'audio'));
        const limit = id === 'fantasy' ? BUDGET.fantasy : BUDGET.story;
        assert.ok(bytes <= limit, `${id}: ${bytes} bytes of art and audio (max ${limit})`);
    }
});

await check('the whole pack folder stays within budget', () => {
    const bytes = dirBytes(V1);
    assert.ok(bytes <= BUDGET.all, `${bytes} bytes under ui/3d/aura-saga/v1 (max ${BUDGET.all})`);
});

await check('locale text of each story stays within budget', () => {
    for (const id of stories) {
        const dir = path.join(V1, id, 'text');
        assert.ok(fs.existsSync(dir) && fs.statSync(dir).isDirectory(), `${id}: ui/3d/aura-saga/v1/${id}/text/ is missing`);
        const bytes = dirBytes(dir);
        assert.ok(bytes <= BUDGET.lang, `${id}: ${bytes} bytes of locale text (max ${BUDGET.lang})`);
    }
});

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-saga-assets-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
let counter = 0;

// A fresh copy of the probe's pack, shelf, spec and songs.
function copyProbe() {
    counter += 1;
    const root = path.join(TMP, `c${counter}`);
    fs.cpSync(path.join(V1, 'probe'), path.join(root, 'ui', '3d', 'aura-saga', 'v1', 'probe'), { recursive: true });
    fs.cpSync(path.join(V1, 'shelf.json'), path.join(root, 'ui', '3d', 'aura-saga', 'v1', 'shelf.json'));
    fs.cpSync(path.join(ROOT_DIR, 'assets', 'aura-saga', 'stories', 'probe'), path.join(root, 'assets', 'aura-saga', 'stories', 'probe'),
        { recursive: true });
    return root;
}

const packFile = (root, ...parts) => path.join(root, 'ui', '3d', 'aura-saga', 'v1', ...parts);
const editJson = (file, change) => {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    change(data);
    fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
};

function expectError(root, test, label) {
    const found = checkAssets(root, 'probe').filter((f) => f.level === 'error');
    assert.ok(found.some((f) => test(`${f.where}: ${f.text}`)), `${label}; found:\n${found.map((f) => `${f.where}: ${f.text}`).join('\n')}`);
}

await check('the untouched copy is clean', () => {
    assert.deepEqual(checkAssets(copyProbe(), 'probe'), []);
});

await check('a file in art/ that the shelf does not list is an error', () => {
    const root = copyProbe();
    fs.writeFileSync(packFile(root, 'probe', 'art', 'stray.webp'), 'x');
    expectError(root, (t) => t.includes('art/stray.webp') && t.includes('not listed'), 'unlisted file reported');
});

await check('a listed picture whose file is gone is an error', () => {
    const root = copyProbe();
    fs.rmSync(packFile(root, 'probe', 'art', 'haus.webp'));
    expectError(root, (t) => t.includes('art/haus.webp') && t.includes('missing'), 'missing file reported');
});

await check('a picture that is not 1600x900 is an error', () => {
    const root = copyProbe();
    fs.copyFileSync(packFile(root, 'probe', 'art', 'boot.webp'), packFile(root, 'probe', 'art', 'steg.webp'));
    expectError(root, (t) => t.includes('art/steg.webp') && t.includes('1600x900'), 'wrong size reported');
});

await check('a provenance sha256 that does not match is an error', () => {
    const root = copyProbe();
    editJson(packFile(root, 'probe', 'art', 'provenance.json'), (p) => {
        p.files.find((f) => f.file === 'kahn.webp').sha256 = '0'.repeat(64);
    });
    expectError(root, (t) => t.includes('kahn.webp') && t.includes('sha256'), 'bad sha256 reported');
});

await check('a listed name that nothing uses is an error', () => {
    const root = copyProbe();
    fs.copyFileSync(packFile(root, 'probe', 'art', 'steg.webp'), packFile(root, 'probe', 'art', 'zz_spare.webp'));
    editJson(packFile(root, 'shelf.json'), (s) => { s.stories.find((x) => x.id === 'probe').art.push('zz_spare'); });
    expectError(root, (t) => t.includes('zz_spare') && t.includes('not used'), 'unused name reported');
});

await check('a sheet the pack uses but the atlas lacks is an error', () => {
    const root = copyProbe();
    editJson(packFile(root, 'probe', 'people.json'), (p) => { p.kind.sheet = 'ghost'; });
    expectError(root, (t) => t.includes('sheet ghost') && t.includes('not in the atlas'), 'missing sheet reported');
});

await check('a window sprite sheet that the atlas lacks is an error', () => {
    const root = copyProbe();
    editJson(packFile(root, 'probe', 'windows.json'), (w) => { w[Object.keys(w)[0]].sprites = ['ghost']; });
    expectError(root, (t) => t.includes('sheet ghost') && t.includes('windows.json') && t.includes('not in the atlas'), 'window sprite reported');
});

await check('a shelf endings count that differs from story.json is an error', () => {
    const root = copyProbe();
    editJson(packFile(root, 'shelf.json'), (s) => { s.stories.find((e) => e.id === 'probe').endings += 1; });
    expectError(root, (t) => t.includes('shelf.json') && t.includes('endings'), 'endings count reported');
});

await check('a music file that songs.json does not describe is an error', () => {
    const root = copyProbe();
    editJson(path.join(root, 'assets', 'aura-saga', 'stories', 'probe', 'songs.json'), (s) => { s.songs = {}; });
    expectError(root, (t) => t.includes('songs.json') && t.includes('audio/thema.ogg'), 'song without manifest entry reported');
});

await check('art removed while the pack keeps its sheets is an error, and a picture without art is a warning', () => {
    const root = copyProbe();
    fs.rmSync(packFile(root, 'probe', 'art'), { recursive: true });
    fs.rmSync(path.join(root, 'assets', 'aura-saga', 'stories', 'probe', 'art-spec.json'));
    editJson(packFile(root, 'shelf.json'), (s) => { s.stories.find((x) => x.id === 'probe').art = []; delete s.stories.find((x) => x.id === 'probe').atlas; });
    expectError(root, (t) => t.includes('not in the atlas'), 'used sheet without an atlas reported');
    assert.ok(checkAssets(root, 'probe').some((f) => f.level === 'warning' && f.text.includes('no art')), 'picture without art warns');
});

await check('a songs.json entry that no music cue names is an error', () => {
    const root = copyProbe();
    editJson(path.join(root, 'assets', 'aura-saga', 'stories', 'probe', 'songs.json'), (s) => { s.songs.extra = Object.assign({}, s.songs.thema, { file: 'audio/extra.ogg' }); });
    expectError(root, (t) => t.includes('songs.json') && t.includes('song extra'), 'unnamed song reported');
});

await check('fx pegel on a place that has a picture is a warning, not an error', () => {
    const root = copyProbe();
    editJson(packFile(root, 'probe', 'places.json'), (p) => { p.ufer.fx.push('pegel'); });
    const found = checkAssets(root, 'probe');
    assert.ok(found.some((f) => f.level === 'warning' && f.where.includes('place ufer') && f.text.includes('picture should show the water')), 'warns');
    assert.equal(found.filter((f) => f.level === 'error').length, 0, 'no error');
});

summary();

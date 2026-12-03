import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// Round 12 portraits: every NPC that can speak owns a portrait sheet, so the dialogue window shows a face and not a monogram.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const sandbox = { console, Math, Number, String, Boolean, Array, Object, Map, Set, JSON, Date, Uint8Array, Promise };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

// Same order as core/module-loader.js, up to the story modules that register the speakers.
const MODULES = ['biomes', 'fx', 'physics', 'behaviors', 'bosses', 'variety', 'profile', 'runes', 'zones', 'zones-extra', 'gauntlets', 'swing', 'puzzles', 'dragons',
    'npcs', 'npc-story', 'npc-story-late', 'dialogue', 'trade', 'duel-patterns', 'duel', 'place-rooms', 'interior-mobs', 'interior', 'places', 'folk', 'folk-story',
    'journal-story', 'ember-story', 'ember-story-folk', 'village-rooms', 'village'];
for (const m of MODULES) {
    const abs = path.join(rootDir, `ui/js/desktop/apps/runenpfad/${m}.js`);
    if (fs.existsSync(abs)) vm.runInContext(fs.readFileSync(abs, 'utf8'), sandbox, { filename: abs });
}
const Npcs = sandbox.RunenpfadNpcs;
const Story = sandbox.RunenpfadNpcStory;
const Folk = sandbox.RunenpfadFolk;
assert.ok(Npcs && Npcs.NPCS, 'npc registry loaded');
assert.ok(Story && Story.GRAPHS, 'story graphs loaded');
assert.ok(Folk && Folk.AMBIENT, 'folk table loaded');

const atlas = JSON.parse(fs.readFileSync(path.join(rootDir, 'ui/img/runenpfad/atlas.json'), 'utf8'));
const artSrc = fs.readFileSync(path.join(rootDir, 'ui/js/desktop/apps/runenpfad/art.js'), 'utf8');
const lazyRe = /\/\^\(([^)]*)\)-\//.exec(artSrc.slice(artSrc.indexOf('const LAZY')));
assert.ok(lazyRe, 'art.js LAZY pattern');
const lazy = new RegExp('^(' + lazyRe[1] + ')-');

// The dialogue window asks for "portrait-" plus the NPC's own portrait name, or the NPC id.
function sheetOf(npcId) {
    const def = Npcs.NPCS[npcId];
    return 'portrait-' + ((def && def.portrait) || npcId);
}

let checks = 0;
function check(name, fn) {
    try {
        fn();
        checks++;
        console.log('ok  ' + name);
    } catch (err) {
        console.error('FAIL ' + name);
        console.error(err && err.stack ? err.stack : err);
        process.exitCode = 1;
    }
}

const ambient = new Set(Folk.AMBIENT);
const speakers = new Set(Object.keys(Story.GRAPHS));
for (const m of Story.MEETINGS) if (m && m.npcId) speakers.add(m.npcId);

check('the ambient villagers really never speak', () => {
    for (const id of Folk.AMBIENT) {
        assert.ok(!speakers.has(id), id + ' has no graph and no meeting');
        assert.ok(Npcs.NPCS[id], id + ' is a known npc');
    }
});

check('every npc that can talk has a portrait sheet', () => {
    const missing = [];
    for (const id of Object.keys(Npcs.NPCS)) {
        if (ambient.has(id)) continue;
        const sheet = sheetOf(id);
        if (!atlas.sheets[sheet]) { missing.push(id + ' -> ' + sheet); continue; }
        const s = atlas.sheets[sheet];
        assert.ok(fs.existsSync(path.join(rootDir, 'ui/img/runenpfad', s.file)), sheet + ' file');
        assert.equal(s.lazy, true, sheet + ' lazy flag');
        assert.ok(lazy.test(sheet), sheet + ' matches art.js LAZY');
        assert.equal(s.cols, 3, sheet + ' has three moods');
        assert.deepEqual(Object.keys(s.clips).sort(), ['angry', 'happy', 'neutral'], sheet + ' clips');
    }
    assert.deepEqual(missing, [], 'npcs without a portrait sheet');
});

check('the four round-12 portraits are in place', () => {
    for (const id of ['recruit_f', 'recruit_m', 'gambler', 'lore']) {
        const sheet = sheetOf(id);
        assert.equal(sheet, 'portrait-' + id, id + ' uses its own sheet');
        assert.ok(atlas.sheets[sheet], sheet + ' in atlas');
    }
    assert.ok(Folk.RECRUITS.includes('recruit_f') && Folk.RECRUITS.includes('recruit_m'), 'the two recruits are folk');
});

check('the speakers that share a portrait are declared as such', () => {
    assert.equal(sheetOf('journal'), 'portrait-edda', 'the journal speaks with Edda');
    assert.equal(sheetOf('brandur'), 'portrait-brandur', 'Brandur speaks with his own portrait');
});

console.log('runenpfad portraits: ' + checks + ' checks passed');

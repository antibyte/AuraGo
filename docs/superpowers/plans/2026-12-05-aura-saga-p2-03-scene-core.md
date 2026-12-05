### Task 3: Scene and pacing core: `scene`, `pacing`, `interlude`, `log-core`, `prefs`, the shelf file

Five DOM-free modules decide what the player sees and hears without drawing anything. `scene` turns the engine state and the sticky presentation (picture, grade, music, ambience set by cues) into one scene description for the stage and the audio. `pacing` turns the events of a turn into ordered steps for the queue (payment first, receipts after prose, a stop at choices). `interlude` supplies the hand-written fallback of an AI window. `log-core` defines and cleans the visible log that is saved with a game. `prefs` cleans settings and progress.

The test story gets its presentation data (look, effects, ambience, grades), the linter learns the new keys, and the shelf file that lists the stories is written by hand. Contract: sections 1.1, 1.2, 2.2 to 2.4, 5, 6.1 to 6.3 and 9.

**Files:**
- Modify: `ui/js/desktop/apps/aura-saga/scene.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/pacing.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/interlude.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/log-core.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/prefs.js` (replaces the stub)
- Test: `scripts/test-aura-saga-scene.mjs`
- Modify: `scripts/aura-saga-lint.mjs`
- Modify: `ui/3d/aura-saga/v1/probe/story.json`
- Modify: `ui/3d/aura-saga/v1/probe/places.json`
- Modify: `assets/aura-saga/stories/probe/text/de/04-system.md`
- Generated: `ui/lang/aura-saga/probe/de.json`
- Create: `ui/3d/aura-saga/v1/shelf.json`
- Test: `ui/desktop_aura_saga_data_test.go`

- [ ] **Step 1: Write the failing suite**

The suite replaces the stub of Task 1. Its checks are the complete test list for the five modules.

File: `scripts/test-aura-saga-scene.mjs`

```js
// AuraSaga scene suite: scene, pacing, interlude, log-core and prefs on the probe pack.
import assert from 'node:assert/strict';
import { loadCore, check, summary, readPackFiles, readJson, readTable, probeLang } from './aura-saga-test-kit.mjs';

const SG = loadCore(['scene', 'pacing', 'interlude', 'log-core', 'prefs']);
const DIR = 'ui/3d/aura-saga/v1/probe';
const plain = (v) => JSON.parse(JSON.stringify(v));
const same = (actual, expected) => assert.deepStrictEqual(plain(actual), plain(expected));

// The pack needs a persona stub: `ai: {}` fails the schema because a person references a persona.
function build(edit) {
    const files = plain(readPackFiles(DIR));
    files.ai = { persons: { faehrmann: {} } };
    if (edit) edit(files);
    return SG.pack.build(files);
}

const pack = build();
const table = readTable('ui/lang/aura-saga/probe/de.json');
const lang = { locale: 'de', ui: {}, tables: [table], lex: SG.lexicon.build('de', readJson('assets/aura-saga/lexicon/de.json')) };
const start = SG.engine.start(pack, 'seed');
const at = (place, patch) => Object.assign({}, plain(start.state), { place }, patch || {});
const none = () => SG.scene.emptySticky();
const BEL = String.fromCharCode(7);
const key = (...parts) => SG.pack.textKey(pack, ...parts);
const stepKinds = (steps) => steps.map((s) => s.s);

await check('describe merges place, variant, sticky', () => {
    const d0 = SG.scene.describe(pack, start.state, none());
    assert.equal(d0.place, 'steg');
    assert.equal(d0.title, 'saga.probe.place.steg.name');
    assert.equal(d0.seed, 'place:steg:');
    assert.equal(d0.image, null);
    same(d0.fx.map((f) => [f.id, f.type, f.pass]), [['dunst', 'fog', 'back']]);
    assert.equal(d0.ambience, 'wasser');
    assert.equal(d0.grade, null);
    same(d0.music, { kind: 'none' });
    assert.equal(d0.drift, true);
    assert.equal(d0.look.type, 'serif');
    // Sticky grade and fx join; an interior keeps its own light.
    const sticky = { grade: 'nacht', music: null, fx: ['staub'], sprites: [] };
    assert.equal(SG.scene.describe(pack, start.state, sticky).grade, 'nacht');
    same(SG.scene.describe(pack, start.state, sticky).fx.map((f) => f.id), ['dunst', 'staub']);
    assert.equal(SG.scene.describe(pack, at('haus'), sticky).grade, 'candle');
    // The variant of the flooded shore has its own seed and replaces nothing it does not carry.
    const flut = SG.scene.describe(pack, at('ufer', { meters: Object.assign({}, start.state.meters, { tide: 2 }) }), none());
    assert.equal(flut.variant, 'flut');
    assert.equal(flut.seed, 'place:ufer:flut');
    same(flut.fx.map((f) => f.id), ['dunst', 'pegel']);
    // Richer data: variant values replace the place's, picture precedence, sprites, hotspots.
    const rich = build((f) => {
        const ufer = f.places.ufer;
        ufer.image = 'plate';
        ufer.hotspots = [{ kind: 'thing', id: 'fluss', rect: [0.1, 0.2, 0.3, 0.4] }, { kind: 'exit', id: 'up', rect: [0, 0, 1, 1] },
            { kind: 'thing', id: 'ruder', rect: [0, 0, 1, 1] }, { kind: 'person', id: 'kind', rect: [0.5, 0.5, 0.2, 7] }];
        ufer.stand = { kind: { x: 0.4, y: 0.9 } };
        ufer.variants[0].image = 'flut_bild';
        ufer.variants[0].fx = [];
        ufer.variants[0].ambience = 'wind';
        ufer.variants[0].grade = 'night';
        f.people.kind.sheet = 'kind_sheet';
        f.people.faehrmann.sheet = 'fm_sheet';
        f.story.sprites = { geist: { sheet: 'geist', clip: 'idle', x: 0.5, y: 0.8, place: 'haus' } };
    });
    const dry = SG.scene.describe(rich, at('ufer'), { grade: null, music: null, fx: [], sprites: ['geist'] });
    assert.equal(dry.image, 'plate');
    assert.equal(SG.scene.describe(rich, at('ufer'), none(), { beatImage: 'szene' }).image, 'szene');
    same(dry.hotspots.map((h) => h.id), ['fluss', 'up', 'kind']);
    same(dry.hotspots[2].rect, [0.5, 0.5, 0.2, 1]);
    assert.equal(dry.sprites.length, 1);
    same(dry.sprites[0].hit, { kind: 'person', id: 'kind' });
    assert.equal(dry.sprites[0].x, 0.4);
    assert.equal(dry.sprites[0].layer, 1);
    assert.equal(SG.scene.describe(rich, at('haus'), { grade: null, music: null, fx: [], sprites: ['geist'] }).sprites[0].sheet, 'geist');
    const wet = SG.scene.describe(rich, at('ufer', { meters: Object.assign({}, start.state.meters, { tide: 3 }) }), none());
    assert.equal(wet.image, 'flut_bild');
    same([wet.fx.length, wet.ambience, wet.grade], [0, 'wind', 'night']);
    const steg = SG.scene.describe(rich, start.state, none());
    same(steg.sprites.map((s) => [s.sheet, s.x]), [['fm_sheet', 0.3]]);
});

await check('fx ids resolve to defs or built-ins, unknown dropped, limits applied', () => {
    const wild = build((f) => {
        f.story.effects.wild = { type: 'rain', density: 9, color: 'red', angle: -400 };
        f.places.steg.fx = ['wild', 'nope', 'snow', 'wild'];
    });
    const fx = SG.scene.describe(wild, start.state, none()).fx;
    same(fx.map((f) => f.id), ['wild', 'snow']);
    assert.equal(fx[0].params.density, 1);
    assert.equal(fx[0].params.angle, -45);
    assert.equal(fx[0].params.color, '#9fb4c8');
    assert.equal(fx[1].params.alpha, 0.8);
    assert.equal(fx[1].pass, 'front');
    assert.equal(fx[0].params.maxParticles, 400);
    const pegel = SG.scene.describe(pack, at('ufer'), none()).fx.filter((f) => f.id === 'pegel')[0];
    same(pegel.params.levels, [0.88, 0.82, 0.74, 0.66]);
    assert.equal(pegel.params.meter, 'tide');
    const many = build((f) => { f.places.steg.fx = Object.keys(SG.scene.FX_TYPES); });
    assert.equal(Object.keys(SG.scene.FX_TYPES).length, 10);
    assert.equal(SG.scene.describe(many, start.state, none()).fx.length, 6);
    const crowd = build((f) => {
        f.story.sprites = {};
        for (let i = 0; i < 30; i += 1) f.story.sprites['s' + i] = { sheet: 'sheet' };
        f.places.steg.hotspots = [];
        for (let i = 0; i < 70; i += 1) f.places.steg.hotspots.push({ kind: 'thing', id: 'fluss', rect: [0, 0, 1, 1] });
    });
    const all = { grade: null, music: null, fx: [], sprites: Object.keys(crowd.story.sprites) };
    const d = SG.scene.describe(crowd, start.state, all);
    assert.equal(d.sprites.length, 24);
    assert.equal(d.hotspots.length, 64);
});

await check('cue updates sticky; none clears; sfx transient', () => {
    const cue = (s, kind, id) => SG.scene.cue(pack, s, { t: 'cue', kind, id });
    const s0 = Object.freeze(none());
    const g = cue(s0, 'grade', 'nacht');
    assert.equal(g.grade, 'nacht');
    assert.equal(s0.grade, null);
    assert.equal(cue(g, 'grade', 'zzz').grade, 'nacht');
    assert.equal(cue(g, 'grade', 'dusk').grade, 'dusk');
    assert.equal(cue(g, 'grade', 'none').grade, null);
    let s = cue(cue(s0, 'fx', 'dunst'), 'fx', 'dunst');
    same(s.fx, ['dunst']);
    same(cue(s, 'fx', 'nope').fx, ['dunst']);
    same(cue(cue(s, 'fx', 'rain'), 'fx', 'none').fx, []);
    const withSprites = build((f) => { f.story.sprites = { geist: { sheet: 'geist' } }; });
    s = SG.scene.cue(withSprites, s0, { t: 'cue', kind: 'sprite', id: 'geist' });
    same(s.sprites, ['geist']);
    same(SG.scene.cue(withSprites, s, { t: 'cue', kind: 'sprite', id: 'none' }).sprites, []);
    same(cue(s0, 'sprite', 'geist').sprites, []);
    const loud = { grade: 'nacht', music: 'tense', fx: ['dunst'], sprites: [] };
    same(cue(loud, 'sfx', 'phase'), loud);
    same(SG.scene.cue(pack, loud, null), loud);
    assert.equal(cue(loud, 'music', 'none').music, null);
});

await check('music cue picks a mood; none gives silence', () => {
    const music = (id, p) => SG.scene.musicOf(p || pack, Object.assign(none(), { music: id }));
    same(music(null), { kind: 'none' });
    same(music('none'), { kind: 'none' });
    same(music('tense'), { kind: 'synth', preset: 'calm', mood: 'tense' });
    same(music('end'), { kind: 'synth', preset: 'calm', mood: 'end' });
    same(music('wistful'), { kind: 'synth', preset: 'calm', mood: 'calm' });
    const own = build((f) => { f.story.synth = { preset: 'faehre', moods: { sturm: {} } }; });
    same(music('sturm', own), { kind: 'synth', preset: 'faehre', mood: 'sturm' });
    same(music('tense', own), { kind: 'synth', preset: 'faehre', mood: 'tense' });
    const bare = build((f) => { delete f.story.synth; });
    same(music('calm', bare), { kind: 'synth', preset: 'calm', mood: 'calm' });
    same(SG.scene.describe(pack, start.state, Object.assign(none(), { music: 'tense' })).music, { kind: 'synth', preset: 'calm', mood: 'tense' });
});

await check('look rejects bad colours, type and ornament', () => {
    const good = SG.scene.look(pack);
    same(good.palette, { ink: '#1d2730', paper: '#d9d2c2', accent: '#b4643c', shade: '#3a4a58', glow: '#f2c879' });
    assert.equal(good.type, 'serif');
    assert.equal(good.ornament, 'wave');
    const bad = SG.scene.look(build((f) => {
        f.story.look = { palette: { ink: 'red', paper: '#12345', accent: 'url(x)', shade: '#3a4a58ff', glow: '#ABCDEF' }, type: 'comic', ornament: 'skull' };
    }));
    assert.equal(bad.palette.ink, '#1d2730');
    assert.equal(bad.palette.paper, '#d9d2c2');
    assert.equal(bad.palette.accent, '#b4643c');
    assert.equal(bad.palette.shade, '#3a4a58');
    assert.equal(bad.palette.glow, '#ABCDEF');
    assert.equal(bad.type, 'serif');
    assert.equal(bad.ornament, 'rule');
    const none_ = SG.scene.look(build((f) => { delete f.story.look; }));
    same([none_.type, none_.ornament], ['serif', 'rule']);
});

await check('scene.check reports bad presentation data, probe clean', () => {
    same(SG.scene.check(pack), []);
    const bad = build((f) => {
        f.story.look = { palette: { ink: 'red', tint: '#000000' }, type: 'comic', ornament: 'skull' };
        f.story.effects.broken = { type: 'nope' };
        f.story.effects.rain2 = { type: 'rain', color: 'blue', density: 'much' };
        f.story.ambiences.leer = 'nebel';
        f.story.sprites = { geist: { sheet: 'geist', place: 'nirgends' } };
        f.places.steg.fx = ['ghost'];
        f.places.steg.ambience = 'tiefsee';
        f.places.steg.grade = 'gold';
        f.places.steg.drift = 'yes';
        f.places.steg.stand = { kind: { x: 0.5, y: 0.8 } };
        f.places.steg.hotspots = [{ kind: 'thing', id: 'fluss', rect: [2, 0, 0, 0] }, { kind: 'exit', id: 'zz', rect: [0, 0, 1, 1] }];
        f.places.haus.variants = [{ id: 'dunkel', when: { flag: 'x' }, fx: ['smog'] }];
        f.rules.push({ id: 'zeichen', when: { flag: 'zeichen' }, do: [{ cue: { kind: 'grade', id: 'blau' } }, { cue: { kind: 'sfx', id: 'egal' } }, { cue: { kind: 'fx', id: 'rain' } }] });
    });
    const errors = SG.scene.check(bad).join('\n');
    for (const needle of ['look.palette.ink', 'look.palette.tint', 'look.type', 'look.ornament', 'effects.broken', 'effects.rain2.color',
        'effects.rain2.density', 'ambiences.leer', 'sprites.geist.place', 'fx "ghost"', 'ambience "tiefsee"', 'grade "gold"', 'drift',
        'stand names kind', 'hotspots[0].rect', 'hotspots[1] names an unknown exit', 'variant dunkel: fx "smog"', 'cue grade "blau"']) {
        assert.ok(errors.includes(needle), 'missing report: ' + needle + '\n' + errors);
    }
    assert.ok(!errors.includes('egal') && !errors.includes('cue fx'), 'sfx and built-in fx cues are fine');
});

// ---- pacing -----------------------------------------------------------------------------------

const txt = (k, speaker) => (speaker ? { t: 'text', key: k, speaker } : { t: 'text', key: k });
const plan = (events, opts) => SG.pacing.plan(pack, lang, events, Object.assign({ command: null, reduced: false, prevChapter: null }, opts));

await check('pacing payment first, receipts after prose', () => {
    const events = [
        { t: 'meter', id: 'helfer', from: 0, to: 1 },
        { t: 'meter', id: 'watches', from: 6, to: 5 },
        { t: 'item', op: 'give', id: 'schluessel' },
        { t: 'learn', set: 'words', id: 'wasser' },
        txt(key('thing', 'buch', 'look', 'default')),
        { t: 'meter', id: 'tide', from: 0, to: 1 },
        { t: 'journal', key: key('journal', 'nacht') }
    ];
    const steps = plan(events, { command: { id: 'look:buch', cost: { watches: 1 } } });
    same(stepKinds(steps), ['hud', 'say', 'hud', 'mark', 'mark', 'hud', 'mark', 'say']);
    same([steps[0].meter, steps[0].pay], ['watches', true]);
    same([steps[2].meter, steps[2].pay], ['helfer', false]);
    same([steps[3].t, steps[3].op, steps[3].id], ['item', 'give', 'schluessel']);
    assert.equal(steps[4].t, 'learn');
    assert.equal(steps[5].meter, 'tide');
    same([steps[7].cls, steps[7].key], ['journal', key('journal', 'nacht')]);
    assert.equal(steps[1].wait, 'type');
    assert.ok(steps[1].words > 3);
    // Only the first meter event of a cost key pays, and only while no other event has come.
    const late = plan([txt(key('thing', 'buch', 'look', 'default')), { t: 'meter', id: 'watches', from: 6, to: 5 }],
        { command: { id: 'x', cost: { watches: 1 } } });
    same(late.map((s) => s.pay), [undefined, false]);
    const twice = plan([{ t: 'meter', id: 'watches', from: 6, to: 5 }, { t: 'meter', id: 'watches', from: 5, to: 4 }],
        { command: { id: 'x', cost: { watches: 1 } } });
    same(twice.map((s) => s.pay), [true, false]);
    // A choice has no text of its own: its receipts stay in place.
    const choose = plan([{ t: 'record', entry: 'fahrt', variant: 'wahr' }, txt(key('beat', 'antwort', 1))], { command: { id: 'choose:wahr', verb: 'choose' } });
    same(stepKinds(choose), ['mark', 'say']);
    // A real turn: the heading and the description, then the beat lines with their pauses.
    const first = plan(start.events);
    same(stepKinds(first).slice(0, 3), ['heading', 'say', 'pause']);
    assert.equal(first[2].ms, 500);
    assert.equal(first[0].fadeMs, 450);
    assert.equal(plan(start.events, { reduced: true })[0].fadeMs, 120);
    assert.equal(first.filter((s) => s.s === 'say' && s.cls === 'beat').length, 3);
});

await check('pacing stops at choices, window, ending; ending last', () => {
    const lines = [txt(key('beat', 'eintrag', 1), null)];
    const choices = { t: 'choices', beat: 'eintrag', options: [{ id: 'wahr', key: key('beat', 'eintrag', 'choice', 'wahr'), cost: null, enabled: true },
        { id: 'weiter', key: key('beat', 'eintrag', 'choice', 'weiter'), cost: { watches: 1 }, enabled: false }] };
    const a = plan([...lines, choices, { t: 'journal', key: key('journal', 'nacht') }, { t: 'cue', kind: 'grade', id: 'nacht' }]);
    const last = a[a.length - 1];
    assert.equal(last.s, 'choices');
    assert.equal(last.wait, 'input');
    assert.equal(a[a.length - 2].s, 'pause');
    assert.equal(a[a.length - 2].ms, 300);
    same(stepKinds(a).slice(0, 4), ['say', 'mark', 'say', 'cue']);
    same(last.options.map((o) => [o.id, o.label.key, o.enabled, o.why]), [
        ['choose:wahr', key('beat', 'eintrag', 'choice', 'wahr'), true, null],
        ['choose:weiter', key('beat', 'eintrag', 'choice', 'weiter'), false, 'cost']]);
    assert.equal(last.options[1].cost.watches, 1);
    const w = plan([{ t: 'place', id: 'steg', variant: null, first: false }, { t: 'window', id: 'begegnung', instance: 1 }, { t: 'cue', kind: 'fx', id: 'dunst' }]);
    same(stepKinds(w), ['heading', 'cue', 'pause', 'window']);
    const e = plan([txt(key('beat', 'antwort', 1)), { t: 'ending', id: 'bleiben' }, { t: 'journal', key: key('journal', 'brief') }, txt(key('beat', 'antwort', 2)), { t: 'refuse', why: 'x', key: 'saga.ui.refuse.x' }]);
    assert.equal(e[e.length - 1].s, 'ending');
    assert.equal(e[e.length - 1].id, 'bleiben');
    assert.equal(stepKinds(e).filter((k) => k === 'ending').length, 1);
    assert.ok(stepKinds(e).indexOf('mark') < e.length - 1);
    // After an ending no second input is offered.
    const both = plan([choices, { t: 'ending', id: 'nacht' }]);
    same(stepKinds(both), ['pause', 'ending']);
    // Pauses between the lines of one beat grow with the words and a speaker change adds 200 ms.
    const two = plan([txt(key('beat', 'prolog', 1)), txt(key('beat', 'prolog', 2))]);
    const words = two[0].words;
    same([two[1].s, two[1].ms], ['pause', Math.min(1200, 350 + 15 * words)]);
    const talk = plan([txt(key('greet', 'faehrmann', 'default'), 'faehrmann'), txt(key('topic', 'faehrmann', 'fahrt', 1), 'kind')]);
    assert.equal(talk[1].ms, Math.min(1200, 350 + 15 * talk[0].words) + 200);
    assert.equal(SG.pacing.pauseMs({ s: 'say', cls: 'line' }, { s: 'say', cls: 'line', words: 40 }), 0);
});

await check('pacing beat image override, also for a beat without lines', () => {
    const shown = build((f) => {
        f.beats.prolog.scene = { image: 'prolog_bild' };
        f.beats.eintrag.lines = 0;
        f.beats.eintrag.scene = { image: 'eintrag_bild' };
    });
    const events = SG.engine.start(shown, 'seed').events;
    const steps = SG.pacing.plan(shown, lang, events, { command: null, reduced: false, prevChapter: null });
    const kinds = stepKinds(steps);
    const at1 = kinds.indexOf('stageImage');
    assert.ok(at1 > 0);
    assert.equal(steps[at1].image, 'prolog_bild');
    assert.equal(steps[at1 + 1].key, 'saga.probe.beat.prolog.1');
    assert.equal(kinds.filter((k) => k === 'stageImage').length, 1);
    const noLines = SG.pacing.plan(shown, lang, [{ t: 'choices', beat: 'eintrag', options: [] }], { command: null, reduced: false, prevChapter: null });
    same(stepKinds(noLines), ['pause', 'stageImage', 'choices']);
    assert.equal(noLines[1].image, 'eintrag_bild');
    // The picture decides the scene: beatImage overrides the place picture.
    assert.equal(SG.scene.describe(shown, start.state, none(), { beatImage: 'prolog_bild' }).image, 'prolog_bild');
    // A beat without a picture inserts nothing.
    assert.equal(stepKinds(plan(start.events)).indexOf('stageImage'), -1);
});

await check('interlude fallback lines and option keys; null without fallback', () => {
    const view = SG.interlude.open(pack, start.state, 'begegnung', 1, null);
    assert.equal(view.window, 'begegnung');
    assert.equal(view.instance, 1);
    assert.equal(view.source, 'fallback');
    assert.ok(view.fallback === 'a' || view.fallback === 'b');
    same(view.lines, [1, 2].map((n) => ({ key: key('window', 'begegnung', view.fallback, n) })));
    same(view.options.map((o) => [o.id, o.label.key, o.bundle]), [
        ['ja', key('window', 'begegnung', view.fallback, 'opt', 'ja'), 'mut'],
        ['nein', key('window', 'begegnung', view.fallback, 'opt', 'nein'), null]]);
    assert.equal(view.fact, null);
    assert.equal(view.continueOnly, false);
    for (const k of view.lines.map((l) => l.key).concat(view.options.map((o) => o.label.key))) assert.ok(table[k], 'text for ' + k);
    const dream = SG.interlude.open(pack, start.state, 'traum', 2, null);
    same([dream.continueOnly, dream.options.length, dream.instance], [true, 0, 2]);
    same(SG.interlude.commands(dream), []);
    const shut = build((f) => { f.windows.begegnung.fallbacks.forEach((fb) => { fb.when = { flag: 'nie' }; }); });
    assert.equal(SG.interlude.open(shut, start.state, 'begegnung', 1, null), null);
    assert.equal(SG.interlude.open(pack, start.state, 'gibtsnicht', 1, null), null);
    same(SG.interlude.empty(), { bundle: null, fallback: null, fact: null });
    same(SG.interlude.choice(view, 'ja'), { bundle: 'mut', fallback: view.fallback, fact: null });
    same(SG.interlude.choice(view, 'nein'), { bundle: null, fallback: view.fallback, fact: null });
    same(SG.interlude.choice(view, null), { bundle: null, fallback: view.fallback, fact: null });
    same(SG.interlude.choice(view, 'zz').bundle, null);
    // The pick feeds the engine and plays the bundle.
    const done = SG.engine.applyOption(pack, start.state, 'begegnung', SG.interlude.choice(view, 'ja'));
    assert.equal(done.state.meters.helfer, 1);
});

await check('interlude commands parse by number and label', () => {
    const view = SG.interlude.open(pack, start.state, 'begegnung', 1, null);
    const cmds = SG.interlude.commands(view);
    same(cmds, [
        { id: 'choose:ja', verb: 'choose', choice: 'ja', cost: null, enabled: true },
        { id: 'choose:nein', verb: 'choose', choice: 'nein', cost: null, enabled: true }]);
    const names = SG.interlude.names(view, lang, pack);
    same(names.map((n) => [n.kind, n.id]), [['choice', 'ja'], ['choice', 'nein']]);
    const label = (o) => table[o.label.key];
    same(names.map((n) => n.names), view.options.map((o) => [label(o)]));
    const parse = (text) => SG.parser.parse(text, lang.lex, cmds, names);
    same(parse('1'), { kind: 'one', id: 'choose:ja' });
    same(parse('2'), { kind: 'one', id: 'choose:nein' });
    same(parse(label(view.options[1])), { kind: 'one', id: 'choose:nein' });
    same(parse(label(view.options[0]).toUpperCase()), { kind: 'one', id: 'choose:ja' });
    assert.equal(parse('7').kind, 'none');
});

// ---- log-core and prefs -----------------------------------------------------------------------

await check('log-core clean drops foreign keys, bad ids and ai entries', () => {
    const L = SG.logCore;
    const good = [
        L.text(key('place', 'steg', 'desc'), null, 'desc'), L.text(key('topic', 'faehrmann', 'fahrt', 1), 'faehrmann', 'speech'),
        L.text('saga.ui.refuse.target', null, 'refuse'), L.heading('ufer', 'flut'), L.heading('steg', null), L.command('untersuche Fluss'),
        L.ui('saga.ui.parse.none'), L.ui('saga.ui.meta.carried', { items: 'Brief, Lampe', n: 2 }),
        L.mark('item', 'give', 'schluessel'), L.mark('learn', 'words', 'wasser'), L.mark('slot', 'tasche', 'put', 'brief'),
        L.mark('record', 'fahrt', 'wahr'), L.mark('journal', key('journal', 'nacht'))
    ];
    const bad = [
        { k: 't', key: 'saga.other.place.x.desc' }, { k: 't', key: 'saga.probe.Place' }, { k: 't', key: 'saga.probe.' },
        { k: 't', key: 5 }, L.text(key('x'), 'ghost'), L.text(key('x'), null, 'loud'), L.heading('nirgends', null), L.heading('steg', 'flut'),
        L.command('   '), L.ui('saga.ui.x', { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7 }), L.ui('saga.ui.x', { Bad: 1 }),
        L.ui('saga.ui.x', { nested: { a: 1 } }), L.mark('item', 'give', 'gold'), L.mark('item', 'drop', 'schluessel'), L.mark('learn', 'words', 'feuer'),
        L.mark('slot', 'tasche', 'put', 'gold'), L.mark('record', 'fahrt', 'frech'), L.mark('journal', 'saga.other.journal.x'),
        L.mark('mystery', 'a'), L.ai(['Ein Absatz']), { k: 'zz' }, 'text', null, 7
    ];
    const cleaned = L.clean(pack, [...bad.slice(0, 3), ...good, ...bad.slice(3)]);
    same(cleaned.entries, good);
    same(cleaned.sticky, none());
    assert.equal(cleaned.win, null);
    same(L.clean(pack, 'nonsense'), { entries: [], sticky: none(), win: null });
    const sanitized = L.clean(pack, [{ k: 'c', s: '{meter:tide} geh\u0007 hin' + 'x'.repeat(300) }]).entries[0].s;
    assert.ok(!sanitized.includes('{') && !sanitized.includes('\u0007') && Array.from(sanitized).length <= 200);
    const cap = L.clean(pack, Array.from({ length: 450 }, (_, i) => L.command('n' + i)));
    assert.equal(cap.entries.length, L.LIVE_MAX);
    assert.equal(cap.entries[cap.entries.length - 1].s, 'n449');
    same(L.ai(['  eins  ', '', 'zwei']), { k: 'ai', p: ['eins', 'zwei'] });
});

await check('forSave keeps pres last within 200; clean reads only the last pres', () => {
    const L = SG.logCore;
    const entries = Array.from({ length: 300 }, (_, i) => L.command('n' + i));
    const sticky = { grade: 'nacht', music: 'tense', fx: ['dunst'], sprites: [] };
    const saved = L.forSave(entries, sticky, { id: 'begegnung', instance: 1 });
    assert.equal(saved.length, 200);
    same(saved[0], L.command('n101'));
    same(saved[198], L.command('n299'));
    same(saved[199], { k: 'pres', grade: 'nacht', music: 'tense', fx: ['dunst'], sprites: [], win: { id: 'begegnung', instance: 1 } });
    // The snapshot survives the envelope's own slice(-200).
    const env = SG.saveCore.wrap(pack, start.state, { at: 1, title: 't', log: saved });
    assert.equal(env.log.length, 200);
    assert.equal(env.log[199].k, 'pres');
    const back = L.clean(pack, env.log);
    assert.equal(back.entries.length, 199);
    same(back.sticky, sticky);
    same(back.win, { id: 'begegnung', instance: 1 });
    // An old pres entry in the middle is ignored: only the last counts, and its ids are checked.
    const mixed = [{ k: 'pres', grade: 'nacht', music: 'end', fx: [], sprites: [], win: null }, L.command('a'),
        { k: 'pres', grade: 'gold', music: 'calm', fx: ['dunst', 'nope'], sprites: ['x'], win: { id: 'traum', instance: 9 } }];
    const m = L.clean(pack, mixed);
    same(m.sticky, { grade: null, music: 'calm', fx: ['dunst'], sprites: [] });
    assert.equal(m.win, null);
    same(m.entries, [L.command('a')]);
    same(L.forSave([], null, null), [{ k: 'pres', grade: null, music: null, fx: [], sprites: [], win: null }]);
    assert.equal(L.forSave([{ k: 'pres' }, L.command('x')], none(), null).length, 2);
});

await check('prefs clean clamps; noteStart sets last; noteEnding isNew once', () => {
    const P = SG.prefs;
    same(P.SETTINGS, { music: 0.6, ambience: 0.7, sfx: 0.8, muted: false, textSpeed: 'normal', motion: 'system' });
    same(P.cleanSettings(null), P.SETTINGS);
    same(P.cleanSettings({ music: 7, ambience: -1, sfx: 0.33, muted: 'yes', textSpeed: 'warp', motion: 'full', extra: 1 }),
        { music: 1, ambience: 0, sfx: 0.35, muted: false, textSpeed: 'normal', motion: 'full' });
    same(P.cleanSettings({ music: NaN, sfx: '0.5', muted: true, textSpeed: 'instant', motion: 'reduced' }),
        { music: 0.6, ambience: 0.7, sfx: 0.8, muted: true, textSpeed: 'instant', motion: 'reduced' });
    same(P.cleanProgress(undefined), { v: 1, stories: {} });
    const dirty = P.cleanProgress({ v: 9, stories: { probe: { endings: ['a', 'a', 'B', 5, 'b'], last: 'x', runs: -3 }, 'Bad Id': {}, other: 4 } });
    assert.equal(P.cleanProgress({ stories: { probe: { last: 1e20 } } }).stories.probe.last, null);
    assert.equal(P.cleanProgress({ stories: { probe: { last: -8.64e15 - 1 } } }).stories.probe.last, null);
    assert.equal(P.cleanProgress({ stories: { probe: { last: 8.64e15 } } }).stories.probe.last, 8.64e15);
    assert.equal(P.noteStart(null, 'probe', 1e20).stories.probe.last, null);
    same(dirty, { v: 1, stories: { probe: { endings: ['a', 'b'], last: null, runs: 0 }, other: { endings: [], last: null, runs: 0 } } });
    const crowded = {};
    for (let i = 0; i < 20; i += 1) crowded['s' + i] = { endings: Array.from({ length: 20 }, (_, n) => 'e' + n) };
    const capped = P.cleanProgress({ stories: crowded });
    assert.equal(Object.keys(capped.stories).length, 16);
    assert.equal(capped.stories.s0.endings.length, 16);
    const p0 = Object.freeze({ v: 1, stories: Object.freeze({}) });
    const p1 = P.noteStart(p0, 'probe', 1000);
    same(p1.stories.probe, { endings: [], last: 1000, runs: 1 });
    assert.equal(P.noteStart(p1, 'probe', 2500).stories.probe.last, 2500);
    same(P.noteStart(p0, 'Bad Id', 5), p0);
    const e1 = P.noteEnding(p1, 'probe', 'bleiben', 3000);
    assert.equal(e1.isNew, true);
    same(e1.progress.stories.probe, { endings: ['bleiben'], last: 3000, runs: 1 });
    const e2 = P.noteEnding(e1.progress, 'probe', 'bleiben', 4000);
    assert.equal(e2.isNew, false);
    same(e2.progress.stories.probe.endings, ['bleiben']);
    assert.equal(P.noteEnding(e2.progress, 'probe', 'nacht', 5000).isNew, true);
    assert.equal(P.noteEnding(e2.progress, 'probe', 'Bad', 5000).isNew, false);
    same(P.found(P.noteEnding(e2.progress, 'probe', 'nacht', 5000).progress, 'probe'), ['bleiben', 'nacht']);
    same(P.found(p0, 'probe'), []);
    same(p1.stories.probe.endings, []);
});

// Needs Part A: SG.words.has and probeLang. Kept last so every check above runs without it.
await check('pacing phase card: phase name, chapter change, generic', () => {
    const real = probeLang(SG);
    const card = (phase, prevChapter, l) => SG.pacing.plan(pack, l || real, [{ t: 'phase', chapter: 'abend', phase }], { command: null, reduced: false, prevChapter })[0];
    const named = card('nacht', null);
    same([named.s, named.key, named.chapter, named.phase, named.ms], ['card', 'saga.probe.phase.nacht.name', 'abend', 'nacht', 1600]);
    assert.equal(named.wait, 'none');
    assert.equal(card('daemmerung', 'abend').key, 'saga.probe.phase.daemmerung.name');
    assert.equal(SG.pacing.CARD_MS, 1600);
    // A phase without its own name shows the chapter name when the chapter changed, else the generic line.
    assert.equal(card('mitternacht', null).key, 'saga.probe.chapter.abend.name');
    assert.equal(card('mitternacht', 'abend').key, 'saga.ui.phase.passes');
    const ending = SG.pacing.ending(pack, real, 'ueberfahrt');
    assert.equal(ending.titleKey, 'saga.probe.ending.ueberfahrt.title');
    assert.ok(ending.lineKeys.length >= 1);
    assert.equal(ending.lineKeys[0], 'saga.probe.ending.ueberfahrt.1');
    same(SG.pacing.ending(pack, real, 'nirgends').lineKeys, []);
});

summary();
```

- [ ] **Step 2: Run the suite and see it fail**

The five modules are still empty stubs.

Run: `node scripts/test-aura-saga-scene.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL describe merges place, variant, sticky`

- [ ] **Step 3: Write `scene.js`: scene description, effects, grades, look, music choice**

File: `ui/js/desktop/apps/aura-saga/scene.js`

```js
/* AuraSaga scene: what the stage shows: picture, sprites, hotspots, fx, grade, ambience, music and look, cue handling and the presentation check. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const HEX = /^#[0-9a-fA-F]{6}$/;
    const NAME_RE = /^[a-z0-9_-]{1,64}$/;
    const CLIP_RE = /^[a-z0-9_]{1,40}$/;
    const LOOK_TYPES = Object.freeze(['serif', 'humanist', 'grotesk', 'mono', 'slab']);
    const ORNAMENTS = Object.freeze(['rule', 'knot', 'wave', 'circuit', 'star', 'leaf', 'frost']);
    const PALETTE_KEYS = Object.freeze(['ink', 'paper', 'accent', 'shade', 'glow']);
    const DEFAULT_PALETTE = Object.freeze({
        ink: '#1d2730', paper: '#d9d2c2', accent: '#b4643c', shade: '#3a4a58', glow: '#f2c879'
    });
    const MOODS = Object.freeze(['calm', 'tense', 'end']);
    const AMBIENCE_IDS = Object.freeze(['water', 'wind', 'room']);
    const MAX_FX = 6;
    const MAX_SPRITES = 24;
    const MAX_HOTSPOTS = 64;
    const MAX_PARTICLES = 400;
    const AUTO_X = [0.30, 0.50, 0.70];

    const GRADE_PRESETS = Object.freeze({
        dusk: Object.freeze({ tint: '#ff9a5a', mode: 'multiply', amount: 0.25, vignette: 0.25, desat: 0, lift: 0, flicker: 0 }),
        night: Object.freeze({ tint: '#1a2a4a', mode: 'multiply', amount: 0.55, vignette: 0.35, desat: 0.3, lift: 0, flicker: 0 }),
        candle: Object.freeze({ tint: '#ffb060', mode: 'multiply', amount: 0.35, vignette: 0.5, desat: 0, lift: 0, flicker: 0.15 })
    });

    // Parameter specs: [name, kind, default, lo, hi]. Kinds: n number, i integer, c colour, cols colour list,
    // rect null or four numbers in [0, 1], meter meter id or null, levels list of numbers in [0, 1] or null.
    function fxSpec(pass, list) {
        const params = {};
        list.forEach(function (p) { params[p[0]] = Object.freeze({ kind: p[1], def: p[2], lo: p[3], hi: p[4] }); });
        return Object.freeze({ pass: pass, params: Object.freeze(params) });
    }

    const FX_TYPES = Object.freeze({
        rain: fxSpec('front', [['density', 'n', 0.5, 0, 1], ['angle', 'n', 12, -45, 45], ['speed', 'n', 1, 0.1, 4],
            ['length', 'n', 0.5, 0.05, 2], ['color', 'c', '#9fb4c8'], ['alpha', 'n', 0.35, 0, 1]]),
        snow: fxSpec('front', [['density', 'n', 0.4, 0, 1], ['size', 'n', 0.5, 0.05, 2], ['drift', 'n', 0.3, 0, 2],
            ['speed', 'n', 0.3, 0.05, 3], ['color', 'c', '#ffffff'], ['alpha', 'n', 0.8, 0, 1]]),
        dust: fxSpec('back', [['density', 'n', 0.25, 0, 1], ['size', 'n', 0.3, 0.05, 2], ['speed', 'n', 0.1, 0, 2],
            ['color', 'c', '#e8d8b0'], ['alpha', 'n', 0.35, 0, 1], ['beam', 'rect', null]]),
        embers: fxSpec('front', [['density', 'n', 0.3, 0, 1], ['rise', 'n', 0.4, 0, 2], ['originY', 'n', 0.92, 0, 1],
            ['color', 'c', '#ff9a3c'], ['glow', 'n', 0.6, 0, 1]]),
        fog: fxSpec('back', [['density', 'n', 0.4, 0, 1], ['height', 'n', 0.45, 0.05, 1], ['speed', 'n', 0.05, 0, 1],
            ['layers', 'i', 3, 1, 5], ['color', 'c', '#c8d0d8']]),
        smoke: fxSpec('back', [['x', 'n', 0.5, 0, 1], ['y', 'n', 0.7, 0, 1], ['rate', 'n', 0.5, 0, 2], ['rise', 'n', 0.3, 0, 2],
            ['width', 'n', 0.08, 0.01, 0.5], ['color', 'c', '#6c6c6c'], ['alpha', 'n', 0.3, 0, 1]]),
        leaves: fxSpec('front', [['density', 'n', 0.2, 0, 1], ['wind', 'n', 0.4, -1, 1], ['colors', 'cols', ['#a86a2c', '#c9a03a']]]),
        waterline: fxSpec('back', [['meter', 'meter', null], ['levels', 'levels', null], ['y', 'n', 0.8, 0, 1],
            ['color', 'c', '#2a5a6a'], ['alpha', 'n', 0.55, 0, 1], ['reflect', 'n', 0.35, 0, 1], ['wave', 'n', 0.006, 0, 0.05]]),
        glitch: fxSpec('post', [['rate', 'n', 0.15, 0, 2], ['strength', 'n', 0.4, 0, 1], ['bands', 'i', 6, 1, 16]]),
        candle: fxSpec('post', [['x', 'n', 0.5, 0, 1], ['y', 'n', 0.6, 0, 1], ['radius', 'n', 0.35, 0.05, 1],
            ['warmth', 'c', '#ffb060'], ['flicker', 'n', 0.5, 0, 1]])
    });

    function own(o, k) {
        return o !== null && typeof o === 'object' && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function obj(v) { return SG.util.isObj(v) ? v : {}; }
    function arr(v) { return Array.isArray(v) ? v : []; }
    function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
    function num(v, lo, hi, def) { return isNum(v) ? SG.util.clamp(v, lo, hi) : def; }
    function color(v, def) { return typeof v === 'string' && HEX.test(v) ? v : def; }
    function unit(v) { return isNum(v) ? SG.util.clamp(v, 0, 1) : null; }

    function emptySticky() {
        return { grade: null, music: null, fx: [], sprites: [] };
    }

    // ---- look -------------------------------------------------------------------------------

    function look(pack) {
        const raw = obj(pack && pack.story && pack.story.look);
        const pal = obj(raw.palette);
        const palette = {};
        PALETTE_KEYS.forEach(function (k) { palette[k] = color(pal[k], DEFAULT_PALETTE[k]); });
        return {
            palette: palette,
            type: LOOK_TYPES.indexOf(raw.type) >= 0 ? raw.type : 'serif',
            ornament: ORNAMENTS.indexOf(raw.ornament) >= 0 ? raw.ornament : 'rule'
        };
    }

    // ---- effects ----------------------------------------------------------------------------

    function fxDef(pack, id) {
        if (typeof id !== 'string') return null;
        const defs = obj(pack.story.effects);
        if (own(defs, id)) {
            const d = defs[id];
            return SG.util.isObj(d) && own(FX_TYPES, d.type) ? { type: d.type, raw: d } : null;
        }
        return own(FX_TYPES, id) ? { type: id, raw: {} } : null;
    }

    function rectOf(raw) {
        if (!Array.isArray(raw) || raw.length !== 4 || !raw.every(isNum)) return null;
        return raw.map(function (v) { return SG.util.clamp(v, 0, 1); });
    }

    // Strict form for the check: four numbers, each inside [0, 1] (describe clamps instead).
    function rectValid(raw) {
        return Array.isArray(raw) && raw.length === 4 && raw.every(function (v) { return isNum(v) && v >= 0 && v <= 1; });
    }

    function cleanParam(p, raw) {
        switch (p.kind) {
            case 'n': return num(raw, p.lo, p.hi, p.def);
            case 'i': return Math.round(num(raw, p.lo, p.hi, p.def));
            case 'c': return color(raw, p.def);
            case 'cols': {
                const list = arr(raw).filter(function (c) { return typeof c === 'string' && HEX.test(c); }).slice(0, 4);
                return list.length ? list : p.def.slice();
            }
            case 'rect': return rectOf(raw);
            case 'meter': return SG.util.isId(raw) ? raw : null;
            case 'levels': {
                if (!Array.isArray(raw) || !raw.length) return null;
                return raw.slice(0, 8).map(function (v) { return v === null ? null : unit(v); });
            }
            default: return p.def;
        }
    }

    function fxEntry(pack, id) {
        const def = fxDef(pack, id);
        if (!def) return null;
        const spec = FX_TYPES[def.type];
        const params = {};
        Object.keys(spec.params).forEach(function (name) { params[name] = cleanParam(spec.params[name], def.raw[name]); });
        params.maxParticles = MAX_PARTICLES;
        return { id: id, type: def.type, pass: spec.pass, params: params };
    }

    function fxList(pack, ids) {
        const out = [];
        const seen = Object.create(null);
        ids.forEach(function (id) {
            if (out.length >= MAX_FX || typeof id !== 'string' || seen[id]) return;
            seen[id] = true;
            const e = fxEntry(pack, id);
            if (e) out.push(e);
        });
        return out;
    }

    // ---- grades, ambience, music ------------------------------------------------------------

    function gradeKnown(pack, id) {
        return typeof id === 'string' && (own(obj(pack.story.grades), id) || own(GRADE_PRESETS, id));
    }

    function ambienceKnown(pack, id) {
        return typeof id === 'string' && (own(obj(pack.story.ambiences), id) || AMBIENCE_IDS.indexOf(id) >= 0);
    }

    // No music cue yet, or the cue `none`: silence. Any other cue id selects a mood of the story's preset.
    function musicOf(pack, sticky) {
        const id = sticky && typeof sticky.music === 'string' ? sticky.music : '';
        if (!id || id === 'none' || !SG.util.isId(id)) return { kind: 'none' };
        const synth = pack.story.synth;
        let preset = 'calm';
        let extra = {};
        if (typeof synth === 'string' && SG.util.isId(synth)) preset = synth;
        else if (SG.util.isObj(synth)) {
            if (SG.util.isId(synth.preset)) preset = synth.preset;
            extra = obj(synth.moods);
        }
        const mood = MOODS.indexOf(id) >= 0 || own(extra, id) ? id : 'calm';
        return { kind: 'synth', preset: preset, mood: mood };
    }

    // ---- sticky presentation ----------------------------------------------------------------

    function copySticky(s) {
        const b = obj(s);
        return {
            grade: typeof b.grade === 'string' ? b.grade : null,
            music: typeof b.music === 'string' ? b.music : null,
            fx: arr(b.fx).filter(function (x) { return typeof x === 'string'; }),
            sprites: arr(b.sprites).filter(function (x) { return typeof x === 'string'; })
        };
    }

    // Returns a new sticky; the input is not changed. Ids that do not resolve leave the sticky as it was.
    function cue(pack, sticky, ev) {
        const next = copySticky(sticky);
        if (!SG.util.isObj(ev) || typeof ev.id !== 'string' || typeof ev.kind !== 'string') return next;
        const id = ev.id;
        const none = id === 'none';
        if (!none && !SG.util.isId(id)) return next;
        if (ev.kind === 'grade') {
            if (none) next.grade = null;
            else if (gradeKnown(pack, id)) next.grade = id;
        } else if (ev.kind === 'music') {
            next.music = none ? null : id;
        } else if (ev.kind === 'fx') {
            if (none) next.fx = [];
            else if (fxDef(pack, id) && next.fx.indexOf(id) < 0 && next.fx.length < MAX_FX) next.fx.push(id);
        } else if (ev.kind === 'sprite') {
            if (none) next.sprites = [];
            else if (own(obj(pack.story.sprites), id) && next.sprites.indexOf(id) < 0 && next.sprites.length < MAX_SPRITES) next.sprites.push(id);
        }
        return next;
    }

    // A sticky read from a save: every id must still resolve, the rest is dropped.
    function cleanSticky(pack, raw) {
        const b = obj(raw);
        const out = emptySticky();
        if (typeof b.grade === 'string' && gradeKnown(pack, b.grade)) out.grade = b.grade;
        if (typeof b.music === 'string' && SG.util.isId(b.music)) out.music = b.music;
        arr(b.fx).forEach(function (id) {
            if (fxDef(pack, id) && out.fx.indexOf(id) < 0 && out.fx.length < MAX_FX) out.fx.push(id);
        });
        arr(b.sprites).forEach(function (id) {
            if (typeof id === 'string' && own(obj(pack.story.sprites), id) && out.sprites.indexOf(id) < 0 && out.sprites.length < MAX_SPRITES) out.sprites.push(id);
        });
        return out;
    }

    // ---- sprites and hotspots ---------------------------------------------------------------

    function hitOf(pack, raw) {
        if (!SG.util.isObj(raw) || typeof raw.id !== 'string') return null;
        if (raw.kind === 'person' && own(pack.people, raw.id)) return { kind: 'person', id: raw.id };
        if (raw.kind === 'thing' && own(pack.things, raw.id)) return { kind: 'thing', id: raw.id };
        return null;
    }

    function spriteOf(pack, raw, key) {
        if (!SG.util.isObj(raw) || typeof raw.sheet !== 'string' || !NAME_RE.test(raw.sheet)) return null;
        return {
            key: typeof raw.key === 'string' && NAME_RE.test(raw.key) ? raw.key : key,
            sheet: raw.sheet,
            clip: typeof raw.clip === 'string' && CLIP_RE.test(raw.clip) ? raw.clip : null,
            x: num(raw.x, 0, 1, 0.5),
            y: num(raw.y, 0, 1, 0.88),
            layer: Math.round(num(raw.layer, 0, 2, 1)),
            scale: num(raw.scale, 0.2, 3, 1),
            flip: raw.flip === true,
            h: isNum(raw.h) ? SG.util.clamp(raw.h, 8, 2000) : null,
            hit: hitOf(pack, raw.hit)
        };
    }

    function spritesOf(pack, state, view, pick, sticky) {
        const out = [];
        arr(pick('sprites')).forEach(function (raw, i) {
            const s = spriteOf(pack, raw, 'p' + i);
            if (s) out.push(s);
        });
        const stand = obj(obj(pack.places[view.place]).stand);
        let auto = 0;
        view.people.forEach(function (id) {
            const person = pack.people[id];
            if (!person || typeof person.sheet !== 'string' || !NAME_RE.test(person.sheet)) return;
            if (out.some(function (s) { return s.sheet === person.sheet; })) return;
            const at = own(stand, id) && SG.util.isObj(stand[id]) ? stand[id] : null;
            if (!at) auto += 1;
            out.push({
                key: 'person:' + id, sheet: person.sheet, clip: null,
                x: at ? num(at.x, 0, 1, 0.5) : AUTO_X[(auto - 1) % AUTO_X.length],
                y: at ? num(at.y, 0, 1, 0.88) : 0.88,
                layer: at ? Math.round(num(at.layer, 0, 2, 1)) : 1,
                scale: 1, flip: false, h: null, hit: { kind: 'person', id: id }
            });
        });
        const defs = obj(pack.story.sprites);
        sticky.sprites.forEach(function (id) {
            if (!own(defs, id) || !SG.util.isObj(defs[id])) return;
            if (typeof defs[id].place === 'string' && defs[id].place !== state.place) return;
            const s = spriteOf(pack, defs[id], 'sticky:' + id);
            if (s) out.push(s);
        });
        return out.slice(0, MAX_SPRITES);
    }

    function hotspotsOf(view, list) {
        const out = [];
        arr(list).forEach(function (h) {
            if (!SG.util.isObj(h) || typeof h.id !== 'string') return;
            const rect = rectOf(h.rect);
            if (!rect) return;
            let shown = false;
            if (h.kind === 'thing') shown = view.things.indexOf(h.id) >= 0;
            else if (h.kind === 'person') shown = view.people.indexOf(h.id) >= 0;
            else if (h.kind === 'exit') shown = view.exits.some(function (e) { return e.dir === h.id; });
            if (shown) out.push({ kind: h.kind, id: h.id, rect: rect });
        });
        return out.slice(0, MAX_HOTSPOTS);
    }

    // ---- describe ---------------------------------------------------------------------------

    function describe(pack, state, sticky, opts) {
        const st = copySticky(sticky);
        const view = SG.world.view(pack, state);
        const place = own(pack.places, view.place) ? pack.places[view.place] : {};
        const variant = SG.world.variant(pack, state, view.place);
        // A variant's value replaces the place's value.
        const pick = function (key) {
            if (variant && own(variant, key)) return variant[key];
            return own(place, key) ? place[key] : undefined;
        };
        const beatImage = opts && typeof opts.beatImage === 'string' && NAME_RE.test(opts.beatImage) ? opts.beatImage : null;
        const placeGrade = pick('grade');
        const ambience = pick('ambience');
        const drift = pick('drift');
        return {
            place: view.place,
            variant: view.variant,
            image: beatImage || (typeof view.image === 'string' ? view.image : null),
            title: SG.pack.textKey(pack, 'place', view.place, 'name'),
            seed: 'place:' + view.place + ':' + (view.variant || ''),
            sprites: spritesOf(pack, state, view, pick, st),
            hotspots: hotspotsOf(view, pick('hotspots')),
            fx: fxList(pack, arr(pick('fx')).concat(st.fx)),
            grade: gradeKnown(pack, placeGrade) ? placeGrade : st.grade,
            ambience: ambienceKnown(pack, ambience) ? ambience : null,
            music: musicOf(pack, st),
            drift: typeof drift === 'boolean' ? drift : true,
            look: look(pack)
        };
    }

    // ---- presentation check (the linter only) -----------------------------------------------

    function badColor(out, where, v) {
        if (typeof v !== 'string' || !HEX.test(v)) out.push(where + ' must be #rrggbb');
    }

    function checkLook(out, story) {
        if (story.look === undefined) return;
        if (!SG.util.isObj(story.look)) { out.push('story.json: look must be an object'); return; }
        const l = story.look;
        if (l.palette !== undefined) {
            if (!SG.util.isObj(l.palette)) out.push('story.json: look.palette must be an object');
            else {
                Object.keys(l.palette).forEach(function (k) {
                    if (PALETTE_KEYS.indexOf(k) < 0) out.push('story.json: look.palette.' + k + ' is not a palette colour');
                    else badColor(out, 'story.json: look.palette.' + k, l.palette[k]);
                });
            }
        }
        if (l.type !== undefined && LOOK_TYPES.indexOf(l.type) < 0) out.push('story.json: look.type must be one of ' + LOOK_TYPES.join(', '));
        if (l.ornament !== undefined && ORNAMENTS.indexOf(l.ornament) < 0) out.push('story.json: look.ornament must be one of ' + ORNAMENTS.join(', '));
    }

    function checkParam(out, where, story, p, v) {
        const isCols = function (x) { return Array.isArray(x) && x.length > 0 && x.every(function (c) { return typeof c === 'string' && HEX.test(c); }); };
        const isLevels = function (x) {
            return Array.isArray(x) && x.length <= 8 && x.every(function (n) { return n === null || (isNum(n) && n >= 0 && n <= 1); });
        };
        if ((p.kind === 'n' || p.kind === 'i') && !isNum(v)) out.push(where + ' must be a number');
        else if (p.kind === 'c') badColor(out, where, v);
        else if (p.kind === 'cols' && !isCols(v)) out.push(where + ' must be a list of #rrggbb colours');
        else if (p.kind === 'rect' && !rectValid(v)) out.push(where + ' must be four numbers in [0, 1]');
        else if (p.kind === 'meter' && !(SG.util.isId(v) && own(obj(story.meters), v))) out.push(where + ' must name a meter');
        else if (p.kind === 'levels' && !isLevels(v)) out.push(where + ' must be up to 8 numbers in [0, 1] or null');
    }

    function checkEffects(out, story) {
        if (story.effects === undefined) return;
        if (!SG.util.isObj(story.effects)) { out.push('story.json: effects must be an object'); return; }
        Object.keys(story.effects).forEach(function (id) {
            const d = story.effects[id];
            const where = 'story.json: effects.' + id;
            if (!SG.util.isObj(d) || !own(FX_TYPES, d.type)) {
                out.push(where + ' needs a type of ' + Object.keys(FX_TYPES).join(', '));
                return;
            }
            const params = FX_TYPES[d.type].params;
            Object.keys(params).forEach(function (name) {
                if (d[name] !== undefined && d[name] !== null) checkParam(out, where + '.' + name, story, params[name], d[name]);
            });
        });
    }

    function checkAmbiences(out, story) {
        if (story.ambiences === undefined) return;
        if (!SG.util.isObj(story.ambiences)) { out.push('story.json: ambiences must be an object'); return; }
        Object.keys(story.ambiences).forEach(function (id) {
            const v = story.ambiences[id];
            const where = 'story.json: ambiences.' + id;
            if (typeof v === 'string') {
                if (AMBIENCE_IDS.indexOf(v) < 0) out.push(where + ' must name a built-in bed (' + AMBIENCE_IDS.join(', ') + ') or be a bed object');
            } else if (SG.util.isObj(v)) {
                const ok = v.base !== undefined ? AMBIENCE_IDS.indexOf(v.base) >= 0 : (Array.isArray(v.layers) && v.layers.length > 0);
                if (!ok) out.push(where + ' needs a built-in base or a list of layers');
            } else out.push(where + ' must be a built-in bed id or a bed object');
        });
    }

    function checkStorySprites(out, pack) {
        const sprites = pack.story.sprites;
        if (sprites === undefined) return;
        if (!SG.util.isObj(sprites)) { out.push('story.json: sprites must be an object'); return; }
        Object.keys(sprites).forEach(function (id) {
            const s = sprites[id];
            if (!SG.util.isObj(s) || typeof s.sheet !== 'string' || !NAME_RE.test(s.sheet)) out.push('story.json: sprites.' + id + ' needs a sheet name');
            else if (s.place !== undefined && !own(pack.places, s.place)) out.push('story.json: sprites.' + id + '.place names an unknown place');
        });
    }

    function exitKeys(place) {
        const keys = Object.keys(obj(place.exits));
        arr(place.variants).forEach(function (v) {
            Object.keys(obj(v.exits)).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
        });
        return keys;
    }

    function peopleIds(place) {
        const ids = [];
        const add = function (list) {
            arr(list).forEach(function (p) {
                const id = typeof p === 'string' ? p : (p && p.id);
                if (typeof id === 'string') ids.push(id);
            });
        };
        add(place.people);
        arr(place.variants).forEach(function (v) { add(v.people); });
        return ids;
    }

    function checkHotspot(out, pack, place, at, h) {
        if (!SG.util.isObj(h)) { out.push(at + ' must be an object'); return; }
        if (!rectValid(h.rect)) out.push(at + '.rect must be four numbers in [0, 1]');
        let known = null;
        if (h.kind === 'thing') known = own(pack.things, h.id);
        else if (h.kind === 'person') known = own(pack.people, h.id);
        else if (h.kind === 'exit') known = exitKeys(place).indexOf(h.id) >= 0;
        if (known === null) out.push(at + '.kind must be thing, person or exit');
        else if (!known) out.push(at + ' names an unknown ' + h.kind + ' ' + JSON.stringify(h.id));
    }

    function checkHolder(out, pack, where, holder, place) {
        arr(holder.fx).forEach(function (id) {
            if (!fxDef(pack, id)) out.push(where + ': fx ' + JSON.stringify(id) + ' is neither a story effect nor a built-in type');
        });
        if (holder.ambience !== undefined && !ambienceKnown(pack, holder.ambience)) {
            out.push(where + ': ambience ' + JSON.stringify(holder.ambience) + ' is neither a story ambience nor a built-in bed');
        }
        if (holder.grade !== undefined && !gradeKnown(pack, holder.grade)) {
            out.push(where + ': grade ' + JSON.stringify(holder.grade) + ' is neither a story grade nor a built-in preset');
        }
        if (holder.drift !== undefined && typeof holder.drift !== 'boolean') out.push(where + ': drift must be true or false');
        if (holder.hotspots !== undefined && !Array.isArray(holder.hotspots)) out.push(where + ': hotspots must be a list');
        arr(holder.hotspots).forEach(function (h, i) { checkHotspot(out, pack, place, where + ': hotspots[' + i + ']', h); });
        arr(holder.sprites).forEach(function (s, i) {
            if (!SG.util.isObj(s) || typeof s.sheet !== 'string' || !NAME_RE.test(s.sheet)) out.push(where + ': sprites[' + i + '] needs a sheet name');
            else if (s.hit !== undefined && !hitOf(pack, s.hit)) out.push(where + ': sprites[' + i + '].hit names an unknown person or thing');
        });
    }

    function checkPlaces(out, pack) {
        Object.keys(pack.places).forEach(function (id) {
            const place = pack.places[id];
            const where = 'places.json: place ' + id;
            checkHolder(out, pack, where, place, place);
            arr(place.variants).forEach(function (v) { checkHolder(out, pack, where + ' variant ' + v.id, v, place); });
            if (place.stand === undefined) return;
            if (!SG.util.isObj(place.stand)) { out.push(where + ': stand must be an object'); return; }
            const here = peopleIds(place);
            Object.keys(place.stand).forEach(function (pid) {
                const at = place.stand[pid];
                if (here.indexOf(pid) < 0) out.push(where + ': stand names ' + pid + ', who is not a person of this place');
                if (!SG.util.isObj(at) || !isNum(at.x) || !isNum(at.y)) out.push(where + ': stand.' + pid + ' needs numbers x and y');
            });
        });
    }

    function walkCues(node, found) {
        if (Array.isArray(node)) { node.forEach(function (x) { walkCues(x, found); }); return; }
        if (!SG.util.isObj(node)) return;
        if (SG.util.isObj(node.cue)) found.push(node.cue);
        Object.keys(node).forEach(function (k) { walkCues(node[k], found); });
    }

    // `sfx` and `music` cue ids are not checked: an unknown sfx is silent and any music id selects a mood.
    function checkCues(out, pack) {
        ['places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows'].forEach(function (section) {
            const found = [];
            walkCues(pack[section], found);
            found.forEach(function (c) {
                const where = section + '.json: cue ' + String(c.kind) + ' ' + JSON.stringify(c.id);
                if (c.id === 'none') return;
                if (c.kind === 'grade' && !gradeKnown(pack, c.id)) out.push(where + ' names no story grade or built-in preset');
                else if (c.kind === 'fx' && !fxDef(pack, c.id)) out.push(where + ' names no story effect or built-in type');
                else if (c.kind === 'sprite' && !own(obj(pack.story.sprites), c.id)) out.push(where + ' names no story sprite');
            });
        });
    }

    function check(pack) {
        const out = [];
        const story = pack.story;
        checkLook(out, story);
        checkEffects(out, story);
        checkAmbiences(out, story);
        checkStorySprites(out, pack);
        if (story.synth !== undefined && !(typeof story.synth === 'string' && SG.util.isId(story.synth)) && !SG.util.isObj(story.synth)) {
            out.push('story.json: synth must be a preset id or an object');
        }
        checkPlaces(out, pack);
        checkCues(out, pack);
        return out;
    }

    SG.scene = {
        FX_TYPES: FX_TYPES, GRADE_PRESETS: GRADE_PRESETS, AMBIENCE_IDS: AMBIENCE_IDS,
        LOOK_TYPES: LOOK_TYPES, ORNAMENTS: ORNAMENTS,
        emptySticky: emptySticky, cue: cue, cleanSticky: cleanSticky, describe: describe,
        musicOf: musicOf, look: look, check: check
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Write `pacing.js`: events of a turn become ordered steps**

File: `ui/js/desktop/apps/aura-saga/pacing.js`

```js
/* AuraSaga pacing: engine events to ordered presentation steps with waits, and ending view keys. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const CROSSFADE_MS = 450;
    const CROSSFADE_REDUCED_MS = 120;
    const CARD_MS = 1600;
    const CPS = Object.freeze({ slow: 28, normal: 45, fast: 90, instant: 0 });
    const AFTER_DESC_MS = 500;
    const LINE_BASE_MS = 350;
    const LINE_WORD_MS = 15;
    const LINE_MAX_MS = 1200;
    const SPEAKER_MS = 200;
    const BEFORE_INPUT_MS = 300;
    const MAX_ENDING_LINES = 12;
    const RECEIPTS = ['item', 'learn', 'slot', 'record', 'journal', 'meter'];
    const INPUT_STEPS = ['choices', 'window', 'ending'];

    function own(o, k) {
        return o !== null && typeof o === 'object' && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function wordsOf(lang, key) {
        const text = SG.text.lookup(lang && lang.tables, key);
        return text === null ? 0 : SG.text.wordCount(text);
    }

    function classOf(pack, key, speaker) {
        const prefix = 'saga.' + pack.id + '.';
        const rest = typeof key === 'string' && key.indexOf(prefix) === 0 ? key.slice(prefix.length) : '';
        if (/^place\.[a-z0-9_]+\.(desc|variant\.[a-z0-9_]+)$/.test(rest)) return 'desc';
        const head = rest.split('.')[0];
        if (head === 'beat' || head === 'journal' || head === 'window') return head;
        return speaker ? 'speech' : 'line';
    }

    // Lines that belong together: the lines of one beat, and a greeting or the lines of a topic.
    function groupOf(step) {
        if (step.cls === 'beat') return 'beat';
        return /\.(topic|greet)\.[a-z0-9_.]+$/.test(String(step.key)) ? 'talk' : null;
    }

    // The pause before `step`, given the previous step that took time (a say, a refusal or a heading).
    function pauseMs(step, prev) {
        if (!step) return 0;
        if (INPUT_STEPS.indexOf(step.s) >= 0) return BEFORE_INPUT_MS;
        if (step.s !== 'say' || !prev || prev.s !== 'say') return 0;
        if (prev.cls === 'desc') return AFTER_DESC_MS;
        const group = groupOf(step);
        if (!group || groupOf(prev) !== group) return 0;
        let ms = Math.min(LINE_MAX_MS, LINE_BASE_MS + LINE_WORD_MS * (prev.words || 0));
        if ((prev.speaker || null) !== (step.speaker || null)) ms += SPEAKER_MS;
        return ms;
    }

    function options(list, prefix) {
        return (Array.isArray(list) ? list : []).map(function (o) {
            const enabled = o.enabled !== false;
            return {
                id: prefix + o.id, label: { key: o.key }, cost: o.cost ? SG.util.clone(o.cost) : null,
                enabled: enabled, why: enabled ? null : 'cost'
            };
        });
    }

    function cardKey(pack, lang, ev, prevChapter) {
        const phaseKey = SG.pack.textKey(pack, 'phase', ev.phase, 'name');
        if (SG.words.has(lang, pack, phaseKey)) return phaseKey;
        if (ev.chapter !== prevChapter) return SG.pack.textKey(pack, 'chapter', ev.chapter, 'name');
        return 'saga.ui.phase.passes';
    }

    function markOf(ev) {
        const step = {};
        Object.keys(ev).forEach(function (k) { if (k !== 't') step[k] = ev[k]; });
        step.s = 'mark';
        step.wait = 'none';
        step.t = ev.t;
        return step;
    }

    function stepsFor(pack, lang, ev, o) {
        switch (ev.t) {
            case 'text':
                return [{
                    s: 'say', wait: 'type', key: ev.key, speaker: ev.speaker || null,
                    cls: classOf(pack, ev.key, ev.speaker), words: wordsOf(lang, ev.key)
                }];
            case 'place':
                return [{
                    s: 'heading', wait: 'fade', place: ev.id, variant: ev.variant || null, first: ev.first === true,
                    fadeMs: o.reduced ? CROSSFADE_REDUCED_MS : CROSSFADE_MS
                }];
            case 'meter':
                return [{ s: 'hud', wait: 'none', meter: ev.id, from: ev.from, to: ev.to, pay: false }];
            case 'item': case 'learn': case 'slot': case 'record':
                return [markOf(ev)];
            case 'journal':
                return [markOf(ev), {
                    s: 'say', wait: 'type', key: ev.key, speaker: null, cls: 'journal', words: wordsOf(lang, ev.key)
                }];
            case 'cue':
                return [{ s: 'cue', wait: 'none', kind: ev.kind, id: ev.id }];
            case 'phase':
                return [{
                    s: 'card', wait: 'none', key: cardKey(pack, lang, ev, o.prevChapter), chapter: ev.chapter,
                    phase: ev.phase, ms: CARD_MS
                }];
            case 'talk':
                return [{ s: 'talk', wait: 'none', person: ev.person, on: ev.on === true }];
            case 'topics':
                return [{ s: 'topics', wait: 'input', person: ev.person, options: options(ev.options, 'topic:') }];
            case 'choices':
                return [{ s: 'choices', wait: 'input', beat: ev.beat, options: options(ev.options, 'choose:') }];
            case 'window':
                return [{ s: 'window', wait: 'input', id: ev.id, instance: ev.instance }];
            case 'refuse':
                return [{ s: 'refuse', wait: 'type', why: ev.why, key: ev.key }];
            case 'ending':
                return [{ s: 'ending', wait: 'input', id: ev.id }];
            default:
                return [];
        }
    }

    // Rule 1: the leading meter events that pay the command's cost, one per cost key.
    function takePayment(events, cost) {
        if (!SG.util.isObj(cost)) return { paid: [], rest: events };
        let lead = 0;
        while (lead < events.length && events[lead].t === 'meter') lead += 1;
        const at = [];
        Object.keys(cost).forEach(function (k) {
            for (let i = 0; i < lead; i += 1) {
                if (events[i].id === k && at.indexOf(i) < 0) { at.push(i); break; }
            }
        });
        at.sort(function (a, b) { return a - b; });
        return {
            paid: at.map(function (i) { return events[i]; }),
            rest: events.filter(function (e, i) { return at.indexOf(i) < 0; })
        };
    }

    // Rule 6, and the same for choices and windows: the input event goes last, the events after it move before it.
    function splitInput(events) {
        const ending = events.filter(function (e) { return e.t === 'ending'; })[0] || null;
        const term = ending || events.filter(function (e) { return e.t === 'choices' || e.t === 'window'; })[0] || null;
        if (!term) return { body: events, term: null };
        return {
            term: term,
            body: events.filter(function (e) {
                if (e === term) return false;
                return !(ending && (e.t === 'choices' || e.t === 'window' || e.t === 'ending'));
            })
        };
    }

    // Rule 2: receipts that precede the command's text come after it. A choice has no text of its own.
    function receiptsAfterProse(events, command) {
        if (command && command.verb === 'choose') return events;
        let at = -1;
        for (let i = 0; i < events.length && at < 0; i += 1) {
            if (events[i].t === 'text') at = i;
        }
        if (at <= 0) return events;
        const before = events.slice(0, at);
        const moved = before.filter(function (e) { return RECEIPTS.indexOf(e.t) >= 0; });
        if (!moved.length) return events;
        const kept = before.filter(function (e) { return RECEIPTS.indexOf(e.t) < 0; });
        return kept.concat([events[at]], moved, events.slice(at + 1));
    }

    function beatImageOf(pack, beatId) {
        const beat = own(pack.beats, beatId) ? pack.beats[beatId] : null;
        const image = beat && beat.scene ? beat.scene.image : null;
        return typeof image === 'string' && image ? image : null;
    }

    // The beat id of a beat line key (saga.<story>.beat.<id>.<n>), else null.
    function beatOfLine(pack, key) {
        const prefix = 'saga.' + pack.id + '.beat.';
        if (typeof key !== 'string' || key.indexOf(prefix) !== 0) return null;
        const parts = key.slice(prefix.length).split('.');
        return parts.length === 2 && /^[0-9]+$/.test(parts[1]) ? parts[0] : null;
    }

    function plan(pack, lang, events, opts) {
        const o = opts || {};
        const all = (Array.isArray(events) ? events : []).filter(function (e) { return SG.util.isObj(e) && typeof e.t === 'string'; });
        const pay = takePayment(all, o.command ? o.command.cost : null);
        const split = splitInput(pay.rest);
        const seq = receiptsAfterProse(split.body, o.command || null);
        const shown = Object.create(null);
        const steps = [];
        const image = function (beatId) {
            const id = beatId === null ? null : beatImageOf(pack, beatId);
            if (!id || shown[beatId]) return;
            shown[beatId] = true;
            steps.push({ s: 'stageImage', wait: 'none', image: id });
        };
        pay.paid.forEach(function (e) {
            steps.push({ s: 'hud', wait: 'none', meter: e.id, from: e.from, to: e.to, pay: true });
        });
        seq.forEach(function (ev) {
            if (ev.t === 'text') image(beatOfLine(pack, ev.key));
            stepsFor(pack, lang, ev, o).forEach(function (s) { steps.push(s); });
        });
        if (split.term) {
            if (split.term.t === 'choices') image(split.term.beat);
            stepsFor(pack, lang, split.term, o).forEach(function (s) { steps.push(s); });
        }
        const out = [];
        let prev = null;
        steps.forEach(function (s) {
            const ms = pauseMs(s, prev);
            if (ms > 0) {
                // The pause comes before a picture change that belongs to the next line.
                let at = out.length;
                while (at > 0 && out[at - 1].s === 'stageImage') at -= 1;
                out.splice(at, 0, { s: 'pause', wait: 'pause', ms: ms });
            }
            out.push(s);
            if (s.s === 'say' || s.s === 'refuse' || s.s === 'heading') prev = s;
        });
        return out;
    }

    // The title key and the numbered line keys (1, 2, ...) of an ending that the story table holds.
    function ending(pack, lang, endingId) {
        const lineKeys = [];
        for (let n = 1; n <= MAX_ENDING_LINES; n += 1) {
            const key = SG.pack.textKey(pack, 'ending', endingId, n);
            if (!SG.words.has(lang, pack, key)) break;
            lineKeys.push(key);
        }
        return { titleKey: SG.pack.textKey(pack, 'ending', endingId, 'title'), lineKeys: lineKeys };
    }

    SG.pacing = {
        CROSSFADE_MS: CROSSFADE_MS, CROSSFADE_REDUCED_MS: CROSSFADE_REDUCED_MS, CARD_MS: CARD_MS, CPS: CPS,
        plan: plan, pauseMs: pauseMs, ending: ending
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Write `interlude.js`: fallback lines and options of an AI window**

File: `ui/js/desktop/apps/aura-saga/interlude.js`

```js
/* AuraSaga interlude: AI-window play through the hand-written fallbacks. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function empty() {
        return { bundle: null, fallback: null, fact: null };
    }

    // `ai` is the seam for the AI phase and is always null here: the hand-written fallback plays.
    // Returns null when the window is unknown or no fallback holds.
    function open(pack, state, windowId, instance, ai) {
        const fb = SG.director.pickFallback(pack, state, windowId);
        if (!fb) return null;
        const lines = [];
        for (let n = 1; n <= fb.lines; n += 1) {
            lines.push({ key: SG.pack.textKey(pack, 'window', windowId, fb.id, n) });
        }
        const options = fb.options.map(function (o) {
            return {
                id: o.id,
                label: { key: SG.pack.textKey(pack, 'window', windowId, fb.id, 'opt', o.id) },
                bundle: o.bundle || null
            };
        });
        return {
            window: windowId, instance: instance, source: 'fallback', fallback: fb.id,
            lines: lines, options: options, fact: null, continueOnly: options.length === 0
        };
    }

    function commands(view) {
        const options = view && Array.isArray(view.options) ? view.options : [];
        return options.map(function (o) {
            return { id: 'choose:' + o.id, verb: 'choose', choice: o.id, cost: null, enabled: true };
        });
    }

    // The parser matches `choose:` ids only against names of the kind `choice`.
    function names(view, lang, pack) {
        const options = view && Array.isArray(view.options) ? view.options : [];
        return options.map(function (o) {
            const text = SG.text.lookup(lang && lang.tables, o.label.key);
            return { kind: 'choice', id: o.id, names: text === null ? [] : [text] };
        });
    }

    // The pick that engine.applyOption takes for an option id; null or an unknown id picks nothing.
    function choice(view, optionId) {
        const options = view && Array.isArray(view.options) ? view.options : [];
        const found = options.filter(function (o) { return o.id === optionId; })[0] || null;
        return {
            bundle: found ? found.bundle : null,
            fallback: view && typeof view.fallback === 'string' ? view.fallback : null,
            fact: null
        };
    }

    SG.interlude = { open: open, commands: commands, names: names, choice: choice, empty: empty };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Write `log-core.js`: shapes and cleaning of the saved log**

File: `ui/js/desktop/apps/aura-saga/log-core.js`

```js
/* AuraSaga log-core: log entry builders, cleaning a loaded log and the sticky snapshot in the save log. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    // Entry shapes (contract 2.3):
    //   { k: 't', key, sp?, cls? }  story text, sp = speaker person id
    //   { k: 'h', place, variant }  place heading
    //   { k: 'c', s }               command echo
    //   { k: 'u', key, p? }         UI line with flat params
    //   { k: 'm', t, a, b?, c? }    receipt; item (op, id), learn (set, id), slot (slot, op, id),
    //                               record (entry, variant), journal (text key)
    //   { k: 'ai', p: [string] }    AI paragraphs (built here, dropped by clean in this phase)
    //   { k: 'pres', grade, music, fx, sprites, win }  last entry of a save only
    const LIVE_MAX = 400;
    const SAVE_ENTRIES = 199;
    const SENTENCE_MAX = 200;
    const AI_MAX = 900;
    const PARAM_MAX = 6;
    const CLASSES = ['line', 'desc', 'speech', 'beat', 'window', 'journal', 'refuse', 'sys', 'echo', 'mark', 'ending'];
    const MARKS = ['item', 'learn', 'slot', 'record', 'journal'];
    const KEY_RE = /^saga\.([a-z0-9_]+)\.[a-z0-9_.]+$/;
    const PARAM_NAME_RE = /^[a-z][a-z0-9_]{0,39}$/;

    function own(o, k) {
        return o !== null && typeof o === 'object' && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
    }

    // ---- builders ---------------------------------------------------------------------------

    function text(key, sp, cls) {
        const e = { k: 't', key: key };
        if (sp) e.sp = sp;
        if (cls) e.cls = cls;
        return e;
    }

    function heading(place, variant) {
        return { k: 'h', place: place, variant: variant || null };
    }

    function command(s) {
        return { k: 'c', s: SG.util.plainLine(s, SENTENCE_MAX) };
    }

    function ui(key, params) {
        const e = { k: 'u', key: key };
        if (SG.util.isObj(params)) e.p = SG.util.clone(params);
        return e;
    }

    function mark(t, a, b, c) {
        const e = { k: 'm', t: t, a: a };
        if (b !== undefined) e.b = b;
        if (c !== undefined) e.c = c;
        return e;
    }

    function ai(paragraphs) {
        const list = Array.isArray(paragraphs) ? paragraphs : [];
        return { k: 'ai', p: list.map(function (p) { return SG.util.plainLine(p, AI_MAX); }).filter(Boolean) };
    }

    // ---- cleaning ---------------------------------------------------------------------------

    function keyOk(pack, key) {
        if (typeof key !== 'string') return false;
        const m = KEY_RE.exec(key);
        return !!m && (m[1] === 'ui' || m[1] === pack.id);
    }

    function itemIds(pack) {
        const ids = Array.isArray(pack.story.items) ? pack.story.items.slice() : [];
        Object.keys(pack.story.slots).forEach(function (s) { ids.push.apply(ids, pack.story.slots[s].pool || []); });
        return ids;
    }

    function line(v, max) {
        return typeof v === 'string' ? SG.util.plainLine(v, max) : '';
    }

    function cleanParams(raw) {
        if (!SG.util.isObj(raw)) return null;
        const keys = Object.keys(raw);
        if (keys.length > PARAM_MAX) return null;
        const out = {};
        for (let i = 0; i < keys.length; i += 1) {
            const v = raw[keys[i]];
            if (!PARAM_NAME_RE.test(keys[i])) return null;
            if (typeof v === 'number' && Number.isFinite(v)) out[keys[i]] = v;
            else if (typeof v === 'string') out[keys[i]] = SG.util.plainLine(v, SENTENCE_MAX);
            else return null;
        }
        return out;
    }

    function cleanMark(pack, e) {
        const story = pack.story;
        const t = e.t;
        if (MARKS.indexOf(t) < 0) return null;
        if (t === 'item') {
            return (e.a === 'give' || e.a === 'take') && itemIds(pack).indexOf(e.b) >= 0 ? { k: 'm', t: t, a: e.a, b: e.b } : null;
        }
        if (t === 'learn') {
            return own(story.sets, e.a) && story.sets[e.a].indexOf(e.b) >= 0 ? { k: 'm', t: t, a: e.a, b: e.b } : null;
        }
        if (t === 'slot') {
            const pool = own(story.slots, e.a) ? story.slots[e.a].pool || [] : [];
            return (e.b === 'put' || e.b === 'remove') && pool.indexOf(e.c) >= 0 ? { k: 'm', t: t, a: e.a, b: e.b, c: e.c } : null;
        }
        if (t === 'record') {
            return own(story.records, e.a) && story.records[e.a].indexOf(e.b) >= 0 ? { k: 'm', t: t, a: e.a, b: e.b } : null;
        }
        const m = typeof e.a === 'string' ? KEY_RE.exec(e.a) : null;
        return m && m[1] === pack.id && e.a.indexOf('saga.' + pack.id + '.journal.') === 0 ? { k: 'm', t: t, a: e.a } : null;
    }

    function cleanEntry(pack, e) {
        if (e.k === 't') {
            if (!keyOk(pack, e.key)) return null;
            const out = { k: 't', key: e.key };
            if (e.sp !== undefined) {
                if (!own(pack.people, e.sp)) return null;
                out.sp = e.sp;
            }
            if (e.cls !== undefined) {
                if (CLASSES.indexOf(e.cls) < 0) return null;
                out.cls = e.cls;
            }
            return out;
        }
        if (e.k === 'h') {
            if (!own(pack.places, e.place)) return null;
            const v = e.variant === null || e.variant === undefined ? null : e.variant;
            if (v !== null && !pack.places[e.place].variants.some(function (x) { return x.id === v; })) return null;
            return { k: 'h', place: e.place, variant: v };
        }
        if (e.k === 'c') {
            const s = line(e.s, SENTENCE_MAX);
            return s ? { k: 'c', s: s } : null;
        }
        if (e.k === 'u') {
            if (!keyOk(pack, e.key)) return null;
            const out = { k: 'u', key: e.key };
            if (e.p !== undefined) {
                const p = cleanParams(e.p);
                if (!p) return null;
                out.p = p;
            }
            return out;
        }
        if (e.k === 'm') return cleanMark(pack, e);
        return null;
    }

    function cleanWin(pack, raw) {
        if (!SG.util.isObj(raw) || !own(pack.windows, raw.id)) return null;
        const max = pack.windows[raw.id].instances;
        if (!Number.isInteger(raw.instance) || raw.instance < 1 || raw.instance > max) return null;
        return { id: raw.id, instance: raw.instance };
    }

    // `win` is checked against the pack only; the caller checks it against the loaded state (instances left).
    function clean(pack, list) {
        const src = Array.isArray(list) ? list : [];
        let pres = null;
        const entries = [];
        src.forEach(function (e) {
            if (!SG.util.isObj(e)) return;
            if (e.k === 'pres') { pres = e; return; }
            const c = cleanEntry(pack, e);
            if (c) entries.push(c);
        });
        return {
            entries: entries.slice(-LIVE_MAX),
            sticky: pres ? SG.scene.cleanSticky(pack, pres) : SG.scene.emptySticky(),
            win: pres ? cleanWin(pack, pres.win) : null
        };
    }

    // The last 199 entries and one final `pres` entry, so saveCore's slice(-200) keeps the snapshot.
    function forSave(entries, sticky, win) {
        const list = (Array.isArray(entries) ? entries : []).filter(function (e) {
            return SG.util.isObj(e) && e.k !== 'pres';
        }).slice(-SAVE_ENTRIES);
        const s = SG.util.isObj(sticky) ? sticky : SG.scene.emptySticky();
        const w = SG.util.isObj(win) && typeof win.id === 'string' && Number.isInteger(win.instance)
            ? { id: win.id, instance: win.instance } : null;
        const out = SG.util.clone(list);
        out.push({
            k: 'pres',
            grade: typeof s.grade === 'string' ? s.grade : null,
            music: typeof s.music === 'string' ? s.music : null,
            fx: Array.isArray(s.fx) ? s.fx.slice() : [],
            sprites: Array.isArray(s.sprites) ? s.sprites.slice() : [],
            win: w
        });
        return out;
    }

    SG.logCore = {
        LIVE_MAX: LIVE_MAX, text: text, heading: heading, command: command, ui: ui, mark: mark, ai: ai,
        clean: clean, forSave: forSave
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 7: Write `prefs.js`: settings and progress**

File: `ui/js/desktop/apps/aura-saga/prefs.js`

```js
/* AuraSaga prefs: settings defaults and cleaning, progress model. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const SETTINGS = Object.freeze({ music: 0.6, ambience: 0.7, sfx: 0.8, muted: false, textSpeed: 'normal', motion: 'system' });
    const TEXT_SPEEDS = ['slow', 'normal', 'fast', 'instant'];
    const MOTIONS = ['system', 'full', 'reduced'];
    const VOLUMES = ['music', 'ambience', 'sfx'];
    const MAX_STORIES = 16;
    const MAX_ENDINGS = 16;
    const MAX_RUNS = 1000000;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function isNum(v) {
        return typeof v === 'number' && Number.isFinite(v);
    }

    // Volumes are numbers in [0, 1] in steps of 0.05.
    function volume(v, def) {
        if (!isNum(v)) return def;
        return Math.round(SG.util.clamp(v, 0, 1) * 20) / 20;
    }

    function cleanSettings(raw) {
        const r = SG.util.isObj(raw) ? raw : {};
        const out = {};
        VOLUMES.forEach(function (k) { out[k] = volume(r[k], SETTINGS[k]); });
        out.muted = typeof r.muted === 'boolean' ? r.muted : SETTINGS.muted;
        out.textSpeed = TEXT_SPEEDS.indexOf(r.textSpeed) >= 0 ? r.textSpeed : SETTINGS.textSpeed;
        out.motion = MOTIONS.indexOf(r.motion) >= 0 ? r.motion : SETTINGS.motion;
        return out;
    }

    // A timestamp a Date can hold; anything else is dropped.
    function stamp(v) {
        return isNum(v) && Math.abs(v) <= 8.64e15 ? v : null;
    }

    function cleanRecord(raw) {
        const r = SG.util.isObj(raw) ? raw : {};
        const endings = [];
        (Array.isArray(r.endings) ? r.endings : []).forEach(function (id) {
            if (SG.util.isId(id) && endings.indexOf(id) < 0 && endings.length < MAX_ENDINGS) endings.push(id);
        });
        return {
            endings: endings,
            last: stamp(r.last),
            runs: Number.isInteger(r.runs) ? SG.util.clamp(r.runs, 0, MAX_RUNS) : 0
        };
    }

    function cleanProgress(raw) {
        const out = { v: 1, stories: {} };
        const src = SG.util.isObj(raw) && SG.util.isObj(raw.stories) ? raw.stories : {};
        Object.keys(src).forEach(function (id) {
            if (SG.util.isId(id) && Object.keys(out.stories).length < MAX_STORIES) out.stories[id] = cleanRecord(src[id]);
        });
        return out;
    }

    // Both note functions return a new progress; the argument is not changed.
    function noteStart(progress, storyId, at) {
        const next = cleanProgress(progress);
        if (!SG.util.isId(storyId)) return next;
        if (!own(next.stories, storyId) && Object.keys(next.stories).length >= MAX_STORIES) return next;
        const rec = own(next.stories, storyId) ? next.stories[storyId] : cleanRecord(null);
        rec.runs = Math.min(MAX_RUNS, rec.runs + 1);
        if (stamp(at) !== null) rec.last = at;
        next.stories[storyId] = rec;
        return next;
    }

    function noteEnding(progress, storyId, endingId, at) {
        const next = cleanProgress(progress);
        if (!SG.util.isId(storyId) || !SG.util.isId(endingId)) return { progress: next, isNew: false };
        if (!own(next.stories, storyId) && Object.keys(next.stories).length >= MAX_STORIES) return { progress: next, isNew: false };
        const rec = own(next.stories, storyId) ? next.stories[storyId] : cleanRecord(null);
        const isNew = rec.endings.indexOf(endingId) < 0 && rec.endings.length < MAX_ENDINGS;
        if (isNew) rec.endings.push(endingId);
        if (stamp(at) !== null) rec.last = at;
        next.stories[storyId] = rec;
        return { progress: next, isNew: isNew };
    }

    function found(progress, storyId) {
        const p = cleanProgress(progress);
        return own(p.stories, storyId) ? p.stories[storyId].endings.slice() : [];
    }

    SG.prefs = {
        SETTINGS: SETTINGS, cleanSettings: cleanSettings, cleanProgress: cleanProgress,
        noteStart: noteStart, noteEnding: noteEnding, found: found
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 8: Teach the linter the presentation keys**

The linter accepts the tagline key and reports bad presentation data through `scene.check`. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/aura-saga-lint.mjs b/scripts/aura-saga-lint.mjs
index f5b233d61..6ef3a2b13 100644
--- a/scripts/aura-saga-lint.mjs
+++ b/scripts/aura-saga-lint.mjs
@@ -26,7 +26,16 @@ export const STOCK_PHRASES_DE = [
     'wie gebannt',
 ];
 
-const NEED = ['core', 'pack-schema', 'pack', 'text'];
+// Story-table keys that need no source of their own: per-story overrides of in-world lines, the shelf tagline and
+// chapter and phase names (contract section 10.1). Tested against the key without the story prefix.
+export const ALLOWED_PATTERNS = [
+    /^ui\.[a-z0-9_.]+$/,
+    /^tagline$/,
+    /^chapter\.[a-z0-9_]+\.name$/,
+    /^phase\.[a-z0-9_]+\.name$/,
+];
+
+const NEED = ['core', 'pack-schema', 'pack', 'text', 'scene'];
 const PLACE_WORDS = 90;
 const BEAT_WORDS = 160;
 const BUNDLE_EFFECTS = ['add', 'set', 'clear', 'learn', 'give'];
@@ -240,7 +249,8 @@ function checkText(SG, pack, table, prefix, found, errors, warnings) {
             continue;
         }
         const suffix = key.slice(prefix.length);
-        if (req.has(suffix) || allowed.has(suffix) || isExtraEndingLine(suffix, prefix, table, endings)) continue;
+        if (req.has(suffix) || allowed.has(suffix) || ALLOWED_PATTERNS.some((r) => r.test(suffix))) continue;
+        if (isExtraEndingLine(suffix, prefix, table, endings)) continue;
         warnings.push(`text: unused key ${key}`);
     }
 }
@@ -513,6 +523,7 @@ export function lintFiles(files, table, options = {}) {
     checkChoices(pack, errors);
     checkAi(pack, errors);
     checkReach(pack, found, errors);
+    errors.push(...Array.from(SG.scene.check(pack) || [], String));
     checkArt(pack, Array.isArray(options.artFiles) ? options.artFiles : null, errors, warnings);
     if (locale === 'de') checkProse(flat, warnings);
     return { errors, warnings };
```

- [ ] **Step 9: Give the test story its look, effects, ambience and phase names**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/3d/aura-saga/v1/probe/story.json b/ui/3d/aura-saga/v1/probe/story.json
index fe1b1d652..953afb09b 100644
--- a/ui/3d/aura-saga/v1/probe/story.json
+++ b/ui/3d/aura-saga/v1/probe/story.json
@@ -17,5 +17,17 @@
   "verbs": { "pfeifen": { "target": "none" }, "warten": { "target": "none" } },
   "endings": ["ueberfahrt", "bleiben", "nacht"],
   "grades": { "nacht": { "tint": "#1a2a4a", "mode": "multiply", "amount": 0.55, "vignette": 0.35 } },
-  "synth": "calm"
+  "synth": "calm",
+  "look": {
+    "palette": { "ink": "#1d2730", "paper": "#d9d2c2", "accent": "#b4643c", "shade": "#3a4a58", "glow": "#f2c879" },
+    "type": "serif",
+    "ornament": "wave"
+  },
+  "ambiences": { "wasser": "water", "wind": "wind", "haus": "room" },
+  "effects": {
+    "dunst": { "type": "fog", "density": 0.35, "height": 0.4, "speed": 0.04, "layers": 3, "color": "#b9c0c6" },
+    "pegel": { "type": "waterline", "meter": "tide", "levels": [0.88, 0.82, 0.74, 0.66], "color": "#2a4a58", "alpha": 0.5, "reflect": 0.3, "wave": 0.005 },
+    "staub": { "type": "dust", "density": 0.18, "size": 0.25, "speed": 0.08, "color": "#e8d8b0", "alpha": 0.3, "beam": [0.62, 0.1, 0.25, 0.6] },
+    "lampe": { "type": "candle", "x": 0.7, "y": 0.55, "radius": 0.3, "warmth": "#ffb060", "flicker": 0.4 }
+  }
 }
```

```diff
diff --git a/ui/3d/aura-saga/v1/probe/places.json b/ui/3d/aura-saga/v1/probe/places.json
index f28901f4d..30059c217 100644
--- a/ui/3d/aura-saga/v1/probe/places.json
+++ b/ui/3d/aura-saga/v1/probe/places.json
@@ -2,21 +2,31 @@
   "steg": {
     "exits": { "n": { "to": "haus" }, "down": { "to": "ufer" } },
     "things": ["fluss", "bank"],
-    "people": [ { "id": "faehrmann" } ]
+    "people": [ { "id": "faehrmann" } ],
+    "fx": ["dunst"],
+    "ambience": "wasser"
   },
   "haus": {
     "open": { "phase": "daemmerung" },
     "exits": { "s": { "to": "steg" }, "in": { "to": "kammer", "when": { "has": "schluessel" } } },
-    "things": ["buch", "schrank", { "id": "lampe", "when": { "not": { "flag": "found_lampe" } } }]
+    "things": ["buch", "schrank", { "id": "lampe", "when": { "not": { "flag": "found_lampe" } } }],
+    "fx": ["staub"],
+    "ambience": "haus",
+    "grade": "candle"
   },
   "kammer": {
     "exits": { "out": { "to": "haus" }, "down": { "to": "ufer" } },
-    "things": [ { "id": "brief", "when": { "not": { "flag": "found_brief" } } } ]
+    "things": [ { "id": "brief", "when": { "not": { "flag": "found_brief" } } } ],
+    "fx": ["lampe"],
+    "ambience": "haus",
+    "grade": "candle"
   },
   "ufer": {
     "exits": { "up": { "to": "steg" } },
     "things": ["fluss", { "id": "muschel", "when": { "not": { "flag": "found_muschel" } } }],
     "people": [ { "id": "kind" } ],
+    "fx": ["dunst", "pegel"],
+    "ambience": "wasser",
     "variants": [
       { "id": "flut", "when": { "meter": "tide", "gte": 2 }, "text": true,
         "exits": { "up": null, "boat": { "to": "kahn" } } }
@@ -24,9 +34,12 @@
   },
   "kahn": {
     "exits": { "out": { "to": "ufer" } },
-    "things": ["ruder"]
+    "things": ["ruder"],
+    "fx": ["dunst", "pegel"],
+    "ambience": "wasser"
   },
   "drueben": {
-    "exits": {}
+    "exits": {},
+    "ambience": "wind"
   }
 }
```

```diff
diff --git a/assets/aura-saga/stories/probe/text/de/04-system.md b/assets/aura-saga/stories/probe/text/de/04-system.md
index 36ac0a881..a2ec04eea 100644
--- a/assets/aura-saga/stories/probe/text/de/04-system.md
+++ b/assets/aura-saga/stories/probe/text/de/04-system.md
@@ -1,4 +1,4 @@
-# Die letzte Fähre: Titel, Anzeigen, Wörter, Tasche, Verben
+# Die letzte Fähre: Titel, Anzeigen, Wörter, Tasche, Verben, Untertitel, Phasen
 
 ### title
 Die letzte Fähre
@@ -52,3 +52,14 @@ Warten
 
 ### verb.warten.alias
 warten|warte|abwarten|ausharren
+
+## Untertitel und Phasen
+
+### tagline
+Eine Lampe im Fenster, ein Fluss, der steigt.
+
+### phase.daemmerung.name
+Dämmerung am Fluss
+
+### phase.nacht.name
+Die Nacht kommt auf
```

- [ ] **Step 10: Compile the test story text**

Run: `node scripts/aura-saga-text.mjs probe`

Expected: exit code 0. It rewrites `ui/lang/aura-saga/probe/de.json` with three new keys.

- [ ] **Step 11: Run the suite and the linter**

Run: `node scripts/test-aura-saga-scene.mjs`

Expected: exit code 0 and 15 lines that start with `PASS`.

Run: `node scripts/aura-saga-lint.mjs probe`

Expected: exit code 0.

- [ ] **Step 12: Write the failing Go guard for the shelf file**

File: `ui/desktop_aura_saga_data_test.go`

```go
package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

// AuraSaga data guards: the hand-written shelf file (3d/aura-saga/v1/shelf.json) and the story folders it lists.

const (
	auraSagaDataShelfFile = "3d/aura-saga/v1/shelf.json"
	auraSagaDataShelfCap  = 64 * 1024
)

var auraSagaDataNameRE = regexp.MustCompile(`^[a-z0-9_-]{1,64}$`)
var auraSagaDataStoryRE = regexp.MustCompile(`^[a-z][a-z0-9_]{0,39}$`)

type auraSagaDataShelf struct {
	V       int                   `json:"v"`
	Stories []auraSagaDataStories `json:"stories"`
}

type auraSagaDataStories struct {
	ID    string   `json:"id"`
	Shelf any      `json:"shelf"`
	Art   []string `json:"art"`
	Atlas bool     `json:"atlas"`
}

func TestAuraSagaShelf(t *testing.T) {
	raw, err := os.ReadFile(auraSagaDataShelfFile)
	if err != nil {
		t.Fatalf("read %s: %v", auraSagaDataShelfFile, err)
	}
	if len(raw) > auraSagaDataShelfCap {
		t.Fatalf("%s is %d bytes, the cap is %d", auraSagaDataShelfFile, len(raw), auraSagaDataShelfCap)
	}
	var shelf auraSagaDataShelf
	if err := json.Unmarshal(raw, &shelf); err != nil {
		t.Fatalf("%s does not parse: %v", auraSagaDataShelfFile, err)
	}
	if shelf.V != 1 {
		t.Errorf("%s: v is %d, want 1", auraSagaDataShelfFile, shelf.V)
	}
	if len(shelf.Stories) == 0 {
		t.Fatalf("%s lists no story", auraSagaDataShelfFile)
	}
	seen := map[string]bool{}
	for _, story := range shelf.Stories {
		if !auraSagaDataStoryRE.MatchString(story.ID) {
			t.Errorf("%s: invalid story id %q", auraSagaDataShelfFile, story.ID)
			continue
		}
		if seen[story.ID] {
			t.Errorf("%s: story %s is listed twice", auraSagaDataShelfFile, story.ID)
		}
		seen[story.ID] = true
		switch v := story.Shelf.(type) {
		case bool:
		case string:
			if v != "dev" {
				t.Errorf("%s: story %s has shelf %q, want true, false or \"dev\"", auraSagaDataShelfFile, story.ID, v)
			}
		default:
			t.Errorf("%s: story %s has a shelf value of the wrong type", auraSagaDataShelfFile, story.ID)
		}
		dir := filepath.Join("3d", "aura-saga", "v1", story.ID)
		if info, err := os.Stat(dir); err != nil || !info.IsDir() {
			t.Errorf("story %s has no pack folder %s", story.ID, dir)
			continue
		}
		for _, name := range []string{"story", "places", "things", "people", "dialogue", "beats", "rules", "windows"} {
			if _, err := os.Stat(filepath.Join(dir, name+".json")); err != nil {
				t.Errorf("story %s: pack file %s.json is missing", story.ID, name)
			}
		}
		for _, art := range story.Art {
			if !auraSagaDataNameRE.MatchString(art) {
				t.Errorf("story %s: art name %q is not a bare name", story.ID, art)
				continue
			}
			if _, err := os.Stat(filepath.Join(dir, "art", art+".webp")); err != nil {
				t.Errorf("story %s: art file %s.webp is missing", story.ID, art)
			}
		}
		if story.Atlas {
			if _, err := os.Stat(filepath.Join(dir, "art", "atlas.json")); err != nil {
				t.Errorf("story %s: atlas is true but art/atlas.json is missing", story.ID)
			}
		}
	}
}
```

- [ ] **Step 13: Run the Go guards and see the new one fail**

There is no shelf file yet.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: FAIL (exit code not 0). The output contains a line like: `--- FAIL: TestAuraSagaShelf (0.00s)`

- [ ] **Step 14: Write the shelf file**

It is written by hand in this phase. `"shelf": "dev"` shows the test story only while no real story exists, or when the dev flag is set.

File: `ui/3d/aura-saga/v1/shelf.json`

```json
{
  "v": 1,
  "stories": [
    {
      "id": "probe",
      "shelf": "dev",
      "order": 99,
      "sourceLocale": "de",
      "locales": ["de"],
      "endings": 3,
      "look": {
        "palette": { "ink": "#1d2730", "paper": "#d9d2c2", "accent": "#b4643c", "shade": "#3a4a58", "glow": "#f2c879" },
        "type": "serif",
        "ornament": "wave"
      },
      "title": { "de": "Die letzte Fähre" },
      "tagline": { "de": "Eine Lampe im Fenster, ein Fluss, der steigt." },
      "art": [],
      "atlas": false
    }
  ]
}
```

- [ ] **Step 15: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 236 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 16: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add ui/js/desktop/apps/aura-saga/scene.js ui/js/desktop/apps/aura-saga/pacing.js ui/js/desktop/apps/aura-saga/interlude.js ui/js/desktop/apps/aura-saga/log-core.js ui/js/desktop/apps/aura-saga/prefs.js scripts/test-aura-saga-scene.mjs scripts/aura-saga-lint.mjs ui/3d/aura-saga/v1/probe/story.json ui/3d/aura-saga/v1/probe/places.json assets/aura-saga/stories/probe/text/de/04-system.md ui/lang/aura-saga/probe/de.json ui/3d/aura-saga/v1/shelf.json ui/desktop_aura_saga_data_test.go
git diff --cached --name-only
git commit -m "feat(aura-saga): scene, pacing, log and prefs core, shelf file" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/js/desktop/apps/aura-saga/scene.js ui/js/desktop/apps/aura-saga/pacing.js ui/js/desktop/apps/aura-saga/interlude.js ui/js/desktop/apps/aura-saga/log-core.js ui/js/desktop/apps/aura-saga/prefs.js scripts/test-aura-saga-scene.mjs scripts/aura-saga-lint.mjs ui/3d/aura-saga/v1/probe/story.json ui/3d/aura-saga/v1/probe/places.json assets/aura-saga/stories/probe/text/de/04-system.md ui/lang/aura-saga/probe/de.json ui/3d/aura-saga/v1/shelf.json ui/desktop_aura_saga_data_test.go
```

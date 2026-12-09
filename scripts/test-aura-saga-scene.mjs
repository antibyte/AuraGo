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
const table = readTable('ui/3d/aura-saga/v1/probe/text/de.json');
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
    assert.equal(d0.image, 'steg');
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
    // The probe draws its water level into the pictures; the pegel effect is covered on a copy of the pack.
    const tidal = build((f) => { f.places.ufer.fx.push('pegel'); });
    const flut = SG.scene.describe(tidal, at('ufer', { meters: Object.assign({}, start.state.meters, { tide: 2 }) }), none());
    assert.equal(flut.variant, 'flut');
    assert.equal(flut.seed, 'place:ufer:flut');
    same(flut.fx.map((f) => f.id), ['dunst', 'pegel']);
    // Richer data: variant values replace the place's, picture precedence, sprites, hotspots.
    const rich = build((f) => {
        const ufer = f.places.ufer;
        ufer.image = 'plate';
        delete ufer.sprites; // the probe's boat would be a second sprite here
        delete f.places.steg.stand; // this check is about the automatic x of a person without a stand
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
    // A beat picture is another place: no sprites and no hotspots of the current one.
    const beat = SG.scene.describe(rich, at('ufer'), { grade: null, music: null, fx: [], sprites: ['geist'] }, { beatImage: 'szene' });
    same([beat.image, beat.sprites, beat.hotspots], ['szene', [], []]);
    assert.ok(SG.scene.describe(rich, start.state, none()).sprites.length > 0, 'the same place has sprites without the picture');
});

await check('a stand entry may carry scale and flip; without them a person is drawn as before', () => {
    const sized = build((f) => { f.places.steg.stand = { faehrmann: { x: 0.4, y: 0.9, scale: 1.6, flip: true } }; });
    const a = SG.scene.describe(sized, start.state, none()).sprites.find((s) => s.key === 'person:faehrmann');
    same([a.scale, a.flip], [1.6, true]);
    const bad = build((f) => { f.places.steg.stand = { faehrmann: { x: 0.4, y: 0.9, scale: 'x', flip: 1 } }; });
    const b = SG.scene.describe(bad, start.state, none()).sprites.find((s) => s.key === 'person:faehrmann');
    same([b.scale, b.flip], [1, false]);
    const c = SG.scene.describe(pack, start.state, none()).sprites.find((s) => s.key === 'person:faehrmann');
    same([c.scale, c.flip], [1, false]);
});

await check('a variant sprite that answers for a person replaces the automatic one', () => {
    const tide = (n) => at('ufer', { meters: Object.assign({}, start.state.meters, { tide: n }) });
    const flood = SG.scene.describe(pack, tide(2), none()).sprites;
    const answers = flood.filter((s) => s.hit && s.hit.kind === 'person' && s.hit.id === 'kind');
    assert.equal(answers.length, 1);
    assert.equal(answers[0].sheet, 'kind_flut');
    same([answers[0].x, answers[0].y], [0.47, 0.825]);
    assert.equal(flood.some((s) => s.key === 'person:kind'), false);
    const dry = SG.scene.describe(pack, tide(0), none()).sprites.filter((s) => s.key === 'person:kind');
    assert.equal(dry.length, 1);
    assert.equal(dry[0].sheet, 'kind');
    same([dry[0].x, dry[0].y], [0.3, 0.9]);
});

await check('musicOf: a cue in story.music is a song with its synth mood as fallback', () => {
    const songs = build((f) => { f.story.music = { thema: 'audio/thema.ogg', tense: 'audio/angst.ogg' }; });
    // the schema refuses bad files, so the runtime check is exercised on a pack changed after the build
    const loose = { story: { synth: 'calm', music: { thema: 'audio/thema.ogg', bad: 'audio/x.mp3', evil: '../a.ogg' } } };
    const music = (id, p) => SG.scene.musicOf(p || songs, Object.assign(none(), { music: id }));
    same(music('thema'), { kind: 'song', id: 'thema', file: 'audio/thema.ogg', fallback: { kind: 'synth', preset: 'calm', mood: 'calm' } });
    same(music('tense'), { kind: 'song', id: 'tense', file: 'audio/angst.ogg', fallback: { kind: 'synth', preset: 'calm', mood: 'tense' } });
    same(music('bad', loose), { kind: 'synth', preset: 'calm', mood: 'calm' });
    same(music('evil', loose), { kind: 'synth', preset: 'calm', mood: 'calm' });
    same(music('end'), { kind: 'synth', preset: 'calm', mood: 'end' });
    same(music('none'), { kind: 'none' });
    same(music('constructor'), { kind: 'synth', preset: 'calm', mood: 'calm' });
    // each song desc carries its own copy of the fallback
    assert.notEqual(music('thema').fallback, music('thema').fallback);
    same(SG.scene.describe(songs, start.state, Object.assign(none(), { music: 'thema' })).music.kind, 'song');
    same(music('thema', build((f) => { delete f.story.music; })), { kind: 'synth', preset: 'calm', mood: 'calm' }); // a pack without songs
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
    const pegel = SG.scene.describe(build((f) => { f.places.ufer.fx.push('pegel'); }), at('ufer'), none()).fx.filter((f) => f.id === 'pegel')[0];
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
    // prolog now carries a picture: its stageImage step is not part of the pacing under test
    const two = plan([txt(key('beat', 'prolog', 1)), txt(key('beat', 'prolog', 2))]).filter((s) => s.s !== 'stageImage');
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
    const bare = build((f) => { delete f.beats.prolog.scene; });
    const bareSteps = SG.pacing.plan(bare, lang, SG.engine.start(bare, 'seed').events, { command: null, reduced: false, prevChapter: null });
    assert.equal(stepKinds(bareSteps).indexOf('stageImage'), -1);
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

await check('log-core clean drops foreign keys and bad ids', () => {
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
        L.mark('mystery', 'a'), { k: 'zz' }, 'text', null, 7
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
});

await check('log-core ai entry: builder, clean rules and a save round trip', () => {
    const L = SG.logCore;
    same(L.ai(['  eins  ', '', 'zwei']), { k: 'ai', p: ['eins', 'zwei'] });
    same(L.ai(['a'], 'faehrmann', 'speech'), { k: 'ai', p: ['a'], sp: 'faehrmann', cls: 'speech' });
    same(L.ai(['a', 'b', 'c', 'd', 'e']).p, ['a', 'b', 'c', 'd']);
    const good = [L.ai(['Ein Absatz']), L.ai(['Die Antwort.', 'Noch eine.'], 'faehrmann', 'speech'), L.ai(['x'.repeat(1000)])];
    const bad = [L.ai([]), L.ai(['a'], 'ghost'), L.ai(['a'], null, 'loud'), { k: 'ai', p: 'text' }, { k: 'ai', p: ['a', 5] },
        { k: 'ai', p: ['1', '2', '3', '4', '5'] }, { k: 'ai' }];
    const out = L.clean(pack, [bad[0], good[0], bad[1], good[1], bad[2], bad[3], bad[4], bad[5], bad[6], good[2]]).entries;
    assert.equal(out.length, 3);
    same(out.slice(0, 2), good.slice(0, 2));
    assert.equal(Array.from(out[2].p[0]).length, 900);
    // A save writes the entry and a load reads it back unchanged.
    const saved = L.forSave([L.command('a'), good[1]], none(), null);
    const env = SG.saveCore.wrap(pack, start.state, { at: 1, title: 't', log: saved });
    same(L.clean(pack, JSON.parse(JSON.stringify(env.log))).entries, [L.command('a'), good[1]]);
});

await check('interlude AI view: lines, options o1 o2, choice and names with text labels', () => {
    const ai = { id: 'w7', paragraphs: ['Der Nebel hob sich.', 'Ein Boot lag still.'], image: 'steg', grade: 'nacht', fact: 'Der Nebel hob sich.',
        sprites: [{ sheet: 'faehrmann' }], options: [{ label: 'Einsteigen', bundle: 'mut' }, { label: 'Warten' }] };
    const before = JSON.stringify(ai);
    const view = SG.interlude.open(pack, start.state, 'begegnung', 1, ai);
    assert.equal(JSON.stringify(ai), before);
    same(view, { window: 'begegnung', instance: 1, source: 'ai', fallback: null, aiId: 'w7',
        lines: [{ text: 'Der Nebel hob sich.', n: 0 }, { text: 'Ein Boot lag still.', n: 1 }],
        options: [{ id: 'o1', label: { text: 'Einsteigen' }, bundle: 'mut' }, { id: 'o2', label: { text: 'Warten' }, bundle: null }],
        fact: 'Der Nebel hob sich.', image: 'steg', sprites: [{ sheet: 'faehrmann' }], grade: 'nacht', continueOnly: false });
    same(SG.interlude.choice(view, 'o1'), { bundle: 'mut', fallback: null, fact: 'Der Nebel hob sich.' });
    same(SG.interlude.choice(view, 'o2'), { bundle: null, fallback: null, fact: 'Der Nebel hob sich.' });
    const cmds = SG.interlude.commands(view);
    same(cmds.map((c) => c.id), ['choose:o1', 'choose:o2']);
    const names = SG.interlude.names(view, lang, pack);
    same(names.map((n) => [n.kind, n.id, n.names]), [['choice', 'o1', ['Einsteigen']], ['choice', 'o2', ['Warten']]]);
    same(SG.parser.parse('warten', lang.lex, cmds, names), { kind: 'one', id: 'choose:o2' });
    // The pick feeds the engine: bundle played, no fallback key, the fact reaches the chronicle.
    const done = SG.engine.applyOption(pack, start.state, 'begegnung', SG.interlude.choice(view, 'o1'));
    assert.equal(done.state.meters.helfer, 1);
    assert.ok(!Object.keys(done.state.seen).some((k) => k.startsWith('fallback:')));
    assert.ok(done.state.chronicle[done.state.chronicle.length - 1].includes('Nebel'));
    // No options: continue only; minimal value; an empty or missing value falls back.
    const bare = SG.interlude.open(pack, start.state, 'traum', 1, { id: 'w8', paragraphs: ['Still.'] });
    same([bare.continueOnly, bare.options.length, bare.image, bare.grade, bare.fact, bare.sprites.length], [true, 0, null, null, null, 0]);
    assert.equal(SG.interlude.open(pack, start.state, 'traum', 1, { id: 'w9', paragraphs: [] }).source, 'fallback');
    assert.equal(SG.interlude.open(pack, start.state, 'traum', 1, null).source, 'fallback');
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
    same(P.SETTINGS, { music: 0.6, ambience: 0.7, sfx: 0.8, voice: 0.8, muted: false, textSpeed: 'normal', motion: 'system', ai: true, narrator: false });
    same(P.cleanSettings(null), P.SETTINGS);
    same(P.cleanSettings({ music: 7, ambience: -1, sfx: 0.33, muted: 'yes', textSpeed: 'warp', motion: 'full', extra: 1 }),
        { music: 1, ambience: 0, sfx: 0.35, voice: 0.8, muted: false, textSpeed: 'normal', motion: 'full', ai: true, narrator: false });
    same(P.cleanSettings({ music: NaN, sfx: '0.5', muted: true, textSpeed: 'instant', motion: 'reduced' }),
        { music: 0.6, ambience: 0.7, sfx: 0.8, voice: 0.8, muted: true, textSpeed: 'instant', motion: 'reduced', ai: true, narrator: false });
    same(P.cleanSettings({ voice: 0.52, ai: false, narrator: true, extra: 1 }),
        { music: 0.6, ambience: 0.7, sfx: 0.8, voice: 0.5, muted: false, textSpeed: 'normal', motion: 'system', ai: false, narrator: true });
    same(P.cleanSettings({ voice: 'laut', ai: 'yes', narrator: 1 }).voice, 0.8);
    same([P.cleanSettings({ ai: 'yes', narrator: 1 }).ai, P.cleanSettings({ ai: 'yes', narrator: 1 }).narrator], [true, false]);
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

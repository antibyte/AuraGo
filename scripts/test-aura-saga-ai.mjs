// AuraSaga AI suite: ai-client, flow-input and flow-ai. Parts add their checks; the stubs of later parts only load.
import assert from 'node:assert/strict';
import { check, summary, readJson, readPackFiles } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['ai-client', 'flow-input', 'flow-ai', 'flow-queue', 'flow-play', 'flow', 'app'];
const API = '/api/desktop/aura-saga/';
const plain = (v) => JSON.parse(JSON.stringify(v));

await check('the AI modules load and own their namespaces', () => {
    const env = loadApp(NEED, { language: 'en' });
    const SG = env.SG;
    assert.equal(typeof SG.aiClient, 'object');
    assert.equal(typeof SG.flowInput, 'object');
    assert.equal(typeof SG.flowAi, 'object');
});

// ---- ai-client ---------------------------------------------------------------------------------------------------

const FILES = {
    story: {
        v: 1, id: 'valfix', sourceLocale: 'de', start: { place: 'steg' },
        meters: { mut: { min: 0, max: 5, start: 0, hud: 'pips' } },
        chapters: [{ id: 'abend', phases: ['tag'] }],
        endings: ['ende'],
        grades: { nacht: { tint: '#1a2a4a', mode: 'multiply', amount: 0.55, vignette: 0.35 } }
    },
    places: { steg: { image: 'steg', people: ['faehrmann'] } },
    things: {},
    people: { faehrmann: { dialogue: 'faehrmann', ai: 'faehrmann' } },
    dialogue: { faehrmann: { greet: [{ say: 'erst' }], topics: [{ id: 'fahrt', lines: 1 }] } },
    beats: {}, rules: [],
    windows: {
        begegnung: {
            trigger: 'enter', at: ['steg'], images: ['steg'], sprites: ['reiher'],
            bundles: { mut: [{ add: { mut: 1 } }] },
            fallbacks: [{ id: 'a', lines: 1 }, { id: 'b', lines: 1 }]
        }
    },
    ai: {
        tone: 'ruhig', world: [], secrets: [],
        persons: { faehrmann: { persona: 'Ein wortkarger Fährmann.', knows: [], topics: ['fahrt'], talkBundles: { vertrauen: [{ add: { mut: 1 } }] }, fragments: {} } },
        windows: { begegnung: { purpose: 'Erste Begegnung', brief: 'kurz' } }
    }
};

const META = {
    ai: { enabled: true, available: true, reason: '', model: 'main-model', fallback: false, calls_left: 388 },
    narrator: { enabled: true, available: true, reason: '', local: true },
    admin: true, readonly: false
};
const WINDOW = { id: '5f0c1a', paragraphs: ['Der Nebel hebt sich über dem Steg.'], image: 'steg', options: [{ label: 'Mitgehen', bundle: 'mut' }, { label: 'Bleiben' }] };
const TALK = { id: 'ab12', reply: 'Die Fahrt kostet eine Münze.', mood: 'warm', topic: 'fahrt', bundle: 'vertrauen' };
const PLAN = { window: 'begegnung', instance: 1, hash: 'h', key: 'k' };

function setup(settings) {
    const env = loadApp(NEED, { language: 'en' });
    const SG = env.SG;
    const pack = SG.pack.build(plain(FILES));
    const state = SG.engine.start(pack, 'x').state;
    const ctl = new AbortController();
    const session = { settings: Object.assign({ ai: true }, settings), signal: ctl.signal, T: null };
    const client = SG.aiClient.create(session);
    return { env, SG, pack, state, ctl, session, client };
}

const route = (c, name, spec) => c.env.route(API + name, spec);
async function run(c, p, ms) {
    if (ms) c.env.advance(ms);
    await c.env.settle();
    return p;
}
const sent = (c, name) => c.env.requests(API + name);

async function online(c) {
    route(c, 'meta', { json: META });
    await run(c, c.client.refresh('de'));
}

await check('client state: offline before the first answer, then the reasons of meta', async () => {
    const c = setup();
    assert.deepEqual(plain(c.client.state()), {
        ai: { available: false, reason: 'offline', model: '', fallback: false },
        narrator: { available: false, reason: 'offline', local: false }, admin: false, readonly: false
    });
    assert.equal(c.client.usable(), false);
    route(c, 'meta', { json: META });
    const st = await run(c, c.client.refresh('de'));
    assert.deepEqual(plain(st), {
        ai: { available: true, reason: '', model: 'main-model', fallback: false },
        narrator: { available: true, reason: '', local: true }, admin: true, readonly: false
    });
    assert.equal(sent(c, 'meta')[0].url, API + 'meta?locale=de');
    assert.equal(sent(c, 'meta')[0].method, 'GET');
    assert.equal(c.client.usable(), true);
    c.session.settings.ai = false;
    assert.equal(c.client.usable(), false, 'the player\'s switch is read at call time');
    c.session.settings.ai = true;

    route(c, 'meta', { json: { ai: { enabled: true, available: false, reason: 'budget', model: 'm', fallback: true }, narrator: { enabled: false, available: false, reason: 'disabled', local: false }, admin: false, readonly: true } });
    const off = await run(c, c.client.refresh('de'));
    assert.deepEqual(plain(off.ai), { available: false, reason: 'budget', model: 'm', fallback: true });
    assert.deepEqual(plain(off.narrator), { available: false, reason: 'disabled', local: false });
    assert.deepEqual([off.admin, off.readonly], [false, true]);

    route(c, 'meta', { json: { ai: { available: false, reason: 'secret provider text' }, narrator: { available: false, reason: 'x' } } });
    const odd = await run(c, c.client.refresh('de'));
    assert.deepEqual([odd.ai.reason, odd.narrator.reason], ['offline', 'offline'], 'unknown reasons become offline');

    await online(c);
    route(c, 'meta', { status: 500, code: 'provider' });
    const failed = await run(c, c.client.refresh('de'));
    assert.deepEqual([failed.ai.available, failed.ai.reason, failed.narrator.reason, failed.admin], [false, 'offline', 'offline', false]);
    await online(c);
    route(c, 'meta', { reject: 'down' });
    assert.equal((await run(c, c.client.refresh('de'))).ai.reason, 'offline');
    await online(c);
    route(c, 'meta', { hang: true });
    const slow = c.client.refresh('de');
    assert.equal((await run(c, slow, 8000)).ai.reason, 'offline', 'meta times out after 8 s');
});

await check('unavailable() marks until the next refresh, with the reason of the code', async () => {
    const c = setup();
    await online(c);
    for (const [what, code, want] of [['ai', 'ai_off', 'disabled'], ['ai', 'no_model', 'no_model'], ['narrator', 'narrator_off', 'disabled'],
        ['narrator', 'daily_limit', 'daily_limit'], ['narrator', 'language', 'language'], ['narrator', 'not_configured', 'not_configured'], ['ai', 'weird', 'offline']]) {
        await online(c);
        c.client.unavailable(what, code);
        assert.equal(c.client.state()[what].available, false, code);
        assert.equal(c.client.state()[what].reason, want, code);
    }
    await online(c);
    c.client.unavailable('ai', 'budget');
    assert.equal(c.client.usable(), false);
    assert.equal(c.client.state().narrator.available, true, 'the other side stays');
    await online(c);
    assert.equal(c.client.usable(), true, 'a refresh clears it');
});

await check('breaker: three failures open it, paused, new one after 180000 ms, reset(); some codes do not count', async () => {
    const c = setup();
    await online(c);
    route(c, 'ai/window', { status: 502, code: 'provider' });
    const ask = () => run(c, c.client.window(c.pack, c.state, PLAN, 'de'));
    let r = await ask();
    assert.deepEqual([r.ok, r.value, r.code], [false, null, 'provider']);
    await ask();
    assert.equal(c.client.usable(), true, 'two failures keep it closed');
    route(c, 'ai/window', { json: WINDOW });
    assert.equal((await ask()).ok, true);
    route(c, 'ai/window', { status: 502, code: 'invalid' });
    await ask();
    await ask();
    assert.equal(c.client.usable(), true, 'a success closed the count');
    r = await ask();
    assert.equal(r.code, 'invalid');
    assert.equal(c.client.usable(), false);
    assert.deepEqual([c.client.state().ai.available, c.client.state().ai.reason], [false, 'paused']);
    const before = sent(c, 'ai/window').length;
    r = await ask();
    assert.deepEqual([r.ok, r.code, sent(c, 'ai/window').length], [false, 'unavailable', before], 'no request while paused');
    c.env.advance(179999);
    assert.equal(c.client.usable(), false);
    c.env.advance(1);
    assert.equal(c.client.usable(), true, 'a new breaker after 3 minutes');
    assert.equal(c.client.state().ai.reason, '');

    for (let i = 0; i < 3; i += 1) await ask();
    assert.equal(c.client.usable(), false);
    c.client.reset();
    assert.equal(c.client.usable(), true, 'reset() makes a new breaker');
    assert.equal(c.env.pendingTimers(), 0, 'and cancels the cool-down timer');

    // codes that make the AI unavailable, and withheld, do not count
    for (const code of ['budget', 'daily_limit', 'ai_off', 'no_model']) {
        await online(c);
        route(c, 'ai/window', { status: 429, code });
        for (let i = 0; i < 4; i += 1) {
            if (c.client.usable()) await ask();
        }
        const st = c.client.state().ai;
        assert.deepEqual([st.available, st.reason], [false, code === 'ai_off' ? 'disabled' : code], code);
        c.client.reset();
    }
    await online(c);
    route(c, 'ai/window', { status: 422, code: 'withheld' });
    for (let i = 0; i < 4; i += 1) assert.equal((await ask()).code, 'withheld');
    assert.equal(c.client.usable(), true, 'withheld counts for nothing');

    // a network error and a timeout count
    route(c, 'ai/window', { reject: 'down' });
    assert.equal((await ask()).code, 'network');
    route(c, 'ai/window', { hang: true });
    const slow = c.client.window(c.pack, c.state, PLAN, 'de');
    assert.equal((await run(c, slow, 50000)).code, 'timeout');
    route(c, 'ai/window', { status: 429, code: 'busy' });
    await ask();
    assert.equal(c.client.usable(), false, 'busy and timeout and network made three');
});

await check('window and talk pass through SG.aiValidate and refuse a bad answer', async () => {
    const c = setup();
    await online(c);
    route(c, 'ai/window', { json: Object.assign({ extra: 'x' }, WINDOW) });
    let r = await run(c, c.client.window(c.pack, c.state, PLAN, 'de'));
    assert.equal(r.ok, true);
    assert.equal(r.value.id, '5f0c1a');
    assert.deepEqual(plain(r.value.paragraphs), WINDOW.paragraphs);
    assert.equal(r.value.extra, undefined, 'only the validated value is handed on');
    const body = sent(c, 'ai/window')[0].json;
    assert.deepEqual([body.story, body.v, body.locale, body.window, body.instance], ['valfix', 1, 'de', 'begegnung', 1]);
    assert.deepEqual(Object.keys(body).sort(), ['digest', 'instance', 'locale', 'story', 'v', 'window']);
    assert.equal(sent(c, 'ai/window')[0].headers['content-type'], 'application/json');

    route(c, 'ai/window', { json: Object.assign({}, WINDOW, { image: 'nirgends' }) });
    r = await run(c, c.client.window(c.pack, c.state, PLAN, 'de'));
    assert.deepEqual([r.ok, r.value, r.code], [false, null, 'invalid']);
    route(c, 'ai/window', { json: Object.assign({}, WINDOW, { options: [{ label: 'x', bundle: 'fremd' }] }) });
    assert.equal((await run(c, c.client.window(c.pack, c.state, PLAN, 'de'))).ok, false);
    route(c, 'ai/window', { json: 'nonsense' });
    assert.equal((await run(c, c.client.window(c.pack, c.state, PLAN, 'de'))).code, 'invalid');
    assert.equal(c.client.usable(), false, 'three refused answers open the breaker');
    c.client.reset();

    route(c, 'ai/talk', { json: TALK });
    r = await run(c, c.client.talk(c.pack, c.state, 'faehrmann', '  Was kostet\nes?  ', [{ who: 'you', text: 'Hallo' }, { who: 'them', text: 'Moin' }, { who: 'x', text: 'no' }, { who: 'you', text: '' }], 'de'));
    assert.deepEqual([r.ok, r.value.id, r.value.reply, r.value.bundle, r.value.topic], [true, 'ab12', TALK.reply, 'vertrauen', 'fahrt']);
    const tb = sent(c, 'ai/talk')[0].json;
    assert.equal(tb.person, 'faehrmann');
    assert.equal(tb.text, 'Was kostet es?', 'one line, trimmed');
    assert.deepEqual(tb.history, [{ who: 'you', text: 'Hallo' }, { who: 'them', text: 'Moin' }]);
    assert.deepEqual(Object.keys(tb).sort(), ['digest', 'history', 'locale', 'person', 'story', 'text', 'v']);
    const long = Array.from({ length: 12 }, (_, i) => ({ who: i % 2 ? 'them' : 'you', text: 't' + i }));
    await run(c, c.client.talk(c.pack, c.state, 'faehrmann', 'x'.repeat(500), long, 'de'));
    const tb2 = sent(c, 'ai/talk')[1].json;
    assert.deepEqual([tb2.text.length, tb2.history.length, tb2.history[0].text], [300, 8, 't4']);
    route(c, 'ai/talk', { json: Object.assign({}, TALK, { topic: 'unbekannt' }) });
    r = await run(c, c.client.talk(c.pack, c.state, 'faehrmann', 'Hi', [], 'de'));
    assert.deepEqual([r.ok, r.code], [false, 'invalid']);
    const n = sent(c, 'ai/talk').length;
    r = await run(c, c.client.talk(c.pack, c.state, 'faehrmann', '   ', [], 'de'));
    assert.deepEqual([r.ok, r.code, sent(c, 'ai/talk').length], [false, 'invalid_request', n], 'an empty sentence is not sent');
});

await check('the digest sent holds only beat: and topic: seen keys, newest 600', async () => {
    const c = setup();
    await online(c);
    route(c, 'ai/window', { json: WINDOW });
    const st = plain(c.state);
    st.seen = { 'beat:prolog': true, 'topic:faehrmann.fahrt': true, 'window:begegnung': true, 'rule:r1': true, 'fallback:a': true, 'talk:faehrmann.vertrauen': true, 'beat:off': false };
    await run(c, c.client.window(c.pack, st, PLAN, 'de'));
    let d = sent(c, 'ai/window')[0].json.digest;
    assert.deepEqual(d.seen, ['beat:prolog', 'topic:faehrmann.fahrt']);
    assert.equal(d.place, 'steg');
    st.seen = {};
    for (let i = 0; i < 700; i += 1) st.seen['beat:b' + String(i).padStart(4, '0')] = true;
    await run(c, c.client.window(c.pack, st, PLAN, 'de'));
    d = sent(c, 'ai/window')[1].json.digest;
    assert.equal(d.seen.length, 600);
    assert.equal(d.seen[599], 'beat:b0699');
});

await check('intent sends only the texts and maps the number back to the id', async () => {
    const c = setup();
    await online(c);
    const cmds = [{ id: 'go.north', text: 'geh nach Norden' }, { id: 'take.lamp', text: 'nimm die\nLampe' }, { id: 'x', text: '   ' }, { id: 'look', text: 'schau dich um' }];
    route(c, 'ai/intent', { json: { choice: 2 } });
    let r = await run(c, c.client.intent(c.pack, 'ich greife nach dem Licht', cmds, 'de'));
    assert.deepEqual(plain(r), { ok: true, command: 'take.lamp', code: '' });
    const raw = sent(c, 'ai/intent')[0].body;
    const b = sent(c, 'ai/intent')[0].json;
    assert.deepEqual(b.commands, ['geh nach Norden', 'nimm die Lampe', 'schau dich um']);
    assert.deepEqual(Object.keys(b).sort(), ['commands', 'locale', 'story', 'text', 'v']);
    for (const id of ['go.north', 'take.lamp', 'look']) assert.equal(raw.includes(id), false, 'no id travels: ' + id);
    route(c, 'ai/intent', { json: { choice: 3 } });
    assert.equal((await run(c, c.client.intent(c.pack, 'schau', cmds, 'de'))).command, 'look', 'skipped sentences do not shift the numbers');
    route(c, 'ai/intent', { json: { choice: 0 } });
    r = await run(c, c.client.intent(c.pack, 'blabla', cmds, 'de'));
    assert.deepEqual(plain(r), { ok: true, command: null, code: '' });
    route(c, 'ai/intent', { json: { choice: 9 } });
    r = await run(c, c.client.intent(c.pack, 'blabla', cmds, 'de'));
    assert.deepEqual(plain(r), { ok: false, command: null, code: 'invalid' });
    route(c, 'ai/intent', { json: { choice: 'zwei' } });
    assert.equal((await run(c, c.client.intent(c.pack, 'blabla', cmds, 'de'))).ok, false);
    c.client.reset();
    const n = sent(c, 'ai/intent').length;
    r = await run(c, c.client.intent(c.pack, 'x', [], 'de'));
    assert.deepEqual([r.ok, r.code, sent(c, 'ai/intent').length], [false, 'invalid_request', n]);
    const many = Array.from({ length: 60 }, (_, i) => ({ id: 'c' + i, text: 'befehl ' + i }));
    route(c, 'ai/intent', { json: { choice: 48 } });
    r = await run(c, c.client.intent(c.pack, 'viel', many, 'de'));
    assert.deepEqual([r.command, sent(c, 'ai/intent')[n].json.commands.length], ['c47', 48]);
});

await check('speak passes the headers on, needs no AI and leaves the breaker alone', async () => {
    const c = setup();
    route(c, 'meta', { reject: 'down' });
    await run(c, c.client.refresh('de'));
    assert.equal(c.client.usable(), false);
    route(c, 'narrate', { bytes: [7, 8, 9], headers: { 'Content-Type': 'audio/mpeg', 'X-Saga-Parts': '3', 'X-Saga-Cached': '1' } });
    const vars = { meters: { mut: 2 }, records: { buch: 'ehrlich' }, known: ['zeichen.a'], secret: 'no' };
    let r = await run(c, c.client.speak(c.pack, { key: 'saga.valfix.place.steg.desc', vars }, 0, 'de'));
    assert.deepEqual([r.ok, r.parts, r.cached, r.code], [true, 3, true, '']);
    assert.deepEqual(Array.from(new Uint8Array(r.value)), [7, 8, 9]);
    assert.deepEqual(sent(c, 'narrate')[0].json, { story: 'valfix', v: 1, locale: 'de', key: 'saga.valfix.place.steg.desc', part: 0, vars: { meters: { mut: 2 }, records: { buch: 'ehrlich' }, known: ['zeichen.a'] } });
    await run(c, c.client.speak(c.pack, { ai: '5f0c1a', n: 1 }, 2, 'de'));
    assert.deepEqual(sent(c, 'narrate')[1].json, { story: 'valfix', v: 1, locale: 'de', ai: '5f0c1a', n: 1, part: 2 });
    route(c, 'narrate', { status: 204, headers: { 'X-Saga-Parts': '0' } });
    r = await run(c, c.client.speak(c.pack, { key: 'k', vars: {} }, 0, 'de'));
    assert.deepEqual([r.ok, r.value, r.parts], [true, null, 0]);
    for (const [status, code] of [[404, 'unknown_text'], [429, 'daily_limit'], [422, 'language'], [503, 'not_configured'], [502, 'tts_failed'], [403, 'narrator_off']]) {
        route(c, 'narrate', { status, code });
        r = await run(c, c.client.speak(c.pack, { ai: 'gone', n: 0 }, 0, 'de'));
        assert.deepEqual([r.ok, r.code, r.value], [false, code, null]);
    }
    assert.equal(c.client.state().narrator.available, false, 'speak itself does not mark the narrator: the narrator decides');
    await online(c);
    assert.equal(c.client.state().narrator.available, true);
    route(c, 'narrate', { reject: 'down' });
    r = await run(c, c.client.speak(c.pack, { ai: 'x', n: 0 }, 0, 'de'));
    assert.deepEqual([r.ok, r.code], [false, 'network']);
    for (let i = 0; i < 4; i += 1) await run(c, c.client.speak(c.pack, { ai: 'x', n: 0 }, 0, 'de'));
    assert.equal(c.client.usable(), true, 'failed speech never opens the breaker');
    assert.equal(c.client.state().narrator.available, true, 'and does not mark the narrator');
    const n = sent(c, 'narrate').length;
    for (const [ref, part] of [[{}, 0], [{ key: 'a', ai: 'b' }, 0], [{ key: 'a' }, 64], [{ key: 'a' }, -1], [{ key: 'a' }, 1.5], [{ ai: 'a' }, 0], [null, 0]]) {
        r = await run(c, c.client.speak(c.pack, ref, part, 'de'));
        assert.deepEqual([r.ok, r.code], [false, 'invalid_request']);
    }
    assert.equal(sent(c, 'narrate').length, n);
});

await check('models and setModel, with the codes of the server', async () => {
    const c = setup();
    const doc = { choice: { provider: '', model: '' }, default: { provider: 'p', model: 'm' }, fallback: false, providers: [] };
    route(c, 'ai/model', { json: doc });
    let r = await run(c, c.client.models());
    assert.deepEqual(plain(r), { ok: true, value: doc, code: '' });
    assert.equal(sent(c, 'ai/model')[0].method, 'GET');
    r = await run(c, c.client.setModel({ provider: 'openrouter', model: 'x', extra: 1 }));
    assert.equal(sent(c, 'ai/model')[1].method, 'PUT');
    assert.deepEqual(sent(c, 'ai/model')[1].json, { provider: 'openrouter', model: 'x' });
    assert.equal(r.ok, true);
    route(c, 'ai/model', { status: 403, code: 'admin_required' });
    r = await run(c, c.client.models());
    assert.deepEqual(plain(r), { ok: false, value: null, code: 'admin_required' });
    route(c, 'ai/model', { status: 422, code: 'model_unavailable' });
    assert.equal((await run(c, c.client.setModel({ provider: 'gone', model: '' }))).code, 'model_unavailable');
    route(c, 'ai/model', { hang: true });
    assert.equal((await run(c, c.client.models(), 8000)).code, 'timeout');
    for (let i = 0; i < 4; i += 1) {
        route(c, 'ai/model', { status: 502, code: 'provider' });
        await run(c, c.client.models());
    }
    await online(c);
    assert.equal(c.client.usable(), true, 'model calls never open the breaker');
});

await check('dispose aborts what is running; the app closing does too', async () => {
    for (const how of ['dispose', 'signal']) {
        const c = setup();
        await online(c);
        route(c, 'ai/window', { hang: true });
        route(c, 'narrate', { hang: true });
        const a = c.client.window(c.pack, c.state, PLAN, 'de');
        const b = c.client.speak(c.pack, { ai: 'x', n: 0 }, 0, 'de');
        await c.env.settle();
        if (how === 'dispose') c.client.dispose();
        else c.ctl.abort();
        const [ra, rb] = [await a, await b];
        assert.deepEqual([ra.ok, ra.code, rb.ok, rb.code], [false, 'abort', false, 'abort'], how);
        if (how === 'dispose') assert.equal(c.client.usable(), false);
        c.client.dispose();
        c.client.dispose();
        assert.equal(c.env.pendingTimers(), 0, how + ': no timer is left');
    }
    const c = setup();
    await online(c);
    route(c, 'ai/window', { status: 502, code: 'provider' });
    for (let i = 0; i < 3; i += 1) await run(c, c.client.window(c.pack, c.state, PLAN, 'de'));
    assert.equal(c.env.pendingTimers(), 1, 'the cool-down timer');
    c.client.dispose();
    assert.equal(c.env.pendingTimers(), 0, 'dispose cancels it');
});

// ---- flow-queue: a handle that is finished from outside may push steps ----------------------------------------------

await check('queue: skip during a window wait plays the pushed lines once and in order; a flush plays them at once', async () => {
    for (const how of ['skip', 'flush']) {
        const { SG } = loadApp(NEED, { language: 'en' });
        const log = [];
        let q = null;
        q = SG.flowQueue.create({}, {
            exec(step, opts) {
                if (step.s !== 'window') {
                    log.push(step.key + (opts.instant ? '!' : ''));
                    return null;
                }
                let done = false;
                const subs = [];
                const handle = {
                    done: () => done,
                    onDone: (fn) => { if (done) fn(); else subs.push(fn); },
                    finish() {
                        if (done) return;
                        q.push([{ s: 'say', key: 'f1' }, { s: 'say', key: 'f2' }]);
                        done = true;
                        subs.splice(0).forEach((fn) => fn());
                    }
                };
                if (opts.instant) { handle.finish(); return null; }
                return handle;
            }
        });
        let idled = 0;
        q.onIdle(() => { idled += 1; });
        q.push([{ s: 'say', key: 'a' }, { s: 'window' }]);
        assert.equal(q.busy(), true, how + ': waiting for the window');
        if (how === 'skip') assert.equal(q.skip(), true);
        else q.flush();
        assert.deepEqual(log, how === 'skip' ? ['a', 'f1', 'f2'] : ['a', 'f1!', 'f2!'], how);
        assert.equal(q.busy(), false, how);
        assert.equal(idled, 1, how + ': one idle');
        q.dispose();
    }
});

// ---- flow-ai with a fake client --------------------------------------------------------------------------------------

const PROBE = 'ui/3d/aura-saga/v1/probe';
const PACKFILES = readPackFiles(PROBE);
const EN = readJson('ui/lang/aura-saga/en.json');
const DE = readJson('ui/lang/aura-saga/de.json');
const TABLE = readJson('ui/3d/aura-saga/v1/probe/text/de.json');
const SHELF_FILE = readJson('ui/3d/aura-saga/v1/shelf.json');
// the suite drives the dev interim: the probe alone on the shelf (a public story hides it)
const SHELF = Object.assign({}, SHELF_FILE, { stories: SHELF_FILE.stories.filter((e) => e.id === 'probe') });
const AIVAL = { id: 'w1', paragraphs: ['Der Nebel hebt sich ueber dem Steg.'], grade: 'nacht', options: [{ label: 'Mitgehen', bundle: 'mut' }, { label: 'Zusehen' }], fact: 'Der Fremde half mit.' };
const TRAUM = { id: 'w2', paragraphs: ['Im Traum rauscht der Fluss.'] };

function unit() {
    const env = loadApp(NEED, { language: 'en' });
    const SG = env.SG;
    const files = plain(PACKFILES);
    files.ai = { persons: { faehrmann: {} }, windows: { begegnung: {}, traum: {} } };
    const pack = SG.pack.build(files);
    const box = { state: SG.engine.apply(pack, SG.engine.start(pack, 'x').state, 'go:n').state, mode: 'explore' };
    const asked = [];
    const pending = [];
    const client = {
        usable: () => true, reset() {},
        window(p, s, entry) { asked.push(entry); return new Promise((resolve) => { pending.push({ entry, resolve }); }); }
    };
    const session = { aiClient: client, settings: { ai: true } };
    const flow = SG.flowAi.create(session, { pack: () => pack, state: () => box.state, locale: () => 'de', mode: () => box.mode });
    const answer = async (i, value) => { pending[i].resolve(value ? { ok: true, value } : { ok: false, code: 'provider' }); await env.settle(); };
    return { env, SG, pack, box, asked, pending, flow, answer, session };
}

await check('flow-ai: a fresh answer is taken once; a changed read drops it; nothing is left behind', async () => {
    const u = unit();
    assert.equal(u.box.state.place, 'haus');
    u.flow.idle();
    const ids = u.asked.map((e) => e.window);
    assert.ok(ids.includes('begegnung'), 'the window next door is asked for: ' + ids);
    assert.equal(u.asked.length, new Set(u.asked.map((e) => e.key)).size, 'every key once');
    u.flow.idle();
    assert.equal(u.asked.length, ids.length, 'the same plan is not asked twice');
    await u.answer(ids.indexOf('begegnung'), AIVAL);
    const got = [];
    assert.equal(u.flow.take('begegnung', 1, (v) => got.push(v), false), null, 'a cached answer needs no handle');
    assert.deepEqual(plain(got), [AIVAL]);
    const again = [];
    u.flow.take('begegnung', 1, (v) => again.push(v), false);
    assert.deepEqual(again, [null], 'it was taken');
    // another request, another read
    const u2 = unit();
    u2.flow.idle();
    await u2.answer(u2.asked.map((e) => e.window).indexOf('begegnung'), AIVAL);
    u2.box.state = plain(u2.box.state);
    u2.box.state.meters.helfer = 1;
    const miss = [];
    assert.equal(u2.flow.take('begegnung', 1, (v) => miss.push(v), false), null);
    assert.deepEqual(miss, [null], 'a changed read: the fallback plays');
    // a failed answer is no cache entry
    const u3 = unit();
    u3.flow.idle();
    await u3.answer(0, null);
    const failed = [];
    u3.flow.take(u3.asked[0].window, u3.asked[0].instance, (v) => failed.push(v), false);
    assert.deepEqual(failed, [null]);
});

await check('flow-ai: an outstanding request is awaited for 450 ms, done runs once and before the handle is done', async () => {
    const u = unit();
    u.flow.idle();
    const at = u.asked.map((e) => e.window).indexOf('begegnung');
    const order = [];
    const handle = u.flow.take('begegnung', 1, (v) => order.push(v ? 'value' : 'null'), false);
    assert.ok(handle, 'a handle');
    handle.onDone(() => order.push('handle'));
    assert.equal(handle.done(), false);
    u.env.advance(449);
    assert.equal(handle.done(), false, 'still waiting at 449 ms');
    u.env.advance(1);
    assert.deepEqual(order, ['null', 'handle'], 'the fallback after 450 ms, done first');
    await u.answer(at, AIVAL);
    const late = [];
    u.flow.take('begegnung', 1, (v) => late.push(v), false);
    assert.deepEqual(late, [null], 'a late answer for a window that was played is dropped, not cached');
    // in time
    const t = unit();
    t.flow.idle();
    const seq = [];
    const h = t.flow.take('begegnung', 1, (v) => seq.push(v ? v.id : 'null'), false);
    h.onDone(() => seq.push('handle'));
    t.env.advance(200);
    await t.answer(t.asked.map((e) => e.window).indexOf('begegnung'), AIVAL);
    assert.deepEqual(seq, ['w1', 'handle']);
    t.env.advance(1000);
    assert.deepEqual(seq, ['w1', 'handle'], 'once');
    // instant, finish and cancel
    const i = unit();
    i.flow.idle();
    const inst = [];
    assert.equal(i.flow.take('begegnung', 1, (v) => inst.push(v), true), null, 'instant: no handle');
    assert.deepEqual(inst, [null]);
    const f = unit();
    f.flow.idle();
    const fin = [];
    const fh = f.flow.take('begegnung', 1, (v) => fin.push(v), false);
    fh.finish();
    fh.finish();
    assert.deepEqual(fin, [null], 'finish: done(null) once');
    assert.equal(fh.done(), true);
    assert.equal(f.env.pendingTimers(), 0, 'the wait timer is gone');
    const c = unit();
    c.flow.idle();
    c.flow.cancel();
    await c.answer(c.asked.map((e) => e.window).indexOf('begegnung'), AIVAL);
    const dead = [];
    c.flow.take('begegnung', 1, (v) => dead.push(v), false);
    assert.deepEqual(dead, [null], 'an answer after a cancel is ignored');
});

await check('flow-ai: the setting "AI storyteller" off voids a cached and an outstanding answer', async () => {
    // an answer fetched ahead and cached, then the switch goes off
    const u = unit();
    u.flow.idle();
    await u.answer(u.asked.map((e) => e.window).indexOf('begegnung'), AIVAL);
    u.session.settings = { ai: false };
    const cached = [];
    assert.equal(u.flow.take('begegnung', 1, (v) => cached.push(v), false), null, 'no handle');
    assert.deepEqual(cached, [null], 'done(null) at once');
    // a request is out, the switch goes off: no wait
    const w = unit();
    w.flow.idle();
    w.session.settings = { ai: false };
    const waited = [];
    assert.equal(w.flow.take('begegnung', 1, (v) => waited.push(v), false), null, 'no handle');
    assert.deepEqual(waited, [null], 'done(null) at once');
    // the answer arrives after the switch went off: it is not cached
    const l = unit();
    l.flow.idle();
    l.session.settings = { ai: false };
    await l.answer(l.asked.map((e) => e.window).indexOf('begegnung'), AIVAL);
    l.session.settings = { ai: true };
    const later = [];
    l.flow.take('begegnung', 1, (v) => later.push(v), false);
    assert.deepEqual(later, [null], 'the old answer was not kept');
});

await check('flow-ai: the steps of a view, hand-written and generated', async () => {
    const u = unit();
    const fb = u.flow.viewSteps({ source: 'fallback', lines: [{ key: 'k1' }, { key: 'k2' }] });
    assert.deepEqual(plain(fb), [
        { s: 'say', wait: 'type', key: 'k1', speaker: null, cls: 'window', words: 0 },
        { s: 'say', wait: 'type', key: 'k2', speaker: null, cls: 'window', words: 0 }
    ]);
    const ai = u.flow.viewSteps({ source: 'ai', aiId: 'x1', image: 'steg', grade: 'nacht', sprites: [{ sheet: 'reiher', clip: 'idle', slot: 1 }], lines: [{ text: 'Ein Wort davor.', n: 0 }, { text: 'Zwei.', n: 1 }] });
    assert.deepEqual(plain(ai.map((s) => [s.s, s.kind || '', s.id || s.image || s.n])), [['stageImage', '', 'steg'], ['cue', 'grade', 'nacht'], ['cue', 'sprite', 'reiher'], ['say', '', 0], ['say', '', 1]]);
    assert.deepEqual(plain(ai[3]), { s: 'say', wait: 'type', text: 'Ein Wort davor.', speaker: null, cls: 'window', ai: 'x1', n: 0, words: 3 });
});

// ---- the whole app: probe with the AI routes -----------------------------------------------------------------------------

const PREFIX = 'aurago.desktop.aura-saga.';

function appSetup(o) {
    const opts = Object.assign({ meta: META, aiJson: true, settings: null }, o);
    const env = loadApp(NEED, { language: 'en' });
    env.json('/3d/aura-saga/v1/shelf.json', SHELF);
    Object.keys(PACKFILES).forEach((name) => { if (name !== 'ai' || opts.aiJson) env.json('/3d/aura-saga/v1/probe/' + name + '.json', PACKFILES[name]); });
    env.json('/lang/aura-saga/en.json', EN);
    env.json('/lang/aura-saga/de.json', DE);
    env.json('/3d/aura-saga/v1/probe/text/de.json', TABLE);
    if (opts.settings) env.storage.set(PREFIX + 'settings.v1', JSON.stringify(opts.settings));
    const c = { env, SG: env.SG, host: env.mount(), app: env.sandbox.AuraSagaApp, windows: { begegnung: { json: AIVAL }, traum: { json: TRAUM } }, talks: [], intent: { json: { choice: 0 } } };
    env.shell.setWindowBeforeClose = () => {};
    if (opts.meta) env.route(API + 'meta', { json: opts.meta });
    env.route(API + 'ai/window', (url, req) => c.windows[JSON.parse(req.body).window] || { status: 502, code: 'provider' });
    env.route(API + 'ai/talk', () => (c.talks.length > 1 ? c.talks.shift() : c.talks[0]) || { status: 502, code: 'provider' });
    env.route(API + 'ai/intent', (url, req) => (typeof c.intent === 'function' ? c.intent(JSON.parse(req.body)) : c.intent));
    return c;
}

const snap = (c) => c.app.debug.snapshot('w1');
const root = (c) => c.env.find(c.host, 'sg-app');
const field = (c) => c.env.find(c.host, 'sg-cmd-input');
const cmd = (c) => c.env.find(c.host, 'sg-cmd');
const logEl = (c) => c.env.find(c.host, 'sg-log');
const logText = (c) => c.env.text(logEl(c));
const pageOf = (c) => c.env.find(c.host, 'sg-page');
const lines = (c, cls) => c.env.findAll(logEl(c), 'sg-line--' + cls);
const asks = (c, name) => c.env.requests(API + name);
const helfer = (c) => c.env.findAll(c.env.byData(root(c), 'meter', 'helfer'), 'sg-pip--on').length;

async function quiet(c, limitMs = 60000) {
    for (let t = 0; t < limitMs; t += 100) {
        c.env.advance(100);
        await c.env.settle(3);
        const s = snap(c);
        if (s && !s.queueBusy && s.screen === 'play') {
            c.env.advance(100);
            await c.env.settle(3);
            return;
        }
    }
    throw new Error('the queue never went idle: ' + JSON.stringify(snap(c)));
}

async function start(c) {
    c.app.render(c.host, 'w1', c.env.shell);
    await c.env.settle();
    c.env.click(c.env.find(c.host, 'sg-btn--primary'));
    await c.env.settle();
    await quiet(c);
}

async function say(c, text) {
    c.env.typeText(field(c), text);
    c.env.pressKey(field(c), 'Enter');
    await quiet(c);
}

// Until the predicate holds (the fake clock runs in 100 ms slices).
async function until(c, pred, limitMs = 20000) {
    for (let t = 0; t < limitMs && !pred(); t += 100) {
        c.env.advance(100);
        await c.env.settle(3);
    }
    assert.ok(pred(), 'the condition came true: ' + JSON.stringify(snap(c)));
}

// A request is out until the busy mark is gone; then the turn it started plays.
async function answered(c) {
    await until(c, () => !cmd(c).hasAttribute('data-sg-busy'));
    await quiet(c);
}

async function toTalk(c) {
    await start(c);
    await say(c, 'gehe zu Fährhaus');
    await say(c, 'gehe zu Steg');
    assert.equal(snap(c).mode, 'window');
    await say(c, '1');
    await say(c, 'sprich mit Fährmann');
    assert.equal(snap(c).mode, 'talk');
}

await check('app: the answer fetched ahead plays with its text, options and effect; the walk of D12 hits both windows', async () => {
    const c = appSetup();
    await start(c);
    assert.equal(asks(c, 'ai/window').filter((r) => r.json.window === 'traum').length, 1, 'the dream window is asked for at the start');
    await say(c, 'gehe zu Fährhaus');
    const early = asks(c, 'ai/window').filter((r) => r.json.window === 'begegnung');
    assert.equal(early.length, 1, 'one request for the window next door');
    assert.deepEqual(plain(early[0].json).window, 'begegnung');
    await say(c, 'gehe zu Steg');
    assert.equal(snap(c).mode, 'window');
    assert.equal(lines(c, 'window').length, 1);
    assert.equal(c.env.text(lines(c, 'window')[0]), AIVAL.paragraphs[0], 'the generated text, nothing from the fallback');
    const labels = c.env.findAll(pageOf(c), 'sg-page-line').map((n) => c.env.text(n));
    assert.equal(labels.length, 2);
    assert.ok(labels[0].includes('Mitgehen') && labels[1].includes('Zusehen'), labels.join(' | '));
    assert.equal(asks(c, 'ai/window').filter((r) => r.json.window === 'begegnung').length, 1, 'no second request: the prefetch hit');
    c.env.pressKey(c.env.find(pageOf(c), 'sg-page-line'), '1');
    await quiet(c);
    assert.equal(helfer(c), 1, 'the bundle of the option');
    assert.ok(c.env.findAll(logEl(c), 'sg-line--echo').some((n) => c.env.text(n) === 'Mitgehen'), 'the pick is echoed');
    for (let i = 0; i < 8 && snap(c).mode !== 'window'; i += 1) await say(c, 'Warten');
    assert.equal(snap(c).mode, 'window', 'the dream window opens');
    assert.ok(logText(c).includes(TRAUM.paragraphs[0]), 'with the generated text');
    assert.equal(c.env.findAll(pageOf(c), 'sg-page-line').length, 0, 'no options: continue only');
    c.app.dispose('w1');
});

await check('app: a slow answer falls back after 450 ms; skip and flush during the wait play each line once', async () => {
    for (const how of ['wait', 'Enter', 'Control']) {
        const c = appSetup();
        c.windows.begegnung = { json: AIVAL, delay: 45000 };
        await start(c);
        await say(c, 'gehe zu Fährhaus');
        const before = lines(c, 'window').length;
        c.env.typeText(field(c), 'gehe zu Steg');
        c.env.pressKey(field(c), 'Enter');
        for (let i = 0; i < 400 && snap(c).mode !== 'window'; i += 1) {
            c.env.advance(50);
            await c.env.settle(2);
            if (how !== 'wait' && snap(c).mode !== 'window') c.env.pressKey(field(c), how);
        }
        assert.equal(snap(c).mode, 'window', how + ': the window opens without the answer');
        await quiet(c);
        const got = lines(c, 'window').map((n) => c.env.text(n));
        assert.equal(got.length, before + 2, how + ': two fallback lines');
        assert.ok(got.every((t) => t !== AIVAL.paragraphs[0]), how + ': nothing generated');
        assert.equal(new Set(got).size, got.length, how + ': each line once');
        c.env.advance(46000);
        await c.env.settle(4);
        assert.equal(lines(c, 'window').length, before + 2, how + ': the late answer adds nothing');
        assert.equal(c.env.findAll(pageOf(c), 'sg-page-line').length, 2, how + ': the fallback options');
        c.app.dispose('w1');
    }
});

await check('app: free talk: the reply is a step in front of the effects, topic hand-over, bundle once, end, pause line, cancel by a chip', async () => {
    const c = appSetup();
    await toTalk(c);
    assert.equal(helfer(c), 1);
    assert.equal(field(c).getAttribute('placeholder'), DE['saga.ui.input.hint_talk_free'], 'the hint of free talk');
    // 1: a reply with a bundle; the busy mark while the request is out
    c.talks = [{ json: { id: 't1', reply: 'Die Fahrt kostet eine Muenze.', mood: 'warm', bundle: 'vertrauen' }, delay: 300 }];
    const echoes = () => c.env.findAll(logEl(c), 'sg-line--echo').length;
    const echoes0 = echoes();
    c.env.typeText(field(c), 'Sag mal ehrlich');
    c.env.pressKey(field(c), 'Enter');
    await c.env.settle(3);
    assert.equal(cmd(c).getAttribute('data-sg-busy'), '1', 'the busy mark');
    assert.equal(cmd(c).getAttribute('aria-busy'), 'true');
    assert.equal(echoes(), echoes0 + 1, 'the echo of the sentence');
    assert.equal(asks(c, 'ai/talk').length, 1);
    assert.deepEqual(plain(asks(c, 'ai/talk')[0].json).person, 'faehrmann');
    await answered(c);
    assert.equal(cmd(c).hasAttribute('data-sg-busy'), false, 'the mark is gone');
    assert.equal(cmd(c).hasAttribute('aria-busy'), false);
    const reply = lines(c, 'speech').filter((n) => c.env.text(n).includes('Die Fahrt kostet'));
    assert.equal(reply.length, 1, 'the reply is a speech line');
    assert.equal(c.env.text(c.env.find(reply[0], 'sg-speaker')), TABLE['saga.probe.person.faehrmann.name']);
    assert.equal(helfer(c), 2, 'the bundle applied after the reply');
    // 2: the same bundle again changes nothing; the turns of the talk travel
    c.talks = [{ json: { id: 't2', reply: 'Noch eine Antwort.', bundle: 'vertrauen' } }];
    c.env.typeText(field(c), 'Und dann');
    c.env.pressKey(field(c), 'Enter');
    await c.env.settle(3);
    await answered(c);
    assert.equal(helfer(c), 2, 'a bundle once per person');
    assert.deepEqual(plain(asks(c, 'ai/talk')[1].json.history.map((t) => t.who)), ['you', 'them']);
    // 3: a named topic hands over to the authored lines
    c.talks = [{ json: { id: 't3', reply: 'Das bleibt ungesagt.', topic: 'wer' } }];
    const e1 = echoes();
    c.env.typeText(field(c), 'Erzaehl von dir');
    c.env.pressKey(field(c), 'Enter');
    await c.env.settle(3);
    await answered(c);
    assert.ok(!logText(c).includes('Das bleibt ungesagt.'), 'the generated reply is not shown');
    assert.ok(logText(c).includes(TABLE['saga.probe.topic.faehrmann.wer.1'].slice(0, 20)), 'the authored lines play');
    assert.equal(echoes(), e1 + 1, 'one echo only');
    // 4: no answer in time: the pause line, the game goes on
    c.talks = [{ hang: true }];
    c.env.typeText(field(c), 'Hallo du da');
    c.env.pressKey(field(c), 'Enter');
    await c.env.settle(3);
    assert.equal(cmd(c).getAttribute('data-sg-busy'), '1');
    c.env.advance(14000);
    await answered(c);
    c.env.advance(4000);
    await c.env.settle(2);
    const name = TABLE['saga.probe.person.faehrmann.name'];
    const pauses = [DE['saga.ui.talk.pause'], DE['saga.ui.talk.pause_2']].map((t) => t.replace('{name}', name));
    assert.ok(pauses.some((t) => logText(c).includes(t)), 'the pause line');
    assert.equal(cmd(c).hasAttribute('data-sg-busy'), false);
    assert.equal(snap(c).mode, 'talk');
    // 5: a chip while a request is out cancels it; the late answer shows nothing
    c.talks = [{ json: { id: 't5', reply: 'Zu spaet gesprochen.' }, delay: 5000 }];
    c.env.typeText(field(c), 'Wie spaet ist es');
    c.env.pressKey(field(c), 'Enter');
    await c.env.settle(3);
    assert.equal(cmd(c).getAttribute('data-sg-busy'), '1');
    const chip = c.env.allByData(c.host, 'id', 'topic:buch').find((n) => n.classList.contains('sg-chip'));
    c.env.click(chip);
    await c.env.settle(2);
    assert.equal(cmd(c).hasAttribute('data-sg-busy'), false, 'the chip cancels the request');
    await quiet(c);
    c.env.advance(6000);
    await c.env.settle(4);
    assert.ok(!logText(c).includes('Zu spaet gesprochen.'), 'an answer after a cancel is ignored');
    // 6: end
    c.talks = [{ json: { id: 't6', reply: 'Geh jetzt.', end: true } }];
    c.env.typeText(field(c), 'Danke dir');
    c.env.pressKey(field(c), 'Enter');
    await c.env.settle(3);
    await answered(c);
    assert.ok(logText(c).includes('Geh jetzt.'));
    assert.equal(snap(c).mode, 'explore', 'the talk ended');
    c.app.dispose('w1');
});

await check('app: a topic takes precedence over AI effects and history contains only the spoken exchange', async () => {
    const c = appSetup();
    await toTalk(c);
    const before = snap(c).turns;
    const answer = { id: 't1', reply: 'Das bleibt ungesagt.', topic: 'wer', bundle: 'vertrauen', end: true };
    c.talks = [{ json: answer }];
    await say(c, 'Sag mal ehrlich');
    await answered(c);
    assert.equal(snap(c).mode, 'talk');
    assert.equal(snap(c).turns, before + 1);
    assert.equal(helfer(c), 1);
    assert.ok(!logText(c).includes(answer.reply));
    // The once topic is now unavailable, so the ordinary reply, bundle and end all apply.
    await say(c, 'Und dann');
    await answered(c);
    assert.deepEqual(plain(asks(c, 'ai/talk')[1].json.history), [
        { who: 'you', text: 'Sag mal ehrlich' },
        { who: 'them', text: [1, 2].map(n => TABLE['saga.probe.topic.faehrmann.wer.' + n]).join(' ') }
    ]);
    assert.equal(helfer(c), 2);
    assert.equal(snap(c).mode, 'explore');
    c.app.dispose('w1');
});

await check('app: leaving and reopening a conversation by chip starts with empty history', async () => {
    const c = appSetup();
    await toTalk(c);
    c.talks = [{ json: { id: 't1', reply: 'Der Wind dreht sich.' } }];
    await say(c, 'Sag mal ehrlich');
    await answered(c);
    c.env.pressKey(field(c), 'Escape');
    c.env.advance(200);
    await quiet(c);
    assert.equal(snap(c).mode, 'explore');
    c.env.click(c.env.allByData(c.host, 'id', 'faehrmann').find(n => n.classList.contains('sg-chip')));
    c.env.advance(200);
    await quiet(c);
    assert.equal(snap(c).mode, 'talk');
    await say(c, 'Und dann');
    await answered(c);
    assert.deepEqual(plain(asks(c, 'ai/talk')[1].json.history), []);
    c.app.dispose('w1');
});

await check('app: intent: a command is run after "you mean"; none gives the P2 lines', async () => {
    const c = appSetup();
    await start(c);
    c.intent = (body) => {
        const at = body.commands.findIndex((t) => /Fluss/i.test(t));
        return { json: { choice: at + 1 }, delay: 300 };
    };
    const turns = snap(c).turns;
    c.env.typeText(field(c), 'zzz qqq');
    c.env.pressKey(field(c), 'Enter');
    await c.env.settle(3);
    assert.equal(cmd(c).getAttribute('data-sg-busy'), '1', 'busy while the intent is asked');
    await answered(c);
    const sent = asks(c, 'ai/intent')[0].json;
    assert.ok(sent.commands.length >= 3 && sent.commands.every((t) => typeof t === 'string'), 'only sentences travel');
    const meant = DE['saga.ui.parse.meant'].replace('{command}', sent.commands.find((t) => /Fluss/i.test(t)));
    assert.ok(logText(c).includes(meant), 'the "you mean" line');
    assert.equal(snap(c).turns, turns + 1, 'the command ran');
    assert.equal(cmd(c).hasAttribute('data-sg-busy'), false);
    c.intent = { json: { choice: 0 } };
    c.env.typeText(field(c), 'qqq zzz');
    c.env.pressKey(field(c), 'Enter');
    await c.env.settle(3);
    await answered(c);
    assert.equal(snap(c).turns, turns + 1, 'none: no turn');
    c.env.advance(4000);
    await c.env.settle(2);
    assert.ok([DE['saga.ui.parse.none'], DE['saga.ui.parse.none_2'], DE['saga.ui.parse.none_3'], DE['saga.ui.parse.none_4']].some((t) => logText(c).includes(t)), 'the P2 line');
    c.app.dispose('w1');
});

await check('app: a save made while an AI window is open reopens it with the hand-written fallback (D10)', async () => {
    const c = appSetup();
    await start(c);
    await say(c, 'gehe zu Fährhaus');
    await say(c, 'gehe zu Steg');
    assert.equal(snap(c).mode, 'window');
    assert.ok(logText(c).includes(AIVAL.paragraphs[0]));
    c.env.pressKey(field(c), 'Escape');
    c.env.click(c.env.findAll(c.env.find(c.host, 'sg-menu'), 'sg-menu-item')[1]);
    c.env.click(c.env.byData(c.env.find(c.host, 'sg-menu'), 'slot', '1'));
    c.app.dispose('w1');
    c.host.replaceChildren();
    c.app.render(c.host, 'w1', c.env.shell);
    await c.env.settle();
    c.env.click(c.env.find(c.host, 'sg-btn--primary'));
    await c.env.settle();
    await quiet(c);
    assert.equal(snap(c).mode, 'window', 'the window is open again');
    const labels = c.env.findAll(pageOf(c), 'sg-page-line').map((n) => c.env.text(n));
    assert.equal(labels.length, 2);
    assert.ok(labels.every((t) => !t.includes('Mitgehen') && !t.includes('Zusehen')), 'the hand-written options: ' + labels.join(' | '));
    c.app.dispose('w1');
});

await check('app: without the AI the game plays as after phase 2: no request, no busy mark', async () => {
    const off = [
        { name: 'meta unreachable', meta: null },
        { name: 'switched off by the player', meta: META, settings: { ai: false } },
        { name: 'no ai.json', meta: META, aiJson: false }
    ];
    for (const o of off) {
        const c = appSetup(o);
        await toTalk(c);
        assert.equal(field(c).getAttribute('placeholder'), DE['saga.ui.input.hint_talk'], o.name + ': the plain hint');
        c.env.typeText(field(c), 'Sag mal ehrlich');
        c.env.pressKey(field(c), 'Enter');
        await c.env.settle(3);
        assert.equal(cmd(c).hasAttribute('data-sg-busy'), false, o.name);
        await quiet(c);
        c.env.advance(4000);
        await c.env.settle(2);
        const name = TABLE['saga.probe.person.faehrmann.name'];
        assert.ok([DE['saga.ui.parse.talk'], DE['saga.ui.parse.talk_2']].some((t) => logText(c).includes(t.replace('{name}', name))), o.name + ': the P2 line');
        assert.equal(['ai/window', 'ai/talk', 'ai/intent'].map((n) => asks(c, n).length).reduce((a, b) => a + b, 0), 0, o.name + ': no request');
        c.app.dispose('w1');
    }
});

await check('app: the narrator speaks typed story lines, generated lines and the lines of the ending', async () => {
    const c = appSetup({ settings: { narrator: true } });
    c.env.route(API + 'narrate', { bytes: [1, 2, 3], headers: { 'Content-Type': 'audio/mpeg', 'X-Saga-Parts': '1' } });
    await start(c);
    await say(c, 'gehe zu Fährhaus');
    const bodies = () => asks(c, 'narrate').map((r) => r.json);
    assert.ok(bodies().some((b) => typeof b.key === 'string' && b.key.indexOf('saga.probe.') === 0 && b.part === 0), 'a story line asks for speech by its key');
    assert.ok(bodies().every((b) => !('ai' in b) || typeof b.ai === 'string'));
    await say(c, 'benutze Fährbuch');
    await say(c, 'Es weicher schreiben');
    await say(c, 'nimm Sturmlampe');
    await say(c, 'stecke Sturmlampe in Tasche');
    await say(c, 'gehe zu Steg');
    assert.ok(bodies().some((b) => b.ai === 'w1' && b.n === 0), 'the generated paragraph asks by its id');
    await say(c, '1');
    await say(c, 'sprich mit Fährmann');
    const before = bodies().length;
    await say(c, TABLE['saga.probe.topic.faehrmann.fahrt.label']);
    assert.equal(snap(c).mode, 'ending');
    assert.ok(bodies().slice(before).some((b) => String(b.key).indexOf('saga.probe.ending.ueberfahrt') === 0), 'the ending lines are read');
    c.app.dispose('w1');
});

summary();

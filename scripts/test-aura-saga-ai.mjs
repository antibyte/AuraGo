// AuraSaga AI suite: ai-client, flow-input and flow-ai. Parts add their checks; the stubs of later parts only load.
import assert from 'node:assert/strict';
import { check, summary } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['ai-client', 'flow-input', 'flow-ai'];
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

summary();

// SIP phone rules that need no browser: numbers, contacts, search, call history, colours and the call outcomes of
// the shell runtime.   node scripts/test-sip-phone.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const core = path.resolve(import.meta.dirname, '../ui/js/desktop/core');
const source = name => readFileSync(path.join(core, `sip-phone-${name}.js`), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

const checks = [];
const check = (name, run) => checks.push({ name, run });

/* ---------- people and look need nothing but a window ---------- */

const bare = vm.createContext({ window: {} });
vm.runInContext(source('people'), bare);
vm.runInContext(source('look'), bare);
const P = bare.window.SipPhonePeople;
const L = bare.window.SipPhoneLook;

check('numbers that name the same line are equal', () => {
    for (const [a, b] of [
        ['0301234567', '+49301234567'], ['+49301234567', 'sip:+49301234567@host'], ['0301234567', 'sip:+49301234567@host'],
        ['0049 30 123 45 67', '030/1234567'], ['0301234567', '+1301234567'], ['ada@x', 'sip:ada@X'], ['ada', 'sip:ada@x'],
        ['102', 'sip:102@pbx'], ['"Ada" <sip:102@pbx;transport=udp>', '102']
    ]) {
        assert.ok(P.sameNumber(a, b) && P.sameNumber(b, a), `${a} must equal ${b}`);
    }
    assert.equal(P.digits('sip:+49 30-1@h.example;user=phone'), '49301');
    assert.equal(P.digits(null), '');
});

check('numbers of different lines are not equal', () => {
    for (const [a, b] of [
        ['1234567', '0301234567'], ['ada@x', 'ada@y'], ['ada', 'bob'], ['ada42@x', '42'], ['', ''], [null, undefined],
        ['**610', '610'], ['030123', '+4930123'], ['0301234567', '+4999990301234567'], ['0301234567', '+49301234568']
    ]) {
        assert.ok(!P.sameNumber(a, b) && !P.sameNumber(b, a), `${a} must not equal ${b}`);
    }
});

const contacts = [
    { name: 'Lena Brandt', mobile: '+49 30 23125 101', phone: '+49 30 23125 102' },
    { name: 'Mara Özdemir', mobile: '+49 30 23125 123', phone: '030 23125 123' },
    { name: 'Praxis Dr. Süß', phone: '+49 30 23125 190' },
    { first_name: 'Jonas', last_name: 'Weber', mobile: '+49 30 23125 112' },
    { name: 'No Number', email: 'a@b' },
    { name: 'Empfang', phone: 'sip:empfang@pbx.example' },
    null, 7, 'text'
];
const favorites = [{ target: '030 23125101', label: 'Lena Brandt' }, { target: 'sip:999@pbx', label: 'Door' }, { label: 'no target' }, null];
const people = P.build(contacts, favorites);

check('contacts become people, broken input is skipped', () => {
    assert.deepEqual(plain(people.map(person => person.name)), ['Lena Brandt', 'Mara Özdemir', 'Praxis Dr. Süß', 'Jonas Weber', 'Empfang', 'Door']);
    assert.deepEqual(plain(people[0].nums.map(num => num.kind)), ['mobile', 'phone']);
    assert.equal(people[1].nums.length, 1, 'the same line written twice counts once');
    assert.deepEqual(plain(people.map(person => [person.fav, person.only])),
        [[true, false], [false, false], [false, false], [false, false], [false, false], [true, true]]);
    assert.equal(new Set(people.map(person => person.key)).size, people.length);
    assert.equal(P.byNumber(people, 'sip:+493023125123@x').person.name, 'Mara Özdemir');
    assert.equal(P.byNumber(people, ''), null);
    assert.deepEqual(plain(P.favorites(people, favorites).map(entry => entry.label)), ['Lena Brandt', 'Door']);
    for (const broken of [undefined, null, 5, 'x', [{}], {}]) {
        P.build(broken, broken);
        P.favorites(broken, broken);
        P.match(broken, 'a');
        P.groupCalls(broken, broken, broken);
        P.byNumber(broken, '1');
        P.describe(broken);
    }
});

check('T9 and text search find at most three people', () => {
    const lena = P.match(people, '5362');
    assert.equal(lena[0].person.name, 'Lena Brandt');
    assert.equal(lena[0].by, 't9');
    assert.equal(lena[0].html.name, '<mark>Lena</mark> Brandt');
    /* sharp s counts as s and umlauts lose their dots: Süß = 787, Özdemir = 6933 */
    assert.equal(P.match(people, '787')[0].html.name, 'Praxis Dr. <mark>Süß</mark>');
    assert.equal(P.match(people, '6933')[0].person.name, 'Mara Özdemir');
    const typed = P.match(people, '030 23125 12');
    assert.equal(typed[0].by, 'number', 'a national number finds the international spelling');
    assert.equal(typed[0].html.sub, '+49 <mark>30 23125 12</mark>3');
    const many = P.match(people, '23125');
    assert.equal(many.length, 3);
    assert.equal(many[0].person.name, 'Lena Brandt', 'a favourite comes first among equals');
    assert.equal(P.match(people, 'bran')[0].html.name, 'Lena <mark>Bran</mark>dt');
    assert.equal(P.match(people, 'empf')[0].person.name, 'Empfang');
    assert.deepEqual(plain(P.match(people, '<b>')), []);
    assert.deepEqual(plain(P.match(people, '   ')), []);
});

check('initials, first names and durations', () => {
    assert.equal(P.initials('Prof. Dr. Maximiliane Schäfer-Grün'), 'MS');
    assert.equal(P.initials('Praxis Dr. Süß'), 'PS');
    assert.equal(P.initials('Jonas'), 'JO');
    assert.equal(P.initials('Q'), 'Q');
    assert.equal(P.initials('+49 30 1'), '');
    assert.equal(P.initials(null), '');
    assert.equal(P.firstName('Dr. Oma Gisela'), 'Oma');
    assert.equal(P.duration(252), '4:12');
    assert.equal(P.duration(3849), '1:04:09');
    assert.equal(P.clock(252), '04:12');
});

check('call kinds and grouping of the history', () => {
    const now = new Date(2026, 11, 22, 14, 32).getTime();
    const at = (daysBack, hours, minutes) => new Date(2026, 11, 22 - daysBack, hours, minutes).toISOString();
    const call = (id, direction, party, start, answered, reason, seconds) => ({
        id, direction, remote_party: party, started_at: start, answered_at: answered ? start : undefined,
        ended_at: new Date(Date.parse(start) + (seconds || 0) * 1000).toISOString(), state: 'ended', end_reason: reason
    });
    const history = [
        call('5', 'inbound', 'sip:+493023125101@x', at(1, 9, 0), true, 'remote_hangup', 252),
        call('1', 'inbound', 'sip:+493023125190@x', at(0, 11, 20), false, 'remote_cancel'),
        call('2', 'inbound', '+493023125190', at(0, 11, 14), false, 'ring_timeout'),
        call('3', 'inbound', 'sip:+493023125123@x', at(0, 9, 0), false, 'rejected'),
        call('4', 'outbound', 'sip:+493023125112@x', at(1, 10, 0), false, 'busy'),
        call('6', 'outbound', 'sip:+493023125101@x', at(3, 9, 0), true, 'local_hangup', 68),
        { ...call('7', 'outbound', 'x', at(0, 14, 0), false, ''), ended_at: undefined, state: 'ringing' }
    ];
    const groups = P.groupCalls(history, people, { filter: 'all', now, lang: 'en' });
    assert.deepEqual(plain(groups.map(group => group.day)), ['Today', 'Yesterday', 'Saturday, December 19']);
    assert.deepEqual(plain(groups.flatMap(group => group.rows.map(row => [row.kind, row.count, row.seconds]))),
        [['missed', 2, 0], ['declined', 1, 0], ['unreached', 1, 0], ['in', 1, 252], ['out', 1, 68]]);
    assert.equal(groups[0].rows[0].name, 'Praxis Dr. Süß');
    const missed = P.groupCalls(history, people, { filter: 'missed', now, lang: 'de' });
    assert.deepEqual(plain(missed.map(group => [group.day, group.rows.length])), [['Heute', 1]]);
    assert.equal(P.groupCalls(history, people, { query: 'mara', now }).flatMap(group => group.rows).length, 1);
    assert.equal(P.groupCalls(history, people, { query: '125101', now }).flatMap(group => group.rows).length, 2);
    assert.equal(P.groupCalls(history, people, { lang: '!!bad', now }).length, 3, 'a bad language tag is no reason to fail');
});

check('a hue near the accent is pushed away from it', () => {
    const hues = [8, 36, 65, 93, 121, 149, 177, 205, 233, 283, 311, 339];
    const distance = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    for (const accent of [25, 55, 145, 200, 258, 330]) {
        for (const h of hues) {
            const shown = L.auraHue(h, accent);
            assert.ok(distance(shown, accent) >= 62 - 1e-9, `hue ${h} under accent ${accent} stays at ${shown}`);
            if (distance(h, accent) >= 62) assert.equal(shown, h, `hue ${h} is far enough from accent ${accent}`);
        }
    }
    /* the colour of the other side is made from the pushed hue, unless the accent has no colour to collide with */
    const colour = (h, accentHue, accentChroma) => plain(L.theirs(h, { light: false, accentHue, accentChroma }));
    assert.deepEqual(colour(233, 233, 0.15), colour(295, 53, 0.15));
    assert.notDeepEqual(colour(233, 233, 0.15), colour(233, 53, 0.15));
    assert.deepEqual(colour(233, 233, 0.01), colour(233, 53, 0.15));
    for (let i = 0; i < 40; i++) assert.ok(hues.includes(L.hue('name ' + i)));
});

/* ---------- the shell runtime with a stubbed server and stubbed media ---------- */

function world() {
    const server = { active_call: null, recent_calls: [], dial_domain: 'pbx.example', inbound_route: 'agent' };
    const requests = [];
    const tracks = [];
    let lease = null;
    let serial = 0;
    const api = { server, requests, dialFailure: null, refused: new Map(), microphone: null, streams: [], waits: [], leaseHeld: () => lease, desktop: { bootstrap: {} } };
    const policyListeners = [];
    api.policy = detail => policyListeners.forEach(listener => listener({ detail }));
    const stream = () => {
        const track = { enabled: true, stopped: false, stop() { this.stopped = true; } };
        tracks.push(track);
        return { getAudioTracks: () => [track], getTracks: () => [track] };
    };
    const node = () => ({ setAttribute() {}, remove() {}, pause() {}, play: () => Promise.resolve(), style: {} });
    const storage = () => {
        const values = new Map();
        return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) };
    };
    class Peer {
        constructor() {
            this.iceGatheringState = 'complete';
            this.localDescription = { sdp: 'offer' };
        }
        addTrack() { return {}; }
        getTransceivers() { return []; }
        addEventListener() {}
        createOffer() { return Promise.resolve({}); }
        setLocalDescription() { return Promise.resolve(); }
        setRemoteDescription() { return Promise.resolve(); }
        close() {}
    }
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
    class Audio {
        constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
        createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
        createAnalyser() { return { fftSize: 0, getFloatTimeDomainData: data => data.fill(0.2) }; }
        createOscillator() { return { frequency: param(), connect() {}, start() {}, stop() {} }; }
        createGain() { return { gain: param(), connect() {} }; }
        close() { return Promise.resolve(); }
        resume() { return Promise.resolve(); }
    }
    const respond = (status, body) => ({ ok: status < 300, status, json: async () => plain(body) });
    /* the call is over at the server: it moves into the history */
    api.end = reason => {
        const call = server.active_call;
        if (!call) return;
        const ended = Date.now() + (call.answered_at ? 5000 : 0);
        server.recent_calls.unshift({ ...call, state: 'ended', end_reason: reason, ended_at: new Date(ended).toISOString() });
        server.active_call = null;
    };
    const fetch = async (url, options) => {
        const method = options?.method || 'GET';
        requests.push(`${method} ${url.replace('/api/desktop/integrations/sip/', '')}`);
        for (const [suffix, status] of api.refused) if (url.endsWith(suffix)) return respond(status, { message: 'refused ' + status });
        await api.hold?.(url);
        if (url.endsWith('/app/state')) return respond(200, server);
        if (url.endsWith('/browser-media/sessions')) return respond(200, { session_id: 'session-' + (++serial), answer_sdp: 'answer' });
        if (url.endsWith('/sip/calls')) {
            if (api.dialFailure) return respond(api.dialFailure.status, api.dialFailure.body);
            server.active_call = {
                id: 'call-' + (++serial), direction: 'outbound', remote_party: JSON.parse(options.body).target,
                state: 'ringing', started_at: new Date().toISOString()
            };
            return respond(200, server.active_call);
        }
        if (url.endsWith('/hangup')) api.end('local_hangup');
        if (url.endsWith('/reject')) api.end('rejected');
        return respond(200, {});
    };
    const window = {
        isSecureContext: true, RTCPeerConnection: Peer, AudioContext: Audio, dispatchEvent() {}, addEventListener() {},
        crypto: { randomUUID: () => 'client' },
        AuraBrowserAudioLease: {
            acquire: async () => (lease ||= { token: 'lease-' + (++serial) }),
            release: token => { if (lease?.token === token) lease = null; }
        }
    };
    class Events {
        constructor() { this.readyState = 0; this.handlers = {}; api.streams.push(this); }
        addEventListener(type, handler) { this.handlers[type] = handler; }
        close() { this.readyState = 2; }
    }
    /* waits of two seconds and more are only written down; the check runs them itself */
    const later = (run, ms, ...rest) => (ms >= 2000 && ms <= 30000 && ms !== 8000 ? api.waits.push({ run, ms }) : setTimeout(run, ms, ...rest));
    const context = vm.createContext({
        window, console, state: api.desktop, EventSource: Events, setTimeout: later, clearTimeout, setInterval, clearInterval, performance, encodeURIComponent, Intl, fetch,
        requestAnimationFrame: () => 1, cancelAnimationFrame() {}, location: { hostname: 'localhost' },
        localStorage: storage(), sessionStorage: storage(), CustomEvent: class {}, HTMLMediaElement: function () {},
        MediaStream: class {}, RTCPeerConnection: Peer,
        navigator: { mediaDevices: { getUserMedia: async constraints => (api.microphone ? api.microphone(stream, constraints) : stream()), enumerateDevices: async () => [] } },
        document: { querySelector: () => null, getElementById: () => null, createElement: node, body: { appendChild() {}, dataset: {} },
            addEventListener(type, listener) { if (type === 'aurago:desktop-policy') policyListeners.push(listener); }
        },
        t: key => key, esc: value => value, api: async () => [], showDesktopNotification() {}, openApp() {}
    });
    vm.runInContext(['people', 'look', 'chrome', 'audio', 'runtime'].map(source).join('\n'), context);
    /* the card for a manually answered call needs a desktop; these checks look at the call only */
    vm.runInContext('showSIPPhoneIncomingNotice = () => {}; removeSIPPhoneIncomingNotice = () => {};', context);
    api.runtime = window.SipPhoneRuntime;
    api.allReleased = () => lease === null && tracks.every(track => track.stopped);
    api.quiet = () => vm.runInContext('stopSIPPhoneRinging(); stopSIPPhoneTrace(); stopSIPPhoneTestTone();', context);
    return api;
}

const ringing = id => ({ id, direction: 'inbound', remote_party: 'sip:5@x', state: 'ringing', started_at: new Date().toISOString() });
const posted = (w, suffix) => w.requests.filter(request => request.startsWith('POST ') && request.endsWith(suffix)).length;

function runtimeCheck(name, run) {
    check(name, async () => {
        const w = world();
        try {
            await w.runtime.refresh();
            await run(w, w.runtime);
        } finally {
            w.quiet();
        }
    });
}

runtimeCheck('outcome: hanging up before the answer is "cancelled"', async (w, runtime) => {
    await Promise.all([runtime.dial('030 123'), runtime.dial('030123')]);
    assert.equal(posted(w, 'calls'), 1, 'dialling the same number twice places one call');
    await Promise.all([runtime.hangup(), runtime.hangup()]);
    assert.equal(posted(w, '/hangup'), 1);
    const last = runtime.getState().lastCall;
    assert.deepEqual([last.outcome, last.seconds, last.message], ['cancelled', 0, '']);
    assert.ok(w.allReleased(), 'microphone and audio lease are free again');
    runtime.dismissLastCall();
    assert.equal(runtime.getState().lastCall, null);
});

runtimeCheck('outcome: a busy line is "failed" with its reason', async (w, runtime) => {
    await runtime.dial('102');
    w.end('busy');
    await runtime.refresh();
    const last = runtime.getState().lastCall;
    assert.deepEqual([last.outcome, last.message], ['failed', 'The destination is busy.']);
    assert.ok(w.allReleased());
});

runtimeCheck('outcome: an answered call is "ended" with its duration', async (w, runtime) => {
    await runtime.dial('102');
    Object.assign(w.server.active_call, { state: 'active', answered_at: new Date().toISOString() });
    await runtime.refresh();
    await runtime.hangup();
    const last = runtime.getState().lastCall;
    assert.equal(last.outcome, 'ended');
    assert.ok(last.seconds === 5 || last.seconds === 6, `${last.seconds} s`);
    await runtime.dial('102');
    assert.equal(runtime.getState().lastCall, null, 'the next call forgets the last one');
    await runtime.hangup();
});

runtimeCheck('outcome: a refused dial leaves a "failed" result with the server\'s words', async (w, runtime) => {
    w.dialFailure = { status: 403, body: { error: 'destination_denied', message: 'This destination is not allowed.' } };
    await assert.rejects(runtime.dial('102'), /not allowed/);
    const state = runtime.getState();
    assert.deepEqual(plain([state.lastCall.outcome, state.lastCall.message, state.lastCall.remote_party, state.dialing, state.phase]),
        ['failed', 'This destination is not allowed.', 'sip:102@pbx.example', null, 'idle']);
    assert.ok(w.allReleased());
});

runtimeCheck('outcome: an incoming call that stops ringing is "missed", a rejected one "declined"', async (w, runtime) => {
    w.server.inbound_route = 'manual';
    w.server.active_call = ringing('in-1');
    await runtime.refresh();
    w.end('remote_cancel');
    await runtime.refresh();
    assert.equal(runtime.getState().lastCall.outcome, 'missed');
    w.server.active_call = ringing('in-2');
    await runtime.refresh();
    assert.equal(runtime.getState().lastCall, null);
    await runtime.reject();
    assert.equal(runtime.getState().lastCall.outcome, 'declined');
});

runtimeCheck('two answers at once send one request', async (w, runtime) => {
    w.server.active_call = ringing('in-9');
    await runtime.refresh();
    await Promise.all([runtime.answer('in-9'), runtime.answer('in-9')]);
    assert.equal(posted(w, '/answer'), 1);
    assert.equal(posted(w, 'browser-media/sessions'), 1);
    assert.equal(runtime.getState().mediaOwned, true);
    await runtime.hangup();
    assert.ok(w.allReleased());
});

const soon = () => new Promise(resolve => setTimeout(resolve, 5));
/* a microphone question nobody has answered yet */
const unanswered = w => new Promise(asked => {
    w.microphone = stream => new Promise(resolve => asked(() => resolve(stream())));
});

runtimeCheck('hanging up during the microphone question frees the phone at once', async (w, runtime) => {
    const question = unanswered(w);
    const dialled = runtime.dial('102');
    const allow = await question;
    await runtime.hangup();
    assert.equal(await Promise.race([dialled, soon().then(() => 'still waiting')]), null);
    assert.equal(runtime.getState().lastCall.outcome, 'cancelled');
    w.microphone = null;
    await runtime.dial('103');
    assert.equal(runtime.getState().call.remote_party, 'sip:103@pbx.example');
    allow();
    await soon();
    await runtime.hangup();
    assert.ok(w.allReleased(), 'the late microphone is closed again');
});

runtimeCheck('rejecting while the answer is prepared opens no microphone and reports nothing', async (w, runtime) => {
    w.server.inbound_route = 'manual';
    w.server.active_call = ringing('in-3');
    await runtime.refresh();
    const question = unanswered(w);
    const answered = runtime.answer('in-3');
    const allow = await question;
    await runtime.reject('in-3');
    assert.equal(await Promise.race([answered, soon().then(() => 'still waiting')]), undefined);
    allow();
    await soon();
    assert.deepEqual([posted(w, '/reject'), posted(w, '/answer'), runtime.getState().lastCall.outcome, runtime.getState().error], [1, 0, 'declined', '']);
    assert.ok(w.allReleased());
});

runtimeCheck('a call the server keeps after a cancelled dial stays visible with the reason', async (w, runtime) => {
    let placed;
    const placing = new Promise(resolve => { placed = resolve; });
    let go;
    w.hold = url => (url.endsWith('/sip/calls') ? new Promise(resolve => { go = resolve; placed(); }) : null);
    const dialled = runtime.dial('102');
    await placing;
    await runtime.hangup();
    w.hold = null;
    w.refused.set('/hangup', 502);
    go();
    await dialled;
    const state = runtime.getState();
    assert.ok(state.call, 'the call is shown');
    assert.deepEqual([state.lastCall, state.error], [null, 'refused 502']);
    w.refused.clear();
    await runtime.hangup();
    assert.equal(runtime.getState().call, null);
});

runtimeCheck('an incoming call that was hung up here is no missed call', async w => {
    const call = { ...ringing('in-4'), state: 'ended', ended_at: new Date().toISOString() };
    assert.deepEqual(['remote_cancel', 'ring_timeout', 'local_hangup', 'rejected'].map(reason => P.callKind({ ...call, end_reason: reason })),
        ['missed', 'missed', 'declined', 'declined']);
    w.server.active_call = ringing('in-4');
    await w.runtime.refresh();
    w.end('local_hangup');
    await w.runtime.refresh();
    assert.equal(w.runtime.getState().lastCall.outcome, 'declined');
});

runtimeCheck('a failed state request and a refused event stream are tried again', async (w, runtime) => {
    w.refused.set('/app/state', 502);
    await runtime.refresh();
    assert.equal(runtime.getState().phase, 'unavailable');
    assert.deepEqual(w.waits.map(wait => wait.ms), [2000]);
    await w.waits.shift().run();
    assert.deepEqual(w.waits.map(wait => wait.ms), [4000]);
    w.refused.clear();
    await w.waits.shift().run();
    assert.deepEqual([runtime.getState().phase, runtime.getState().error, w.waits.length], ['idle', '', 0]);
    w.desktop.bootstrap.sip_phone_enabled = true;
    runtime.initialize();
    await soon();
    const [stream] = w.streams;
    stream.readyState = 0;
    stream.handlers.error();
    assert.equal(w.waits.length, 0, 'the browser repairs a broken connection itself');
    stream.readyState = 2;
    stream.handlers.error();
    assert.deepEqual(w.waits.map(wait => wait.ms), [2000]);
    w.waits.shift().run();
    assert.equal(w.streams.length, 2);
});

const openStreams = w => w.streams.filter(stream => stream.readyState !== 2);
const stateRequests = w => w.requests.filter(request => request === 'GET app/state').length;
const announce = async stream => {
    stream.handlers.sip({ data: JSON.stringify({ type: 'call' }) });
    await soon();
};

runtimeCheck('without a phone account the tab holds no event stream', async (w, runtime) => {
    w.desktop.bootstrap.sip_phone_enabled = false;
    const asked = stateRequests(w);
    runtime.initialize();
    await soon();
    w.policy({ serial_browser_enabled: false });
    await soon();
    assert.equal(w.streams.length, 0);
    assert.equal(stateRequests(w), asked + 1, 'the phone still says that it is not set up');
});

runtimeCheck('with a phone account one stream brings the calls, a silent policy keeps it', async (w, runtime) => {
    w.desktop.bootstrap.sip_phone_enabled = true;
    runtime.initialize();
    await soon();
    assert.equal(w.streams.length, 1);
    w.server.inbound_route = 'manual';
    w.server.active_call = ringing('in-5');
    await announce(w.streams[0]);
    assert.equal(runtime.getState().call.id, 'in-5');
    w.policy({ serial_browser_enabled: false });
    w.policy({ sip_phone_enabled: true });
    assert.deepEqual([w.streams.length, openStreams(w).length], [1, 1]);
});

runtimeCheck('the account switched on and off while the desktop is open', async (w, runtime) => {
    runtime.initialize();
    await soon();
    assert.equal(w.streams.length, 0);
    w.policy({ sip_phone_enabled: true });
    await soon();
    assert.equal(openStreams(w).length, 1);
    w.server.inbound_route = 'manual';
    w.server.active_call = ringing('in-6');
    await announce(w.streams[0]);
    assert.equal(runtime.getState().call.id, 'in-6');
    w.end('remote_cancel');
    w.policy({ sip_phone_enabled: false });
    await soon();
    assert.equal(openStreams(w).length, 0);
    assert.equal(runtime.getState().call, null, 'switching off reads the state once more');
    w.policy({ sip_phone_enabled: true });
    assert.deepEqual([w.streams.length, openStreams(w).length], [2, 1]);
});

runtimeCheck('an unplugged microphone is replaced by the default one', async (w, runtime) => {
    const asked = [];
    w.microphone = (stream, constraints) => {
        asked.push(constraints.audio.deviceId?.exact || 'default');
        if (constraints.audio.deviceId) throw Object.assign(new Error('gone'), { name: 'OverconstrainedError' });
        return stream();
    };
    runtime.setPreferences({ input_device: 'headset' });
    await runtime.dial('102');
    assert.deepEqual(asked, ['headset', 'default']);
    assert.equal(runtime.getState().mediaOwned, true);
    await runtime.hangup();
});

let failed = 0;
for (const { name, run } of checks) {
    try {
        await run();
        console.log('PASS', name);
    } catch (error) {
        failed++;
        console.error(`FAIL ${name}\n  ${String(error.stack || error).split('\n').slice(0, 6).join('\n  ')}`);
    }
}
if (failed) console.error(`${failed} of ${checks.length} SIP phone checks failed.`);
else console.log(`All ${checks.length} SIP phone checks passed.`);
process.exit(failed ? 1 : 0);

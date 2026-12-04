// AuraSaga commands suite: dialogue greetings and topics, the command list in contract order and the parser names.
import assert from 'node:assert/strict';
import { loadCore, check, summary, scanCore } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands']);

const plain = (v) => JSON.parse(JSON.stringify(v));
const ids = (list) => plain(list).map((c) => c.id);

const FILES = {
    story: {
        v: 1, id: 'cmdfx', sourceLocale: 'de',
        start: { place: 'hof' },
        meters: { kraft: { min: 0, max: 3, start: 1, hud: 'counter' } },
        sets: {},
        slots: { beutel: { cap: 1, pool: ['stein', 'feder'] } },
        items: ['schluessel'],
        records: {},
        chapters: [{ id: 'tag', phases: ['morgen'] }],
        verbs: { pfeifen: { target: 'none' } },
        endings: ['fertig']
    },
    places: {
        hof: {
            image: 'hof',
            exits: { tor: { to: 'scheune', cost: { kraft: 2 } }, n: { to: 'scheune' } },
            things: ['kiste'],
            people: ['magd']
        },
        scheune: { image: 'scheune', open: { not: { flag: 'zu' } }, exits: { s: { to: 'hof' } }, things: [], people: [] }
    },
    things: {
        kiste: {
            verbs: {
                look: [{ say: 'default' }],
                take: [{ when: { not: { has: 'schluessel' } }, do: [{ give: 'schluessel' }] }],
                use: [{ with: 'schluessel', do: [{ set: 'offen' }], say: 'auf' }]
            }
        },
        pfeifen: { verbs: { pfeifen: [{ when: { not: { flag: 'still' } }, cost: { kraft: 1 } }] } }
    },
    people: { magd: { dialogue: 'magd' } },
    dialogue: {
        magd: {
            greet: [{ when: { seen: 'topic:magd.weg' }, say: 'wieder' }, { say: 'erst' }],
            topics: [
                { id: 'weg', lines: 2 },
                { id: 'geheimnis', once: true, do: [{ set: 'weiss' }] },
                { id: 'lohn', when: { flag: 'weiss' }, cost: { kraft: 2 } }
            ]
        }
    },
    beats: {
        frage: {
            lines: 1,
            choices: [
                { id: 'ja', do: [{ set: 'ja' }] },
                { id: 'nein', when: { flag: 'zu' }, do: [] },
                { id: 'teuer', cost: { kraft: 2 }, do: [] }
            ]
        }
    },
    rules: [],
    windows: {},
    ai: { tone: 'ruhig', world: ['Ein Hof am Morgen.'], persons: {}, windows: {}, secrets: [] }
};

const pack = SG.pack.build(FILES);
const start = plain(SG.state.initial(pack, 'seed-1'));
const list = (state) => SG.commands.list(pack, state);
const cmd = (state, id) => plain(SG.commands.find(list(state), id));

await check('the start list holds every command in contract order', () => {
    const l = list(start);
    assert.deepEqual(ids(l), ['go:n', 'go:tor', 'look', 'look:kiste', 'take:kiste', 'talk:magd', 'look:magd', 'pfeifen']);
    assert.deepEqual(cmd(start, 'go:n'), { id: 'go:n', verb: 'go', dir: 'n', to: 'scheune', cost: null, enabled: true });
    assert.deepEqual(cmd(start, 'look:kiste'), { id: 'look:kiste', verb: 'look', target: 'kiste', kind: 'thing', cost: null, enabled: true });
    assert.deepEqual(cmd(start, 'take:kiste'), { id: 'take:kiste', verb: 'take', target: 'kiste', kind: 'thing', cost: null, enabled: true });
    assert.deepEqual(cmd(start, 'pfeifen'), { id: 'pfeifen', verb: 'pfeifen', cost: { kraft: 1 }, enabled: true });
    assert.equal(SG.commands.find(l, 'use:kiste'), null);
    assert.equal(SG.commands.find(l, 'look:pfeifen'), null);
    const quiet = plain(start);
    quiet.flags.still = true;
    assert.equal(cmd(quiet, 'pfeifen'), null);
});

await check('a closed target and an unpayable cost disable the command', () => {
    assert.deepEqual(cmd(start, 'go:tor'), { id: 'go:tor', verb: 'go', dir: 'tor', to: 'scheune', cost: { kraft: 2 }, enabled: false });
    const rich = plain(start);
    rich.meters.kraft = 2;
    assert.equal(cmd(rich, 'go:tor').enabled, true);
    const closed = plain(start);
    closed.flags.zu = true;
    assert.equal(cmd(closed, 'go:n').enabled, false);
    assert.equal(cmd(closed, 'go:tor').enabled, false);
    const tired = plain(start);
    tired.meters.kraft = 0;
    assert.equal(cmd(tired, 'pfeifen').enabled, false);
});

await check('a with command appears only while the item is carried', () => {
    const carried = plain(start);
    carried.items = ['schluessel'];
    carried.flags.found_stein = true;
    assert.deepEqual(ids(list(carried)), ['go:n', 'go:tor', 'look', 'look:kiste', 'talk:magd', 'look:magd',
        'look:schluessel', 'use:kiste>schluessel', 'pfeifen', 'slot:beutel+stein']);
    assert.deepEqual(cmd(carried, 'use:kiste>schluessel'),
        { id: 'use:kiste>schluessel', verb: 'use', target: 'kiste', kind: 'thing', with: 'schluessel', cost: null, enabled: true });
    assert.deepEqual(cmd(carried, 'look:schluessel'),
        { id: 'look:schluessel', verb: 'look', target: 'schluessel', kind: 'item', cost: null, enabled: true });
    assert.deepEqual(cmd(carried, 'slot:beutel+stein'),
        { id: 'slot:beutel+stein', verb: 'slot', slot: 'beutel', item: 'stein', op: 'put', cost: null, enabled: true });
});

await check('talk mode lists only topics and leave', () => {
    const talking = plain(start);
    talking.talk = { person: 'magd' };
    assert.deepEqual(ids(list(talking)), ['topic:weg', 'topic:geheimnis', 'leave']);
    assert.deepEqual(cmd(talking, 'topic:weg'), { id: 'topic:weg', verb: 'topic', topic: 'weg', cost: null, enabled: true });
});

await check('a pending beat lists only its offered choices', () => {
    const waiting = plain(start);
    waiting.beat = { id: 'frage' };
    assert.deepEqual(plain(list(waiting)), [
        { id: 'choose:ja', verb: 'choose', choice: 'ja', cost: null, enabled: true },
        { id: 'choose:teuer', verb: 'choose', choice: 'teuer', cost: { kraft: 2 }, enabled: false }
    ]);
});

await check('an ending empties the list', () => {
    const ended = plain(start);
    ended.ending = 'fertig';
    assert.deepEqual(ids(list(ended)), []);
});

await check('names cover things, standard and custom exits and story verbs', () => {
    const table = {
        'saga.cmdfx.place.scheune.name': 'Scheune',
        'saga.cmdfx.exit.tor.name': 'Tor',
        'saga.cmdfx.exit.tor.alias': 'Pforte',
        'saga.cmdfx.thing.kiste.name': 'Kiste',
        'saga.cmdfx.thing.kiste.alias': 'Truhe| Kasten |',
        'saga.cmdfx.person.magd.name': 'Magd',
        'saga.cmdfx.verb.pfeifen.name': 'pfeifen',
        'saga.cmdfx.verb.pfeifen.alias': 'pfeif|floeten'
    };
    assert.deepEqual(plain(SG.commands.names(pack, start, [{}, table])), [
        { kind: 'exit', id: 'n', names: ['Scheune'] },
        { kind: 'exit', id: 'tor', names: ['Tor', 'Pforte'] },
        { kind: 'thing', id: 'kiste', names: ['Kiste', 'Truhe', 'Kasten'] },
        { kind: 'person', id: 'magd', names: ['Magd'] },
        { kind: 'verb', id: 'pfeifen', names: ['pfeifen', 'pfeif', 'floeten'] }
    ]);
});

await check('greet picks the first greeting whose condition holds', () => {
    assert.equal(SG.dialogue.greet(pack, start, 'magd'), 'saga.cmdfx.greet.magd.erst');
    const met = plain(start);
    met.seen['topic:magd.weg'] = true;
    assert.equal(SG.dialogue.greet(pack, met, 'magd'), 'saga.cmdfx.greet.magd.wieder');
    assert.equal(SG.dialogue.greet(pack, start, 'niemand'), null);
});

await check('topics hides unmet and asked once topics and marks unpayable ones', () => {
    const weg = { id: 'weg', key: 'saga.cmdfx.topic.magd.weg.label', cost: null, enabled: true };
    assert.deepEqual(plain(SG.dialogue.topics(pack, start, 'magd')), [
        weg,
        { id: 'geheimnis', key: 'saga.cmdfx.topic.magd.geheimnis.label', cost: null, enabled: true }
    ]);
    const told = plain(start);
    told.seen['topic:magd.geheimnis'] = true;
    told.flags.weiss = true;
    assert.deepEqual(plain(SG.dialogue.topics(pack, told, 'magd')), [
        weg,
        { id: 'lohn', key: 'saga.cmdfx.topic.magd.lohn.label', cost: { kraft: 2 }, enabled: false }
    ]);
});

await check('say emits the lines, marks the topic seen and applies its effects', () => {
    const draft = SG.util.clone(start);
    const events = [];
    assert.equal(SG.dialogue.say(pack, draft, 'magd', 'lohn', events), false);
    assert.equal(events.length, 0);
    assert.equal(SG.dialogue.say(pack, draft, 'magd', 'weg', events), true);
    assert.deepEqual(plain(events), [
        { t: 'text', key: 'saga.cmdfx.topic.magd.weg.1', speaker: 'magd' },
        { t: 'text', key: 'saga.cmdfx.topic.magd.weg.2', speaker: 'magd' }
    ]);
    assert.equal(draft.seen['topic:magd.weg'], true);
    const more = [];
    assert.equal(SG.dialogue.say(pack, draft, 'magd', 'geheimnis', more), true);
    assert.equal(draft.flags.weiss, true);
    assert.equal(draft.seen['topic:magd.geheimnis'], true);
    assert.deepEqual(plain(SG.dialogue.topics(pack, draft, 'magd')).map((t) => t.id), ['weg', 'lohn']);
    assert.equal(SG.dialogue.say(pack, draft, 'magd', 'geheimnis', more), false);
    assert.equal(more.length, 1);
});

await check('dialogue and commands pass the core scan', () => {
    assert.deepEqual(scanCore('dialogue').concat(scanCore('commands')), []);
});

summary();

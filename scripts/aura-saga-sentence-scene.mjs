// AuraSaga synthetic round-trip scene: invented names (Xolo thing, Brim person, Kesh item, Dravo destination) that
// collide with no lexicon word, and every command form of contract 2.1. Shared by the sentence and i18n suites.
import { readJson } from './aura-saga-test-kit.mjs';

const plain = (v) => JSON.parse(JSON.stringify(v));
const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out'];

const NAMES = {
    'saga.rt.place.dravo.name': 'Dravo',
    'saga.rt.thing.xolo.name': 'Xolo',
    'saga.rt.person.brim.name': 'Brim',
    'saga.rt.item.kesh.name': 'Kesh',
    'saga.rt.exit.pelo.name': 'Pelo',
    'saga.rt.meter.mut.name': 'Zeb',
    'saga.rt.meter.hid.name': 'Qor',
    'saga.rt.verb.vimo.name': 'Vimo',
    'saga.rt.verb.tuvo.name': 'Tuvo',
    'saga.rt.topic.brim.one.label': 'Aluma',
    'saga.rt.topic.brim.two.label': 'Berun'
};

function files() {
    const places = {
        hub: { image: 'hub', exits: { pelo: { to: 'fill' } }, things: ['xolo'], people: ['brim'] },
        yard: { image: 'yard', exits: { n: { to: 'dravo' }, s: { to: 'hub' } }, things: [], people: [] },
        dravo: { image: 'dravo', exits: { s: { to: 'yard' } }, things: [], people: [] },
        fill: { image: 'fill', exits: { s: { to: 'hub' } }, things: [], people: [] }
    };
    DIRS.forEach((d) => {
        places['dz_' + d] = { image: 'fill', exits: { s: { to: 'hub' } }, things: [], people: [] };
        places.hub.exits[d] = { to: 'dz_' + d };
    });
    return {
        story: {
            v: 1, id: 'rt', sourceLocale: 'en', start: { place: 'hub' },
            meters: { mut: { min: 0, max: 3, start: 1, hud: 'counter' }, hid: { min: 0, max: 3, start: 0, hud: 'hidden' } },
            sets: {}, slots: {}, items: ['kesh'], records: {},
            chapters: [{ id: 'tag', phases: ['morgen'] }],
            verbs: { vimo: { target: 'none' }, tuvo: { target: 'thing' } },
            endings: ['fin']
        },
        places,
        things: {
            xolo: {
                verbs: {
                    look: [{ say: 'default' }, { with: 'kesh', say: 'mit' }],
                    take: [{ do: [{ set: 'got' }] }, { with: 'kesh', do: [{ set: 'got2' }] }],
                    use: [{ say: 'use' }, { with: 'kesh', say: 'usewith' }],
                    talk: [{ say: 'tk' }, { with: 'kesh', say: 'tkwith' }],
                    give: [{ with: 'kesh', say: 'gx' }],
                    tuvo: [{ say: 'tu', cost: { mut: 2 } }, { with: 'kesh', say: 'tuwith' }]
                }
            },
            vimo: { verbs: { vimo: [{ say: 'vi', cost: { hid: 1 } }] } }
        },
        people: {
            brim: {
                dialogue: 'brim',
                verbs: { talk: [{ with: 'kesh', say: 'tw' }], give: [{ with: 'kesh', say: 'gv' }], look: [{ with: 'kesh', say: 'lw' }] }
            }
        },
        dialogue: { brim: { greet: [{ say: 'hi' }], topics: [{ id: 'one', lines: 1 }, { id: 'two', lines: 1 }] } },
        beats: {},
        rules: [],
        windows: {},
        ai: { tone: 'calm', world: ['A yard.'], persons: {}, windows: {}, secrets: [] }
    };
}

// Returns { pack, states: { explore, yard, talk }, tables } for a loaded core `SG`.
export function syntheticScene(SG) {
    const pack = SG.pack.build(files());
    const start = plain(SG.state.initial(pack, 'rt'));
    start.items = ['kesh'];
    const yard = Object.assign(plain(start), { place: 'yard' });
    const talk = Object.assign(plain(start), { talk: { person: 'brim' } });
    return { pack, states: { explore: start, yard, talk }, tables: [Object.assign({}, NAMES)] };
}

// The story-locale lang of a locale: its UI source and lexicon source merged (what the generator writes).
export function localeLang(SG, locale, tables) {
    const ui = Object.assign({}, readJson(`assets/aura-saga/i18n/${locale}.json`), readJson(`assets/aura-saga/lexicon/${locale}.json`));
    return SG.words.lang(locale, ui, tables);
}

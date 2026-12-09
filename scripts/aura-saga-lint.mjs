// AuraSaga story linter: schema, text keys, markers, word caps, windows, AI brief, reachability, art and prose.
// Usage: node scripts/aura-saga-lint.mjs <story> [--locale <code>] [--root <dir>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCore, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { checkAssets } from './aura-saga-assets.mjs';

export const PACK_FILES = ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows', 'ai'];
export const ID_RE = /^[a-z][a-z0-9_]{0,39}$/;

// Stock phrases of German genre prose, lower case. Reported as warnings for locale de only.
export const STOCK_PHRASES_DE = [
    'ein schauer läuft',
    'ein kalter schauer',
    'das herz schlägt dir bis zum hals',
    'plötzlich',
    'auf einmal',
    'irgendwie',
    'du spürst, wie',
    'du fühlst',
    'eine seltsame',
    'wie aus dem nichts',
    'die zeit scheint stillzustehen',
    'ohne zu zögern',
    'tief in deinem inneren',
    'wie gebannt',
];

// Story-table keys that need no source of their own: per-story overrides of in-world lines, the shelf tagline and
// chapter and phase names (contract section 10.1). Tested against the key without the story prefix.
export const ALLOWED_PATTERNS = [
    /^ui\.[a-z0-9_.]+$/,
    /^tagline$/,
    /^chapter\.[a-z0-9_]+\.name$/,
    /^phase\.[a-z0-9_]+\.name$/,
];

const NEED = ['core', 'pack-schema', 'pack', 'text', 'scene'];
const PLACE_WORDS = 90;
const BEAT_WORDS = 160;
const BUNDLE_EFFECTS = ['add', 'set', 'clear', 'learn', 'give'];
const READ_WORDS = ['place', 'chapter', 'phase'];
const MARKER_RE = /\{([^{}]*)\}|\[\[([^\[\]]*)\]\]/g;

let sg = null;
function core() {
    if (!sg) sg = loadCore(NEED);
    return sg;
}

const plain = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const list = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const keys = (v) => Object.keys(obj(v));
const has = (o, k) => Boolean(o) && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const filled = (v) => typeof v === 'string' && v.trim() !== '';

export function isEntry(metaUrl) {
    return Boolean(process.argv[1])
        && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(metaUrl).toLowerCase();
}

// The value of an option: the next argument. It must exist, must not be empty and must not be another option.
export function optionValue(argv, i, flag) {
    const value = argv[i + 1];
    if (value === undefined || value === '' || String(value).startsWith('--')) throw new Error(`${flag} needs a value`);
    return String(value);
}

export function packDir(storyId, root = ROOT_DIR) {
    return path.join(root, 'ui', '3d', 'aura-saga', 'v1', storyId);
}

export function readStoryFiles(storyId, root = ROOT_DIR) {
    const dir = packDir(storyId, root);
    const files = {};
    for (const name of PACK_FILES) {
        const file = path.join(dir, `${name}.json`);
        if (!fs.existsSync(file)) throw new Error(`missing pack file ${path.relative(root, file)}`);
        files[name] = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
    return files;
}

export function readStoryTable(storyId, locale = 'de', root = ROOT_DIR) {
    const file = path.join(root, 'ui', '3d', 'aura-saga', 'v1', storyId, 'text', `${locale}.json`);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

export function stripMarkers(text) {
    return String(text).replace(MARKER_RE, ' ');
}

function itemIds(story) {
    const out = new Set(list(story.items));
    for (const slot of keys(story.slots)) for (const item of list(obj(story.slots[slot]).pool)) out.add(item);
    return out;
}

// Effects are found by shape anywhere outside condition positions (`when`, `open`), so effect lists in every part
// of the pack count: cases (verb entries included), topics, beats, choices, rules and bundles. `{ "ending": id }`
// inside a condition is the meta condition and is skipped by position. Flags count when any set or clear effect
// or any flag condition names them.
function scanPack(pack) {
    const found = { move: new Set(), beat: new Set(), ending: new Set(), journal: new Set(), flags: new Set() };
    const walk = (node, inCondition) => {
        if (Array.isArray(node)) {
            for (const item of node) walk(item, inCondition);
            return;
        }
        if (!node || typeof node !== 'object') return;
        if (typeof node.flag === 'string') found.flags.add(node.flag);
        if (!inCondition) {
            if (typeof node.move === 'string') found.move.add(node.move);
            if (typeof node.beat === 'string') found.beat.add(node.beat);
            if (typeof node.ending === 'string') found.ending.add(node.ending);
            if (typeof node.journal === 'string') found.journal.add(node.journal);
            if (typeof node.clear === 'string') found.flags.add(node.clear);
            if (typeof node.set === 'string' && !('id' in node)) found.flags.add(node.set);
        }
        for (const key of Object.keys(node)) walk(node[key], inCondition || key === 'when' || key === 'open');
    };
    walk({
        places: pack.places, things: pack.things, people: pack.people, dialogue: pack.dialogue,
        beats: pack.beats, rules: pack.rules, windows: pack.windows, ai: pack.ai,
    }, false);
    return found;
}

function requiredKeys(SG, pack, found) {
    const req = new Map();
    const allowed = new Set();
    const need = (suffix, where) => {
        if (!req.has(suffix)) req.set(suffix, where);
    };
    const needLines = (base, count, where) => {
        for (let n = 1; n <= Number(count || 0); n += 1) need(`${base}.${n}`, where);
    };
    const story = pack.story;
    need('title', 'story.json');
    for (const id of keys(story.meters)) need(`meter.${id}.name`, 'story.json');
    for (const set of keys(story.sets)) {
        for (const member of list(story.sets[set])) need(`set.${set}.${member}.gloss`, 'story.json');
    }
    for (const slot of keys(story.slots)) {
        need(`slot.${slot}.name`, 'story.json');
        for (const item of list(obj(story.slots[slot]).pool)) {
            need(`slot.${slot}.${item}.name`, 'story.json');
            need(`item.${item}.look`, 'story.json');
            allowed.add(`item.${item}.name`);
            allowed.add(`item.${item}.alias`);
        }
    }
    for (const item of list(story.items)) {
        for (const part of ['name', 'alias', 'look']) need(`item.${item}.${part}`, 'story.json');
    }
    for (const entry of keys(story.records)) {
        need(`record.${entry}.label`, 'story.json');
        for (const variant of list(story.records[entry])) need(`record.${entry}.${variant}`, 'story.json');
    }
    const verbEntries = new Set();
    for (const verb of keys(story.verbs)) {
        need(`verb.${verb}.name`, 'story.json');
        need(`verb.${verb}.alias`, 'story.json');
        if (obj(story.verbs[verb]).target === 'none') verbEntries.add(verb);
    }
    for (const id of list(story.endings)) {
        need(`ending.${id}.title`, 'story.json');
        need(`ending.${id}.1`, 'story.json');
    }
    const exitIds = new Set();
    for (const id of keys(pack.places)) {
        const place = obj(pack.places[id]);
        need(`place.${id}.name`, 'places.json');
        need(`place.${id}.desc`, 'places.json');
        if (place.open) need(`place.${id}.closed`, 'places.json');
        for (const dir of keys(place.exits)) exitIds.add(dir);
        for (const variant of list(place.variants)) {
            if (variant.text === true) need(`place.${id}.variant.${variant.id}`, 'places.json');
            const exits = obj(variant.exits);
            for (const dir of Object.keys(exits)) if (exits[dir]) exitIds.add(dir);
        }
    }
    for (const dir of exitIds) {
        if (SG.DIRS.includes(dir)) continue;
        need(`exit.${dir}.name`, 'places.json');
        need(`exit.${dir}.alias`, 'places.json');
    }
    const cases = (kind, id, verbs, where) => {
        for (const verb of keys(verbs)) {
            for (const entry of list(verbs[verb])) need(`${kind}.${id}.${verb}.${obj(entry).say || 'default'}`, where);
        }
    };
    for (const id of keys(pack.things)) {
        if (!verbEntries.has(id)) {
            for (const part of ['name', 'alias', 'look.default']) need(`thing.${id}.${part}`, 'things.json');
        }
        cases('thing', id, obj(pack.things[id]).verbs, 'things.json');
    }
    for (const id of keys(pack.people)) {
        for (const part of ['name', 'alias', 'look.default']) need(`person.${id}.${part}`, 'people.json');
        cases('person', id, obj(pack.people[id]).verbs, 'people.json');
    }
    for (const tree of keys(pack.dialogue)) {
        const dialogue = obj(pack.dialogue[tree]);
        for (const greet of list(dialogue.greet)) need(`greet.${tree}.${obj(greet).say || 'default'}`, 'dialogue.json');
        for (const topic of list(dialogue.topics)) {
            need(`topic.${tree}.${topic.id}.label`, 'dialogue.json');
            needLines(`topic.${tree}.${topic.id}`, topic.lines, 'dialogue.json');
        }
    }
    for (const id of keys(pack.beats)) {
        const beat = obj(pack.beats[id]);
        needLines(`beat.${id}`, beat.lines, 'beats.json');
        for (const choice of list(beat.choices)) need(`beat.${id}.choice.${choice.id}`, 'beats.json');
    }
    for (const id of keys(pack.windows)) {
        for (const fallback of list(obj(pack.windows[id]).fallbacks)) {
            needLines(`window.${id}.${fallback.id}`, fallback.lines, 'windows.json');
            for (const option of list(fallback.options)) {
                need(`window.${id}.${fallback.id}.opt.${option.id}`, 'windows.json');
            }
        }
    }
    for (const suffix of found.journal) need(`journal.${suffix}`, 'journal effect');
    return { req, allowed };
}

function isExtraEndingLine(suffix, prefix, table, endings) {
    const match = /^ending\.([a-z][a-z0-9_]*)\.(\d+)$/.exec(suffix);
    if (!match || !endings.includes(match[1])) return false;
    const n = Number(match[2]);
    if (n < 2) return false;
    for (let k = 1; k < n; k += 1) if (!has(table, `${prefix}ending.${match[1]}.${k}`)) return false;
    return true;
}

function checkText(SG, pack, table, prefix, found, errors, warnings) {
    const { req, allowed } = requiredKeys(SG, pack, found);
    for (const [suffix, where] of req) {
        const key = prefix + suffix;
        if (!has(table, key)) errors.push(`text: missing key ${key} (${where})`);
        else if (!filled(table[key])) errors.push(`text: empty key ${key} (${where})`);
    }
    const endings = Array.from(list(pack.story.endings), String);
    for (const key of Object.keys(table)) {
        if (!key.startsWith(prefix)) {
            warnings.push(`text: key ${key} does not belong to story ${pack.story.id}`);
            continue;
        }
        const suffix = key.slice(prefix.length);
        if (req.has(suffix) || allowed.has(suffix) || ALLOWED_PATTERNS.some((r) => r.test(suffix))) continue;
        if (isExtraEndingLine(suffix, prefix, table, endings)) continue;
        warnings.push(`text: unused key ${key}`);
    }
}

function checkMarkers(pack, table, errors) {
    const story = pack.story;
    const items = itemIds(story);
    const exists = {
        place: (id) => has(pack.places, id),
        thing: (id) => has(pack.things, id),
        person: (id) => has(pack.people, id),
        item: (id) => items.has(id),
    };
    const problem = (raw, curly, square) => {
        let m;
        if (curly !== undefined) {
            if ((m = /^meter:([a-z][a-z0-9_]*)$/.exec(curly))) {
                return has(story.meters, m[1]) ? null : `${raw} names an unknown meter`;
            }
            if ((m = /^record:([a-z][a-z0-9_]*)$/.exec(curly))) {
                return has(story.records, m[1]) ? null : `${raw} names an unknown record entry`;
            }
            if ((m = /^name:(place|thing|person|item)\.([a-z][a-z0-9_]*)$/.exec(curly))) {
                return exists[m[1]](m[2]) ? null : `${raw} names an unknown ${m[1]}`;
            }
            return `unknown marker ${raw}`;
        }
        if ((m = /^word:([a-z][a-z0-9_]*)\.([a-z][a-z0-9_]*)$/.exec(square))) {
            return list(obj(story.sets)[m[1]]).includes(m[2]) ? null : `${raw} names an unknown set member`;
        }
        return `unknown marker ${raw}`;
    };
    for (const [key, text] of Object.entries(table)) {
        if (typeof text !== 'string') continue;
        for (const match of text.matchAll(MARKER_RE)) {
            const found = problem(match[0], match[1], match[2]);
            if (found) errors.push(`marker: ${found} in ${key}`);
        }
    }
}

// Words of a text with its markers counted: meter, name and word markers are one word, a record marker counts as
// the longest variant text of its entry (one word when there is none).
function countWords(SG, story, table, prefix, text) {
    let total = Number(SG.text.wordCount(stripMarkers(text)));
    for (const match of String(text).matchAll(MARKER_RE)) {
        const curly = match[1];
        if (match[2] !== undefined || /^(meter|name):/.test(curly)) {
            total += 1;
            continue;
        }
        const entry = /^record:(.+)$/.exec(curly || '');
        if (!entry) continue;
        let longest = 0;
        for (const variant of list(obj(story.records)[entry[1]])) {
            const variantText = table[`${prefix}record.${entry[1]}.${variant}`];
            if (typeof variantText === 'string') longest = Math.max(longest, Number(SG.text.wordCount(stripMarkers(variantText))));
        }
        total += longest || 1;
    }
    return total;
}

// Ending lines are counted like pacing.js does: 1.. while the key exists, at most MAX_ENDING_LINES.
const ENDING_LINES_MAX = 12;
const ENDING_WORDS = 160;

function checkWords(SG, pack, table, prefix, errors) {
    const count = (text) => countWords(SG, pack.story, table, prefix, text);
    const cap = (suffix, max) => {
        const key = prefix + suffix;
        if (typeof table[key] !== 'string') return;
        const n = count(table[key]);
        if (n > max) errors.push(`words: ${key} has ${n} words (max ${max})`);
    };
    for (const id of keys(pack.places)) {
        cap(`place.${id}.desc`, PLACE_WORDS);
        for (const variant of list(obj(pack.places[id]).variants)) {
            if (variant.text === true) cap(`place.${id}.variant.${variant.id}`, PLACE_WORDS);
        }
    }
    for (const id of keys(pack.beats)) {
        for (let n = 1; n <= Number(obj(pack.beats[id]).lines || 0); n += 1) cap(`beat.${id}.${n}`, BEAT_WORDS);
    }
    for (const id of list(pack.story.endings)) {
        for (let n = 1; n <= ENDING_LINES_MAX; n += 1) {
            const key = `${prefix}ending.${id}.${n}`;
            if (typeof table[key] !== 'string') break;
            const words = count(table[key]);
            if (words > ENDING_WORDS) errors.push(`words: ${key} has ${words} words (max ${ENDING_WORDS})`);
        }
    }
    for (const id of keys(pack.windows)) {
        const win = obj(pack.windows[id]);
        const max = Number(win.maxWords || 140);
        for (const fallback of list(win.fallbacks)) {
            let total = 0;
            for (let n = 1; n <= Number(fallback.lines || 0); n += 1) {
                const text = table[`${prefix}window.${id}.${fallback.id}.${n}`];
                if (typeof text === 'string') total += count(text);
            }
            if (total > max) errors.push(`words: window ${id} fallback ${fallback.id} has ${total} words (max ${max})`);
        }
    }
}

function bundleProblems(effects, where) {
    if (!Array.isArray(effects)) return [`${where} is not a list of effects`];
    const out = [];
    for (const effect of effects) {
        const kind = Object.keys(obj(effect))[0] || 'none';
        if (!BUNDLE_EFFECTS.includes(kind)) {
            out.push(`${where} has forbidden effect ${kind}`);
            continue;
        }
        if (kind !== 'add') continue;
        const amounts = obj(effect.add);
        for (const meter of Object.keys(amounts)) {
            const n = amounts[meter];
            if (typeof n !== 'number' || n < -2 || n > 2) out.push(`${where} adds ${n} to ${meter} (allowed -2 to 2)`);
        }
    }
    return out;
}

function checkWindows(pack, found, errors) {
    const story = pack.story;
    const items = itemIds(story);
    const known = {
        meter: (id) => has(story.meters, id),
        flag: (id) => found.flags.has(id),
        slot: (id) => has(story.slots, id),
        set: (id) => has(story.sets, id),
        record: (id) => has(story.records, id),
        item: (id) => items.has(id),
    };
    for (const id of keys(pack.windows)) {
        const win = obj(pack.windows[id]);
        const bundles = obj(win.bundles);
        for (const bundle of Object.keys(bundles)) {
            errors.push(...bundleProblems(bundles[bundle], `windows.json: window ${id} bundle ${bundle}`));
        }
        for (const fallback of list(win.fallbacks)) {
            for (const option of list(fallback.options)) {
                if (option.bundle != null && !has(bundles, option.bundle)) {
                    errors.push(`windows.json: window ${id} fallback ${fallback.id} option ${option.id} names missing bundle ${option.bundle}`);
                }
            }
        }
        for (const read of list(win.reads)) {
            // The cache key hashes the values read, so a value the trigger itself changes makes every prefetch miss.
            if (win.trigger === 'enter' && read === 'place') {
                errors.push(`windows.json: window ${id} reads place: an enter window must not read what its trigger changes`);
            }
            if (win.trigger === 'phase' && read === 'phase') {
                errors.push(`windows.json: window ${id} reads phase: a phase window must not read what its trigger changes`);
            }
            if (READ_WORDS.includes(read)) continue;
            const match = /^(meter|flag|slot|set|record|item):(.+)$/.exec(String(read));
            if (!match) errors.push(`windows.json: window ${id} reads ${read}: unknown prefix`);
            else if (!known[match[1]](match[2])) errors.push(`windows.json: window ${id} reads ${read}: no such ${match[1]}`);
        }
    }
}

// A beat whose choices are all unpayable or conditional is skipped by the engine; that decision is an authoring mistake.
function checkChoices(pack, errors) {
    for (const id of keys(pack.beats)) {
        const choices = list(obj(pack.beats[id]).choices);
        if (choices.length === 0) continue;
        if (!choices.some((choice) => !obj(choice).when && !obj(choice).cost)) {
            errors.push(`beats.json: beat ${id} has no choice without when and cost (the decision could be skipped)`);
        }
    }
}

function checkAi(pack, errors) {
    const ai = obj(pack.ai);
    const personas = obj(ai.persons);
    const briefs = obj(ai.windows);
    for (const id of keys(pack.people)) {
        const persona = obj(pack.people[id]).ai;
        if (persona == null) continue;
        if (!has(personas, persona) || !filled(obj(personas[persona]).persona)) {
            errors.push(`ai.json: person ${id} uses persona ${persona}, which has no persona text in ai.persons`);
        }
    }
    for (const id of keys(pack.windows)) {
        if (!has(briefs, id)) {
            errors.push(`ai.json: window ${id} missing in ai.windows`);
            continue;
        }
        const brief = obj(briefs[id]);
        if (!filled(brief.purpose) || !filled(brief.brief)) {
            errors.push(`ai.json: window ${id} needs a non-empty purpose and brief`);
        }
    }
    for (const id of Object.keys(personas)) {
        const talkBundles = obj(obj(personas[id]).talkBundles);
        for (const bundle of Object.keys(talkBundles)) {
            errors.push(...bundleProblems(talkBundles[bundle], `ai.json: persona ${id} talk bundle ${bundle}`));
        }
    }
}

function checkReach(pack, found, errors) {
    const start = obj(pack.story.start);
    const reached = new Set();
    const queue = [];
    const visit = (id) => {
        if (typeof id !== 'string' || reached.has(id)) return;
        reached.add(id);
        queue.push(id);
    };
    visit(start.place);
    for (const id of found.move) visit(id);
    while (queue.length > 0) {
        const place = obj(pack.places[queue.shift()]);
        for (const exits of [place.exits, ...list(place.variants).map((variant) => obj(variant).exits)]) {
            const map = obj(exits);
            for (const dir of Object.keys(map)) if (map[dir] && map[dir].to) visit(map[dir].to);
        }
    }
    for (const id of keys(pack.places)) {
        if (!reached.has(id)) {
            errors.push(`places.json: place ${id} is unreachable (no path of exits from the start or from a move effect leads there)`);
        }
    }
    const queued = new Set(found.beat);
    if (start.beat) queued.add(start.beat);
    for (const id of keys(pack.beats)) {
        if (!queued.has(id)) errors.push(`beats.json: beat ${id} is never queued (no beat effect and not the start beat)`);
    }
    for (const id of list(pack.story.endings)) {
        if (!found.ending.has(id)) errors.push(`story.json: ending ${id} is never set by an ending effect`);
    }
}

function checkArt(pack, artFiles, errors, warnings) {
    if (!Array.isArray(artFiles)) {
        warnings.push('art folder missing, image checks skipped');
        return;
    }
    const have = new Set(artFiles);
    const need = (image, where) => {
        if (filled(image) && !have.has(`${image}.webp`)) errors.push(`art: image ${image}.webp missing (${where})`);
    };
    for (const id of keys(pack.places)) {
        const place = obj(pack.places[id]);
        need(place.image, `places.json place ${id}`);
        for (const variant of list(place.variants)) need(variant.image, `places.json place ${id} variant ${variant.id}`);
    }
    for (const id of keys(pack.beats)) need(obj(obj(pack.beats[id]).scene).image, `beats.json beat ${id}`);
    for (const id of keys(pack.windows)) {
        for (const image of list(obj(pack.windows[id]).images)) need(image, `windows.json window ${id}`);
    }
}

function checkProse(table, warnings) {
    for (const [key, text] of Object.entries(table)) {
        if (typeof text !== 'string') continue;
        const lower = text.toLowerCase();
        for (const phrase of STOCK_PHRASES_DE) {
            if (lower.includes(phrase)) warnings.push(`prose: ${key} contains stock phrase "${phrase}"`);
        }
    }
}

export function lintFiles(files, table, options = {}) {
    const SG = core();
    const locale = options.locale || 'de';
    const errors = [];
    const warnings = [];
    const schema = Array.from(SG.packSchema.check(plain(files)) || [], String);
    if (schema.length) return { errors: schema.map((msg) => `schema: ${msg}`), warnings };
    let pack;
    try {
        pack = SG.pack.build(plain(files));
    } catch (err) {
        return { errors: [`pack: ${err && err.message ? err.message : String(err)}`], warnings };
    }
    const flat = obj(table);
    const prefix = `saga.${pack.story.id}.`;
    const found = scanPack(pack);
    checkText(SG, pack, flat, prefix, found, errors, warnings);
    checkMarkers(pack, flat, errors);
    checkWords(SG, pack, flat, prefix, errors);
    checkWindows(pack, found, errors);
    checkChoices(pack, errors);
    checkAi(pack, errors);
    checkReach(pack, found, errors);
    errors.push(...Array.from(SG.scene.check(pack) || [], String));
    checkArt(pack, Array.isArray(options.artFiles) ? options.artFiles : null, errors, warnings);
    if (locale === 'de') checkProse(flat, warnings);
    return { errors, warnings };
}

export function lintStory(storyId, { locale = 'de', root = ROOT_DIR } = {}) {
    if (!ID_RE.test(String(storyId))) return { errors: [`story: invalid story id ${storyId}`], warnings: [] };
    let files;
    try {
        files = readStoryFiles(storyId, root);
    } catch (err) {
        return { errors: [`story: ${err.message}`], warnings: [] };
    }
    const tableFile = path.join(root, 'ui', '3d', 'aura-saga', 'v1', storyId, 'text', `${locale}.json`);
    const tablePath = path.relative(root, tableFile).split(path.sep).join('/');
    let table;
    try {
        table = readStoryTable(storyId, locale, root);
    } catch (err) {
        return { errors: [`table: ${tablePath}: ${err && err.message ? err.message : String(err)}`], warnings: [] };
    }
    if (!table || typeof table !== 'object' || Array.isArray(table)) {
        return { errors: [`table: ${tablePath} is not an object`], warnings: [] };
    }
    const artDir = path.join(packDir(storyId, root), 'art');
    const artFiles = fs.existsSync(artDir) ? fs.readdirSync(artDir) : null;
    const result = lintFiles(files, table, { locale, artFiles });
    for (const item of checkAssets(root, storyId)) {
        (item.level === 'error' ? result.errors : result.warnings).push(`assets: ${item.where}: ${item.text}`);
    }
    return result;
}

function parseArgs(argv) {
    const args = { story: null, locale: 'de', root: ROOT_DIR };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--locale') {
            args.locale = optionValue(argv, i, arg);
            i += 1;
        } else if (arg === '--root') {
            args.root = path.resolve(optionValue(argv, i, arg));
            i += 1;
        }
        else if (!arg.startsWith('--') && args.story === null) args.story = arg;
        else throw new Error(`unknown argument ${arg}`);
    }
    if (!args.story || !args.locale) {
        throw new Error('usage: node scripts/aura-saga-lint.mjs <story> [--locale <code>] [--root <dir>]');
    }
    return args;
}

function main() {
    let args;
    try {
        args = parseArgs(process.argv.slice(2));
    } catch (err) {
        console.error(err.message);
        process.exitCode = 1;
        return;
    }
    const result = lintStory(args.story, { locale: args.locale, root: args.root });
    for (const msg of result.errors) console.log(`ERROR ${msg}`);
    for (const msg of result.warnings) console.log(`WARN ${msg}`);
    console.log(`lint ${args.story}: ${result.errors.length} errors, ${result.warnings.length} warnings`);
    process.exitCode = result.errors.length ? 1 : 0;
}

if (isEntry(import.meta.url)) main();

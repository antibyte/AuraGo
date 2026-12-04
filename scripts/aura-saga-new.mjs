// AuraSaga story scaffold: writes a minimal valid pack, its German source text and the compiled de table.
// Usage: node scripts/aura-saga-new.mjs <id> [--root <dir>] [--title <text>]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './aura-saga-test-kit.mjs';
import { compileStory } from './aura-saga-text.mjs';
import { ID_RE, PACK_FILES, isEntry } from './aura-saga-lint.mjs';

const DEFAULT_TITLE = 'Neue Geschichte';
const rel = (root, file) => path.relative(root, file).split(path.sep).join('/');

function packFiles(id) {
    return {
        story: {
            v: 1, id, sourceLocale: 'de',
            start: { place: 'start', beat: 'anfang' },
            meters: { zeit: { min: 0, max: 3, start: 3, hud: 'counter' } },
            sets: {}, slots: {}, items: [], records: {},
            chapters: [{ id: 'tag', phases: ['morgen'] }],
            verbs: { warten: { target: 'none' } },
            endings: ['angekommen', 'zu_spaet'],
            grades: {}, music: {}, synth: 'calm',
        },
        places: {
            start: { image: 'start', exits: { n: { to: 'ziel' } }, things: ['bank'] },
            ziel: { image: 'ziel', exits: { s: { to: 'start' } } },
        },
        things: {
            bank: { verbs: { look: [{ say: 'default' }] } },
            // Verb entry: the cases of the story verb `warten` (target none); never listed in a place.
            warten: { verbs: { warten: [{ cost: { zeit: 1 }, say: 'default' }] } },
        },
        people: {},
        dialogue: {},
        beats: { anfang: { lines: 2 } },
        rules: [
            { id: 'ankunft', when: { at: 'ziel' }, do: [{ ending: 'angekommen' }] },
            { id: 'zeit_um', when: { meter: 'zeit', lte: 0 }, do: [{ ending: 'zu_spaet' }] },
        ],
        windows: {},
        ai: { tone: 'Quiet and concrete; second person, present tense.', world: [], persons: {}, windows: {}, secrets: [] },
    };
}

function storyText(id, title) {
    const blocks = [
        ['title', title],
        ['place.start.name', 'Wegkreuz'],
        ['place.start.desc', 'Ein Wegstein steht schief im Gras, die Schrift darauf ist vom Regen glattgewaschen. '
            + 'Nach Norden steigt ein Pfad zwischen zwei Erlen den Hang hinauf. Neben dem Stein wartet eine Bank aus grauem Holz.'],
        ['place.ziel.name', 'Hütte am Hang'],
        ['place.ziel.desc', 'Oben am Pfad steht eine Hütte mit offener Tür. Auf dem Tisch dampft ein Becher, '
            + 'als hätte jemand gewusst, dass du kommst.'],
        ['thing.bank.name', 'Bank'],
        ['thing.bank.alias', 'Holzbank|Sitzbank'],
        ['thing.bank.look.default', 'Das Holz ist grau und rissig. In die Lehne hat jemand Kerben geschnitten, '
            + 'eine für jeden Tag, den er hier gesessen hat.'],
        ['thing.warten.warten.default', 'Du setzt dich und siehst den Wolken nach. Die Schatten der Erlen wandern ein Stück weiter.'],
        ['verb.warten.name', 'warten'],
        ['verb.warten.alias', 'warte|abwarten|ausruhen'],
        ['meter.zeit.name', 'Zeit'],
        ['beat.anfang.1', 'Der Brief in deiner Jackentasche nennt nur einen Ort: die Hütte am Hang, noch vor Abend.'],
        ['beat.anfang.2', 'Die Sonne steht schon tief über den Erlen.'],
        ['ending.angekommen.title', 'Angekommen'],
        ['ending.angekommen.1', 'Du stellst den Brief neben den Becher. Draußen färbt sich der Himmel, und du bist rechtzeitig da.'],
        ['ending.zu_spaet.title', 'Zu spät'],
        ['ending.zu_spaet.1', 'Als du dich endlich aufmachst, ist es dunkel. Die Hütte am Hang bleibt ein Licht in der Ferne, '
            + 'das ausgeht, bevor du es erreichst.'],
    ];
    const head = `<!-- AuraSaga source text of story ${id} (de). One block per key; the heading is the key without "saga.${id}.". -->`;
    return [head, ''].concat(blocks.map(([key, text]) => `### ${key}\n${text}\n`)).join('\n');
}

export function scaffoldStory(id, { root = ROOT_DIR, title = DEFAULT_TITLE } = {}) {
    const storyId = String(id == null ? '' : id);
    if (!ID_RE.test(storyId)) {
        throw new Error(`invalid story id "${storyId}": a-z, 0-9 and _, starting with a letter, at most 40 characters`);
    }
    const rootDir = path.resolve(root);
    const packDir = path.join(rootDir, 'ui', '3d', 'aura-saga', 'v1', storyId);
    const sourceDir = path.join(rootDir, 'assets', 'aura-saga', 'stories', storyId);
    for (const dir of [packDir, sourceDir]) {
        if (fs.existsSync(dir)) throw new Error(`story ${storyId} already exists: ${rel(rootDir, dir)}`);
    }
    const cleanTitle = String(title == null ? '' : title).replace(/\s+/g, ' ').trim() || DEFAULT_TITLE;
    const files = packFiles(storyId);
    fs.mkdirSync(packDir, { recursive: true });
    for (const name of PACK_FILES) {
        fs.writeFileSync(path.join(packDir, `${name}.json`), `${JSON.stringify(files[name], null, 2)}\n`);
    }
    const textDir = path.join(sourceDir, 'text', 'de');
    fs.mkdirSync(textDir, { recursive: true });
    const textFile = path.join(textDir, 'story.md');
    fs.writeFileSync(textFile, storyText(storyId, cleanTitle));
    const compiled = compileStory(storyId, 'de', rootDir);
    const compileErrors = Array.from((compiled && compiled.errors) || []);
    if (compileErrors.length) throw new Error(`text compile failed: ${compileErrors.join('; ')}`);
    const tableFile = path.join(rootDir, 'ui', 'lang', 'aura-saga', storyId, 'de.json');
    if (!fs.existsSync(tableFile)) {
        fs.mkdirSync(path.dirname(tableFile), { recursive: true });
        fs.writeFileSync(tableFile, `${JSON.stringify(compiled.table, null, 2)}\n`);
    }
    return { id: storyId, packDir, textFile, tableFile };
}

function parseArgs(argv) {
    const args = { id: null, root: ROOT_DIR, title: DEFAULT_TITLE };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--root') args.root = path.resolve(String(argv[++i] || '.'));
        else if (arg === '--title') args.title = String(argv[++i] || '');
        else if (!arg.startsWith('--') && args.id === null) args.id = arg;
        else throw new Error(`unknown argument ${arg}`);
    }
    if (!args.id) throw new Error('usage: node scripts/aura-saga-new.mjs <id> [--root <dir>] [--title <text>]');
    return args;
}

function main() {
    let args;
    let created;
    try {
        args = parseArgs(process.argv.slice(2));
        created = scaffoldStory(args.id, { root: args.root, title: args.title });
    } catch (err) {
        console.error(`error: ${err.message}`);
        process.exitCode = 1;
        return;
    }
    const rootFlag = path.resolve(args.root) === path.resolve(ROOT_DIR) ? '' : ` --root "${args.root}"`;
    console.log(`created story ${created.id}`);
    console.log(`  pack:  ${rel(args.root, created.packDir)}`);
    console.log(`  text:  ${rel(args.root, created.textFile)}`);
    console.log(`  table: ${rel(args.root, created.tableFile)}`);
    console.log('next:');
    console.log(`  node scripts/aura-saga-text.mjs ${created.id}${rootFlag}   (after editing the text)`);
    console.log(`  node scripts/aura-saga-lint.mjs ${created.id}${rootFlag}`);
    console.log(`  node scripts/aura-saga-sim.mjs ${created.id}${rootFlag}`);
}

if (isEntry(import.meta.url)) main();

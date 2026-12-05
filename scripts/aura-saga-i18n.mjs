// AuraSaga i18n generator: merges assets/aura-saga/i18n/<locale>.json (saga.ui.*) with
// assets/aura-saga/lexicon/<locale>.json (saga.lex.*) into ui/lang/aura-saga/<locale>.json.
// Usage: node scripts/aura-saga-i18n.mjs [--check] [--root <dir>]
// Until all 16 locales have both sources nothing is written; a run only reports how many are present, and
// --check fails when a generated locale file already exists.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LOCALES = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
export const MASTER = 'en';
export const MAX_BYTES = 65536;
export const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out'];
const LEX_KEYS = ['mode', 'verb.look', 'verb.take', 'verb.use', 'verb.talk', 'verb.give', 'go']
    .concat(DIRS.map((d) => 'dir.' + d), ['look_around', 'leave', 'stop', 'suffix'])
    .map((k) => 'saga.lex.' + k);
const BAD_CHARS = /[\p{Cc}�]/u;

const uiPath = (root, locale) => path.join(root, 'assets', 'aura-saga', 'i18n', locale + '.json');
const lexPath = (root, locale) => path.join(root, 'assets', 'aura-saga', 'lexicon', locale + '.json');
export const outDir = (root) => path.join(root, 'ui', 'lang', 'aura-saga');
export const outPath = (root, locale) => path.join(outDir(root), locale + '.json');

function readFlat(file, errors) {
    let value;
    try {
        const raw = fs.readFileSync(file, 'utf8');
        value = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
    } catch (err) {
        errors.push(file + ': cannot read (' + err.message + ')');
        return null;
    }
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        errors.push(file + ': must be a flat object');
        return null;
    }
    return value;
}

export function placeholders(text) {
    const out = new Set();
    for (const m of String(text).matchAll(/\{([a-z0-9_]+)\}/g)) out.add(m[1]);
    return [...out].sort().join(',');
}

export function isPresent(root, locale) {
    return fs.existsSync(uiPath(root, locale)) && fs.existsSync(lexPath(root, locale));
}

export function presentLocales(root = DEFAULT_ROOT) {
    return LOCALES.filter((l) => isPresent(root, l));
}

// Reads both sources of one locale: the raw tables and the read errors.
export function readSources(root, locale) {
    const errors = [];
    const ui = readFlat(uiPath(root, locale), errors);
    const lex = readFlat(lexPath(root, locale), errors);
    return { ui, lex, errors };
}

function checkValues(table, prefix, label, errors) {
    for (const [key, value] of Object.entries(table)) {
        if (!key.startsWith(prefix)) errors.push(`${label}: key ${key} does not start with ${prefix}`);
        if (typeof value !== 'string' || value === '') errors.push(`${label}: ${key} is empty or not a string`);
        else if (BAD_CHARS.test(value)) errors.push(`${label}: ${key} holds a control character or U+FFFD`);
    }
}

// Errors of one locale against the English master (null: no comparison) and the merged table with sorted keys.
export function checkLocale(root, locale, master) {
    const { ui, lex, errors } = readSources(root, locale);
    if (!ui || !lex) return { table: null, errors };
    checkValues(ui, 'saga.ui.', `i18n/${locale}`, errors);
    checkValues(lex, 'saga.lex.', `lexicon/${locale}`, errors);
    if (master && locale !== MASTER) {
        for (const key of Object.keys(master)) {
            if (!(key in ui)) errors.push(`i18n/${locale}: missing key ${key}`);
            else if (placeholders(ui[key]) !== placeholders(master[key])) {
                errors.push(`i18n/${locale}: ${key} has placeholders {${placeholders(ui[key])}}, en has {${placeholders(master[key])}}`);
            }
        }
        for (const key of Object.keys(ui)) if (!(key in master)) errors.push(`i18n/${locale}: extra key ${key}`);
    }
    for (const key of LEX_KEYS) if (!(key in lex)) errors.push(`lexicon/${locale}: missing key ${key}`);
    if (lex['saga.lex.mode'] !== 'space' && lex['saga.lex.mode'] !== 'nospace') {
        errors.push(`lexicon/${locale}: saga.lex.mode must be space or nospace`);
    }
    const merged = Object.assign({}, lex, ui);
    const table = {};
    for (const key of Object.keys(merged).sort()) table[key] = merged[key];
    return { table, errors };
}

export function render(table) {
    return JSON.stringify(table, null, 2) + '\n';
}

// The merged table of one locale straight from the sources (no written files needed).
export function mergedTable(root, locale) {
    const { table, errors } = checkLocale(root, locale, null);
    if (!table) throw new Error(errors.join('\n'));
    return table;
}

export function mergedText(root, locale) {
    return render(mergedTable(root, locale));
}

// Generated text of every present locale, with all errors found.
export function generate(root = DEFAULT_ROOT) {
    const present = presentLocales(root);
    const errors = [];
    const files = {};
    const master = present.includes(MASTER) ? readSources(root, MASTER).ui : null;
    if (!master) errors.push(`i18n/${MASTER}: the key master is missing`);
    for (const locale of present) {
        const res = checkLocale(root, locale, master);
        errors.push(...res.errors);
        if (!res.table) continue;
        const text = render(res.table);
        if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) errors.push(`${locale}: generated file is over ${MAX_BYTES} bytes`);
        files[locale] = text;
    }
    return { present, files, errors, complete: present.length === LOCALES.length };
}

function run(argv) {
    let root = DEFAULT_ROOT;
    let check = false;
    for (let i = 0; i < argv.length; i += 1) {
        if (argv[i] === '--check') check = true;
        else if (argv[i] === '--root' && argv[i + 1]) root = path.resolve(argv[++i]);
        else {
            console.error('aura-saga-i18n: unknown argument ' + argv[i]);
            return 2;
        }
    }
    const res = generate(root);
    const problems = res.errors.slice();
    console.log(`aura-saga-i18n: ${res.present.length} of ${LOCALES.length} locales present`);
    if (!res.complete) {
        if (check) {
            for (const locale of LOCALES) {
                if (fs.existsSync(outPath(root, locale))) {
                    problems.push(`ui/lang/aura-saga/${locale}.json exists but only ${res.present.length} of ${LOCALES.length} locales have sources`);
                }
            }
        }
    } else if (check) {
        for (const locale of LOCALES) {
            const file = outPath(root, locale);
            if (!fs.existsSync(file)) problems.push(`ui/lang/aura-saga/${locale}.json is missing`);
            else if (res.files[locale] !== undefined && fs.readFileSync(file, 'utf8') !== res.files[locale]) {
                problems.push(`ui/lang/aura-saga/${locale}.json differs from the generator output`);
            }
        }
    } else if (!problems.length) {
        fs.mkdirSync(outDir(root), { recursive: true });
        for (const locale of LOCALES) fs.writeFileSync(outPath(root, locale), res.files[locale]);
        console.log(`aura-saga-i18n: wrote ${LOCALES.length} files`);
    }
    for (const p of problems) console.error('aura-saga-i18n: ' + p);
    return problems.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = run(process.argv.slice(2));
}

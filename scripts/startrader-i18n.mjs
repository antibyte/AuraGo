#!/usr/bin/env node
// StarTrader i18n tool: merges assets/startrader/i18n/<locale>/<wp>.json into ui/lang/startrader/<locale>.json.
//
//   node scripts/startrader-i18n.mjs                         write the 16 locale files, exit 1 on any problem
//   node scripts/startrader-i18n.mjs --check                 no writes; compare bytes and validate, exit 1 on drift or problem
//   node scripts/startrader-i18n.mjs --report                per-locale table: keys, missing, extra, placeholder mismatches
//   node scripts/startrader-i18n.mjs --root=<dir>            use <dir> instead of the worktree (tests, scratch runs)
//
// Missing keys are never filled with English (contract rule 4). build(root, { fill: true }) exists only for the in-memory
// fallback of the development server (scripts/startrader-dev-server.mjs); the command line never writes filled files.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LOCALES = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
// Merge order (Part X3 "Texts: fragments and key areas"): one fragment file per work package.
export const FRAGMENTS = ['a', 'b', 'c', 'd', 'e', 'f1', 'f2', 'g1', 'g2', 'h', 'i', 'j', 'k1', 'k2', 'l', 'm', 'n1', 'n2', 's1', 's2', 's3', 's4', 's5', 's6'];
export const KEY_RE = /^startrader(\.[A-Za-z0-9_]+){2,}$/;
export const MAX_BYTES = 640 * 1024;
const PLACEHOLDER_RE = /\{(\w+)\}/g;
const MAX_LISTED = 12;

const HERE = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
    const opts = { mode: 'write', root: path.resolve(HERE, '..') };
    for (const arg of argv) {
        if (arg === '--check') opts.mode = 'check';
        else if (arg === '--report') opts.mode = 'report';
        else if (arg.startsWith('--root=')) opts.root = path.resolve(arg.slice(7));
        else throw new Error('unknown argument: ' + arg);
    }
    return opts;
}

function placeholders(text) {
    return Array.from(new Set(Array.from(String(text).matchAll(PLACEHOLDER_RE), (m) => m[1]))).sort();
}

function sameSet(a, b) {
    return a.length === b.length && a.every((v, i) => v === b[i]);
}

// Reads one fragment. Returns { entries: [[key, value]], problems: string[] }.
function readFragment(file, label) {
    const problems = [];
    let text;
    try {
        text = fs.readFileSync(file, 'utf8');
    } catch (err) {
        return { entries: [], problems: [label + ': cannot read (' + err.message + ')'] };
    }
    if (text.charCodeAt(0) === 0xfeff) problems.push(label + ': file starts with a byte order mark');
    let data;
    try {
        data = JSON.parse(text.replace(/^﻿/, ''));
    } catch (err) {
        return { entries: [], problems: problems.concat(label + ': invalid JSON (' + err.message + ')') };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return { entries: [], problems: problems.concat(label + ': must be a flat object') };
    }
    const seen = new Set();
    for (const line of text.split('\n')) {
        const m = /^\s*"((?:[^"\\]|\\.)*)"\s*:/.exec(line);
        if (!m) continue;
        let key;
        try { key = JSON.parse('"' + m[1] + '"'); } catch { continue; }
        if (seen.has(key)) problems.push(label + ': key "' + key + '" appears twice in the file');
        seen.add(key);
    }
    const entries = [];
    for (const key of Object.keys(data)) {
        if (typeof data[key] !== 'string') {
            problems.push(label + ': value of "' + key + '" is not a string');
            continue;
        }
        entries.push([key, data[key]]);
    }
    return { entries, problems };
}

// Collects every fragment of one locale in merge order. Unknown files in the folder are reported.
function readLocale(root, locale) {
    const dir = path.join(root, 'assets', 'startrader', 'i18n', locale);
    const result = { entries: [], problems: [], owners: new Map() };
    if (!fs.existsSync(dir)) return result;
    const names = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
    for (const name of names) {
        if (!FRAGMENTS.includes(name.slice(0, -5))) {
            result.problems.push(locale + '/' + name + ': unknown fragment name (expected one of ' + FRAGMENTS.join(', ') + ')');
        }
    }
    for (const wp of FRAGMENTS) {
        const name = wp + '.json';
        if (!names.includes(name)) continue;
        const label = locale + '/' + name;
        const frag = readFragment(path.join(dir, name), label);
        result.problems.push(...frag.problems);
        for (const [key, value] of frag.entries) {
            if (result.owners.has(key)) {
                result.problems.push(label + ': key "' + key + '" is already defined in ' + result.owners.get(key));
                continue;
            }
            result.owners.set(key, label);
            result.entries.push([key, value]);
        }
    }
    return result;
}

function serialise(obj) {
    return JSON.stringify(obj, null, 2) + '\n';
}

// Builds every locale. Returns { files: Map(locale -> text), errors: Map(locale -> string[]), stats: Map(locale -> {...}) }.
export function build(root, { fill = false } = {}) {
    const errors = new Map();
    const stats = new Map();
    const files = new Map();
    const addError = (locale, msg) => {
        if (!errors.has(locale)) errors.set(locale, []);
        errors.get(locale).push(msg);
    };

    const en = readLocale(root, 'en');
    en.problems.forEach((p) => addError('en', p));
    const enOrder = en.entries.map((e) => e[0]);
    const enMap = new Map(en.entries);
    const lower = new Map();
    for (const key of enOrder) {
        if (!KEY_RE.test(key)) addError('en', key + ': key does not match ' + KEY_RE);
        const low = key.toLowerCase();
        if (lower.has(low)) addError('en', key + ': differs only in case from ' + lower.get(low));
        else lower.set(low, key);
        const value = enMap.get(key);
        if (value === '') addError('en', key + ': empty value');
        if (value.includes('�')) addError('en', key + ': value contains U+FFFD');
    }

    for (const locale of LOCALES) {
        const data = locale === 'en' ? en : readLocale(root, locale);
        if (locale !== 'en') data.problems.forEach((p) => addError(locale, p));
        const own = locale === 'en' ? enMap : new Map(data.entries);
        const out = {};
        const st = { keys: 0, missing: 0, extra: 0, placeholder: 0, filled: 0 };
        for (const key of enOrder) {
            const enValue = enMap.get(key);
            if (!own.has(key)) {
                st.missing++;
                if (fill) {
                    out[key] = enValue;
                    st.filled++;
                } else {
                    addError(locale, key + ': missing');
                }
                continue;
            }
            const value = own.get(key);
            if (locale !== 'en') {
                if (value === '') addError(locale, key + ': empty value');
                if (value.includes('�')) addError(locale, key + ': value contains U+FFFD');
                if (value.includes('\n') && !enValue.includes('\n')) addError(locale, key + ': line break that the English value does not have');
                if (!sameSet(placeholders(value), placeholders(enValue))) {
                    st.placeholder++;
                    addError(locale, key + ': placeholders {' + placeholders(value).join(', ') + '} differ from English {' + placeholders(enValue).join(', ') + '}');
                }
            }
            out[key] = value;
        }
        for (const key of own.keys()) {
            if (!enMap.has(key)) {
                st.extra++;
                addError(locale, key + ': extra key that is not in en (dropped)');
            }
        }
        st.keys = Object.keys(out).length;
        const text = serialise(out);
        const bytes = Buffer.byteLength(text, 'utf8');
        if (bytes > MAX_BYTES) addError(locale, 'output is ' + bytes + ' bytes, more than the ' + MAX_BYTES + ' byte limit');
        files.set(locale, text);
        stats.set(locale, st);
    }
    return { files, errors, stats };
}

function printErrors(errors) {
    let total = 0;
    for (const locale of LOCALES) {
        const list = errors.get(locale);
        if (!list || !list.length) continue;
        total += list.length;
        console.error('[' + locale + '] ' + list.length + ' problem' + (list.length === 1 ? '' : 's'));
        list.slice(0, MAX_LISTED).forEach((msg) => console.error('  ' + msg));
        if (list.length > MAX_LISTED) console.error('  ... and ' + (list.length - MAX_LISTED) + ' more');
    }
    return total;
}

function printReport(stats) {
    const pad = (v, n) => String(v).padStart(n);
    console.log('locale   keys missing  extra placeholders');
    for (const locale of LOCALES) {
        const s = stats.get(locale);
        console.log(locale.padEnd(6) + pad(s.keys, 7) + pad(s.missing, 8) + pad(s.extra, 7) + pad(s.placeholder, 13));
    }
}

export function main(argv) {
    const opts = parseArgs(argv);
    const { files, errors, stats } = build(opts.root);
    const outDir = path.join(opts.root, 'ui', 'lang', 'startrader');
    if (opts.mode === 'report') {
        printReport(stats);
        printErrors(errors);
        return errors.size ? 1 : 0;
    }
    let drift = 0;
    if (opts.mode === 'check') {
        for (const locale of LOCALES) {
            const file = path.join(outDir, locale + '.json');
            let current = null;
            try { current = fs.readFileSync(file); } catch { current = null; }
            if (current === null || !current.equals(Buffer.from(files.get(locale), 'utf8'))) {
                drift++;
                console.error('stale ui/lang/startrader/' + locale + '.json');
            }
        }
    } else {
        fs.mkdirSync(outDir, { recursive: true });
        for (const locale of LOCALES) {
            fs.writeFileSync(path.join(outDir, locale + '.json'), files.get(locale), 'utf8');
        }
        const enStats = stats.get('en');
        console.log('wrote ' + LOCALES.length + ' files to ui/lang/startrader (' + enStats.keys + ' keys in en' + ')');
    }
    const problems = printErrors(errors);
    if (problems || drift) {
        console.error((problems ? problems + ' problem(s)' : '') + (problems && drift ? ', ' : '') + (drift ? drift + ' stale file(s)' : ''));
        return 1;
    }
    if (opts.mode === 'check') console.log('ok ' + stats.get('en').keys + ' keys in ' + LOCALES.length + ' locales');
    return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        process.exitCode = main(process.argv.slice(2));
    } catch (err) {
        console.error(err.message);
        process.exitCode = 1;
    }
}

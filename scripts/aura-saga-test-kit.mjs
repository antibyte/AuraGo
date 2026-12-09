// AuraSaga test kit: loads all modules into a guarded vm sandbox and offers the shared test helpers and scans.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const APP_DIR = 'ui/js/desktop/apps/aura-saga';

const PACK_FILES = ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows', 'ai'];

function readText(absPath) {
    const text = fs.readFileSync(absPath, 'utf8');
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function readJson(relPath) {
    const file = path.join(ROOT_DIR, relPath);
    try {
        return JSON.parse(readText(file));
    } catch (err) {
        throw new Error('aura-saga-test-kit: cannot read ' + relPath + ': ' + err.message);
    }
}

const MANIFEST_ROWS = readJson('assets/aura-saga/modules.json').modules.map((m) => ({ name: m.file.replace(/[.]js$/, ''), kind: m.kind }));
export const MODULES = MANIFEST_ROWS.map((m) => m.name);
export const CORE_MODULES = MANIFEST_ROWS.filter((m) => m.kind === 'core').map((m) => m.name);
export const DOM_MODULES = MANIFEST_ROWS.filter((m) => m.kind === 'dom').map((m) => m.name);

const BOOTSTRAP = `(function (g) {
    const SafeMath = Object.create(Math);
    Object.defineProperty(SafeMath, 'random', { value() { throw new Error('Math.random in core'); } });
    g.Math = SafeMath;
    const Native = Date;
    class SafeDate extends Native {
        constructor(...args) {
            if (args.length === 0) throw new Error('Date.now in core');
            super(...args);
        }
        static now() { throw new Error('Date.now in core'); }
    }
    g.Date = SafeDate;
})(globalThis);`;

export function loadCore(need = []) {
    const sandbox = { console };
    vm.createContext(sandbox);
    vm.runInContext(BOOTSTRAP, sandbox, { filename: 'aura-saga-sandbox-bootstrap.js' });
    const loaded = [];
    for (const name of MODULES) {
        const file = path.join(ROOT_DIR, APP_DIR, name + '.js');
        if (!fs.existsSync(file)) continue;
        vm.runInContext(readText(file), sandbox, { filename: file });
        loaded.push(name);
    }
    const missing = need.filter((name) => !loaded.includes(name));
    if (missing.length) throw new Error('aura-saga-test-kit: missing module ' + missing.join(', '));
    return sandbox.AuraSaga;
}

// ---- check runner -----------------------------------------------------------------------------

const startedAt = Date.now();
let checkCount = 0;

export async function check(name, fn) {
    try {
        await fn();
    } catch (err) {
        console.log('FAIL ' + name);
        console.log(err && err.stack ? err.stack : String(err));
        process.exit(1);
    }
    checkCount += 1;
    console.log('PASS ' + name);
}

export function summary() {
    console.log('ok ' + checkCount + ' checks in ' + (Date.now() - startedAt) + ' ms');
}

// ---- static scan ------------------------------------------------------------------------------

const SCAN_RULES = [
    [/Math\.random\s*\(/, 'Math.random('],
    [/Date\.now\s*\(/, 'Date.now('],
    [/\bsetTimeout\b/, 'setTimeout'],
    [/\bsetInterval\b/, 'setInterval'],
    [/\brequestAnimationFrame\b/, 'requestAnimationFrame'],
    [/\bdocument\s*\./, 'document.'],
    [/\bwindow\s*\./, 'window.'],
    [/\blocalStorage\s*\./, 'localStorage.'],
    [/\.innerHTML\b/, '.innerHTML'],
    [/\beval\s*\(/, 'eval('],
    [/\bnew\s+Function\b/, 'new Function'],
    [/\bimport\s*\(/, 'import('],
    [/\bfetch\s*\(/, 'fetch('],
    [/https?:\/\//, 'http(s)://']
];
const LOADER_LINE = "})(typeof window !== 'undefined' ? window : globalThis);";
const HEADER = /^\/\* AuraSaga ([a-z0-9-]+): .+ DOM-free\. \*\/\s*$/;
const MAX_LINES = 700;

// `source` replaces the file text; the kit suite uses it to test the rules on inline strings.
export function scanCore(moduleName, source) {
    const rel = APP_DIR + '/' + moduleName + '.js';
    const lines = (source === undefined ? readText(path.join(ROOT_DIR, rel)) : source).split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    const out = [];
    const head = HEADER.exec(lines[0] || '');
    if (!head || head[1] !== moduleName) {
        out.push(moduleName + ':1 header must be "/* AuraSaga ' + moduleName + ': <summary>. DOM-free. */"');
    }
    lines.forEach((line, i) => {
        if (line.trim() === LOADER_LINE) return;
        for (const [re, label] of SCAN_RULES) {
            if (re.test(line)) out.push(moduleName + ':' + (i + 1) + ' forbidden ' + label);
        }
    });
    if (lines.length >= MAX_LINES) out.push(moduleName + ' has ' + lines.length + ' lines (limit ' + MAX_LINES + ')');
    return out;
}

// ---- static scan of DOM modules (contract 1.3) ------------------------------------------------

const DOM_HEADER = /^\/\* AuraSaga ([a-z0-9-]+): \S.*\. DOM\. \*\/\s*$/;
const DOM_FORBIDDEN = [
    [/\.innerHTML\b/, '.innerHTML'],
    [/outerHTML/, 'outerHTML'],
    [/insertAdjacentHTML/, 'insertAdjacentHTML'],
    [/\bdocument\s*\.\s*write\b/, 'document.write'],
    [/\beval\s*\(/, 'eval('],
    [/\bnew\s+Function\b/, 'new Function'],
    [/\bimport\s*\(/, 'import('],
    [/XMLHttpRequest/, 'XMLHttpRequest'],
    [/https?:\/\//, 'http(s)://']
];
// Seams: a construct may appear only in the listed module(s).
const DOM_SEAMS = [
    [/\bfetch\s*\(/, 'fetch(', ['net']],
    [/\bnew\s+Image\b/, 'new Image', ['net']],
    [/\blocalStorage\b/, 'localStorage', ['save']],
    [/AudioContext/, 'AudioContext', ['audio']],
    [/\bdocument\s*\./, 'document.', ['kit']],
    [/\bsetTimeout\b/, 'setTimeout', ['kit']],
    [/\bsetInterval\b/, 'setInterval', ['kit']],
    [/\brequestAnimationFrame\b/, 'requestAnimationFrame', ['kit']],
    [/\bperformance\s*\.\s*now\b/, 'performance.now', ['kit']],
    [/\bDate\.now\s*\(/, 'Date.now(', ['kit']],
    [/\bMath\.random\s*\(/, 'Math.random(', ['kit']],
    [/\bmatchMedia\b/, 'matchMedia', ['kit']],
    [/\bResizeObserver\b/, 'ResizeObserver', ['kit']],
    [/\bIntl\s*\./, 'Intl.', ['kit']]
];

// `source` replaces the file text; the kit suite uses it to test the rules on inline strings.
export function scanDom(moduleName, source) {
    const rel = APP_DIR + '/' + moduleName + '.js';
    const lines = (source === undefined ? readText(path.join(ROOT_DIR, rel)) : source).split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    const out = [];
    const head = DOM_HEADER.exec(lines[0] || '');
    if (!head || head[1] !== moduleName) {
        out.push(moduleName + ':1 header must be "/* AuraSaga ' + moduleName + ': <summary>. DOM. */"');
    }
    let last = lines.length - 1;
    while (last > 0 && lines[last].trim() === '') last -= 1;
    if ((lines[last] || '').trim() !== LOADER_LINE) out.push(moduleName + ':' + (last + 1) + ' last line must be the loader line');
    lines.forEach((line, i) => {
        if (line.trim() === LOADER_LINE) return;
        for (const [re, label] of DOM_FORBIDDEN) {
            if (re.test(line)) out.push(moduleName + ':' + (i + 1) + ' forbidden ' + label);
        }
        for (const [re, label, owners] of DOM_SEAMS) {
            if (re.test(line) && !owners.includes(moduleName)) {
                out.push(moduleName + ':' + (i + 1) + ' ' + label + ' only allowed in ' + owners.join(', '));
            }
        }
    });
    if (lines.length >= MAX_LINES) out.push(moduleName + ' has ' + lines.length + ' lines (limit ' + MAX_LINES + ')');
    return out;
}

// ---- data loaders -----------------------------------------------------------------------------

export function readPackFiles(relDir) {
    const out = {};
    for (const name of PACK_FILES) {
        const rel = relDir.replace(/[\\/]+$/, '') + '/' + name + '.json';
        if (fs.existsSync(path.join(ROOT_DIR, rel))) out[name] = readJson(rel);
    }
    return out;
}

export function readTable(relPath) {
    if (!fs.existsSync(path.join(ROOT_DIR, relPath))) throw new Error('readTable: ' + relPath + ' is missing');
    return readJson(relPath);
}

// German `lang` of the probe: the UI source table and the lexicon source merged into one flat table
// (saga.ui.* + saga.lex.*, the merge the i18n generator does), plus the probe's own table.
// Needs SG.words.lang (Part A); call it only from inside a check, never at load time.
export function probeLang(SG) {
    if (!SG || !SG.words || typeof SG.words.lang !== 'function') {
        throw new Error("probeLang: SG.words.lang is missing (words.js is written by Part A); use loadCore(['words']) and call probeLang inside a check");
    }
    const uiRel = 'assets/aura-saga/i18n/de.json';
    if (!fs.existsSync(path.join(ROOT_DIR, uiRel))) throw new Error('probeLang: ' + uiRel + ' is missing (written by Part A)');
    const ui = Object.assign({}, readJson(uiRel), readJson('assets/aura-saga/lexicon/de.json'));
    return SG.words.lang('de', ui, [readJson('ui/3d/aura-saga/v1/probe/text/de.json')]);
}

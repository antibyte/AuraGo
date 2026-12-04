// AuraSaga test kit: loads the core modules into a guarded vm sandbox and offers the shared test helpers.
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

export const MODULES = readJson('assets/aura-saga/modules.json').modules.map((m) => m.file.replace(/[.]js$/, ''));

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

export function scanCore(moduleName) {
    const rel = APP_DIR + '/' + moduleName + '.js';
    const lines = readText(path.join(ROOT_DIR, rel)).split('\n');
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
    if (!fs.existsSync(path.join(ROOT_DIR, relPath))) return {};
    return readJson(relPath);
}

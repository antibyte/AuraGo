// AuraSaga text compiler: Markdown story sources -> flat locale JSON.
// Usage: node scripts/aura-saga-text.mjs <story> [--locale <code>] [--check] [--root <dir>]
// Reads every *.md under <root>/assets/aura-saga/stories/<story>/text/<locale>/ in file-name order and writes
// <root>/ui/3d/aura-saga/v1/<story>/text/<locale>.json (at most 512 KiB): keys saga.<story>.<key>, sorted, 2-space JSON, LF, final newline.
// The default locale is the story's sourceLocale from <root>/ui/3d/aura-saga/v1/<story>/story.json.
// --check writes nothing and exits 1 when the file on disk is missing or differs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KEY_RE = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;

export const MAX_TABLE_BYTES = 524288;
const STORY_RE =/^[a-z][a-z0-9_]{0,39}$/;
const LOCALE_RE = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/;
// A Markdown ATX heading: one to six '#', then whitespace and the title, or nothing.
const HEADING_RE = /^(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const USAGE = 'usage: node scripts/aura-saga-text.mjs <story> [--locale <code>] [--check] [--root <dir>]';

function slash(p) {
    return p.split(path.sep).join('/');
}

// parseMarkdown(text, fileName) -> { entries: [{ key, text, line }], errors: [string] }
// A block starts at '### <key>' and runs to the next heading. '#' and '##' headings only structure the file.
// A comment is one whole line ('<!-- ... -->'); any other line with '<!--' or '-->' is an error, and so is a line
// starting with '#' that is not a heading. Inside a block a single line break becomes a space and one or more
// blank lines between paragraphs become one '\n'; leading and trailing blank lines are dropped.
export function parseMarkdown(text, fileName) {
    const entries = [];
    const errors = [];
    let source = String(text);
    if (source.charCodeAt(0) === 0xfeff) source = source.slice(1);
    const lines = source.split(/\r?\n/);
    let block = null; // { key, line, lines, invalid }
    let sawKey = false;
    let strayReported = false;

    const finish = () => {
        if (!block || block.invalid) {
            block = null;
            return;
        }
        const paragraphs = [];
        let current = [];
        for (const l of block.lines) {
            if (l === '') {
                if (current.length) {
                    paragraphs.push(current.join(' '));
                    current = [];
                }
            } else {
                current.push(l);
            }
        }
        if (current.length) paragraphs.push(current.join(' '));
        if (!paragraphs.length) errors.push(`${fileName}:${block.line}: empty block ${block.key}`);
        else entries.push({ key: block.key, text: paragraphs.join('\n'), line: block.line });
        block = null;
    };

    lines.forEach((raw, index) => {
        const lineNo = index + 1;
        const line = raw.trim();
        if (line.startsWith('<!--') && line.endsWith('-->')) return;
        if (line.includes('<!--') || line.includes('-->')) {
            errors.push(`${fileName}:${lineNo}: a comment must be one whole line (<!-- ... -->)`);
            return;
        }
        const heading = HEADING_RE.exec(line);
        if (!heading && line.startsWith('#')) {
            errors.push(`${fileName}:${lineNo}: a line that starts with # must be a heading ("### key")`);
            return;
        }
        if (heading) {
            finish();
            strayReported = false;
            if (heading[1].length !== 3) return;
            const key = heading[2] || '';
            sawKey = true;
            if (!KEY_RE.test(key)) {
                errors.push(`${fileName}:${lineNo}: invalid key "${key}"`);
                block = { key, line: lineNo, lines: [], invalid: true };
                return;
            }
            block = { key, line: lineNo, lines: [], invalid: false };
            return;
        }
        if (block) {
            block.lines.push(line);
            return;
        }
        if (line !== '' && !strayReported) {
            strayReported = true;
            errors.push(`${fileName}:${lineNo}: ${sawKey ? 'text outside a key block' : 'text before the first key'}`);
        }
    });
    finish();
    return { entries, errors };
}

// The exact bytes the compiler writes for a table.
export function formatTable(table) {
    const sorted = {};
    for (const key of Object.keys(table).sort()) sorted[key] = table[key];
    return JSON.stringify(sorted, null, 2) + '\n';
}

// compileStory(storyId, locale, rootDir) -> { story, locale, table, errors, outPath, root }
// locale null or empty means the story's sourceLocale. The table is sorted and prefixed with saga.<story>.
export function compileStory(storyId, locale, rootDir = ROOT_DIR) {
    const root = path.resolve(rootDir);
    const result = { story: storyId, locale: locale || null, table: {}, errors: [], outPath: null, root };
    if (!STORY_RE.test(String(storyId))) {
        result.errors.push(`invalid story id "${storyId}"`);
        return result;
    }
    if (!result.locale) {
        const storyFile = path.join(root, 'ui', '3d', 'aura-saga', 'v1', storyId, 'story.json');
        try {
            result.locale = JSON.parse(fs.readFileSync(storyFile, 'utf8')).sourceLocale || null;
        } catch (err) {
            result.errors.push(`${slash(path.relative(root, storyFile))}: cannot read sourceLocale (${err.message})`);
            return result;
        }
    }
    if (!LOCALE_RE.test(String(result.locale))) {
        result.errors.push(`invalid locale "${result.locale}"`);
        return result;
    }
    result.outPath = path.join(root, 'ui', '3d', 'aura-saga', 'v1', storyId, 'text', result.locale + '.json');
    const srcDir = path.join(root, 'assets', 'aura-saga', 'stories', storyId, 'text', result.locale);
    let names;
    try {
        names = fs.readdirSync(srcDir).filter((n) => n.endsWith('.md')).sort();
    } catch {
        result.errors.push(`${slash(path.relative(root, srcDir))}: source folder is missing`);
        return result;
    }
    if (!names.length) {
        result.errors.push(`${slash(path.relative(root, srcDir))}: no .md files`);
        return result;
    }
    const first = new Map();
    const flat = {};
    for (const name of names) {
        const file = path.join(srcDir, name);
        const label = slash(path.relative(root, file));
        const parsed = parseMarkdown(fs.readFileSync(file, 'utf8'), label);
        result.errors.push(...parsed.errors);
        for (const entry of parsed.entries) {
            const where = `${label}:${entry.line}`;
            if (first.has(entry.key)) {
                result.errors.push(`${where}: duplicate key ${entry.key} (first at ${first.get(entry.key)})`);
                continue;
            }
            first.set(entry.key, where);
            flat[`saga.${storyId}.${entry.key}`] = entry.text;
        }
    }
    for (const key of Object.keys(flat).sort()) result.table[key] = flat[key];
    const size = Buffer.byteLength(formatTable(result.table), 'utf8');
    if (size > MAX_TABLE_BYTES) {
        result.errors.push(`story ${storyId}, locale ${result.locale}: the table is ${size} bytes, over the cap of ${MAX_TABLE_BYTES} bytes (512 KiB)`);
    }
    return result;
}

// null when the file on disk matches the compiled table, otherwise a message.
export function checkOutput(result) {
    const rel = slash(path.relative(result.root, result.outPath));
    const hint = `run node scripts/aura-saga-text.mjs ${result.story} --locale ${result.locale}`;
    let have;
    try {
        have = fs.readFileSync(result.outPath, 'utf8');
    } catch {
        return `${rel} is missing: ${hint}`;
    }
    // A checkout with core.autocrlf may turn LF into CRLF; that is not a content change.
    if (have.replace(/\r\n/g, '\n') !== formatTable(result.table)) return `${rel} is out of date: ${hint}`;
    return null;
}

export function writeOutput(result) {
    fs.mkdirSync(path.dirname(result.outPath), { recursive: true });
    fs.writeFileSync(result.outPath, formatTable(result.table));
}

function parseArgs(argv) {
    const opts = { story: null, locale: null, check: false, root: ROOT_DIR };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--check') {
            opts.check = true;
        } else if (arg === '--locale' || arg === '--root') {
            const value = argv[i + 1];
            if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`);
            i += 1;
            if (arg === '--locale') opts.locale = value;
            else opts.root = path.resolve(value);
        } else if (arg.startsWith('--')) {
            throw new Error(`unknown option ${arg}`);
        } else if (!opts.story) {
            opts.story = arg;
        } else {
            throw new Error(`unexpected argument ${arg}`);
        }
    }
    if (!opts.story) throw new Error('missing story id');
    return opts;
}

export function main(argv) {
    let opts;
    try {
        opts = parseArgs(argv);
    } catch (err) {
        console.error('aura-saga-text: ' + err.message);
        console.error(USAGE);
        return 1;
    }
    const result = compileStory(opts.story, opts.locale, opts.root);
    if (result.errors.length) {
        for (const message of result.errors) console.error(message);
        console.error(`aura-saga-text: ${result.errors.length} error(s), nothing written`);
        return 1;
    }
    const rel = slash(path.relative(result.root, result.outPath));
    const count = Object.keys(result.table).length;
    if (opts.check) {
        const problem = checkOutput(result);
        if (problem) {
            console.error(problem);
            return 1;
        }
        console.log(`ok ${rel} is current (${count} keys)`);
        return 0;
    }
    writeOutput(result);
    console.log(`wrote ${rel} (${count} keys)`);
    return 0;
}

function isEntry() {
    if (!process.argv[1]) return false;
    const a = path.resolve(process.argv[1]);
    const b = fileURLToPath(import.meta.url);
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

if (isEntry()) process.exitCode = main(process.argv.slice(2));

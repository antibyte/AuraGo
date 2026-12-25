/* The start entries people write themselves: .code-studio/run.json in the folder of a project, so that they travel with it
   through Git.
     { "version": 1, "entries": [{ "id", "name", "command", "cwd", "env", "again": "restart" | "parallel", "preview": "ask" | "open" | "never" }] }
   cwd is relative to the folder that holds .code-studio. Fields and entries this version does not understand stay in the
   file when it is written again, and a file that cannot be read is never written. Pure functions without DOM access. Runs
   in the code-studio bundle (window.CodeStudioRunConfig, behind run-model.js) and under node (run-config.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioRuns);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioRunConfig = api;
})(typeof window !== 'undefined' ? window : null, RUNS => {
    'use strict';

    const CONFIG_NAME = '.code-studio/run.json';
    const VERSION = 1;
    const MAX_ENTRIES = 200;
    const AGAIN = ['restart', 'parallel'];
    const PREVIEW = ['ask', 'open', 'never'];

    const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
    const idOf = (item, index) => (isObject(item) && typeof item.id === 'string' && item.id.trim() ? item.id : '#' + (index + 1));

    // The line a broken JSON text breaks in. Browsers say it for some mistakes only, and for the most common ones, a comma or
    // a comment too many, they do not.
    function errorLine(text) {
        const skip = pattern => {
            pattern.lastIndex = at;
            const found = pattern.test(text);
            if (found) at = pattern.lastIndex;
            return found;
        };
        const need = pattern => { if (!skip(pattern)) throw new SyntaxError(); };
        const space = () => skip(/[ \t\r\n]*/y);
        const STRING = /"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
        const list = (end, one) => {
            space();
            if (skip(end)) return;
            do {
                one();
                space();
            } while (skip(/,/y));
            need(end);
        };
        const value = () => {
            space();
            if (skip(/\{/y)) {
                list(/\}/y, () => {
                    space();
                    need(STRING);
                    space();
                    need(/:/y);
                    value();
                });
            } else if (skip(/\[/y)) list(/\]/y, value);
            else if (!skip(STRING)) need(/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y);
        };
        let at = 0;
        try {
            value();
            space();
        } catch (error) {
            if (!(error instanceof SyntaxError)) return 0; // nested deeper than anybody writes
        }
        return text.slice(0, Math.min(at + 1, text.trimEnd().length)).split('\n').length;
    }

    // One entry as the file has it, with a value for every field. null when there is nothing to start.
    function readEntry(item, index) {
        if (!isObject(item) || typeof item.command !== 'string' || !item.command.trim()) return null;
        const env = {};
        if (isObject(item.env)) Object.keys(item.env).forEach(name => { if (['string', 'number', 'boolean'].includes(typeof item.env[name])) env[name] = String(item.env[name]); });
        return {
            id: idOf(item, index), name: typeof item.name === 'string' ? item.name : '', command: item.command, cwd: typeof item.cwd === 'string' ? item.cwd : '', env,
            again: AGAIN.includes(item.again) ? item.again : 'restart', preview: PREVIEW.includes(item.preview) ? item.preview : 'ask'
        };
    }

    // text: of the file, '' when there is none. => { entries, problems, config }
    //   entries   what can be started: [{ id, name, command, cwd, env, again, preview }]
    //   problems  [{ kind: 'syntax', line }], [{ kind: 'version' }] or [{ kind: 'entry', index }]
    //   config    for withEntry() and serializeRunConfig(); null when the file must not be written
    function parseRunConfig(text) {
        const source = String(text == null ? '' : text).replace(/^\uFEFF/, '');
        if (!source.trim()) return { entries: [], problems: [], config: { version: VERSION, entries: [] } };
        let raw;
        try { raw = JSON.parse(source); } catch (_) { return { entries: [], problems: [{ kind: 'syntax', line: errorLine(source) }], config: null }; }
        if (!isObject(raw) || (raw.entries !== undefined && !Array.isArray(raw.entries))) return { entries: [], problems: [{ kind: 'syntax', line: 1 }], config: null };
        const items = raw.entries || [];
        const newer = Number(raw.version) > VERSION;
        const problems = newer ? [{ kind: 'version' }] : [];
        const known = new Set();
        const entries = [];
        items.slice(0, MAX_ENTRIES).forEach((item, index) => {
            const entry = readEntry(item, index);
            if (entry && !known.has(entry.id)) entries.push(entry);
            else problems.push({ kind: 'entry', index });
            if (entry) known.add(entry.id);
        });
        return { entries, problems, config: newer ? null : { ...raw, entries: items } };
    }

    // Where the entry with this id stands, -1 when nobody has it.
    function indexOfEntry(config, id) { return config.entries.findIndex((item, index) => idOf(item, index) === id); }

    // The same configuration with one entry changed or, when nobody has its id, with one more at the end.
    function withEntry(config, entry) {
        const at = indexOfEntry(config, entry.id);
        const entries = config.entries.slice();
        if (at < 0) entries.push(entry);
        else entries[at] = { ...entries[at], ...entry };
        return { ...config, entries };
    }

    function withoutEntry(config, id) { return { ...config, entries: config.entries.filter((item, index) => idOf(item, index) !== id) }; }

    function serializeRunConfig(config) { return JSON.stringify({ ...config, version: VERSION, entries: config.entries }, null, 2) + '\n'; }

    // The entries of a file as run-entries.js has them. dir: the folder that holds .code-studio.
    function ownEntries(entries, dir) {
        return entries.map(item => {
            const whole = /^\/workspace(?:\/|$)/.test(item.cwd);
            const folder = (whole ? item.cwd.slice(10) : item.cwd).replace(/^(?:\.?\/)+|\/+$/g, '');
            return { ...item, id: 'own:' + item.id, entry: item, dir, kind: 'own', label: RUNS.cleanLabel(item.name || item.command), isNameless: RUNS.isNameless(item.name || item.command), cwd: [whole ? '' : dir, folder === '.' ? '' : folder].filter(Boolean).join('/') };
        });
    }

    function newEntryId(random = Math.random) { return 'r_' + Array.from({ length: 6 }, () => Math.floor(random() * 36).toString(36)).join(''); }

    return { CONFIG_NAME, parseRunConfig, indexOfEntry, withEntry, withoutEntry, serializeRunConfig, ownEntries, newEntryId };
});

/* The rules before a program starts, and what the dialog for an own entry checks and writes:
     startPrint()                      the fingerprint a user has agreed to: command, folder and environment
     withoutPrint()                    the same with what the project says about its packages
     looksLikeWork()                   whether starting again would throw a long calculation away
     missingProgram()                  which program a run did not find
     draftOf(), checkDraft(), itemOfDraft(), changeConfig()   the dialog and the file .code-studio/run.json
   Problems are codes; run-dialog.js has the words. Pure functions without DOM access. Runs in the code-studio bundle
   (window.CodeStudioRunStart, behind run-config.js) and under node (run-start-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioRuns, root && root.CodeStudioRunConfig, root && root.CodeStudioLimits, root && root.CodeStudioFingerprint);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioRunStart = api;
})(typeof window !== 'undefined' ? window : null, (RUNS, RUN_CONFIG, SERVER, FINGERPRINT) => {
    'use strict';

    const LONG_MS = 10 * 60 * 1000;
    const { LIMITS, bytesOf, envBytes } = SERVER;
    const { sha256 } = FINGERPRINT;
    const MAX_ENTRIES = 200;
    const NUL = String.fromCharCode(0);
    const ROOT = '/workspace';

    /* ---- What the user has agreed to ---- */

    // spec: { command, dir, env } as startRun() takes it. What the entry is called and what happens afterwards changes nothing.
    function startPrint({ command, dir, env }) {
        return sha256(JSON.stringify([String(command), String(dir || ''), Object.keys(env || {}).sort().map(name => [name, String(env[name])])]));
    }

    // What an entry was started as without its packages. Another command or other files of the project may need them.
    function withoutPrint(spec, project) {
        const { manager = '', locks = [], scripts = [], dependencies = [], trouble = null } = project || {};
        return sha256(JSON.stringify([startPrint(spec), manager, locks, scripts.map(({ name, command }) => [name, command]), dependencies, trouble && trouble.why]));
    }

    // The key of an entry somebody has written into a project, see ownEntries() in run-config.js. The others are commands
    // this page has made itself. entryKey() keeps the kind, also of a long key.
    function isOwnKey(key) { return /\|own:/.test(String(key || '')); }

    /* ---- What runs already, and what is missing ---- */

    // A server has a port and is meant to be started again. What has worked for so long without one is probably calculating.
    function looksLikeWork(run, now, ports) { return RUNS.isActive(run) && !run.stopping && !ports.length && RUNS.lasted(run, now) >= LONG_MS; }

    // The program a shell or make has looked for in vain, else the one the command begins with. output: the text of the run.
    function missingProgram(run, output = '') {
        const lines = String(output).trimEnd().split('\n').slice(-40).reverse();
        for (const line of lines) {
            const found = /(?:^|[\s:])([\w.@+/-]+): (?:command )?not found\s*$/.exec(line) || /command not found: ([\w.@+/-]+)\s*$/.exec(line)
                || /^make(?:\[\d+\])?: ([\w.@+/-]+): No such file or directory\s*$/.exec(line) || /^env: .?([\w.@+-]+).?: No such file or directory\s*$/.exec(line);
            if (found) return found[1].split('/').pop();
        }
        return RUNS.programOf(run).split('/').pop();
    }

    /* ---- The dialog ---- */

    // entry: an own one, a found one that becomes an own copy, or null. dir: the folder a new one is for.
    function draftOf(entry, dir = '') {
        const own = !!entry && entry.kind === 'own';
        const env = entry && entry.env || {};
        return {
            name: own ? entry.name : entry ? entry.label : '', command: entry ? entry.command : '', dir: entry ? (entry.cwd === undefined ? entry.dir : entry.cwd) : dir,
            env: Object.keys(env).map(name => ({ name, value: env[name] })), again: own ? entry.again : 'restart', preview: own ? entry.preview : 'ask'
        };
    }

    // A folder as people type it, from the workspace on: '' is the workspace itself, null lies outside. roots: what the
    // workspace is called on its computer.
    function folderOf(text, roots = []) {
        let path = String(text || '').trim();
        const inside = [ROOT, ...roots].filter(Boolean).map(name => name.replace(/\/+$/, '')).find(name => path === name || path.startsWith(name + '/'));
        if (inside !== undefined) path = path.slice(inside.length);
        else if (/^[/~]/.test(path)) return path === '/' ? '' : null;
        const parts = [];
        for (const part of path.split('/')) {
            if (part === '..') {
                if (!parts.length) return null;
                parts.pop();
            } else if (part && part !== '.') parts.push(part);
        }
        return parts.join('/');
    }

    // The folder that holds the file for a new entry: the project the program runs in, else the workspace.
    function homeOf(dir, projects) {
        const inside = home => home === '' || dir === home || dir.startsWith(home + '/');
        return projects.map(project => project.dir).filter(inside).sort((a, b) => b.length - a.length)[0] || '';
    }

    // others: the names of the other entries in the file. folder: folderOf() of the typed one.
    // => { name, command, dir, env, rows }, codes or '': rows has one for each variable, env is about all of them.
    function checkDraft(draft, { others = [], folder = '' } = {}) {
        const same = text => RUNS.cleanLabel(text, 200).toLocaleLowerCase();
        const used = draft.env.filter(row => row.name.trim() || row.value);
        const names = used.map(row => row.name.trim());
        return {
            name: same(draft.name) && others.some(other => same(other) === same(draft.name)) ? 'taken' : '',
            command: !draft.command.trim() ? 'empty' : draft.command.includes(NUL) ? 'signs' : bytesOf(draft.command) > LIMITS.command ? 'long' : '',
            dir: folder === null ? 'outside' : folder.includes(NUL) ? 'missing' : '',
            env: used.length > LIMITS.variables ? 'many' : used.reduce((sum, row) => sum + envBytes({ [row.name.trim()]: row.value }), 0) > LIMITS.env ? 'long' : '',
            rows: draft.env.map(row => {
                const name = row.name.trim();
                if (!name) return row.value ? 'nameless' : '';
                if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return 'name';
                if (/^AURAGO_/i.test(name)) return 'reserved';
                if (names.indexOf(name) !== names.lastIndexOf(name)) return 'twice';
                return row.value.includes(NUL) ? 'signs' : '';
            })
        };
    }

    // The lines of an .env file as [{ name, value }], [] when the text is none.
    function variablesOf(text) {
        const lines = String(text).split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
        const found = lines.map(line => /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line));
        if (!found.length || found.includes(null)) return [];
        return found.map(([, name, value]) => {
            const quoted = /^(["'])(.*)\1(?:\s+#.*)?$/.exec(value);
            return { name, value: quoted ? quoted[2] : value.replace(/\s+#.*$/, '') };
        });
    }

    // What people call a password. The dialog reminds them that everybody who has the project can read the file.
    function looksSecret(name) { return /(?:TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|CREDENTIAL|(?:^|_)(?:KEY|PASS|PWD)(?:_|$)|APIKEY)/i.test(name); }

    // The entry as the file has it. home: the folder of the file, from which the folder of the entry counts.
    function itemOfDraft(draft, id, home, folder) {
        const inside = home === '' ? folder : folder === home ? '' : folder.startsWith(home + '/') ? folder.slice(home.length + 1) : ROOT + (folder ? '/' + folder : '');
        const env = {};
        draft.env.forEach(row => { if (row.name.trim()) env[row.name.trim()] = row.value; });
        return { id, name: draft.name.trim(), command: draft.command.trim(), cwd: inside, env, again: draft.again, preview: draft.preview };
    }

    // The same entry, whatever order its fields have.
    function sameItem(a, b) {
        const text = item => JSON.stringify(['name', 'command', 'cwd', 'again', 'preview'].map(field => item[field]).concat(Object.keys(item.env).sort().map(name => [name, item.env[name]])));
        return !!a && !!b && text(a) === text(b);
    }

    // One change in the text of the file as it is now. change:
    //   id       of the entry; before: the entry the user has seen, null for a new one
    //   item     what it becomes, null takes it away
    //   force    the user has seen that somebody else changed it too
    //   raw, at  puts a deleted one back where it was
    // => { kind: 'ok', text, id, raw, at }            raw and at: what was there, to bring it back
    //    { kind: 'broken', line } or { kind: 'newer' }  nothing may be written
    //    { kind: 'changed' } or { kind: 'gone' }        somebody else was faster
    //    { kind: 'full' }
    function changeConfig(text, { id, before = null, item = null, force = false, raw = null, at = -1 }) {
        const { entries, problems, config } = RUN_CONFIG.parseRunConfig(text);
        if (!config) return problems[0].kind === 'version' ? { kind: 'newer' } : { kind: 'broken', line: problems[0].line };
        const list = config.entries.slice();
        const index = RUN_CONFIG.indexOfEntry(config, id);
        const now = entries.find(entry => entry.id === id);
        const write = extra => ({ kind: 'ok', id, text: indented(RUN_CONFIG.serializeRunConfig({ ...config, entries: list }), text), ...extra });
        if (raw) {
            if (index >= 0) return write({});
            list.splice(at < 0 ? list.length : Math.min(at, list.length), 0, raw);
            return write({});
        }
        if (before && !force && index >= 0 && !sameItem(now, before)) return { kind: 'changed' };
        if (!item) return index < 0 ? write({}) : write({ raw: list.splice(index, 1)[0], at: index });
        if (before && !force && index < 0) return { kind: 'gone' };
        if (index < 0 && list.length >= MAX_ENTRIES) return { kind: 'full' };
        // An entry somebody wrote by hand may have no id. Its place would be one only until the next one comes before it.
        const lasting = id.startsWith('#') ? RUN_CONFIG.newEntryId() : id;
        if (index < 0) list.push({ ...withoutDefaults(item, {}), id: lasting });
        else {
            const old = list[index];
            // Values this version cannot read stay, unless the user has given the name a value of its own.
            const kept = Object.entries(old.env && typeof old.env === 'object' ? old.env : {}).filter(([name, value]) => !(now && Object.hasOwn(now.env, name)) && value !== undefined);
            list[index] = { ...old, ...withoutDefaults({ ...item, env: { ...Object.fromEntries(kept), ...item.env } }, old), id: lasting };
        }
        return write({ id: lasting });
    }

    // What goes without saying is only written where the file says it already.
    function withoutDefaults(item, old) {
        const known = { name: '', cwd: '', env: {}, again: 'restart', preview: 'ask' };
        return Object.fromEntries(Object.entries(item).filter(([field, value]) => Object.hasOwn(old, field) || !Object.hasOwn(known, field) || JSON.stringify(value) !== JSON.stringify(known[field])));
    }

    // In the indentation the file has already, so that Git shows only what has changed.
    function indented(written, before) {
        const found = /\n([ \t]+)\S/.exec(String(before || ''));
        return found && found[1] !== '  ' ? JSON.stringify(JSON.parse(written), null, found[1].slice(0, 10)) + '\n' : written;
    }

    return { LONG_MS, startPrint, withoutPrint, isOwnKey, looksLikeWork, missingProgram, draftOf, folderOf, homeOf, checkDraft, variablesOf, looksSecret, itemOfDraft, sameItem, changeConfig };
});

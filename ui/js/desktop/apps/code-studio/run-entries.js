/* Code Studio run entries: which commands a project offers, read from its file list, package.json, Makefile and
   Cargo.toml. Pure functions without DOM access. Every command ends up in a shell line, so a name that is not a plain word
   is left out instead of being quoted. Runs in the code-studio bundle (window.CodeStudioRunEntries) and under node
   (run-entries.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioRunEntries = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const WORKSPACE_ROOT = '/workspace';
    // A plain word that no shell and no command line reads as anything else (a leading "-" would be an option).
    const SAFE_NAME = /^[A-Za-z0-9_][A-Za-z0-9:._-]*$/;
    // npm runs these by itself; starting them by hand is never what the user wants from a run menu.
    const LIFECYCLE = ['install', 'preinstall', 'postinstall', 'prepare', 'preprepare', 'postprepare', 'prepublish', 'prepublishOnly',
        'publish', 'postpublish', 'prepack', 'postpack', 'preversion', 'version', 'postversion', 'dependencies'];
    // The scripts that start something come first, in this order; the others keep the order of the file.
    const START_SCRIPTS = ['dev', 'start', 'serve', 'preview'];
    const MAX_PER_SOURCE = 200;

    function own(object, key) { return Object.prototype.hasOwnProperty.call(object, key); }

    function entry(kind, label, command) { return { id: kind + ':' + label, kind, label, command }; }

    // Paths may be absolute (/workspace/a), relative (./a) or listing entries ({ path, type }). The result is relative.
    function relativeFiles(files) {
        const result = new Set();
        for (const item of files && typeof files !== 'string' && typeof files[Symbol.iterator] === 'function' ? files : []) {
            if (item && typeof item === 'object' && item.type === 'directory') continue;
            let path = String((item && typeof item === 'object' ? item.path : item) || '').replaceAll('\x5c', '/');
            if (path.startsWith(WORKSPACE_ROOT + '/')) path = path.slice(WORKSPACE_ROOT.length + 1);
            path = path.replace(/^(\.?\/)+/, '');
            if (path) result.add(path);
        }
        return result;
    }

    function parseObject(value) {
        let parsed = value;
        if (typeof value === 'string') {
            try { parsed = JSON.parse(value.replace(/^\uFEFF/, '')); } catch (_) { return null; }
        }
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    }

    // "npm run" also works in projects of other package managers once their packages are installed, and npm is the one
    // that is always there.
    function packageEntries(packageJson) {
        const scripts = parseObject(packageJson)?.scripts;
        if (!scripts || typeof scripts !== 'object' || Array.isArray(scripts)) return [];
        const names = Object.keys(scripts).filter(name => {
            if (!SAFE_NAME.test(name) || typeof scripts[name] !== 'string' || !scripts[name].trim() || LIFECYCLE.includes(name)) return false;
            const hook = /^(?:pre|post)(.+)$/.exec(name);
            return !hook || !own(scripts, hook[1]);
        });
        const rank = name => (START_SCRIPTS.includes(name) ? START_SCRIPTS.indexOf(name) : START_SCRIPTS.length);
        return names.sort((a, b) => rank(a) - rank(b)).map(name => entry('npm', name, 'npm run ' + name));
    }

    // Reads the explicit rules of a Makefile. Recipes, variables, patterns, special targets and "define" blocks are no
    // targets. A target that looks like a file (main.o) only counts when .PHONY names it.
    function makeTargets(makefile) {
        const lines = String(makefile || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\\\n[ \t]*/g, ' ').split('\n');
        const targets = [];
        const phony = new Set();
        let inDefine = false;
        for (const line of lines) {
            if (inDefine) {
                if (/^ *endef\b/.test(line)) inDefine = false;
                continue;
            }
            if (/^ *(?:override +|export +)*define\b/.test(line)) {
                inDefine = !/^[^#]*\bendef\b/.test(line);
                continue;
            }
            if (line.startsWith('\t')) continue;
            const text = line.replace(/#.*$/, '');
            const rule = /^ *([^:=\s][^:=]*?)\s*::?(?![:=])(.*)$/.exec(text);
            if (!rule) continue;
            const names = rule[1].split(/\s+/);
            if (names.includes('.PHONY')) {
                rule[2].split(';')[0].split(/\s+/).filter(Boolean).forEach(name => phony.add(name));
                continue;
            }
            // "target: NAME = value" only sets a variable for the target.
            if (/^\s*(?:(?:export|override|private)\s+)*[\w.-]+\s*(?::{1,3}|[+?!])?=/.test(rule[2])) continue;
            names.forEach(name => { if (!targets.includes(name)) targets.push(name); });
        }
        return targets.filter(name => SAFE_NAME.test(name) && (phony.has(name) || !/\.[A-Za-z0-9]+$/.test(name)));
    }

    function makeEntries(makefile) {
        return makeTargets(makefile).map(name => entry('make', name, 'make ' + name));
    }

    function goEntries(files) {
        if (!files.has('go.mod')) return [];
        const entries = files.has('main.go') ? [entry('go', '.', 'go run .')] : [];
        const commands = [...files].map(path => /^cmd\/([^/]+)\/main\.go$/.exec(path)).filter(Boolean).map(match => match[1]);
        commands.filter(name => SAFE_NAME.test(name)).sort()
            .forEach(name => entries.push(entry('go', 'cmd/' + name, 'go run ./cmd/' + name)));
        return entries;
    }

    // The two values "cargo run" depends on. A full TOML reader would be too much for one name.
    function cargoPackage(cargoToml) {
        const section = /(?:^|\n)[ \t]*\[package\][ \t]*(?:#[^\n]*)?\n([\s\S]*?)(?=\n[ \t]*\[|$)/.exec(String(cargoToml || '').replace(/\r\n?/g, '\n'));
        const value = key => {
            const match = section && new RegExp('(?:^|\\n)[ \\t]*' + key + '[ \\t]*=[ \\t]*["\']([^"\']+)["\']').exec(section[1]);
            return match ? match[1] : '';
        };
        return { name: value('name'), defaultRun: value('default-run') };
    }

    // Cargo refuses a plain "cargo run" when a package has several programs, so each one is then named.
    function cargoEntries(files, cargoToml) {
        if (!files.has('Cargo.toml')) return [];
        const programs = [...files].map(path => /^src\/bin\/(?:([^/]+)\.rs|([^/]+)\/main\.rs)$/.exec(path)).filter(Boolean)
            .map(match => match[1] || match[2]).filter(name => SAFE_NAME.test(name)).sort();
        const main = files.has('src/main.rs');
        const plain = entry('cargo', 'run', 'cargo run');
        if (programs.length + (main ? 1 : 0) <= 1) return main || programs.length ? [plain] : [];
        const { name, defaultRun } = cargoPackage(cargoToml);
        // The program in src/main.rs has the name of the package. Without Cargo.toml it stays unknown and is left out.
        const named = [...new Set([...(main && SAFE_NAME.test(name) ? [name] : []), ...programs])]
            .filter(program => program !== defaultRun)
            .map(program => entry('cargo', program, 'cargo run --bin ' + program));
        return defaultRun ? [plain, ...named] : named;
    }

    // files: the project's paths. packageJson: text or object. makefile, cargoToml: text. All of them belong to the
    // workspace root. Returns [{ id, kind: 'npm'|'make'|'go'|'cargo', label, command }]; the entry for the current file is
    // added by the run control, because it follows the active tab.
    function detectRunEntries({ files, packageJson, makefile, cargoToml } = {}) {
        const paths = relativeFiles(files);
        const seen = new Set();
        return [packageEntries(packageJson), goEntries(paths), cargoEntries(paths, cargoToml), makeEntries(makefile)]
            .flatMap(entries => entries.slice(0, MAX_PER_SOURCE))
            .filter(item => !seen.has(item.id) && seen.add(item.id));
    }

    // For a short list: what starts the program comes before what builds or checks it.
    function startersFirst(entries) {
        const starts = item => item.kind === 'go' || item.kind === 'cargo' || item.label === 'run' || START_SCRIPTS.includes(item.label);
        return [...entries.filter(starts), ...entries.filter(item => !starts(item))];
    }

    return { detectRunEntries, startersFirst, makeTargets, SAFE_NAME };
});

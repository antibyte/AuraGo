/* The projects of a workspace: found in the names of its files, described by their manifests. A project is
     { dir, name, kinds, manifests, files, manager, scripts, dependencies, targets, cargo, python, packages, environment, repo, broken }
   dir is relative to the workspace, '' is its root. See describeProject() for the rest. Manifests come from anywhere, also
   from a cloned repository: they are only read here, nothing in them is executed, and a broken one is named in broken.
   Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioProjects) and under node
   (project-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioProjects = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MAX_DEPTH = 5;
    const MAX_PROJECTS = 50;
    const MAX_BYTES = 256 * 1024;
    const MAX_NAMES = 500;
    const KINDS = ['node', 'go', 'python', 'rust', 'wasbas', 'app', 'make', 'compose'];
    const MANIFESTS = new Map([
        ['package.json', 'node'], ['go.mod', 'go'], ['pyproject.toml', 'python'], ['requirements.txt', 'python'], ['Cargo.toml', 'rust'], ['main.bas', 'wasbas'], ['wasbas.json', 'wasbas'],
        ['GNUmakefile', 'make'], ['makefile', 'make'], ['Makefile', 'make'], ['compose.yaml', 'compose'], ['compose.yml', 'compose'], ['docker-compose.yaml', 'compose'], ['docker-compose.yml', 'compose']
    ]);
    // Their text says something. Of the other manifests it is enough that they are there.
    const READ = new Set(['package.json', 'go.mod', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'GNUmakefile', 'makefile', 'Makefile', 'manifest.json']);
    const LOCKS = [['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['bun.lock', 'bun'], ['bun.lockb', 'bun'], ['package-lock.json', 'npm']];
    const LOCK_NAMES = new Set(LOCKS.map(([name]) => name));
    const OTHERS_CODE = new Set(['node_modules', 'vendor', 'target', 'dist', 'build', '.venv', 'venv']);
    // The files a start entry is made of, seen from the folder of the project.
    const PROGRAM = /^(?:main\.go|cmd\/[^/]+\/main\.go|src\/main\.rs|src\/bin\/(?:[^/]+\.rs|[^/]+\/main\.rs)|manage\.py|main\.py|app\.py|app\/main\.py)$/;
    // How such a path ends: of a long list only these are looked at further.
    const PROGRAM_NAMES = /(?:^|\/)(?:main\.(?:go|rs|py)|manage\.py|app\.py|src\/bin\/[^/]+\.rs)$/;

    function clean(path) {
        let text = String((path && typeof path === 'object' ? path.path : path) || '').replaceAll('\x5c', '/');
        if (text.startsWith('/workspace/')) text = text.slice(11);
        return text[0] === '/' || text[0] === '.' ? text.replace(/^(?:\.?\/)+/, '') : text;
    }

    /* ---- Finding ---- */

    // paths: the names of the files from the workspace on, or listing entries { path, type }. More projects than MAX_PROJECTS
    // are cut, the ones closest to the root stay. => [{ dir, kinds, manifests, files, locks }], the root first
    function findProjects(paths) {
        const found = new Map();
        const locks = new Map();
        const programs = [];
        const add = (dir, kind, manifest) => {
            const project = found.get(dir) || { dir, kinds: [], manifests: [] };
            if (!project.kinds.includes(kind)) project.kinds.push(kind);
            project.manifests.push(manifest);
            found.set(dir, project);
        };
        for (const item of paths && typeof paths !== 'string' ? paths : []) {
            if (item && typeof item === 'object' && item.type === 'directory') continue;
            const path = clean(item);
            const cut = path.lastIndexOf('/');
            const name = path.slice(cut + 1);
            const kind = MANIFESTS.get(name);
            const isApp = name === 'manifest.json' && /^Apps\/[^/]+\/manifest\.json$/.test(path);
            const isLock = LOCK_NAMES.has(name);
            if (!kind && !isApp && !isLock) {
                if (PROGRAM_NAMES.test(path)) programs.push(path);
                continue;
            }
            const dir = cut < 0 ? '' : path.slice(0, cut);
            const folders = dir ? dir.split('/') : [];
            if (folders.length > MAX_DEPTH || folders.some(folder => OTHERS_CODE.has(folder))) continue;
            if (isLock) locks.set(dir, (locks.get(dir) || []).concat(name));
            else if (isApp) add(dir, 'app', name);
            // The program of a WasBas project may lie in its folder src.
            else if (name === 'main.bas' && folders[folders.length - 1] === 'src') add(folders.slice(0, -1).join('/'), kind, 'src/' + name);
            else add(dir, kind, name);
        }
        const depth = dir => (dir ? dir.split('/').length : 0);
        const projects = Array.from(found.values()).sort((a, b) => depth(a.dir) - depth(b.dir) || (a.dir < b.dir ? -1 : 1)).slice(0, MAX_PROJECTS);
        const kept = new Map(projects.map(project => [project.dir, project]));
        projects.forEach(project => {
            project.kinds.sort((a, b) => KINDS.indexOf(a) - KINDS.indexOf(b));
            project.files = [];
            project.locks = nearest(project.dir, locks) || [];
        });
        programs.forEach(path => foldersAbove(path).forEach(dir => {
            const project = kept.get(dir);
            const name = dir ? path.slice(dir.length + 1) : path;
            if (project && PROGRAM.test(name)) project.files.push(name);
        }));
        return projects.sort((a, b) => (a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : 0));
    }

    // '' and every folder on the way to a file, the inner one first.
    function foldersAbove(path) {
        const folders = [];
        for (let cut = path.lastIndexOf('/'); cut > 0; cut = path.lastIndexOf('/', cut - 1)) folders.push(path.slice(0, cut));
        folders.push('');
        return folders;
    }

    function nearest(dir, values) {
        const place = foldersAbove(dir + '/').find(folder => values.has(folder));
        return place === undefined ? null : values.get(place);
    }

    // The project a file belongs to: the deepest folder wins. null outside of all.
    function projectOf(path, projects) {
        const byDir = new Map((projects || []).map(project => [project.dir, project]));
        return nearest(clean(path).replace(/\/[^/]*$|^[^/]*$/, ''), byDir);
    }

    // How a project is called among others: by its name, with its folder when another one has the same.
    function projectLabel(project, projects) {
        const name = project.name || project.dir.split('/').pop();
        const twice = (projects || []).some(other => other.dir !== project.dir && (other.name || other.dir.split('/').pop()) === name);
        return twice && project.dir ? project.dir : name;
    }

    /* ---- Manifests ---- */

    function own(object, key) { return !!object && Object.prototype.hasOwnProperty.call(object, key); }

    function readText(text) { return String(text == null ? '' : text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'); }

    function readJSON(text) {
        try {
            const value = JSON.parse(readText(text));
            return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
        } catch (_) {
            return null;
        }
    }

    // names: the lock files of the folder, or of the nearest one above that has one.
    function packageManager(pkg, names) {
        const field = /^(npm|pnpm|yarn|bun)(?:@|$)/.exec(String(own(pkg, 'packageManager') ? pkg.packageManager : ''));
        if (field) return field[1];
        const lock = LOCKS.find(([name]) => Array.from(names || []).includes(name));
        return lock ? lock[1] : 'npm';
    }

    function parsePackage(pkg) {
        const scripts = own(pkg, 'scripts') && pkg.scripts && typeof pkg.scripts === 'object' && !Array.isArray(pkg.scripts) ? pkg.scripts : {};
        const dependencies = new Set();
        ['dependencies', 'devDependencies', 'optionalDependencies'].forEach(field => {
            const list = own(pkg, field) ? pkg[field] : null;
            if (list && typeof list === 'object' && !Array.isArray(list)) Object.keys(list).slice(0, MAX_NAMES).forEach(name => dependencies.add(name));
        });
        return {
            name: typeof pkg.name === 'string' ? pkg.name : '',
            scripts: Object.keys(scripts).filter(name => typeof scripts[name] === 'string' && scripts[name].trim()).slice(0, MAX_NAMES).map(name => ({ name, command: scripts[name] })),
            dependencies: Array.from(dependencies),
            workspaces: !!pkg.workspaces
        };
    }

    // The part of TOML these files use: tables, strings, lists of strings and what is written on one line. Returns
    // [{ table, values: { key: string | string[] } }] in the order of the file; a value of another form is left out.
    function readToml(text) {
        const tables = [{ table: '', values: Object.create(null) }];
        const lines = readText(text).split('\n');
        for (let i = 0; i < lines.length; i += 1) {
            const head = lines[i].length < 300 && /^\s*\[\[?([^\]]+)\]\]?\s*(?:#.*)?$/.exec(lines[i]);
            if (head) {
                tables.push({ table: head[1].replace(/["'\s]/g, ''), values: Object.create(null) });
                continue;
            }
            const pair = /^\s*("[^"\n]*"|'[^'\n]*'|[A-Za-z0-9_.-]+)\s*=\s*(.*)$/.exec(lines[i]);
            if (!pair) continue;
            let value = pair[2];
            const long = /^(?:"""|''')/.exec(value);
            if (long) {
                // Nothing in a text over several lines is a table.
                if (!value.includes(long[0], 3)) do { i += 1; } while (i < lines.length && !lines[i].includes(long[0]));
                continue;
            }
            if (value.startsWith('[')) {
                const list = [value];
                for (let open = openLists(value); open > 0 && i + 1 < lines.length; open += openLists(lines[i])) list.push(lines[i += 1]);
                value = list.join('\n');
            }
            const read = tomlValue(value);
            if (read !== undefined) tables[tables.length - 1].values[pair[1].replace(/^["']|["']$/g, '')] = read;
        }
        return tables;
    }

    // How many lists a line leaves open. Brackets in texts and comments do not count.
    function openLists(line) {
        const plain = line.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '').replace(/#.*$/, '');
        return plain.split('[').length - plain.split(']').length;
    }

    function tomlValue(text) {
        const string = /^("(?:[^"\\\n]|\\.)*"|'[^'\n]*')/.exec(text);
        if (string) return unquote(string[1]);
        if (text.startsWith('[')) return Array.from(text.replace(/^\s*#[^\n]*/gm, '').matchAll(/"(?:[^"\\\n]|\\.)*"|'[^'\n]*'/g), match => unquote(match[0]));
        const plain = /^[^\s#]+/.exec(text);
        return plain ? plain[0] : undefined;
    }

    function unquote(text) { return text[0] === '"' ? text.slice(1, -1).replace(/\\(["\\])/g, '$1') : text.slice(1, -1); }

    function tableOf(tables, name) {
        return Object.assign(Object.create(null), ...tables.filter(table => table.table === name).map(table => table.values));
    }

    // "pytest>=8 ; python_version > '3.9'" => pytest
    function requirement(text) {
        const name = /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(String(text || ''));
        return name ? name[1].toLowerCase().replace(/[._]+/g, '-') : '';
    }

    // => { name, scripts: [{ name, target }], dependencies: [names], tables: [names] }
    function parsePyproject(text) {
        const tables = readToml(text);
        const project = tableOf(tables, 'project');
        const poetry = tableOf(tables, 'tool.poetry');
        const scripts = { ...tableOf(tables, 'project.scripts'), ...tableOf(tables, 'tool.poetry.scripts') };
        const lists = [project.dependencies, ...Object.values(tableOf(tables, 'project.optional-dependencies')), ...Object.values(tableOf(tables, 'dependency-groups'))].filter(Array.isArray);
        const poetryNames = tables.filter(({ table }) => /^tool\.poetry\.(?:group\.[^.]+\.)?dependencies$/.test(table)).flatMap(({ values }) => Object.keys(values));
        return {
            name: [project.name, poetry.name].find(name => typeof name === 'string') || '',
            scripts: Object.keys(scripts).filter(name => typeof scripts[name] === 'string').slice(0, MAX_NAMES).map(name => ({ name, target: scripts[name] })),
            dependencies: Array.from(new Set([...lists.flat(), ...poetryNames].map(requirement).filter(name => name && name !== 'python'))),
            tables: Array.from(new Set(tables.map(({ table }) => table).filter(Boolean)))
        };
    }

    function parseRequirements(text) {
        return Array.from(new Set(readText(text).split('\n').filter(line => !/^\s*(?:#|-|$)/.test(line)).slice(0, MAX_NAMES).map(requirement).filter(Boolean)));
    }

    // => { name, defaultRun, programs: [{ name, path }] }. name is '' in a workspace without a package of its own.
    function parseCargo(text) {
        const tables = readToml(text);
        const pkg = tableOf(tables, 'package');
        const string = value => (typeof value === 'string' ? value : '');
        return {
            name: string(pkg.name), defaultRun: string(pkg['default-run']),
            programs: tables.filter(({ table, values }) => table === 'bin' && string(values.name)).map(({ values }) => ({ name: values.name, path: string(values.path) }))
        };
    }

    function goModulePath(text) { return (/^[ \t]*module[ \t]+"?([^\s"]+)/m.exec(readText(text)) || ['', ''])[1]; }

    function parseGoModule(text) { return goModulePath(text).replace(/\/v[0-9]+$/, '').split('/').pop(); }

    // The explicit rules of a Makefile. Recipes, variables, patterns, special targets and "define" blocks are no targets. A
    // target that looks like a file (main.o) only counts when .PHONY names it.
    function makeTargets(makefile) {
        const lines = readText(makefile).replace(/\\\n[ \t]*/g, ' ').split('\n');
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
            const at = text.search(/[:=]/);
            const rest = at < 1 || text[at] === '=' ? '=' : text.slice(at + (text[at + 1] === ':' ? 2 : 1));
            if (/^[:=]/.test(rest)) continue; // an assignment
            const names = text.slice(0, at).trim().split(/\s+/).filter(Boolean);
            if (names.includes('.PHONY')) {
                rest.split(';')[0].split(/\s+/).filter(Boolean).forEach(name => phony.add(name));
                continue;
            }
            // "target: NAME = value" only sets a variable for the target.
            if (/^\s*(?:(?:export|override|private)\s+)*[\w.-]+\s*(?::{1,3}|[+?!])?=/.test(rest)) continue;
            names.forEach(name => { if (!targets.includes(name)) targets.push(name); });
        }
        // Only words that make and a shell read as they stand: "%.o", "$(NAME)" and "-B" are none.
        return targets.filter(name => /^[A-Za-z0-9_][A-Za-z0-9._/+@-]*$/.test(name) && (phony.has(name) || !/\.[A-Za-z0-9]+$/.test(name))).slice(0, MAX_NAMES);
    }

    /* ---- The whole project ---- */

    // The manifests of a found project whose text is needed. Of several Makefiles make takes the first one.
    function manifestsToRead(found) {
        const make = ['GNUmakefile', 'makefile', 'Makefile'].find(name => found.manifests.includes(name));
        return found.manifests.filter(name => READ.has(name) && (MANIFESTS.get(name) !== 'make' || name === make));
    }

    // found: from findProjects(). texts: { name of the manifest: its text, or null when it is too large or cannot be read }.
    // folders: the folders inside of the project, null when they are not known. above: whether a folder node_modules lies in
    // a folder above. repositories: the folders of the Git repositories, '' for the root. Adds to found:
    //   name          of the module, the package or the app, else of the folder. '' only for a nameless root
    //   manager       'npm', 'pnpm', 'yarn' or 'bun'; '' without package.json
    //   scripts       of package.json: [{ name, command }]
    //   dependencies  the names from package.json, pyproject.toml and requirements.txt; pythonDependencies: without the first
    //   targets       of the Makefile; cargo: from parseCargo(); python: from parsePyproject(); module: the whole name in go.mod
    //   packages      of Node: 'none' needed, 'installed', 'missing' or '' when nobody knows
    //   environment   of Python: '.venv', 'venv' or ''
    //   repo          the folder of its repository, null outside of one or when that is not known
    //   broken        the names of the manifests that could not be read
    function describeProject(found, texts = {}, { folders = null, above = false, repositories = [] } = {}) {
        const broken = manifestsToRead(found).filter(name => own(texts, name) && texts[name] === null);
        const read = name => (own(texts, name) && texts[name] !== null && found.manifests.includes(name) ? texts[name] : '');
        const json = name => {
            const text = read(name);
            const value = text ? readJSON(text) : null;
            if (text && !value) broken.push(name);
            return value;
        };
        const pkg = json('package.json');
        const node = pkg && parsePackage(pkg);
        const app = found.kinds.includes('app') ? json('manifest.json') : null;
        const python = read('pyproject.toml') ? parsePyproject(read('pyproject.toml')) : null;
        const cargo = read('Cargo.toml') ? parseCargo(read('Cargo.toml')) : null;
        const make = manifestsToRead(found).find(name => MANIFESTS.get(name) === 'make');
        const has = name => !!folders && folders.includes(name);
        const last = name => String(name || '').split('/').pop();
        const pythonDependencies = Array.from(new Set([...(python ? python.dependencies : []), ...parseRequirements(read('requirements.txt'))]));
        const wantsPackages = !!node && (node.dependencies.length > 0 || node.workspaces);
        const repo = foldersAbove(found.dir + '/').find(folder => repositories.includes(folder));
        return {
            ...found,
            name: [parseGoModule(read('go.mod')), node && last(node.name), cargo && cargo.name, python && python.name, app && typeof app.name === 'string' && app.name, last(found.dir)].find(Boolean) || '',
            manager: found.kinds.includes('node') ? packageManager(pkg, found.locks) : '',
            scripts: node ? node.scripts : [],
            dependencies: Array.from(new Set([...(node ? node.dependencies : []), ...pythonDependencies])),
            pythonDependencies,
            targets: make ? makeTargets(read(make)) : [],
            cargo, python, module: goModulePath(read('go.mod')),
            packages: !node ? '' : !wantsPackages ? 'none' : has('node_modules') || above ? 'installed' : folders ? 'missing' : '',
            environment: ['.venv', 'venv'].find(has) || '',
            repo: repo === undefined ? null : repo,
            broken
        };
    }

    // Does the name of a file say something about a project? Then the projects are read again when it appears or changes.
    function isProjectFile(path) {
        const name = clean(path);
        const last = name.split('/').pop();
        return MANIFESTS.has(last) || LOCK_NAMES.has(last) || PROGRAM_NAMES.test(name) || /^Apps\/[^/]+\/manifest\.json$|(?:^|\/)\.code-studio\/run\.json$/.test(name);
    }

    return {
        findProjects, projectOf, projectLabel, packageManager, parsePyproject, parseCargo, parseRequirements, parseGoModule, makeTargets, manifestsToRead, describeProject, isProjectFile, readJSON,
        MAX_BYTES, MAX_PROJECTS
    };
});

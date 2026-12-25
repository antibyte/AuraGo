/* What to do when a tool or the packages of a project are missing. A remedy only names what really works in this kind of
   workspace, with the exact command; it runs after a click and as a run everybody sees. Texts are labels { key, text, vars }
   as in run-model.js. What the tab says about each tool is in tools-list-model.js. Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioToolsModel) and
   under node (tools-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioCommandNeeds, root && root.CodeStudioDebugRemedies);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioToolsModel = api;
})(typeof window !== 'undefined' ? window : null, (NEEDS, DEBUGGERS) => {
    'use strict';

    // The names GET /tools has, and what people call them.
    const TOOLS = {
        go: 'Go', node: 'Node.js', npm: 'npm', pnpm: 'pnpm', yarn: 'yarn', bun: 'bun', python3: 'Python', pytest: 'pytest', uv: 'uv', poetry: 'poetry', cargo: 'Rust', make: 'make',
        git: 'Git', bash: 'bash', docker: 'Docker', wasbas_dev: 'wasbas-dev', dlv: 'Delve', debugpy: 'debugpy', js_debug: 'js-debug'
    };
    // The image AuraGo brings is made anew with these. The others come from the image the user chose, or from nowhere.
    const NEWER_IMAGE = ['wasbas_dev'];

    function label(name, text, vars) { return { key: 'codeStudio.' + name, text, vars: vars || {} }; }

    // The tool of GET /tools a program of a command line belongs to, '' when it is none of them.
    function toolOfProgram(program) {
        const name = String(program || '').split('/').pop();
        const known = { python: 'python3', pip: 'python3', pip3: 'python3', 'wasbas-dev': 'wasbas_dev', npx: 'npm', rustc: 'cargo', gofmt: 'go', gcc: '' };
        if (Object.hasOwn(known, name)) return known[name];
        return Object.hasOwn(TOOLS, name) ? name : '';
    }

    // Whether the packages of this kind are missing: 'node' or 'python'. Unknown is no. project.trouble: see packagesTrouble().
    function lacksPackages(project, kind) {
        if (!project) return false;
        const isMissing = kind === 'node' ? project.packages === 'missing' : project.kinds.includes('python') && !project.environment && project.pythonDependencies.length > 0;
        return isMissing || !!project.trouble && project.trouble.packages === kind;
    }

    // Which packages this command waits for in the project, '' when it can do without. A project can be several things at once.
    function missingPackages(project, command) {
        const kind = NEEDS.packagesOfCommand(command);
        return kind && lacksPackages(project, kind) ? kind : '';
    }

    // The same after a command has not found this program. What make or a script calls is often one of the packages.
    function packagesOfMissing(project, command, program) {
        const kind = missingPackages(project, command);
        if (kind || !program || toolOfProgram(program) || /^(?:gcc|g\+\+|cc|c\+\+|clang|ld|pkg-config|cmake)$/.test(program)) return kind;
        return /^(?:make|(?:ba|z|da)?sh|\.\/\S+)(?:\s|$)/.test(String(command).trim()) ? ['node', 'python'].find(one => lacksPackages(project, one)) || '' : '';
    }

    // What the runs tell about the packages of a project and its files do not. A folder can be there although its installation
    // has failed, and the Python of an environment is a link that leads nowhere after a move or with another image.
    // runs: { task, entry, state, exit_code, dir, program }, the newest first. setups: { node, python }, the entries of the two
    // installations. => { packages: 'node' | 'python', why } or null
    //   why   'unfinished' (the last installation), 'python' (the Python of the environment does not start), 'program'
    function packagesTrouble(project, runs, setups) {
        const told = { node: false, python: false, start: false };
        for (const run of runs) {
            const packages = ['node', 'python'].find(name => run.task && run.entry === setups[name]);
            const exited = run.state === 'exited';
            if (packages && (exited || ['stopped', 'lost'].includes(run.state)) && !told[packages]) {
                if (!exited || run.exit_code !== 0) return { packages, why: 'unfinished' };
                told[packages] = true;
            } else if (exited && !told.python && !told.start && project.environment && run.dir === project.dir && run.program.startsWith(project.environment + '/bin/')) {
                if (run.exit_code === 126 || run.exit_code === 127) return { packages: 'python', why: /\/python[\d.]*$/.test(run.program) ? 'python' : 'program' };
                told.start = true;
            }
        }
        return null;
    }

    /* ---- The commands ---- */

    // Always "install", also with a lock file. "npm ci" would delete node_modules first and refuse as soon as somebody has
    // edited package.json, which is when most people press this button. "npm install" keeps to the lock file while it fits.
    function nodeCommand(project) { return `${project && project.manager || 'npm'} install`; }

    // A Python project gets an environment of its own; nothing goes into the Python of the system. One that is there stays: it
    // only gets the pip it may lack, when uv has made it or a new image has brought another Python. It is emptied and made
    // anew when something went wrong with it before and its Python does not start now either.
    function environmentCommand(project) {
        const folder = project && project.environment;
        if (!folder) return 'python3 -m venv .venv';
        const python = folder + '/bin/python';
        return `{ ${python} -m pip --version || ${python} -m ensurepip${project.trouble && project.trouble.packages === 'python' ? ` || python3 -m venv --clear ${folder}` : ''}; }`;
    }

    // requirements.txt has the exact versions, so it wins. With [build-system] the project itself is a package: "-e ." installs
    // it with all it needs, and its programs. Without, pip would have to guess what belongs to the package and often fails, so
    // only the list in [project] is installed.
    function pythonCommand(project) {
        const python = `${project && project.environment || '.venv'}/bin/python`;
        const tables = project && project.python ? project.python.tables : [];
        const requirements = !!project && project.manifests.includes('requirements.txt');
        const listed = tables.includes('project') && !tables.includes('build-system');
        const install = what => `${environmentCommand(project)} && ${python} ${what}`;
        if (requirements) return install(`-m pip install -r requirements.txt${tables.includes('build-system') ? ' -e .' : ''}`);
        if (!listed) return install('-m pip install -e .');
        return install(`-c "import subprocess, sys, tomllib; wanted = tomllib.load(open('pyproject.toml', 'rb'))['project'].get('dependencies'); `
            + `sys.exit(subprocess.call([sys.executable, '-m', 'pip', 'install', '--', *wanted]) if wanted else 0)"`);
    }

    // An environment with pytest alone would look as if the packages of the project were there.
    function pytestCommand(project) {
        const first = lacksPackages(project, 'python') ? pythonCommand(project) : environmentCommand(project);
        return `${first} && ${project && project.environment || '.venv'}/bin/python -m pip install pytest`;
    }

    // Rust for the home folder: the installer of one version, checked before it runs, with the parts Code Studio uses. rustup
    // checks what it downloads by itself. A new version means new checksums, from the .sha256 file beside each installer.
    const RUSTUP = {
        version: '1.29.4', toolchain: '1.101.0',
        x86_64: 'dd881cd289f588cae10e098b675fe77e2dc66cba7246a2ef2381f33a0f363c13',
        aarch64: '62688ed6e38d7331725d3d7d6029811188350be85d74f07f6edf22929a8a9125'
    };
    const RUST_SETUP = {
        command: `set -eu
x86_64=${RUSTUP.x86_64}
aarch64=${RUSTUP.aarch64}
case "$(uname -m)" in
  x86_64) arch=x86_64 sum=$x86_64 ;;
  aarch64 | arm64) arch=aarch64 sum=$aarch64 ;;
  *) echo "There is no installer for $(uname -m) here." >&2; exit 1 ;;
esac
file="$HOME/.cache/rustup-init-${RUSTUP.version}"
mkdir -p "$HOME/.cache"
curl --fail --proto =https --output "$file" \\
  "https://static.rust-lang.org/rustup/archive/${RUSTUP.version}/$arch-unknown-linux-gnu/rustup-init"
echo "$sum  $file" | sha256sum --check
chmod +x "$file"
"$file" -y --no-modify-path --profile minimal --component rustfmt,clippy --default-toolchain ${RUSTUP.toolchain}`,
        note: label('toolRustNote', 'Downloads about {{download}} MB and then takes about {{space}} MB in your home folder in the workspace. After the workspace is renewed, Rust has to be set up again.', { download: 150, space: 600 })
    };

    /* ---- What helps ---- */

    function packagesText(project, packages) {
        const why = project && project.trouble && project.trouble.packages === packages ? project.trouble.why : '';
        const folder = project && project.environment || '';
        if (why === 'unfinished') return label('toolUnfinished', 'The last installation of the packages did not finish.');
        if (why === 'python') return label('toolPythonBroken', 'The environment in {{folder}} does not start. It is made anew, with the packages of this project.', { folder });
        if (why === 'program') return label('toolPythonProgram', 'A program this project needs is missing in {{folder}}. The packages are installed again.', { folder });
        if (packages === 'node' ? project && project.packages === 'installed' : folder) return label('toolPackagesAgain', 'Installs what has changed in the list of packages.');
        return packages === 'node' ? label('toolNodePackages', 'The packages of this project are not installed yet.')
            : label('toolPythonPackages', 'The packages of this project are not installed yet. They go into a folder of its own, .venv.');
    }

    // tool: a name of GET /tools, 'node-packages' or 'python-packages'. context:
    //   remote      whether the workspace is an SSH server
    //   network     false when the local workspace has no network
    //   outdated    image_outdated of GET /tools
    //   renewable   whether a newer image waits, see container-update.js
    //   project     the one it is needed for
    //   tools       { name: true | false } of GET /tools
    //   setups      { tool: { command, note } } for what goes into the home folder of the local workspace, such as Rust
    //   debuggers   the member debuggers of GET /tools, which only an SSH server has, see debug-remedies.js
    // => { tool, text, note, command, dir, action, offline, words }
    //   text       what is wrong, or what the user can do. A label
    //   note       what one should know before, null when there is nothing
    //   command    for a run of kind "task" in dir, '' when there is none
    //   action     'install' (run command), 'renew' (a newer image waits) or '' (only the text)
    //   offline    true when the command needs a network the workspace does not have: say that first
    //   words      { button, runs, failed } for a command that installs nothing, else null or nothing
    // On an SSH server only the packages of a project and the debuggers are installed from here. How its system gets another
    // program is not guessed.
    function remedyFor(tool, context = {}) {
        const { remote = false, network = null, outdated = false, renewable = false, project = null, tools = {}, setups = {} } = context;
        const dir = project ? project.dir : '';
        const install = (text, command, note = null) => ({ tool, text, note, command, dir, action: 'install', offline: network === false && !remote });
        const say = (text, action = '') => ({ tool, text, note: null, command: '', dir, action, offline: false });
        const name = TOOLS[tool] || tool;
        // The program that would install them can be missing itself.
        const needed = { 'node-packages': project && project.manager || 'npm', 'python-packages': 'python3', pytest: 'python3' }[tool];
        if (needed && tools[needed] === false) return remedyFor(needed, context);
        if (DEBUGGERS.isDebugger(tool)) {
            const { need, ...found } = DEBUGGERS.debuggerRemedy(tool, context);
            return need ? remedyFor(need, context) : { tool, dir: '', ...found };
        }
        if (tool === 'node-packages' || tool === 'python-packages') {
            const packages = tool.replace('-packages', '');
            return install(packagesText(project, packages), packages === 'node' ? nodeCommand(project) : pythonCommand(project));
        }
        if (tool === 'pytest') return install(label('toolPytest', 'pytest is not installed in the environment of this project.'), pytestCommand(project));
        if (remote) return say(tool === 'wasbas_dev' ? label('toolWasbasSource', 'wasbas-dev comes with the source code of AuraGo.') : label('toolInstallServer', 'Install {{name}} on this server.', { name }));
        if (Object.hasOwn(setups, tool)) return { ...install(label('toolSetUp', '{{name}} is not installed yet.', { name }), setups[tool].command, setups[tool].note), dir: '' }; // The home folder is one for all projects.
        if (tool === 'docker') return say(label('toolNoDocker', 'There is no Docker in the local workspace.'));
        if (NEWER_IMAGE.includes(tool) || outdated) return say(label('toolNewerImage', '{{name}} comes with a newer image.', { name }), renewable ? 'renew' : '');
        // npm reads the same package.json. A lock file of another manager says that somebody wants that one.
        if (['pnpm', 'yarn', 'bun'].includes(tool) && project && !project.locks.length) return say(label('toolNpmWorks', '{{name}} is not in the image. npm works here as well.', { name }));
        return say(label('toolNotInImage', 'The image of this workspace has no {{name}}.', { name }));
    }

    return { TOOLS, RUST_SETUP, toolOfProgram, lacksPackages, missingPackages, packagesOfMissing, packagesTrouble, remedyFor };
});

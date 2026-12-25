/* What to do when a tool or the packages of a project are missing. A remedy only names what really works in this kind of
   workspace, with the exact command; it runs after a click and as a run everybody sees. Texts are labels { key, text, vars }
   as in run-model.js. Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioToolsModel) and
   under node (tools-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioToolsModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    // The names GET /tools has, and what people call them.
    const TOOLS = {
        go: 'Go', node: 'Node.js', npm: 'npm', pnpm: 'pnpm', yarn: 'yarn', bun: 'bun', python3: 'Python', pytest: 'pytest', uv: 'uv', poetry: 'poetry', cargo: 'Rust', make: 'make',
        git: 'Git', bash: 'bash', docker: 'Docker', wasbas_dev: 'wasbas-dev', dlv: 'Delve', debugpy: 'debugpy', js_debug: 'js-debug'
    };
    // The image AuraGo brings is made anew with these. The others come from the image the user chose, or from nowhere.
    const NEWER_IMAGE = ['wasbas_dev', 'dlv', 'debugpy', 'js_debug'];

    function label(name, text, vars) { return { key: 'codeStudio.' + name, text, vars: vars || {} }; }

    // The tool of GET /tools a program of a command line belongs to, '' when it is none of them.
    function toolOfProgram(program) {
        const name = String(program || '').split('/').pop();
        const known = { python: 'python3', pip: 'python3', pip3: 'python3', 'wasbas-dev': 'wasbas_dev', npx: 'npm', rustc: 'cargo', gofmt: 'go', gcc: '' };
        if (Object.hasOwn(known, name)) return known[name];
        return Object.hasOwn(TOOLS, name) ? name : '';
    }

    // Which packages a project waits for: 'node', 'python' or ''. Unknown is no.
    function missingPackages(project) {
        if (!project) return '';
        if (project.packages === 'missing') return 'node';
        return project.kinds.includes('python') && !project.environment && project.dependencies.length > 0 ? 'python' : '';
    }

    // One program of the environment of a Python project; without one it is made first.
    function pip(project, what) {
        const environment = project && project.environment;
        return `${environment ? '' : 'python3 -m venv .venv && '}${environment || '.venv'}/bin/python -m pip install ${what}`;
    }

    // tool: a name of GET /tools, 'node-packages' or 'python-packages'. context:
    //   remote     whether the workspace is an SSH server
    //   network    false when the local workspace has no network
    //   outdated   image_outdated of GET /tools
    //   project    the one it is needed for
    //   commands   { tool: command } for what another part knows how to set up, such as Rust
    // => { tool, text, command, dir, action, offline }
    //   text       what is wrong, or what the user can do. A label
    //   command    for a run of kind "task" in dir, '' when there is none
    //   action     'install' (run command), 'renew' (a newer image) or '' (only the text)
    //   offline    true when the command needs a network the workspace does not have: say that first
    function remedyFor(tool, { remote = false, network = null, outdated = false, project = null, commands = {} } = {}) {
        const dir = project ? project.dir : '';
        const install = (text, command) => ({ tool, text, command, dir, action: 'install', offline: network === false && !remote });
        const say = (text, action = '') => ({ tool, text, command: '', dir, action, offline: false });
        const name = TOOLS[tool] || tool;
        if (tool === 'node-packages') return install(label('toolNodePackages', 'The packages of this project are not installed yet.'), `${project && project.manager || 'npm'} install`);
        if (tool === 'python-packages') {
            const what = project && project.manifests.includes('requirements.txt') ? '-r requirements.txt' : '-e .';
            return install(label('toolPythonPackages', 'The packages of this project are not installed yet. They go into a folder of its own, .venv.'), pip(project, what));
        }
        if (tool === 'pytest') return install(label('toolPytest', 'pytest is not installed in the environment of this project.'), pip(project, 'pytest'));
        if (Object.hasOwn(commands, tool)) return install(label('toolSetUp', '{{name}} is not installed yet.', { name }), commands[tool]);
        if (remote) return say(tool === 'wasbas_dev' ? label('toolWasbasSource', 'wasbas-dev comes with the source code of AuraGo.') : label('toolInstallServer', 'Install {{name}} on this server.', { name }));
        if (tool === 'docker') return say(label('toolNoDocker', 'There is no Docker in the local workspace.'));
        if (NEWER_IMAGE.includes(tool) || outdated) return say(label('toolNewerImage', '{{name}} comes with a newer image.', { name }), 'renew');
        // npm reads the same package.json. A lock file of another manager says that somebody wants that one.
        if (['pnpm', 'yarn', 'bun'].includes(tool) && project && !project.locks.length) return say(label('toolNpmWorks', '{{name}} is not in the image. npm works here as well.', { name }));
        return say(label('toolNotInImage', 'The image of this workspace has no {{name}}.', { name }));
    }

    return { TOOLS, toolOfProgram, missingPackages, remedyFor };
});

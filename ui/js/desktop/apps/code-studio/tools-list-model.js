/* What the tab "Tools" says: which programs a project needs, and what each program of the workspace is for, in words for
   somebody who has never heard its name.
     needsOf(project, tools)                    [{ id, name, purpose, tool | packages, there }], in the order in which they are needed
     toolGroups({ tools, remote, image })       [{ id, title, rows: [{ id, name, purpose, example, there }] }]
   tools is the answer of GET /tools, there is true, false or null while nobody knows. Texts are labels { key, text, vars }. What
   helps when one is missing says tools-model.js. Pure functions without DOM access. Runs in the code-studio bundle
   (window.CodeStudioToolsList, behind tools-model.js) and under node (tools-list-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioToolsModel);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioToolsList = api;
})(typeof window !== 'undefined' ? window : null, TOOLS_MODEL => {
    'use strict';

    function label(name, text, vars) { return { key: 'codeStudio.' + name, text, vars: vars || {} }; }

    // The image AuraGo brings has these besides those the server looks for. In another image nobody knows.
    const BUNDLED = { pip: 'pip, venv', tsx: 'tsx', tsc: 'TypeScript', gcc: 'gcc' };
    const OWN_IMAGE = /^ghcr\.io\/antibyte\/aurago-code-studio(?:[:@]|$)/;

    // id: [purpose, example]. An example can be typed as it is; the two debuggers without one are started by Code Studio.
    const ABOUT = {
        node: ['toolForNode', 'Runs JavaScript outside of the browser: servers, scripts and building web pages.', 'node server.js'],
        go: ['toolForGo', 'Turns Go code into a program and starts it.', 'go run .'],
        python3: ['toolForPython', 'Runs Python programs, from a small script to a web server.', 'python3 main.py'],
        cargo: ['toolForRust', 'Builds and starts Rust programs and fetches the packages they use.', 'cargo run'],
        wasbas_dev: ['toolForWasbas', 'Checks and starts WasBas programs.', 'wasbas-dev run .'],
        npm: ['toolForNpm', 'Fetches the packages of a JavaScript project and starts its scripts.', 'npm install'],
        pnpm: ['toolForPnpm', 'Does the same as npm, but faster and with less space on the disk.', 'pnpm install'],
        yarn: ['toolForYarn', 'Does the same as npm. Some projects ask for it.', 'yarn install'],
        bun: ['toolForBun', 'Runs JavaScript and fetches packages, all in one. Some projects ask for it.', 'bun install'],
        pip: ['toolForPip', 'Fetch packages for Python and keep them in a folder of the project.', 'python3 -m venv .venv'],
        uv: ['toolForUv', 'Does the same as pip and venv, but much faster. Some projects ask for it.', 'uv sync'],
        poetry: ['toolForPoetry', 'Looks after the packages of a Python project. Some projects ask for it.', 'poetry install'],
        make: ['toolForMake', 'Carries out the tasks a project has written down in its Makefile, such as building and testing.', 'make'],
        tsx: ['toolForTsx', 'Starts a TypeScript file right away.', 'tsx main.ts'],
        tsc: ['toolForTsc', 'Checks TypeScript code and turns it into JavaScript.', 'tsc --noEmit main.ts'],
        gcc: ['toolForGcc', 'Turns C code into a program.', 'gcc main.c -o main'],
        pytest: ['toolForPytest', 'Runs the tests of a Python project and says what is wrong.', 'python3 -m pytest'],
        git: ['toolForGit', 'Remembers every version of your files and exchanges them with others.', 'git status'],
        bash: ['toolForBash', 'Understands the commands you type in the terminal.', 'bash script.sh'],
        docker: ['toolForDocker', 'Starts programs that are packed together with everything they need.', 'docker compose up'],
        dlv: ['toolForDelve', 'Stops a Go program at any line, so that you can look inside.', 'dlv debug .'],
        debugpy: ['toolForDebugpy', 'Stops a Python program at any line, so that you can look inside.', ''],
        js_debug: ['toolForJsDebug', 'Stops a JavaScript or TypeScript program at any line, so that you can look inside.', '']
    };
    const GROUPS = [
        ['languages', label('toolsLanguages', 'Programming languages'), ['node', 'go', 'python3', 'cargo', 'wasbas_dev']],
        ['packages', label('toolsPackages', 'Fetching packages'), ['npm', 'pnpm', 'yarn', 'bun', 'pip', 'uv', 'poetry']],
        ['build', label('toolsBuild', 'Building and testing'), ['make', 'tsx', 'tsc', 'gcc', 'pytest']],
        ['work', label('toolsWork', 'Git, terminal and containers'), ['git', 'bash', 'docker']],
        ['debug', label('toolsDebug', 'Finding bugs'), ['dlv', 'debugpy', 'js_debug']]
    ];

    function isThere(tools, id) { return typeof (tools || {})[id] === 'boolean' ? tools[id] : null; }

    function describe(id, there) {
        const [name, text, example] = ABOUT[id];
        return { id, name: BUNDLED[id] || TOOLS_MODEL.TOOLS[id] || id, purpose: label(name, text), example, there };
    }

    // What is there comes first, in the order above.
    function toolGroups({ tools = {}, remote = false, image = '' } = {}) {
        const bundled = !remote && OWN_IMAGE.test(String(image || ''));
        return GROUPS.map(([id, title, ids]) => {
            const rows = ids.map(tool => describe(tool, Object.hasOwn(BUNDLED, tool) ? bundled || null : isThere(tools, tool))).filter(row => row.there !== null);
            return { id, title, rows: [...rows.filter(row => row.there), ...rows.filter(row => !row.there)] };
        }).filter(group => group.rows.length);
    }

    function packagesOf(project) {
        if (project.kinds.includes('node') && project.packages && project.packages !== 'none') return { packages: 'node', there: project.packages === 'installed' };
        if (project.kinds.includes('python') && project.pythonDependencies.length) return { packages: 'python', there: !TOOLS_MODEL.lacksPackages(project, 'python') };
        return null;
    }

    // A desktop app needs no program to be published, and Git is there for every project.
    function needsOf(project, tools) {
        if (!project) return [];
        const kinds = { node: ['node', project.manager || 'npm'], go: ['go'], python: ['python3'], rust: ['cargo'], wasbas: ['wasbas_dev'], make: ['make'], compose: ['docker'] };
        const ids = Array.from(new Set(project.kinds.flatMap(kind => (Object.hasOwn(kinds, kind) ? kinds[kind] : []))));
        const needs = ids.map(id => ({ ...describe(id, isThere(tools, id)), tool: id }));
        const packages = packagesOf(project);
        return packages ? [...needs, { id: 'packages', name: label('toolProjectPackages', 'Packages'), purpose: label('toolForPackages', 'Code of others that this project builds on.'), example: '', ...packages }] : needs;
    }

    return { toolGroups, needsOf };
});

/* What to do when a debugger is missing on the computer of the workspace. remedyFor() of tools-model.js asks here for dlv, debugpy
   and js_debug, so the Debug view and the list of the tools say the same.
     debuggerRemedy(tool, context) -> { need } a tool that has to be there first, or { text, note, command, action, offline, words, recheck }
       context   { remote, network, outdated, renewable, tools, debuggers } as for remedyFor(). debuggers is that member of
                 GET /tools: an SSH server names the commands for itself
       words     { button, runs, failed } when the command repairs something instead of installing it, else null
     isDebugger(tool)
   Local images get the commands from here. They are those of the server (code_studio_debug_adapters.go) with the
   versions of the image; ui/code_studio_debug_missing_contract_test.go compares all of it. A new version needs its checksum.
   Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioDebugRemedies) and under node. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugRemedies = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const VERSIONS = { dlv: 'v1.28.0', debugpy: '1.8.23', js_debug: '1.151.0' };
    const SHA256 = {
        debugpy: '3de923cdca73124a59f380cef34fbfd7c04d1b9640128247551959f85a9c9813',
        js_debug: 'e106f4b93e28240a6d02587709c9b243b866f0fa4a2db3fc44d6e7f69bef27d4'
    };
    // What people call them, and the language they are for.
    const DEBUGGERS = { dlv: ['Go', 'Delve'], debugpy: ['Python', 'debugpy'], js_debug: ['Node', 'js-debug'] };

    const label = (name, text, vars) => ({ key: 'codeStudio.' + name, text, vars: vars || {} });

    // One line for any shell. What was there before goes only when the new one is complete and has passed its check, and nobody
    // but the user can write what is made.
    const line = (...steps) => `sh -c 'umask 022; d="$HOME/.local/share/aurago"; ${steps.join(' && ')}'`;
    const INSTALLS = {
        dlv: {
            needs: ['go'],
            command: line('mkdir -p "$d/bin"', `PATH="$PATH:/usr/local/go/bin" GOSUMDB=sum.golang.org GOBIN="$d/bin" go install github.com/go-delve/delve/cmd/dlv@${VERSIONS.dlv}`)
        },
        debugpy: {
            needs: ['python3'],
            command: line('mkdir -p "$d"', 'rm -rf "$d/debugpy.new"', `echo "debugpy==${VERSIONS.debugpy} --hash=sha256:${SHA256.debugpy}" >"$d/debugpy.txt"`,
                'python3 -m pip install --require-hashes --only-binary :all: --no-deps --target "$d/debugpy.new" -r "$d/debugpy.txt"',
                'rm -rf "$d/debugpy" "$d/debugpy.txt"', 'mv "$d/debugpy.new" "$d/debugpy"')
        },
        js_debug: {
            needs: ['node', 'curl'],
            command: line('rm -rf "$d/js-debug.new"', 'mkdir -p "$d/js-debug.new"', 'cd "$d/js-debug.new"',
                `curl -fsSL -o js-debug.tar.gz https://github.com/microsoft/vscode-js-debug/releases/download/v${VERSIONS.js_debug}/js-debug-dap-v${VERSIONS.js_debug}.tar.gz`,
                `echo "${SHA256.js_debug}  js-debug.tar.gz" | if command -v sha256sum >/dev/null; then sha256sum -c -; else shasum -a 256 -c -; fi`,
                'tar -xzof js-debug.tar.gz', 'chmod -R go-w js-debug', 'rm -rf "$d/js-debug"', 'mv js-debug "$d/js-debug"', 'cd "$d"', 'rm -rf js-debug.new')
        }
    };

    const isDebugger = tool => Object.hasOwn(DEBUGGERS, tool);
    const whereNote = () => label('debugInstallWhere', 'Everything goes into ~/.local/share/aurago. Delete that folder to remove it.');

    // It is there, but somebody else could have changed what would be started with the rights of the user.
    function refusedRemedy({ reason, path, command = '' }) {
        const vars = { path };
        const said = {
            link: label('debugFolderLink', '“{{path}}” is a link. Code Studio starts debuggers only from folders of your own.', vars),
            owner: label('debugFolderOwner', '“{{path}}” belongs to another user, so the debugger in there is not started.', vars),
            writable: label('debugFolderWritable', 'Other users can change “{{path}}”, so the debugger in there is not started.', vars)
        }[reason] || label('debugFolderUnchecked', 'Whether other users can change “{{path}}” could not be checked, so the debugger in there is not started.', vars);
        if (reason !== 'writable' || !command) return { text: said, note: null, command: '', action: '', offline: false, words: null };
        return {
            text: said, note: label('debugRepairNote', 'This command takes the right to change it away from everybody but you.'), command, action: 'install', offline: false,
            words: {
                button: label('debugRepair', 'Correct the permissions'), runs: label('debugRepairs', 'The permissions are being corrected…'), failed: label('debugRepairFailed', 'The permissions could not be corrected.')
            }
        };
    }

    function debuggerRemedy(tool, { remote = false, network = null, outdated = false, renewable = false, tools = {}, debuggers = null } = {}) {
        const [language, name] = DEBUGGERS[tool];
        const vars = { language, name };
        const say = (text, action = '') => ({ text, note: null, command: '', action, offline: false, words: null });
        if (!remote && outdated && renewable) return say(label('renewOld', 'This workspace uses an older image. The debuggers are missing.'), 'renew');
        const adapters = debuggers && debuggers.adapters || {};
        const own = remote ? adapters[tool] : INSTALLS[tool];
        const refused = remote && debuggers && (debuggers.refused || own && own.refused);
        if (refused) return refusedRemedy(refused);
        const need = own && (own.needs || []).find(other => tools[other] === false);
        if (need) return { need };
        const text = remote ? label('debugServerLacks', 'The debugger for {{language}} ({{name}}) is missing on this server.', vars) : label('debugImageLacks', 'The image of this workspace has no debugger for {{language}} ({{name}}).', vars);
        // An older AuraGo says nothing about the way there.
        if (!own || !own.command) return say(text);
        return { text, note: whereNote(), command: own.command, action: 'install', offline: !remote && network === false, recheck: !remote && outdated, words: null };
    }

    return { VERSIONS, SHA256, INSTALLS, isDebugger, debuggerRemedy };
});

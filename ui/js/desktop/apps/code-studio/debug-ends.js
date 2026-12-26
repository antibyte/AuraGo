/* How a debugged program can end, what that means and what makes sense next.
     endOf(facts) -> end          { kind, code, tone, next, tool, refused, detail, output, exitCode, crashed, ran }
       facts   close    { code, reason, cause } of the root socket. cause: a code of the page, when it knows more than the browser
               ran      did the program run? started: has the adapter said that it started it, or that it has ended?
               wish     'stop' when the user has ended it
               refusal  { text, code } of the launch, or null
               notices  [{ code, data, text }], what the bridge has said about the session, the newest last
               adapter, output (what was written before the program ran), exitCode, crashed
       kind    'exit'     it has ended by itself, with exitCode or null when nobody knows it, and crashed when its last words say so
               'stopped'  the user has ended it
               'failed'   it never ran
               'lost'     it ran, and something else has ended it
       code    '' for an ordinary end
       next    what to offer, the first one first: the names of runActionText(), and 'run' without the debugger, 'workspace' start
               it, 'programs' end one of the others first, 'problems' the first error, 'install' the debugger, 'reload' the page
     endLabel(end) -> { key, text, vars } or null for an ordinary end. Where another part has the sentence, { general, code }:
                                  general is 'errors' for errorText() or 'workspace' for workspaceErrorText()
     noticeLabel(code) -> label or null    for a notice of the bridge while the program goes on
     isNotice(code) -> bool       the session goes on after it
     closeCode(close) -> code     what the number of a close frame means without a word of the bridge
     ENDS                         every code -> { tone, next }
   Codes: CONTRACTS.md, "Debugger", "Access and requests" and "Workspaces and their connection"; a Go test compares them with the
   server. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugEnds = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const TEXTS = {
        debugger_missing: '{{tool}} is not installed in this workspace. Without it, programs of this language cannot be debugged.',
        debugger_folder_unsafe: '{{tool}} is installed on this computer, but other people could have changed it there. Code Studio does not start it.',
        debugger_limit: 'At most two programs of a workspace can be debugged at the same time, and four in all. End one of them first.',
        debugger_processes: 'The debugger is connected to eight processes of this program. The others run without it.',
        debugger_start_failed: 'The debugger could not be started.',
        debugger_launch_failed: 'The debugger could not start the program. The debug console says why.',
        start_timeout: 'The debugger did not start in time. The workspace may be busy; try again.',
        debugger_session_open: 'This debug session is already open in another window.',
        debugger_parent_unknown: 'The program of this process is no longer being debugged.',
        debugger_ended: 'The debugger ended unexpectedly. Start it again.',
        debugger_message_invalid: 'Code Studio and the debugger did not understand each other. Reload Code Studio.',
        debugger_message_too_large: 'The debugger sent more than 8 MB at once. Look at a smaller part of the value.',
        debugger_attach_refused: 'Code Studio debugs only programs it starts itself.',
        debugger_launch_invalid: 'The debugger does not accept this launch entry. The debug console says what is wrong.',
        debugger_ptrace_blocked: 'This workspace does not let Delve control the program (ptrace is blocked). You can still run it without the debugger.',
        debugger_leftovers: 'Parts of an earlier program are still running and could not be ended.',
        time_limit: 'The debugger was ended because it ran for 4 hours.',
        server_shutdown: 'The debugger was ended because AuraGo is shutting down.',
        desktop_readonly: 'The desktop is read-only. Programs cannot be debugged.',
        desktop_disabled: 'The desktop is switched off.',
        code_studio_disabled: 'Code Studio is switched off.',
        docker_disabled: 'Docker is switched off. The local workspace needs it.',
        docker_readonly: 'Docker is read-only. The local workspace cannot run programs.',
        cwd_not_found: 'The folder of the project does not exist any more.',
        connection_lost: 'The connection to the workspace was lost. The program is ended as soon as the workspace answers again.',
        ssh_unreachable: 'The SSH host does not answer.',
        ssh_sessions_busy: 'The SSH host allows no more connections. Close a terminal or a run and try again.',
        container_stopped: 'The container of the workspace was stopped.',
        container_changed: 'The container of the workspace was replaced or stopped. Try again.',
        port_refused: 'The debugger started but takes no connection. Try again.',
        port_forwarding_disabled: 'The SSH server does not allow port forwarding (AllowTcpForwarding). Go programs cannot be debugged without it, Python and Node programs can.',
        socket_forwarding_disabled: 'The SSH server does not forward Unix sockets (AllowStreamLocalForwarding). On this system, Go programs cannot be debugged without that, Python and Node programs can.',
        tunnel_unavailable: 'The connection to the debugger could not be opened. The image of a local workspace needs Python 3 for it.',
        ssh_key_unusable: 'The stored key for this computer cannot be read. Add it again in Quick Connect.',
        invalid_request: 'AuraGo did not accept the request of the debugger. Reload Code Studio.',
        invalid_workspace: 'AuraGo did not accept the request of the debugger. Reload Code Studio.',
        not_a_directory: 'The folder of this workspace does not exist any more.',
        forbidden_origin: 'AuraGo did not accept the address of this page. Open Code Studio through the usual address.',
        // Codes of the page
        build_failed: 'The code could not be compiled.',
        program_missing: 'This workspace has no program “{{tool}}”, so nothing was started.',
        offline: 'The connection to AuraGo was lost. The program was ended.',
        settings_changed: 'The settings have changed. The program was ended.',
        unauthorized: 'You are signed out. The program was ended.',
        access_ended: 'You may not debug here any more. The program was ended.',
        launch_too_large: 'The launch entry is too long for the debugger.',
        socket_blocked: 'AuraGo answers, but the connection to the debugger does not open. A proxy in between may not let WebSockets through.',
        unexplained: 'The debugger has ended, and Code Studio does not know why ({{code}}).'
    };
    // debugpy itself runs with it, so a python3 is there.
    const PYTHON_NAME = 'Python is called “python3” here. There is no program “python”.';
    // About the other computer. workspace-errors.js has the words, with its name.
    const WORKSPACE = new Set(['ssh_auth_failed', 'ssh_access_invalid', 'unknown_host_key', 'host_key_mismatch', 'sftp_unavailable', 'device_not_found',
        'inventory_unavailable', 'remote_scope_required', 'workspace_not_found']);
    // The same before the program ran: nothing was ended then.
    const BEFORE = {
        offline: 'AuraGo does not answer. The program was not started.',
        settings_changed: 'The settings have changed. The program was not started.',
        unauthorized: 'You are signed out. The program was not started.',
        access_ended: 'You may not debug here. The program was not started.',
        unexplained: 'The program could not be debugged, and Code Studio does not know why ({{code}}).'
    };

    const end = (tone, ...next) => ({ tone, next });
    const ENDS = {
        debugger_missing: end('warning', 'install', 'run'),
        debugger_folder_unsafe: end('warning', 'install', 'run'),
        debugger_limit: end('warning', 'programs', 'retry'),
        debugger_processes: end('info'),
        debugger_start_failed: end('danger', 'retry', 'run'),
        debugger_launch_failed: end('danger', 'run', 'entry'),
        start_timeout: end('danger', 'retry', 'run'),
        debugger_session_open: end('warning', 'retry'),
        debugger_parent_unknown: end('info'),
        debugger_ended: end('danger', 'again'),
        debugger_message_invalid: end('danger', 'again', 'reload'),
        debugger_message_too_large: end('warning'),
        debugger_attach_refused: end('danger', 'entry'),
        debugger_launch_invalid: end('danger', 'entry'),
        debugger_ptrace_blocked: end('warning', 'run'),
        debugger_leftovers: end('warning'),
        time_limit: end('info', 'again'),
        server_shutdown: end('warning', 'again'),
        build_failed: end('danger', 'problems', 'fix'),
        program_missing: end('danger', 'entry'),
        offline: end('danger', 'again'),
        settings_changed: end('warning', 'again'),
        launch_too_large: end('danger', 'entry'),
        socket_blocked: end('danger', 'retry', 'run'),
        unexplained: end('danger', 'again'),
        // The access has ended. A button could not change that, except for the login.
        unauthorized: end('danger', 'sign-in'),
        access_ended: end('warning'),
        desktop_readonly: end('warning'),
        desktop_disabled: end('warning'),
        code_studio_disabled: end('warning'),
        docker_disabled: end('warning'),
        docker_readonly: end('warning'),
        remote_scope_required: end('warning'),
        forbidden_origin: end('danger'),
        // The workspace
        cwd_not_found: end('danger', 'entry'),
        not_a_directory: end('danger', 'entry'),
        workspace_timeout: end('danger', 'retry'),
        connection_lost: end('danger', 'again'),
        container_stopped: end('danger', 'workspace'),
        container_changed: end('danger', 'again'),
        container_not_running: end('danger', 'workspace'),
        container_replace_needed: end('warning', 'workspace'),
        container_busy: end('warning', 'retry'),
        container_inspect_failed: end('danger', 'retry'),
        container_start_failed: end('danger', 'workspace'),
        docker_host_changed: end('warning', 'retry'),
        image_pull_failed: end('danger', 'workspace'),
        workspace_unavailable: end('danger', 'retry'),
        workspace_failed: end('danger', 'retry'),
        workspace_not_found: end('danger'),
        invalid_workspace: end('danger', 'reload'),
        invalid_path: end('danger', 'entry'),
        invalid_request: end('danger', 'reload'),
        not_available: end('warning', 'run'),
        shutting_down: end('warning', 'retry'),
        interrupted: end('warning', 'retry'),
        ssh_unreachable: end('danger', 'retry'),
        ssh_connection_lost: end('danger', 'retry'),
        ssh_sessions_busy: end('warning', 'retry'),
        ssh_auth_failed: end('danger', 'reconnect'),
        ssh_access_invalid: end('danger'),
        ssh_key_unusable: end('danger'),
        unknown_host_key: end('warning', 'reconnect'),
        host_key_mismatch: end('danger'),
        sftp_unavailable: end('danger', 'retry'),
        device_not_found: end('danger'),
        inventory_unavailable: end('danger', 'retry'),
        port_refused: end('danger', 'retry'),
        port_timeout: end('danger', 'retry'),
        port_forwarding_disabled: end('warning', 'run'),
        socket_forwarding_disabled: end('warning', 'run'),
        tunnel_unavailable: end('danger', 'run')
    };

    // The bridge says these and goes on.
    const NOTICES = new Set(['debugger_ptrace_blocked', 'debugger_leftovers', 'debugger_message_too_large', 'debugger_processes', 'debugger_parent_unknown']);
    const isNotice = code => NOTICES.has(code);

    // What the server says when a setting ends the access. It sends the sentence and no code.
    const FORBIDDEN = {
        'The desktop is switched off.': 'desktop_disabled', 'Code Studio is switched off.': 'code_studio_disabled', 'The desktop is read-only.': 'desktop_readonly',
        'Docker is switched off.': 'docker_disabled', 'Docker is read-only.': 'docker_readonly'
    };

    function closeCode({ code, reason = '' }) {
        switch (code) {
            case 1000: return '';
            case 1001: case 1005: case 1006: return 'offline';
            case 1003: case 1007: case 1009: return 'debugger_message_invalid';
            case 1008: return 'time_limit';
            case 1011: return 'debugger_ended';
            case 1012: return 'settings_changed';
            case 4401: return 'unauthorized';
            case 4403: return Object.hasOwn(FORBIDDEN, reason) ? FORBIDDEN[reason] : 'access_ended';
            case 4404: return 'debugger_missing';
            case 4429: return 'debugger_limit';
            case 4500: return 'debugger_start_failed';
            default: return 'unexplained';
        }
    }

    // The number of a close frame about the access is worth more than what was said before it.
    const ABOUT_ACCESS = [1012, 4401, 4403];

    // debugpy names a program that is not there only in an error of the system.
    const NO_PROGRAM = /Failed to spawn launcher: \[Errno 2\] .*'([^']+)'/;

    function endOf(facts) {
        const { close, ran = false, started = false, wish = '', refusal = null, notices = [], adapter = '', output = '', exitCode = null, crashed = false } = facts;
        const result = (kind, code, more = {}) => {
            const rule = Object.hasOwn(ENDS, code) ? ENDS[code] : ENDS.unexplained;
            return { kind, code, tone: rule.tone, next: rule.next, tool: '', refused: null, detail: '', output: kind === 'failed' ? output : '', exitCode: null, crashed: false, ran, ...more };
        };
        if (wish === 'stop') return result('stopped', '', { tone: 'info', next: ['again'] });
        // Its sentence points to the output, so there has to be a word of the reason.
        const launchFailed = reason => (reason.trim() || output.trim() ? 'debugger_launch_failed' : 'debugger_start_failed');
        const blocked = notices.some(notice => notice.code === 'debugger_ptrace_blocked');
        if (refusal) {
            const [, program = ''] = adapter === 'python' && NO_PROGRAM.exec(refusal.text) || [];
            if (program && !refusal.code) return result('failed', 'program_missing', { tool: program, detail: refusal.text });
            // Delve calls it "Build error", which stands beside the words of the compiler in the output.
            const own = refusal.code || (adapter === 'go' && /\bbuild error\b/i.test(refusal.text) ? 'build_failed' : blocked ? 'debugger_ptrace_blocked' : launchFailed(refusal.text));
            return result('failed', own, { detail: refusal.text });
        }
        const said = notices.filter(notice => !isNotice(notice.code)).at(-1);
        const kind = ran || started ? 'lost' : 'failed';
        if (close.code === 1000) {
            if (!ran && !started) return result('failed', said ? said.code : launchFailed(''));
            const good = exitCode === null ? !crashed : exitCode === 0;
            return result('exit', '', { tone: good ? 'info' : 'warning', next: good ? ['again'] : ['again', 'fix'], exitCode, crashed: crashed && !good });
        }
        if (close.cause) return result(kind, close.cause, { detail: close.reason || '' });
        if (said && !ABOUT_ACCESS.includes(close.code)) {
            const data = said.data || {};
            return result(kind, said.code, { tool: String(data.tool || ''), refused: data.refused || null, detail: close.reason || '' });
        }
        const code = closeCode(close);
        return result(kind, code, { detail: code === 'unexplained' ? `${close.code} ${close.reason || ''}`.trim() : close.reason || '' });
    }

    const labelOf = (code, vars) => ({ key: `codeStudio.debugError_${code}`, text: TEXTS[code], vars });

    function endLabel(end) {
        if (!end || !end.code) return null;
        if (end.code === 'program_missing' && end.tool === 'python') return { key: 'codeStudio.toolPythonName', text: PYTHON_NAME, vars: {} };
        const vars = { tool: end.tool || 'debugger', code: end.code === 'unexplained' ? end.detail : end.code };
        if (end.kind === 'failed' && Object.hasOwn(BEFORE, end.code)) return { key: `codeStudio.debugNotStarted_${end.code}`, text: BEFORE[end.code], vars };
        if (Object.hasOwn(TEXTS, end.code)) return labelOf(end.code, vars);
        if (Object.hasOwn(ENDS, end.code)) return { general: WORKSPACE.has(end.code) ? 'workspace' : 'errors', code: end.code };
        return end.kind === 'failed' ? { key: 'codeStudio.debugNotStarted_unexplained', text: BEFORE.unexplained, vars } : labelOf('unexplained', vars);
    }

    function noticeLabel(code) { return isNotice(code) ? labelOf(code, {}) : null; }

    return { endOf, endLabel, noticeLabel, isNotice, closeCode, ENDS, TEXTS, BEFORE, FORBIDDEN };
});

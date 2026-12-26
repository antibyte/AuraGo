/* What there is to say about a run: whether it lasts, how it ended and what can be done about it. Texts are labels
   { key, text, vars } for tr(); vars can hold labels and numbers, runText() of run-words.js makes one sentence of it. Pure
   functions without DOM access. Runs in the code-studio bundle (window.CodeStudioRuns, behind run-codes.js and hidden-signs.js) and under node
   (run-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioRunCodes, root && root.CodeStudioHiddenSigns);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioRuns = api;
})(typeof window !== 'undefined' ? window : null, (CODES, SIGNS) => {
    'use strict';

    const SECOND = 1000;
    const MINUTE = 60 * SECOND;
    const HOUR = 60 * MINUTE;
    const SIGNALS = { 1: 'SIGHUP', 2: 'SIGINT', 3: 'SIGQUIT', 4: 'SIGILL', 6: 'SIGABRT', 7: 'SIGBUS', 8: 'SIGFPE', 9: 'SIGKILL', 11: 'SIGSEGV', 13: 'SIGPIPE', 14: 'SIGALRM', 15: 'SIGTERM' };

    function label(name, text, vars) { return { key: 'codeStudio.' + name, text, vars: vars || {} }; }

    // One word that a shell reads as it stands, whatever is in it.
    function shellQuote(text) { return "'" + String(text == null ? '' : text).replaceAll("'", "'\"'\"'") + "'"; }

    // A name from a manifest, a program or a server as one short line. Signs that nobody sees could turn it around or hide a part
    // of it, so each of them is a point there (hidden-signs.js).
    function cleanLabel(text, max = 60) {
        const all = String(text == null ? '' : text).slice(0, 4096).replace(/[\t\n\v\f\r\x85\u2028\u2029]+/g, ' ');
        const line = (/^[ -~]*$/.test(all) ? all : SIGNS.mark(all).text).replace(/\s+/g, ' ').trim();
        const signs = Array.from(line);
        return signs.length > max ? signs.slice(0, max - 1).join('').trimEnd() + '…' : signs.join('');
    }

    // A name that is there and that nobody can see.
    function isNameless(text) { return !!text && !SIGNS.without(text).trim(); }

    function isActive(run) { return !!run && run.state === 'running'; }

    // Processes that outlived the run, or could not be looked for.
    function isIncomplete(run) { return !!run && (run.reason_code === 'stop_incomplete' || !!(run.left && run.left.count > 0)); }

    // It has ended as far as the server knows, but something of it may go on, with its port and its files.
    const SURELY_ENDED = ['exit_unknown', 'server_shutdown', 'container_stopped', 'container_not_running', 'container_changed'];
    function mayGoOn(run) {
        if (!run || isActive(run)) return false;
        const code = String(run.reason_code || '');
        return isIncomplete(run) || /connection_lost$/.test(code) || (run.state === 'lost' && !SURELY_ENDED.includes(code));
    }

    // The run belongs to this entry. key: entryKey() of run-entries.js.
    function sameEntry(run, key) { return !!run && !!key && run.kind !== 'clone' && run.entry === key; }

    /* ---- Time ---- */

    function millis(time) {
        const value = typeof time === 'number' ? time : Date.parse(time || '');
        return Number.isFinite(value) ? value : NaN;
    }

    // How long the run lasts or lasted, NaN when nobody knows.
    function lasted(run, now) {
        const end = isActive(run) ? now : millis(run && run.ended_at);
        const took = end - millis(run && run.started_at);
        return Number.isFinite(took) ? Math.max(0, took) : NaN;
    }

    // coarse: for a time that goes on and is not written anew every second.
    function duration(ms, { coarse = false } = {}) {
        const took = Math.max(0, Number(ms) || 0);
        if (took < 59500) {
            const seconds = coarse || took >= 9950 ? Math.round(took / SECOND) : Math.round(took / 100) / 10;
            return label('runSeconds', '{{seconds}} s', { seconds });
        }
        if (took < HOUR) {
            const whole = Math.round(took / SECOND);
            const [minutes, seconds] = [Math.floor(whole / 60), whole % 60];
            if (minutes < 60) {
                return coarse || !seconds || minutes >= 10 ? label('runMinutes', '{{minutes}} min', { minutes }) : label('runMinutesSeconds', '{{minutes}} min {{seconds}} s', { minutes, seconds });
            }
        }
        const minutes = Math.round(took / MINUTE);
        const hours = Math.floor(minutes / 60);
        return minutes % 60 ? label('runHoursMinutes', '{{hours}} h {{minutes}} min', { hours, minutes: minutes % 60 }) : label('runHours', '{{hours}} h', { hours });
    }

    /* ---- How it ended ---- */

    // The last part of a folder, or the first word of a command: what a sentence about something missing names.
    function folderName(run) {
        const cwd = String(run.cwd || '').replace(/\/+$/, '');
        return cwd.split('/').pop() || cwd || '/';
    }

    // The program a command starts, '' when the shell decides that. Assignments before it are no program.
    function programOf(run) {
        if (run && Array.isArray(run.argv) && run.argv.length) return String(run.argv[0]);
        const words = String(run && run.command || '').trim().split(/\s+/);
        const program = words.find(word => !/^[A-Za-z_][A-Za-z0-9_]*=[^'"`$(]*$/.test(word)) || '';
        return /^[\w./@+-]+$/.test(program) ? program : '';
    }

    // Why something is left. A run that still counts as running can be stopped again, an ended one when the server says so.
    function leftDetail(run) {
        const count = run.left && Number(run.left.count) || 0;
        if (!count) return label('runLeftUnknown', 'Whether everything has ended could not be checked.');
        const why = {
            other_user: ['runLeftOtherUser', 'It belongs to another user, for example after sudo.', 'They belong to another user, for example after sudo.'],
            device: ['runLeftDevice', 'It waits for a disk or a network share that does not answer.', 'They wait for a disk or a network share that does not answer.']
        }[run.left.why] || ['runLeftFailed', 'It could not be ended.', 'They could not be ended.'];
        const [name, one, many] = why;
        return count === 1 ? label('runLeftOne', '1 process is left. {{why}}', { why: label(name + 'One', one) })
            : label('runLeft', '{{count}} processes are left. {{why}}', { count, why: label(name, many) });
    }

    function runningView(run, now) {
        const since = lasted(run, now);
        if (run.stopping) return { state: 'stopping', tone: '', icon: 'loading', word: label('runStopping', 'Stopping…'), actions: [] };
        const word = Number.isNaN(since) ? label('runRunning', 'Running') : label('runRunningFor', 'Running for {{time}}', { time: duration(since, { coarse: true }) });
        if (isIncomplete(run)) return { state: 'running', tone: 'warning', icon: 'warning', word: CODES.codeLabel('stop_incomplete', 'run'), detail: leftDetail(run), actions: ['stop-again'] };
        return { state: 'running', tone: 'success', icon: 'run', word, actions: ['stop'] };
    }

    // after: the word with the time, or without it when the time is not known.
    function withTime(took, name, text, plain, vars) {
        return Number.isNaN(took) ? label(name + 'Plain', plain, vars) : label(name, text, { ...vars, time: duration(took) });
    }

    function exitView(run, took, memoryMB) {
        const code = Number(run.exit_code);
        if (code === 0) return { state: 'done', tone: 'success', icon: 'success', word: withTime(took, 'runDone', 'Finished after {{time}}', 'Finished'), actions: ['again'] };
        const failed = { state: 'failed', tone: 'danger', icon: 'error', actions: ['fix', 'debug', 'again'] };
        // Ctrl+C in the screen of the run is the same wish as Stop.
        if (code === 130) return { state: 'stopped', tone: '', icon: 'stop', word: withTime(took, 'runInterrupted', 'Ended with Ctrl+C after {{time}}', 'Ended with Ctrl+C'), actions: ['again'] };
        if (code === 126 || code === 127) {
            return { ...failed, word: withTime(took, 'runExit', 'Ended with code {{code}} after {{time}}', 'Ended with code {{code}}', { code }), detail: label('runNotFound', 'The program was not found or cannot be executed.'), actions: ['tools', 'again'] };
        }
        if (code === 137) {
            return {
                ...failed, word: label('runKilled', 'Ended by the system (signal 9)'), actions: ['again'],
                detail: memoryMB > 0 ? label('runMemory', 'Often there is not enough memory: the workspace has {{memory}} MB.', { memory: memoryMB }) : label('runMemoryPlain', 'Often there is not enough memory.')
            };
        }
        if (code > 128 && code < 160) {
            const signal = code - 128;
            return { ...failed, actions: ['again'], word: label('runSignal', 'Ended by signal {{signal}}', { signal: SIGNALS[signal] ? `${signal} (${SIGNALS[signal]})` : signal }) };
        }
        return { ...failed, word: withTime(took, 'runExit', 'Ended with code {{code}} after {{time}}', 'Ended with code {{code}}', { code }) };
    }

    // What to do about a code beside starting again. A code that is not here gets that.
    const CODE_ACTIONS = {
        access_revoked: [], connection_lost: ['reconnect', 'again'], ssh_connection_lost: ['reconnect', 'again'], cwd_not_found: ['entry', 'again'], command_not_found: ['tools', 'again'],
        start_refused: ['retry'], start_timeout: ['retry'], invalid_command: ['entry'], invalid_cwd: ['entry'], invalid_env: ['entry'], invalid_entry: [], invalid_kind: []
    };
    const NO_FAILURE = ['access_revoked', 'server_shutdown', 'container_stopped', 'container_not_running', 'time_limit', 'clone_stopped'];

    function codeWord(run, code) {
        if (!code || code === 'clone_has_submodules') return null;
        const name = code === 'cwd_not_found' ? folderName(run) : programOf(run);
        if (code === 'command_not_found' && !name) return label('runNotFound', 'The program was not found or cannot be executed.');
        return CODES.codeLabel(code, run.kind === 'clone' ? ['clone', 'project', 'run'] : 'run', { name });
    }

    // run: as the server describes it. now: the time of the server (runsNow() of runs.js). memoryMB: what the local
    // workspace has. say(code) => text for a code that belongs to no run, '' when it is not known either.
    // => { state, tone, icon, word, detail, actions }
    //   state     'running', 'stopping', 'done', 'failed', 'stopped' or 'lost'
    //   tone      'success', 'warning', 'danger' or ''; icon: a name for csIcon(), 'loading' for a spinner
    //   word      one line that says enough by itself; detail: one more sentence or null
    //   actions   ids, the best one first: 'stop', 'stop-again', 'again', 'retry', 'fix', 'debug', 'tools', 'entry', 'reconnect'
    function runView(run, now, { memoryMB = 0, say = () => '' } = {}) {
        if (isActive(run)) return { detail: null, ...runningView(run, now) };
        const view = endedView(run, now, { memoryMB, say });
        if (!mayGoOn(run)) return view;
        // It could only be started beside what is left, and that is for the user to say.
        if (run.stopping) return { ...view, tone: '', icon: 'loading', word: label('runEndingRest', 'What is left is being ended…'), detail: null, actions: [] };
        return { ...view, actions: [...(run.left && run.left.can_end ? ['end-rest'] : []), ...view.actions.map(id => (['again', 'retry'].includes(id) ? 'anyway' : id))] };
    }

    function endedView(run, now, { memoryMB, say }) {
        const took = lasted(run, now);
        const code = String(run.reason_code || '');
        const known = codeWord(run, code);
        const rest = isIncomplete(run) ? leftDetail(run) : null;
        if (code === 'stop_incomplete') return { state: run.state === 'lost' ? 'lost' : 'stopped', tone: 'warning', icon: 'warning', word: known, detail: rest, actions: ['again'] };
        if (code === 'clone_has_submodules') return { ...exitView({ exit_code: 0 }, took), detail: CODES.codeLabel(code, 'clone') };
        if (known) {
            const calm = NO_FAILURE.includes(code);
            return {
                state: calm ? 'stopped' : run.state === 'lost' ? 'lost' : 'failed', tone: calm ? '' : run.state === 'lost' ? 'warning' : 'danger',
                icon: calm ? 'stop' : run.state === 'lost' ? 'warning' : 'error', word: known, detail: rest, actions: CODE_ACTIONS[code] || ['again']
            };
        }
        if (code) return unknownView(run, took, rest || (say(code) ? label('', say(code)) : null));
        if (run.state === 'exited' && Number.isInteger(run.exit_code)) return { detail: rest, ...exitView(run, took, memoryMB) };
        if (run.state === 'stopped') return { state: 'stopped', tone: '', icon: 'stop', word: withTime(took, 'runStopped', 'Stopped after {{time}}', 'Stopped'), detail: rest, actions: ['again'] };
        return unknownView(run, took, rest);
    }

    // A code from a newer AuraGo, or an end nobody can explain. Only what is certain is said.
    function unknownView(run, took, detail) {
        if (run.state === 'failed') return { state: 'failed', tone: 'danger', icon: 'error', word: label('runNotStarted', 'The program did not start'), detail: detail || label('runReasonLog', 'The log of AuraGo names the reason.'), actions: ['retry'] };
        if (run.state === 'exited' && Number.isInteger(run.exit_code)) return { ...exitView(run, took, 0), ...(detail ? { detail } : {}) };
        return { state: run.state === 'stopped' ? 'stopped' : 'lost', tone: 'warning', icon: 'warning', word: label('runEndedSomehow', 'The program is no longer running'), detail: detail || label('runReasonLog', 'The log of AuraGo names the reason.'), actions: ['again'] };
    }

    return { runView, duration, lasted, sameEntry, shellQuote, cleanLabel, isNameless, isActive, isIncomplete, mayGoOn, programOf };
});

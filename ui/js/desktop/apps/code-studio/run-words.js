    // The words for runs: labels of the models run-model.js and run-codes.js as sentences in the language of the user.
    //   runText(label)          a label { key, text, vars }; its vars can be labels and numbers. '' for null
    //   runActionText(id)       what a button says for an action of runView()
    //   codeText(area, err)     what went wrong with a project, a clone, a port or a run: err is an error of api() or a code.
    //                           The words of the area win over the ones errorText() has for everything else.

    const RUNS = window.CodeStudioRuns;
    const RUN_CODES = window.CodeStudioRunCodes;

    function runText(label) {
        if (!label) return '';
        const vars = {};
        for (const [name, value] of Object.entries(label.vars || {})) vars[name] = value && typeof value === 'object' ? runText(value) : typeof value === 'number' ? formatNumber(value) : value;
        return label.key ? tr(label.key, label.text, vars) : label.text;
    }

    function runActionText(id) {
        switch (id) {
            case 'stop': return tr('codeStudio.stop', 'Stop');
            case 'stop-again': return tr('codeStudio.runStopAgain', 'Stop again');
            case 'restart': return tr('codeStudio.runRestart', 'Restart');
            case 'again': return tr('codeStudio.runAgain', 'Start again');
            case 'anyway': return tr('codeStudio.missingAnyway', 'Start anyway');
            case 'end-rest': return tr('codeStudio.runEndRest', 'End the rest');
            case 'retry': return tr('codeStudio.tryAgain', 'Try again');
            case 'reconnect': return tr('codeStudio.workspaceReconnect', 'Reconnect');
            case 'fix': return tr('codeStudio.runFix', 'Fix with Aura');
            case 'tools': return tr('codeStudio.runTools', 'What is missing?');
            case 'entry': return tr('codeStudio.runEditEntry', 'Edit launch entry…');
            default: return '';
        }
    }

    // For what a part does not bring yet: the reason of a grey command, and the answer to a click.
    function notAvailable() { return tr('codeStudio.notAvailableYet', 'Not available yet'); }

    function sayNotAvailable() { flashStatus(notAvailable(), 4000); }

    function codeText(area, err) {
        const code = typeof err === 'string' ? err : err && (err.code || err.body && err.body.code) || '';
        const label = RUN_CODES.codeLabel(code, area);
        return label ? runText(label) : errorText(typeof err === 'string' ? { code } : err);
    }

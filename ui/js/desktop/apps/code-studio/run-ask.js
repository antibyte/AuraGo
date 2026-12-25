    // The questions before a program starts. launchRun() asks them, so they are the same for every way to start something.
    //   mayStart(spec)          resolves with true when the command may run. An entry of .code-studio/run.json came with the
    //                           project, perhaps from somebody else, and can hold any command under any name. So it is shown
    //                           once in this form before it starts, and again after every change
    //   agreeToStart(spec)      the user has just written it here, so there is nothing to ask
    //   askAboutLongRun(run)    resolves with 'again', 'beside' or 'cancel'
    //   askForRun(open)         opens a dialog that goes when the window turns to another workspace
    // What the user has agreed to is kept in this browser: for each workspace the fingerprint of the last form of an entry
    // (startPrint() in run-start-model.js), never its text.

    const RUN_START = window.CodeStudioRunStart;
    const RUN_AGREED_KEY = 'aurago.codeStudio.runAgreed';
    const RUN_AGREED_MAX = 200;
    let runAgreedHere = {};    // for a browser that stores nothing

    function runAgreements() {
        try {
            const saved = JSON.parse(localStorage.getItem(RUN_AGREED_KEY) || 'null');
            if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
        } catch (_) { /* Then it is only known until the page is left. */ }
        return runAgreedHere;
    }

    function runAgreement(key) {
        const mine = runAgreements()[state.workspaceId];
        return mine && Object.hasOwn(mine, key) ? mine[key] : '';
    }

    function agreeToStart(spec) {
        const all = runAgreements();
        const mine = Object.entries(all[state.workspaceId] || {}).filter(([key]) => key !== spec.entry);
        runAgreedHere = { ...all, [state.workspaceId]: Object.fromEntries([...mine, [spec.entry, RUN_START.startPrint(spec)]].slice(-RUN_AGREED_MAX)) };
        try { localStorage.setItem(RUN_AGREED_KEY, JSON.stringify(runAgreedHere)); } catch (_) { /* see above */ }
    }

    async function mayStart(wanted) {
        const own = wanted.own === undefined ? RUN_START.isOwnKey(wanted.entry) : wanted.own;
        if (!own) return true;
        const spec = { ...wanted, command: wanted.command === undefined ? (wanted.argv || []).map(RUNS.shellQuote).join(' ') : wanted.command };
        const known = runAgreement(spec.entry);
        if (known === RUN_START.startPrint(spec)) return true;
        const instance = state;
        const ask = requestsOf(instance);
        if (!await askFirstStart(spec, !!known) || !ask.here()) return false;
        runWithInstance(instance, () => agreeToStart(spec));
        return true;
    }

    // The whole command, every character of it, the folder and the names of the variables. Their values stay in the file.
    function askFirstStart({ name, command, dir, env }, changed) {
        const names = Object.keys(env || {}).map(entry => RUNS.cleanLabel(entry));
        const lines = command.split('\n').length;
        const signs = Array.from(command).length;
        const long = lines > 6 || signs > 360;
        const fact = (label, text) => `<div><dt>${esc(label)}</dt><dd>${esc(text)}</dd></div>`;
        return askForRun(() => openStudioDialog({
            role: 'alertdialog', className: 'cs-ask cs-run-first', cancelValue: false,
            markup: `<h2 class="cs-ask-title" data-dialog-title>${esc(changed ? tr('codeStudio.runChangedTitle', 'Start the changed “{{name}}”?', { name }) : tr('codeStudio.runFirstTitle', 'Start “{{name}}” for the first time?', { name }))}</h2>
                <div data-dialog-text>
                    <p>${esc(changed ? tr('codeStudio.runChangedText', 'This entry comes from the project and has changed since you last started it. Now it executes:') : tr('codeStudio.runFirstText', 'This entry comes from the project. It executes:'))}</p>
                    <pre class="cs-run-line" data-run-line dir="ltr"${long ? ' tabindex="0"' : ''}>${window.CodeStudioHiddenSigns.parts(command).map(part => (part.sign ? `<mark>${esc(part.sign)}</mark>` : esc(part.text))).join('')}</pre>
                    ${long ? `<small class="cs-run-size">${esc(countedText('codeStudio.runCommandSize', ['The command has {{signs}} characters. Look at all of it.', '', 'The command has {{count}} lines and {{signs}} characters. Look at all of it.'], lines, 0, { signs: formatNumber(signs) }))}</small>` : ''}
                    <dl class="cs-run-facts">${fact(tr('codeStudio.runFolder', 'Folder'), dir ? RUNS.cleanLabel(dir, 400) : tr('codeStudio.workspaceRoot', 'Workspace'))}
                        ${names.length ? fact(tr('codeStudio.runVariables', 'Variables'), names.join(', ')) : ''}</dl>
                </div>
                <div class="cs-modal-actions">
                    <button type="button" class="cs-btn" data-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                    <button type="button" class="cs-btn is-primary" data-run-agree>${csIcon('run', 15)}<span>${esc(tr('codeStudio.runStart', 'Start'))}</span></button>
                </div>`,
            wire(box, close) {
                box.querySelector('[data-run-agree]').addEventListener('click', () => close(true));
                box.querySelector('[data-cancel]').addEventListener('click', () => close(false));
                return box.querySelector('[data-cancel]');
            }
        }));
    }

    // Only what is certain is said: while no port of any program is known, this one may have one as well.
    function askAboutLongRun(run) {
        const lost = tr('codeStudio.runLongLost', 'Starting it again ends it, and what it has not saved yet is lost.');
        return askForRun(() => askChoice({
            title: tr('codeStudio.runLongTitle', '{{name}} has been running for {{time}}.', { name: RUNS.cleanLabel(run.name), time: runText(RUNS.duration(RUNS.lasted(run, runsNow()), { coarse: true })) }),
            message: studioPorts().length ? `${tr('codeStudio.runLongNoPort', 'It has not opened a port, so it is probably calculating something.')} ${lost}` : lost,
            choices: [
                { id: 'again', kind: 'danger', icon: 'restart', label: tr('codeStudio.runRestart', 'Restart') },
                { id: 'beside', icon: 'plus', label: tr('codeStudio.runBeside', 'Start another one') }
            ],
            focus: 'cancel'
        }));
    }

    // open() has to open the dialog before it returns, as openStudioDialog() does.
    function askForRun(open) {
        const instance = state;
        const others = new Set(instance.questions);
        const answer = open();
        const cancel = Array.from(instance.questions).find(other => !others.has(other));
        instance.runQuestion = cancel;
        return answer.finally(() => { if (instance.runQuestion === cancel) instance.runQuestion = null; });
    }

    on('workspace', () => { if (state.runQuestion) state.runQuestion(); });

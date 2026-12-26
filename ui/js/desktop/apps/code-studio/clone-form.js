    // The form for cloning a repository, inside the dialog of project-dialog.js, and the same place while the clone goes on. What
    // follows a clone when nobody looks, its row in the status bar and its end, is in clone-watch.js.
    // An address with a password is refused here and never sent. It stands only in the field where it was typed: the draft gets it
    // without the password (keepable() in clone-model.js).

    const CLONE = window.CodeStudioClone;

    function newCloneDraft() { return { address: '', folder: null, branch: '', failed: null }; }

    function newCloneForm(dialog) {
        const { instance, draft, id } = dialog;
        const ask = requestsOf(instance);
        const element = document.createElement('form');
        element.className = 'cs-project-pane cs-clone';
        element.noValidate = true;
        element.innerHTML = `<div class="cs-clone-fields" data-project-fields>
                <p class="cs-project-line">${esc(tr('codeStudio.cloneLine', 'Git brings a repository into a new folder. Nothing in it starts by itself.'))}</p>
                ${projectFieldMarkup(id, 'address', tr('codeStudio.cloneAddress', 'Address'), { attributes: 'inputmode="url" enterkeyhint="go" maxlength="2048"' })}
                ${projectFieldMarkup(id, 'folder', tr('codeStudio.folder', 'Folder'), { prefix: true, attributes: 'enterkeyhint="go"' })}
                <details class="cs-clone-more" data-project-more><summary>${csIcon('chevron-right', 14)}<span>${esc(tr('codeStudio.moreActions', 'More'))}</span></summary>
                    ${projectFieldMarkup(id, 'branch', tr('codeStudio.cloneBranch', 'Branch or tag'), { attributes: 'enterkeyhint="go"' })}
                </details>
            </div>
            <div class="cs-clone-run" data-project-running hidden>
                <p class="cs-clone-title" data-project-name></p>
                <div class="cs-clone-step"><span role="status" data-project-step></span><span data-project-speed></span></div>
                <div class="cs-clone-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" data-project-bar><span></span></div>
                <pre class="cs-project-output cs-clone-output" aria-hidden="true" data-project-output></pre>
            </div>
            <button type="submit" hidden></button>`;
        const { address: addressInput, folder: folderInput, branch: branchInput } = element.elements;
        const part = name => element.querySelector(`[data-project-${name}]`);
        const nothing = () => ({ address: null, folder: null, branch: null });
        const form = { element, sending: false, runId: '', stopping: false, tried: false, says: nothing(), trouble: null };
        addressInput.placeholder = 'https://github.com/…';
        branchInput.placeholder = tr('codeStudio.cloneDefaultBranch', 'Default branch');

        const addressNow = () => addressInput.value.trim();
        const folderNow = () => draft.clone.folder ?? (CLONE.readAddress(addressNow()).code ? '' : CLONE.readAddress(addressNow()).name);
        const inputs = { address: addressInput, folder: folderInput, branch: branchInput };

        function takeDraft(clone) {
            draft.clone = clone;
            addressInput.value = clone.address;
            branchInput.value = clone.branch;
            if (clone.branch) part('more').open = true;
            form.says = nothing();
            form.trouble = null;
            if (clone.failed) showTrouble(clone.failed);
            clone.failed = null;
        }

        /* ---- What is wrong, and what can be done ---- */

        const STEPS = {
            'use-ssh': () => tr('codeStudio.cloneUseSSH', 'Use the SSH address'),
            'use-https': code => (code === 'clone_http_public' ? tr('codeStudio.cloneTryHTTPS', 'Try https') : tr('codeStudio.cloneUseHTTPS', 'Use the https address')),
            'use-clean': () => tr('codeStudio.cloneUseClean', 'Use it without the password'),
            'sign-in': () => tr('codeStudio.cloneSignIn', 'Sign in in the terminal'),
            'host-key': () => tr('codeStudio.cloneCheckKey', 'Check in the terminal'),
            'forget-key': () => tr('codeStudio.cloneForgetKey', 'Remove the old key in the terminal'),
            default: () => tr('codeStudio.cloneTakeDefault', 'Take the default branch'),
            settings: () => tr('codeStudio.aiDesktopSettings', 'Open the settings'),
            replace: () => tr('codeStudio.containerReplaceAsk', 'Replace…'),
            retry: () => tr('codeStudio.tryAgain', 'Try again')
        };

        function takeStep({ id: step, value }) {
            const go = () => {
                const { tried } = form;
                form.says = nothing();
                form.trouble = null;
                readAddressField();
                // Whoever has tried to clone wants to go on with that. While typing the sentence only helps with the address.
                if (tried) form.submit();
                else form.refresh();
            };
            if (step === 'use') {
                addressInput.value = value;
                addressInput.focus();
                go();
            } else if (step === 'default') {
                draft.clone.branch = branchInput.value = '';
                go();
            } else if (step === 'retry') go();
            else if (step === 'settings' || step === 'replace') wayToNetwork(go);
            else prepareCloneCommand({ 'sign-in': CLONE.signInCommand, 'host-key': CLONE.hostKeyCommand, 'forget-key': CLONE.forgetKeyCommand }[step](addressNow(), RUNS.shellQuote));
        }

        // The page may not know yet that the settings have changed. Whoever comes back with a network wants to go on with the clone.
        async function wayToNetwork(go) {
            if (form.trouble && form.trouble.actions.some(action => action.id === 'replace') && !networkIsAllowed()) await readContainerStatus().catch(() => {});
            if (!ask.here()) return;
            runWithInstance(instance, () => networkWay(() => { if (dialog.isOpen() && dialog.form === form && !form.busy()) go(); }).run());
        }

        // The command stands in the terminal and waits for Enter. The way back is offered beside it.
        async function prepareCloneCommand(command) {
            dialog.close();
            const typed = await prepareInTerminal(command);
            if (!ask.here()) return;
            runWithInstance(instance, () => showNotice({
                text: typed ? tr('codeStudio.cloneInTerminal', 'The command is in the terminal. Look at it and press Enter.') : tr('codeStudio.cloneNoTerminal', 'The terminal could not be opened.'),
                tone: typed ? '' : 'warning', stays: true, actions: [{ id: 'clone-form', label: tr('codeStudio.cloneGoOn', 'Back to cloning'), run: () => openProjectDialog({ clone: true }) }]
            }));
        }

        // failure: { code, text, output } of a refusal or of a clone that has ended, see cloneFailure() in clone-watch.js.
        function showTrouble({ code, text, output = '', busyRun = null }) {
            if (code === 'network_disabled' && networkIsAllowed()) [code, text] = ['network_not_yet', codeText('clone', 'network_not_yet')];
            const step = CLONE.nextStep(code, addressNow());
            const actions = step.steps.map(item => {
                const name = item.id === 'use' ? 'use-' + item.way : item.id;
                return { id: name, label: STEPS[name](code), run: () => takeStep(item) };
            });
            if (busyRun) actions.push({ id: 'show-clone', label: tr('codeStudio.cloneShow', 'Show it'), run: () => form.showRun(busyRun.id) });
            const say = { text, note: step.note ? runText(step.note) : '', actions };
            form.tried = true;
            if (!step.at) {
                form.trouble = { ...say, code, output: step.output ? output : '', tone: { clone_stopped: 'info', network_disabled: 'warning', network_not_yet: 'info' }[code] || 'danger' };
                return;
            }
            form.says[step.at] = say;
            if (step.at === 'branch') part('more').open = true;
        }

        function focusWrong() {
            const wrong = Object.keys(inputs).find(name => form.says[name] && !form.says[name].tone);
            if (wrong && dialog.form === form && dialog.isOpen()) inputs[wrong].focus();
        }

        /* ---- Typing ---- */

        // Says what is certain about the address, or what it has understood.
        function readAddressField() {
            const raw = addressNow();
            const code = CLONE.addressHint(raw);
            if (code) {
                const step = CLONE.nextStep(code, raw);
                form.says.address = { text: codeText('clone', code), actions: step.steps.map(item => ({ id: 'use-' + item.way, label: STEPS['use-' + item.way](code), run: () => takeStep(item) })) };
                return;
            }
            const read = CLONE.readAddress(raw);
            form.says.address = read.code || !read.name ? null : { tone: 'info', text: tr('codeStudio.cloneKnown', '{{name}} from {{host}} over {{way}}', { name: read.name, host: read.host, way: read.scheme === 'ssh' ? 'SSH' : read.scheme }) };
        }

        let composing = false;
        const typed = bindInstance(instance, event => {
            if (composing || event.isComposing || form.busy()) return;
            const { target } = event;
            form.trouble = null;
            if (target === addressInput) {
                form.tried = false;
                if (event.inputType === 'insertFromPaste' || event.inputType === 'insertFromDrop') {
                    const address = CLONE.pastedAddress(addressInput.value);
                    if (address !== addressInput.value) addressInput.value = address;
                }
                readAddressField();
                if (draft.clone.folder === null) form.says.folder = null;
            } else if (target === folderInput) {
                draft.clone.folder = folderInput.value;
                const problem = folderInput.value.trim() ? PROJECT_DIALOG.folderProblem(folderInput.value) : null;
                form.says.folder = problem ? { text: runText(problem) } : null;
            } else if (target === branchInput) {
                draft.clone.branch = branchInput.value;
                form.says.branch = null;
            }
            form.refresh();
        });
        element.addEventListener('compositionstart', () => { composing = true; });
        element.addEventListener('compositionend', event => {
            composing = false;
            typed(event);
        });
        element.addEventListener('input', typed);
        element.addEventListener('focusout', bindInstance(instance, event => {
            if (event.target !== folderInput || draft.clone.folder === null || draft.clone.folder.trim() || !dialog.isOpen()) return;
            draft.clone.folder = null;
            form.refresh();
        }));

        /* ---- Drawing ---- */

        // The settings or the container have changed, maybe by a way that has nothing to do with this form.
        form.containerChanged = () => {
            const code = form.trouble && form.trouble.code;
            if (code === 'network_disabled' && networkIsAllowed()) showTrouble({ code });
            else if (['network_disabled', 'network_not_yet'].includes(code) && !networkIsOff() && !containerStart.promise) form.trouble = null;
            form.refresh();
        };

        form.refresh = () => {
            if (!dialog.isOpen()) return;
            const running = !!form.runId;
            part('fields').hidden = running;
            part('running').hidden = !running;
            if (running) drawRunning();
            else {
                drawProjectPrefix(element);
                if (folderInput.value !== folderNow()) folderInput.value = folderNow();
                Object.values(inputs).forEach(input => { input.readOnly = form.sending; });
                Object.keys(inputs).forEach(name => sayAtProjectField(element, name, form.says[name]));
            }
            if (dialog.form === form) drawProjectFooter(dialog);
        };

        function drawRunning() {
            const watch = cloneWatches().get(form.runId);
            const run = findRun(form.runId);
            if (!watch || !run) return;
            const view = watch.progress.view();
            const share = Math.round(view.share * 100);
            setText(part('name'), tr('codeStudio.cloneRunning', 'Cloning {{name}}', { name: cloneName(run) }));
            setText(part('step'), run.stopping ? tr('codeStudio.cloneStopping', 'Stopping…') : runText(CLONE.stepLabel(view, formatBytes)));
            setText(part('speed'), view.step === 'receive' && view.speed && !run.stopping ? tr('codeStudio.cloneSpeed', '{{size}}/s', { size: formatBytes(view.speed) }) : '');
            const bar = part('bar');
            bar.classList.toggle('is-waiting', !share);
            setAttribute(bar, 'aria-valuenow', share || null);
            setAttribute(bar, 'aria-label', tr('codeStudio.cloneRunning', 'Cloning {{name}}', { name: cloneName(run) }));
            bar.firstChild.style.width = share + '%';
            const output = part('output');
            setText(output, view.lines.join('\n'));
            output.scrollTop = output.scrollHeight;
        }

        /* ---- Cloning ---- */

        form.first = () => (form.runId ? null : addressInput);
        form.busy = () => form.sending;
        form.closed = () => {
            // The clone goes on. Its form is kept with it, and the next one begins empty.
            const watch = cloneWatches().get(form.runId);
            draft.clone.address = CLONE.keepable(addressInput.value);
            if (!watch) return;
            watch.draft = draft.clone;
            draft.clone = newCloneDraft();
        };

        form.showRun = runId => {
            const run = findRun(runId);
            if (!run || !RUNS.isActive(run)) return;
            const { draft: known } = watchClone(run);
            if (known) takeDraft(known);
            form.runId = runId;
            form.refresh();
        };

        form.submit = async () => {
            if (form.busy() || form.runId) return;
            form.says = nothing();
            form.trouble = null;
            form.tried = true;
            const address = CLONE.pastedAddress(addressNow());
            addressInput.value = address;
            const branch = branchInput.value.trim();
            const folder = folderNow();
            const read = CLONE.readAddress(address);
            const wrongFolder = PROJECT_DIALOG.folderProblem(folder);
            if (!canWrite()) form.trouble = { text: tr('codeStudio.readOnlyReason', 'The desktop is read-only.') };
            else if (!address) form.says.address = { text: tr('codeStudio.cloneNoAddress', 'Paste the address of the repository.') };
            else if (read.code) showTrouble({ code: read.code, text: codeText('clone', read.code) });
            else if (wrongFolder) form.says.folder = { text: runText(wrongFolder) };
            else if (branch && !CLONE.isBranchName(branch)) showTrouble({ code: 'clone_branch_invalid', text: codeText('clone', 'clone_branch_invalid') });
            else {
                await sendClone({ url: address, dir: PROJECT_DIALOG.folderOf(folder), branch });
                return;
            }
            form.refresh();
            focusWrong();
        };

        async function sendClone(clone) {
            form.sending = true;
            form.refresh();
            const [outcome] = await Promise.allSettled([ask(() => startClone(clone))]);
            form.sending = false;
            if (!isLiveInstance(instance)) return;
            runWithInstance(instance, () => {
                const { reason: err, value: run } = outcome;
                if (run) {
                    const watch = watchClone(run);
                    if (dialog.isOpen()) form.runId = run.id;
                    else [watch.draft, draft.clone] = [draft.clone, newCloneDraft()];
                } else if (err.code !== 'workspace_changed') {
                    const failure = { code: err.code || '', text: projectErrorText('clone', err), busyRun: err.code === 'target_busy' ? cloneInto(clone.dir) : null };
                    if (dialog.isOpen()) showTrouble(failure);
                    else {
                        draft.clone.failed = failure;
                        sayCloneFailed(CLONE.readAddress(clone.url).name, failure, draft.clone);
                    }
                }
                form.refresh();
                focusWrong();
            });
        }

        // For the next one.
        form.reset = () => {
            form.runId = '';
            takeDraft(newCloneDraft());
            form.refresh();
        };

        // The clone on the screen has ended without a project. The form is as it was.
        form.backWith = failure => {
            form.runId = '';
            form.says = nothing();
            form.trouble = null;
            if (failure) {
                if (!addressInput.value) takeDraft({ ...newCloneDraft(), address: failure.address, folder: failure.folder });
                showTrouble(failure);
            }
            form.refresh();
            focusWrong();
        };

        form.footer = () => {
            if (!form.runId) {
                // The user has agreed: the container gets its network now, and the clone follows.
                const waits = !!form.trouble && form.trouble.code === 'network_not_yet' && containerStart.away && !!containerStart.promise;
                const busy = form.sending || waits;
                return {
                    trouble: waits ? { tone: 'info', text: containerPhaseText(containerStart.phase).title } : form.trouble,
                    buttons: [
                        { id: 'cancel', label: form.sending ? tr('desktop.close', 'Close') : tr('desktop.cancel', 'Cancel'), run: dialog.close },
                        { id: 'clone', kind: 'primary', busy, disabled: busy, label: form.sending ? tr('codeStudio.cloneStepConnect', 'Connecting…') : tr('codeStudio.cloneStart', 'Clone'), run: () => form.submit() }
                    ]
                };
            }
            const run = findRun(form.runId);
            return {
                trouble: null,
                buttons: [
                    { id: 'stop', icon: 'stop', label: tr('codeStudio.stop', 'Stop'), disabled: !run || !!run.stopping, run: () => { if (run) stopStudioRun(run); } },
                    { id: 'background', kind: 'primary', label: tr('codeStudio.cloneBackground', 'Go on in the background'), run: dialog.close }
                ]
            };
        };

        takeDraft(draft.clone);
        if (draft.clone.address && !form.says.address) readAddressField();
        return form;
    }

    // The form for a project from a template, inside the dialog of project-dialog.js: a picture of what one gets, made from the
    // running template (template-samples.js and ui/img/code-studio), and the few things to decide.
    // The server goes on with a project when the dialog is closed or the page is left. What became of it is then said in the
    // window that has asked for it.

    const { TEMPLATE_SAMPLES } = window.CodeStudioTemplateSamples;
    const PROJECT_LONG_MS = 2500;

    function newProjectForm(dialog) {
        const { instance, draft, id } = dialog;
        const ask = requestsOf(instance);
        const element = document.createElement('form');
        element.className = 'cs-project-pane';
        element.noValidate = true;
        element.innerHTML = `<div class="cs-project-picture" role="img" aria-label="${esc(tr('codeStudio.projectPicture', 'What it shows when it runs'))}" data-project-picture></div>
            <p class="cs-project-line" data-project-line></p>
            <div class="cs-project-fields">
                ${projectFieldMarkup(id, 'name', tr('codeStudio.projectName', 'Name'), { attributes: 'enterkeyhint="go"' })}
                ${projectFieldMarkup(id, 'folder', tr('codeStudio.folder', 'Folder'), { prefix: true, attributes: 'enterkeyhint="go"' })}
            </div>
            <div class="cs-project-remark" data-project-permissions hidden>${csIcon('lock', 15)}<p>${esc(runText(PROJECT_DIALOG.APP_PERMISSIONS))}</p></div>
            <div class="cs-project-check"><label><input type="checkbox" name="git" aria-describedby="${id}-git"><span>${esc(tr('codeStudio.projectGit', 'Create a Git repository'))}</span></label><span class="cs-project-note" id="${id}-git" data-project-git></span></div>
            <div class="cs-project-remark" data-cs-tone="warning" data-project-missing hidden>${csIcon('warning', 15)}<p></p></div>
            <button type="submit" hidden></button>`;
        const { name: nameInput, folder: folderInput, git: gitInput } = element.elements;
        const part = name => element.querySelector(`[data-project-${name}]`);
        const form = { element, template: null, working: null, says: { name: null, folder: null }, trouble: null, repositories: [] };
        const beside = new Map(); // folder and the names in it, for a suggestion that is free
        const say = label => (label ? { text: runText(label) } : null);

        const nameNow = () => draft.name ?? PROJECT_DIALOG.suggestedName(form.template, runText(form.template.suggest), beside.get(form.template.app ? 'Apps' : '') || []);
        const folderNow = () => (form.template.app ? PROJECT_DIALOG.appFolder(nameNow()) : draft.folder ?? nameNow());

        /* What is asked for once while somebody reads the form. Without an answer the form knows less and works all the same. */

        const look = (request, take) => ask(request).then(answer => {
            if (!dialog.isOpen()) return;
            take(answer);
            runWithInstance(instance, form.refresh);
        }).catch(() => {});
        const lookBeside = folder => {
            if (beside.has(folder)) return;
            beside.set(folder, ((folder ? null : instance.treeCache[WORKSPACE_ROOT]) || []).map(entry => entry.name));
            look(() => apiClient.files(projectPath(folder)), answer => beside.set(folder, (answer.files || []).map(entry => entry.name)));
        };
        look(() => workspaceTools(), () => {});
        look(() => apiClient.gitRepositories(), answer => { form.repositories = GIT_MODEL.normalizeRepositories(answer).map(repository => repository.path); });

        /* ---- Drawing ---- */

        function gitReason() {
            if (hasTool('git') === false) return codeText('project', 'git_not_installed');
            const folder = form.template.app ? folderNow() : PROJECT_DIALOG.folderOf(folderNow());
            return folder && PROJECT_DIALOG.repositoryAround(folder, form.repositories) !== null ? tr('codeStudio.projectInRepository', 'The folder already belongs to a repository.') : '';
        }

        function missingText() {
            const { answer } = toolBook();
            const { start, tests } = PROJECT_DIALOG.missingFor(form.template, answer && answer.tools);
            const names = list => list.map(name => TOOLS_MODEL.TOOLS[name] || name).join(', ');
            if (start.length) return tr('codeStudio.projectMissingStart', 'This workspace has no {{tools}}. You can create the project, but not start it yet.', { tools: names(start) });
            return tests.length ? tr('codeStudio.projectMissingTests', 'This workspace has no {{tools}}. The app works, but its tests do not run.', { tools: names(tests) }) : '';
        }

        // A field somebody is typing in keeps what stands there.
        function put(input, value) { if (input.value !== value) input.value = value; }

        form.refresh = () => {
            const { template } = form;
            if (!template) return;
            const working = !!form.working;
            drawProjectPrefix(element);
            put(nameInput, nameNow());
            put(folderInput, folderNow());
            nameInput.readOnly = working;
            folderInput.readOnly = working || !!template.app;
            sayAtProjectField(element, 'name', form.says.name);
            sayAtProjectField(element, 'folder', template.app ? { text: tr('codeStudio.projectAppFolder', 'This is where the desktop looks for its apps.'), tone: 'info' } : form.says.folder);
            const reason = gitReason();
            gitInput.checked = !reason && draft.git;
            gitInput.disabled = working || !!reason;
            setText(part('git'), reason);
            part('permissions').hidden = !template.permissions.length;
            const missing = missingText();
            part('missing').hidden = !missing;
            setText(part('missing').lastElementChild, missing);
            drawProjectFooter(dialog);
        };

        form.show = template => {
            if (form.template !== template) {
                form.template = template;
                form.trouble = null;
                form.says = { name: draft.name ? say(PROJECT_DIALOG.nameProblem(draft.name, template, { typing: true })) : null, folder: null };
                if (draft.name === '') draft.name = null;
                drawProjectPicture(part('picture'), template);
                setText(part('line'), runText(template.line));
                lookBeside(template.app ? 'Apps' : '');
            }
            form.refresh();
        };

        /* ---- Typing ---- */

        let composing = false;
        // Not in the middle of a sign that is put together from several keys: that would break it.
        const typed = bindInstance(instance, event => {
            if (composing || event.isComposing || form.working) return;
            form.trouble = null;
            if (event.target === nameInput) {
                const { text, caret } = PROJECT_DIALOG.tidyName(nameInput.value, nameInput.selectionStart);
                if (text !== nameInput.value) {
                    nameInput.value = text;
                    nameInput.setSelectionRange(caret, caret);
                }
                draft.name = text;
                form.says.name = say(PROJECT_DIALOG.nameProblem(text, form.template, { typing: true }));
                if (draft.folder === null || form.template.app) form.says.folder = null;
            } else if (event.target === folderInput) {
                draft.folder = folderInput.value;
                form.says.folder = draft.folder.trim() ? say(PROJECT_DIALOG.folderProblem(draft.folder)) : null;
            } else if (event.target === gitInput) draft.git = gitInput.checked;
            form.refresh();
        });
        element.addEventListener('compositionstart', () => { composing = true; });
        element.addEventListener('compositionend', event => {
            composing = false;
            typed(event);
        });
        element.addEventListener('input', typed);
        // Now it is a whole name, so also its end counts. An empty folder goes along with the name again.
        element.addEventListener('focusout', bindInstance(instance, event => {
            if (!form.template || form.working || !dialog.isOpen()) return;
            if (event.target === nameInput && draft.name && !form.says.name) form.says.name = say(PROJECT_DIALOG.nameProblem(draft.name, form.template));
            else if (event.target === folderInput && draft.folder !== null && !draft.folder.trim()) draft.folder = null;
            else return;
            form.refresh();
        }));

        /* ---- Creating ---- */

        form.first = () => nameInput;
        form.busy = () => !!form.working;
        form.closed = () => {};

        form.submit = async () => {
            if (form.working) return;
            const { template } = form;
            const name = nameNow();
            const folder = folderNow();
            form.trouble = null;
            form.says = { name: say(PROJECT_DIALOG.nameProblem(name, template)), folder: template.app ? null : say(PROJECT_DIALOG.folderProblem(folder)) };
            const wrong = form.says.name ? nameInput : form.says.folder ? folderInput : null;
            const reason = projectDialogReason(template);
            if (reason) form.trouble = { text: reason };
            if (wrong || reason) {
                form.refresh();
                if (wrong) wrong.focus();
                return;
            }
            form.working = { long: false };
            const later = setTimeout(bindInstance(instance, () => {
                if (form.working) form.working.long = true;
                form.refresh();
            }), PROJECT_LONG_MS);
            form.refresh();
            const project = { template: template.id, name, dir: template.app ? '' : folder, git_init: gitInput.checked };
            const sent = { name: draft.name, folder: draft.folder };
            const [outcome] = await Promise.allSettled([ask(() => api('/api/code-studio/projects', { method: 'POST', body: JSON.stringify(project) }))]);
            clearTimeout(later);
            form.working = null;
            if (!isLiveInstance(instance)) return;
            runWithInstance(instance, () => {
                if (outcome.status === 'fulfilled') isCreated(outcome.value, sent);
                else isRefused(outcome.reason, { template, name, sent, folder: template.app ? folder : PROJECT_DIALOG.folderOf(folder) });
            });
        };

        // Somebody may have closed the dialog and be typing the next project already.
        function forgetTyped(sent) {
            if (draft.name === sent.name && draft.folder === sent.folder) Object.assign(draft, { name: null, folder: null });
        }

        function isCreated(answer, sent) {
            const seen = dialog.isOpen();
            forgetTyped(sent);
            dialog.close();
            openNewProject(answer, { quiet: !seen });
        }

        async function isRefused(err, project) {
            if (err.code === 'workspace_changed') {
                if (err.sent && err.answer) showNotice({ text: tr('codeStudio.projectElsewhere', '{{name}} was created in the other workspace.', { name: project.name }), tone: 'success' });
                return;
            }
            if (LOST.isLost(err) && await lookForProject(err, project)) return;
            if (isLiveInstance(instance)) runWithInstance(instance, () => sayRefused(err, project));
        }

        function sayRefused(err, { template, name }) {
            if (!dialog.isOpen()) {
                showNotice({
                    text: tr('codeStudio.projectNotCreated', '{{name}} was not created', { name }), detail: projectErrorText('project', err), tone: 'danger', stays: true,
                    actions: [{ id: 'project-form', label: tr('codeStudio.projectBack', 'Back to the form'), run: () => openProjectDialog({ template: template.id }) }]
                });
                return;
            }
            const field = PROJECT_DIALOG.fieldOfError(err.code, template);
            const text = projectErrorText('project', err);
            if (field) form.says[field] = { text };
            else form.trouble = { text, actions: remediesFor(err) };
            if (field === 'folder' || field === 'name') beside.delete(template.app ? 'Apps' : ''); // Something else is there than was known.
            form.refresh();
            if (field) (field === 'name' ? nameInput : folderInput).focus();
        }

        function remediesFor(err) {
            if (err.code === 'apps_disabled') return [{ id: 'settings', label: tr('codeStudio.aiDesktopSettings', 'Open the settings'), run: () => openConfigPage('virtual_desktop', 'virtual_desktop.allow_generated_apps') }];
            if (err.code !== 'git_not_installed') return [];
            return [{ id: 'without-git', label: tr('codeStudio.projectWithoutGit', 'Create it without Git'), run: () => {
                draft.git = false;
                form.refresh();
                form.submit();
            } }];
        }

        // The server gave up waiting, or its answer never came. The folder tells what is true, and whether there is one says the
        // folder around it: a missing folder is an error like any other. Resolves with true when everything has been said.
        async function lookForProject(err, project) {
            const { name, folder } = project;
            const names = path => ask(() => apiClient.files(projectPath(path))).then(answer => (answer.files || []).map(entry => entry.name), () => null);
            const around = await names(folder.split('/').slice(0, -1).join('/'));
            const inside = around && around.includes(baseName(folder)) ? await names(folder) : [];
            if (!ask.here()) return true;
            if (!around || !inside) return false;
            const there = inside.length > 0;
            return runWithInstance(instance, () => {
                const open = () => {
                    forgetTyped(project.sent);
                    dialog.close();
                    openNewProject({ name, dir: projectPath(folder), template: project.template.id });
                };
                const again = () => { form.trouble = null; form.refresh(); isRefused(err, project); };
                const trouble = there
                    ? { tone: 'success', text: tr('codeStudio.projectFolderThere', 'The folder is there.'), actions: [{ id: 'open-project', label: tr('desktop.context_open', 'Open'), run: open }] }
                    : { tone: 'warning', text: tr('codeStudio.projectNotThere', 'The workspace took too long. The folder is not there yet.'), actions: [{ id: 'look-again', label: tr('codeStudio.projectLookAgain', 'Look again'), run: again }] };
                if (!dialog.isOpen()) showNotice({ text: `${name}: ${trouble.text}`, tone: trouble.tone, stays: true, actions: trouble.actions });
                else {
                    form.trouble = trouble;
                    form.refresh();
                }
                return true;
            });
        }

        form.footer = () => ({
            trouble: form.trouble,
            hint: form.working && form.working.long ? tr('codeStudio.projectGoesOn', 'You can close this window. The project is created all the same.') : '',
            buttons: [
                { id: 'cancel', label: form.working ? tr('desktop.close', 'Close') : tr('desktop.cancel', 'Cancel'), run: dialog.close },
                { id: 'create', kind: 'primary', busy: !!form.working, disabled: !!form.working, label: form.working ? tr('codeStudio.projectCreating', 'Creating…') : tr('codeStudio.projectCreate', 'Create and open'), run: () => form.submit() }
            ]
        });
        return form;
    }

    /* ---- The picture ---- */

    // The output of a program is text in the colours of the theme, a page is a screenshot that goes with it.
    function drawProjectPicture(host, template) {
        host.dataset.picture = template.id;
        host.hidden = false;
        host.replaceChildren();
        if (template.picture === 'text') {
            host.append(...(TEMPLATE_SAMPLES[template.id] || []).map(sampleElement));
            return;
        }
        const scheme = getComputedStyle(studioRoot()).getPropertyValue('--cs-scheme').trim() === 'light' ? 'light' : 'dark';
        const image = new Image();
        image.alt = '';
        image.draggable = false;
        image.onerror = () => { if (image.isConnected) host.hidden = true; };
        image.src = `/img/code-studio/template-${template.id}-${scheme}.webp?v=${encodeURIComponent(window.BUILD_VERSION || 'dev')}`;
        host.append(image);
    }

    function sampleElement({ command, output }) {
        const line = document.createElement('pre');
        line.className = command ? 'cs-project-command' : 'cs-project-answer';
        (command || output).split(/("[^"\n]*"|\u2588+|#[# \n]*#)/).forEach((text, at) => {
            if (!text) return;
            if (at % 2 === 0) {
                line.append(text);
                return;
            }
            const word = document.createElement('span');
            word.className = text[0] === '"' ? 'is-text' : text[0] === '#' ? 'is-wall' : 'is-bar';
            word.textContent = text;
            line.append(word);
        });
        return line;
    }

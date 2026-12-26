    // The dialog "New project": the templates and "Clone" on the left, on the right what one gets and the form for it, which is
    // made by project-form.js or clone-form.js.
    //   openProjectDialog({ template, clone, run })   template: 'go-service', 'web-app', 'python', 'desktop-app' or 'wasbas' is
    //                                                 chosen already; clone: true begins with the form for a repository, with
    //                                                 run it shows that clone while it goes on
    //   projectDialogReason(template)                 why nothing can be made of it now, '' when it can
    // What somebody has typed stays in the memory of the window until the project is there. Another template, an error and
    // closing the dialog lose nothing. Only an address with a password is kept without the password.
    //
    // A form is { element, first(), submit(), footer(), refresh(), busy(), closed() }. first() gives the element for the keyboard,
    // busy() says that the server works on it, so nothing else can be chosen, and footer() is what stands below the form:
    //   { trouble: null | { text, note, tone, output, actions: [{ id, label, run }] }, hint, buttons: [{ id, label, kind, icon, busy, disabled, run }] }
    // drawProjectFooter(dialog) draws it again.

    const PROJECT_DIALOG = window.CodeStudioProjectDialog;
    const PROJECT_CLONE = 'clone';

    // name and folder: null until somebody has typed one. Then the name is a suggestion, and the folder follows the name.
    function projectDraft() {
        if (!state.projectDraft) state.projectDraft = { choice: PROJECT_DIALOG.TEMPLATES[0].id, name: null, folder: null, git: true, clone: newCloneDraft() };
        return state.projectDraft;
    }

    function projectDialogReason(template = null) {
        if (!canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        return template && template.app && workspaceIsRemote() ? tr('codeStudio.projectLocalOnly', 'Only in the local workspace') : '';
    }

    function openProjectDialog({ template = '', clone = false, run = null } = {}) {
        const instance = state;
        if (!isLiveInstance(instance)) return;
        const wanted = clone ? PROJECT_CLONE : template;
        const reason = projectDialogReason(PROJECT_DIALOG.templateOf(wanted));
        if (reason) {
            flashStatus(reason, 4000);
            return;
        }
        if (!instance.projectDialog) mountProjectDialog(instance, wanted);
        else if (wanted) chooseProjectForm(instance.projectDialog, wanted);
        if (run) instance.projectDialog.form.showRun(run);
        focusProjectForm(instance.projectDialog, !!wanted);
    }

    function mountProjectDialog(instance, wanted) {
        closeOverlays(instance.windowId);
        const draft = projectDraft();
        if (wanted) draft.choice = wanted;
        else if (projectDialogReason(PROJECT_DIALOG.templateOf(draft.choice))) draft.choice = PROJECT_DIALOG.TEMPLATES[0].id;
        const id = 'cs-project-' + studioDomId();
        const overlay = document.createElement('div');
        overlay.className = 'cs-modal-backdrop';
        overlay.innerHTML = `<div class="cs-modal cs-project" role="dialog" aria-modal="true" aria-labelledby="${id}-title" tabindex="-1">
            <header class="cs-project-head">
                <h2 class="cs-project-title" id="${id}-title">${esc(tr('codeStudio.projectTitle', 'New project'))}</h2>
                <button type="button" class="cs-iconbtn is-small" data-project-close title="${esc(tr('desktop.close', 'Close'))}" aria-label="${esc(tr('desktop.close', 'Close'))}">${csIcon('close', 14)}</button>
            </header>
            <div class="cs-project-list cs-scroll" role="listbox" aria-label="${esc(tr('codeStudio.projectTemplates', 'Templates'))}" data-project-list></div>
            <div class="cs-project-main cs-scroll" data-project-main></div>
            <footer class="cs-project-foot">
                <div class="cs-project-trouble" role="alert" data-project-trouble hidden></div>
                <span class="cs-project-hint" role="status" data-project-hint></span>
                <div class="cs-project-buttons" data-project-buttons></div>
            </footer>
        </div>`;
        const dialog = { instance, workspaceId: instance.workspaceId, id, overlay, draft, forms: new Map(), form: null, choice: '', settled: false, part: name => overlay.querySelector(`[data-project-${name}]`) };
        let layer = null;
        let unregister = () => {};
        dialog.isOpen = () => !dialog.settled && isLiveInstance(instance);
        dialog.close = () => {
            if (dialog.settled) return;
            dialog.settled = true;
            unregister();
            instance.projectDialog = null;
            layer.release();
            runWithInstance(instance, () => dialog.forms.forEach(form => form.closed()));
        };
        instance.projectDialog = dialog;
        unregister = registerDisposer(dialog.close);
        wireProjectDialog(dialog);
        chooseProjectForm(dialog, draft.choice);
        layer = mountDialogLayer(overlay, () => overlay.firstElementChild);
        showProjectChoice(dialog);
    }

    // Who has chosen already goes on with the form, the others walk through the list first. With a finger a text field would
    // bring up the keyboard of the screen, over the picture.
    function focusProjectForm(dialog, chosen) {
        const field = chosen && !window.matchMedia('(pointer: coarse)').matches ? dialog.form.first() : null;
        const target = field || dialog.part('list').querySelector('[aria-selected="true"]');
        if (!windowIsActive(dialog.instance)) return;
        target.focus({ preventScroll: true });
        if (field && field.select) field.select();
    }

    function wireProjectDialog(dialog) {
        const { overlay, instance } = dialog;
        const listen = (type, handler) => overlay.addEventListener(type, bindInstance(instance, handler));
        let pressedBeside = false;
        listen('pointerdown', event => { pressedBeside = event.target === overlay; });
        listen('click', event => {
            if ((event.target === overlay && pressedBeside) || event.target.closest('[data-project-close]')) dialog.close();
        });
        listen('keydown', event => {
            if (event.isComposing) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                dialog.close();
            } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                dialog.form.submit();
            } else if (event.target.closest('[role="option"]')) onProjectListKey(dialog, event);
        });
        listen('submit', event => {
            event.preventDefault();
            dialog.form.submit();
        });
    }

    /* ---- The list ---- */

    function projectSign(template) {
        return !template ? csIcon('clone', 16) : template.app ? csIcon('package', 16) : fileBadge(template.sign);
    }

    function drawProjectList(dialog) {
        const choices = [...PROJECT_DIALOG.TEMPLATES.map(template => ({ key: template.id, template })), { key: PROJECT_CLONE, template: null }];
        const create = ({ key, template }) => {
            const option = document.createElement('div');
            option.className = 'cs-row cs-project-option';
            option.setAttribute('role', 'option');
            option.innerHTML = `<span class="cs-project-sign" aria-hidden="true">${projectSign(template)}</span><span class="cs-row-label"></span>`;
            option.addEventListener('click', bindInstance(dialog.instance, () => {
                const reason = projectDialogReason(template);
                if (reason) flashStatus(reason, 4000);
                else chooseProjectForm(dialog, key);
            }));
            return option;
        };
        syncChildren(dialog.part('list'), choices, create, (option, { key, template }) => {
            const reason = projectDialogReason(template);
            setText(option.lastChild, template ? runText(template.name) : tr('codeStudio.projectCloneChoice', 'Clone repository'));
            setAttribute(option, 'aria-selected', key === dialog.choice ? 'true' : 'false');
            setAttribute(option, 'aria-disabled', reason ? 'true' : null);
            setAttribute(option, 'title', reason || null);
            option.tabIndex = key === dialog.choice ? 0 : -1;
        });
    }

    function chooseProjectForm(dialog, choice) {
        if (dialog.form && dialog.form.busy()) return;
        const template = PROJECT_DIALOG.templateOf(choice);
        const key = template ? 'template' : PROJECT_CLONE;
        dialog.choice = dialog.draft.choice = choice;
        if (!dialog.forms.has(key)) dialog.forms.set(key, template ? newProjectForm(dialog) : newCloneForm(dialog));
        const form = dialog.forms.get(key);
        const main = dialog.part('main');
        if (dialog.form !== form) {
            dialog.form = form;
            main.replaceChildren(form.element);
        }
        main.scrollTop = 0;
        if (template) form.show(template);
        else form.refresh();
        drawProjectList(dialog);
        showProjectChoice(dialog);
        drawProjectFooter(dialog);
    }

    // In a narrow window the list is a strip that goes on to the right.
    function showProjectChoice(dialog) { dialog.part('list').querySelector('[aria-selected="true"]').scrollIntoView({ block: 'nearest', inline: 'center' }); }

    // The arrows choose at once, as in a row of tabs. Enter goes on to the form.
    function onProjectListKey(dialog, event) {
        const options = Array.from(dialog.part('list').children).filter(option => !option.hasAttribute('aria-disabled'));
        const at = options.indexOf(event.target.closest('[role="option"]'));
        const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: options.length - 1 }[event.key];
        if (event.altKey || event.shiftKey || (to === undefined && !['Enter', ' '].includes(event.key))) return;
        event.preventDefault();
        if (to === undefined) {
            const field = dialog.form.first();
            if (field) field.focus();
            return;
        }
        if (!options[to]) return;
        chooseProjectForm(dialog, options[to].dataset.key);
        options[to].focus();
    }

    /* ---- Below the form ---- */

    function drawProjectFooter(dialog) {
        if (!dialog.isOpen()) return;
        const { trouble, hint = '', buttons } = dialog.form.footer();
        const host = dialog.part('trouble');
        // Written once. A screen reader would read it again after every letter otherwise.
        const said = trouble ? JSON.stringify([trouble, (trouble.actions || []).map(action => action.id)]) : '';
        if (host.dataset.said !== said) {
            host.dataset.said = said;
            drawProjectTrouble(host, trouble);
        }
        setText(dialog.part('hint'), hint);
        setAttribute(dialog.part('list'), 'aria-busy', dialog.form.busy() ? 'true' : null);
        const create = () => {
            const element = studioButton('cs-btn', () => element.projectButton.run());
            element.innerHTML = '<span class="cs-project-button-sign" aria-hidden="true"></span><span></span>';
            return element;
        };
        syncChildren(dialog.part('buttons'), buttons.map(button => ({ key: button.id, ...button })), create, (element, button) => {
            element.projectButton = button;
            element.classList.toggle('is-primary', button.kind === 'primary');
            element.disabled = !!button.disabled;
            setAttribute(element, 'aria-busy', button.busy ? 'true' : null);
            const { icon = '' } = button;
            const drawn = button.busy ? 'busy' : icon;
            if (element.firstChild.dataset.drawn !== drawn) {
                element.firstChild.dataset.drawn = drawn;
                element.firstChild.innerHTML = button.busy ? '<span class="cs-loader"></span>' : icon ? csIcon(icon, 14) : '';
            }
            setText(element.lastChild, button.label);
        });
        // A field that is just being left draws the form as well. Only when the keyboard has arrived somewhere it is certain
        // whether somebody has to look after it.
        if (!dialog.focusTimer) dialog.focusTimer = setTimeout(bindInstance(dialog.instance, () => {
            dialog.focusTimer = 0;
            keepProjectFocus(dialog);
        }), 0);
    }

    function drawProjectTrouble(host, trouble) {
        host.replaceChildren();
        host.hidden = !trouble;
        if (!trouble) return;
        const { tone = 'danger' } = trouble;
        host.dataset.csTone = tone;
        host.innerHTML = `${csIcon({ success: 'check', info: 'info', warning: 'warning' }[tone] || 'error', 15)}<div></div>`;
        const add = (tag, className, text) => {
            const element = document.createElement(tag);
            element.className = className;
            element.textContent = text;
            host.lastChild.append(element);
            return element;
        };
        add('p', '', trouble.text);
        if (trouble.note) add('p', 'cs-project-note', trouble.note);
        if (trouble.output) {
            const output = add('pre', 'cs-project-output cs-scroll', trouble.output);
            output.tabIndex = 0;
            output.scrollTop = output.scrollHeight;
        }
        if (trouble.actions && trouble.actions.length) host.lastChild.append(projectActions(trouble.actions));
    }

    // Small buttons below a sentence: what can be done about it.
    function projectActions(actions) {
        const host = document.createElement('div');
        host.className = 'cs-project-actions';
        actions.forEach(action => {
            const button = studioButton('cs-btn is-small', action.run);
            button.dataset.projectAction = action.id;
            button.textContent = action.label;
            host.append(button);
        });
        return host;
    }

    // A control that is hidden or switched off takes the keyboard with it. While the server works it waits in the dialog, so
    // Escape and Tab go on, and then it goes to where one goes on.
    function keepProjectFocus(dialog) {
        const { overlay, form } = dialog;
        const active = document.activeElement;
        const lost = !active || active === document.body || (overlay.contains(active) && (active.disabled || !active.getClientRects().length));
        const waits = dialog.focusWaits && active === overlay.firstElementChild;
        if ((!lost && !waits) || !overlay.isConnected || !windowIsActive(dialog.instance)) return;
        dialog.focusWaits = form.busy();
        const field = window.matchMedia('(pointer: coarse)').matches ? null : form.first();
        const target = dialog.focusWaits ? null : field || overlay.querySelector('.cs-project-buttons > .is-primary:not(:disabled)');
        (target || overlay.firstElementChild).focus({ preventScroll: true });
    }

    /* ---- What both forms are made of ---- */

    // A field with its label and the place for one sentence below it. prefix: what stands before the text, for a path.
    function projectFieldMarkup(id, name, label, { prefix = false, attributes = '' } = {}) {
        return `<div class="cs-project-field" data-project-field="${name}">
            <label for="${id}-${name}">${esc(label)}</label>
            <div class="cs-field">${prefix ? '<span class="cs-project-prefix" aria-hidden="true"></span>' : ''}<input id="${id}-${name}" name="${name}" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" aria-describedby="${id}-${name}-say" ${attributes}></div>
            <div class="cs-project-say" id="${id}-${name}-say" role="status"></div>
        </div>`;
    }

    // say: null or { text, tone, note, actions }. Without a tone it is a mistake, and the field says so as well.
    function sayAtProjectField(form, name, say) {
        const field = form.querySelector(`[data-project-field="${name}"]`);
        const host = field.querySelector('.cs-project-say');
        const wrong = !!say && !say.tone;
        const drawn = say ? JSON.stringify([say, (say.actions || []).map(action => action.id)]) : '';
        setAttribute(field.querySelector('input'), 'aria-invalid', wrong ? 'true' : null);
        field.querySelector('.cs-field').classList.toggle('is-invalid', wrong);
        if ((host.dataset.said || '') === drawn) return;
        host.dataset.said = drawn;
        host.replaceChildren();
        host.classList.toggle('is-wrong', wrong);
        if (!say) return;
        [[say.text, ''], [say.note, 'cs-project-note']].filter(([text]) => text).forEach(([text, className]) => {
            const line = document.createElement('p');
            line.className = className;
            line.textContent = text;
            host.append(line);
        });
        if (say.actions && say.actions.length) host.append(projectActions(say.actions));
    }

    // The folder a path in these forms begins with. Over SSH it is the one that was opened there.
    function projectRootText() {
        return (workspaceIsRemote() ? String(activeWorkspace().root || '').replace(/\/+$/, '') : WORKSPACE_ROOT) + '/';
    }

    function drawProjectPrefix(form) {
        const prefix = form.querySelector('.cs-project-prefix');
        setText(prefix, projectRootText());
        prefix.title = projectRootText();
    }

    function projectIsOffline(err) { return !!err && !err.status && !err.code; }

    // The sentence for an error that belongs to no field.
    function projectErrorText(area, err) {
        return projectIsOffline(err) ? tr('codeStudio.projectOffline', 'There is no connection to AuraGo. What you have typed stays here.') : codeText(area, err);
    }

    /* ---- When something changes around it ---- */

    // Another workspace has other folders and tools. What was typed waits for the next time.
    on('workspace', () => { if (state.projectDialog && state.projectDialog.workspaceId !== state.workspaceId) state.projectDialog.close(); });
    on('tools', () => { if (state.projectDialog) state.projectDialog.form.refresh(); });
    on('container', () => {
        const { form } = state.projectDialog || {};
        if (form && form.containerChanged) form.containerChanged();
    });

    registerStudioCommands('file', [
        ['project-new', () => tr('codeStudio.projectNew', 'New project…'), { icon: 'package', writes: true, run: () => openProjectDialog({}) }],
        ['project-clone', () => tr('codeStudio.projectClone', 'Clone repository…'), { icon: 'clone', writes: true, run: () => openProjectDialog({ clone: true }) }]
    ]);

    // The tab "Tools": what the project needs, then which programs the workspace has and what each of them is good for.
    //   showTools()   opens it
    // The words are in tools-list-model.js. A missing tool gets the bar of missing-bar.js, so its command can be read before
    // it runs. A container that sleeps goes on sleeping until the user wakes it.

    const TOOLS_LIST = window.CodeStudioToolsList;
    const TOOLS_WAIT_MS = 300;

    registerEditorKind('tools', { title: () => tr('codeStudio.tools', 'Tools'), icon: () => 'build', mount: mountTools });

    // The project is the one the user has in front of them now. In the tab itself there is no file that says so.
    function showTools() {
        const project = activeProject();
        const open = state.openTabs.find(tab => tab.kind === 'tools');
        openEditorKind('tools', project ? { projectDir: project.dir } : open ? {} : { projectDir: null });
    }

    function mountTools(host, tab) {
        const page = document.createElement('div');
        page.className = 'cs-tools';
        page.innerHTML = `<div class="cs-tools-list cs-scroll" tabindex="-1"><div class="cs-tools-page">
                <header class="cs-tools-head"><h2>${esc(tr('codeStudio.toolsShow', 'Tools of the workspace'))}</h2><span class="cs-tools-time"></span></header>
                <div class="cs-tools-renewal"></div><p class="cs-tools-trouble" role="status" hidden></p><div class="cs-tools-state"></div>
                <section class="cs-tools-project" hidden></section><div class="cs-tools-groups"></div>
            </div></div>`;
        const part = name => page.querySelector('.cs-tools-' + name);
        const view = {
            page, tab, part, list: part('list'), loading: false, slow: false, error: null, timer: 0,
            again: studioButton('cs-btn is-small', () => loadTools(view, { refresh: true })), opened: new Set() // rows whose command the user has asked for
        };
        view.again.dataset.toolsCheck = '';
        view.again.innerHTML = '<span></span><span></span>';
        part('head').append(view.again);
        host.append(page);
        const off = [
            ...['tools', 'projects', 'runs'].map(name => on(name, () => drawTools(view))),
            on('workspace', () => { view.opened.clear(); loadTools(view); }),
            on('container', ({ back }) => (back ? loadTools(view) : drawTools(view)))
        ];
        const policy = bind(() => drawTools(view));
        document.addEventListener('aurago:desktop-policy', policy);
        // Whether a newer image waits is only known after asking, and it can have come since the window was opened.
        if (!workspaceIsRemote()) readContainerStatus().then(bind(() => drawTools(view)), () => {});
        loadTools(view);
        view.list.scrollTop = tab.toolsTop || 0;
        return {
            focus: () => view.list.focus({ preventScroll: true }),
            dispose: () => {
                tab.toolsTop = view.list.scrollTop;
                clearTimeout(view.timer);
                off.forEach(stop => stop());
                document.removeEventListener('aurago:desktop-policy', policy);
                page.querySelectorAll('.cs-tools-slot').forEach(closeToolBar);
            }
        };
    }

    async function loadTools(view, { refresh = false } = {}) {
        if (refresh && view.loading) return;
        const instance = state;
        const ask = requestsOf(instance);
        const turn = view.turn = Symbol();
        view.loading = true;
        clearTimeout(view.timer);
        view.timer = setTimeout(bind(() => { view.slow = true; drawTools(view); }), TOOLS_WAIT_MS);
        drawTools(view);
        const looks = [refresh ? checkTools() : workspaceTools()];
        if (refresh) looks.push(refreshProjects(), ...(workspaceIsRemote() ? [] : [readContainerStatus()]));
        const [tools] = await Promise.allSettled(looks);
        if (view.turn !== turn) return;
        clearTimeout(view.timer);
        Object.assign(view, { loading: false, slow: false, error: tools.status === 'rejected' ? tools.reason : null });
        if (view.page.isConnected && ask.here()) runWithInstance(instance, () => drawTools(view));
    }

    /* ---- Drawing ---- */

    // Written anew after every event, so only what is different: a bar with a running installation and the keyboard stay.
    function drawTools(view) {
        const { part, again, error } = view;
        const { answer, at } = knownTools();
        const asleep = !workspaceIsRemote() && !!error && !!CONTAINER_MODEL.needOfError(error);
        const shown = !!answer && !asleep;
        setIcon(again.firstChild, view.loading ? '' : 'refresh', 14);
        again.firstChild.classList.toggle('cs-loader', view.loading);
        setText(again.lastChild, view.loading ? tr('codeStudio.toolsChecking', 'Checking…') : tr('codeStudio.toolsCheck', 'Check again'));
        setAttribute(again, 'aria-disabled', view.loading ? 'true' : null);
        again.hidden = asleep || (!answer && !error);
        const time = shown && at ? new Intl.DateTimeFormat(document.documentElement.lang || undefined, { timeStyle: 'short' }).format(at) : '';
        setText(part('time'), time ? tr('codeStudio.toolsTime', 'Checked at {{time}}', { time }) : '');
        const trouble = part('trouble');
        trouble.hidden = !(shown && error);
        setText(trouble, shown && error ? tr('codeStudio.toolsOld', 'The tools could not be checked again. This is what was there before. {{reason}}', { reason: codeText('run', error) }) : '');
        drawToolsState(view, shown ? null : toolsPage(view, asleep));
        drawRenewal(view);
        drawToolsProject(view, shown ? answer.tools : null);
        const groups = shown ? TOOLS_LIST.toolGroups({ tools: answer.tools, remote: workspaceIsRemote(), image: (state.containerInfo || {}).image }) : [];
        syncChildren(part('groups'), groups.map(group => ({ key: group.id, group })), () => {
            const section = document.createElement('section');
            section.innerHTML = '<h3></h3><div class="cs-tools-rows" role="list"></div>';
            return section;
        }, (section, { group }) => {
            setText(section.firstChild, runText(group.title));
            syncChildren(section.lastChild, group.rows.map(row => ({ key: row.id, row })), createToolRow, (element, { row }) => updateToolRow(view, element, row, toolRowHelp(row)));
        });
    }

    // What stands in the place of the list: { icon, title, hint, actions, role }, or a spinner once it takes a moment.
    function toolsPage(view, asleep) {
        if (!workspaceIsRemote()) {
            const note = containerNote();
            if (note) return { ...note, hint: note.text };
        }
        if (view.loading) return view.slow ? { busy: true, title: tr('codeStudio.toolsReading', 'Looking for the tools…'), hint: '', actions: [] } : null;
        if (asleep) {
            // The event "container" comes only when a window has missed the container before.
            const look = () => startContainer({ ask: true }).then(bind(() => { if (view.page.isConnected) loadTools(view); }));
            const start = { id: 'start', label: tr('codeStudio.toolsStart', 'Start'), icon: 'container', primary: true, run: look };
            return { icon: 'container', title: tr('codeStudio.toolsAsleep', 'The workspace is asleep'), hint: tr('codeStudio.toolsAsleepHint', 'Start it to see its tools.'), actions: [start] };
        }
        const again = { id: 'again', label: tr('codeStudio.tryAgain', 'Try again'), icon: 'refresh', run: () => loadTools(view, { refresh: true }) };
        return { icon: 'error', title: codeText('run', view.error || 'tools_unavailable'), hint: '', actions: [again], role: 'alert' };
    }

    function drawToolsState(view, said) {
        const host = view.part('state');
        const signature = said ? JSON.stringify([said.icon, !!said.busy, said.title, said.hint, said.actions.map(action => action.label)]) : '';
        if ((host.dataset.shown || '') === signature) return;
        const focused = host.contains(document.activeElement);
        host.dataset.shown = signature;
        host.innerHTML = said ? emptyPage(said.icon || 'build', said.title, said.hint, {
            role: said.role || 'status',
            actions: said.actions.map(action => `<button type="button" class="cs-btn${action.primary ? ' is-primary' : ''}" data-tools-action="${esc(action.id)}">${action.icon ? csIcon(action.icon, 14) : ''}<span>${esc(action.label)}</span></button>`).join('')
        }) : '';
        if (said && said.busy) host.querySelector('.cs-empty > svg').replaceWith(Object.assign(document.createElement('span'), { className: 'cs-loader', ariaHidden: 'true' }));
        host.querySelectorAll('[data-tools-action]').forEach(button => button.addEventListener('click', bind(() => {
            Promise.resolve(said.actions.find(action => action.id === button.dataset.toolsAction).run()).catch(() => { /* The page says why. */ });
        })));
        if (focused) (host.querySelector('button') || view.list).focus({ preventScroll: true });
    }

    /* ---- An older image ---- */

    function drawRenewal(view) {
        const host = view.part('renewal');
        const job = workspaceIsRemote() ? null : workspaceRenewal();
        const { answer } = knownTools();
        const waits = canRenewWorkspace();
        const old = !workspaceIsRemote() && !!answer && answer.image_outdated;
        host.hidden = !job && !waits && !old;
        if (host.hidden) {
            host.replaceChildren();
            return;
        }
        if (!host.firstChild) {
            host.innerHTML = '<div class="cs-card cs-tools-old"><span></span><div role="status"><p></p><p></p></div></div>';
            host.firstChild.append(studioButton('cs-btn is-small', () => runCommand('workspace-renew')));
        }
        const [sign, words, renew] = host.firstChild.children;
        const locked = canWrite() ? null : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        setIcon(sign, job ? '' : 'info', 16);
        sign.classList.toggle('cs-loader', !!job);
        setText(words.firstChild, job ? tr('codeStudio.renewRuns', 'The workspace is being renewed.') : old ? tr('codeStudio.renewOld', 'This workspace uses an older image. The debuggers are missing.') : tr('codeStudio.renewWaits', 'There is a newer image for this workspace.'));
        setText(words.lastChild, job ? runText(RENEWAL.renewalWords(job).text)
            : [old ? tr('codeStudio.renewOldRest', 'Everything else works as before.') : '', !waits ? tr('codeStudio.renewNotHere', 'A newer image is not on this computer yet.') : ''].filter(Boolean).join(' '));
        words.lastChild.hidden = !words.lastChild.textContent;
        renew.hidden = !!job || !waits;
        renew.disabled = !!locked;
        setAttribute(renew, 'title', locked);
        setText(renew, commandLabel('workspace-renew'));
    }

    /* ---- What the project needs ---- */

    function drawToolsProject(view, tools) {
        const section = view.part('project');
        const projects = studioProjects();
        const project = tools ? projects.find(other => other.dir === view.tab.projectDir) || activeProject() || projects[0] || null : null;
        const needs = project ? TOOLS_LIST.needsOf(project, tools) : [];
        section.hidden = !needs.length && !(project && projects.length > 1);
        if (section.hidden) {
            section.querySelectorAll('.cs-tools-slot').forEach(closeToolBar);
            section.replaceChildren();
            return;
        }
        if (!section.firstChild) {
            section.innerHTML = '<div class="cs-tools-for"><h3></h3></div><div class="cs-tools-rows" role="list"></div><p class="cs-tools-none"></p>';
            const choice = document.createElement('select');
            choice.className = 'cs-field';
            choice.addEventListener('change', bind(() => {
                view.tab.projectDir = choice.value;
                drawTools(view);
            }));
            section.firstChild.append(choice);
        }
        const [title, choice] = section.firstChild.children;
        const many = projects.length > 1;
        setText(title, many ? tr('codeStudio.toolsNeeds', 'What the project needs') : tr('codeStudio.toolsNeedsNamed', 'What “{{name}}” needs', { name: RUNS.cleanLabel(PROJECTS.projectLabel(project, projects)) }));
        choice.hidden = !many;
        setAttribute(choice, 'aria-label', tr('codeStudio.toolsProject', 'Project'));
        syncChildren(choice, projects.map(other => ({ key: 'dir:' + other.dir, other })), ({ other }) => Object.assign(document.createElement('option'), { value: other.dir }), (option, { other }) => setText(option, RUNS.cleanLabel(PROJECTS.projectLabel(other, projects))));
        choice.value = project.dir;
        const none = section.lastChild;
        none.hidden = needs.length > 0;
        setText(none, needs.length ? '' : tr('codeStudio.toolsNeedsNone', 'It needs no tools.'));
        // Another project gets rows of its own: a bar belongs to the project it was opened for.
        const rows = section.children[1];
        const keys = needs.map(row => `${project.dir}|${row.id}`);
        Array.from(rows.children).filter(element => !keys.includes(element.dataset.key)).forEach(element => closeToolBar(element.querySelector('.cs-tools-slot')));
        // The examples are for the list below: "node server.js" is not how this project starts.
        syncChildren(rows, needs.map((row, index) => ({ key: keys[index], row: { ...row, example: '' } })), createToolRow, (element, { row }) => updateToolRow(view, element, row, {
            what: { project, ...(row.packages ? { packages: row.packages } : { tool: row.tool }) },
            always: row.there === false, again: row.packages && row.there ? tr('codeStudio.toolsAgain', 'Install again') : ''
        }));
    }

    // Without a project: only what goes into the home folder can be installed from here, for the rest a sentence says who can.
    function toolRowHelp(row) {
        if (row.there !== false) return {};
        const remedy = toolRemedy(row.id);
        return remedy.action === 'install' ? { what: { tool: row.id }, again: setupLabel(row.id) } : { hint: runText(remedy.text) };
    }

    /* ---- One row ---- */

    function createToolRow({ row }) {
        const element = document.createElement('div');
        element.className = 'cs-tools-row';
        setAttribute(element, 'role', 'listitem');
        element.dataset.tool = row.id;
        element.innerHTML = `<div class="cs-tools-line"><span class="cs-tools-sign" aria-hidden="true"></span><div class="cs-tools-words"><span class="cs-tools-name"></span><span class="cs-tools-purpose"></span></div>
            <div class="cs-tools-side"></div><span class="cs-tools-there"></span></div><div class="cs-tools-slot" hidden></div>`;
        return element;
    }

    // help: { hint, what, always, again }. what is for showMissing(). always: the bar is there as long as something is missing;
    // otherwise it opens with a button that says again.
    function updateToolRow(view, element, row, { hint = '', what = null, always = false, again = '' }) {
        const part = name => element.querySelector('.cs-tools-' + name);
        const { there } = row;
        const slot = part('slot');
        const works = !!slot.firstChild && ['starting', 'running', 'checking'].includes(slot.firstChild.dataset.phase);
        setAttribute(element, 'data-there', there === null ? 'unknown' : String(there));
        setIcon(part('sign'), there ? 'check' : there === null ? 'info' : 'warning', 15);
        setText(part('name'), typeof row.name === 'string' ? row.name : runText(row.name));
        setText(part('purpose'), [runText(row.purpose), always ? '' : hint].filter(Boolean).join(' '));
        setText(part('there'), there ? tr('codeStudio.toolThere', 'there') : there === null ? tr('codeStudio.toolUnknown', 'not checked') : row.packages ? tr('codeStudio.toolsPackagesMissing', 'missing') : tr('codeStudio.toolMissing', 'missing'));
        const { key } = element.dataset;
        const bar = !!what && (always || works || view.opened.has(key));
        const items = [
            ...(there && row.example ? [{ key: 'example', className: 'cs-tools-example', label: row.example, title: tr('codeStudio.toolsCopy', 'Copy {{command}}', { command: row.example }), icon: 'copy', run: () => copyTextToClipboard(row.example) }] : []),
            ...(what && again && !always ? [{ key: 'again', className: 'cs-btn is-small', label: again, title: null, icon: '', pressed: bar, run: () => toggleToolBar(view, key) }] : [])
        ];
        element.csToolActions = items;
        syncChildren(part('side'), items, item => {
            const button = studioButton(item.className, () => element.csToolActions.find(other => other.key === item.key).run());
            button.innerHTML = '<span></span><span></span>';
            return button;
        }, (button, item) => {
            setText(button.firstChild, item.label);
            setIcon(button.lastChild, item.icon, 13);
            setAttribute(button, 'title', item.title);
            setAttribute(button, 'aria-label', item.title);
            setAttribute(button, 'aria-expanded', item.pressed === undefined ? null : String(item.pressed));
        });
        if (bar) openToolBar(view, key, slot, what, always);
        else closeToolBar(slot);
    }

    function toggleToolBar(view, key) {
        if (!view.opened.delete(key)) view.opened.add(key);
        drawTools(view);
    }

    function openToolBar(view, key, slot, what, always) {
        if (slot.firstChild) return;
        slot.hidden = false;
        slot.csRemove = showMissing(slot, { ...what, close: !always });
        // The bar goes by itself when everything is there, or with its cross.
        slot.csWatch = new MutationObserver(bind(() => {
            if (slot.firstChild) return;
            view.opened.delete(key);
            closeToolBar(slot);
            drawTools(view);
        }));
        slot.csWatch.observe(slot, { childList: true });
    }

    function closeToolBar(slot) {
        if (slot.csWatch) slot.csWatch.disconnect();
        slot.csWatch = null;
        if (slot.csRemove) slot.csRemove();
        slot.csRemove = null;
        slot.hidden = true;
    }

    registerStudioCommands('view', [
        ['tools-show', () => tr('codeStudio.toolsShow', 'Tools of the workspace'), { icon: 'build', run: () => showTools() }]
    ]);

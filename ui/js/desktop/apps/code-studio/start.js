    // The start page: where the project stands in one sentence, a field for Aura, and the lists of start-lists.js. It fills
    // the editor area while no tab is open, and the command "home" shows it in a tab of its own. Both are the same page: one
    // element for each window, so what was typed and where the page was scrolled to survives everything around it.
    // refreshStartPage(part) draws what changed: 'head', 'aura', 'side' (only whether it is shown) or the id of a section,
    // without a part everything.

    const START_MODEL = window.CodeStudioStartModel;
    const START_FIELD_HEIGHT = 220;
    const START_SIDE_WAIT_MS = 4000;
    const START_CLOCK_MS = 60000; // "3 min. ago" goes on

    registerEditorKind('start', { title: () => tr('codeStudio.home', 'Home'), icon: () => 'home', mount: mountStartTab });

    /* ---- Showing it ---- */

    // For renderEditor() while no tab is open.
    function renderEmptyEditor(editor) {
        placeStartPage(editor);
    }

    // For renderEditor(), before it draws. The page without a tab stays where it is when nothing else takes its place: the
    // keyboard in it is not disturbed. Every other tab brings back the docks that the start page had hidden.
    function startPageStays(editor, tab) {
        if (tab && state.layout) changeLayout(LAYOUT_MODEL.setScene(state.layout, tab.kind === 'start' ? 'start' : ''), { save: false });
        if (tab || !state.startPage || editor.firstElementChild !== state.startPage.element) return false;
        showOpening(false);
        refreshStartPage();
        return true;
    }

    function mountStartTab(host) {
        const page = placeStartPage(host);
        return {
            focus: () => focusStartPage(),
            dispose: () => { page.focused = page.element.contains(document.activeElement) ? document.activeElement : null; }
        };
    }

    function placeStartPage(host) {
        const page = state.startPage || (state.startPage = buildStartPage());
        host.append(page.element);
        // An element that was taken out has lost its place and the keyboard.
        page.element.scrollTop = page.top;
        if (page.focused && document.activeElement === document.body) page.focused.focus({ preventScroll: true });
        page.focused = null;
        refreshStartPage();
        return page;
    }

    // Home opens the page, and once more it closes it again. Without a tab the page is there already and only takes the
    // whole window.
    function toggleStartPage() {
        const tab = activeTab();
        if (tab && tab.kind === 'start') return closeStartTab();
        if (!tab && state.layout.scene === 'start') return focusStartPage();
        changeLayout(LAYOUT_MODEL.setScene(state.layout, 'start'), { save: false });
        if (!tab) {
            scheduleSessionSave();
            return focusStartPage();
        }
        state.startCameFrom = tab;
        openEditorKind('start', {});
        return focusStartPage();
    }

    // Back to where Home was called.
    function closeStartTab() {
        const from = state.startCameFrom;
        const index = state.openTabs.findIndex(tab => tab.kind === 'start');
        if (index < 0) return undefined;
        if (from && state.openTabs.includes(from)) activateTab(state.openTabs.indexOf(from));
        closeTab(state.openTabs.findIndex(tab => tab.kind === 'start'));
        return keyboardToEditor();
    }

    // Not with a finger: a focused text would bring up the keyboard of the screen over half the code.
    function keyboardToEditor() {
        if (!window.matchMedia('(pointer: coarse)').matches) focusEditor();
    }

    // With a finger the field would bring up the keyboard of the screen, so there only the page gets the focus.
    function focusStartPage() {
        const { element, box } = state.startPage || (state.startPage = buildStartPage());
        const target = window.matchMedia('(pointer: coarse)').matches || box.disabled ? element : box;
        target.focus({ preventScroll: true });
    }

    /* ---- The page ---- */

    function buildStartPage() {
        const instance = state;
        const element = document.createElement('div');
        element.className = 'cs-start cs-scroll';
        element.dataset.startPage = '';
        element.tabIndex = -1;
        element.innerHTML = `<div class="cs-start-page">
            <div class="cs-start-main"><h2 class="cs-start-title"></h2><p class="cs-start-line" role="status"></p><div data-start-column="main"></div></div>
            <div class="cs-start-side" data-start-column="side"></div>
        </div>`;
        const page = { element, top: 0, focused: null };
        const line = element.querySelector('.cs-start-line');
        line.after(buildStartField(page));
        element.addEventListener('scroll', () => { if (element.isConnected) page.top = element.scrollTop; }, { passive: true });
        element.addEventListener('keydown', bind(onStartKey));
        element.addEventListener('contextmenu', bind(onStartMenu));
        ['main', 'side'].forEach(column => renderStartSections(element.querySelector(`[data-start-column="${column}"]`), column));
        // What the project offers is known a moment later and stands above the rest. The column waits for it, so nothing in
        // it moves, but not for a workspace that does not answer.
        element.querySelector('.cs-start-side').classList.add('is-waiting');
        const wait = setTimeout(bindInstance(instance, () => {
            page.waited = true;
            refreshStartPage('side');
        }), START_SIDE_WAIT_MS);
        const clock = setInterval(bind(() => { if (startPageIsShown()) refreshStartPage('recent'); }), START_CLOCK_MS);
        // The switch to read-only reaches the window first, see watchStudioPolicy().
        const policy = bind(() => refreshStartPage());
        document.addEventListener('aurago:desktop-policy', policy);
        registerDisposer(() => {
            clearTimeout(wait);
            clearInterval(clock);
            document.removeEventListener('aurago:desktop-policy', policy);
        });
        return page;
    }

    function startPageIsShown() {
        return !!(state && state.startPage) && state.startPage.element.isConnected;
    }

    function refreshStartPage(part) {
        if (!startPageIsShown()) return;
        const { element } = state.startPage;
        if (!part || part === 'head') drawStartHead(element);
        if (!part || part === 'aura') drawStartField();
        if (state.project || state.startPage.waited || workspaceIsLost()) element.querySelector('.cs-start-side').classList.remove('is-waiting');
        element.querySelectorAll('[data-start-section]').forEach(section => { if (!part || part === section.dataset.startSection) drawStartSection(section); });
    }

    function drawStartSection(element) {
        const section = startSectionTable.get(element.dataset.startSection);
        if (section) element.hidden = !callExtension(`start section "${section.id}"`, section.render, false, element);
    }

    /* ---- The headline and the sentence ---- */

    function drawStartHead(element) {
        const known = state.project ? state.project.name : state.projectNames[state.workspaceId];
        const name = known || (workspaceIsRemote() ? projectName() : '');
        const welcome = state.firstVisit && !state.recentFiles.length;
        setText(element.querySelector('.cs-start-title'), welcome ? tr('codeStudio.welcome', 'Welcome to Code Studio')
            : name ? tr('codeStudio.startTitle', 'Back to {{name}}', { name }) : tr('codeStudio.startTitlePlain', 'Pick up where you left off'));
        setText(element.querySelector('.cs-start-line'), welcome ? tr('codeStudio.startWelcomeLine', 'Open a file, or tell Aura what you want to build.') : startSentence());
    }

    function workspaceIsLost() { return workspaceIsRemote() && ['lost', 'error', 'hostkey'].includes(state.workspaceStatus); }

    function startOfflineText() { return tr('codeStudio.startOffline', '{{host}} cannot be reached at the moment.', { host: workspaceHostLabel() }); }

    // Empty while Git is still asked: the line keeps its height.
    function startSentence() {
        if (workspaceIsLost()) return startOfflineText();
        const review = state.gitReview || {};
        if (review.missing || review.error) return tr('codeStudio.startNext', 'What comes next?');
        const tracking = review.tracking || {};
        const facts = START_MODEL.gitFacts({
            isRepo: state.gitIsRepo, changes: state.gitChanges.length, conflicts: gitChangeGroups().conflicts.length,
            ahead: tracking.ahead, behind: tracking.behind, published: !!tracking.upstream, remote: !!(tracking.remotes && tracking.remotes.length)
        });
        if (facts[0].id === 'unknown') return '';
        const text = facts.map(startFactText).reduce((first, second) => tr('codeStudio.startJoin', '{{first}}, {{second}}', { first, second }));
        return tr('codeStudio.startSentence', '{{text}}.', { text: START_MODEL.capitalize(text, document.documentElement.lang) });
    }

    function startFactText({ id, count }) {
        const number = START_MODEL.numberWord(count, tr('codeStudio.numberWords', 'two,three,four,five,six,seven,eight,nine,ten,eleven,twelve')) || formatNumber(count);
        const text = (one, many, key) => (count === 1 ? tr(key + 'One', one) : tr(key, many, { count: number }));
        switch (id) {
            case 'conflicts': return text('one file has conflicts', '{{count}} files have conflicts', 'codeStudio.startConflicts');
            case 'push': return text('one commit is waiting to be pushed', '{{count}} commits are waiting to be pushed', 'codeStudio.startPush');
            case 'unpublished': return tr('codeStudio.startUnpublished', 'the branch {{branch}} is not on the server yet', { branch: state.gitBranch });
            case 'pull': return text('one new commit is on the server', '{{count}} new commits are on the server', 'codeStudio.startPull');
            case 'changed': return text('one file is changed', '{{count}} files are changed', 'codeStudio.startChanged');
            case 'pushed': return tr('codeStudio.startPushed', 'everything is committed and pushed');
            case 'committed': return tr('codeStudio.startCommitted', 'everything is committed');
            default: return tr('codeStudio.startNoGit', 'this workspace has no Git repository yet');
        }
    }

    on('git-status', () => refreshStartPage('head'));

    /* ---- The field for Aura ---- */

    function buildStartField(page) {
        const form = document.createElement('form');
        form.className = 'cs-start-aura';
        form.dataset.startAura = '';
        const label = tr('codeStudio.startAsk', 'What should Aura build next?');
        form.innerHTML = `<span class="cs-start-aura-sign" aria-hidden="true">${csIcon('aura', 16)}</span>
            <textarea name="message" rows="1" autocomplete="off" spellcheck="false" enterkeyhint="send" placeholder="${esc(label)}" aria-label="${esc(label)}"></textarea>
            <button type="submit" class="cs-iconbtn is-ai cs-start-send" title="${esc(tr('desktop.send', 'Send'))}" aria-label="${esc(tr('desktop.send', 'Send'))}">${csIcon('send', 15)}</button>`;
        const box = form.elements.message;
        const send = form.querySelector('[type="submit"]');
        const mic = window.AuraDictation ? window.AuraDictation.createButton({ target: '[name="message"]', scope: '[data-start-aura]' }) : null;
        if (mic) send.before(mic);
        const note = document.createElement('p');
        note.className = 'cs-start-note';
        note.id = `cs-start-note-${studioDomId()}`;
        const place = document.createElement('div');
        place.className = 'cs-start-ask';
        place.append(form, note);
        Object.assign(page, { box, send, mic, note });
        box.addEventListener('input', bind(drawStartField));
        box.addEventListener('keydown', bind(event => {
            if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
            event.preventDefault();
            form.requestSubmit();
        }));
        form.addEventListener('submit', bind(event => {
            event.preventDefault();
            sendFromStart();
        }));
        // The frame of the field belongs to it.
        form.addEventListener('mousedown', event => {
            if (event.target.closest('button, textarea')) return;
            event.preventDefault();
            box.focus();
        });
        return place;
    }

    // The conversation goes on in the view of Aura. While she works, the task waits there in her own field.
    function sendFromStart() {
        const { box } = state.startPage;
        const message = box.value.trim();
        if (auraOutage()) return;
        if (!message) {
            box.focus();
            return;
        }
        box.value = '';
        drawStartField();
        if (state.agentBusy) {
            draftForAura(message);
            flashStatus(tr('codeStudio.auraStillBusy', 'Aura is still working. Your text stays here.'));
            return;
        }
        sendAgentMessage(message);
        focusAgentInput();
    }

    function drawStartField() {
        const { box, send, mic, note } = state.startPage;
        const reason = auraOutage();
        [box, send, mic].forEach(part => { if (part) part.disabled = !!reason; });
        setText(note, reason);
        note.hidden = !reason;
        setAttribute(box, 'aria-describedby', reason ? note.id : null);
        if (!box.offsetParent) return;
        box.style.height = 'auto';
        box.style.height = Math.min(START_FIELD_HEIGHT, box.scrollHeight) + 'px';
    }

    /* ---- Keyboard ---- */

    // Up and down walk through the rows of all lists, Escape goes back to the file.
    function onStartKey(event) {
        if (event.defaultPrevented || event.isComposing) return;
        if (event.key === 'Escape') {
            if (!activeTab()) return;
            event.preventDefault();
            event.stopPropagation();
            closeStartTab();
            return;
        }
        const row = event.target.closest('.cs-start-row');
        if (!row) return;
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && row.startItem.beside) {
            event.preventDefault();
            row.startItem.beside();
            return;
        }
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        const rows = Array.from(state.startPage.element.querySelectorAll('.cs-start-row')).filter(item => item.getClientRects().length);
        const at = rows.indexOf(row);
        const target = rows[{ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key]];
        event.preventDefault();
        if (!target) return;
        target.focus();
        keepOneTabStop(target.parentElement, '.cs-start-row', '.cs-start-row');
    }

    function onStartMenu(event) {
        const row = event.target.closest('.cs-start-row');
        if (event.target.closest('textarea')) return; // the menu of the browser with paste and spelling
        event.preventDefault();
        event.stopPropagation();
        const items = row && row.startItem.menu ? row.startItem.menu() : null;
        if (items) showStudioContextMenu(event, items);
    }

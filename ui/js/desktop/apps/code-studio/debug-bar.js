    // The bar with the controls above the text. Package D4. Its buttons are the commands of debug-commands.js, so a key, the menu
    // and a button always do the same and give the same reason when they cannot.
    //
    // It belongs to the half of the editor that shows where the program stands, and it gives way: to the search field, to the line of
    // the stop, to the caret, to the card of an exception and to the rows that stay at the top. It never hangs over another control.
    // Below 640 pixels it is a row under the text, which gets as much less room.

    const DEBUG_BAR_NARROW = 640;
    const DEBUG_BAR_ASIDE = 105;        // from the minimap, where the text has room for that
    const DEBUG_BAR_GAP = 8;
    const DEBUG_HOLD_MS = 400;
    const DEBUG_HOLD_EVERY = 50;
    const DEBUG_BAR_WAITS = ['preparing', 'connecting', 'building', 'starting', 'ending'];

    /* ---- What it shows ---- */

    function debugBarButtons(program, late) {
        const { can, state: now } = program;
        const live = commandAvailable;
        const button = (id, icon, label, more = {}) => ({ id, icon, label, title: [commandTitle(id), more.off ? knownReason(id) : ''].filter(Boolean).join('\n'), ...more });
        // A step is over before anybody could read that the program runs.
        const runs = !can.resume && now === 'running' && late;
        const off = id => (late ? !live(id) : now !== 'running' && !live(id));
        return [
            runs ? button('debug-continue', 'pause', tr('codeStudio.debugPause', 'Pause'), { off: !can.pause || program.pausing, does: 'pause' })
                : { ...button('debug-continue', 'continue', tr('codeStudio.debugContinue', 'Continue'), { off: off('debug-continue'), does: 'resume' }), title: `${tr('codeStudio.debugContinue', 'Continue')} (${shortcutText('F5')})` },
            button('debug-over', 'step-over', tr('codeStudio.debugStepOver', 'Step over'), { off: off('debug-over'), holds: true }),
            button('debug-into', 'step-into', tr('codeStudio.debugStepInto', 'Step into'), { off: off('debug-into'), holds: true }),
            button('debug-out', 'step-out', tr('codeStudio.debugStepOut', 'Step out'), { off: off('debug-out') }),
            button('debug-start', 'restart', tr('codeStudio.debugRestart', 'Restart'), { off: !live('debug-start') }),
            button('debug-stop', 'stop', tr('codeStudio.debugStop', 'Stop debugging'), { off: !live('debug-stop'), tone: 'danger' })
        ];
    }

    // What it says beside the buttons, while there is nothing to step through.
    function debugBarWords(program) {
        const { state: now, startedAt } = program;
        if (now === 'building') return { text: tr('codeStudio.debugBarBuilding', 'Go is compiling…'), since: startedAt };
        if (now === 'ending') return { text: tr('codeStudio.debugBarEnding', 'Ending…') };
        return DEBUG_BAR_WAITS.includes(now) ? { text: tr('codeStudio.debugBarStarting', 'Starting…'), since: startedAt } : null;
    }

    function debugBarModel(bar) {
        const program = debugProgram();
        if (!program || DEBUG_OVER.includes(program.state)) return null;
        const words = debugBarWords(program);
        const programs = activeDebugPrograms();
        const name = debugMark(debugProgramName(program, programs));
        return {
            words, choice: programs.length > 1 ? { text: name, title: tr('codeStudio.debugOtherProgram', 'Choose the program: {{name}}', { name }) } : null,
            // Before the first stop there is only a way out.
            buttons: debugBarButtons(program, bar.quick !== program).filter(({ id }) => !words || id === 'debug-stop')
        };
    }

    /* ---- Drawing ---- */

    function debugBarOf() {
        const desk = debugPlaceDesk();
        if (desk.bar) return desk.bar;
        const element = document.createElement('div');
        element.className = 'cs-float cs-debug-bar';
        element.setAttribute('role', 'toolbar');
        element.setAttribute('aria-label', tr('codeStudio.debugBar', 'Debugger'));
        element.dataset.away = '';
        // The keyboard stays where it is, or F10 would go to a button after a click.
        element.addEventListener('mousedown', event => event.preventDefault());
        element.addEventListener('contextmenu', event => event.preventDefault());
        element.addEventListener('keydown', bind(event => moveInToolbar(event, element, 'button', false)));
        // quick: the program that has gone on a moment ago.
        const bar = desk.bar = { element, quick: null, look: '', spot: null, frame: 0, timer: 0, clock: 0, hold: 0, watched: null, observer: null };
        bar.observer = new ResizeObserver(bind(() => placeDebugBarSoon(true)));
        registerDisposer(() => removeDebugBar(desk));
        return bar;
    }

    function removeDebugBar(desk) {
        const { bar } = desk;
        if (!bar) return;
        desk.bar = null;
        [bar.timer, bar.hold].forEach(clearTimeout);
        clearInterval(bar.clock);
        cancelAnimationFrame(bar.frame);
        bar.observer.disconnect();
        const had = bar.element.contains(document.activeElement);
        bar.element.remove();
        if (had) focusEditor();
    }

    function drawDebugBar() {
        const desk = debugPlaceDesk();
        const isle = shellPart('[data-editor]');
        if (!isle || !debugIsOn()) return removeDebugBar(desk);
        const bar = debugBarOf();
        const model = debugBarModel(bar);
        const { element } = bar;
        if (!element.isConnected) {
            isle.parentNode.append(element);
            [isle, shellPart('[data-find-widget]')].forEach(part => bar.observer.observe(part));
        }
        const look = JSON.stringify(model);
        if (look !== bar.look) {
            bar.look = look;
            fillDebugBar(bar, model);
        }
        tickDebugBar(bar, model);
        placeDebugBarSoon(!bar.spot);
        return bar;
    }

    function fillDebugBar(bar, { words, choice, buttons }) {
        const { element } = bar;
        const items = [
            choice && { key: 'choice', choice }, words && { key: 'words', words }, ...buttons.map(button => ({ key: button.id, button })), { key: 'values' }
        ].filter(Boolean);
        syncChildren(element, items, createDebugBarPart, updateDebugBarPart);
        keepOneTabStop(element, 'button', '[data-act="debug-over"]');
    }

    function createDebugBarPart({ key, button, words }) {
        if (words) {
            const element = document.createElement('span');
            element.className = 'cs-debug-bar-words';
            element.innerHTML = '<span class="cs-loader"></span><span></span><time></time>';
            return element;
        }
        const element = studioButton('cs-float-btn', () => pressDebugBar(element));
        element.dataset.act = key;
        if (key === 'choice') {
            element.className += ' cs-debug-bar-choice';
            element.innerHTML = `<span></span>${csIcon('debug', 16)}${csIcon('chevron-down', 12)}`; // on a phone the bug stands for the name
            element.setAttribute('aria-haspopup', 'menu');
        } else if (key === 'values') { // Only where the view is not beside the text, see the styles.
            element.className += ' cs-debug-bar-values';
            element.innerHTML = '<span></span>';
            element.firstChild.textContent = tr('codeStudio.debugBarValues', 'Values');
        } else if (button.holds) holdDebugBar(element);
        return element;
    }

    function updateDebugBarPart(element, { words, choice, button }) {
        if (words) setText(element.children[1], words.text);
        if (choice) {
            setText(element.firstChild, choice.text);
            setAttribute(element, 'title', choice.title);
            setAttribute(element, 'aria-label', choice.title);
        }
        if (!button) return;
        const { icon, label, title, off, tone, does } = button;
        if (element.dataset.icon !== icon) {
            element.dataset.icon = icon;
            element.innerHTML = csIcon(icon, 16);
        }
        element.dataset.does = does || '';
        if (tone) element.dataset.csTone = tone;
        setAttribute(element, 'title', title);
        setAttribute(element, 'aria-label', label);
        setAttribute(element, 'aria-disabled', off ? 'true' : null);
    }

    function tickDebugBar(bar, { words }) {
        const time = bar.element.querySelector('time');
        const show = () => { if (time) setText(time, words && words.since ? clockText(Date.now() - words.since) : ''); };
        clearInterval(bar.clock);
        bar.clock = words && words.since ? setInterval(show, 1000) : 0;
        show();
    }

    /* ---- Pressing ---- */

    // It does what it shows: in the moment after "Continue" the same button would already mean "Pause".
    function pressDebugBar(element) {
        const { act, does, held } = element.dataset;
        delete element.dataset.held;
        if (held || element.getAttribute('aria-disabled') === 'true') return;
        if (act === 'choice') chooseInDebugBar(element);
        else if (act === 'values') runCommand('debug-show');
        else if ((!does || debugCan(does)) && commandAvailable(act)) runCommand(act);
    }

    function chooseInDebugBar(anchor) {
        openMenu(anchor, () => activeDebugPrograms().map((program, index, programs) => ({
            label: debugMark(debugProgramName(program, programs)), detail: debugStateText(program), type: 'radio', checked: program === debugProgram(), run: () => chooseDebugProgram(program.id)
        })), { placement: 'bottom-start', label: tr('codeStudio.debugPrograms', 'Programs') });
    }

    // Held down it goes on like a held key: one step after the other, never two at once.
    function holdDebugBar(element) {
        const stop = () => {
            const { bar } = debugPlaceDesk();
            if (bar) clearTimeout(bar.hold);
        };
        const again = bind(() => {
            const { bar } = debugPlaceDesk();
            if (!bar || !element.isConnected) return;
            element.dataset.held = '';
            if (commandAvailable(element.dataset.act) && debugStepIsShown()) runCommand(element.dataset.act);
            if (debugIsOn()) bar.hold = setTimeout(again, DEBUG_HOLD_EVERY);
        });
        element.addEventListener('pointerdown', bind(event => {
            if (event.button || element.getAttribute('aria-disabled') === 'true') return;
            delete element.dataset.held;
            stop();
            debugPlaceDesk().bar.hold = setTimeout(again, DEBUG_HOLD_MS);
        }));
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(name => element.addEventListener(name, bind(stop)));
    }

    /* ---- Its place ---- */

    // anew: what is around it is different, so the first free place counts. Otherwise it stays as long as nothing is below it.
    function placeDebugBarSoon(anew = false) {
        const { bar } = debugPlaceDesk();
        if (!bar) return;
        if (anew) bar.anew = true;
        if (!bar.frame) bar.frame = requestAnimationFrame(bind(() => {
            bar.frame = 0;
            placeDebugBar(bar);
        }));
    }

    function placeDebugBar(bar) {
        const { element } = bar;
        const host = shellPart('[data-editor]');
        if (!host || !element.isConnected) return;
        const isRow = host.clientWidth < DEBUG_BAR_NARROW;
        element.classList.toggle('is-row', isRow);
        keepDebugLineSeen();
        if (isRow) {
            Object.assign(element.style, { left: '', top: '' });
            delete element.dataset.away;
            return;
        }
        const box = element.offsetParent.getBoundingClientRect();
        const scale = box.width / element.offsetParent.offsetWidth || 1;
        const { area, blocked } = debugBarRoom(host, scale);
        const size = { width: element.offsetWidth * scale, height: element.offsetHeight * scale };
        bar.spot = debugBarSpot({ area, blocked, size, scale, last: bar.anew ? null : bar.spot });
        bar.anew = false;
        element.style.left = Math.round((area.left + bar.spot.x - box.left) / scale) + 'px';
        element.style.top = Math.round((area.top + bar.spot.y - box.top) / scale) + 'px';
        delete element.dataset.away;
    }

    // area: the text of the half that has the line, without the minimap. blocked: [{ rect, weight }], what should not be covered.
    function debugBarRoom(host, scale) {
        const stop = debugStopEditor();
        const tab = activeTab();
        const view = stop ? stop.view : tab && (isSourceTab(tab) || tab.takesBreakpoints) ? focusedEditorView(tab) : null;
        const blocked = [];
        const add = (rect, weight) => { if (rect && rect.width && rect.height) blocked.push({ rect, weight }); };
        const find = shellPart('[data-find-widget]');
        if (!find.hidden) add(find.getBoundingClientRect(), 1000);
        if (!view || !view.dom || !view.state) {
            // A page of its own has its controls at the top.
            const pane = (view && view.textarea ? view.textarea : host).getBoundingClientRect();
            return { area: { left: pane.left, right: pane.right, top: pane.top, bottom: pane.bottom, low: !view }, blocked };
        }
        const { left, right } = visibleCode(view, true);
        const { top, bottom } = view.dom.getBoundingClientRect();
        host.querySelectorAll('.cs-conflict-bar, .cs-debug-strip, .cs-inline-card, .cs-debug-exception').forEach(other => add(other.getBoundingClientRect(), 200));
        const words = (element, weight) => {
            const range = document.createRange();
            range.selectNodeContents(element);
            add(range.getBoundingClientRect(), weight);
        };
        view.dom.querySelectorAll('.cs-stop-line').forEach(line => words(line, 60));
        view.dom.querySelectorAll('.cs-sticky-code').forEach(line => words(line, 10));
        const caret = view.hasFocus && view.coordsAtPos(view.state.selection.main.head);
        if (caret) add(new DOMRect(caret.left - 40 * scale, caret.top, 160 * scale, caret.bottom - caret.top), 40);
        return { area: { left, right, top, bottom }, blocked };
    }

    // The first of its places where nothing is below it, else the one that hides the least.
    function debugBarSpot({ area, blocked, size, scale, last }) {
        const { left, right, top, bottom, low } = area;
        const gap = DEBUG_BAR_GAP * scale;
        const lowest = bottom - top - size.height - 2 * gap;
        const most = right - left - size.width - gap;
        const aside = Math.max(gap, most - (right - left > 700 * scale ? DEBUG_BAR_ASIDE * scale - gap : gap));
        const find = blocked.find(({ weight }) => weight === 1000);
        const below = find ? find.rect.bottom - top + gap : 0;
        const beside = find ? find.rect.left - left - size.width - 1.5 * gap : 0;
        const sticky = Math.max(0, ...blocked.filter(({ weight }) => weight === 10).map(({ rect }) => rect.bottom - top)) + gap;
        const places = low ? [[aside, lowest]] : [[aside, gap], ...(beside > gap ? [[beside, gap]] : []), ...(below > 0 ? [[aside, below]] : []), [aside, sticky], [aside, sticky + size.height + 3 * gap], [aside, lowest]];
        const cost = ([x, y]) => blocked.reduce((sum, { rect, weight }) => {
            const over = Math.min(rect.right, left + x + size.width + gap / 2) > Math.max(rect.left, left + x - gap / 2) && Math.min(rect.bottom, top + y + size.height + 2) > Math.max(rect.top, top + y - 2);
            return over ? sum + weight : sum;
        }, y > lowest + 1 ? 500 : 0);
        if (last && last.x <= most && !cost([last.x, last.y])) return last;
        const costs = places.map(cost);
        const [x, y] = places[costs.indexOf(Math.min(...costs))];
        return { x, y };
    }

    /* ---- When ---- */

    on('debug-state', ({ program, change }) => {
        if (!program || ['threads', 'breakpoints', 'values', 'store'].includes(change)) return;
        const { bar } = debugPlaceDesk();
        if (change === 'resume' && bar && program === debugProgram()) {
            clearTimeout(bar.timer);
            bar.quick = program;
            bar.timer = setTimeout(bind(() => { bar.quick = null; drawDebugBar(); }), DEBUG_RUNS_MS);
            return;
        }
        if (['stop', 'end'].includes(change) && bar && bar.quick === program) {
            clearTimeout(bar.timer);
            bar.quick = null;
        }
        // Between a step and its end nothing is different, and thirty of them can come in a second.
        if (bar && bar.quick === program && program.stepping) return;
        drawDebugBar();
    });
    onDebugPlace(() => placeDebugBarSoon());
    ['layout', 'editor-mount', 'editor-focus'].forEach(name => on(name, () => placeDebugBarSoon(true)));
    registerEditorExtension('debug-bar', {
        create: (_tab, cm) => [
            cm.EditorView.updateListener.of(bind(update => { if (debugPlaces() && (update.selectionSet || update.docChanged || update.geometryChanged)) placeDebugBarSoon(); })),
            cm.EditorView.domEventHandlers({ scroll: bind(() => { if (debugPlaces()) placeDebugBarSoon(); }) })
        ]
    });

    // The run group in the deck: what is chosen and how it stands, start or restart, stop. deck.js puts it into the title bar and
    // asks renderDeckRun() after every step. The menu behind the name is in run-menu.js.

    function deckRunMarkup() {
        return `<div class="cs-run" role="group" aria-label="${esc(tr('desktop.menu_run', 'Run'))}">
                <button type="button" class="cs-run-entry" data-run-entry aria-haspopup="dialog"><span class="cs-run-badge"></span><span class="cs-run-label"></span><span class="cs-run-count" hidden></span>${csIcon('chevron-down', 12)}</button>
                <button type="button" class="cs-run-start" data-action="run"></button>
                <button type="button" class="cs-run-stop" data-action="stop">${csIcon('stop', 14)}<span class="cs-run-stop-name"></span></button>
            </div>`;
    }

    // group: the element of deckRunMarkup().
    function wireDeckRun(group) {
        const click = (selector, fn) => {
            const button = group.querySelector(selector);
            button.addEventListener('click', bind(() => fn(button)));
        };
        click('[data-action="run"]', () => runCommand('run-entry'));
        click('[data-action="stop"]', () => (stopNeedsNames() ? openRunMenu() : runCommand('stop-run')));
        click('[data-run-entry]', openRunMenu);
        // The tooltip says how long it has been running. Nobody needs that written anew every second.
        ['pointerenter', 'focusin'].forEach(name => group.addEventListener(name, bind(renderDeckState)));
    }

    const RUN_DECK_SIGNS = {
        loading: () => '<span class="cs-loader"></span>', running: () => '<span class="cs-run-dot"></span>', failed: () => '<span class="cs-run-dot is-failed"></span>',
        unknown: () => csIcon('warning', 14), file: () => csIcon('run-file', 14)
    };

    // The narrowest deck has no room for the name of what is chosen. While several programs run, Stop shows them all there.
    function stopNeedsNames() { return state.deck.level >= DECK_LEVELS && askedRuns().length > 1; }

    // Tests with every save must not move the buttons.
    function askedRuns() { return activeRuns().filter(run => !runIsQuiet(run)); }

    // F5 on an entry that runs means its run, unless another one starts beside it.
    function runThatStartsAgain() {
        const { deck } = meantRunsNow();
        return RUNS.isActive(deck) && selectedRunEntry().again !== 'parallel' ? deck : null;
    }

    function runEntryTitle() {
        const held = pendingRunChoice();
        if (held) return tr('codeStudio.runNamed', 'Run: {{name}}', { name: held.name });
        const run = runThatStartsAgain();
        const label = runEntryLabel(selectedRunEntry());
        if (!run) return tr('codeStudio.runNamed', 'Run: {{name}}', { name: label });
        const isOneOf = askedRuns().filter(other => RUNS.sameEntry(other, run.entry)).length > 1;
        return tr('codeStudio.runRestartNamed', 'Restart: {{name}}', { name: isOneOf ? runName(run) : label });
    }

    // Called after every step, so it writes only what is different.
    function renderDeckRun(group, ready) {
        const entry = selectedRunEntry();
        const held = pendingRunChoice();
        const label = held ? shownName(held.name, 30) : runEntryLabel(entry);
        const { deck: run, isNamed } = meantRunsNow();
        const active = askedRuns();
        const running = RUNS.isActive(run);
        const button = group.querySelector('[data-run-entry]');
        const badge = button.querySelector('.cs-run-badge');
        const sign = held || state.runStarting || (running && run.stopping) ? 'loading' : running ? (runsTrouble() ? 'unknown' : 'running') : run && runIsNews(run.id) ? 'failed' : runEntrySign(entry) || 'file';
        if (badge.dataset.sign !== sign) {
            badge.dataset.sign = sign;
            badge.innerHTML = Object.hasOwn(RUN_DECK_SIGNS, sign) ? RUN_DECK_SIGNS[sign]() : fileBadge(sign);
        }
        setText(button.querySelector('.cs-run-label'), label);
        const count = button.querySelector('.cs-run-count');
        count.hidden = active.length < 2;
        setText(count, count.hidden ? '' : formatNumber(active.length));
        const several = count.hidden ? '' : tr('codeStudio.runsActive', '{{count}} programs are running', { count: formatNumber(active.length) });
        const choose = [run ? `${label}: ${runText(viewOfRun(run).word)}` : tr('codeStudio.runChoose', 'Choose what to run: {{name}}', { name: label }), several].filter(Boolean).join('\n');
        button.disabled = !ready;
        setAttribute(button, 'title', choose);
        setAttribute(button, 'aria-label', choose);
        const start = group.querySelector('[data-action="run"]');
        const again = !!runThatStartsAgain();
        start.disabled = !ready || !!state.runStarting || !commandAvailable('run-entry');
        setIcon(start, again ? 'restart' : 'run', 14);
        const title = commandLabel('run-entry');
        setAttribute(start, 'title', [`${title} (${shortcutText('F5')})`, knownReason('run-entry')].filter(Boolean).join('\n'));
        setAttribute(start, 'aria-label', title);
        const stop = group.querySelector('[data-action="stop"]');
        const target = whatStopMeans();
        const session = target && target.session;
        // The names come from the menu then, see stopNeedsNames().
        const names = active.length > 1 ? tr('codeStudio.stopWhich', 'Choose what to stop…') : '';
        stop.hidden = !active.length && !shellRunLasts(session);
        stop.disabled = !target && !names;
        setText(stop.lastChild, target ? stopName(target) : '');
        setAttribute(stop, 'data-named', String(!session && isNamed));
        setAttribute(stop, 'data-several', String(!!names));
        const isMenu = !!names && stopNeedsNames();
        setAttribute(stop, 'aria-haspopup', isMenu ? 'dialog' : null);
        setAttribute(stop, 'title', isMenu ? names : target ? commandTitle('stop-run') : whyNotStop());
        setAttribute(stop, 'aria-label', isMenu ? names : target ? commandLabel('stop-run') : whyNotStop());
    }

    // What decides about the width of the group, for fitDeck().
    function deckRunText(group) { return Array.from(group.children, child => (child.hidden ? '' : child.textContent || '+')).join('/'); }

    on('runs', () => {
        renderDeckState();
        renderWindowMenus();
    });

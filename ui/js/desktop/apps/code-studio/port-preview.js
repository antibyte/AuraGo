    // The page of a port in the preview dock: a source of preview-sources.js. openPort() in port-open.js shows it, port-info.js
    // says what it cannot do, port-keyboard.js keeps it from taking the keyboard.
    //   showPortPage(port, path, { focus })   resolves with true when the page is on its way into the frame
    //   checkPortPage()                       looks whether the program behind the page is still the same
    //
    // The page is a foreign program. Its frame gets the rights frameSandbox() allows and no others. Every load makes a new frame,
    // which takes the place of the old one once it shows something: the rights always belong to the address, the browser keeps
    // no address in its history, and what was there stays in sight meanwhile. A frame is never moved, because that loads its
    // page again. All that is known about the page here comes from the server, and what the page itself says is only a hint.
    //
    // The page goes with the workspace, with the login and with the right to write, and comes back by itself after the last
    // two. When its program ends it stays under a cover until the program answers again.
    //
    // Loads nobody has asked for are counted, whatever their cause. After PORT_RELOADS_MAX in a row no error, message or login
    // brings the page back, only a button. A program the server sees starting again still does, but only every PORT_STEADY_MS.

    const PORT_RELOAD_MS = 2000;         // between two loads nobody has asked for
    const PORT_RELOADS_MAX = 5;          // in a row, until a page has stayed for PORT_STEADY_MS
    const PORT_STEADY_MS = 10000;
    const PORT_MESSAGES_MAX = 20;        // of a page in a second. What comes after them is not looked at
    const PORT_FLOOD = 5000;             // of a page in a second: the desktop does nothing else any more
    const PORT_LOOK_MS = 10000;          // between two looks at the list because of a message
    const PORT_SHOW_MS = 600;            // a page that has not finished by then is shown as far as it is,
    const PORT_SWAP_MS = 1500;           // or takes the place of the one before
    const PORT_SETTLE_MS = 80;           // the error page of AuraGo says so right after it has loaded

    // phase: empty, loading, ready or error. program: who listened when the page was loaded, { entry, owner, name }.
    // cover: null, 'starting', 'silent', 'ended', 'other' or 'restarts'. trouble: what portTrouble() says. gone: nobody listened
    // after it. alone: loaded without anybody asking. tries: such loads in a row. steadyAt: when the page had finished loading.
    // late: the program is not there yet, and that was said. sawPause, outlasted: see debug-ports.js. notes: what was said beside the page. lookedAt: when a message
    // has led to a look at the list. guard: guardPortKeyboard().
    // path: as it was asked for; the page may have gone elsewhere since. line: see port-info.js.
    function newPortPage(port = 0) {
        return {
            port, path: '/', mode: '', limits: [], expiresAt: 0, phase: 'empty', busy: false, program: null, cover: null, trouble: null, gone: false, line: null,
            frame: null, next: null, guard: null, turn: 0, alone: false, tries: 0, late: false, sawPause: false, outlasted: false, reused: false, loadedAt: 0, lastLoad: 0, steadyAt: 0, timer: 0,
            notes: new Set(), lookedAt: -Infinity
        };
    }

    // One timer for each page: for showing a slow one, or for the next load. It is 0 while none runs.
    function waitForPort(page, ms, then) {
        stopPortWait(page);
        page.timer = setTimeout(bind(() => {
            page.timer = 0;
            if (state.portPage === page) then();
        }), ms);
    }

    function stopPortWait(page) {
        clearTimeout(page.timer);
        page.timer = 0;
    }

    function portPage() { return state.portPage || (state.portPage = newPortPage()); }

    function portPageIsShown() { return !!(state.portPage && state.portPage.port) && viewIsVisible('preview') && previewSourceId() === 'port'; }

    function portPagePart(selector) { return state.portParts ? state.portParts.querySelector(selector) : null; }

    function showPortPage(port, path, { focus = false } = {}) {
        let page = portPage();
        const other = page.port !== port;
        const stays = !other && (path === undefined || path === page.path) && ['loading', 'ready'].includes(page.phase) && !page.cover;
        if (other) {
            clearPortPage();
            page = state.portPage = newPortPage(port);
        }
        if (!stays) Object.assign(page, { path: path === undefined ? page.path : path, phase: 'loading', line: null });
        showPreviewSource('port', { focus });
        drawPortPage();
        return stays ? Promise.resolve(true) : loadPortPage();
    }

    /* ---- Loading ---- */

    // reuse: the same address once more, where the mode allows that. alone: nobody has asked for it.
    async function loadPortPage({ reuse = false, alone = false } = {}) {
        const instance = state;
        const page = portPage();
        const turn = page.turn + 1;
        const here = () => isLiveInstance(instance) && instance.portPage === page && page.turn === turn;
        const known = reuse && page.frame && page.mode !== 'gateway' && page.expiresAt > Date.now() ? { url: page.frame.getAttribute('src'), mode: page.mode, limits: page.limits, expires_at: new Date(page.expiresAt).toISOString() } : null;
        stopPortWait(page);
        dropPortFrame(page, 'next');
        Object.assign(page, { turn, phase: 'loading', busy: true, late: alone && page.late, trouble: null, alone, tries: alone ? page.tries + 1 : 0, reused: !!known, loadedAt: performance.now(), lastLoad: Date.now(), steadyAt: 0, sawPause: portPageIsPaused(page), outlasted: false });
        if (!alone) page.notes.clear();
        drawPortPage();
        try {
            const address = known ? readPortPage(known) : await requestPortPage(page.port, page.path, { wanted: here, waits: () => { if (here()) runWithInstance(instance, () => portPageIsLate(page)); } });
            if (!here()) return false;
            return runWithInstance(instance, () => showPortFrame(page, address));
        } catch (err) {
            if (here() && err.code !== 'workspace_changed') runWithInstance(instance, () => failPortPage(err));
            return false;
        }
    }

    function portPageIsLate(page) {
        if (page.late) return;
        page.late = true;
        drawPortPage();
    }

    // The only place that makes a frame, and the only one the address goes to.
    function showPortFrame(page, { url, sandbox, origin, mode, limits, expiresAt }) {
        const device = portPagePart('.cs-hp-device');
        if (!device) return false;
        const frame = document.createElement('iframe');
        frame.className = 'cs-hp-frame cs-port-frame';
        frame.setAttribute('sandbox', sandbox);
        frame.referrerPolicy = 'no-referrer';
        frame.title = tr('codeStudio.portFrameTitle', 'Page of port {{port}}. The shortcuts of the desktop do not work inside it.', { port: page.port });
        frame.inert = true;
        frame.csOrigin = origin;
        frame.src = url;
        Object.assign(page, { mode, limits, expiresAt, next: frame });
        // It also comes when the page has loaded itself anew.
        frame.addEventListener('load', bind(() => setTimeout(bind(() => portFrameArrived(page, frame, true)), PORT_SETTLE_MS)));
        waitForPort(page, page.frame ? PORT_SWAP_MS : PORT_SHOW_MS, () => portFrameArrived(page, frame, false));
        if (!page.guard) page.guard = guardPortKeyboard(page);
        device.append(frame);
        return true;
    }

    // Called when the page has loaded, or when it takes too long to wait for that.
    function portFrameArrived(page, frame, loaded) {
        if (state.portPage !== page || ![page.next, page.frame].includes(frame)) return;
        if (page.next === frame) {
            const focused = [page.frame, frame].includes(document.activeElement);
            stopPortWait(page);
            dropPortFrame(page, 'frame');
            frame.inert = false;
            frame.classList.add('is-shown');
            Object.assign(page, { frame, next: null, phase: 'ready', cover: null, gone: false, program: portProgramNow(page.port) || page.program });
            tellPortLimits(page);
            if (focused) frame.focus();
            followPorts(state.workspaceId, true); // Who is it that answers?
        }
        if (loaded) Object.assign(page, { busy: false, late: false, steadyAt: Date.now() });
        drawPortPage();
    }

    function dropPortFrame(page, name) {
        if (page[name]) page[name].remove();
        page[name] = null;
        if (page.frame || page.next || !page.guard) return;
        page.guard.end();
        page.guard = null;
    }

    function clearPortPage() {
        const page = state.portPage;
        if (!page) return;
        page.turn += 1;
        stopPortWait(page);
        dropPortFrame(page, 'next');
        dropPortFrame(page, 'frame');
    }

    // Again as before: the same address in a new frame, or a new one after a change or an error.
    function reloadPortPage() {
        const page = portPage();
        if (page.port) loadPortPage({ reuse: page.phase === 'ready' && !page.cover });
    }

    function portPathText() { return tr('codeStudio.portPathWrong', 'Only a path on this port. It begins with a single slash and has no ".." in it.'); }

    function openPortPath(text) {
        const page = portPage();
        const path = PORTS.pagePath(text);
        if (path === null) {
            sayPortLine('path', portPathText());
            return;
        }
        Object.assign(page, { path, line: null });
        loadPortPage();
        // The keyboard may stay in the field, which then shows what is opened.
        portPagePart('[data-port-path]').value = path;
    }

    /* ---- When it fails ---- */

    function failPortPage(err) {
        const page = portPage();
        const trouble = portTrouble(err);
        const { place, late } = PORTS.portErrorInfo(trouble.code);
        if (place === 'note') {
            // Once is enough, also for somebody who has closed the line.
            if (!page.notes.has(trouble.code)) sayPortLine('note', trouble.text);
            page.notes.add(trouble.code);
            return;
        }
        if (place === 'path') {
            Object.assign(page, { phase: page.frame ? 'ready' : 'empty', busy: false });
            sayPortLine('path', trouble.text);
            drawPortPage();
            return;
        }
        if (portPageOutlasts(page, trouble.code)) return;
        const tired = portPageIsTired(page);
        // The address was old, and nobody can know that before.
        if (trouble.code === 'port_expired' && page.reused && !tired) {
            loadPortPage({ alone: true });
            return;
        }
        stopPortWait(page);
        dropPortFrame(page, 'next');
        Object.assign(page, { busy: false, steadyAt: 0 });
        // A program that is just starting answers late, or resets the first connections. That is no news.
        if (late && !tired && (page.alone || page.late || portIsYoung(page.port))) {
            Object.assign(page, { alone: true, late: true, phase: page.frame ? 'ready' : 'loading', cover: page.frame ? page.cover || 'starting' : null });
            waitForPort(page, PORT_RELOAD_MS, () => loadPortPage({ alone: true }));
            drawPortPage();
            return;
        }
        dropPortFrame(page, 'frame');
        Object.assign(page, { phase: 'error', trouble: { ...trouble, at: performance.now() }, cover: null, gone: !portEntry(page.port), program: portProgramNow(page.port) || page.program });
        drawPortPage();
        if (trouble.code !== 'unauthorized') followPorts(state.workspaceId, true);
    }

    // Whether the page has been loaded too often without anybody asking. One that has stayed for a while starts the count anew,
    // and its program is no longer one that is just starting.
    function portPageIsTired(page) {
        if (page.steadyAt && Date.now() - page.steadyAt > PORT_STEADY_MS) Object.assign(page, { tries: 0, alone: false, late: false });
        return page.tries >= PORT_RELOADS_MAX;
    }

    // The error page of AuraGo tells its code. Any page can send the same, so it counts only from the frame itself, and leads to
    // a text of our own and a look at the list. Any other code of ours leads to that look alone: how it is with the login and
    // the rules only the server knows, and checkPortPage() hears it.
    function onPortMessage(event) {
        const page = state.portPage;
        const frame = page && [page.next, page.frame].find(item => item && item.contentWindow && item.contentWindow === event.source);
        if (!frame || frame.csFailed || event.origin !== frame.csOrigin) return;
        const now = performance.now();
        // The count belongs to the frame: the next one may have something real to say at once.
        if (!frame.csHeard || now - frame.csHeard.since >= 1000) frame.csHeard = { since: now, count: 0 };
        frame.csHeard.count += 1;
        if (frame.csHeard.count > PORT_FLOOD) { holdPortPage(page, 'port_flood'); return; }
        if (frame.csHeard.count > PORT_MESSAGES_MAX) return;
        const code = PORTS.messageCode(event.data);
        if (PORTS.isPageCode(code)) {
            // Beside a note this page is over: another frame takes its place, or none.
            frame.csFailed = PORTS.portErrorInfo(code).place !== 'note';
            failPortPage(code);
        } else if (RUN_CODES.codesOf('port').includes(code) && now - page.lookedAt >= PORT_LOOK_MS) {
            page.lookedAt = now;
            followPorts(state.workspaceId, true);
        }
    }

    // The page has taken the keyboard twice, or sends more messages than the desktop can hear. Without a frame it can do nothing
    // any more, and only the user brings it back.
    function holdPortPage(page, code) {
        page.turn += 1;
        stopPortWait(page);
        dropPortFrame(page, 'next');
        dropPortFrame(page, 'frame');
        const isFlood = code === 'port_flood';
        const title = isFlood ? tr('codeStudio.portFloodTitle', 'The page held up the desktop') : tr('codeStudio.portKeyboardTitle', 'The page tried to take the keyboard');
        const text = isFlood ? tr('codeStudio.portFloodText', 'It sent AuraGo thousands of messages in a second. In a tab of its own it disturbs nobody.')
            : tr('codeStudio.portKeyboardText', 'It took it twice without a click from you, and could have read along what you type.');
        Object.assign(page, { phase: 'error', busy: false, cover: null, line: null, trouble: { code, title, text, at: performance.now() } });
        drawPortPage();
    }

    function portPageIsHeld(page) { return page.phase === 'error' && ['port_keyboard', 'port_flood'].includes(page.trouble.code); }

    /* ---- The program behind it ---- */

    function portProgramNow(port) {
        const entry = portEntry(port);
        return entry ? { entry, owner: PORTS.ownerOf(entry, runOfPort(entry)), name: portProgram(entry) } : null;
    }

    function portIsYoung(port) {
        const run = runOfPort(portEntry(port));
        return portMayCome() || !!run && runsNow() - Date.parse(run.started_at) < PORT_YOUNG_MS;
    }

    function checkPortPage() {
        const page = state.portPage;
        if (!page || !page.port || !state.portParts || portPageIsHeld(page)) return;
        const book = portBook();
        const barred = !canWrite() ? 'desktop_readonly' : book.trouble && book.trouble.status === 401 ? 'unauthorized' : '';
        const waiting = page.phase === 'error' ? page.trouble.code : '';
        // The way to the program has ended with the login or the rules. What the page has shown is not for the next one.
        if (barred) {
            if (waiting !== barred) {
                page.turn += 1;
                failPortPage(barred);
            }
            return;
        }
        // Its answer was too late, and that says nothing about the program. See debug-ports.js.
        if (page.outlasted) {
            if (!page.timer && !portPageIsPaused(page)) loadPortPageAgain(page);
            return;
        }
        if (!book.known || book.trouble || book.askedAt < page.loadedAt) return;
        if (['desktop_readonly', 'unauthorized'].includes(waiting)) {
            if (book.askedAt > page.trouble.at && !portPageIsTired(page)) loadPortPageAgain(page);
            return;
        }
        const now = portProgramNow(page.port);
        // Another run was started by somebody.
        if (now && page.program && page.program.entry && (now.entry.run_id !== page.program.entry.run_id || now.entry.debug_session !== page.program.entry.debug_session)) page.tries = 0;
        const what = PORTS.whatHappened(page.program || { entry: null }, now && now.entry, now ? now.owner : '');
        if (page.phase === 'error') {
            if (!PORTS.portErrorInfo(waiting).waits || book.askedAt < page.trouble.at) return;
            if (what === 'gone') page.gone = true;
            else if (page.gone || what !== 'same') loadPortPageAgain(page);
        } else if (page.phase === 'ready' && !page.timer) {
            if (!page.program) page.program = now;
            if (what === 'again') loadPortPageAgain(page);
            else coverPortPage(what === 'gone' ? silenceOf(page) : what === 'other' ? 'other' : null);
        }
    }

    // Why nobody listens: the program is just starting, it runs and has closed the port, or it has ended.
    function silenceOf(page) {
        const owner = page.program ? page.program.owner : '';
        const run = portRuns().find(item => PORTS.ownerOf(null, item) === owner);
        if (state.runStarting || run && runsNow() - Date.parse(run.started_at) < PORT_YOUNG_MS) return 'starting';
        return run ? 'silent' : 'ended';
    }

    function coverPortPage(cover) {
        const page = portPage();
        if (page.cover === cover) return;
        page.cover = cover;
        drawPortPage();
    }

    // At most every two seconds, however often the program starts anew, and less often when it does so all the time.
    function loadPortPageAgain(page) {
        const tired = portPageIsTired(page);
        const rest = page.lastLoad + (tired ? PORT_STEADY_MS : PORT_RELOAD_MS) - Date.now();
        if (rest <= 0) {
            loadPortPage({ alone: true });
            return;
        }
        if (tired && page.phase === 'ready') coverPortPage('restarts');
        waitForPort(page, rest, checkPortPage);
    }

    /* ---- What is on screen ---- */

    function mountPortPage(host, bar) {
        const page = portPage();
        state.portParts = bar.parentNode;
        const text = (key, fallback) => esc(tr(key, fallback));
        bar.insertAdjacentHTML('beforeend', `
            <button type="button" class="cs-iconbtn" data-port-action="reload" aria-label="${text('codeStudio.previewReload', 'Reload preview')}" title="${text('codeStudio.previewReload', 'Reload preview')}">${csIcon('refresh', 15)}</button>
            <form class="cs-field cs-hp-address cs-port-address">
                <button type="button" class="cs-port-number" data-port-action="ports" aria-haspopup="menu"><span></span>${csIcon('chevron-down', 11)}</button>
                <input type="text" data-port-path spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="/" aria-label="${text('codeStudio.portPath', 'Path the page was opened with')}" title="${text('codeStudio.portPath', 'Path the page was opened with')}">
            </form>
            <button type="button" class="cs-iconbtn" data-port-action="device" aria-haspopup="menu"></button>
            <button type="button" class="cs-iconbtn" data-port-action="info" aria-haspopup="dialog" aria-label="${text('codeStudio.portInfo', 'How this page is shown')}" title="${text('codeStudio.portInfo', 'How this page is shown')}">${csIcon('info', 15)}</button>`);
        host.innerHTML = `
            <div class="cs-port-line" hidden></div>
            <div class="cs-hp-stage" data-port-stage data-status="empty">
                <div class="cs-hp-device"></div>
                <div class="cs-hp-loading" role="status"><span class="cs-loader" aria-hidden="true"></span><span data-port-loading></span></div>
                <div class="cs-port-cover" hidden><div class="cs-port-cover-box"><span class="cs-port-cover-sign" aria-hidden="true"></span><span class="cs-port-cover-text" role="status"></span><span class="cs-port-cover-steps"></span></div></div>
                <div class="cs-empty cs-hp-card" hidden></div>
                <div class="cs-hp-float"><div class="cs-hp-size" hidden></div></div>
            </div>`;
        wirePortPage(host, bar);
        // The view was built anew: the frame of before has gone with it.
        if (page.port && page.phase !== 'loading' && !portPageIsHeld(page)) loadPortPage();
        drawPortPage();
    }

    function wirePortPage(host, bar) {
        const actions = {
            reload: reloadPortPage, ports: button => openMenu(button, portPageMenu, { label: tr('codeStudio.portsShow', 'Ports') }),
            device: button => openPreviewDeviceMenu(button, drawPortPage), info: button => openPortInfo(button, portPage())
        };
        bar.querySelectorAll('[data-port-action]').forEach(button => button.addEventListener('click', bind(() => actions[button.dataset.portAction](button))));
        const input = bar.querySelector('[data-port-path]');
        bar.querySelector('form').addEventListener('submit', bind(event => {
            event.preventDefault();
            if (portPage().port) openPortPath(input.value);
        }));
        input.addEventListener('focus', () => input.select());
        input.addEventListener('input', bind(() => clearPortLine('path')));
        input.addEventListener('blur', bind(() => requestAnimationFrame(bind(drawPortPage))));
        input.addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape' || input.value === portPage().path) return;
            event.preventDefault();
            event.stopPropagation();
            input.value = portPage().path;
            clearPortLine('path');
            input.select();
        }));
        const observer = new ResizeObserver(bind(() => { if (portPageIsShown()) sizePortStage(); }));
        observer.observe(host.querySelector('[data-port-stage]'));
        registerDisposer(() => observer.disconnect());
        if (state.portMessages) return;
        state.portMessages = bind(onPortMessage);
        window.addEventListener('message', state.portMessages);
        const listener = state.portMessages;
        registerDisposer(() => window.removeEventListener('message', listener));
        registerDisposer(bind(clearPortPage));
    }

    function portPageMenu() {
        const page = portPage();
        const reason = canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        const open = studioPorts().map(entry => ({ type: 'radio', icon: 'ports', label: ':' + entry.port, detail: portProgram(entry), checked: entry.port === page.port, disabled: !!reason, reason, run: () => openPort(entry.port) }));
        return [
            ...open, ...(open.length ? [{ type: 'separator' }] : []),
            ...(page.port ? [{ icon: 'copy', label: tr('codeStudio.portCopy', 'Copy address'), detail: 'localhost:' + page.port, run: () => copyPortAddress(page.port) }] : []),
            ...commandMenu(['port-open', 'ports-show'])
        ];
    }

    function sizePortStage() {
        const { phase, frame } = portPage();
        sizePreviewStage(portPagePart('[data-port-stage]'), phase === 'ready' || !!frame);
    }

    function drawPortPage() {
        const page = state.portPage;
        if (!page || !state.portParts || !state.portParts.isConnected) return;
        const stage = portPagePart('[data-port-stage]');
        const input = portPagePart('[data-port-path]');
        const number = portPagePart('.cs-port-number');
        const reload = portPagePart('[data-port-action="reload"]');
        const loading = page.phase === 'loading';
        setAttribute(stage, 'data-status', loading && page.frame ? 'reloading' : page.phase);
        setAttribute(stage, 'aria-busy', String(page.busy));
        setText(number.firstElementChild, page.port ? ':' + page.port : tr('codeStudio.portNone', 'Port'));
        setAttribute(number, 'aria-label', page.port ? tr('codeStudio.portNumber', 'Port {{port}}', { port: page.port }) : tr('codeStudio.portChoose', 'Choose a port'));
        setAttribute(number, 'title', page.port ? [tr('codeStudio.portNumber', 'Port {{port}}', { port: page.port }), page.program && page.program.name].filter(Boolean).join(', ') : tr('codeStudio.portChoose', 'Choose a port'));
        if (document.activeElement !== input && !(page.line && page.line.kind === 'path')) input.value = page.port ? page.path : '';
        input.disabled = reload.disabled = !page.port;
        reload.classList.toggle('is-busy', page.busy);
        setText(portPagePart('[data-port-loading]'), !loading || page.frame ? '' : page.late ? tr('codeStudio.portWaits', 'Waiting for an answer on port {{port}}…', { port: page.port }) : '');
        drawPreviewDeviceButton(portPagePart('[data-port-action="device"]'));
        if (page.frame) page.frame.inert = !!page.cover;
        drawPortLine();
        drawPortCover();
        drawPortCard();
        if (portPageIsShown()) sizePortStage();
        refreshHeads();
    }

    // Buttons as { id, icon, label, run }. They are made anew only when something has changed, so the focus stays.
    function drawPortSteps(host, steps, { small = false } = {}) {
        const shown = steps.map(step => `${step.id}:${step.label}`).join('|');
        host.csSteps = steps;
        if (host.dataset.shown === shown) return;
        const focused = host.contains(document.activeElement);
        host.dataset.shown = shown;
        host.replaceChildren(...steps.map(({ id, icon, label }, index) => {
            const button = studioButton('cs-btn' + (small ? ' is-small' : index ? '' : ' is-primary'), () => host.csSteps.find(step => step.id === id).run());
            button.dataset.portStep = id;
            button.innerHTML = `${csIcon(icon, 14)}<span>${esc(label)}</span>`;
            return button;
        }));
        if (focused && host.firstChild) host.firstChild.focus();
    }

    function drawPortCover() {
        const page = portPage();
        const cover = portPagePart('.cs-port-cover');
        const shown = !!page.cover && !!page.frame;
        cover.hidden = !shown;
        if (!shown) return;
        const now = portProgramNow(page.port);
        const name = page.cover === 'other' && now ? now.name : page.program ? page.program.name : tr('codeStudio.portUnknown', 'Unknown program');
        const texts = {
            starting: tr('codeStudio.portCoverStarting', '{{name}} is starting. The preview reloads as soon as the server answers.', { name }),
            silent: tr('codeStudio.portCoverSilent', 'Nothing answers on port {{port}} at the moment. The preview reloads as soon as it does.', { port: page.port }),
            ended: tr('codeStudio.portCoverEnded', 'The server has ended. The preview reloads as soon as it answers again.'),
            other: tr('codeStudio.portCoverOther', '{{name}} answers on port {{port}} now.', { name, port: page.port }),
            restarts: tr('codeStudio.portCoverRestarts', '{{name}} keeps restarting. The preview waits a moment before it reloads.', { name })
        };
        const run = page.program && [...debuggedRuns(), ...studioRuns()].find(item => PORTS.ownerOf(null, item) === page.program.owner);
        const steps = {
            starting: [], silent: portSteps(['output'], page.port, reloadPortPage, run), ended: portSteps(['start'], page.port, reloadPortPage, run),
            other: [{ id: 'open', icon: 'preview', label: tr('codeStudio.searchOpenResult', 'Open'), run: () => loadPortPage() }],
            restarts: [{ id: 'reload', icon: 'refresh', label: tr('codeStudio.portReloadNow', 'Reload now'), run: () => loadPortPage() }]
        }[page.cover];
        const sign = portPagePart('.cs-port-cover-sign');
        const busy = ['starting', 'restarts'].includes(page.cover) || page.phase === 'loading';
        sign.classList.toggle('cs-loader', busy);
        setIcon(sign, busy ? '' : page.cover === 'other' ? 'info' : 'offline', 16);
        setText(portPagePart('.cs-port-cover-text'), texts[page.cover]);
        drawPortSteps(portPagePart('.cs-port-cover-steps'), page.phase === 'loading' ? [] : steps);
    }

    // Instead of the page: why there is none, and the way on.
    function drawPortCard() {
        const page = portPage();
        const card = portPagePart('.cs-hp-card');
        const failed = page.phase === 'error';
        card.hidden = !failed && page.phase !== 'empty';
        setAttribute(card, 'role', failed ? 'alert' : null);
        const shown = card.hidden ? '' : JSON.stringify([page.phase, page.port, page.trouble && page.trouble.text]);
        if (card.dataset.shown !== shown) {
            card.dataset.shown = shown;
            card.innerHTML = card.hidden ? '' : failed ? emptyPageParts('warning', page.trouble.title || tr('codeStudio.portCardTitle', 'Port {{port}} cannot be shown', { port: page.port }), page.trouble.text, ' ')
                : emptyPageParts('ports', tr('codeStudio.portCardEmpty', 'No page is open'), tr('codeStudio.portCardEmptyHint', 'Choose a port to see its page here.'), ' ');
        }
        if (card.hidden) return;
        drawPortSteps(card.querySelector('.cs-empty-actions'), failed ? portCardSteps(page) : [{ id: 'choose', icon: 'ports', label: tr('codeStudio.portChoose', 'Choose a port'), run: () => runCommand('port-open') }]);
    }

    function portCardSteps(page) {
        const load = () => loadPortPage();
        if (portPageIsHeld(page)) return [{ id: 'show', icon: 'preview', label: tr('codeStudio.portShowAgain', 'Show again'), run: load }, portTabStep(page.port, page.path)];
        const { steps } = PORTS.portErrorInfo(page.trouble.code);
        // What would come back by itself needs a button once it has tried too often.
        return portSteps(steps.length || page.tries < PORT_RELOADS_MAX ? steps : ['retry'], page.port, load);
    }

    registerPreviewSource({
        id: 'port', order: 10, icon: 'ports',
        label() {
            const port = portPage().port || (offeredPorts()[0] || {}).port;
            return port ? tr('codeStudio.portNumber', 'Port {{port}}', { port }) : tr('codeStudio.portNone', 'Port');
        },
        available: () => !!portPage().port || offeredPorts().length > 0,
        mount: mountPortPage,
        show() {
            const first = offeredPorts()[0];
            if (!portPage().port && first) openPort(first.port);
            portsShownChanged();
            drawPortPage();
        },
        hide: () => portsShownChanged(),
        reload: () => reloadPortPage(),
        openOutside: () => openPort(portPage().port, { path: portPage().path, target: 'tab' }),
        focus: () => portPagePart(portPage().port ? '[data-port-path]' : '.cs-hp-card button, .cs-port-number').focus(),
        canReload: () => !!portPage().port,
        canOpenOutside: () => !!portPage().port && canWrite(),
        reset() {
            clearPortPage();
            state.portPage = newPortPage();
            drawPortPage();
        }
    });

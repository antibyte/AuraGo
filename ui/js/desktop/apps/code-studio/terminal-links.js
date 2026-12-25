    // Links in the output: web addresses, and files of the project with their place. They open with Ctrl or Command and a click,
    // on a touch screen with a tap, and from the context menu, because a plain click belongs to selecting. A screen that is
    // no session passes { term, pane, base }: base is the folder its program runs in, from the project root on.

    const TERMINAL_LINK_ROWS = 40;   // rows of one long line that are read at most

    function terminalLinkProvider(screen) {
        const instance = state;
        return {
            provideLinks(row, done) {
                if (!isLiveInstance(instance)) {
                    done(undefined);
                    return;
                }
                const { text, cells } = terminalRowText(screen.term, row - 1);
                const found = TERMINAL_MODEL.findLinks(text).filter(link => cells[link.start] && cells[link.end - 1]);
                const give = () => done(runWithInstance(instance, () => found.map(link => terminalLink(screen, link, text, cells)).filter(Boolean)));
                // The names of the files are fetched once somebody points at one.
                if (!found.some(link => link.path) || runWithInstance(instance, projectFiles).length) give();
                else runAsyncStep(instance, () => refreshProjectIndex()).then(give, give);
            }
        };
    }

    // The whole line a row belongs to, and the place of each character on the screen.
    function terminalRowText(term, row) {
        const buffer = term.buffer.active;
        const cells = [];
        let text = '';
        let from = row;
        while (from > 0 && row - from < TERMINAL_LINK_ROWS && buffer.getLine(from)?.isWrapped) from -= 1;
        for (let y = from; y < row + TERMINAL_LINK_ROWS; y += 1) {
            const line = buffer.getLine(y);
            if (!line || (y > from && !line.isWrapped)) break;
            for (let x = 0; x < Math.min(line.length, term.cols); x += 1) {
                const cell = line.getCell(x);
                if (!cell.getWidth()) continue; // the second half of a wide character
                const chars = cell.getChars() || ' ';
                text += chars;
                for (let unit = 0; unit < chars.length; unit += 1) cells.push({ x: x + 1, y: y + 1 });
            }
        }
        return { text, cells };
    }

    function terminalLink(screen, link, text, cells) {
        const files = link.path ? terminalFiles(link, screen.base) : [];
        if (link.path && !files.length) return null;
        const instance = state;
        const shown = text.slice(link.start, link.end);
        const open = event => runWithInstance(instance, () => (link.url ? openWebAddress(link.url) : openTerminalPlace(event, files, link)));
        return {
            text: shown,
            range: { start: cells[link.start], end: cells[link.end - 1] },
            activate: event => { if (terminalLinkWanted(event)) open(event); },
            hover: () => runWithInstance(instance, () => markTerminalLink(screen, { url: link.url, text: shown, ...(link.url ? TERMINAL_MODEL.describeAddress(link.url, shown) : {}), open })),
            leave: () => markTerminalLink(screen, null)
        };
    }

    // An address a program has put behind its own words. xterm lets nothing but http and https through.
    function terminalLinkHandler() {
        const instance = state;
        const screenOf = event => [...state.terminalSessions, ...runScreens()].find(({ pane }) => pane && pane.contains(event.target));
        return {
            allowNonHttpProtocols: false,
            activate: (event, url) => { if (terminalLinkWanted(event)) runWithInstance(instance, () => openWebAddress(url)); },
            // Its words may say something else, so the tooltip names the address.
            hover: (event, url, range) => runWithInstance(instance, () => {
                const screen = screenOf(event);
                markTerminalLink(screen, { url, ...TERMINAL_MODEL.describeAddress(url, screen && range ? terminalWords(screen.term, range) : ''), open: () => openWebAddress(url) });
            }),
            leave: event => runWithInstance(instance, () => markTerminalLink(screenOf(event), null))
        };
    }

    function terminalWords(term, { start, end }) {
        const line = term.buffer.active.getLine(start.y - 1);
        return line ? line.translateToString(true, start.x - 1, start.y === end.y ? end.x : undefined) : '';
    }

    function terminalHostText(link) { return link.host ? tr('codeStudio.linkHost', 'Leads to {{host}}', { host: link.host }) : ''; }

    function terminalLinkWanted(event) {
        return event.ctrlKey || event.metaKey || window.matchMedia('(hover: none)').matches;
    }

    function markTerminalLink(screen, link) {
        if (!screen || !screen.pane) return;
        screen.link = link;
        setAttribute(screen.pane, 'title', link ? [link.text, terminalHostText(link), tr('codeStudio.linkHint', '{{keys}} opens it', { keys: shortcutText('Ctrl+Click') })].filter(Boolean).join('\n') : null);
    }

    // For the context menu: the link the pointer stands on.
    function terminalLinkUnder(screen) {
        return screen.link || null;
    }

    // localhost is the workspace here, not the computer of the user, so its pages take the way through openPort().
    function openWebAddress(url) {
        const local = window.CodeStudioPorts.localAddress(url);
        if (local) openPort(local.port, { path: local.path, target: 'preview' });
        else if (/^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener,noreferrer');
    }

    // Names from the project root on. A file with a place that the list of files leaves out, such as one Git ignores, still
    // opens when its name is complete.
    function terminalFiles({ path, line }, base = '') {
        const workspace = activeWorkspace();
        const roots = [WORKSPACE_ROOT, workspace.root, WS_MODEL.displayRoot(workspace)];
        const files = projectFiles();
        const known = TERMINAL_MODEL.resolveFile(path, { files, base, roots });
        const name = path.replace(/^file:\/\//, '');
        if (known.length || !line || !name.includes('/') || /(?:^|\/)\.\.(?:\/|$)/.test(name)) return known;
        const root = roots.find(entry => entry && name.startsWith(entry.replace(/\/+$/, '') + '/'));
        const inside = root ? name.slice(root.replace(/\/+$/, '').length + 1) : /^[~/]/.test(name) ? '' : [base, name.replace(/^\.\//, '')].filter(Boolean).join('/');
        return /[^/]\.[a-z]\w*$/i.test(inside) ? [inside] : [];
    }

    function openTerminalPlace(event, files, { line, column }) {
        const go = file => {
            const path = desktopToCodeStudioPath(file);
            return line ? openSearchResult(path, line, column || 1) : openFile(path, true);
        };
        if (files.length === 1) return go(files[0]);
        return openMenu(event, files.slice(0, 30).map(file => ({ label: baseName(file), badge: file, hint: file.slice(0, -baseName(file).length - 1), run: () => go(file) })), {
            label: tr('codeStudio.openPlace', 'Open the place')
        });
    }

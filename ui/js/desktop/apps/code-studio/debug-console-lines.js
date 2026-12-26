    // The lines of the debug console on the screen. Package D5.
    // They stand in blocks of DEBUG_BLOCK lines, and a block outside of the window costs the browser nothing. While much is written
    // only the last blocks and those somebody looks at are filled; the others keep their height and are filled when it is quiet.
    // An element stays the same for as long as its line is there, so a selection, the keyboard and open objects survive.
    // Everything here is text of a stranger: it goes in with textContent, and only colours come from it, see debug-ansi.js.

    const DEBUG_BLOCK = 100;
    const DEBUG_LINE_SHOWN = 10000; // characters
    const DEBUG_DRAW_MS = 5;        // in one frame, for what nobody looks at
    const DEBUG_NEAR_PX = 600;
    const DEBUG_END_PX = 24;
    const DEBUG_RUSH_MS = 80;
    const DEBUG_SIGNS_NAMED = 20;

    function drawDebugConsoleSoon() {
        const { debugConsole: view } = state;
        if (!view || view.frame) return;
        const draw = bind(() => {
            // Nobody can read hundreds of lines in each frame. They wait a moment, and whoever types has the time for himself.
            const rushes = view.page && view.page.book.turn - view.turn > DEBUG_BLOCK;
            if (rushes && performance.now() - view.drawnAt < DEBUG_RUSH_MS) view.frame = requestAnimationFrame(draw);
            else drawDebugConsole();
        });
        view.frame = requestAnimationFrame(draw);
    }

    function drawDebugConsole() {
        const { debugConsole: view } = state;
        if (!view) return;
        cancelAnimationFrame(view.frame);
        view.frame = 0;
        if (!viewIsVisible('debug-console')) return;
        const page = shownDebugPage();
        if (view.page !== page) turnDebugConsole(view, page);
        const { book } = page;
        const lines = DEBUG_BOOK.linesOf(book);
        view.host.classList.toggle('is-long', !debugWraps());
        const shown = drawDebugBlocks(view, page, lines);
        view.gone.hidden = !book.dropped;
        if (book.dropped) setText(view.gone, countedText('codeStudio.debugLeftOut', ['1 line was left out', '', '{{count}} lines were left out'], book.dropped, 0));
        view.none.hidden = lines.length > 0 || page.program !== null;
        view.scroller.hidden = !lines.length && !book.dropped;
        if (!view.find.hidden) setText(view.found, !view.filter ? '' : countedText('codeStudio.debugLinesFound', ['1 line', '', '{{count}} lines'], shown, 0));
        view.input.update();
        if (view.turn !== book.turn) view.opened = null;
        view.turn = book.turn;
        keepDebugEnd(view);
        view.drawnAt = performance.now();
        const head = [lines.length > 0, view.follow, activeDebugPrograms().length, page.program && page.program.id].join(' ');
        if (view.head === head) return;
        view.head = head;
        refreshHeads();
    }

    // Each page keeps its elements while another one is shown.
    function turnDebugConsole(view, page) {
        if (view.page && view.page.lines) {
            view.sizes.unobserve(view.page.lines.host);
            view.page.lines.host.remove();
        }
        view.page = page;
        view.follow = true;
        if (!page.lines) {
            const host = document.createElement('div');
            page.lines = { host, blocks: new Map(), elements: new Map(), first: 0, turn: -1 };
        }
        view.scroller.append(page.lines.host);
        view.sizes.observe(page.lines.host);
    }

    /* ---- Blocks ---- */

    // Answers how many lines fit the filter.
    function drawDebugBlocks(view, page, lines) {
        const own = page.lines;
        const begin = performance.now();
        const calm = own.turn === page.book.turn;
        own.turn = page.book.turn;
        dropDebugLines(own, lines.length ? lines[0].id : Infinity);
        const groups = new Map();
        let count = 0;
        for (const line of lines) {
            if (view.filter && !fitsDebugFilter(line, view.filter)) continue;
            const number = Math.floor(line.id / DEBUG_BLOCK);
            let group = groups.get(number);
            if (!group) groups.set(number, group = { lines: [], turn: 0 });
            group.lines.push(line);
            group.turn = Math.max(group.turn, line.turn);
            count++;
        }
        own.blocks.forEach((block, number) => {
            if (groups.has(number)) return;
            view.near.unobserve(block.element);
            block.element.remove();
            own.blocks.delete(number);
        });
        let before = null;
        groups.forEach((group, number) => {
            const block = own.blocks.get(number) || newDebugBlock(view, own, number, before);
            Object.assign(block, group);
            if (!block.filled) block.element.style.setProperty('--cs-lines', group.lines.length);
            before = block.element;
        });
        fillDebugBlocks(view, page, [...groups.keys()].reverse().map(number => own.blocks.get(number)), calm, begin);
        return count;
    }

    function newDebugBlock(view, own, number, before) {
        const element = document.createElement('div');
        element.className = 'cs-debug-block is-waiting';
        if (before) before.after(element);
        else own.host.prepend(element);
        const block = { element, lines: [], turn: 0, filled: false, near: false, drawn: '' };
        element.csBlock = block;
        own.blocks.set(number, block);
        view.near.observe(element);
        return block;
    }

    // From the last one to the first.
    function fillDebugBlocks(view, page, blocks, calm, begin) {
        let seen = 0;
        let left = false;
        blocks.forEach(block => {
            const wanted = block.filled || block.near || (view.follow && seen < DEBUG_BLOCK) || (calm && performance.now() - begin < DEBUG_DRAW_MS);
            seen += block.lines.length;
            if (wanted) fillDebugBlock(page, block);
            else left = true;
        });
        // The end is always measured, or the place to scroll to would be a guess.
        blocks.forEach((block, i) => block.element.classList.toggle('is-last', i < 2));
        if (left) drawDebugConsoleSoon();
    }

    function fillDebugBlock(page, block) {
        const { element, lines, turn } = block;
        const now = `${lines[0].id} ${lines.length} ${turn}`;
        if (block.filled && block.drawn === now) return;
        if (!block.filled) element.classList.remove('is-waiting');
        Object.assign(block, { filled: true, drawn: now });
        const wanted = new Set(lines);
        [...element.children].forEach(child => { if (!wanted.has(child.csLine)) child.remove(); });
        let at = element.firstChild;
        for (const line of lines) {
            const entry = debugLineEntry(page, line);
            if (entry.element === at) at = at.nextSibling;
            else element.insertBefore(entry.element, at);
        }
        element.style.setProperty('--cs-lines', lines.length);
    }

    function dropDebugLines(own, first) {
        if (own.first === first) return;
        own.first = first;
        own.elements.forEach((entry, id) => {
            if (id >= first) return;
            if (entry.tree) entry.tree.dispose();
            entry.element.remove();
            own.elements.delete(id);
        });
    }

    function fitsDebugFilter(line, words) {
        if (!line.fits || line.fits.words !== words || line.fits.turn !== line.turn) line.fits = { words, turn: line.turn, is: DEBUG_BOOK.matches(line, words) };
        return line.fits.is;
    }

    /* ---- One line ---- */

    function debugLineEntry(page, line) {
        const known = page.lines.elements.get(line.id);
        if (known && known.turn === line.turn) return known;
        const entry = known || { element: document.createElement('div'), wrote: 0, fold: null, box: null, tree: null, opened: false, ended: false };
        entry.turn = line.turn;
        entry.element.csLine = line;
        page.lines.elements.set(line.id, entry);
        drawDebugLine(entry, line);
        return entry;
    }

    function drawDebugLine(entry, line) {
        const { element } = entry;
        element.className = ['cs-debug-line', line.kind, line.tone, line.look, line.busy && 'busy'].filter(Boolean).join(' is-');
        if (line.depth) element.style.setProperty('--cs-depth', line.depth);
        setAttribute(element, 'title', line.gone && !entry.opened ? tr('codeStudio.debugNotOpenable', 'cannot be opened any more') : null);
        if (entry.fold) entry.fold.hidden = !!line.gone && !entry.opened;
        if (line.gone && entry.tree && !entry.ended) {
            entry.ended = true;
            entry.tree.end();
        }
        // Only new words are a reason to touch what somebody may have selected or opened.
        if (entry.wrote === line.wrote) return;
        entry.wrote = line.wrote;
        const parts = [];
        if (line.kind === 'input') parts.push(debugPrompt());
        if (line.tone === 'warning' || (line.tone === 'important' && line.first)) parts.push(debugLineIcon());
        if (line.kind === 'out' && line.item && !line.gone) parts.push(entry.fold = debugObjectButton(entry));
        // A result with parts is a row of the tree of values.
        const isTree = !!line.tree;
        if (!isTree) parts.push(debugWords(line));
        if (line.kind === 'start') parts.push(debugSpan('cs-debug-start-time', new Intl.DateTimeFormat(document.documentElement.lang || undefined, { timeStyle: 'medium' }).format(line.at)));
        if (line.action) parts.push(debugLineButton(line.action.label, line.action.run));
        if (line.length > DEBUG_LINE_SHOWN && !isTree) parts.push(debugCutNote(line));
        if (line.place && line.kind === 'out') parts.push(debugPlaceLink(line.place));
        if (isTree) {
            entry.box = debugSpan('cs-debug-objects');
            entry.tree = renderVariableTree(entry.box, line.item, { program: line.program, name: line.name, label: line.name, scroller: state.debugConsole.scroller });
        }
        if (entry.box) parts.push(entry.box);
        element.replaceChildren(...parts);
    }

    function debugSpan(className, text = '') {
        const span = document.createElement('span');
        span.className = className;
        span.textContent = text;
        return span;
    }

    function debugPrompt() {
        const prompt = debugSpan('cs-debug-prompt', String.fromCodePoint(0x203a));
        prompt.setAttribute('aria-hidden', 'true');
        return prompt;
    }

    function debugLineIcon() {
        const icon = debugSpan('cs-debug-line-icon');
        icon.innerHTML = csIcon('warning', 13);
        return icon;
    }

    function debugLineButton(label, run) {
        const button = studioButton('cs-debug-line-button', run);
        button.textContent = label;
        return button;
    }

    // The colours of the program, addresses and places in one walk. A link may go through several colours.
    function debugWords(line) {
        const words = debugSpan('cs-debug-words');
        const parts = [];
        let text = '';
        for (const part of line.parts) {
            const piece = part.text.slice(0, DEBUG_LINE_SHOWN - text.length);
            if (!piece) break;
            parts.push({ from: text.length, to: text.length + piece.length, style: part.style });
            text += piece;
        }
        // What nobody sees and what turns a text around is a point, and the point says what it is. Not hundreds of them in a line.
        const own = ['own', 'start'].includes(line.kind);
        const shown = own ? debugMark(text) : signCode(text);
        const write = !own && shown !== text && HIDDEN_SIGNS.mark(text).hidden.length <= DEBUG_SIGNS_NAMED ? signWriter(text) : (parent, from, to) => parent.append(shown.slice(from, to));
        const links = debugLinksIn(line, text);
        if (!links.length && parts.length < 2 && !(parts[0] && parts[0].style)) {
            write(words, 0, text.length);
            return words;
        }
        let next = 0;
        let anchor = null;
        for (const { from, to, style } of parts) {
            for (let at = from; at < to;) {
                while (next < links.length && links[next].end <= at) {
                    next++;
                    anchor = null;
                }
                const link = links[next];
                const inside = !!link && link.start <= at;
                const end = Math.min(to, !link ? to : inside ? link.end : link.start);
                if (inside && !anchor) words.append(anchor = debugLink(link, text));
                const place = inside ? anchor : words;
                const coloured = style ? debugSpan(debugStyleClass(style)) : null;
                write(coloured || place, at, end);
                if (coloured) place.append(coloured);
                at = end;
            }
        }
        return words;
    }

    function debugStyleClass({ color, fill, bold, faint }) {
        return [color >= 0 && `is-color-${color}`, fill >= 0 && `is-fill-${fill}`, bold && 'is-bold', faint && 'is-faint'].filter(Boolean).join(' ');
    }

    /* ---- Links ---- */

    // The same rule as in the terminal and in the output of checks, without Array(3). A line of the console itself knows its place.
    function debugLinksIn({ kind, place }, text) {
        if (kind === 'out') return TERMINAL_MODEL.findLinks(text).filter(link => link.url || (link.line && /\/|\.[a-z]\w*$/i.test(link.path)));
        const start = kind === 'own' && place ? text.indexOf(place.label) : -1;
        return start < 0 ? [] : [{ start, end: start + place.label.length, place }];
    }

    function debugLink(link, text = '') {
        const element = document.createElement('a');
        element.className = 'cs-output-link';
        element.csLink = link;
        if (link.url) {
            const about = TERMINAL_MODEL.describeAddress(link.url, text.slice(0, link.start));
            element.title = [about.text, terminalHostText(about)].filter(Boolean).join('\n');
        }
        return element;
    }

    // The place an output has named itself. A file outside of the workspace is only a word.
    function debugPlaceLink(place) {
        const element = place.path ? debugLink({ place }) : document.createElement('span');
        element.classList.add('cs-debug-place');
        setText(element, debugPlace(place));
        return element;
    }

    function openDebugLink(event) {
        const element = event.target.closest('.cs-output-link');
        if (!element || String(document.getSelection())) return;
        const { csLink: link } = element;
        if (link.url) {
            openWebAddress(link.url);
            return;
        }
        if (link.place) {
            openSearchResult(link.place.path, link.place.line, link.place.column || 1);
            return;
        }
        const { program } = state.debugConsole.page;
        const files = terminalFiles(link, program ? codeStudioDesktopPath(program.cwd) : '');
        if (files.length) openTerminalPlace(event, files, link);
        else flashStatus(tr('codeStudio.placeUnknown', '{{name}} is not in this project', { name: link.path }));
    }

    /* ---- Objects of console.log ---- */

    function debugObjectButton(entry) {
        const button = studioButton('cs-debug-object');
        button.innerHTML = csIcon('chevron-right', 12);
        setAttribute(button, 'aria-expanded', 'false');
        setAttribute(button, 'aria-label', tr('codeStudio.debugOpenValue', 'Open'));
        button.addEventListener('click', bind(() => foldDebugObject(entry, button)));
        return button;
    }

    async function foldDebugObject(entry, button) {
        const { csLine: line } = entry.element;
        const { item } = line;
        const open = button.getAttribute('aria-expanded') !== 'true';
        setAttribute(button, 'aria-expanded', String(open));
        if (entry.box) entry.box.hidden = !open;
        if (entry.box || !open) return;
        const instance = state;
        const inside = await debugObjectIn(item);
        if (!isLiveInstance(instance) || entry.box) return;
        runWithInstance(instance, () => {
            entry.box = debugSpan('cs-debug-objects');
            entry.opened = true;
            entry.element.append(entry.box);
            entry.tree = renderVariableTree(entry.box, inside, { program: item.program, bare: true, open: true, label: DEBUG_BOOK.textOf(line).slice(0, 120), scroller: state.debugConsole.scroller });
        });
    }

    // js-debug puts all of a call into one thing without a name, and in that arg0, arg1. With one object in the call these two would
    // only say the same words again.
    async function debugObjectIn(item) {
        for (let inside = item, depth = 0; ; depth++) {
            const answer = depth < 2 ? await item.program.variables(inside) : null;
            const [only, ...others] = answer && answer.ok ? answer.value : [];
            if (!only || others.length || !(only.ref > 0) || !/^(arg\d+)?$/.test(only.name)) return inside;
            inside = only;
        }
    }

    /* ---- Lines that are too long ---- */

    function debugCutNote(line) {
        const note = debugSpan('cs-debug-cut', tr('codeStudio.debugLineCut', '{{count}} characters, the first {{shown}} are shown.', { count: formatNumber(line.length), shown: formatNumber(DEBUG_LINE_SHOWN) }));
        // What was never kept cannot be copied, and the button says so.
        const label = line.kept === line.length ? tr('codeStudio.copyAll', 'Copy everything') : tr('codeStudio.debugCopyFirst', 'Copy the first {{size}}', { size: formatBytes(line.kept) });
        note.append(' ', debugLineButton(label, () => copyTextToClipboard(line.parts.map(part => part.text).join(''))));
        return note;
    }

    /* ---- Scrolling ---- */

    // It follows the end until somebody scrolls up, and again when he is back there.
    function watchDebugScroller(view) {
        const { scroller } = view;
        scroller.addEventListener('scroll', bind(() => {
            if (!scroller.clientHeight) return; // Hidden, and that says nothing about the end.
            const up = scroller.scrollTop < view.top;
            const atEnd = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < DEBUG_END_PX;
            view.top = scroller.scrollTop;
            if (view.follow === atEnd || (!atEnd && !up)) return;
            view.follow = atEnd;
            view.head = '';
            drawDebugConsoleSoon();
        }), { passive: true });
        // Lines break anew when the window gets another width, and objects open.
        const sizes = view.sizes = new ResizeObserver(() => keepDebugEnd(view));
        sizes.observe(scroller);
        ['click', 'keydown'].forEach(type => scroller.addEventListener(type, event => { view.opened = event.target.closest('.cs-debug-row, .cs-debug-line'); }, true));
        view.near = new IntersectionObserver(bind(changes => {
            changes.forEach(({ target, isIntersecting }) => { target.csBlock.near = isIntersecting; });
            if (changes.some(({ target, isIntersecting }) => isIntersecting && !target.csBlock.filled)) drawDebugConsoleSoon();
        }), { root: scroller, rootMargin: `${DEBUG_NEAR_PX}px 0px` });
        registerDisposer(() => {
            sizes.disconnect();
            view.near.disconnect();
            cancelAnimationFrame(view.frame);
        });
    }

    // What somebody has opened at the end stays in sight, however much is in it.
    function keepDebugEnd({ scroller, follow, opened }) {
        if (!follow || !scroller.clientHeight) return;
        const end = scroller.scrollHeight - scroller.clientHeight;
        const top = opened && opened.isConnected ? scroller.scrollTop + opened.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 4 : end;
        scroller.scrollTop = Math.max(0, Math.min(end, top));
    }

    function followDebugConsole(view) {
        Object.assign(view, { follow: true, opened: null });
        drawDebugConsole();
    }

    /* ---- Filter ---- */

    function mountDebugFilter(view) {
        view.find.innerHTML = `<label class="cs-field">${csIcon('filter', 13)}<input type="text" spellcheck="false" autocomplete="off"></label><span class="cs-debug-console-found" role="status"></span>`;
        const box = view.find.querySelector('input');
        const label = tr('codeStudio.debugFilterLines', 'Show only lines with …');
        box.placeholder = label;
        box.setAttribute('aria-label', label);
        const close = studioButton('cs-iconbtn is-small', () => filterDebugConsole(view, false));
        close.innerHTML = csIcon('close', 14);
        close.title = tr('codeStudio.closeDock', 'Close');
        close.setAttribute('aria-label', close.title);
        view.find.append(close);
        view.found = view.find.querySelector('.cs-debug-console-found');
        box.addEventListener('input', bind(() => {
            view.filter = box.value.trim();
            view.follow = true;
            drawDebugConsoleSoon();
        }));
        view.find.addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape' || event.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            filterDebugConsole(view, false);
        }));
    }

    function filterDebugConsole(view, on) {
        const box = view.find.querySelector('input');
        view.find.hidden = !on;
        if (on) {
            view.filter = box.value.trim();
            box.focus();
            box.select();
        } else {
            view.filter = '';
            if (!view.input.focus()) view.scroller.focus({ preventScroll: true });
        }
        view.follow = true;
        view.head = '';
        drawDebugConsole();
    }

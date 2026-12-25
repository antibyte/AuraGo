    // Text and page scroll together. Both sides are compared at one point that wanders with the scrollbar: at the very top it
    // is the first line, in the middle the middle, at the end the last one. So the two begin and end together, however
    // different their heights are. The side somebody works on leads, and only that one moves the other: nothing that a side
    // does by itself, such as measuring its lines anew, can start a dance.
    //
    // createMarkdownScroll(view) => { moved() after the page was laid out anew, shown(), destroy() }

    function createMarkdownScroll(view) {
        const { scroller, sheet, page, target } = view;
        const model = window.CodeStudioMarkdownModel;
        let marks = null;
        let leads = 'text';
        let editor = null;
        let frame = 0;
        let placed = false;

        /* ---- Where lines are ---- */

        const pageMarks = () => {
            if (marks) return marks;
            const box = scroller.getBoundingClientRect();
            const scale = box.height / scroller.offsetHeight || 1;
            const zero = box.top - scroller.scrollTop * scale;
            const lines = view.document.lines.length;
            const found = [{ line: 0, top: 0 }];
            const add = (line, y) => {
                const last = found[found.length - 1];
                const top = (y - zero) / scale;
                if (line > last.line && line < lines && top >= last.top) found.push({ line, top });
            };
            for (const unit of view.units) {
                if (!unit.element || !unit.element.isConnected) continue;
                const around = unit.element.getBoundingClientRect();
                if (!around.height) continue;
                add(unit.blocks[0].start, around.top);
                for (const element of unit.marks) {
                    const place = view.places.get(element);
                    const own = element.getBoundingClientRect();
                    if (own.height) add(place.block.start + place.line, own.top);
                }
                add(unit.blocks[unit.blocks.length - 1].end, around.bottom);
            }
            found.push({ line: lines, top: Math.max(scroller.scrollHeight, found[found.length - 1].top) });
            return (marks = found);
        };

        // One side: its scroller, and the line at a height of its content and back.
        const pageSide = {
            element: scroller,
            lineAt: height => model.lineOfPlace(pageMarks(), height),
            heightOf: line => model.placeOfLine(pageMarks(), line)
        };
        const textSide = () => {
            const element = editor.scrollDOM;
            const above = (editor.documentTop - element.getBoundingClientRect().top) / (editor.scaleY || 1) + element.scrollTop;
            const { doc } = editor.state;
            return {
                element,
                lineAt(height) {
                    const block = editor.lineBlockAtHeight(height - above);
                    return doc.lineAt(block.from).number - 1 + Math.max(0, Math.min(1, (height - above - block.top) / (block.height || 1)));
                },
                heightOf(line) {
                    const number = Math.min(doc.lines, Math.floor(line) + 1);
                    const block = editor.lineBlockAt(doc.line(number).from);
                    return above + block.top + Math.min(1, Math.max(0, line - number + 1)) * block.height;
                }
            };
        };
        const follow = (from, to) => {
            const [a, b] = [from.element, to.element];
            const [mostA, mostB] = [a.scrollHeight - a.clientHeight, b.scrollHeight - b.clientHeight];
            if (mostB <= 0) return;
            const point = a.scrollTop + (mostA > 0 ? Math.min(1, a.scrollTop / mostA) : 0) * a.clientHeight;
            const top = Math.max(0, Math.min(mostB, to.heightOf(from.lineAt(point)) * mostB / b.scrollHeight));
            if (Math.abs(b.scrollTop - top) >= 1) b.scrollTop = top;
        };

        const run = () => {
            frame = 0;
            if (!scroller.isConnected || !scroller.clientHeight || !view.document || !view.units.length) return;
            attach();
            if (!editor) return place();
            if (!runWithInstance(target, () => editorSettings().markdownScroll)) return;
            if (leads === 'page') follow(pageSide, textSide());
            else follow(textSide(), pageSide);
        };
        const later = () => { if (!frame) frame = requestAnimationFrame(run); };

        // Without the text on screen the page starts at the line somebody was at.
        const place = () => {
            if (placed || !view.settled) return;
            placed = true;
            const text = page.textTab();
            const rest = text && text.editorSnapshot && text.editorSnapshot.state;
            if (!rest) return;
            const line = rest.doc.lineAt(rest.selection.main.head).number - 1;
            if (line > 2) scroller.scrollTop = pageSide.heightOf(line) - scroller.clientHeight / 3;
        };

        /* ---- Who leads ---- */

        const WORK = ['wheel', 'pointerdown', 'touchstart', 'keydown'];
        const workOnPage = () => { leads = 'page'; };
        const workOnText = () => { leads = 'text'; };
        const pageScrolled = () => { if (leads === 'page') later(); };
        const textScrolled = () => { if (leads === 'text') later(); };
        WORK.forEach(name => scroller.addEventListener(name, workOnPage, { passive: true }));
        scroller.addEventListener('scroll', pageScrolled, { passive: true });

        function detach() {
            if (!editor) return;
            WORK.forEach(name => editor.dom.removeEventListener(name, workOnText));
            editor.scrollDOM.removeEventListener('scroll', textScrolled);
            editor = null;
        }
        function attach() {
            const text = page.textTab();
            const next = text && tabIsShownIn(target, text) ? editorViewsOf(text)[0] || null : null;
            if (next === editor) return;
            detach();
            editor = next;
            if (!editor) return;
            leads = 'text';
            WORK.forEach(name => editor.dom.addEventListener(name, workOnText, { passive: true }));
            editor.scrollDOM.addEventListener('scroll', textScrolled, { passive: true });
        }

        const room = new ResizeObserver(() => { marks = null; later(); });
        room.observe(scroller);
        room.observe(sheet);
        view.textMoved = later;
        // A jump from the outline or the search moves the text without a key or the mouse in it.
        view.textChosen = () => { workOnText(); later(); };

        return {
            moved() { marks = null; later(); },
            shown() { marks = null; later(); },
            destroy() {
                cancelAnimationFrame(frame);
                room.disconnect();
                detach();
            }
        };
    }

    const tabIsShownIn = (target, tab) => runWithInstance(target, () => tabIsShown(tab));

    const markdownBeside = (instance, tab) => {
        const page = tab && besidePageOf(instance, tab.path);
        return page && page.markdown;
    };
    on('editor-mount', ({ tab }, instance) => { const view = markdownBeside(instance, tab); if (view) view.textMoved(); });
    on('selection', ({ tab }, instance) => { const view = markdownBeside(instance, tab); if (view) view.textChosen(); });

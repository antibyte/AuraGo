    // Keeps both columns of a comparison at the same height and moves them sideways together.
    //
    // Without "word wrap" every line is as high as the others: the empty room of a change is so many rows, and nothing has to be
    // measured. With it the heights are only known for what was on the screen. Then the changes on the screen are measured, and
    // the first common line is brought to the same height on both sides ("lead"), whatever was estimated above it. The unchanged
    // lines break at the same places on both sides, because the room for the text is made equally wide.
    //
    // The scroll bars for the way sideways lie below both texts and not at the end of a long file.
    //
    // It is done right after the editors have measured themselves and before the picture is painted (a microtask).

    const DIFF_ALIGN_ROUNDS = 8;

    // { a, b } are the editors (one column has only b), room the element that knows the widths, bars the scroll bars below them,
    // change(patch) gives the comparison other values and shows them.
    function createDiffAlign({ a = null, b, room, bars, shown, change }) {
        let waiting = false;
        let rounds = 0;
        let frame = 0;
        let gone = false;
        let width = 0;

        const lineTop = (view, line) => {
            const { doc } = view.state;
            if (line >= doc.lines) return textPart(view.lineBlockAt(doc.length)).bottom;
            return view.lineBlockAt(doc.line(line + 1).from).top; // With the empty room in front of the line.
        };
        const textPart = block => (Array.isArray(block.type) ? block.type.find(part => !part.widget) || block : block);
        const textTop = (view, line) => textPart(view.lineBlockAt(view.state.doc.line(line + 1).from)).top;

        // What the changes on the screen need.
        function measuredGaps() {
            const { list, gaps, rowHeight } = shown();
            const lineAt = pos => b.state.doc.lineAt(pos).number - 1;
            const { from, to } = b.viewport;
            const [first, last] = [Math.max(0, DIFF.firstFrom(list, lineAt(from), 'b') - 1), lineAt(to) + 1];
            let next = null;
            for (let index = first; index < list.length && list[index].b0 <= last; index += 1) {
                const item = list[index];
                const [ha, hb] = [lineTop(a, item.a1) - lineTop(a, item.a0), lineTop(b, item.b1) - lineTop(b, item.b0)];
                const [ga, gb] = [Math.max(0, hb - ha), Math.max(0, ha - hb)];
                const more = item.a1 - item.a0 - (item.b1 - item.b0);
                const known = gaps.get(item.key) || { a: Math.max(0, -more) * rowHeight, b: Math.max(0, more) * rowHeight }; // As in rowsOf().
                if (Math.abs(known.a - ga) < 0.5 && Math.abs(known.b - gb) < 0.5) continue;
                if (!next) next = new Map(gaps);
                next.set(item.key, { a: ga, b: gb });
            }
            return next;
        }

        // The first line in sight that stands on both sides, and how far it is off.
        function measuredLead() {
            const { list, folds, lead } = shown();
            const { from, to } = b.viewport;
            const { doc } = b.state;
            const last = doc.lineAt(to).number;
            let line = doc.lineAt(from).number - 1;
            for (let guard = 0; line < last && guard < 200; guard += 1) {
                const fold = folds.find(item => item.b0 <= line && line < item.b0 + item.size);
                if (fold) line = fold.b0 + fold.size;
                else if (!DIFF.isCommon(list, line, 'b')) line = list[DIFF.firstFrom(list, line, 'b')].b1;
                else break;
            }
            if (line >= last || line >= doc.lines) return undefined;
            const across = DIFF.lineAcross(list, line, 'b');
            const off = textTop(a, across) - textTop(b, line);
            if (Math.abs(off) < 0.5) return undefined;
            const [hadA, hadB] = [lead && lead.a && lead.a.line <= across ? lead.a.height : 0, lead && lead.b && lead.b.line <= line ? lead.b.height : 0];
            const need = off - hadA + hadB;
            return Math.abs(need) < 0.5 ? null : need > 0 ? { b: { line, height: need } } : { a: { line: across, height: -need } };
        }

        function run() {
            waiting = false;
            const now = shown();
            if (gone || !now || !b.dom.isConnected || !b.dom.offsetParent) return;
            const rowHeight = b.defaultLineHeight;
            if (Math.abs(rowHeight - now.rowHeight) > 0.01) {
                change({ rowHeight, gaps: now.wrap ? new Map() : null, lead: null });
                return;
            }
            if (!now.wrap || rounds > DIFF_ALIGN_ROUNDS) return;
            rounds += 1;
            const gaps = measuredGaps();
            if (gaps) {
                change({ gaps });
                return;
            }
            const lead = measuredLead();
            if (lead !== undefined) change({ lead });
        }

        // The room for the text: as wide on both sides, and as wide as the longest line that was on the screen.
        function widths() {
            const views = a ? [a, b] : [b];
            const gutters = views.map(view => view.scrollDOM.querySelector('.cm-gutters').offsetWidth);
            const put = (element, name, value) => { if (element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value); };
            put(room, '--cs-diff-shift', a ? (gutters[1] - gutters[0]) / 2 + 'px' : '0px');
            const spaces = views.map((view, index) => view.scrollDOM.clientWidth - gutters[index]);
            views.forEach((view, index) => {
                put(view.dom, '--cs-code-left', gutters[index] + 'px');
                put(view.dom, '--cs-code-room', spaces[index] + 'px');
            });
            width = b.lineWrapping ? 0 : Math.max(width, ...views.map(view => view.contentDOM.scrollWidth));
            const wide = width > Math.min(...spaces) + 1;
            put(room, '--cs-diff-width', wide ? width + 'px' : '0px');
            if (bars.hidden === wide) bars.hidden = !wide;
            if (wide) views.forEach((_view, index) => put(bars.children[index].firstChild, 'width', gutters[index] + width + 'px'));
        }

        function schedule() {
            if (a && !waiting) {
                waiting = true;
                Promise.resolve().then(run);
            }
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                rounds = 0;
                if (!gone && b.dom.offsetParent) widths();
            });
        }

        // Sideways everything goes together: the texts and the bars below them.
        const movers = [...(a ? [a.scrollDOM] : []), b.scrollDOM, ...bars.children];
        const follow = event => {
            const left = event.currentTarget.scrollLeft;
            movers.forEach(element => { if (element !== event.currentTarget && Math.abs(element.scrollLeft - left) >= 1) element.scrollLeft = left; });
        };
        movers.forEach(element => element.addEventListener('scroll', follow, { passive: true }));
        schedule();
        return {
            schedule,
            // Another font, another text: the longest line of before says nothing any more.
            forgetWidth() { width = 0; schedule(); },
            dispose() {
                gone = true;
                cancelAnimationFrame(frame);
                movers.forEach(element => element.removeEventListener('scroll', follow));
            }
        };
    }

    // Find in a comparison. What is searched is what differs or is new: the whole new text, and the old lines of the changes. A
    // line that is the same on both sides is found once. Replacing works in the new text only.
    //
    // The matches lie on one line of places, in the order in which one reads: the old lines of a change in front of its new
    // ones. { from, to } counts there, { side, at, end } says where the match is in its text.

    function diffFindTarget(diff) {
        const { surface, tab } = diff;
        if (!surface) return null;
        const { a = null, b } = surface.editors;
        const order = diffFindOrder(surface.shown);
        const oldSelected = () => diff.found && diff.found.selection === b.state.selection;
        return {
            view: b, element: b.dom, head: diff.body.offsetTop,
            locked: diff.writable ? '' : canWrite() ? tr('codeStudio.diffReplaceNot', 'These versions are only for reading.') : tr('codeStudio.readOnlyReason', 'The desktop is read-only.'),
            text: () => b.state.doc.toString(),
            selection() {
                if (a && tab.focusedView === a) {
                    const { from, to } = a.state.selection.main;
                    return order.place('a', from, to);
                }
                if (oldSelected()) return diff.found.match;
                const { from, to } = b.state.selection.main;
                return order.place('b', from, to);
            },
            // Marked text becomes the question, but not lines: here is no search in a part.
            selected() {
                const view = a && tab.focusedView === a ? a : b;
                const { from, to } = view.state.selection.main;
                const text = view.state.sliceDoc(from, to);
                return text.includes('\n') ? '' : text;
            },
            find(query, options) {
                const after = findMatches(b.state.doc.toString(), query, options);
                const before = surface.list.some(change => change.a1 > change.a0) ? findMatches(surface.shown.a.toString(), query, options) : { matches: [], more: false };
                const matches = order.merge(before.matches, after.matches);
                return { ...after, matches, more: after.more || before.more, before: before.matches };
            },
            // Where the match is in the text that can be changed; null for one in the old lines.
            place: match => (match.side === 'b' ? { from: match.at, to: match.end } : null),
            select(from, to) {
                diff.found = null;
                tab.focusedView = b;
                b.dispatch({ selection: { anchor: from, head: to }, effects: findScroll(b, from, to), userEvent: 'select.search' });
            },
            selectMatch(match) {
                if (match.side === 'b') this.select(match.at, match.end);
                else if (a) {
                    tab.focusedView = a;
                    a.dispatch({ selection: { anchor: match.at, head: match.end }, effects: findScroll(a, match.at, match.end), userEvent: 'select.search' });
                } else {
                    surface.showOld(match.at);
                    diff.found = { match, selection: b.state.selection };
                }
            },
            selectAll(matches) {
                const own = matches.filter(match => match.side === 'b' && match.end > match.at);
                if (!own.length) return;
                const { EditorSelection } = state.cmModule;
                tab.focusedView = b;
                b.dispatch({ selection: EditorSelection.create(own.map(match => EditorSelection.range(match.at, match.end))), userEvent: 'select.search' });
                b.focus();
            },
            replace: changes => b.dispatch({ changes, userEvent: 'input.replace' }),
            marks({ matches, before }, current) {
                const seen = match => (match ? { from: match.at, to: match.end } : null);
                const of = side => (current && current.side === side ? seen(current) : null);
                showFindMarks(b, { matches: matches.filter(match => match.side === 'b').map(seen), current: of('b') });
                if (a) showFindMarks(a, { matches: before, current: of('a') });
                else surface.set({ found: before.length ? { matches: before, current: of('a') } : null });
            }
        };
    }

    // The places of both texts on one line: in front of the new lines of a change lie its old ones.
    function diffFindOrder({ a, b, list }) {
        const changes = list.filter(change => change.a1 > change.a0);
        const startOf = (doc, line) => (line >= doc.lines ? doc.length + 1 : doc.line(line + 1).from);
        const [oldAt, oldEnd, newAt] = [changes.map(change => startOf(a, change.a0)), changes.map(change => startOf(a, change.a1)), changes.map(change => startOf(b, change.b0))];
        const sums = [0];
        changes.forEach((_change, index) => sums.push(sums[index] + oldEnd[index] - oldAt[index]));
        // How many of the ascending numbers are not above the value.
        const upTo = (numbers, value) => {
            let low = 0;
            for (let high = numbers.length; low < high;) {
                const middle = (low + high) >> 1;
                if (numbers[middle] <= value) low = middle + 1;
                else high = middle;
            }
            return low;
        };
        const fresh = (from, to) => { const at = from + sums[upTo(newAt, from)]; return { from: at, to: at + to - from, side: 'b', at: from, end: to }; };
        const old = (from, to) => {
            const index = upTo(oldAt, from) - 1;
            if (index < 0 || from >= oldEnd[index]) return null; // A line that is still there.
            const at = newAt[index] + sums[index] + from - oldAt[index];
            return { from: at, to: at + to - from, side: 'a', at: from, end: to };
        };
        return {
            place(side, from, to) {
                if (side === 'b') return fresh(from, to);
                const lost = old(from, to);
                if (lost) return lost;
                const line = a.lineAt(from);
                const across = b.line(Math.min(b.lines, DIFF.lineAcross(list, line.number - 1, 'a') + 1));
                const at = Math.min(across.to, across.from + from - line.from);
                return fresh(at, Math.min(across.to, at + to - from));
            },
            merge(before, after) {
                const [lost, now] = [before.map(match => old(match.from, match.to)).filter(Boolean), after.map(match => fresh(match.from, match.to))];
                return lost.length ? [...lost, ...now].sort((x, y) => x.from - y.from) : now;
            }
        };
    }

    // The marks go when the search ends or goes on in another tab.
    function clearDiffFind(diff) {
        const { surface } = diff;
        diff.found = null;
        if (!surface) return;
        Object.values(surface.editors).forEach(view => showFindMarks(view, null));
        surface.set({ found: null });
    }

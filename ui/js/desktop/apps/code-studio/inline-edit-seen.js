    // What is taken has been seen. "Take over" and Ctrl+Enter go through pressInlineTake(), and a proposal goes into the text only
    // when nothing of it is left to look at:
    //   1. Every new line was in the open part of the pane, and where only old ones go, those. The key and the button go to the first
    //      that was not. A proposal that is there as a whole is taken with the first press.
    //   2. Lines that the card does not draw are named with their number. They are in the comparison, which has to be opened.
    //   3. Signs that nobody sees are marked and counted, and it takes a second press, on a button that names them.
    // Which rows were there is kept with each attempt: attempt.seen has a list for each changed part, see seen-model.js.
    //
    //   noteInlineSeen(edit)     looks what is there now; after every scroll and every change of the heights
    //   inlineLeft(edit)         { rest, undrawn, hidden }: how much of it stands in the way
    //
    // While the card is out of sight a small bar at the edge of the pane has the same button.

    const SEEN = window.CodeStudioSeenModel;
    const INLINE_PAUSE_MS = 400; // The second press of a double click is no look at anything.

    /* ---- What was there ---- */

    function watchInlineSeen(edit, view) {
        if (edit.seenWatch) edit.seenWatch.abort();
        edit.seenWatch = new AbortController();
        view.scrollDOM.addEventListener('scroll', bindInstance(edit.instance, () => noteInlineSeen(edit)), { passive: true, signal: edit.seenWatch.signal });
    }

    function leaveInlineSeen(edit) {
        if (edit.seenWatch) edit.seenWatch.abort();
        if (edit.bar) edit.bar.close();
        edit.seenWatch = edit.bar = null;
    }

    function noteInlineSeen(edit) {
        const view = inlineViewOf(edit);
        if (!view || view.csInline !== edit) return;
        view.requestMeasure({
            key: 'inline-seen',
            read: bind(() => (edit.revealing ? null : { rows: inlineRowsThere(edit, view), away: edit.model.phase === 'result' && !edit.card.host.hidden && !inlineCardThere(edit, view) })),
            write: bind(found => {
                if (!found) return;
                if (keepInlineSeen(edit, found.rows)) drawInlineCard(edit);
                placeInlineBar(edit, view, found.away);
            })
        });
    }

    // For each changed part the rows in the open part of the pane, see openRows().
    function inlineRowsThere(edit, view) {
        const { hunks } = inlineDrawing(edit, view);
        const { scrollTop, clientHeight } = view.scrollDOM;
        if (!hunks || document.hidden || !clientHeight || view.csInline !== edit) return [];
        const { doc } = view.state;
        const first = doc.lineAt(edit.from).number;
        const pad = view.documentPadding.top;
        const [from, to] = [scrollTop + stickyHeight(view), scrollTop + clientHeight].map(edge => edge * view.scaleY - pad);
        const edges = part => [part.top, part.bottom];
        return hunks.map(({ a0, a1, rows }) => {
            if (rows.length) return SEEN.openRows(inlineParts().rowsBelow(view, a1 ? first + a1 - 1 : 0, edit.from).map(edges), from, to);
            // Lines that only go. There can be thousands of them: the ones at the edges say where to look.
            const [top, bottom] = [from, to].map(edge => doc.lineAt(view.lineBlockAtHeight(edge).from).number);
            const [start, end] = [Math.max(first + a0, top), Math.min(first + a1 - 1, bottom)];
            if (start > end) return null;
            const lines = Array.from({ length: end - start + 1 }, (_, index) => {
                const block = view.lineBlockAt(doc.line(start + index).from);
                return edges((Array.isArray(block.type) ? block.type : [block]).find(part => !part.widget) || block);
            });
            const there = SEEN.openRows(lines, from, to);
            return there && there.map(row => row + start - first - a0);
        });
    }

    const inlineRowsOf = ({ rows, a0, a1 }) => rows.length || a1 - a0;

    // true when the card has something else to say because of it.
    function keepInlineSeen(edit, rows) {
        const attempt = INLINE_MODEL.shownAttempt(edit.model);
        if (!attempt || !rows.length) return false;
        const before = attempt.seen ? inlineLeft(edit).rest : -1;
        attempt.seen = rows.map((part, index) => SEEN.addRows(attempt.seen ? attempt.seen[index] : [], part));
        const { rest } = inlineLeft(edit);
        return before < 0 ? rest > 0 : before !== rest;
    }

    // Nothing is known about the rows before the first look.
    function inlineLeft(edit) {
        const attempt = INLINE_MODEL.shownAttempt(edit.model);
        const view = inlineViewOf(edit);
        const hunks = attempt && (view ? inlineHunks(edit, attempt, view) : attempt.drawn && attempt.drawn.hunks);
        if (!hunks) return { rest: 0, undrawn: 0, hidden: 0 };
        if (attempt.hidden === undefined) attempt.hidden = SEEN.hiddenIn(hunks, edit.model.original.split('\n'), attempt.replacement.split('\n'));
        return {
            hidden: attempt.hidden, undrawn: hunks.reduce((sum, { b0, b1 }) => sum + Math.max(0, b1 - b0 - INLINE_MOST_ROWS), 0),
            rest: attempt.seen && !attempt.compared ? hunks.reduce((sum, hunk, index) => sum + SEEN.unseenRows(attempt.seen[index], inlineRowsOf(hunk)), 0) : 0
        };
    }

    /* ---- Taking it ---- */

    // answer: 'with' or 'without' the signs that nobody sees, '' while nobody was asked. true when the proposal is in the text.
    function pressInlineTake(edit, answer = '') {
        const { model } = edit;
        const attempt = model.phase === 'result' ? INLINE_MODEL.shownAttempt(model) : null;
        if (!attempt) return false;
        if (!canWrite()) {
            flashStatus(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'));
            return false;
        }
        const now = performance.now();
        if (now < (edit.busyUntil || 0)) return false;
        const look = show => {
            edit.busyUntil = now + INLINE_PAUSE_MS;
            show();
            return false;
        };
        // A proposal that nobody sees is shown first.
        if (!inlineEditInSight(edit)) return look(() => showInlineEdit(edit));
        const view = inlineViewOf(edit);
        if (keepInlineSeen(edit, inlineRowsThere(edit, view))) drawInlineCard(edit);
        const { rest, undrawn, hidden } = inlineLeft(edit);
        if (rest) return look(() => showInlineRest(edit, view, rest));
        if (undrawn && !attempt.compared) {
            return look(() => {
                showInlineEdit(edit);
                edit.card.say.lastChild.focus({ preventScroll: true });
                sayInStudio(inlineUndrawnText(undrawn));
            });
        }
        if (hidden && !(answer && edit.asks === attempt)) {
            return look(() => {
                edit.asks = attempt;
                showInlineEdit(edit);
                edit.card.clean.focus({ preventScroll: true });
            });
        }
        takeInlineEdit(edit, answer === 'without');
        return true;
    }

    // Down to the first row that was not there, below the lines that stay at the top.
    function showInlineRest(edit, view, rest) {
        const attempt = INLINE_MODEL.shownAttempt(edit.model);
        const { hunks } = attempt.drawn;
        const at = hunks.findIndex((hunk, index) => SEEN.firstUnseen(attempt.seen[index], inlineRowsOf(hunk)) >= 0);
        const row = SEEN.firstUnseen(attempt.seen[at], inlineRowsOf(hunks[at]));
        const { a0, a1, rows } = hunks[at];
        const { doc } = view.state;
        const first = doc.lineAt(edit.from).number;
        const parts = rows.length ? inlineParts().rowsBelow(view, a1 ? first + a1 - 1 : 0, edit.from) : null;
        const { top, height } = parts ? parts[Math.floor(row)] : view.lineBlockAt(doc.line(first + a0 + Math.floor(row)).from);
        const place = (top + (row % 1) * height + view.documentPadding.top) / view.scaleY;
        // The line before it stays in sight.
        view.scrollDOM.scrollTop = Math.max(0, place - stickyHeight(view) - Math.min(view.defaultLineHeight, view.scrollDOM.clientHeight / 8));
        noteInlineSeen(edit);
        sayInStudio(inlineRestText(rest));
    }

    /* ---- What the card says about it ---- */

    function inlineRestText(count) {
        return countedText('codeStudio.inlineRest', ['1 line was not in view yet', '1 line was not in view yet', '{{count}} lines were not in view yet'], count);
    }

    function inlineUndrawnText(count) {
        return countedText('codeStudio.inlineUndrawn', ['1 more new line is not shown here. Look at it in the comparison.', '1 more new line is not shown here. Look at it in the comparison.', '{{count}} more new lines are not shown here. Look at them in the comparison.'], count);
    }

    function inlineHiddenText(count) {
        const sign = String.fromCodePoint(0x2022);
        return countedText('codeStudio.inlineHidden', ['1 invisible character in the new lines, marked with {{sign}}', '1 invisible character in the new lines, marked with {{sign}}', '{{count}} invisible characters in the new lines, marked with {{sign}}'], count, undefined, { sign });
    }

    // { notes, way, buttons } for inlineFace().
    function inlineSeenFace(edit) {
        const attempt = INLINE_MODEL.shownAttempt(edit.model);
        const { rest, undrawn, hidden } = inlineLeft(edit);
        const reason = canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        const asks = !!hidden && edit.asks === attempt;
        const take = !asks ? rest ? { text: tr('codeStudio.inlineSeeRest', 'See the rest'), title: `${inlineRestText(rest)} (${shortcutText('Ctrl+Enter')})`, reason }
            : { text: tr('codeStudio.inlineTake', 'Take over'), title: shortcutText('Ctrl+Enter'), reason }
            : { text: countedText('codeStudio.inlineTakeHidden', ['Take over with 1 invisible character', 'Take over with 1 invisible character', 'Take over with {{count}} invisible characters'], hidden), title: '', reason };
        return {
            asks, notes: [hidden && inlineHiddenText(hidden), undrawn && !attempt.compared && inlineUndrawnText(undrawn)].filter(Boolean),
            way: undrawn && !attempt.compared ? { label: tr('codeStudio.inlineCompare', 'Open the comparison'), run: () => compareInlineEdit(edit) } : null,
            buttons: { take, ...(asks ? { clean: { text: tr('codeStudio.inlineTakeClean', 'Take over without them'), title: '', reason } } : {}) }
        };
    }

    // The whole file as it is and as it would be, in a tab of its own.
    let inlineComparisons = 0;

    function compareInlineEdit(edit) {
        const attempt = INLINE_MODEL.shownAttempt(edit.model);
        const { tab, from, to } = edit;
        const doc = tabDoc(tab);
        if (!attempt || !doc) return;
        const id = String(inlineComparisons += 1);
        attempt.compared = true;
        drawInlineCard(edit);
        openDiff({ type: 'text', id, text: doc.toString(), label: tr('codeStudio.fileNow', 'File now') },
            { type: 'text', id, text: doc.sliceString(0, from) + attempt.replacement + doc.sliceString(to), label: tr('codeStudio.inlineProposal', 'Proposal of Aura') },
            { title: baseName(tab.path), path: tab.path, preview: true, reveal: 'first' });
    }

    /* ---- The bar while the card is away ---- */

    // Whether the button of the card can be seen.
    function inlineCardThere({ card: { take, clean } }, view) {
        const box = (clean.hidden ? take : clean).getBoundingClientRect();
        const pane = visibleCode(view, true);
        return box.height > 0 && box.top >= pane.top - 2 && box.bottom <= pane.bottom + 2;
    }

    function placeInlineBar(edit, view, away) {
        if (!away) {
            if (edit.bar) edit.bar.close();
            edit.bar = null;
            return;
        }
        if (edit.bar) {
            drawInlineBar(edit);
            edit.bar.update();
            return;
        }
        edit.bar = openFloatingBar(view, {
            className: 'cs-inline-bar', label: tr('codeStudio.inlineLabel', 'Change with Aura: {{range}}', { range: inlineRangeText(edit) }),
            items: [
                { id: 'take', label: tr('codeStudio.inlineTake', 'Take over'), run: () => pressInlineTake(edit) },
                { id: 'reject', label: tr('codeStudio.inlineReject', 'Reject'), run: () => escapeInlineEdit(edit) }
            ],
            place: ({ pane, bar }) => {
                if (!inlineEditInSight(edit)) return null;
                const { scrollTop, scrollHeight, clientHeight } = view.scrollDOM;
                // At the end of the file the last lines cannot move out from under it.
                const top = scrollTop + clientHeight >= scrollHeight - 2 ? pane.top + 8 : pane.bottom - bar.height - 10;
                return { left: Math.max(pane.left, pane.left + (pane.width - bar.width) / 2), top };
            }
        });
        drawInlineBar(edit);
    }

    function drawInlineBar(edit) {
        const button = edit.bar && edit.bar.element.querySelector('[data-act="take"]');
        if (!button) return;
        const { text, title, reason } = inlineSeenFace(edit).buttons.take;
        setText(button.lastElementChild, text);
        setAttribute(button, 'aria-label', text);
        setAttribute(button, 'title', reason || title);
    }

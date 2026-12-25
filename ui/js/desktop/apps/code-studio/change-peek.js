    // The old lines of one change, in place: a card with the actions, the lines as Git has them, and below them the new lines,
    // which are those of the editor and can be edited. One is open at a time in a window.
    //
    //   openChangePeek(tab, view, change)    also when another one is open
    //   closeChangePeek()
    //   goToChange(1), goToChange(-1)        the next one, the previous one, around the end of the file
    //   syncChangePeek(tab)                  after the text or Git has changed: the same change as it is now, or none
    //
    // The place of the card moves with the text, everything else is asked from tabChanges() again.

    const PEEK_LINES = 400;            // more old lines are counted, not shown
    const PEEK_CONTEXT = 200;          // lines in front that are read for the colours
    const PEEK_EMPHASIS_LENGTH = 20000;
    const PEEK_EMPHASIS_SHARE = 0.65;  // when more than that differs, single words say nothing

    const peekParts = onceForEditor(cm => {
        const { Decoration, EditorView, Facet, GutterMarker, RangeSet, StateEffect, StateField, WidgetType } = cm;
        const set = StateEffect.define();
        const act = Facet.define(); // (action, view) => runs a button of the card inside the window of its tab
        class PeekCard extends WidgetType {
            constructor(face) {
                super();
                this.face = face;
                this.look = JSON.stringify(face);
            }

            eq(other) {
                return other.look === this.look;
            }

            get estimatedHeight() {
                return 48;
            }

            toDOM(view) {
                const run = action => view.state.facet(act).forEach(answer => answer(action, view));
                return drawPeekCard(buildPeekCard(run), this.face);
            }

            updateDOM(element) {
                drawPeekCard(element, this.face);
                return true;
            }

            ignoreEvent() {
                return true;
            }
        }
        class PeekLine extends WidgetType {
            constructor(row, place) {
                super();
                this.row = row;
                this.place = place;
            }

            eq(other) {
                return other.row.look === this.row.look && other.place === this.place;
            }

            get estimatedHeight() {
                return this.row.height;
            }

            toDOM() {
                return drawPeekLine(this.row);
            }

            ignoreEvent() {
                return true;
            }
        }
        const besideOld = new class extends GutterMarker { elementClass = 'cs-peek-old'; }();
        const besideNew = new class extends GutterMarker { elementClass = 'cs-peek-new'; }();
        const newLine = Decoration.line({ class: 'cs-peek-new' });
        const newPart = Decoration.mark({ class: 'cs-peek-part' });
        const draw = ({ face, rows, place, below, from, to, parts }, doc) => {
            const at = below ? doc.length : place;
            const side = below ? 1 : -2000;
            const lines = [];
            for (let line = from; line <= to; line += 1) lines.push(doc.line(line).from);
            return {
                drawn: Decoration.set([
                    Decoration.widget({ widget: new PeekCard(face), block: true, side }).range(at),
                    ...rows.map((row, index) => Decoration.widget({ widget: new PeekLine(row, index), block: true, side: side + 1 + index }).range(at)),
                    ...lines.map(start => newLine.range(start)),
                    ...parts.map(([start, end]) => newPart.range(start, end))
                ], true),
                beside: RangeSet.of(lines.map(start => besideNew.range(start)))
            };
        };
        const none = { place: -1, below: false, look: '', drawn: Decoration.none, beside: RangeSet.empty };
        const field = StateField.define({
            create: () => none,
            update(value, transaction) {
                let next = value;
                if (transaction.docChanged && value !== none) {
                    next = { ...value, place: transaction.changes.mapPos(value.place, -1), drawn: value.drawn.map(transaction.changes), beside: value.beside.map(transaction.changes) };
                }
                transaction.effects.forEach(effect => {
                    if (effect.is(set)) next = effect.value ? { place: effect.value.place, below: effect.value.below, look: effect.value.look, ...draw(effect.value, transaction.newDoc) } : none;
                });
                return next;
            },
            provide: own => [EditorView.decorations.from(own, value => value.drawn), cm.gutterLineClass.from(own, value => value.beside)]
        });
        return { set, act, field, none, beside: cm.gutterWidgetClass.of((_view, widget) => (widget instanceof PeekLine ? besideOld : null)) };
    });

    registerEditorExtension('change-peek', {
        order: 5,
        create: (tab, cm) => [
            peekParts(cm).field, peekParts(cm).beside,
            peekParts(cm).act.of(bind((action, view) => runPeekAction(tab, view, action))),
            cm.keymap.of([{
                key: 'Escape',
                run: bind(view => (cm.completionStatus(view.state) || !state.changePeek || state.changePeek.view !== view ? false : closeChangePeek()))
            }])
        ]
    });

    /* ---- What is shown ---- */

    // The card stays the same element while its texts change, so the focus stays on its button.
    function buildPeekCard(run) {
        const room = document.createElement('div');
        room.className = 'cs-peek';
        room.addEventListener('mousedown', event => event.preventDefault()); // The caret stays where it is.
        const card = document.createElement('div');
        card.className = 'cs-peek-card';
        card.setAttribute('role', 'group');
        const text = document.createElement('span');
        text.className = 'cs-peek-title';
        const numbers = document.createElement('span');
        numbers.className = 'cs-peek-numbers';
        const note = document.createElement('span');
        note.className = 'cs-peek-note';
        const actions = document.createElement('span');
        actions.className = 'cs-peek-actions';
        ['previous', 'next', 'discard', 'unstage', 'stage', 'close'].forEach(name => {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.peekAction = name;
            button.className = name === 'stage' ? 'cs-btn is-small is-primary' : ['discard', 'unstage'].includes(name) ? 'cs-btn is-small is-ghost' : 'cs-iconbtn is-small';
            button.addEventListener('click', () => run(name));
            actions.append(button);
        });
        card.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            run('close');
        });
        card.append(text, numbers, note, actions);
        room.append(card);
        return room;
    }

    function drawPeekCard(room, { title, label, plus, minus, note, buttons }) {
        const card = room.firstChild;
        setAttribute(card, 'aria-label', label);
        const [text, numbers, remark, actions] = card.children;
        setText(text, title);
        numbers.innerHTML = (plus ? `<b data-cs-tone="add">+${esc(plus)}</b>` : '') + (minus ? `<b data-cs-tone="del">\u2212${esc(minus)}</b>` : '');
        setText(remark, note);
        remark.title = note;
        remark.hidden = !note;
        Array.from(actions.children).forEach(button => {
            const look = buttons[button.dataset.peekAction];
            button.hidden = !look;
            if (!look) return;
            setAttribute(button, 'title', look.title);
            setAttribute(button, 'aria-label', look.label);
            setAttribute(button, 'aria-disabled', look.reason ? 'true' : null);
            if (look.icon) setIcon(button, look.icon, 15);
            else setText(button, look.label);
        });
        return room;
    }

    function drawPeekLine(row) { return drawChangedRow(row, 'cs-peek', '\u2212 '); }

    // A line that is no line of the editor: an old one here, a new one of a proposal. said: what a screen reader hears first.
    function drawChangedRow({ text, spans, start, parts, more, indent }, name, said) {
        const row = document.createElement('div');
        row.className = name + '-row';
        if (more) {
            row.classList.add('is-more');
            row.textContent = more;
            return row;
        }
        // Signs that nobody sees are marked as the editor marks them. renderStaticLine() makes one element for each piece, in turn.
        const { text: shown, hidden } = window.CodeStudioHiddenSigns.mark(text);
        const pieces = peekPieces(shown, spans, start, [...parts, ...hidden]);
        const code = renderStaticLine(shown, pieces);
        Array.from(code.children).forEach((element, index) => {
            const { from, to, part } = pieces[index];
            if (hidden.some(sign => sign[0] <= from && sign[1] >= to)) element.className = 'cm-specialChar';
            else if (part) element.classList.add(name + '-part');
        });
        if (indent) code.style.cssText = `padding-left:${indent}ch;text-indent:-${indent}ch`;
        const sign = document.createElement('span');
        sign.className = 'cs-sr';
        sign.textContent = said;
        row.append(sign, code);
        return row;
    }

    // The coloured pieces of a line, cut where a changed part begins or ends.
    function peekPieces(text, spans, start, parts) {
        const pieces = [];
        const inside = spans.map(span => ({ from: Math.max(0, span.from - start), to: Math.min(text.length, span.to - start), role: span.role })).filter(span => span.from < span.to);
        const edges = [...new Set([0, text.length, ...inside.flatMap(span => [span.from, span.to]), ...parts.flat()])].filter(edge => edge >= 0 && edge <= text.length).sort((a, b) => a - b);
        edges.slice(1).forEach((to, index) => {
            const from = edges[index];
            const span = inside.find(item => item.from <= from && item.to >= to);
            pieces.push({ from, to, role: span ? span.role : 'plain', part: parts.some(part => part[0] <= from && part[1] >= to) });
        });
        return pieces;
    }

    // What differs inside of the lines: [from, to] in the old and in the new text. Nothing when the lines have little in common.
    function peekEmphasis(before, after) {
        if (!before || !after || before.length + after.length > PEEK_EMPHASIS_LENGTH) return [[], []];
        const ranges = state.cmModule.presentableDiff(before, after, { scanLimit: 500, timeout: 20 });
        const share = ranges.reduce((sum, range) => sum + range.toA - range.fromA + range.toB - range.fromB, 0) / (before.length + after.length);
        if (share > PEEK_EMPHASIS_SHARE) return [[], []];
        return [partsOfLines(before, ranges.map(range => [range.fromA, range.toA])), partsOfLines(after, ranges.map(range => [range.fromB, range.toB]))];
    }

    // A line that is new as a whole is coloured already, only parts of lines stand out.
    function partsOfLines(text, ranges) {
        const parts = [];
        let start = 0;
        text.split('\n').forEach(line => {
            const end = start + line.length;
            const [first, last] = [start + line.length - line.trimStart().length, start + line.trimEnd().length];
            ranges.forEach(([from, to]) => {
                const part = [Math.max(from, start), Math.min(to, end)];
                if (part[0] < part[1] && (part[0] > first || part[1] < last)) parts.push(part);
            });
            start = end + 1;
        });
        return parts;
    }

    // The old lines with their colours. They stay the same while somebody types in the new ones.
    function peekOldLines(tab, doc, from, to) {
        const known = tab.changePeekLines;
        if (known && known.doc === doc && known.from === from && known.to === to && known.language === tab.language) return known;
        const lines = docLines(doc, from, Math.min(to, from + PEEK_LINES));
        const above = docLines(doc, Math.max(0, from - PEEK_CONTEXT), from);
        const lead = above.reduce((sum, line) => sum + line.length + 1, 0);
        const spans = highlightText(state.cmModule, [...above, ...lines].join('\n'), tab.language);
        return tab.changePeekLines = { doc, from, to, language: tab.language, lines, lead, spans };
    }

    function peekRows(tab, view, change, oldText, oldParts) {
        const { lines, lead, spans } = oldText;
        const [from, to] = [oldText.from, oldText.to];
        const wrap = editorSettings().wordWrap;
        const height = Math.round(view.defaultLineHeight);
        const rows = [];
        let start = 0;
        let place = 0;
        lines.forEach(text => {
            const end = start + text.length;
            while (place < spans.length && spans[place].to <= lead + start) place += 1;
            const own = [];
            for (let index = place; index < spans.length && spans[index].from < lead + end; index += 1) own.push(spans[index]);
            const parts = oldParts.filter(part => part[0] < end && part[1] > start).map(part => [Math.max(0, part[0] - start), Math.min(text.length, part[1] - start)]);
            const indent = wrap ? wrapIndentColumns(text, view.state.tabSize) : 0;
            rows.push({ text, spans: own, start: lead + start, parts, indent, height, look: JSON.stringify([text, parts, indent, tab.language, height]) });
            start = end + 1;
        });
        const hidden = to - from - lines.length;
        if (hidden > 0) {
            const more = countedText('codeStudio.changeMoreLines', ['1 more line', '1 more line', '{{count}} more lines'], hidden);
            rows.push({ more, height, look: more });
        }
        return rows;
    }

    // Everything that is drawn for one change.
    function peekValue(tab, view, change) {
        const { base, list } = tab.changes;
        const { doc } = view.state;
        const side = change.base === 'head' ? base.head : base.index;
        const [old0, old1] = change.base === 'head' ? [change.a0, change.a1] : [change.i0, change.i1];
        const oldText = peekOldLines(tab, side.doc, old0, old1);
        const newLines = docLines(doc, change.b0, change.b1);
        const newText = change.b1 - change.b0 > PEEK_LINES ? '' : newLines.join('\n');
        const [oldParts, newParts] = old1 - old0 > PEEK_LINES ? [[], []] : peekEmphasis(oldText.lines.join('\n'), newText);
        const below = change.b0 === change.b1 && change.b0 >= doc.lines;
        const place = below ? doc.length : doc.line(change.b0 + 1).from;
        const face = peekFace(tab, change, list, { minus: old1 - old0, plus: change.b1 - change.b0 });
        const rows = peekRows(tab, view, change, oldText, oldParts);
        return {
            face, rows, place, below, from: change.b0 + 1, to: Math.min(change.b1, change.b0 + PEEK_LINES * 5),
            parts: newParts.map(([from, to]) => [place + from, place + to]),
            look: JSON.stringify([face, rows.map(row => row.look), place, below, change.b0, change.b1, newParts])
        };
    }

    function peekFace(tab, change, list, { plus, minus }) {
        const number = formatNumber(list.indexOf(change) + 1);
        const total = formatNumber(list.length);
        const title = tr('codeStudio.changeNumber', 'Change {{number}} of {{total}}', { number, total });
        const { doc } = tab.view.state;
        const lastBreak = !tab.gitBase.head.missing && plus + minus === 1 && (plus ? change.b1 === doc.lines && doc.line(doc.lines).length === 0
            : change.a1 === tab.gitBase.head.doc.lines && change.b0 === doc.lines && tab.gitBase.head.doc.line(change.a1).length === 0);
        const note = [
            change.base === 'index' ? tr('codeStudio.changeOnlyStaged', 'Undone here, but still staged')
                : change.state === 'staged' ? tr('codeStudio.gitStagedTitle', 'Staged')
                    : change.state === 'part' ? tr('codeStudio.changePartStaged', 'Partly staged') : '',
            lastBreak ? (plus ? tr('codeStudio.changeFinalBreakNew', 'Only the line break at the end of the file is new') : tr('codeStudio.changeFinalBreakGone', 'Only the line break at the end of the file is gone')) : ''
        ].filter(Boolean).join(', ');
        const writable = canWrite();
        const reason = changeStageReason(tab);
        const icon = (name, label, shortcut) => ({ icon: name, label, title: shortcut ? `${label} (${shortcutText(shortcut)})` : label });
        const several = list.length > 1;
        const button = (label, why, hint) => ({ label, reason: why, title: why || hint });
        return {
            title, plus: plus ? formatNumber(plus) : '', minus: minus ? formatNumber(minus) : '', note,
            label: [title, plus ? countedText('codeStudio.changeAdded', ['1 new line', '1 new line', '{{count}} new lines'], plus) : '',
                minus ? countedText('codeStudio.changeOldLines', ['1 old line', '1 old line', '{{count}} old lines'], minus) : '', note].filter(Boolean).join(', '),
            buttons: {
                previous: several && icon('change-previous', commandLabel('previous-change'), 'Shift+Alt+F5'),
                next: several && icon('change-next', commandLabel('next-change'), 'Alt+F5'),
                discard: writable && change.base === 'head' && button(tr('codeStudio.changeDiscard', 'Discard'), '', tr('codeStudio.changeDiscardHint', 'Puts the old lines back into the editor. Undo brings the new ones back.')),
                unstage: writable && change.state !== 'open' && button(tr('codeStudio.gitUnstageOne', 'Unstage'), reason, tr('codeStudio.changeUnstageHint', 'Leaves this change out of the next commit')),
                stage: writable && change.base === 'head' && change.state !== 'staged' && button(tr('codeStudio.gitStageOne', 'Stage'), reason, tr('codeStudio.changeStageHint', 'Saves the file and takes only this change into the next commit')),
                close: icon('close', tr('desktop.close', 'Close'), 'Escape')
            }
        };
    }

    /* ---- Opening, moving, closing ---- */

    function openChangePeek(tab, view, change, { travel = false, focus = true } = {}) {
        const parts = peekParts();
        if (!change || !parts || !view || !view.state.field(parts.field, false)) return false;
        const { changePeek } = state;
        if (changePeek && changePeek.view !== view) closeChangePeek();
        const value = peekValue(tab, view, change);
        const line = view.state.doc.lineAt(value.place);
        // The lines that were clicked stay where they are on the screen: the old ones unfold above them.
        const before = peekLineEdge(view, value) - view.scrollDOM.scrollTop;
        state.changePeek = { tab, view };
        keepCodeRoom(view);
        view.dispatch({
            effects: parts.set.of(value),
            ...(travel ? { selection: { anchor: line.from + (/^\s*/.exec(line.text)[0].length) }, userEvent: 'select' } : {})
        });
        view.requestMeasure({
            key: 'change-peek',
            read: () => {
                const { doc } = view.state;
                const last = Math.min(doc.lines, Math.max(value.from, Math.min(value.to, value.from + 20)));
                return {
                    block: view.lineBlockAt(value.place), edge: peekLineEdge(view, value), last: view.lineBlockAt(doc.line(last).from),
                    height: view.scrollDOM.clientHeight, top: view.scrollDOM.scrollTop, pad: view.documentPadding.top
                };
            },
            write: ({ block, edge, last, height, top, pad }) => {
                let next = travel ? top : edge - before;
                const bottom = Math.min(last.bottom, block.top + height - 40) + pad;
                const start = block.top + pad - 8;
                if (start < next || bottom + 24 > next + height) next = travel ? Math.max(0, start - Math.max(16, (height - (bottom - start)) / 3)) : start < next ? start : Math.min(bottom + 24 - height, start);
                if (Math.abs(next - top) > 1) view.scrollDOM.scrollTop = next;
            }
        });
        if (focus) view.focus();
        sayInStudio(value.face.label);
        return true;
    }

    // The edge of the line that has no rows of the peek beside it: it does not move with them.
    function peekLineEdge(view, { place, below }) {
        const block = view.lineBlockAt(Math.min(place, view.state.doc.length));
        return below ? block.top : block.bottom;
    }

    // Also while a peek of another editor is open. Returns true, so a key that closes it is used up.
    function closeChangePeek() {
        const { changePeek } = state;
        const parts = peekParts();
        state.changePeek = null;
        if (!changePeek || !parts) return false;
        const { view, tab } = changePeek;
        tab.changePeekLines = null;
        const inside = view.dom.contains(document.activeElement);
        if (view.dom.isConnected && view.state.field(parts.field, false) !== parts.none) {
            const value = view.state.field(parts.field);
            const before = peekLineEdge(view, value) - view.scrollDOM.scrollTop;
            view.dispatch({ effects: parts.set.of(null) });
            view.requestMeasure({
                key: 'change-peek', read: () => peekLineEdge(view, value) - before,
                write: top => { if (Math.abs(top - view.scrollDOM.scrollTop) > 1) view.scrollDOM.scrollTop = Math.max(0, top); }
            });
        }
        if (inside) view.focus();
        return true;
    }

    function syncChangePeek(tab) {
        const { changePeek } = state;
        if (!changePeek || changePeek.tab !== tab) return;
        const { view } = changePeek;
        const parts = peekParts();
        const value = editorViewsOf(tab).includes(view) ? view.state.field(parts.field, false) : null;
        if (!value || value === parts.none) {
            state.changePeek = null;
            return;
        }
        const { doc } = view.state;
        const change = changeAt(tab, doc.lineAt(Math.min(value.place, doc.length)).number);
        if (!change) {
            closeChangePeek();
            return;
        }
        const next = peekValue(tab, view, change);
        if (next.look !== value.look) view.dispatch({ effects: parts.set.of(next) });
    }

    // An editor that comes back keeps its state, but nobody waits for the card of last time.
    on('editor-mount', ({ tab }) => {
        const parts = peekParts();
        if (state.changePeek && state.changePeek.tab === tab && !editorViewsOf(tab).includes(state.changePeek.view)) state.changePeek = null;
        editorViewsOf(tab).forEach(view => {
            const value = parts && view.state.field(parts.field, false);
            if (value && value !== parts.none && !(state.changePeek && state.changePeek.view === view)) view.dispatch({ effects: parts.set.of(null) });
        });
    });

    function toggleChangePeek(tab, view, line) {
        const change = changeAt(tab, line);
        if (!change) return false;
        const { changePeek } = state;
        if (changePeek && changePeek.view === view && shownChange() === change) return closeChangePeek();
        return openChangePeek(tab, view, change);
    }

    // The change whose card is open.
    function shownChange() {
        const { changePeek } = state;
        if (!changePeek || !editorViewsOf(changePeek.tab).includes(changePeek.view)) return null;
        const { doc } = changePeek.view.state;
        const value = changePeek.view.state.field(peekParts().field, false);
        return value && value.place >= 0 ? changeAt(changePeek.tab, doc.lineAt(Math.min(value.place, doc.length)).number) : null;
    }

    // What a command without a pointer means: the open change, else the one at the caret.
    function chosenChange() {
        const tab = activeTab();
        const view = isSourceTab(tab) ? focusedEditorView(tab) : null;
        if (!view || !view.state || !view.state.doc) return null;
        const open = state.changePeek && state.changePeek.tab === tab ? shownChange() : null;
        const change = open || changeAt(tab, view.state.doc.lineAt(view.state.selection.main.head).number);
        return change ? { tab, view, change } : null;
    }

    function goToChange(step) {
        const tab = activeTab();
        const view = isSourceTab(tab) ? focusedEditorView(tab) : null;
        const list = tab ? tabChanges(tab) : NO_CHANGES;
        if (!view || !list.length) return false;
        const { doc, selection } = view.state;
        const open = state.changePeek && state.changePeek.view === view ? shownChange() : null;
        let at = open ? list.indexOf(open) + step : 0;
        if (!open) {
            // Without a card the first key shows the change the caret stands in, or the nearest one in that direction.
            const line = doc.lineAt(selection.main.head).number - 1;
            const here = CHANGES.changeAtLine(list, line, doc.lines);
            const next = list.findIndex(change => change.b0 > line);
            at = here ? list.indexOf(here) : step > 0 ? Math.max(0, next) : (next < 0 ? list.length : next) - 1;
        }
        return openChangePeek(tab, view, list[(at + list.length) % list.length], { travel: true });
    }

    function runPeekAction(tab, view, action) {
        const change = shownChange();
        if (action === 'close') closeChangePeek();
        else if (action === 'next' || action === 'previous') goToChange(action === 'next' ? 1 : -1);
        else if (change && action === 'discard') discardChange(tab, view, change);
        else if (change) stageChange(tab, change, action === 'stage');
    }

    // For somebody who does not see the card or the line.
    function sayInStudio(text) {
        const root = studioRoot();
        if (!root) return;
        let region = root.querySelector(':scope > [data-studio-says]');
        if (!region) {
            region = document.createElement('div');
            region.className = 'cs-sr';
            region.dataset.studioSays = '';
            region.setAttribute('role', 'status');
            root.append(region);
        }
        region.textContent = '';
        setTimeout(() => { region.textContent = text; }, 60);
    }

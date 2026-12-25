    // The card of Ctrl+I, and how a proposal stands in the text: the old lines red, the new ones green below them.
    //
    // The card is no part of the text. It hangs in the scrolled area of the editor, over a gap that a block widget keeps free above
    // the first line. CodeMirror takes widgets away that are out of sight, and the focus and the typed words would go with them;
    // the card stays. The new lines are drawn and nothing else: until the proposal is taken, the file is what it was for saving,
    // for the language servers and for undo.
    //
    //   buildInlineCard(edit)       the elements, once for each edit; drawInlineCard(edit) writes what the state says
    //   mountInlineCard(edit)       puts them into the editor of the edit and draws the lines; also after a change of either
    //   unmountInlineCard(edit)     takes both away
    //   revealInlineCard(edit)      scrolls so that the card can be read, below the lines that stay at the top

    const INLINE_MOST_ROWS = 1500; // of one part. More new lines are counted, not shown.
    const INLINE_CONTEXT = 200;    // lines in front that are read for the colours
    const INLINE_ROOM = { most: 720, right: 14, above: 5, below: 7 };

    // The place of a row below a line: { at, side }. It stands in front of the next line and never behind this one, because CodeMirror
    // reads no line break where a row stands behind a line, and the next key in that line would delete it. After the last line
    // there is none to lose.
    function rowBelow(line, doc, order = 0) {
        return line.number < doc.lines ? { at: line.to + 1, side: order - 9400 } : { at: line.to, side: order + 1 };
    }

    const inlineParts = onceForEditor(cm => {
        const { Decoration, EditorView, GutterMarker, RangeSet, StateEffect, StateField, WidgetType } = cm;
        const show = StateEffect.define(); // { from, to, height, hunks } of inlineDrawing(), or null
        class Gap extends WidgetType {
            constructor(height) {
                super();
                this.height = height;
            }

            eq(other) {
                return other.height === this.height;
            }

            get estimatedHeight() {
                return this.height;
            }

            toDOM() {
                const element = document.createElement('div');
                element.className = 'cs-inline-gap';
                element.style.height = this.height + 'px';
                return element;
            }

            updateDOM(element) {
                element.style.height = this.height + 'px';
                return true;
            }

            ignoreEvent() {
                return true;
            }
        }
        class NewRow extends WidgetType {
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
                return drawChangedRow(this.row, 'cs-inline', '+ ');
            }

            ignoreEvent() {
                return true;
            }
        }
        const beside = name => new class extends GutterMarker { elementClass = name; }();
        const [besideRange, besideOld, besideNew] = ['cs-inline-range', 'cs-inline-old', 'cs-inline-new'].map(beside);
        const [rangeLine, oldLine] = ['cs-inline-range', 'cs-inline-old'].map(name => Decoration.line({ class: name }));
        const oldPart = Decoration.mark({ class: 'cs-inline-part' });
        const none = { place: -1, drawn: Decoration.none, beside: RangeSet.empty };
        const draw = ({ from, to, height, hunks }, doc) => {
            const first = doc.lineAt(from).number;
            const last = doc.lineAt(to).number;
            const drawn = [Decoration.widget({ widget: new Gap(height), block: true, side: -9500 }).range(from)];
            const gutter = [];
            const mark = (from0, to0, look, sign) => {
                for (let line = first + from0; line < first + to0; line += 1) {
                    const start = doc.line(line).from;
                    drawn.push(look.range(start));
                    gutter.push(sign.range(start));
                }
            };
            if (!hunks) mark(0, last - first + 1, rangeLine, besideRange);
            (hunks || []).forEach(({ a0, a1, rows, parts }) => {
                if (from < to) mark(a0, a1, oldLine, besideOld); // An empty line that gets text loses nothing.
                parts.forEach(([start, end]) => drawn.push(oldPart.range(from + start, from + end)));
                // Below the last old line. What comes in front of all lines lies between the gap and the first of them.
                rows.forEach((row, index) => {
                    const { at, side } = a1 ? rowBelow(doc.line(first + a1 - 1), doc, index) : { at: from, side: index - 9400 };
                    drawn.push(Decoration.widget({ widget: new NewRow(row, index), block: true, side }).range(at));
                });
            });
            return { place: from, drawn: Decoration.set(drawn, true), beside: RangeSet.of(gutter, true) };
        };
        const field = StateField.define({
            create: () => none,
            update(value, transaction) {
                let next = value;
                if (transaction.docChanged && value !== none) {
                    next = { place: transaction.changes.mapPos(value.place, 1), drawn: value.drawn.map(transaction.changes), beside: value.beside.map(transaction.changes) };
                }
                transaction.effects.forEach(effect => { if (effect.is(show)) next = effect.value ? draw(effect.value, transaction.newDoc) : none; });
                return next;
            },
            provide: own => [EditorView.decorations.from(own, value => value.drawn), cm.gutterLineClass.from(own, value => value.beside)]
        });
        // The place of the gap in the text, null while its line is folded away.
        const gapOf = view => {
            const { place } = view.state.field(field, false) || none;
            const block = place < 0 ? null : view.lineBlockAt(Math.min(place, view.state.doc.length));
            const blocks = block ? (Array.isArray(block.type) ? block.type : [block]) : [];
            return blocks.find(part => part.widget instanceof Gap) || null;
        };
        // The blocks of the new rows below a line, or in front of all lines of the range (line 0), in turn.
        const rowsBelow = (view, line, from) => {
            const { doc } = view.state;
            const block = view.lineBlockAt(line ? rowBelow(doc.line(line), doc).at : from);
            return (Array.isArray(block.type) ? block.type : [block]).filter(part => part.widget instanceof NewRow);
        };
        // How much of the upper edge the lines that stay there will cover, wherever it is scrolled to.
        const topRoom = view => Math.max(stickyHeight(view), ...view.state.facet(EditorView.scrollMargins).map(margin => (margin(view) || {}).top || 0));
        const follow = EditorView.updateListener.of(update => {
            const { view } = update;
            if (!view.csInline) return;
            if (update.docChanged || update.selectionSet) holdInlineSelection(view, update.changes);
            if (!update.geometryChanged && !update.viewportChanged) return;
            placeInlineCard(view);
            noteInlineSeen(view.csInline);
        });
        return { show, field, none, gapOf, rowsBelow, topRoom, extension: [field, cm.gutterWidgetClass.of((_view, widget) => (widget instanceof NewRow ? besideNew : null)), follow] };
    });

    registerEditorExtension('inline-edit', { order: 4, create: (tab, cm) => [inlineParts(cm).extension, inlineKeys(tab, cm)] });

    /* ---- The new lines ---- */

    // What stands in the text for an edit: the range alone, or the proposal that is shown.
    function inlineDrawing(edit, view) {
        const { from, to, height } = edit;
        const attempt = ['result', 'waiting'].includes(edit.model.phase) ? INLINE_MODEL.shownAttempt(edit.model) : null;
        return { from, to, height, hunks: attempt ? inlineHunks(edit, attempt, view) : null };
    }

    // [{ a0, a1, b0, b1, rows, parts }] in the lines of the range. They stay the same while the card changes its height.
    function inlineHunks(edit, attempt, view) {
        const { tab, model } = edit;
        const cm = state.cmModule;
        const look = [view.defaultLineHeight, view.state.tabSize, editorSettings().wordWrap, tab.language].join();
        if (attempt.drawn && attempt.drawn.look === look) return attempt.drawn.hunks;
        const [before, after] = [model.original, attempt.replacement].map(text => cm.Text.of(text.split('\n')));
        const hunks = cm.Chunk.build(before, after, changeDiffConfig(cm)).map(chunk => CHANGES.hunkOfChunk(chunk, before, after)).filter(Boolean);
        const { doc } = view.state;
        const above = docLines(doc, Math.max(0, doc.lineAt(edit.from).number - 1 - INLINE_CONTEXT), doc.lineAt(edit.from).number - 1);
        const lead = above.reduce((sum, line) => sum + line.length + 1, 0);
        const spans = highlightText(cm, [...above, ...after.toJSON()].join('\n'), tab.language);
        const place = (text, line) => (line < text.lines ? text.line(line + 1).from : text.length + 1); // in the text
        attempt.drawn = {
            look,
            hunks: (attempt.replacement ? hunks : [{ a0: 0, a1: before.lines, b0: 0, b1: 0 }]).map(({ a0, a1, b0, b1 }) => {
                const lines = docLines(after, b0, Math.min(b1, b0 + INLINE_MOST_ROWS));
                const old = docLines(before, a0, a1).join('\n');
                const start = place(after, b0);
                // A line that is new as a whole is green already. Only a line that takes the place of another one shows its new parts.
                const [oldParts, newParts] = a0 < a1 && lines.length === b1 - b0 ? peekEmphasis(old, lines.join('\n')) : [[], []];
                return {
                    a0, a1, b0, b1, parts: oldParts.map(part => part.map(at => place(before, a0) + at)),
                    rows: peekRows(tab, view, null, { lines, lead: lead + start, spans, from: b0, to: b1 }, newParts)
                };
            })
        };
        return attempt.drawn.hunks;
    }

    /* ---- The card ---- */

    function buildInlineCard(edit) {
        const make = (tag, className, ...children) => {
            const element = document.createElement(tag);
            element.className = className;
            element.append(...children);
            return element;
        };
        const button = (className, run, ...children) => {
            const element = studioButton(className, () => { if (element.getAttribute('aria-disabled') !== 'true') run(); });
            element.append(...children);
            return element;
        };
        const sign = make('span', 'cs-inline-sign');
        sign.innerHTML = csIcon('spark', 15);
        const field = make('textarea', 'cs-inline-field');
        Object.assign(field, { rows: 1, maxLength: AI_MODEL.LIMITS.instruction, spellcheck: false, autocomplete: 'off' });
        const close = button('cs-inline-close', () => escapeInlineEdit(edit), make('kbd', 'cs-kbd', shortcutText('Escape')));
        close.insertAdjacentHTML('beforeend', csIcon('close', 16));
        const parts = edit.card = {
            host: make('div', 'cs-inline'), box: make('div', 'cs-inline-card'), field, close,
            say: make('div', 'cs-inline-say', make('span', 'cs-inline-text'), button('cs-btn is-small', () => edit.way && edit.way.run())),
            range: make('span', 'cs-inline-lines'), choice: make('div', 'cs-seg cs-inline-choice'), time: make('span', 'cs-inline-time'),
            numbers: button('cs-btn is-ghost is-small cs-inline-numbers', () => showNextInlineHunk(edit)),
            tries: make('span', 'cs-inline-tries', button('cs-iconbtn is-small', () => stepInlineEdit(edit, { type: 'show', step: -1 })), make('span', ''), button('cs-iconbtn is-small', () => stepInlineEdit(edit, { type: 'show', step: 1 }))),
            again: button('cs-btn is-small is-ghost cs-inline-again', () => sendInlineEdit(edit, true), make('span', '')), stop: button('cs-btn is-small', () => stopInlineEdit(edit)),
            send: button('cs-btn is-small is-ai', () => sendInlineEdit(edit)), clean: button('cs-btn is-small is-ai', () => pressInlineTake(edit, 'without')),
            take: button('cs-btn is-small is-ai', () => pressInlineTake(edit, edit.asks ? 'with' : '')),
            said: make('span', 'cs-sr')
        };
        parts.again.insertAdjacentHTML('afterbegin', csIcon('refresh', 16));
        [parts.tries.firstChild, parts.tries.lastChild].forEach((step, index) => setIcon(step, index ? 'chevron-right' : 'chevron-left', 14));
        parts.box.setAttribute('role', 'group');
        parts.choice.setAttribute('role', 'group');
        parts.said.setAttribute('role', 'status');
        parts.box.append(make('div', 'cs-inline-ask', sign, field, close), parts.say,
            make('div', 'cs-inline-foot', parts.range, parts.choice, parts.time, parts.numbers, parts.tries, make('span', 'cs-inline-actions', parts.again, parts.stop, parts.send, parts.clean, parts.take)), parts.said);
        parts.host.append(parts.box);
        field.addEventListener('input', bind(() => {
            growInlineField(edit);
            drawInlineCard(edit);
        }));
        parts.box.addEventListener('keydown', bind(event => onInlineKey(edit, event)));
        // The menu of the editor is about the text below the card, not about what is typed here.
        parts.host.addEventListener('contextmenu', event => event.stopPropagation());
        const { instance } = edit;
        parts.watch = new ResizeObserver(bindInstance(instance, () => fitInlineGap(edit)));
        parts.watch.observe(parts.box);
        return parts;
    }

    // One row for a wish, up to four for a longer one.
    function growInlineField({ card: { field } }) {
        field.style.height = 'auto';
        const line = parseFloat(getComputedStyle(field).lineHeight) || 18;
        const padding = field.offsetHeight - field.clientHeight + parseFloat(getComputedStyle(field).paddingTop) + parseFloat(getComputedStyle(field).paddingBottom);
        const height = Math.min(field.scrollHeight, Math.round(4 * line + padding));
        field.style.height = height + 'px';
        field.style.overflowY = field.scrollHeight > height + 1 ? 'auto' : 'hidden';
    }

    function drawInlineCard(edit) {
        const { card, model } = edit;
        const face = inlineFace(edit);
        const button = (element, text, title, reason = '') => {
            setText(element, text);
            setAttribute(element, 'title', reason || title || null);
            setAttribute(element, 'aria-disabled', reason ? 'true' : null);
        };
        card.box.dataset.phase = model.phase;
        card.box.toggleAttribute('data-wish', !!face.buttons.take && !!face.buttons.send);
        card.take.classList.toggle('is-ai', !face.buttons.clean); // The careful answer is the one that is offered.
        setAttribute(card.box, 'aria-label', face.label);
        setAttribute(card.field, 'aria-label', face.placeholder);
        setAttribute(card.field, 'placeholder', face.placeholder);
        setAttribute(card.close, 'title', face.close);
        setAttribute(card.close, 'aria-label', face.close);

        const [text, way] = card.say.children;
        edit.way = face.way;
        card.say.hidden = !face.say;
        setAttribute(card.say, 'data-cs-tone', face.tone || null);
        setText(text, face.say);
        way.hidden = !face.way;
        if (face.way) button(way, face.way.label);

        setText(card.range, face.range);
        card.range.hidden = !face.range;
        drawInlineChoice(edit, face.choice);
        setText(card.time, face.time);
        card.time.hidden = !face.time;
        card.numbers.hidden = !face.numbers;
        if (face.numbers) {
            const { plus, minus, text } = face.numbers;
            card.numbers.innerHTML = `${plus ? `<b data-cs-tone="add">+${formatNumber(plus)}</b>` : ''}${minus ? `<b data-cs-tone="del">\u2212${formatNumber(minus)}</b>` : ''}`;
            setAttribute(card.numbers, 'title', tr('codeStudio.inlineNextPart', 'Go to the next change'));
            setAttribute(card.numbers, 'aria-label', `${text}. ${tr('codeStudio.inlineNextPart', 'Go to the next change')}`);
        }
        const [back, place, on] = card.tries.children;
        card.tries.hidden = !face.tries;
        if (face.tries) {
            setText(place, face.tries.text);
            [[back, 'previousAttempt', 'Previous attempt', face.tries.first], [on, 'nextAttempt', 'Next attempt', face.tries.last]].forEach(([element, key, english, end]) => {
                const label = tr('codeStudio.inline' + key[0].toUpperCase() + key.slice(1), english);
                setAttribute(element, 'title', label);
                setAttribute(element, 'aria-label', label);
                setAttribute(element, 'aria-disabled', end ? 'true' : null);
            });
        }
        ['again', 'stop', 'send', 'clean', 'take'].forEach(name => {
            const look = face.buttons[name];
            card[name].hidden = !look;
            if (look) button(name === 'again' ? card.again.lastChild : card[name], look.text, look.title, look.reason);
        });
        setAttribute(card.again, 'aria-label', face.buttons.again ? face.buttons.again.text : null);
        drawInlineBar(edit);
        if (edit.told !== face.told) {
            edit.told = face.told;
            card.said.textContent = face.told;
        }
    }

    // "Line | Function Get": nobody has selected anything, so both can be meant.
    function drawInlineChoice(edit, choice) {
        const { card } = edit;
        card.choice.hidden = !choice;
        if (!choice) return;
        setAttribute(card.choice, 'aria-label', tr('codeStudio.inlineChoice', 'What the instruction is about'));
        syncChildren(card.choice, choice.map(item => ({ key: item.id, item })), ({ item }) => studioButton('', () => chooseInlineRange(edit, item.id)), (element, { item }) => {
            setText(element, item.label);
            setAttribute(element, 'aria-pressed', String(item.chosen));
        });
    }

    /* ---- Its place in the editor ---- */

    function inlineViewOf({ tab, place }) {
        const views = editorViewsOf(tab);
        return views[place] || views[0] || null;
    }

    function mountInlineCard(edit) {
        const view = inlineViewOf(edit);
        const parts = inlineParts();
        if (!view || !parts || !view.state.field(parts.field, false)) return null;
        editorViewsOf(edit.tab).forEach(other => { if (other !== view) clearInlineView(other); });
        const { host, box } = edit.card;
        if (host.parentNode !== view.scrollDOM) {
            view.csInline = edit;
            if (!edit.held) edit.held = view.state.selection;
            holdInlineSelection(view);
            view.scrollDOM.prepend(host);
            host.hidden = false;
            placeInlineHost(edit, inlineRoom(view, minimapWidth(view)));
            growInlineField(edit);
            watchInlineSeen(edit, view);
        }
        edit.height = box.offsetHeight + INLINE_ROOM.above + INLINE_ROOM.below;
        openInlineFolds(view, edit);
        view.dispatch({ effects: parts.show.of(inlineDrawing(edit, view)) });
        placeInlineCard(view);
        noteInlineSeen(edit);
        return view;
    }

    function clearInlineView(view) {
        const parts = inlineParts();
        view.csInline = null;
        delete view.scrollDOM.dataset.inlineHeld;
        if (parts && view.dom.isConnected && (view.state.field(parts.field, false) || parts.none) !== parts.none) view.dispatch({ effects: parts.show.of(null) });
    }

    function unmountInlineCard(edit) {
        editorViewsOf(edit.tab).forEach(view => { if (view.csInline === edit) clearInlineView(view); });
        edit.card.watch.disconnect();
        edit.card.host.remove();
        leaveInlineSeen(edit);
    }

    // The card began with a selection, and the marks of the lines say the same. So the selection is not drawn until it is another one.
    function holdInlineSelection(view, changes) {
        const edit = view.csInline;
        if (changes) edit.held = edit.held.map(changes);
        view.scrollDOM.toggleAttribute('data-inline-held', view.state.selection.eq(edit.held));
    }

    // Everything of the range has to be seen before it is changed, and what stands below it, too.
    function openInlineFolds(view, { from, to }) {
        const cm = state.cmModule;
        const folds = [];
        cm.foldedRanges(view.state).between(from, to, (start, end) => { if (start <= to && end > from) folds.push({ from: start, to: end }); });
        // unfoldCode() asks for the line of every caret and opens what is folded there.
        folds.forEach(fold => cm.unfoldCode({ state: view.state, lineBlockAt: () => fold, dispatch: spec => view.dispatch(spec) }));
    }

    function fitInlineGap(edit) {
        const view = inlineViewOf(edit);
        if (!view || view.csInline !== edit || edit.card.host.hidden) return;
        const height = edit.card.box.offsetHeight + INLINE_ROOM.above + INLINE_ROOM.below;
        if (!edit.card.box.offsetHeight || height === edit.height) return;
        edit.height = height;
        view.dispatch({ effects: inlineParts().show.of(inlineDrawing(edit, view)) });
        placeInlineCard(view);
        if (edit.asks && edit.asks === INLINE_MODEL.shownAttempt(edit.model)) revealInlineCard(edit); // The question is higher.
    }

    // Where the code begins, and how much of its width can be seen beside the minimap.
    function inlineRoom({ scrollDOM, contentDOM, scaleX }, map = 0) {
        const left = (contentDOM.getBoundingClientRect().left - scrollDOM.getBoundingClientRect().left) / scaleX + scrollDOM.scrollLeft;
        return { left: Math.round(left), room: Math.max(0, Math.round(scrollDOM.clientWidth - left - map)) };
    }

    function placeInlineHost({ card: { host, box } }, { left, room }) {
        const set = (element, name, value) => { if (element.style[name] !== value) element.style[name] = value; };
        const right = room < NARROW_ROOM ? 8 : INLINE_ROOM.right;
        set(host, 'left', left + 'px');
        set(box, 'width', Math.min(INLINE_ROOM.most, room - right) + 'px');
        const size = room < NARROW_ROOM ? 'narrow' : 'wide';
        if (box.dataset.room !== size) box.dataset.room = size;
    }

    function placeInlineCard(view) {
        view.requestMeasure({
            key: 'inline-card',
            read: () => {
                const parts = inlineParts();
                const gap = view.csInline && parts.gapOf(view);
                return { top: gap ? (gap.top + view.documentPadding.top) / view.scaleY + INLINE_ROOM.above : null, room: inlineRoom(view, minimapWidth(view)) };
            },
            write: ({ top, room }) => {
                const edit = view.csInline;
                if (!edit) return;
                const { host, box } = edit.card;
                // Somebody has folded the block that the lines are in. It comes back with them.
                if (host.hidden !== (top === null)) host.hidden = top === null;
                if (top === null) return;
                placeInlineHost(edit, room);
                const at = Math.round(top * 100) / 100 + 'px';
                if (box.style.top !== at) box.style.top = at;
            }
        });
    }

    // Below the lines that stay at the top, with as many of its own lines as fit. What can be read already stays where it is.
    function revealInlineCard(edit, again = 2) {
        const view = inlineViewOf(edit);
        edit.revealing = !!view && view.csInline === edit; // What is there now is not what will be there, see noteInlineSeen().
        if (!edit.revealing) return;
        view.requestMeasure({
            key: 'inline-reveal',
            read: bind(() => inlineScroll(edit, view)),
            write: bind(next => {
                if (next !== null) view.scrollDOM.scrollTop = next;
                // Another line may stay at the top there.
                if (next !== null && again) {
                    requestAnimationFrame(bindInstance(edit.instance, () => revealInlineCard(edit, again - 1)));
                    return;
                }
                edit.revealing = false;
                noteInlineSeen(edit);
            })
        });
    }

    // The scroll position that shows the card, null when it is in sight.
    function inlineScroll(edit, view) {
        const gap = inlineParts().gapOf(view);
        if (!gap) return null;
        const { scrollTop, clientHeight } = view.scrollDOM;
        const place = height => (height + view.documentPadding.top) / view.scaleY;
        const highest = Math.max(0, place(gap.top) - inlineParts().topRoom(view) - 4);
        const bottom = Math.max(place(gap.bottom), place(view.lineBlockAt(edit.to).bottom), ...inlineHunkPlaces(edit, view).map(part => part[1])) + 8;
        if (highest < scrollTop) return highest;
        return bottom > scrollTop + clientHeight ? Math.min(highest, bottom - clientHeight) : null;
    }

    // Where the changed parts of the proposal lie in the scrolled area: [top, bottom], with their new lines.
    function inlineHunkPlaces(edit, view) {
        const { hunks } = inlineDrawing(edit, view);
        const { doc } = view.state;
        const first = doc.lineAt(edit.from).number;
        const place = height => (height + view.documentPadding.top) / view.scaleY;
        return (hunks || []).map(({ a0, a1, rows }) => {
            // The new rows belong to the block of the next line, see rowBelow().
            const below = rows.length ? inlineParts().rowsBelow(view, a1 ? first + a1 - 1 : 0, edit.from) : [];
            const last = below[below.length - 1] || view.lineBlockAt(doc.line(first + Math.max(a0, a1 - 1)).from);
            return [place(a1 || !below.length ? view.lineBlockAt(doc.line(first + Math.min(a0, doc.lines - first)).from).top : below[0].top), place(last.bottom)];
        });
    }

    // Whether somebody who takes the proposal now has it before his eyes, or at least a part of it.
    function inlineEditInSight(edit) {
        const view = inlineViewOf(edit);
        if (!view || view.csInline !== edit || !inlineParts().gapOf(view)) return false;
        const { scrollTop, clientHeight } = view.scrollDOM;
        const [from, to] = [scrollTop + stickyHeight(view), scrollTop + clientHeight];
        return inlineHunkPlaces(edit, view).some(([top, bottom]) => bottom > from + 10 && top < to - 10);
    }

    // The next changed part below the ones in sight, and after the last one the first.
    function showNextInlineHunk(edit) {
        const view = inlineViewOf(edit);
        if (!view) return;
        const { scrollDOM } = view;
        const places = inlineHunkPlaces(edit, view);
        const next = places.find(([top]) => top > scrollDOM.scrollTop + scrollDOM.clientHeight - 30) || places[0];
        if (next) scrollDOM.scrollTop = Math.max(0, Math.min(next[0] - stickyHeight(view) - 30, next[0] - (scrollDOM.clientHeight - (next[1] - next[0])) / 3));
    }

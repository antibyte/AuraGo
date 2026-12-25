    // What stands beside and between the lines of a comparison: colours of the lines, the empty room where the other side has
    // more lines, the lines that are gone (in one column), the rows for unchanged lines that are out of sight, and the gutters.
    // All of it is drawn from one value, the comparison as it is at this moment, see diff-compare.js:
    //
    //   shown = { owner, a, b, list, folds, language, blank, wrap, rowHeight, gaps, lead, more, acts, gone, found }
    //
    // owner is the window. CodeMirror draws when it likes, for example after scrolling, and then no window is at hand.
    // gone: the file does not exist any more, and what stands there as the new text is its old one: every line is a lost one.
    // An editor is one of three sides: 'a' the old text, 'b' the new one, 'ab' both in one column: the new text with the old
    // lines between its own. Decorations that change the height of the text come from the field, the colours of the lines only
    // from the part of the text that is on the screen.

    const DIFF = window.CodeStudioDiffModel;
    const DIFF_FOLD_HEIGHT = 28;   // the same in code-studio-diff.css
    const DIFF_OLD_ROWS = 200;     // old lines of one change in one column; the others on request
    const DIFF_OLD_CONTEXT = 200;  // lines in front that are read for the colours
    const DIFF_HEADING_LINES = 600;

    const diffParts = onceForEditor(cm => {
        const { Decoration, EditorView, Facet, GutterMarker, StateEffect, StateField, ViewPlugin, WidgetType } = cm;
        const show = StateEffect.define();
        const sideOf = Facet.define({ combine: values => values[0] || 'b' });
        const nothing = { shown: null, blocks: Decoration.none, folds: Decoration.none, here: null };

        /* ---- Rows between the lines ---- */

        class Gap extends WidgetType {
            constructor(height, change) {
                super();
                this.height = height;
                this.change = change;
            }

            // The buttons of lines that are gone stand beside this room and take the change from here.
            eq(other) {
                return other.height === this.height && (other.change && other.change.key) === (this.change && this.change.key);
            }

            get estimatedHeight() {
                return this.height;
            }

            toDOM() {
                const element = document.createElement('div');
                element.className = 'cs-diff-gap';
                element.setAttribute('aria-hidden', 'true');
                return this.updateDOM(element) && element;
            }

            updateDOM(element) {
                element.style.height = this.height + 'px';
                return true;
            }
        }

        class FoldRow extends WidgetType {
            constructor(fold, side) {
                super();
                this.fold = fold;
                this.side = side;
            }

            eq(other) {
                return other.fold.id === this.fold.id && other.fold.size === this.fold.size && other.side === this.side;
            }

            get estimatedHeight() {
                return DIFF_FOLD_HEIGHT;
            }

            toDOM(view) {
                const line = this.fold[this.side === 'a' ? 'a0' : 'b0'] + this.fold.size;
                return drawDiffFold(this.fold, this.side, this.side === 'a' ? '' : diffHeading(view.state.doc, line));
            }

            ignoreEvent() {
                return true;
            }
        }

        // One line that is gone. The colours are worked out when it comes on the screen.
        class OldLine extends WidgetType {
            constructor(shown, change, index) {
                super();
                Object.assign(this, { shown, change, index });
            }

            eq(other) {
                return other.index === this.index && other.change.key === this.change.key && other.shown.a === this.shown.a && other.shown.language === this.shown.language && other.shown.found === this.shown.found;
            }

            get estimatedHeight() {
                return this.shown.rowHeight;
            }

            toDOM(view) {
                return runWithInstance(this.shown.owner, () => drawDiffOldLine(this.shown, this.change, this.index, view));
            }

            ignoreEvent() {
                return true;
            }
        }

        class OldMore extends WidgetType {
            constructor(change, hidden) {
                super();
                Object.assign(this, { change, hidden });
            }

            eq(other) {
                return other.change.key === this.change.key && other.hidden === this.hidden;
            }

            get estimatedHeight() {
                return DIFF_FOLD_HEIGHT;
            }

            toDOM() {
                return drawDiffMore(this.change, this.hidden);
            }

            ignoreEvent() {
                return true;
            }
        }

        // The rows that belong to one change on one side.
        function rowsOf(shown, change, side, doc) {
            const { a0, a1, b0, b1, key } = change;
            const [end, lines] = side === 'a' ? [a1, a1 - a0] : [side === 'b' ? b1 : b0, b1 - b0];
            const last = end >= doc.lines;
            const at = last ? doc.length : doc.line(end + 1).from;
            const row = (widget, index) => Decoration.widget({ widget, block: true, side: (last ? 1 : -9000) + index, key }).range(at);
            if (side !== 'ab') {
                const measured = shown.gaps && shown.gaps.get(key);
                const height = measured ? measured[side] : Math.max(0, (side === 'a' ? b1 - b0 : a1 - a0) - lines) * shown.rowHeight;
                return height > 0.4 ? [row(new Gap(height, change), 0)] : [];
            }
            const count = a1 - a0;
            const seen = Math.min(count, shown.more.get(key) || DIFF_OLD_ROWS);
            const rows = Array.from({ length: seen }, (_, index) => row(new OldLine(shown, change, index), index));
            if (seen < count) rows.push(row(new OldMore(change, count - seen), seen));
            return rows;
        }

        // Room that brings the first line on the screen to the same height on both sides, see diff-align.js.
        function leadRows(shown, side, doc) {
            const lead = shown.lead && shown.lead[side];
            if (!lead || lead.line >= doc.lines) return [];
            return [Decoration.widget({ widget: new Gap(lead.height, null), block: true, side: -9500, key: 'lead' }).range(doc.line(lead.line + 1).from)];
        }

        function drawFolds(shown, side, doc) {
            const start = side === 'a' ? 'a0' : 'b0';
            return Decoration.set(shown.folds.map(fold => Decoration.replace({ widget: new FoldRow(fold, side), block: true })
                .range(doc.line(fold[start] + 1).from, doc.line(fold[start] + fold.size).to)));
        }

        // Only what stands at other changes than before is made again.
        function drawBlocks(value, shown, side, doc) {
            const old = value.shown;
            const again = !old || old.a !== shown.a || old.rowHeight !== shown.rowHeight || old.wrap !== shown.wrap || old.more !== shown.more || old.language !== shown.language || (side === 'ab' && old.found !== shown.found);
            const [was, now] = [again ? [] : old.list, shown.list];
            const same = (x, y) => x === y || (x.key === y.key && x.a1 - x.a0 === y.a1 - y.a0 && x.b1 - x.b0 === y.b1 - y.b0);
            const kept = change => (old.gaps && old.gaps.get(change.key)) === (shown.gaps && shown.gaps.get(change.key));
            if (again) return Decoration.set([...now.flatMap(change => rowsOf(shown, change, side, doc)), ...leadRows(shown, side, doc)], true);
            let head = 0;
            const least = Math.min(was.length, now.length);
            while (head < least && same(was[head], now[head])) head += 1;
            let tail = 0;
            while (tail < least - head && same(was[was.length - 1 - tail], now[now.length - 1 - tail])) tail += 1;
            const fresh = now.slice(head, now.length - tail);
            const gone = new Set(was.slice(head, was.length - tail).map(change => change.key));
            let [from, to] = [0, doc.length];
            if (side !== 'ab' && old.gaps !== shown.gaps) {
                now.forEach((change, index) => {
                    if ((index >= head && index < now.length - tail) || kept(change)) return;
                    gone.add(change.key);
                    fresh.push(change);
                });
            } else if (!gone.size && !fresh.length) {
                if (old.lead === shown.lead) return value.blocks;
            } else {
                const start = side === 'a' ? 'a' : 'b';
                if (head && old.lead === shown.lead) from = doc.line(Math.min(doc.lines, now[head - 1][start + '1'] + 1)).from;
                if (tail && old.lead === shown.lead) to = doc.line(Math.min(doc.lines, now[now.length - tail][start + '0'] + 1)).from;
            }
            const add = fresh.flatMap(change => rowsOf(shown, change, side, doc));
            if (old.lead !== shown.lead) {
                gone.add('lead');
                add.push(...leadRows(shown, side, doc));
            }
            return value.blocks.update({ filter: (_from, _to, row) => !gone.has(row.spec.key), filterFrom: from, filterTo: to, add, sort: true });
        }

        const field = StateField.define({
            create: () => nothing,
            update(value, transaction) {
                let next = value;
                if (transaction.docChanged && value.shown) next = { ...value, blocks: value.blocks.map(transaction.changes), folds: value.folds.map(transaction.changes) };
                const side = transaction.state.facet(sideOf);
                for (const effect of transaction.effects) {
                    if (!effect.is(show)) continue;
                    const shown = effect.value;
                    const { newDoc: doc } = transaction;
                    next = { ...next, shown, blocks: drawBlocks(next, shown, side, doc), folds: next.shown && next.shown.folds === shown.folds && !transaction.docChanged ? next.folds : drawFolds(shown, side, doc) };
                }
                if (next.shown && (next !== value || transaction.selection)) {
                    const line = transaction.newDoc.lineAt(transaction.newSelection.main.head).number - 1;
                    const change = DIFF.changeAt(next.shown.list, line, side === 'a' ? 'a' : 'b', transaction.newDoc.lines);
                    const here = change ? change.key : null;
                    if (here !== next.here) next = { ...next, here };
                }
                return next;
            },
            provide: own => [
                EditorView.decorations.from(own, value => value.blocks), EditorView.decorations.from(own, value => value.folds),
                EditorView.atomicRanges.of(view => view.state.field(own).folds)
            ]
        });

        /* ---- The colours of the lines on the screen ---- */

        const lineAdd = Decoration.line({ class: 'cs-diff-add' });
        const lineDel = Decoration.line({ class: 'cs-diff-del' });
        const part = Decoration.mark({ class: 'cs-diff-part' });
        const paint = ViewPlugin.fromClass(class {
            constructor(view) {
                this.read(view);
            }

            update(update) {
                const [was, now] = [update.startState, update.state].map(editorState => editorState.field(field).shown);
                if (was !== now || editorMoved(update)) this.read(update.view);
            }

            read(view) {
                const { shown } = view.state.field(field);
                this.decorations = shown ? runWithInstance(shown.owner, () => this.linesOf(view, shown)) : Decoration.none;
            }

            linesOf(view, shown) {
                const { doc } = view.state;
                const side = view.state.facet(sideOf) === 'a' ? 'a' : 'b';
                const ranges = [];
                let next = 0;
                for (const { from, to } of view.visibleRanges) {
                    const [first, last] = [Math.max(next, doc.lineAt(from).number - 1), doc.lineAt(to).number];
                    for (let at = DIFF.firstFrom(shown.list, first, side); at < shown.list.length && shown.list[at][side + '0'] < last; at += 1) {
                        const change = shown.list[at];
                        const [start, end] = [change[side + '0'], change[side + '1']];
                        if (start === end) continue;
                        for (let line = Math.max(start, first); line < Math.min(end, last); line += 1) ranges.push((side === 'a' || shown.gone ? lineDel : lineAdd).range(doc.line(line + 1).from));
                        const base = doc.line(start + 1).from;
                        diffEmphasis(shown, change)[side].forEach(([left, right]) => {
                            if (base + left < to && base + right > from && base + right <= doc.length) ranges.push(part.range(base + left, base + right));
                        });
                    }
                    next = last;
                }
                return Decoration.set(ranges, true);
            }
        }, { decorations: plugin => plugin.decorations });

        /* ---- Gutters ---- */

        class Cell extends GutterMarker {
            constructor(tone, text, acts, key) {
                super();
                Object.assign(this, { tone, text, acts, key });
                this.elementClass = tone;
            }

            eq(other) {
                return other.tone === this.tone && other.text === this.text && other.acts === this.acts && (!this.acts || other.key === this.key);
            }

            toDOM() {
                return this.acts ? drawDiffActs(this.acts, this.key) : document.createTextNode(this.text);
            }
        }
        const cells = new Map();
        const cell = (tone, text = '') => {
            const name = tone + '/' + text;
            if (cells.size > 60000) cells.clear();
            if (!cells.has(name)) cells.set(name, new Cell(tone, text, null, null));
            return cells.get(name);
        };

        // text(shown, line, side) for a line of the editor, old(shown, change, index) for one that is gone.
        function gutterOf(name, { text = () => '', old = () => '', acts = false, widest }) {
            const read = view => [view.state.field(field), view.state.facet(sideOf)];
            const actsOf = (value, change, tone) => (acts && value.shown.acts ? new Cell(value.here === change.key ? tone + ' is-here' : tone, '', value.shown.acts, change.key) : null);
            return cm.gutter({
                class: 'cs-diff-gutter cs-diff-' + name,
                renderEmptyElements: false,
                lineMarker(view, block) {
                    const [value, side] = read(view);
                    if (!value.shown) return null;
                    const line = view.state.doc.lineAt(block.from).number - 1;
                    const own = side === 'a' ? 'a' : 'b';
                    const change = value.shown.list[DIFF.firstFrom(value.shown.list, line, own)];
                    const changed = !!change && change[own + '0'] <= line && line < change[own + '1'];
                    const tone = own === 'a' || value.shown.gone ? 'is-del' : 'is-add';
                    const first = changed && line === change.b0 && (side === 'b' || change.a0 === change.a1);
                    return (first && actsOf(value, change, tone)) || cell(changed ? tone : '', text(value.shown, line, side, changed));
                },
                widgetMarker(view, widget) {
                    const [value, side] = read(view);
                    if (widget instanceof FoldRow || widget instanceof OldMore) return cell(widget instanceof FoldRow ? 'is-fold' : 'is-fold is-del');
                    if (widget instanceof Gap) {
                        const { change } = widget;
                        return (change && side === 'b' && change.b0 === change.b1 && actsOf(value, change, 'is-gap')) || cell('is-gap');
                    }
                    if (!(widget instanceof OldLine)) return null;
                    return (!widget.index && actsOf(value, widget.change, 'is-del')) || cell('is-del', old(value.shown, widget.change, widget.index));
                },
                lineMarkerChange: update => {
                    const [was, now] = [update.startState.field(field), update.state.field(field)];
                    return was.shown !== now.shown || (acts && was.here !== now.here);
                },
                initialSpacer: widest ? view => cell('', widest(view)) : undefined,
                updateSpacer: widest ? (spacer, update) => (spacer.text === widest(update.view) ? spacer : cell('', widest(update.view))) : undefined
            });
        }

        const nines = lines => '9'.repeat(Math.max(2, String(lines).length));
        const newLines = view => nines(view.state.doc.lines);
        const oldLines = view => nines((view.state.field(field).shown || { a: view.state.doc }).a.lines);
        const gutters = {
            acts: gutterOf('acts', { acts: true }),
            own: gutterOf('numbers', { text: (_shown, line) => String(line + 1), widest: newLines }),
            old: gutterOf('numbers', {
                text: (shown, line, _side, changed) => (changed ? '' : String(DIFF.lineAcross(shown.list, line, 'b') + 1)), old: (_shown, change, index) => String(change.a0 + index + 1), widest: oldLines
            }),
            sign: gutterOf('signs', { text: (shown, _line, side, changed) => (!changed ? '' : side === 'a' || shown.gone ? '\u2212' : '+'), old: () => '\u2212', widest: () => '+' })
        };
        const guttersFor = { a: [gutters.own, gutters.sign], b: [gutters.acts, gutters.own, gutters.sign], ab: [gutters.acts, gutters.old, gutters.own, gutters.sign] };

        return { show, field, sideOf, extensions: side => [sideOf.of(side), field, paint, ...guttersFor[side]] };
    });

    // The comparison an editor shows at this moment.
    function shownDiff(editorState) {
        const parts = diffParts();
        const value = parts && editorState.field(parts.field, false);
        return value ? value.shown : null;
    }

    /* ---- What the rows look like ---- */

    // "42 unchanged lines" with the ways to see them. In two columns the new side says in which part of the file it goes on.
    function drawDiffFold(fold, side, heading) {
        const row = document.createElement('div');
        row.className = 'cs-diff-fold';
        row.dataset.diffFold = fold.id;
        const button = (way, icon, label) => `<button type="button" tabindex="-1" class="cs-diff-fold-more" data-diff-way="${way}" title="${esc(label)}" aria-label="${esc(label)}">${csIcon(icon, 13)}</button>`;
        const count = countedText('codeStudio.diffUnchanged', ['1 unchanged line', '1 unchanged line', '{{count}} unchanged lines'], fold.size);
        const step = formatNumber(DIFF.FOLD_STEP);
        const more = fold.size > DIFF.FOLD_STEP * 2 ? button('up', 'chevron-down', tr('codeStudio.diffMoreAbove', 'Show the first {{count}} of them', { count: step }))
            + button('down', 'chevron-up', tr('codeStudio.diffMoreBelow', 'Show the last {{count}} of them', { count: step })) : '';
        const all = tr('codeStudio.diffShowLines', 'Show these lines');
        const text = side === 'b' && heading ? '' : `<span class="cs-diff-fold-count">${esc(count)}</span>`;
        row.innerHTML = `<div class="cs-diff-fold-room"><span class="cs-diff-fold-ways">${more}</span><button type="button" tabindex="-1" class="cs-diff-fold-all" data-diff-way="all" title="${esc(all)}" aria-label="${esc(count + '. ' + all)}">${text}${heading ? `<code>${esc(heading)}</code>` : ''}</button></div>`;
        return row;
    }

    // The function or the section that the line stands in: the nearest line above it that is not indented.
    function diffHeading(doc, line) {
        for (let at = line; at > Math.max(0, line - DIFF_HEADING_LINES); at -= 1) {
            if (at >= doc.lines) continue;
            const { text } = doc.line(at + 1);
            if (/^[\p{L}_$#@.[]/u.test(text) && !/^(else|end|fi|done|esac)\b/.test(text)) return at === line ? '' : text.slice(0, 200).trim();
        }
        return '';
    }

    function drawDiffMore(change, hidden) {
        const row = document.createElement('div');
        row.className = 'cs-diff-fold is-old';
        row.csKey = change.key;
        const text = countedText('codeStudio.changeMoreLines', ['1 more line', '1 more line', '{{count}} more lines'], hidden);
        row.innerHTML = `<div class="cs-diff-fold-room"><button type="button" tabindex="-1" class="cs-diff-fold-all" data-diff-more title="${esc(tr('codeStudio.diffShowLines', 'Show these lines'))}"><span class="cs-diff-fold-count">${esc(text)}</span></button></div>`;
        return row;
    }

    // One old line with the colours of the code, drawn like those of the peek in the editor.
    function drawDiffOldLine(shown, change, index, view) {
        const { lines, starts, spans } = diffOldText(shown, change);
        const text = lines[index];
        const start = starts[index];
        let low = 0;
        for (let high = spans.length; low < high;) {
            const middle = (low + high) >> 1;
            if (spans[middle].to <= start) low = middle + 1;
            else high = middle;
        }
        const own = [];
        for (let at = low; at < spans.length && spans[at].from < start + text.length; at += 1) own.push(spans[at]);
        const from = start - starts[0];
        const parts = diffEmphasis(shown, change).a.filter(part => part[0] < from + text.length && part[1] > from)
            .map(part => [Math.max(0, part[0] - from), Math.min(text.length, part[1] - from)]);
        const row = drawPeekLine({ text, spans: own, start, parts, indent: shown.wrap ? wrapIndentColumns(text, view.state.tabSize) : 0 });
        row.classList.add('cs-diff-old');
        row.csLine = change.a0 + index;
        if (shown.found) markDiffFound(row.lastChild, shown.a.line(row.csLine + 1), shown.found);
        return row;
    }

    // The matches of the find bar in an old line, which is no text of an editor.
    function markDiffFound(code, line, { matches, current }) {
        for (let at = findFirstFrom(matches, line.from); at < matches.length && matches[at].from < line.to; at += 1) {
            const { from, to } = matches[at];
            const name = 'cs-find-match' + (current && current.from === from && current.to === to ? ' cs-find-current' : '');
            let place = line.from;
            const texts = [];
            for (let walk = document.createTreeWalker(code, NodeFilter.SHOW_TEXT), node = walk.nextNode(); node; node = walk.nextNode()) texts.push(node);
            texts.forEach(node => {
                const [start, end] = [Math.max(0, from - place), Math.min(node.length, to - place)];
                place += node.length;
                if (start >= end) return;
                const mark = document.createElement('span');
                mark.className = name;
                const range = document.createRange();
                range.setStart(node, start);
                range.setEnd(node, end);
                range.surroundContents(mark);
            });
        }
    }

    const diffOldTexts = new WeakMap();

    // The old lines of a change with the places of their colours. Some lines in front are read along: a comment that began there
    // is one here too.
    function diffOldText(shown, change) {
        const known = diffOldTexts.get(change.key);
        if (known && known.a === shown.a && known.language === shown.language) return known;
        const first = Math.max(0, change.a0 - DIFF_OLD_CONTEXT);
        const above = docLines(shown.a, first, change.a0);
        const lines = docLines(shown.a, change.a0, change.a1);
        const starts = [above.reduce((sum, line) => sum + line.length + 1, 0)];
        lines.forEach(line => starts.push(starts[starts.length - 1] + line.length + 1));
        const text = { a: shown.a, language: shown.language, lines, starts, spans: highlightText(state.cmModule, [...above, ...lines].join('\n'), shown.language) };
        diffOldTexts.set(change.key, text);
        return text;
    }

    const diffEmphasised = new WeakMap();
    const NO_PARTS = { a: [], b: [] };

    // The words that differ inside of the lines of a change: places counted from the start of its first line, on both sides.
    function diffEmphasis(shown, change) {
        if (change.a0 === change.a1 || change.b0 === change.b1 || change.rough) return NO_PARTS;
        const known = diffEmphasised.get(change.key);
        if (known) return known;
        const [before, after] = [docLines(shown.a, change.a0, change.a1).join('\n'), docLines(shown.b, change.b0, change.b1).join('\n')];
        const [a, b] = peekEmphasis(before, after);
        // Where white space does not count it does not shine either.
        const seen = (text, parts) => (shown.blank ? parts.filter(([from, to]) => text.slice(from, to).trim()) : parts);
        const parts = { a: seen(before, a), b: seen(after, b) };
        diffEmphasised.set(change.key, parts);
        return parts;
    }

    function drawDiffActs(acts, key) {
        const box = document.createElement('span');
        box.className = 'cs-diff-act-room';
        box.csKey = key;
        box.innerHTML = acts.map(({ id, icon, title, reason }) => `<button type="button" tabindex="-1" data-diff-act="${id}" title="${esc(title)}"${reason ? ' aria-disabled="true"' : ''}>${csIcon(icon, 14)}</button>`).join('')
            + `<button type="button" tabindex="-1" data-diff-act="menu" title="${esc(tr('codeStudio.changeMenu', 'This change'))}">${csIcon('more', 14)}</button>`;
        return box;
    }

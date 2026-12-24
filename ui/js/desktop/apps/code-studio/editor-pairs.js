    // What belongs together: brackets inside each other take turns with three colours, and with the caret in the name of a JSX
    // tag its partner is marked like the partner of a bracket. (CodeMirror does that for HTML and XML itself.)
    //
    // The first level keeps the colour of all punctuation, so most brackets need no element of their own. The syntax tree
    // says what is a bracket and where it ends: one that is still open does not turn the rest of the file.

    const BRACKET_COLORS = 3;
    const BRACKET_FIRST_CHILDREN = 8; // of a node that begins above the view; its bracket stands at the front
    const BRACKET_KEYS = /[()[\]{}"'`/*#<>]/; // can change what is a bracket

    const bracketColorParts = onceForEditor(cm => {
        const opens = new Set(['(', '[', '{']);
        const closes = new Set([')', ']', '}']);
        const marks = Array.from({ length: BRACKET_COLORS }, (_, level) => (level ? cm.Decoration.mark({ class: 'cs-bracket-' + level }) : null));

        // How many brackets of a node are open at a place.
        function openBefore(node, place) {
            let open = 0;
            let child = node.firstChild;
            for (let index = 0; child && child.from < place && index < BRACKET_FIRST_CHILDREN; index += 1) {
                if (opens.has(child.name)) open += 1;
                else if (closes.has(child.name)) open = Math.max(0, open - 1);
                child = child.nextSibling;
            }
            return open;
        }

        // [{ from, to, level }] of all brackets between two places, in their order.
        function bracketsIn(editorState, from, to) {
            const found = [];
            const levels = []; // around the node we are in
            let level = 0;
            const add = node => { if (node.from >= from && node.to > node.from) found.push({ from: node.from, to: node.to, level }); };
            cm.syntaxTree(editorState).iterate({
                from, to,
                enter(node) {
                    if (opens.has(node.name)) {
                        add(node);
                        level += 1;
                        return false;
                    }
                    if (closes.has(node.name)) {
                        level = Math.max(0, level - 1);
                        add(node);
                        return false;
                    }
                    levels.push(level);
                    if (node.from < from) level += openBefore(node.node, from);
                    return true;
                },
                leave() { level = levels.pop(); }
            });
            return found;
        }

        function colored(view) {
            const builder = new cm.RangeSetBuilder();
            let end = -1;
            for (const { from, to } of view.visibleRanges) {
                for (const bracket of bracketsIn(view.state, from, to)) {
                    const mark = marks[bracket.level % BRACKET_COLORS];
                    if (mark && bracket.from >= end) builder.add(bracket.from, bracket.to, mark);
                    end = Math.max(end, bracket.to);
                }
            }
            return builder.finish();
        }

        function bracketsTouched({ changes, startState }) {
            let touched = false;
            changes.iterChanges((from, to, _newFrom, _newTo, inserted) => {
                touched = touched || to - from > 1000 || inserted.length > 1000 || BRACKET_KEYS.test(inserted.sliceString(0)) || (to > from && BRACKET_KEYS.test(startState.doc.sliceString(from, to)));
            }, true);
            return touched;
        }

        const plugin = cm.ViewPlugin.fromClass(class {
            constructor(view) {
                this.decorations = isHugeText(view.state.doc) ? cm.Decoration.none : colored(view);
            }

            update(update) {
                const { view, docChanged } = update;
                if (isHugeText(view.state.doc)) this.decorations = cm.Decoration.none;
                else if (update.viewportChanged || (docChanged ? bracketsTouched(update) : cm.syntaxTree(update.startState) !== cm.syntaxTree(view.state))) this.decorations = colored(view);
                else if (docChanged) this.decorations = this.decorations.map(update.changes);
            }
        }, { decorations: own => own.decorations });
        // The colours of the syntax come first otherwise, and theirs would be the inner element.
        return { bracketsIn, extension: cm.Prec.highest(plugin) };
    });

    registerSwitchedExtension('bracket-colors', 'bracketColors', { create: (_tab, cm) => bracketColorParts(cm).extension });

    // The spans of a line, see highlightLines(), with its brackets in the colours they have in the editor.
    function withBracketColors(cm, editorState, spans, from, to) {
        if (!editorSettings().bracketColors) return spans;
        const colored = bracketColorParts(cm).bracketsIn(editorState, from, to).filter(({ level }) => level % BRACKET_COLORS);
        if (!colored.length) return spans;
        const rest = spans.flatMap(span => {
            const parts = [];
            let at = span.from;
            for (const bracket of colored) {
                if (bracket.from < span.from || bracket.to > span.to) continue;
                if (bracket.from > at) parts.push({ ...span, from: at, to: bracket.from });
                at = bracket.to;
            }
            return at < span.to ? [...parts, { ...span, from: at }] : parts;
        });
        const brackets = colored.map(({ from: start, to: end, level }) => ({ from: start, to: end, role: 'punct cs-bracket-' + level % BRACKET_COLORS }));
        return [...rest, ...brackets].sort((a, b) => a.from - b.from);
    }

    /* ---- The tags of JSX ---- */

    const JSX_LANGUAGES = new Set(['jsx', 'tsx', 'javascript']);

    const tagPairParts = onceForEditor(cm => {
        const matching = cm.Decoration.mark({ class: 'cm-matchingBracket' });
        const alone = cm.Decoration.mark({ class: 'cm-nonmatchingBracket' });

        // The tag whose name or brackets are at the caret. Its attributes are something else.
        function tagAt(tree, place, side) {
            let node = tree.resolveInner(place, side);
            for (let steps = 0; node && /^JSX/.test(node.name) && steps < 6; steps += 1) {
                if (/^JSX(?:Open|Close|SelfClosing|Fragment)Tag$/.test(node.name)) return node;
                if (/^JSX(?:Attribute|Escape|Text|Element)/.test(node.name)) return null;
                node = node.parent;
            }
            return null;
        }

        // The name, or the whole tag for <> and </>.
        function rangeOf(tag) {
            const name = tag.firstChild && tag.firstChild.nextSibling;
            return name && !/Tag$/.test(name.name) ? name : tag;
        }

        function marked(editorState) {
            const { head, empty } = editorState.selection.main;
            if (!empty) return cm.Decoration.none;
            const tree = cm.syntaxTree(editorState);
            const tag = tagAt(tree, head, -1) || tagAt(tree, head, 1);
            const element = tag && tag.name !== 'JSXSelfClosingTag' && tag.parent;
            if (!element || element.name !== 'JSXElement') return cm.Decoration.none;
            const { firstChild, lastChild } = element;
            if (lastChild.name !== 'JSXCloseTag' || firstChild.name === 'JSXCloseTag') return cm.Decoration.set(alone.range(rangeOf(tag).from, rangeOf(tag).to));
            return cm.Decoration.set([firstChild, lastChild].map(rangeOf).map(({ from, to }) => matching.range(from, to)));
        }

        const plugin = cm.ViewPlugin.fromClass(class {
            constructor(view) { this.decorations = marked(view.state); }

            update(update) {
                if (update.docChanged || update.selectionSet || cm.syntaxTree(update.startState) !== cm.syntaxTree(update.state)) this.decorations = marked(update.state);
            }
        }, { decorations: own => own.decorations });

        // CodeMirror looks for the partner of the ">" of a JSX tag and does not find it. The signs of tags are ours.
        const brackets = cm.bracketMatching({
            renderMatch({ start, end, matched }, editorState) {
                if (/^JSX/.test(cm.syntaxTree(editorState).resolveInner(start.from, 1).name)) return [];
                const mark = matched ? matching : alone;
                return [start, end].filter(Boolean).sort((a, b) => a.from - b.from).map(({ from, to }) => mark.range(from, to));
            }
        });
        return [plugin, brackets];
    });

    registerEditorExtension('tag-pairs', { create: (tab, cm) => (JSX_LANGUAGES.has(tab.language) ? tagPairParts(cm) : []) });

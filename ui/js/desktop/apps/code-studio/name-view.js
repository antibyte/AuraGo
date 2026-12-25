    // Names on the page: files, folders, branches, tags, people, runs and the like. They come from a project or a server, so a name
    // can hold signs that nobody sees, or be written from right to left. It shows a point for each such sign (hidden-signs.js), and
    // it never moves the words around it.
    //
    // Most places have nothing to do. tr() treats every value of a sentence as a name, setText() draws the points, setAttribute()
    // does both for titles and labels, and so do menus, dialogs, notices and empty pages. What is left:
    //   signHTML(name)                   for markup, in the place of esc(); nameNodes(name): the same as nodes
    //   signName(name)                   for a place that takes only text: element.title, a title="" in markup
    //   signNames(names)                 several of them with commas between
    //   markedHTML(text, marks)          with some of its letters marked, [[from, to]]. Its element keeps the name to itself
    //   fileNameHTML(name, options)      the same for a row of any width: a long one loses its middle, its end tells the files
    //                                    apart. { marks, tail: letters that stay, most: so many are never cut }
    //   drawFileName(element, name)      the same for an element that is drawn again and again
    // Where a name is data (a request, a field, the clipboard, data-*) it stays as it is: esc(), or tr(..., { exact: true }).

    function signName(name) { return HIDDEN_SIGNS.named(name); }

    function signNames(names) { return names.map(signName).join(', '); }

    function nameNodes(name) {
        return HIDDEN_SIGNS.pieces(name).flatMap(({ text, way }) => {
            if (!way) return signNodes(text);
            const place = Object.assign(document.createElement('bdi'), { dir: way });
            place.append(...signNodes(text));
            return [place];
        });
    }

    function markupOf(nodes) {
        const box = document.createElement('div');
        box.append(...nodes);
        return box.innerHTML;
    }

    const textOf = value => (value === undefined || value === null ? '' : String(value));

    function signHTML(name) {
        const text = textOf(name);
        return HIDDEN_SIGNS.ordinary(text) ? esc(text) : markupOf(nameNodes(text));
    }

    function markedHTML(value, marks) {
        const text = textOf(value);
        const plain = HIDDEN_SIGNS.ordinary(text);
        const piece = (from, to) => (plain ? esc(text.slice(from, to)) : markupOf(signNodes(text.slice(from, to))));
        let at = 0;
        const html = (marks || []).map(([from, to]) => {
            const part = `${piece(at, from)}<mark>${piece(from, to)}</mark>`;
            at = to;
            return part;
        });
        return html.join('') + piece(at, text.length);
    }

    function fileNameHTML(name, { marks = [], tail = 12, most = tail + 10 } = {}) {
        const text = textOf(name);
        const letters = Array.from(text);
        if (letters.length <= most) return markedHTML(text, marks);
        // The dots stand where such a name ends, on the left, and its type stays behind it.
        const leftwards = HIDDEN_SIGNS.leftwards(text);
        const kept = leftwards ? (/\.\w{1,12}$/.exec(text) || [''])[0] : letters.slice(-tail).join('');
        const at = text.length - kept.length;
        const part = (from, to) => markedHTML(text.slice(from, to), marks.map(([start, end]) => [Math.max(start, from) - from, Math.min(end, to) - from]).filter(([start, end]) => start < end));
        return `<span class="cs-cut-name"><span${leftwards ? ' dir="auto"' : ''}>${part(0, at)}</span><span>${part(at, text.length)}</span></span>`;
    }

    function drawFileName(element, name) {
        if (element.csName === name) return;
        element.csName = name;
        element.innerHTML = fileNameHTML(name);
    }

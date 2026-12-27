// The reply box inside a conversation: the quoted original waits behind a "..." pill, and the caret
// never disappears under the box's bottom bar. Only the look is folded; the document that is saved and
// sent stays whole. A quote somebody has changed, or answered in between, is shown as it is.
(function () {
    'use strict';

    // As many nodes as the stylesheet has rules for.
    const LIMIT = 8;
    const MEMORY = 'aurago.mailer.quotes';

    const isBlank = node => node.type.name === 'paragraph' && !node.textContent.trim();
    const isHeader = node => node.type.name === 'paragraph' && node.textContent.startsWith('-----');

    function hash(text) {
        let value = 2166136261;
        for (const char of text.replace(/\s+/g, '')) value = Math.imul(value ^ char.codePointAt(0), 16777619);
        return (value >>> 0).toString(36);
    }

    // Which quote a draft started with, so that a changed one is recognised when the draft comes back.
    // Only two checksums are kept, never a word of the mail.
    function pristine(draft, quote) {
        const key = hash(draft.in_reply_to || 'fwd:' + (draft.subject || ''));
        const now = hash(quote.textContent);
        try {
            const known = JSON.parse(window.localStorage.getItem(MEMORY) || '{}');
            if (draft.id) return !known[key] || known[key] === now;
            delete known[key];
            known[key] = now;
            for (const old of Object.keys(known).slice(0, -60)) delete known[old];
            window.localStorage.setItem(MEMORY, JSON.stringify(known));
        } catch (_) { /* without storage every whole quote is folded */ }
        return true;
    }

    // Where the folded end of the document begins, or -1: exactly one quote, nothing written after it.
    function findTail(doc) {
        const nodes = [];
        doc.forEach(node => nodes.push(node));
        const quotes = nodes.filter(node => node.type.name === 'blockquote');
        if (quotes.length !== 1) return -1;
        let start = nodes.indexOf(quotes[0]);
        if (!nodes.slice(start + 1).every(isBlank)) return -1;
        while (start > 1 && isBlank(nodes[start - 1])) start--;
        if (start > 1 && isHeader(nodes[start - 1])) {
            start--;
            while (start > 1 && isBlank(nodes[start - 1])) start--;
        }
        // The first line stays: it is where the answer is written.
        return Math.max(1, start);
    }

    function mount(inst, label) {
        const view = inst.editorView;
        const body = inst.host.querySelector('[data-compose-body]');
        const root = inst.host.querySelector('[data-compose-root]');
        const pill = document.createElement('button');
        let folded = null, opened = false;
        pill.type = 'button';
        pill.className = 'vd-mailer-quote-pill';
        pill.setAttribute('data-quote-show', '');
        pill.setAttribute('aria-expanded', 'false');
        pill.setAttribute('aria-label', label);
        pill.title = label;
        pill.textContent = '•••';
        pill.hidden = true;
        body.append(pill);

        const tail = start => {
            const nodes = [];
            view.state.doc.forEach(node => nodes.push(node));
            return nodes.slice(start);
        };
        const position = start => {
            let at = 0;
            for (let index = 0; index < start; index++) at += view.state.doc.child(index).nodeSize;
            return at;
        };

        function show(nodes) {
            folded = nodes;
            if (nodes) body.setAttribute('data-quote-fold', String(nodes.length));
            else body.removeAttribute('data-quote-fold');
            pill.hidden = !nodes;
        }

        // After loading, and after anything that rewrites the whole text.
        function fold() {
            show(null);
            if (opened || inst.disposed) return;
            const start = findTail(view.state.doc);
            if (start < 0) return;
            const nodes = tail(start);
            const quote = nodes.find(node => node.type.name === 'blockquote');
            if (!quote || nodes.length > LIMIT || !pristine(inst.draft, quote)) return;
            show(nodes);
        }

        function unfold() {
            opened = true;
            show(null);
        }

        // After every step of the editor: the caret stays out of what is folded, and anything that
        // touches the folded part brings it into sight.
        function watch() {
            if (!folded || inst.silent) return;
            const doc = view.state.doc, start = doc.childCount - folded.length;
            if (start < 1 || folded.some((node, index) => doc.child(start + index) !== node)) { unfold(); return; }
            const selection = view.state.selection, edge = position(start);
            if (selection.to <= edge) return;
            if (!selection.empty) { unfold(); return; }
            const Text = inst.editorLib.TextSelection;
            view.dispatch(view.state.tr.setSelection(Text.create(doc, Math.max(1, edge - 1))));
        }

        pill.addEventListener('click', () => {
            unfold();
            view.focus();
        });
        // Tab leads from the text to the pill (in a list it indents). Delete at the end of the last own
        // line would pull the hidden quote up into it: show it first.
        view.dom.addEventListener('keydown', event => {
            if (!folded) return;
            if (event.key === 'Tab' && !event.shiftKey && !document.getSelection()?.anchorNode?.parentElement?.closest('li')) {
                event.preventDefault();
                event.stopPropagation();
                pill.focus();
                return;
            }
            if (event.key !== 'Delete') return;
            const selection = view.state.selection, edge = position(view.state.doc.childCount - folded.length);
            if (selection.empty && selection.to >= edge - 1) { event.preventDefault(); event.stopPropagation(); unfold(); }
        }, true);

        // The bottom bar lies over the reader while the box is longer than the view: it sits at the very
        // edge (the reader's padding does not count), and the caret is scrolled above it.
        const bottom = root.querySelector('.vd-mailer-compose-bottom');
        const scroller = root.closest('[data-reader-content]');
        const clear = () => {
            const padding = scroller ? parseFloat(window.getComputedStyle(scroller).paddingBottom) || 0 : 0;
            bottom.style.bottom = `${-padding}px`;
            const space = { top: 16, right: 0, bottom: bottom.offsetHeight + 16, left: 0 };
            view.setProps({ scrollMargin: space, scrollThreshold: space });
        };
        if (window.ResizeObserver) {
            const observer = new ResizeObserver(() => { if (!inst.disposed && bottom.isConnected) clear(); });
            inst.inlineObserver?.disconnect();
            inst.inlineObserver = observer;
            observer.observe(bottom);
            if (scroller) observer.observe(scroller);
        }
        clear();

        return { fold, watch, hidden: () => folded?.length || 0 };
    }

    window.MailerComposeInline = { mount };
})();

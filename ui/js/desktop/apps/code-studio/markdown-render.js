    // Markdown on the page. A file can hold anything, so its HTML goes through one gate before anything of it is shown:
    //
    //   1. markdown-it writes HTML. Code, pictures and everything that is built here are only places in it, marked with a
    //      word nobody who wrote the file can know.
    //   2. DOMPurify reads it in a document that loads and runs nothing, and keeps the few elements and attributes below: no
    //      script, style, frame, form, svg, class or event, and no attribute that loads anything except the src of an <img>.
    //   3. Still in that document every <img> becomes a place too, and every link loses its address: where it leads is
    //      decided by linkTarget() of markdown-model.js, and a click is handled here.
    //   4. Only then it comes into the page, and the places are filled: code as text, pictures of the project from the server,
    //      pictures from the Internet after a click.
    //
    // renderMarkdownUnit(page, blocks) returns { element, marks } of a unit; marks are the elements with a line of their own. page has path, references, places (a Map from an element
    // to { block, line }), links and anchors (the same for links and names), and what markdown-pictures.js needs.

    const MARKDOWN_TAGS = ['a', 'abbr', 'b', 'bdi', 'bdo', 'blockquote', 'br', 'caption', 'center', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em',
        'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'mark', 'ol', 'p', 'pre', 'q', 'rp', 'rt', 'ruby', 's', 'samp', 'section', 'small', 'span',
        'strike', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'tt', 'u', 'ul', 'var', 'wbr'];
    const MARKDOWN_ATTRIBUTES = ['align', 'alt', 'colspan', 'dir', 'height', 'href', 'id', 'lang', 'name', 'open', 'rowspan', 'src', 'start', 'title', 'width'];
    const MARKDOWN_COLOUR_LIMIT = 60000;

    let markdownReader = null;

    function markdownParts() {
        if (markdownReader || typeof window.markdownit !== 'function' || !window.DOMPurify) return markdownReader;
        // An own instance: the hooks other apps of the desktop add to theirs do not count here.
        const gate = window.DOMPurify(window);
        const words = crypto.getRandomValues(new Uint32Array(4));
        markdownReader = { reader: window.CodeStudioMarkdownModel.createMarkdown(window.markdownit), gate, mark: 'cs' + Array.from(words, word => word.toString(36)).join('') };
        return markdownReader;
    }

    // Markup of the file as elements that belong to no page yet: nothing in them can load or run.
    function cleanMarkdown(html) {
        return markdownParts().gate.sanitize(html, {
            ALLOWED_TAGS: MARKDOWN_TAGS, ALLOWED_ATTR: MARKDOWN_ATTRIBUTES, ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false,
            // The addresses are judged by linkTarget() and pictureTarget(); none of them reaches the page as it stands here.
            ALLOWED_URI_REGEXP: /^[^]*$/, KEEP_CONTENT: true, FORBID_CONTENTS: ['script', 'style', 'template', 'noscript', 'iframe', 'object', 'svg', 'math', 'textarea', 'title', 'select', 'xmp', 'noembed', 'noframes'],
            RETURN_DOM_FRAGMENT: true, SANITIZE_DOM: true
        });
    }

    function renderMarkdownUnit(page, blocks) {
        const { reader, mark } = markdownParts();
        const slots = [];
        const fragment = cleanMarkdown(reader.render(blocks, slots, mark, page.references));
        const elements = Array.from(fragment.querySelectorAll('*'));
        const filled = new Map();
        for (const element of elements) {
            const title = element.getAttribute('title');
            if (!title || !title.startsWith(mark + ' ')) continue;
            element.removeAttribute('title');
            const slot = slots[Number(title.slice(mark.length + 1))];
            if (slot) filled.set(element, slot);
        }
        for (const element of elements) {
            const name = element.localName;
            if (name === 'img') {
                const holder = element.ownerDocument.createElement('span');
                filled.set(holder, { kind: 'picture', src: element.getAttribute('src') || '', alt: element.getAttribute('alt') || '', title: element.getAttribute('title') || '',
                    width: element.getAttribute('width') || '', height: element.getAttribute('height') || '', align: element.getAttribute('align') || '' });
                element.replaceWith(holder);
            }
            if (name === 'a') filled.set(element, { kind: 'link', href: element.getAttribute('href') });
            // Names inside of the page are kept beside it: an id of the file must not meet one of the desktop.
            const anchor = element.getAttribute('id') || (name === 'a' && element.getAttribute('name')) || '';
            if (anchor) page.anchors.set(element, anchor);
            ['id', 'name', 'src', 'href', ...(['table', 'td', 'th', 'col'].includes(name) ? [] : ['width', 'height'])].forEach(attribute => element.removeAttribute(attribute));
        }
        const unit = document.createElement('div');
        unit.className = 'cs-markdown-unit';
        unit.append(fragment); // From here on it belongs to the page of the desktop.
        filled.forEach((slot, element) => fillMarkdownPlace(page, element, slot));
        unit.querySelectorAll('table').forEach(table => {
            const frame = document.createElement('div');
            frame.className = 'cs-markdown-table';
            table.replaceWith(frame);
            frame.append(table);
        });
        return { element: unit, marks: Array.from(unit.querySelectorAll('*')).filter(element => page.places.has(element)) };
    }

    function fillMarkdownPlace(page, element, slot) {
        if (slot.block) page.places.set(element, { block: slot.block, line: slot.line - slot.block.tokens[0].map[0] });
        switch (slot.kind) {
            case 'code': fillMarkdownCode(page, element, slot); break;
            case 'picture': fillMarkdownPicture(page, element, slot); break;
            case 'link': fillMarkdownLink(page, element, slot.href); break;
            case 'task': fillMarkdownTask(page, element, slot); break;
            case 'note': fillMarkdownNote(element, slot.note); break;
            default:
        }
    }

    function fillMarkdownCode(page, pre, slot) {
        const { block } = slot;
        const info = AURA_MODEL.codeInfo(slot.info);
        const source = slot.content.replace(/\n$/, '');
        const box = document.createElement('div');
        box.className = 'cs-markdown-code' + (block.start === 0 && block.tokens[0].markup === '---' ? ' is-front' : '');
        pre.replaceWith(box);
        const code = document.createElement('code');
        pre.className = 'cs-scroll';
        pre.tabIndex = 0;
        pre.setAttribute('aria-label', tr('codeStudio.auraCode', 'Code'));
        pre.replaceChildren(code);
        const copy = studioButton('cs-iconbtn is-small', () => copyTextToClipboard(source));
        copy.title = tr('desktop.copy');
        copy.setAttribute('aria-label', tr('desktop.copy'));
        copy.innerHTML = csIcon('copy', 14);
        box.append(pre, copy);
        if (info.word === 'diff' || info.word === 'patch') colourAuraDiff(code, source);
        else if (source.length <= MARKDOWN_COLOUR_LIMIT) colourAuraCode(code, source, languageForPath(info.name));
        else code.textContent = source;
    }

    function fillMarkdownTask(page, item, { done }) {
        item.classList.add('is-task');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = done;
        box.dataset.markdownTask = '';
        const name = item.textContent.trim().split('\n')[0].slice(0, 120);
        box.setAttribute('aria-label', name || tr('codeStudio.markdownTask', 'Task'));
        // In front of the words, inside of a paragraph when there is one.
        const start = Array.from(item.childNodes).find(node => node.nodeType === Node.ELEMENT_NODE || node.textContent.trim());
        const tick = document.createElement('label'); // A finger hits this, see the style sheet.
        tick.className = 'cs-markdown-tick';
        tick.append(box);
        (start && start.localName === 'p' ? start : item).prepend(tick);
    }

    const MARKDOWN_NOTES = {
        note: ['info', () => tr('codeStudio.markdownNote', 'Note')], tip: ['check', () => tr('codeStudio.markdownTip', 'Tip')], important: ['info', () => tr('codeStudio.markdownImportant', 'Important')],
        warning: ['warning', () => tr('codeStudio.markdownWarning', 'Warning')], caution: ['error', () => tr('codeStudio.markdownCaution', 'Caution')]
    };

    function fillMarkdownNote(quote, name) {
        const [icon, label] = MARKDOWN_NOTES[name];
        const head = document.createElement('p');
        head.className = 'cs-markdown-note-head';
        head.innerHTML = `${csIcon(icon, 14)}<span>${esc(label())}</span>`;
        quote.classList.add('cs-markdown-note');
        quote.dataset.note = name;
        quote.prepend(head);
        if (quote.children[1] && !quote.children[1].textContent.trim() && !quote.children[1].firstElementChild) quote.children[1].remove();
    }

    // A link never has an address of its own that a middle click or a drag could follow unseen, except one to the Internet.
    function fillMarkdownLink(page, link, href) {
        if (href === null) return; // <a name="..."> is only a place.
        const target = window.CodeStudioMarkdownModel.linkTarget(href, parentPath(page.path()), WORKSPACE_ROOT);
        if (!target) {
            link.classList.add('is-dead');
            link.title = tr('codeStudio.markdownDeadLink', 'This link leads nowhere: {{address}}', { address: String(href).slice(0, 200) });
            return;
        }
        page.links.set(link, target);
        if (target.kind === 'web' || target.kind === 'mail') {
            link.href = target.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            if (!link.title) link.title = target.url;
            return;
        }
        link.setAttribute('role', 'link');
        link.tabIndex = 0;
        if (!link.title) link.title = target.kind === 'anchor' ? '#' + target.anchor : codeStudioDesktopPath(target.path) + (target.line ? ':' + target.line : '');
    }

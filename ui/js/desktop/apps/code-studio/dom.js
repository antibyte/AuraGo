    // Small helpers for the parts of the frame that are drawn again and again: deck, rail, dock heads, status bar.

    /* ---- Keyed children: elements survive a render, and with them focus, hover and open menus ---- */

    // Brings the children of host in line with items ({ key }). create(item) builds an element once, update(element, item)
    // writes what may change.
    function syncChildren(host, items, create, update) {
        const known = new Map(Array.from(host.children, element => [element.dataset.key, element]));
        items.forEach((item, index) => {
            let element = known.get(item.key);
            if (!element) {
                element = create(item);
                element.dataset.key = item.key;
            }
            known.delete(item.key);
            update(element, item);
            if (host.children[index] !== element) host.insertBefore(element, host.children[index] || null);
        });
        known.forEach(element => element.remove());
    }

    // Only one row of a list, or one button of a bar, is reached with Tab.
    function setTabStop(element, on) {
        const place = on ? 0 : -1;
        if (element.tabIndex !== place || !element.hasAttribute('tabindex')) element.tabIndex = place;
    }

    const SAID_ATTRIBUTES = new Set(['title', 'aria-label', 'aria-description']);

    function setAttribute(element, name, value) {
        if (value === null || value === undefined || value === false) {
            if (element.hasAttribute(name)) element.removeAttribute(name);
        } else {
            const text = SAID_ATTRIBUTES.has(name) ? signName(value) : String(value);
            if (element.getAttribute(name) !== text) element.setAttribute(name, text);
        }
    }

    // What a text says is what the user sees: a sign that nobody sees in a name gets its point here, see hidden-signs-view.js.
    function setText(element, text) {
        if (HIDDEN_SIGNS.ordinary(text) || !HIDDEN_SIGNS.has(text, { pairs: true })) {
            if (element.csSigned) element.csSigned = '';
            writeText(element, text);
        } else if (element.nodeType === Node.TEXT_NODE) {
            writeText(element, signName(text));
        } else if (element.csSigned !== text) {
            element.csSigned = text;
            element.replaceChildren(...nameNodes(text));
        }
    }

    // For code, for a copy of what is being typed, and for all else that has to stand there sign for sign.
    function writeText(element, text) {
        if (element.textContent === text) return;
        // Changing the text that is there costs a third of what a new text node does.
        const { firstChild } = element;
        if (firstChild && firstChild === element.lastChild && firstChild.nodeType === Node.TEXT_NODE) firstChild.nodeValue = text;
        else element.textContent = text;
    }

    function setIcon(element, name, size) {
        const drawn = `${name}/${size}`;
        if (element.dataset.icon === drawn) return;
        element.dataset.icon = drawn;
        element.innerHTML = name ? csIcon(name, size) : '';
    }

    // What stands where nothing is, or where something failed: a sign, what it is, and the way out. All views use this one.
    // hint and title are plain text, actions is HTML; role is 'alert' when the user has to see it.
    function emptyPage(icon, title, hint, { actions = '', role = '' } = {}) {
        return `<div class="cs-empty"${role ? ` role="${role}"` : ''}>${emptyPageParts(icon, title, hint, actions)}</div>`;
    }

    // The same for a view that keeps its own .cs-empty element.
    function emptyPageParts(icon, title, hint, actions = '') {
        const line = (name, text) => (text ? `<div class="cs-empty-${name}">${signHTML(text)}</div>` : '');
        return `${csIcon(icon, 28)}${line('title', title)}${line('hint', hint)}${actions ? `<div class="cs-empty-actions">${actions}</div>` : ''}`;
    }

    function studioButton(className, onClick) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = className;
        if (onClick) button.addEventListener('click', bind(onClick));
        return button;
    }

    // A text field as high as its text, up to a limit. Returns what fits it after the text has changed; another width, for
    // instance of a dock that opens, breaks the lines anew by itself.
    function growingField(box, limit) {
        let width = 0;
        const grow = () => {
            if (!box.offsetParent) return; // hidden: it is fitted when it shows again
            width = box.clientWidth;
            box.style.height = 'auto';
            box.style.height = Math.min(limit, box.scrollHeight) + 'px';
        };
        const observer = new ResizeObserver(() => {
            if (box.clientWidth !== width) requestAnimationFrame(grow);
        });
        observer.observe(box);
        registerDisposer(() => observer.disconnect());
        return grow;
    }

    /* ---- Keyboard in a group of buttons ---- */

    // One tab stop for a group of buttons, the arrow keys walk inside.
    function keepOneTabStop(host, selector, preferred) {
        const buttons = Array.from(host.querySelectorAll(selector)).filter(button => !button.hidden);
        const stop = buttons.find(button => button === document.activeElement) || buttons.find(button => button.matches(preferred)) || buttons[0];
        buttons.forEach(button => { button.tabIndex = button === stop ? 0 : -1; });
    }

    function moveInToolbar(event, host, selector, activate) {
        const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
        const buttons = Array.from(host.querySelectorAll(selector)).filter(button => !button.hidden && !button.disabled);
        const at = buttons.indexOf(document.activeElement);
        if (at < 0 || (!step && event.key !== 'Home' && event.key !== 'End')) return;
        event.preventDefault();
        const target = event.key === 'Home' ? buttons[0] : event.key === 'End' ? buttons[buttons.length - 1] : buttons[(at + step + buttons.length) % buttons.length];
        buttons.forEach(button => { button.tabIndex = button === target ? 0 : -1; });
        target.focus();
        if (activate) target.click();
    }

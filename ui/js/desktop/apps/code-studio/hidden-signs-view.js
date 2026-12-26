    // Signs that nobody sees, on the page: a point in the place of each, and the point says what it is. The rule for what they are
    // is in hidden-signs.js. For every text of a model, a project or a server that is shown for what it says.
    //
    // Names are in name-view.js, and so is what sentences, titles and markup do with them. Other texts:
    //   setSignText(element, text)       setText() for code and for what a model wrote, where every sign is shown
    //   signNodes(text)                  the same as nodes, to be put into something
    //   signCode(text)                   the same for a place that takes only text: the points without their names, as long as before
    //   signText(text)                   the same for a text of the page
    //   commandHTML(text)                a command that waits for a yes: every sign with its number, and lines that end between words
    //   askAboutSigns(anchor, text, options)   before such a text is taken: with them, without them, or not at all

    const HIDDEN_SIGNS = window.CodeStudioHiddenSigns;
    const SIGN_POINTS = 500;

    function signText(text) { return HIDDEN_SIGNS.mark(text, { lines: true, pairs: true }).text; }

    function signCode(text) { return HIDDEN_SIGNS.mark(text, { lines: true }).text; }

    // Every word of a command stays together where a line ends: a browser would cut "--quiet" and "-r" behind their hyphens.
    // A very long command is one text, because that many words take their time.
    const WORDS_UP_TO = 4000;

    function commandHTML(text) {
        const command = String(text || '');
        const words = part => (command.length > WORDS_UP_TO ? esc(part) : part.split(/(\s+)/).map((word, index) => (index % 2 || !word ? word : `<span class="cs-word">${esc(word)}</span>`)).join(''));
        return HIDDEN_SIGNS.parts(command).map(part => (part.sign ? `<mark>${esc(part.sign)}</mark>` : words(part.text))).join('');
    }

    function setSignText(element, text) {
        const words = text === undefined || text === null ? '' : String(text);
        if (!HIDDEN_SIGNS.has(words)) {
            element.csSigned = '';
            writeText(element, words);
        } else if (element.csSigned !== words) {
            element.csSigned = words;
            element.replaceChildren(...signNodes(words));
        }
    }

    function signNodes(text) {
        const words = text === undefined || text === null ? '' : String(text);
        const all = document.createDocumentFragment();
        signWriter(words)(all, 0, words.length);
        return Array.from(all.childNodes);
    }

    // Writes a text into elements, piece by piece from its start to its end: write(parent, from, to). A text can be made of nothing
    // but such signs; then the later ones are points without a name.
    function signWriter(source) {
        const { text, hidden } = HIDDEN_SIGNS.mark(source, { lines: true });
        let next = 0;
        let at = 0;
        return (parent, from, to) => {
            at = Math.max(at, from);
            while (next < SIGN_POINTS && next < hidden.length && hidden[next][0] < to) {
                const [start, end] = hidden[next];
                next += 1;
                if (start > at) parent.append(text.slice(at, start));
                parent.append(signPoint(source.slice(start, end)));
                at = end;
            }
            if (to > at) parent.append(text.slice(at, to));
            at = Math.max(at, to);
        };
    }

    function signPoint(sign) {
        const point = document.createElement('span');
        point.className = 'cs-sign';
        point.textContent = '\u2022';
        point.title = signMeaning(sign);
        return point;
    }

    function signMeaning(sign) {
        const [{ sign: name, kind }] = HIDDEN_SIGNS.about(sign);
        const meaning = {
            turns: tr('codeStudio.signTurns', 'turns the direction of the text around'), narrow: tr('codeStudio.signNarrow', 'has no width'), letter: tr('codeStudio.signLetter', 'a hidden letter'),
            control: tr('codeStudio.signControl', 'a control character'), empty: tr('codeStudio.signEmpty', 'shows nothing')
        }[kind];
        return `${name}: ${meaning}`;
    }

    // "3 characters that nobody sees: U+202E, U+200B", or '' when there are none.
    function signSum(text) {
        const found = HIDDEN_SIGNS.about(text);
        const count = found.reduce((sum, item) => sum + item.count, 0);
        const signs = [...found.slice(0, 4).map(item => item.sign), ...(found.length > 4 ? ['\u2026'] : [])].join(', ');
        return !count ? '' : count === 1 ? tr('codeStudio.signSumOne', 'One character that nobody sees: {{signs}}', { signs })
            : tr('codeStudio.signSum', '{{count}} characters that nobody sees: {{signs}}', { count: formatNumber(count), signs });
    }

    // options: { without, asIs: the words on the buttons, run(text) }. run gets the text at once when there is nothing to say.
    function askAboutSigns(anchor, text, { without, asIs, run }) {
        const sum = signSum(text);
        if (!sum) {
            run(text);
            return;
        }
        const title = tr('codeStudio.signTitle', 'Hidden characters');
        const handle = openPopover(anchor, body => {
            const foot = document.createElement('div');
            foot.className = 'cs-popover-foot';
            [['as-is', asIs, text], ['without', without, HIDDEN_SIGNS.without(text)]].forEach(([id, label, words]) => { // The main answer is the last one.
                const main = id === 'without';
                const button = studioButton('cs-btn is-small' + (main ? ' is-ai' : ''), () => {
                    handle.close();
                    run(words);
                });
                button.dataset.signs = id;
                if (main) button.dataset.autofocus = '';
                button.textContent = label;
                foot.append(button);
            });
            body.append(...[sum + '.', tr('codeStudio.signWhy', 'With them a text can do something else than what it shows.')].map(line => Object.assign(document.createElement('p'), { textContent: line })), foot);
        }, { label: title, title, className: 'cs-sign-popover', sheet: true });
    }

    // Aura: the text of the model on the page. It is untrusted. markdown-it only cuts it into tokens; every element is built here
    // from a fixed list and every text goes in as text, so no HTML of the model can come to life. Pictures are never loaded.

    const AURA_ELEMENTS = {
        paragraph: 'p', bullet_list: 'ul', ordered_list: 'ol', list_item: 'li', blockquote: 'blockquote', strong: 'strong', em: 'em', s: 's',
        table: 'table', thead: 'thead', tbody: 'tbody', tr: 'tr', th: 'th', td: 'td'
    };
    const AURA_TASK_MS = 40; // Drawing gives the page back after that long; the rest of an answer follows.
    const AURA_LAID_OUT = 300; // After so many new elements their layout is done at once, so it counts for the time.

    let auraMarkdownParser = null;

    function auraParser() {
        if (!auraMarkdownParser && typeof window.markdownit === 'function') {
            auraMarkdownParser = window.markdownit({ html: false, linkify: true });
            auraMarkdownParser.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
        }
        return auraMarkdownParser;
    }

    // Draws the text into host. Finished blocks stay untouched, so a selection in them and the place on the page hold while the
    // rest streams in, and the time for a drawing does not grow with the answer. live says that the text still grows. until: when
    // the time of this drawing is over. Returns false when there is more to draw; the next call with the same text goes on.
    function renderAuraMarkdown(host, raw, live, until = Infinity) {
        if (host.auraRaw === raw && host.auraLive === live && host.auraWhole) return true;
        if (host.auraRaw !== raw || !host.auraSplit) host.auraSplit = AURA_MODEL.splitMarkdown(AURA_MODEL.visibleText(raw), host.auraSplit);
        Object.assign(host, { auraRaw: raw, auraLive: live, auraWhole: false });
        const { closed, tail } = host.auraSplit;
        const blocks = tail ? [...closed, tail] : closed;
        const drawn = host.auraBlocks || (host.auraBlocks = []);
        let [spent, count, fresh] = [0, 0, 0];
        while (count < blocks.length) {
            const rest = spent > AURA_MODEL.LIMITS.elements; // From here on the answer is one text.
            const text = rest ? blocks.slice(count).join('\n\n') : blocks[count];
            const growing = live && (rest || count === blocks.length - 1);
            const old = drawn[count];
            if (!old || old.text !== text || old.growing !== growing || old.rest !== rest) {
                if (performance.now() > until) return false;
                drawn[count] = drawAuraBlock(host, old, { text, growing, rest, bare: spent > AURA_MODEL.LIMITS.elements / 2 });
                fresh += drawn[count].weight + text.length / 20;
                if (fresh > AURA_LAID_OUT && until < Infinity) {
                    host.getBoundingClientRect();
                    fresh = 0;
                }
            }
            spent += drawn[count].weight;
            count += 1;
            if (rest) break;
        }
        drawn.splice(count).forEach(item => item.element.remove());
        host.auraWhole = true;
        return true;
    }

    // Returns { text, growing, rest, element, weight }, weight is the number of elements in it. A block that cannot be drawn, or
    // that would be too much for the page, is the text it is made of.
    function drawAuraBlock(host, old, block) {
        const { text, growing, rest, bare } = block;
        const element = old ? old.element : document.createElement('div');
        let weight = 1;
        try {
            weight = rest || !auraParser() || AURA_MODEL.isTooMuch(text) ? 0 : fillAuraBlock(element, text, growing, bare);
        } catch (err) {
            console.error('Code Studio: a part of an answer cannot be drawn', err);
            weight = 0;
        }
        if (!weight) drawAuraPlain(element, text);
        if (!old) {
            element.className = 'cs-md-block';
            host.append(element);
        }
        return { ...block, element, weight: weight || 1 };
    }

    // The number of elements, or 0 when they would be too many.
    function fillAuraBlock(element, text, growing, bare) {
        const figure = element.firstElementChild;
        const known = figure && figure.matches('.cs-code') ? figure : null;
        const code = growing ? AURA_MODEL.growingCode(text) : null;
        if (code) {
            const own = known || createAuraCode();
            growAuraCode(own, code);
            if (own !== known) element.replaceChildren(own);
            return AURA_CODE_WEIGHT;
        }
        const weightOf = ({ type, children, content }) => 1 + (children ? children.length : 0) + (type === 'fence' || type === 'code_block' ? AURA_CODE_WEIGHT + (bare ? 0 : Math.round(content.length / AURA_COLOUR_SIGNS)) : 0);
        const tokens = auraParser().parse(growing ? AURA_MODEL.healTail(text) : text, {});
        if (known && tokens.length === 1 && tokens[0].type === 'fence') {
            fillAuraCode(known, tokens[0], growing, bare);
            return weightOf(tokens[0]);
        }
        const weight = tokens.reduce((sum, token) => sum + weightOf(token), 0);
        if (weight > AURA_MODEL.LIMITS.elements) return 0;
        const fragment = document.createDocumentFragment();
        buildAuraNodes(tokens, fragment, growing, bare);
        element.replaceChildren(fragment);
        return weight;
    }

    function buildAuraNodes(tokens, root, growing, bare) {
        const stack = [root];
        for (const token of tokens) {
            const parent = stack[stack.length - 1];
            if (token.nesting === -1) {
                stack.pop();
                continue;
            }
            if (token.nesting === 1) {
                const element = token.hidden ? parent : openAuraElement(token, parent);
                stack.push(element);
                continue;
            }
            switch (token.type) {
                case 'inline': buildAuraNodes(token.children || [], parent, growing, bare); break;
                case 'softbreak': parent.append('\n'); break;
                case 'hardbreak': parent.append(document.createElement('br')); break;
                case 'hr': parent.append(document.createElement('hr')); break;
                case 'code_inline': parent.append(auraInlineCode(token.content)); break;
                case 'fence':
                case 'code_block': parent.append(fillAuraCode(createAuraCode(), token, growing, bare)); break;
                case 'image': parent.append(...signNodes([token.content, token.attrGet('src')].filter(Boolean).join(' '))); break;
                default: parent.append(...signNodes(token.content));
            }
        }
    }

    // Returns the element that takes the content; for a table that is not the one that was appended.
    function openAuraElement(token, parent) {
        const type = token.type.replace(/_open$/, '');
        if (type === 'link') {
            const link = auraLink(AURA_MODEL.linkTarget(token.attrGet('href')));
            parent.append(link);
            return link;
        }
        const level = type === 'heading' ? Number(token.tag.slice(1)) : 0;
        // The window has headings of its own, so those of an answer start at the third level.
        const element = document.createElement(level ? 'h' + Math.min(6, level + 2) : AURA_ELEMENTS[type] || 'span');
        const align = /^text-align:(left|right|center)$/.exec(token.attrGet('style') || '');
        if (align) element.style.textAlign = align[1];
        if (type === 'ordered_list' && token.attrGet('start')) element.start = Number(token.attrGet('start')) || 1;
        if (type === 'table') {
            const frame = document.createElement('div');
            frame.className = 'cs-md-table';
            frame.append(element);
            parent.append(frame);
        } else parent.append(element);
        return element;
    }

    function auraLink(target) {
        if (!target) return document.createElement('span');
        const link = document.createElement('a');
        if (target.kind === 'file') {
            link.href = '#';
            link.title = signName(target.path);
            link.addEventListener('click', bind(event => {
                event.preventDefault();
                openAuraFile(target);
            }));
            link.addEventListener('auxclick', event => event.preventDefault());
            return link;
        }
        // Where it leads is seen before anything is loaded: an answer can hold a link that somebody else has put into a file.
        link.href = target.url;
        link.title = target.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.draggable = false;
        const ask = bind(event => {
            event.preventDefault();
            if (event.button !== 2) showAuraAddress(link, target);
        });
        link.addEventListener('click', ask);
        link.addEventListener('auxclick', ask);
        return link;
    }

    function showAuraAddress(link, { kind, url }) {
        const isWeb = kind === 'web';
        const address = isWeb ? url : url.replace(/^mailto:/i, '');
        const handle = openPopover(link, body => {
            const lead = Object.assign(document.createElement('p'), { textContent: isWeb ? tr('codeStudio.auraLinkTo', 'This link of the answer leads to:') : tr('codeStudio.auraMailTo', 'An e-mail address:') });
            const place = document.createElement('p');
            place.className = 'cs-aura-address cs-popover-scroll';
            const host = isWeb ? new URL(url).host : '';
            const at = host ? address.indexOf(host) : -1;
            if (at < 0) setSignText(place, address);
            else place.append(address.slice(0, at), Object.assign(document.createElement('b'), { textContent: host }), address.slice(at + host.length));
            const foot = document.createElement('div');
            foot.className = 'cs-popover-foot';
            const button = (id, label, className, run) => {
                const element = studioButton('cs-btn is-small ' + className, () => {
                    handle.close();
                    run();
                });
                element.dataset.address = id;
                element.textContent = label;
                foot.append(element);
            };
            if (isWeb) button('open', tr('desktop.context_open', 'Open'), 'is-ai', () => openWebAddress(url));
            button('copy', tr('desktop.copy'), '', () => copyTextToClipboard(address));
            body.append(lead, place, foot);
        }, { label: tr('codeStudio.auraAddress', 'Address of the link'), title: tr('codeStudio.auraAddress', 'Address of the link'), className: 'cs-aura-address-popover', sheet: true });
    }

    function openAuraFile({ path, line }) {
        const target = state;
        runAsyncStep(target, () => openFile(path, true, () => { if (line) jumpToLine(line, 1, true); })).catch(err => {
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
        });
    }

    // A file name in the text opens the file when Code Studio knows it.
    function auraInlineCode(text) {
        const code = document.createElement('code');
        setSignText(code, text);
        const target = /^[\w@./-]+\.\w{1,8}(?::\d+)?$/.test(text) ? AURA_MODEL.linkTarget(text) : null;
        const path = target && target.kind === 'file' ? auraKnownFile(target.path) : '';
        if (!path) return code;
        const link = auraLink({ kind: 'file', path, line: target.line });
        link.className = 'cs-md-file';
        link.append(code);
        return link;
    }

    // Aura writes a name as it comes: whole, or only its end. An end that fits several files is none.
    function auraKnownFile(path) {
        const full = normalizeCodeStudioPath(path);
        const name = codeStudioDesktopPath(full);
        const { names } = projectIndex();
        const seen = [...state.openTabs.filter(isSourceTab).map(tab => tab.path), ...state.recentFiles, ...knownFiles().map(file => file.path)];
        if (names.has(name) || seen.includes(full)) return full;
        const ending = '/' + path.replace(/^\/+/, '');
        const matches = new Set(seen.filter(item => item.endsWith(ending)));
        auraFilesNamed(names, baseName(path)).forEach(item => { if (('/' + item).endsWith(ending)) matches.add(normalizeCodeStudioPath(item)); });
        return matches.size === 1 ? [...matches][0] : '';
    }

    const auraFileNames = new WeakMap(); // the names of a project by their last part, for as long as the list of the project is this one

    function auraFilesNamed(names, base) {
        if (!auraFileNames.has(names)) {
            const byBase = new Map();
            names.forEach(name => {
                const key = name.slice(name.lastIndexOf('/') + 1);
                if (byBase.has(key)) byBase.get(key).push(name);
                else byBase.set(key, [name]);
            });
            auraFileNames.set(names, byBase);
        }
        return auraFileNames.get(names).get(base) || [];
    }

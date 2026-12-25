    // The pictures of a Markdown page. One of the project comes from the server like every file; one from the Internet only
    // after a click, which then counts for all of the file: the other server learns by it who looks at the page. page has
    //   pictures      Map: path of a project file -> { url, waiting: [holder, ...], problem }
    //   sizes         Map: source -> its size, so that a block that is drawn anew keeps its height
    //   waiting       Map: holder -> its place, for those that wait for the click. remote: true after it
    //   signal, path(), target, picturesChanged()

    const MARKDOWN_PICTURES_AT_ONCE = 4;

    function fillMarkdownPicture(page, holder, slot) {
        const model = window.CodeStudioMarkdownModel;
        let target = model.pictureTarget(slot.src, parentPath(page.path()), WORKSPACE_ROOT);
        if (target && target.kind === 'remote' && target.host === location.host) target = null; // AuraGo itself would be asked with the login of the user.
        const place = { ...slot, target };
        holder.className = 'cs-markdown-picture';
        if (!target) markMarkdownPicture(holder, place, 'broken', tr('codeStudio.markdownPictureBad', 'This picture has no address that can be shown: {{address}}', { address: String(slot.src).slice(0, 200) }));
        else if (target.kind === 'inline') showMarkdownPicture(page, holder, place, target.url);
        else if (target.kind === 'file') loadMarkdownPicture(page, holder, place);
        else if (page.remote) showMarkdownPicture(page, holder, place, target.url);
        else {
            page.waiting.set(holder, place);
            // Inside of a link the link stays the only thing to click: the strip above the page and its menu load the picture.
            const button = document.createElement(holder.closest('a') ? 'span' : 'button');
            button.className = 'cs-markdown-offer';
            if (button.localName === 'button') {
                button.type = 'button';
                button.dataset.markdownRemote = '';
            }
            button.title = tr('codeStudio.markdownRemoteOne', 'Load pictures from the Internet: {{address}}', { address: target.url.slice(0, 300) });
            button.innerHTML = `${csIcon('image', 14)}<span>${esc(slot.alt || target.host)}</span>`;
            holder.classList.add('is-waiting');
            holder.replaceChildren(button);
        }
    }

    function markMarkdownPicture(holder, { alt, src }, kind, text) {
        holder.className = `cs-markdown-picture is-${kind}`;
        holder.title = text;
        holder.setAttribute('role', 'img');
        holder.setAttribute('aria-label', [alt, text].filter(Boolean).join('. '));
        holder.innerHTML = kind === 'loading' ? '<span class="cs-loader" aria-hidden="true"></span>' : `${csIcon('image', 14)}<span>${esc(alt || String(src).split('/').pop().slice(0, 60))}</span>`;
    }

    function showMarkdownPicture(page, holder, place, url) {
        const picture = document.createElement('img');
        const side = value => { const found = /^(\d{1,4})(%?)(?:px)?$/.exec(value || ''); return found ? found[1] + found[2] : ''; };
        const key = place.src;
        picture.alt = place.alt;
        if (place.title) picture.title = place.title;
        picture.decoding = 'async';
        picture.referrerPolicy = 'no-referrer';
        const [width, height] = [side(place.width), side(place.height)];
        const known = page.sizes.get(key);
        if (width) picture.setAttribute('width', width);
        if (height) picture.setAttribute('height', height);
        if (!width && !height && known) {
            picture.width = known.width;
            picture.height = known.height;
        }
        if (['left', 'right', 'middle', 'top', 'bottom'].includes(place.align)) picture.align = place.align;
        picture.addEventListener('load', () => {
            if (picture.naturalWidth) page.sizes.set(key, { width: picture.naturalWidth, height: picture.naturalHeight });
            page.picturesChanged();
        }, { once: true });
        picture.addEventListener('error', bindInstance(page.target, () => {
            markMarkdownPicture(holder, place, 'broken', tr('codeStudio.markdownPictureFailed', 'This picture could not be loaded: {{address}}', { address: place.src.slice(0, 200) }));
            page.picturesChanged();
        }), { once: true });
        holder.className = 'cs-markdown-picture';
        holder.removeAttribute('role');
        holder.removeAttribute('aria-label');
        holder.removeAttribute('title');
        holder.replaceChildren(picture);
        picture.src = url;
    }

    function loadMarkdownPicture(page, holder, place) {
        const { path } = place.target;
        let known = page.pictures.get(path);
        if (known && known.url) return showMarkdownPicture(page, holder, place, known.url);
        if (known && known.problem) return markMarkdownPicture(holder, place, 'broken', known.problem);
        markMarkdownPicture(holder, place, 'loading', tr('codeStudio.viewerLoading', 'Loading'));
        if (known) return known.waiting.push([holder, place]);
        known = { url: '', problem: '', waiting: [[holder, place]] };
        page.pictures.set(path, known);
        page.queue.push(path);
        return runMarkdownPictures(page);
    }

    // A few at a time, so that a page with a hundred of them leaves room for everything else.
    function runMarkdownPictures(page) {
        while (page.running < MARKDOWN_PICTURES_AT_ONCE && page.queue.length) {
            page.running += 1;
            readMarkdownPicture(page, page.queue.shift()).finally(() => {
                page.running -= 1;
                if (!page.signal.aborted) runWithInstance(page.target, () => runMarkdownPictures(page));
            });
        }
    }

    async function readMarkdownPicture(page, path) {
        const known = page.pictures.get(path);
        let blob = null, problem = '';
        const most = VIEWER.LIMITS.self;
        try {
            const read = await runWithInstance(page.target, () => readBytes(page.target, path, { signal: page.signal, most: most + 1 }));
            if (!read || page.signal.aborted) return;
            const bytes = read.size && read.parts[0];
            const found = bytes && VIEWER.hasSource(path) ? VIEWER.viewOf(path) : bytes && VIEWER.sniff(bytes, path);
            if (read.size > most) problem = runWithInstance(page.target, () => tr('codeStudio.markdownPictureLarge', '{{name}} is larger than {{limit}} and is not shown here.', { name: baseName(path), limit: formatBytes(most) }));
            else if (found && found.view === 'picture') blob = new Blob(read.parts, { type: found.mime });
            else problem = runWithInstance(page.target, () => tr('codeStudio.pictureBroken', '{{name}} cannot be shown as a picture', { name: baseName(path) }));
        } catch (err) {
            if (page.signal.aborted) return;
            problem = runWithInstance(page.target, () => readProblemLine({ path }, { kind: { missing: 'gone' }[DOC.readErrorKind(err)] || DOC.readErrorKind(err) }));
        }
        const address = blob && await pictureAddress(blob);
        if (page.pictures.get(path) !== known) { // All of them are read anew.
            if (address) address.release();
            return;
        }
        known.problem = problem;
        if (address) {
            known.url = address.url;
            page.addresses.push(address);
        }
        runWithInstance(page.target, () => known.waiting.splice(0).forEach(([holder, place]) => loadMarkdownPicture(page, holder, place)));
    }

    // After the click: all that wait, also those that come with the next text.
    function loadRemoteMarkdownPictures(page) {
        page.remote = true;
        const waiting = [...page.waiting];
        page.waiting.clear();
        waiting.filter(([holder]) => holder.isConnected).forEach(([holder, place]) => showMarkdownPicture(page, holder, place, place.target.url));
    }

    // The files may be others by now, for example after a picture was drawn anew.
    function forgetMarkdownPictures(page) {
        page.addresses.splice(0).forEach(address => address.release());
        page.pictures.clear();
        page.queue.length = 0;
    }

(function () {
    'use strict';

    // The start page: a new project in one of four shapes, and the gallery of all projects with search, order and a menu per project.
    // Rename and copy happen in the card. Below: the three ways to begin that stand on the stage of a project without clips.
    const P = window.VideoStudioParts;
    const esc = (...args) => P.esc(...args);
    const fill = (...args) => P.fill(...args);
    const icon = (...args) => P.icon(...args);
    const tr = (...args) => P.tr(...args);
    const attribute = value => CSS.escape(value);
    const page = s => s.q('[data-start-page]');
    const planOffered = s => !!(window.VideoStudioPlan && s.status && s.status.plan && s.status.plan.enabled && !s.featureDisabled);

    // What the page remembers while the app is open.
    // - find is the search; edit the id of the card being renamed; opening the id of the project that is loading
    // - times keeps the date each project had when the page was opened: a rename must not move its card away
    // - copies are the cards of copies that are being named or made; places puts a finished copy where its card stood
    function state(s) {
        return s.startPage || (s.startPage = { find: '', edit: '', opening: '', loading: null, failed: false, truncated: false, cards: new Map(), times: new Map(), sizes: new Map(), copies: [], places: new Map() });
    }

    // ---- The page ----
    function markup(s, label) {
        const shapes = P.RATIOS.map(item => `<button type="button" class="vs-new-card" data-new-ratio="${item.id}"><span class="vs-new-pic">${P.shapeMarkup(item.shape, 96)}</span><strong>${label(...item.name)} <small>${item.id}</small></strong><span>${label(...item.use)}</span></button>`).join('');
        const plan = `<button type="button" class="vs-new-card" data-new-plan hidden><span class="vs-new-pic">${icon('plan', 36)}</span><strong>${label('planWithAgent', 'Plan with the agent')}</strong><span>${label('planWithAgentUse', 'From the idea to the storyboard')}</span></button>`;
        return `<div class="vs-start-page" data-start-page><section class="vs-new" aria-label="${label('newProject', 'New project')}"><h2>${label('newProject', 'New project')}</h2><div class="vs-new-row">${shapes}${plan}</div></section>`
            + `<section data-manager aria-label="${label('projects', 'Projects')}" hidden><div class="vs-start-bar"><h2>${label('projects', 'Projects')}</h2>`
            + `<label class="vs-search">${icon('search', 16)}<input type="search" data-start-search placeholder="${label('searchProjects', 'Search projects')}" aria-label="${label('searchProjects', 'Search projects')}" autocomplete="off" spellcheck="false"><button type="button" class="vs-icon-button is-dense is-quiet" data-start-clear aria-label="${label('clearSearch', 'Clear the search')}" data-tip="${label('clearSearch', 'Clear the search')}" data-keys="Esc" hidden>${icon('close', 16)}</button></label>`
            + `<button type="button" class="vs-text-button" data-start-sort aria-haspopup="menu" aria-expanded="false" aria-label="${label('sortBy', 'Sort by')}"><span data-start-order></span>${icon('chevronDown', 14)}</button></div>`
            + `<div class="vs-projects" role="list" data-projects></div><div class="vs-start-none" data-start-none hidden></div><p class="vs-start-more" data-start-more hidden></p><span class="vs-sr-only" role="status" data-start-found></span></section></div>`;
    }
    // Without any project the page is an invitation: what to do, one button for it, and the shapes below.
    function renderIntro(s) {
        const root = page(s), none = !s.project && !s.projects.length && !state(s).loading && !state(s).failed;
        let intro = root.querySelector('[data-no-project]');
        root.classList.toggle('is-first', none);
        if (!none) { if (intro) intro.remove(); return; }
        if (intro) return;
        const label = (key, fallback) => esc(s, tr(s, key, fallback)), plan = planOffered(s);
        const text = s.readonly ? label('firstProjectLocked', 'Projects appear here as soon as there are some.') : plan ? label('firstProjectPlan', 'Choose a format, or plan an idea with the agent. The format can be changed later.') : label('firstProjectCopy', 'Choose a format. It can be changed later.');
        root.insertAdjacentHTML('afterbegin', `<div class="vs-first" data-no-project><h2>${s.readonly ? label('noProjectYet', 'No project yet') : label('firstProject', 'Start the first project')}</h2><p>${text}</p><button type="button" class="vs-primary" data-action="new-project" data-autofocus${s.readonly ? ' disabled' : ''}>${icon('plus', 18)}<span>${label('newProject', 'New project')}</span></button></div>`);
    }
    function renderNew(s) {
        const row = page(s).querySelector('.vs-new-row');
        row.querySelectorAll('[data-new-ratio]').forEach(button => { button.disabled = s.readonly; button.hidden = !P.ratioSizes(s, button.dataset.newRatio).length; });
        const plan = row.querySelector('[data-new-plan]');
        plan.hidden = !planOffered(s);
        plan.disabled = s.readonly;
        row.style.setProperty('--n', String(Math.max(4, row.querySelectorAll('button:not([hidden])').length)));
    }

    // ---- The gallery ----
    const plain = text => String(text || '').toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
    const timeOf = item => new Date(item.updated_at || 0).getTime() || 0;
    function ordered(s) {
        const st = state(s), id = P.listedId, list = s.projects.slice();
        list.forEach(item => { if (!st.times.has(id(item))) st.times.set(id(item), timeOf(item)); });
        if (s.view.sort === 'name') { const words = new Intl.Collator(P.uiLocale(), { numeric: true, sensitivity: 'base' }); list.sort((a, b) => words.compare(P.storedName(s, a), P.storedName(s, b))); }
        else list.sort((a, b) => st.times.get(id(b)) - st.times.get(id(a)));
        // A copy that has just been made stays beside its original until the page is left.
        st.places.forEach((source, copy) => {
            const from = list.findIndex(item => id(item) === copy), item = from < 0 ? null : list.splice(from, 1)[0], at = list.findIndex(other => id(other) === source);
            if (item) list.splice(at < 0 ? from : at + 1, 0, item);
        });
        return list;
    }
    function say(node, text) { if (node.textContent !== text) node.textContent = text; }
    function newCard(s, id) {
        const card = document.createElement('article'), label = (key, fallback) => esc(s, tr(s, key, fallback));
        card.className = 'vs-project-card';
        card.setAttribute('role', 'listitem');
        card.dataset.managerRow = id;
        card.innerHTML = `<button type="button" class="vs-project-pic" data-manager-open="${esc(s, id)}"><span class="vs-project-frame"></span><span class="vs-project-wait">${icon('spinner', 24, 'vs-spin')}</span></button><div class="vs-project-text"><strong></strong><p><small></small><small></small><small></small></p></div><button type="button" class="vs-icon-button is-dense is-quiet" data-project-more="${esc(s, id)}" aria-haspopup="menu" aria-expanded="false" data-tip="${label('projectActions', 'Actions')}">${icon('more', 18)}</button>`;
        return card;
    }
    // The picture stands in the shape of the project in the middle of a dark 16:9 field: never stretched, never cut to another shape.
    // Without a picture the shape is drawn.
    function drawPicture(card, id, project) {
        const asset = P.firstVisualAsset(project), shape = (Number(project.width) || 16) / (Number(project.height) || 9), frame = card.querySelector('.vs-project-frame');
        const url = asset && asset.has_poster ? P.API + '/projects/' + encodeURIComponent(id) + '/media/' + encodeURIComponent(asset.id) + '/poster.jpg' : '', key = url + '|' + shape;
        if (card._vsPicture === key) return;
        card._vsPicture = key;
        const draw = () => { frame.classList.add('is-drawn'); frame.innerHTML = P.shapeMarkup(shape, 84); };
        frame.style.aspectRatio = String(shape);
        frame.classList.remove('is-drawn', 'is-there');
        if (!url) { draw(); return; }
        const image = new Image();
        image.alt = ''; image.loading = 'lazy'; image.decoding = 'async'; image.draggable = false;
        image.addEventListener('load', () => frame.classList.add('is-there'), { once: true });
        image.addEventListener('error', () => { if (card._vsPicture === key) draw(); }, { once: true });
        image.src = url;
        frame.replaceChildren(image);
    }
    function fillCard(s, card, item) {
        const st = state(s), id = P.listedId(item), open = id === s.projectId && !!s.project, project = open ? s.project : item.project || {};
        const name = P.storedName(s, item), pic = card.querySelector('.vs-project-pic'), [facts, when, storage] = card.querySelectorAll('small');
        say(card.querySelector('strong'), name);
        say(facts, project.width ? [P.lengthText(s, project), P.ratioOf(project.width, project.height)].join(', ') : '');
        say(when, open ? tr(s, 'projectOpenNow', 'Open now') : P.changedAgo(item.updated_at));
        say(storage, P.storageText(item));
        card.classList.toggle('is-open', open);
        if (open) pic.setAttribute('aria-current', 'true'); else pic.removeAttribute('aria-current');
        const busy = st.opening === id;
        pic.setAttribute('aria-busy', String(busy));
        card.classList.toggle('is-waiting', busy);
        pic.setAttribute('aria-label', fill(tr(s, 'openProjectNamed', 'Open “{{name}}”'), { name }) + [facts, when, storage].map(node => (node.textContent ? ', ' + node.textContent : '')).join(''));
        card.querySelector('[data-project-more]').setAttribute('aria-label', fill(tr(s, 'projectActionsFor', 'Actions for “{{name}}”'), { name }));
        drawPicture(card, id, project);
    }
    // The card of a copy: named first (the form lies on the picture, the name stands in its place), then its progress.
    function copyCard(s, copy) {
        const label = (key, fallback) => esc(s, tr(s, key, fallback)), source = P.storedItem(s, copy.source), size = P.storageText(source);
        const card = copy.card || (copy.card = document.createElement('form'));
        if (!card.dataset.phase) {
            card.className = 'vs-project-card is-copy';
            card.setAttribute('role', 'listitem');
            card.dataset.duplicateForm = '';
        }
        if (card.dataset.phase === copy.phase) { if (copy.phase === 'made') copyProgress(s, copy); return card; }
        card.dataset.phase = copy.phase;
        const named = copy.phase === 'named';
        card.innerHTML = `<div class="vs-project-pic"><span class="vs-project-frame"></span><div class="vs-copy-over">${named
            ? `<p>${size ? `<strong>${esc(s, fill(tr(s, 'copyNeeds', 'Needs {{size}}'), { size }))}</strong>` : ''}<span>${label('copyWithout', 'Without exports and versions')}</span></p><div><button type="button" class="vs-button is-dense" data-copy-cancel>${label('cancel', 'Cancel')}</button><button type="submit" class="vs-primary">${label('duplicate', 'Duplicate')}</button></div>`
            : '<div class="vs-copy-bar"><i></i></div>'}</div></div><div class="vs-project-text">${named ? `<input type="text" class="vs-project-name" data-duplicate-name maxlength="120" value="${esc(s, copy.name)}" aria-label="${label('duplicateNameLabel', 'Name of the copy')}" autocomplete="off" spellcheck="false">` : `<strong>${esc(s, copy.name)}</strong>`}<p><small data-copy-state role="status">${named ? label('copyName', 'Name of the copy') : ''}</small></p></div>`;
        if (source) drawPicture(card, copy.source, copy.source === s.projectId && s.project || source.project || {});
        if (!named) copyProgress(s, copy);
        return card;
    }
    function copyProgress(s, copy) {
        const bar = copy.card.querySelector('.vs-copy-bar i'), percent = Math.round(Math.max(0, Math.min(1, copy.progress || 0)) * 100);
        if (bar) bar.style.width = percent + '%';
        say(copy.card.querySelector('[data-copy-state]'), tr(s, 'copyRunning', 'Being copied…') + (percent ? ' ' + percent + ' %' : ''));
    }
    // Keeps the cards that are there: pictures do not load again and the focus stays.
    function renderGallery(s) {
        const root = page(s), st = state(s), manager = root.querySelector('[data-manager]'), list = root.querySelector('[data-projects]'), none = root.querySelector('[data-start-none]');
        const all = ordered(s), find = plain(st.find.trim()), waiting = !!st.loading && !all.length;
        manager.hidden = !all.length && !waiting && !st.failed;
        // Sizes come only with the page's own list; a list without them keeps the known ones.
        all.forEach(item => { const id = P.listedId(item); if (typeof item.storage_bytes === 'number') st.sizes.set(id, item.storage_bytes); else if (st.sizes.has(id)) item.storage_bytes = st.sizes.get(id); });
        const active = document.activeElement, had = list.contains(active) ? active : null, wanted = [];
        let found = 0;
        all.forEach(item => {
            const id = P.listedId(item);
            if (!id) return;
            const card = st.cards.get(id) || newCard(s, id), shown = !find || plain(P.storedName(s, item)).includes(find) || st.edit === id;
            st.cards.set(id, card);
            fillCard(s, card, item);
            card.hidden = !shown;
            if (shown) found++;
            wanted.push(card);
            st.copies.filter(copy => copy.source === id).forEach(copy => { const extra = copyCard(s, copy); extra.hidden = !shown; wanted.push(extra); });
        });
        if (waiting) for (let i = 0; i < 10; i++) { const card = document.createElement('article'); card.className = 'vs-project-card is-blank'; card.innerHTML = '<div class="vs-project-pic"></div><div class="vs-project-text"><strong></strong><p><small></small></p></div>'; wanted.push(card); }
        const keep = new Set(wanted);
        Array.from(list.children).forEach(card => { if (!keep.has(card)) { card.remove(); st.cards.delete(card.dataset.managerRow); } });
        let at = list.firstElementChild;
        wanted.forEach(card => { if (card === at) at = at.nextElementSibling; else list.insertBefore(card, at); });
        if (had && had.isConnected && document.activeElement !== had) had.focus({ preventScroll: true });
        list.setAttribute('aria-busy', String(waiting));
        list.hidden = !wanted.length || !waiting && !found;
        const label = (key, fallback) => esc(s, tr(s, key, fallback)), empty = waiting || found ? '' : st.failed && !all.length ? 'failed' : 'search';
        none.hidden = !empty;
        if (none.dataset.kind !== empty) {
            none.dataset.kind = empty;
            none.innerHTML = empty === 'failed' ? `<strong>${label('projectsFailed', 'The projects could not be loaded')}</strong><button type="button" class="vs-button" data-start-retry>${label('tryAgain', 'Try again')}</button>`
                : empty ? `<strong>${label('noProjectFound', 'No project found')}</strong><span>${label('noProjectFoundHint', 'Another name may help.')}</span>` : '';
        }
        const more = root.querySelector('[data-start-more]');
        more.hidden = !st.truncated || !!empty;
        if (st.truncated) say(more, P.trCount(s, 'projectsTruncated', all.length, 'Only the project changed last is shown.', 'The {{count}} projects changed last are shown.'));
        say(root.querySelector('[data-start-found]'), find ? P.trCount(s, 'projectsFound', found, '1 project', '{{count}} projects') : '');
        say(root.querySelector('[data-start-order]'), s.view.sort === 'name' ? tr(s, 'colName', 'Name') : tr(s, 'sortChanged', 'Last changed'));
        root.querySelector('[data-start-sort]').setAttribute('aria-label', tr(s, 'sortBy', 'Sort by') + ': ' + root.querySelector('[data-start-order]').textContent);
        root.querySelector('[data-start-clear]').hidden = !st.find;
        root.querySelector('.vs-start-bar .vs-search').hidden = root.querySelector('[data-start-sort]').hidden = !all.length;
    }
    function renderStart(s) {
        if (s.disposed || !page(s)) return;
        renderIntro(s);
        renderNew(s);
        renderGallery(s);
    }
    const draw = s => P.whenFree(s, 'start:list', () => renderStart(s));
    // Reads the list with the storage sizes. keep leaves every card where it is (after a copy or a restore).
    function refreshStart(s, { keep = false } = {}) {
        const st = state(s);
        if (s.disposed || s.featureDisabled) return Promise.resolve();
        if (st.loading) return st.loading;
        st.loading = (async () => {
            let failed = false;
            try {
                const { body } = await P.request(P.API + '/projects?sizes=1', { signal: s.abort.signal });
                s.projects = Array.isArray(body.projects) ? body.projects : [];
                st.truncated = !!body.truncated;
                if (!keep) st.times.clear();
            } catch (_) { failed = true; }
            st.loading = null;
            st.failed = failed && !s.projects.length;
            draw(s);
        })();
        if (!s.projects.length) draw(s);
        return st.loading;
    }

    // ---- What the cards do ----
    const cardOf = (s, id) => page(s).querySelector(`[data-manager-row="${attribute(id)}"]`);
    function focusCard(s, id) {
        const card = id ? cardOf(s, id) : null, pic = card && !card.hidden ? card.querySelector('.vs-project-pic') : null;
        (pic || s.app).focus({ preventScroll: true });
        if (pic) card.scrollIntoView({ block: 'nearest' });
    }
    function goBack(s) { return !!s.project && P.setWorkspace(s, s.returnTo && s.returnTo !== 'start' ? s.returnTo : 'edit'); }
    async function openCard(s, id) {
        const st = state(s);
        if (st.opening || st.edit) return;
        if (id === s.projectId && s.project) { goBack(s); return; }
        st.opening = id;
        renderGallery(s);
        try { await P.switchProject(s, id); } finally { st.opening = ''; if (!s.disposed) draw(s); }
    }
    function startRename(s, id) {
        const st = state(s), card = cardOf(s, id), item = P.storedItem(s, id);
        if (!card || !item || st.edit || P.refuse(s)) return;
        const title = card.querySelector('strong'), input = document.createElement('input');
        st.edit = id;
        Object.assign(input, { type: 'text', className: 'vs-project-name', maxLength: 120, value: P.storedName(s, item), autocomplete: 'off', spellcheck: false });
        input.dataset.renameInput = '';
        input.setAttribute('aria-label', tr(s, 'projectNameLabel', 'Project name'));
        title.hidden = true;
        title.after(input);
        input.addEventListener('blur', () => endRename(s, true));
        input.focus({ preventScroll: true });
        input.select();
        card.scrollIntoView({ block: 'nearest' });
    }
    // The new name stands at once; it goes back when the server refuses.
    async function endRename(s, store) {
        const st = state(s), id = st.edit, input = page(s) && page(s).querySelector('[data-rename-input]');
        if (!id || !input) return;
        st.edit = '';
        const item = P.storedItem(s, id), value = input.value.trim().slice(0, 120), before = item ? P.storedName(s, item) : '', stay = document.activeElement === input;
        input.previousElementSibling.hidden = false;
        input.remove();
        const changed = store && !!item && !!value && value !== before, own = id === s.projectId && !!s.project;
        if (changed && !own) item.project = Object.assign({}, item.project, { name: value });
        const saving = changed ? P.renameStoredProject(s, id, value) : null;
        renderGallery(s);
        if (stay) focusCard(s, id);
        if (!saving) return;
        const ok = await saving, now = P.storedItem(s, id);
        if (s.disposed || !now) return;
        if (own ? ok : !ok) now.project = Object.assign({}, now.project, { name: own ? value : before });
        draw(s);
    }
    // The copy is named in a card behind its original; with a name it is made at once. False when the original is not on the page, or
    // when there is no room to type in a card (a phone): then a dialog asks for the name.
    function startCopy(s, id, name) {
        const st = state(s), card = cardOf(s, id), item = P.storedItem(s, id);
        if (!card || !item || card.hidden || !name && s.app.clientWidth <= 650) return false;
        dropDrafts(s);
        st.copies.push({ source: id, name: name || P.copyName(s, P.storedName(s, item)), phase: 'named', progress: 0, card: null });
        renderGallery(s);
        const input = page(s).querySelector('[data-duplicate-name]');
        if (name) { makeCopy(s, input.closest('form')).catch(() => {}); return true; }
        input.focus({ preventScroll: true });
        input.select();
        input.closest('.vs-project-card').scrollIntoView({ block: 'nearest' });
        return true;
    }
    function dropDrafts(s) { const st = state(s); st.copies = st.copies.filter(copy => copy.phase !== 'named'); }
    function cancelCopy(s) {
        const draft = state(s).copies.find(copy => copy.phase === 'named');
        if (!draft) return false;
        dropDrafts(s);
        renderGallery(s);
        focusCard(s, draft.source);
        return true;
    }
    async function makeCopy(s, card) {
        const st = state(s), copy = st.copies.find(item => item.card === card), input = card.querySelector('[data-duplicate-name]'), name = input ? input.value.trim().slice(0, 120) : '';
        if (!copy || copy.phase !== 'named') return;
        if (!name) { input.focus({ preventScroll: true }); return; }
        Object.assign(copy, { name, phase: 'made' });
        renderGallery(s);
        focusCard(s, copy.source);
        const id = await P.duplicateProject(s, copy.source, name, progress => { copy.progress = progress; if (!s.disposed) copyProgress(s, copy); }).catch(() => '');
        if (s.disposed) return;
        if (id) { st.places.set(id, copy.source); if (st.loading) await st.loading; await refreshStart(s, { keep: true }); }
        st.copies = st.copies.filter(item => item !== copy);
        draw(s);
    }
    async function removeProject(s, id) {
        const st = state(s), card = cardOf(s, id), near = card ? [card.nextElementSibling, card.previousElementSibling].find(other => other && other.dataset.managerRow && !other.hidden) : null, next = near ? near.dataset.managerRow : '';
        const gone = await P.deleteStoredProject(s, id, () => { if (card) card.classList.add('is-leaving'); });
        if (s.disposed) return;
        if (!gone) { if (card) card.classList.remove('is-leaving'); focusCard(s, id); return; }
        st.copies = st.copies.filter(copy => copy.source !== id);
        renderStart(s);
        if (next) focusCard(s, next); else { const first = page(s).querySelector('[data-autofocus], .vs-new-card:not(:disabled)'); if (first) first.focus({ preventScroll: true }); }
    }
    function openMenu(s, id, point) {
        const card = cardOf(s, id), item = P.storedItem(s, id);
        if (!card || !item) return;
        const button = card.querySelector('[data-project-more]'), project = id === s.projectId && s.project || item.project || {}, box = button.getBoundingClientRect(), mark = name => `data-manager-${name}="${esc(s, id)}"`;
        const locked = { disabled: s.readonly, reason: tr(s, 'cmdReadonly', 'Read-only') };
        const facts = project.width ? [`${project.width} × ${project.height}`, window.VideoStudioTime.rateLabel(project, P.uiLocale())].join(', ') : '';
        P.openMenu(s, point ? point.x : box.right, point ? point.y : box.bottom + 4, [
            ...(facts ? [{ title: facts }] : []),
            { label: tr(s, 'openProject', 'Open'), icon: 'media', attrs: mark('open'), run: () => openCard(s, id) },
            { label: tr(s, 'rename', 'Rename'), icon: 'edit', shortcut: 'F2', attrs: mark('rename'), ...locked, run: () => startRename(s, id) },
            { label: tr(s, 'duplicate', 'Duplicate'), icon: 'duplicate', attrs: mark('duplicate'), ...locked, run: () => P.openDuplicateProject(s, id) },
            { label: tr(s, 'versionsMenu', 'Versions…'), icon: 'history', attrs: mark('version-list'), run: () => P.openVersions(s, id) },
            { separator: true },
            { label: tr(s, 'deleteMenu', 'Delete…'), icon: 'trash', shortcut: tr(s, 'keyDel', 'Del'), attrs: mark('delete'), ...locked, run: () => removeProject(s, id).catch(() => {}) }
        ], fill(tr(s, 'projectActionsFor', 'Actions for “{{name}}”'), { name: P.storedName(s, item) }), () => (point ? card.querySelector('.vs-project-pic') : button), point ? undefined : { anchor: button, side: 'end' });
    }
    function openOrder(s, button) {
        const box = button.getBoundingClientRect(), pick = name => ({ checked: (s.view.sort === 'name') === (name === 'name'), radio: true, run: () => { s.view.sort = name; state(s).places.clear(); P.saveView(s); renderGallery(s); } });
        P.openMenu(s, box.right, box.bottom + 4, [
            { label: tr(s, 'sortChanged', 'Last changed'), ...pick('date') },
            { label: tr(s, 'colName', 'Name'), ...pick('name') }
        ], tr(s, 'sortBy', 'Sort by'), () => button, { anchor: button, side: 'end' });
    }
    function search(s, text) {
        const field = page(s).querySelector('[data-start-search]');
        if (field.value !== text) field.value = text;
        state(s).find = text;
        renderGallery(s);
    }

    // ---- Mouse and keys ----
    function onClick(s, event) {
        if (!event.target.closest('[data-start]')) return false;
        const button = event.target.closest('button'), data = button ? button.dataset : {};
        if (button && button.disabled) return true;
        if (data.newRatio) P.openNewProject(s, { ratio: data.newRatio });
        else if ('newPlan' in data) P.openNewProject(s, { plan: true });
        else if ('startSort' in data) openOrder(s, button);
        else if ('startClear' in data) { search(s, ''); page(s).querySelector('[data-start-search]').focus({ preventScroll: true }); }
        else if ('startRetry' in data) refreshStart(s);
        else if ('copyCancel' in data) cancelCopy(s);
        else if (data.projectMore) openMenu(s, data.projectMore);
        else {
            const card = event.target.closest('[data-manager-row]');
            if (!card || event.target.closest('input')) return false;
            openCard(s, card.dataset.managerRow).catch(() => {});
        }
        return true;
    }
    // Arrow keys go from tile to tile: left and right in reading order, up and down to the nearest one of the next row.
    function neighbour(s, from, key) {
        const tiles = Array.from(page(s).querySelectorAll('.vs-new-card:not(:disabled), button.vs-project-pic')).filter(tile => tile.getClientRects().length), at = tiles.indexOf(from);
        if (key === 'ArrowLeft' || key === 'ArrowRight') return tiles[at + (key === 'ArrowLeft' ? -1 : 1)] || null;
        const middle = box => box.left + box.width / 2, here = from.getBoundingClientRect(), down = key === 'ArrowDown';
        const rows = tiles.map(tile => ({ tile, box: tile.getBoundingClientRect() })).filter(({ box }) => (down ? box.top >= here.bottom - 2 : box.bottom <= here.top + 2));
        const line = rows.reduce((best, { box }) => (best == null || (down ? box.top < best : box.top > best) ? box.top : best), null);
        return rows.filter(({ box }) => Math.abs(box.top - line) < 4).reduce((best, item) => (!best || Math.abs(middle(item.box) - middle(here)) < Math.abs(middle(best.box) - middle(here)) ? item : best), null)?.tile || null;
    }
    function onKeyFirst(s, event) {
        if (s.workspace !== 'start' || !page(s) || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
        if (s.palette || s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal') || Object.values(P.POPOVERS).some(([, selector]) => !s.q(selector).hidden)) return false;
        const target = event.target, key = event.key, done = () => { event.preventDefault(); event.stopPropagation(); return true; };
        if (target.matches('[data-rename-input]')) {
            if (key === 'Enter' || key === 'Escape') { endRename(s, key === 'Enter').catch(() => {}); return done(); }
            return false;
        }
        if (key === 'Escape') {
            if (cancelCopy(s)) return done();
            if (state(s).find) { search(s, ''); return done(); }
            return goBack(s) ? done() : false;
        }
        if (target.matches('[data-start-search]') && key === 'ArrowDown') { const first = page(s).querySelector('.vs-project-card:not([hidden]) > button.vs-project-pic'); if (first) first.focus(); return done(); }
        const tile = target.closest('.vs-new-card, button.vs-project-pic');
        if (!tile) return false;
        if (/^Arrow(Left|Right|Up|Down)$/.test(key)) {
            const next = neighbour(s, tile, key);
            if (next) { next.focus({ preventScroll: true }); next.closest('.vs-project-card, .vs-new-card').scrollIntoView({ block: 'nearest' }); }
            return done();
        }
        const id = tile.dataset.managerOpen;
        if (id && key === 'F2') { startRename(s, id); return done(); }
        if (id && (key === 'Delete' || key === 'Backspace')) { removeProject(s, id).catch(() => {}); return done(); }
        return false;
    }
    (P.onClick = P.onClick || []).push(onClick);
    (P.onKeyFirst = P.onKeyFirst || []).push(onKeyFirst);
    (P.onInput = P.onInput || []).push((s, event) => { if (!event.target.matches('[data-start-search]')) return !!event.target.closest('[data-start]'); search(s, event.target.value); return true; });
    (P.onWorkspace = P.onWorkspace || []).push((s, next, from) => {
        const st = state(s);
        if (from === 'start') { endRename(s, true).catch(() => {}); dropDrafts(s); st.places.clear(); }
        if (next !== 'start' || !page(s)) return;
        st.find = '';
        page(s).querySelector('[data-start-search]').value = '';
        s.q('[data-start]').scrollTop = 0;
        renderStart(s);
        if (s.projects.length) refreshStart(s);
    });
    function mount(s) {
        const root = s.q('[data-start]'), signal = s.abort.signal;
        if (!root) return;
        root.addEventListener('submit', event => { if (!event.target.matches('[data-duplicate-form]')) return; event.preventDefault(); makeCopy(s, event.target).catch(() => {}); }, { signal });
        root.addEventListener('drop', event => { if (P.isFileDrag(event)) { event.preventDefault(); event.stopPropagation(); } }, { signal });
        root.addEventListener('contextmenu', event => {
            const card = event.target.closest('[data-manager-row]');
            if (!card || event.target.closest('input')) return;
            event.preventDefault();
            event.stopPropagation();
            // The menu key has no pointer: its menu hangs on the button of the card.
            openMenu(s, card.dataset.managerRow, event.button === 2 ? { x: event.clientX, y: event.clientY } : null);
        }, { signal });
    }

    // No project is open: the page shows what there is, and the editor behind it is empty.
    function renderEmptyProject(s) {
        const timeline = s.q('[data-timeline]');
        if (timeline) timeline.replaceChildren();
        s.app.classList.add('vs-without-project');
        if (P.drawPoster) P.drawPoster(s, s.q('[data-project-poster]'), '', null);
        s.app.querySelectorAll('[data-action="upload"],[data-action="browse"],[data-action="add-title"],[data-action="open-voiceover"],[data-sticker]').forEach(control => { control.disabled = true; });
        P.renderAssets(s);
        P.renderEffectsLibrary(s);
        renderStart(s);
    }
    // Files belong into a project; over the page there is none to drop them into.
    const fileDrag = P.fileDrag;
    function startFileDrag(s, event, active) {
        if (!active || s.workspace !== 'start' || !P.isFileDrag(event)) { fileDrag(s, event, active); return; }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'none';
    }

    // ---- The stage of a project without clips ----
    // Covers the whole dark area, whatever the shape of the project. It is only drawn again when it says something else.
    function renderPreviewEmpty(s) {
        const host = s.q('[data-preview-empty]');
        if (!host || !s.project) return;
        const begun = s.project.tracks.some(track => track.clips.length), media = s.project.assets.some(asset => !window.VideoStudioMedia.isArtwork(asset));
        const kind = begun ? '' : media ? 'place' : s.readonly ? 'locked' : planOffered(s) ? 'plan' : 'begin';
        host.hidden = !kind;
        if (!kind || host.dataset.kind === kind) return;
        host.dataset.kind = kind;
        const label = (key, fallback) => esc(s, tr(s, key, fallback)), way = (attr, glyph, name, text) => `<button type="button" ${attr}>${icon(glyph, 28)}<strong>${name}</strong><span>${text}</span></button>`;
        host.innerHTML = '<div class="vs-begin">' + (kind === 'place' ? `<h2>${label('stagePlaceTitle', 'Drag media onto the timeline')}</h2><p>${label('stagePlaceHint', 'Or press + on a tile in the library.')}</p>`
            : kind === 'locked' ? `<h2>${label('stageLockedTitle', 'Nothing on the timeline yet')}</h2>`
                : `<h2>${label('beginTitle', 'How should it begin?')}</h2><div>${way('data-action="upload"', 'upload', label('beginUpload', 'Upload media'), label('beginUploadHint', 'Videos, pictures and sound from this device'))}${way('data-action="browse"', 'folder', label('beginFiles', 'Choose from Files'), label('beginFilesHint', 'What is already on the server'))}${kind === 'plan' ? way('data-workspace="plan"', 'plan', label('planWithAgent', 'Plan with the agent'), label('beginPlanHint', 'An idea becomes a storyboard')) : ''}</div><p>${label('beginDrop', 'Files can also be dropped here.')}</p>`) + '</div>';
    }

    (P.regions = P.regions || {}).start = { ws: 'start', markup, mount, render: renderStart };
    Object.assign(P, { renderEmptyProject, refreshStart, renderStart, startCopy, renderPreviewEmpty, fileDrag: startFileDrag });
})();

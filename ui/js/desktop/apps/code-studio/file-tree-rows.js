    // One row of the file tree: a file, a folder, several folders that share a row, a word about a folder, or the field for a new
    // name. drawTreeRow is called for every row on each drawing, so it changes only what is different.

    // A finger has no hover. It gets one button that is always there and opens the menu.
    const TREE_HOVER = window.matchMedia('(hover: hover)');
    const treeActions = folder => (!TREE_HOVER.matches ? ['menu'] : folder ? ['rename', 'delete'] : ['rename', 'download', 'delete']);

    function treeActionLabel(action) {
        switch (action) {
            case 'rename': return `${tr('codeStudio.rename', 'Rename')} (F2)`;
            case 'download': return tr('codeStudio.download', 'Download');
            case 'delete': return `${tr('desktop.delete', 'Delete')} (${shortcutText('Delete')})`;
            default: return tr('codeStudio.moreActions', 'More');
        }
    }

    function createTreeRow(item) {
        const row = document.createElement('div');
        row.setAttribute('role', 'treeitem');
        if (item.note || item.draft) {
            row.className = `cs-row ${item.draft ? 'cs-tree-draft' : 'cs-tree-note'}`;
            return row;
        }
        const folder = item.type === 'directory';
        row.className = `cs-tree-item cs-row ${folder ? 'is-dir' : 'is-file'}`;
        row.innerHTML = `<span class="cs-tree-twisty">${folder ? csIcon('chevron-right', 12) : ''}</span>${folder ? '' : '<span class="cs-tree-badge"></span>'}
            <span class="cs-file-name cs-row-label"></span>
            <span class="cs-file-actions">${treeActions(folder).map(action => {
                const label = esc(treeActionLabel(action));
                const icon = { rename: 'rename', download: 'download', delete: 'trash', menu: 'more' }[action];
                return `<button type="button" tabindex="-1" class="cs-file-action cs-iconbtn is-small" data-file-action="${action}" title="${label}" aria-label="${label}">${csIcon(icon, 13)}</button>`;
            }).join('')}</span>`;
        return row;
    }

    // The name with the found letters marked, cut in the middle when it is long: its end tells the files apart.
    function treeNameHTML(name, hit) {
        if (!hit) return fileNameHTML(name);
        const chars = Array.from(name);
        const from = Array.from(name.slice(0, hit[0])).length;
        const to = from + Array.from(name.slice(hit[0], hit[1])).length;
        const mark = (start, end) => {
            const piece = (a, b) => esc(chars.slice(Math.max(start, a), Math.min(end, b)).join(''));
            const found = piece(from, to);
            return piece(start, from) + (found && `<mark>${found}</mark>`) + piece(to, end);
        };
        const cut = chars.length <= 22 ? chars.length : chars.length - 12;
        return cut === chars.length ? mark(0, cut) : `<span class="cs-cut-name"><span>${mark(0, cut)}</span><span>${mark(cut, chars.length)}</span></span>`;
    }

    // Folders in one row: each name can be pointed at with the menu and with files that are dragged. The last one stays readable.
    function treeLabelHTML(parts) {
        if (parts.length === 1) return treeNameHTML(parts[0].name, parts[0].hit);
        const pieces = parts.map((part, index) => `<span data-tree-part="${esc(part.path)}">${parts.length - 1 === index ? treeNameHTML(part.name, part.hit) : (part.hit ? treeNameHTML(part.name, part.hit) : esc(part.name))}</span>`);
        const slash = '<i>/</i>';
        return `<span class="cs-cut-name cs-tree-chain"><span>${pieces.slice(0, -1).join(slash)}${slash}</span>${pieces[pieces.length - 1]}</span>`;
    }

    function drawTreeRow(row, item) {
        const { depth } = item;
        const { view, tree } = state.treeView;
        const tab = item.type === 'file' && !item.note && !item.draft ? view.open.get(item.path) : null;
        const active = !!tab && tab === view.active;
        const picked = !!view.many && view.many.has(item.key);
        if (!item.note && !item.draft) setAttribute(row, 'aria-selected', picked || (active && !view.many) ? 'true' : 'false'); // The list sets its own on every drawing.
        // While somebody scrolls, the same rows are drawn over and over. Every write would cost the browser a look at the styles.
        if (row.csItem === item && row.csView === view.drawing) return;
        row.csItem = item;
        row.csView = view.drawing;
        if (row.csDepth !== depth) row.style.setProperty('--cs-depth', row.csDepth = depth);
        setAttribute(row, 'aria-level', depth + 1);
        // The guide of the folder the open file is in.
        const { guide } = view;
        const inside = guide && item.depth > guide.level && (item.path === guide.folder || TREE_MODEL.isInside(item.key.replace(/^note:/, ''), guide.folder));
        setAttribute(row, 'data-guide', inside ? '' : null);
        if (inside) row.style.setProperty('--cs-guide-level', guide.level);
        const drop = tree.drop;
        const landing = !!drop && drop !== state.currentPath && (item.path === drop || TREE_MODEL.isInside(item.path, drop));
        row.classList.toggle('is-drop', landing && item.path === drop && !item.note);
        row.classList.toggle('is-drop-inside', landing);
        if (item.note) {
            drawTreeNote(row, item);
            return;
        }
        if (item.draft) {
            drawTreeDraft(row, item);
            return;
        }
        const folder = item.type === 'directory';
        const editing = !!tree.edit && !tree.edit.saved && tree.edit.key === item.key;
        row.classList.toggle('active', active);
        row.classList.toggle('is-open', !!tab);
        row.classList.toggle('is-modified', !!tab && !!tab.modified);
        row.classList.toggle('selected', folder && state.selectedDir === item.path && item.path !== state.currentPath);
        row.classList.toggle('is-chosen', picked);
        const cut = cutInTree(item);
        row.classList.toggle('is-cut', !!cut);
        row.classList.toggle('is-cut-top', cut === 'top');
        setAttribute(row, 'aria-description', cut ? tr('codeStudio.cutState', 'Cut') : null);
        row.classList.toggle('is-menu', view.menuKey === item.key);
        row.draggable = view.canDrag && !editing;
        setAttribute(row, 'aria-current', active ? 'true' : null);
        setAttribute(row, 'aria-expanded', folder ? String(!!item.expanded) : null);
        setAttribute(row, 'aria-posinset', item.position);
        setAttribute(row, 'aria-setsize', item.count);
        setAttribute(row, 'data-file-path', item.path);
        setAttribute(row, 'data-type', item.type);
        setAttribute(row, 'title', editing ? null : item.path);
        const drawn = JSON.stringify([item.parts, editing]);
        if (row.csDrawn !== drawn) {
            row.csDrawn = drawn;
            const label = row.querySelector('.cs-file-name');
            row.classList.toggle('is-editing', editing);
            if (editing) mountTreeField(row, label, tree.edit);
            else label.innerHTML = treeLabelHTML(item.parts);
            if (!folder) drawTreeBadge(row, item.path);
        }
        drawTreeGitState(row, item, folder ? view.folderStates.get(item.path) : view.fileStates.get(item.path));
        row.querySelectorAll('[data-file-action]').forEach(button => setAttribute(button, 'aria-disabled', policyDisables(button.dataset.fileAction) ? 'true' : null));
    }

    function drawTreeBadge(row, path) {
        const badge = row.querySelector('.cs-tree-badge');
        const markup = fileBadge(path);
        if (badge && badge.csMarkup !== markup) {
            badge.csMarkup = markup;
            badge.innerHTML = markup;
        }
    }

    // The letter of a changed file. A folder has the letter of what lies in it, as long as it hides it.
    function drawTreeGitState(row, item, found) {
        const git = item.expanded ? null : found;
        setAttribute(row, 'data-git-kind', git && git.kind);
        let marker = row.querySelector('[data-git-marker]');
        if (!git) {
            if (marker) marker.remove();
            return;
        }
        if (!marker) {
            marker = document.createElement('span');
            marker.className = 'cs-git-status cs-git-marker';
            marker.dataset.gitMarker = '';
            row.querySelector('.cs-file-name').after(marker);
        }
        setText(marker, git.code);
        setAttribute(marker, 'data-git-kind', git.kind);
        setAttribute(marker, 'title', !git.count ? null : git.count === 1 ? tr('codeStudio.changedInFolderOne', '1 changed file in it')
            : tr('codeStudio.changedInFolder', '{{count}} changed files in it', { count: formatNumber(git.count) }));
    }

    function drawTreeNote(row, item) {
        const drawn = item.note + item.text;
        if (row.csDrawn === drawn) return;
        row.csDrawn = drawn;
        row.dataset.note = item.note;
        const text = {
            loading: tr('codeStudio.loadingFolder', 'Reading the folder…'),
            empty: tr('codeStudio.emptyFolder', 'Empty folder'),
            more: tr('codeStudio.filterMore', 'There are more. Type another letter.'),
            error: tr('codeStudio.folderFailed', 'Could not be read. Try again')
        }[item.note];
        row.innerHTML = `<span class="cs-tree-twisty">${item.note === 'error' ? csIcon('warning', 12) : ''}</span><span class="cs-row-label">${esc(text)}</span>`;
        setAttribute(row, 'title', item.note === 'error' ? `${text}\n${item.text}` : null);
    }

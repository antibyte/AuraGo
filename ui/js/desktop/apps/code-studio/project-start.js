    // "New project" on the start page: a card for each template and one for cloning, and below them in one line what else can be
    // opened or made. The rows of start-lists.js and these are one walk for the arrow keys, see onStartKey() in start.js. In here
    // they also go to the left and to the right.

    const START_COMMANDS = ['new-file', 'open-file-dialog', 'go-to-file', 'command-palette'];

    registerStartSection({
        id: 'open', order: 30, column: 'main',
        render(host) {
            if (!host.firstChild) {
                const id = `cs-start-open-${studioDomId()}`;
                host.innerHTML = `<h3 class="cs-start-heading" id="${id}"></h3><div class="cs-start-cards" role="group" aria-labelledby="${id}"></div>
                    <div class="cs-start-more" role="group" aria-label="${esc(tr('codeStudio.startOpen', 'Open and create'))}"></div>`;
                host.addEventListener('keydown', bind(event => onStartCardKey(event, host)));
            }
            const [heading, cards, more] = host.children;
            setText(heading, tr('codeStudio.projectTitle', 'New project'));
            const items = PROJECT_DIALOG.TEMPLATES.map(template => ({
                key: template.id, name: runText(template.card), detail: runText(template.short), reason: projectDialogReason(template), run: () => openProjectDialog({ template: template.id })
            }));
            items.push({
                key: PROJECT_CLONE, name: tr('codeStudio.projectCloneCard', 'Clone'), detail: tr('codeStudio.projectCloneShort', 'Paste a Git address'), reason: projectDialogReason(), run: () => openProjectDialog({ clone: true })
            });
            syncChildren(cards, items, () => createStartCard('cs-start-row cs-start-card', '<b></b><span></span>'), (card, item) => {
                setText(card.firstChild, item.name);
                setText(card.lastChild, item.detail);
                updateStartCard(card, { ...item, title: item.reason });
            });
            const commands = START_COMMANDS.filter(id => commandTable.has(id)).map(id => ({
                key: id, name: commandLabel(id), icon: commandTable.get(id).icon, shortcut: commandTable.get(id).shortcut, title: [commandTitle(id), commandReason(id)].filter(Boolean).join('\n'), reason: commandReason(id), run: () => runCommand(id)
            }));
            syncChildren(more, commands, ({ icon }) => createStartCard('cs-start-row cs-start-command', `${csIcon(icon, 14)}<span></span><kbd class="cs-kbd"></kbd>`), (button, item) => {
                setText(button.children[1], item.name);
                setText(button.lastChild, item.shortcut ? shortcutText(item.shortcut) : '');
                button.lastChild.hidden = !item.shortcut;
                updateStartCard(button, item);
            });
            [cards, more].forEach(group => keepOneTabStop(group, '.cs-start-row', '[tabindex="0"]'));
            return true;
        }
    });

    function createStartCard(className, markup) {
        const card = studioButton(className, () => {
            const { reason, run } = card.startItem;
            if (reason) flashStatus(reason, 4000);
            else run();
        });
        card.innerHTML = markup;
        return card;
    }

    function updateStartCard(card, item) {
        card.startItem = item;
        setAttribute(card, 'title', item.title || null);
        setAttribute(card, 'aria-disabled', item.reason ? 'true' : null);
    }

    // Left and right one after the other, up and down to what lies above or below. At the edges the page goes on.
    function onStartCardKey(event, host) {
        const from = event.target.closest('.cs-start-row');
        if (!from || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !/^Arrow/.test(event.key)) return;
        const own = Array.from(host.querySelectorAll('.cs-start-row'));
        const at = own.indexOf(from);
        let target = null;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') target = own[at + (event.key === 'ArrowRight' ? 1 : -1)];
        else {
            const place = element => element.getBoundingClientRect();
            const { left, width, top } = place(from);
            const down = event.key === 'ArrowDown';
            const beyond = own.filter(element => (down ? place(element).top > top + 2 : place(element).top < top - 2));
            const line = beyond.length ? (down ? Math.min : Math.max)(...beyond.map(element => place(element).top)) : 0;
            const middle = left + width / 2;
            const near = element => Math.abs(place(element).left + place(element).width / 2 - middle);
            target = beyond.filter(element => Math.abs(place(element).top - line) <= 2).sort((a, b) => near(a) - near(b))[0];
            if (!target) {
                // The rows before and after this section.
                const all = Array.from(state.startPage.element.querySelectorAll('.cs-start-row')).filter(element => element.getClientRects().length);
                target = all[down ? all.indexOf(own[own.length - 1]) + 1 : all.indexOf(own[0]) - 1];
            }
        }
        event.preventDefault();
        event.stopPropagation();
        if (!target) return;
        target.focus();
        keepOneTabStop(target.parentElement, '.cs-start-row', '.cs-start-row');
    }

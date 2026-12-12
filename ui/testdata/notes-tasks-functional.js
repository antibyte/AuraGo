async () => {
    const app = NotesApp.instances.get('test'), root = document.querySelector('.vd-notes-app');
    const find = sel => root.querySelector(sel);
    const check = (ok, msg) => { if (!ok) throw Error(msg); };
    const until = async (fn, msg) => {
        for (let n = 0; n < 240; n++) {
            if (fn()) return;
            await new Promise(resolve => setTimeout(resolve, 25));
        }
        throw Error(msg + ' ' + find('[data-notice-text]').textContent + ' ' + errors.join('\n'));
    };
    const dir = 'Documents/Notes/', home = dir + 'Garten.md', other = dir + 'Projekte/Markt.md';
    const today = NotesTemplates.formatDate(new Date(), 'YYYY-MM-DD'), shift = n => NotesTemplates.shiftDay(today, n);
    const write = async (path, content, version) => {
        const response = await fetch('/api/desktop/notes?path=' + encodeURIComponent(path), {
            method:'PUT', headers:{'Content-Type':'application/json', [version ? 'If-Match' : 'If-None-Match']:version || '*'},
            body:JSON.stringify({path, content})
        });
        check(response.ok, 'Fixture write failed');
        return response.json();
    };
    const panel = sel => find('.notes-tasks ' + sel);
    const task = text => [...root.querySelectorAll('.notes-task-row')].find(row => row.querySelector('.notes-task-label').textContent === text);
    const input = (el, text) => { el.value = text; el.dispatchEvent(new Event('input',{bubbles:true})); };
    const reset = async () => { if (app.editor.sourceMode) await app.act('source'); };
    const keyboard = (target, key, shiftKey=false) => target.dispatchEvent(new KeyboardEvent('keydown', {key,ctrlKey:true,shiftKey,bubbles:true,cancelable:true}));
    await app.act('closePanel');
    await app.act('dismiss');
    if (app.graphOpen) await app.act('graphClose');
    await app.session.save();
    const project = await write(other, '# Wochenmarkt\n\n#garten\n\n- [ ] Kräuter kaufen @' + today + '\n');
    await write(dir + 'Templates/Probe.md', '#garten\n\n- [ ] Template placeholder');
    await write(home, '---\nowner: Opaque\ntags: [garten]\n---\n# Garten im Frühling\n\n## Auf dem Balkon\n\n' +
        '- [x] Erde vorbereiten\n- [ ] Töpfe ausmessen @' + shift(-1) + '\n- [ ] Tomaten säen @' + today +
        '\n- [ ] Minze umtopfen @' + shift(4) + '\n- [ ] Rankhilfe bauen\n\n## Im Hof\n\n- [ ] Rankhilfe bauen\n');
    await app.index.load();
    root.classList.remove('notes-hide-library');
    app.sidebar.setTab('files');
    const tree = () => find('.notes-tree-row[data-path="' + home + '"]');
    await until(tree, 'No project in library');
    tree().click();
    await until(() => app.path === home, 'Open garden note');
    await reset();
    check(!app.editor.sourceMode, 'Expected rich mode');
    check(find('[data-task-status] span:last-child').textContent === '1/6', 'Wrong task counter');
    check(find('.notes-statusbar>span[data-count]').textContent.includes('Wörter') && find('[data-backlinks]').textContent.includes('Rückverweise'), 'Counters must stay independent');
    await app.act('outgoing');
    const suggested = find('.notes-related-row');
    check(suggested && suggested.textContent.includes('Wochenmarkt') && suggested.textContent.includes('#garten'), 'Show reason for link suggestion');
    const before = app.editor.content();
    suggested.querySelector('.notes-related-insert').click();
    check(app.editor.content().includes('[[Markt]]') && !find('.notes-related-row'), 'Insert a suggested link exactly once');
    await app.act('undo');
    check(app.editor.content() === before, 'Undo link suggestion');
    await app.act('closePanel');
    keyboard(app.editor.view.dom, 'k', true);
    check(panel('[data-group=overdue]') && panel('[data-group=today]') && panel('[data-group=future]'), 'Missing task dates');
    panel('[data-filter=task_today]').click();
    check(task('Töpfe ausmessen') && task('Tomaten säen') && !task('Minze umtopfen'), 'Today must include overdue tasks');
    panel('[data-filter=task_open]').click();
    const row = () => [...root.querySelectorAll('[data-group=undated] .notes-task-row')].at(-1);
    const original = app.editor.content();
    row().querySelector('input').click();
    await until(() => app.editor.tasks()[5]?.done, 'Toggle duplicate in rich editor');
    check(!app.editor.tasks()[4].done && app.session.dirty, 'Wrong duplicate changed');
    await app.act('undo');
    check(app.editor.content() === original, 'Rich task undo changed Markdown');
    await until(() => !!row(), 'No task after undo');
    await app.act('source');
    row().querySelector('input').click();
    await until(() => app.editor.tasks()[5]?.done, 'Toggle in source editor');
    check(app.editor.content() === original.slice(0, original.lastIndexOf('[ ]')) + original.slice(original.lastIndexOf('[ ]')).replace('[ ]','[x]'), 'Source toggle must edit one character');
    await app.act('undo');
    check(app.editor.content() === original, 'Source undo changed Markdown');
    const field = panel('[data-capture]');
    input(field, 'Werkzeug pflegen');
    panel('form').requestSubmit();
    check(app.editor.content().endsWith('- [ ] Werkzeug pflegen'), 'Source quick capture');
    await app.act('undo');
    check(app.editor.content() === original, 'Undo source capture');
    await reset();
    row().querySelector('button').click();
    await until(() => app.editor.selection().from > app.editor.tasks()[5].rich.pos, 'Jump to exact duplicate');
    keyboard(app.editor.view.dom, 'Enter');
    check(app.editor.tasks()[5].done, 'Ctrl+Enter missed the current item');
    panel('[data-filter=task_done]').click();
    check(task('Rankhilfe bauen') && task('Erde vorbereiten'), 'Completed filter');
    const capture = panel('[data-capture]');
    input(capture, 'Pflanzplan zeichnen');
    panel('[data-day=tomorrow]').click();
    panel('form').requestSubmit();
    check(app.editor.content().includes('Pflanzplan zeichnen @' + shift(1)), 'Quick capture with date');
    check(!NotesEditor.needsSource(app.editor.content()), 'Appending introduced unsupported Markdown ' + app.editor.content());
    check(app.editor.content().includes('owner: Opaque'), 'Task edit changed metadata');
    await app.session.save();
    await app.index.load();
    panel('[data-scope=all_notes]').click();
    check(!task('Template placeholder') && task('Kräuter kaufen'), 'All notes scope or template exclusion');
    const query = panel('[data-query]');
    input(query, 'Wochenmarkt Kräuter');
    check(task('Kräuter kaufen') && !task('Pflanzplan zeichnen'), 'Cross-note filter');
    await write(other, project.content + '\n- [ ] Brot holen\n', project.version);
    task('Kräuter kaufen').querySelector('input').click();
    await until(() => app.path === other && find('[data-notice-text]').textContent.includes('geändert'), 'Reject stale task');
    check(!app.editor.tasks()[0].done && !app.session.dirty, 'Stale task changed a newer note');
    await app.act('dismiss');
    await app.index.load();
    input(query, '');
    task('Tomaten säen').querySelector('input').click();
    await until(() => app.path === home && app.editor.tasks()[2].done, 'Cross-note toggle');
    check(app.editor.tasks()[5].done && app.editor.tasks()[6].text.includes('Pflanzplan'), 'Task edits lost after reopen');
    check(!app.editor.sourceMode, 'Reopened in source mode after task edits');
    await app.act('undo');
    await app.session.save();
    await app.index.load();
    await until(() => !!task('Tomaten säen') && find('[data-task-status]').textContent.includes('2/7'), 'Refresh after undo');
    const locked = await NotesEditor.create(document.createElement('div'), {content:'- [ ] Protected', readonly:true, tr:key=>key, changed:()=>{throw Error('Readonly task changed');}});
    check(!locked.useTask(locked.tasks()[0],true) && !locked.appendTask('No') && !locked.toggleTaskAtCursor(), 'Read-only bypass');
    await locked.destroy();
    window.checkTaskLayout = () => {
        const panel = find('.notes-right');
        for (const el of [root, panel, find('.notes-panel-content'), find('.notes-statusbar'), find('.notes-tabs')]) {
            check(el.scrollWidth <= el.clientWidth + 2, 'Overflow ' + el.className + ' ' + el.scrollWidth + '/' + el.clientWidth);
        }
        check(panel.getBoundingClientRect().right <= innerWidth + 1, 'Offscreen tasks');
    };
    window.checkTaskLayout();
    const viewport = document.createElement('meta');
    viewport.name = 'viewport';
    viewport.content = 'width=device-width, initial-scale=1';
    document.head.append(viewport);
    window.finishTaskChecks = async () => {
        task('Tomaten säen').querySelector('button').click();
        await until(() => find('[data-right]').hidden, 'Narrow jump should reveal the editor');
        viewport.remove();
        check(!errors.length, 'Browser errors ' + errors.join('\n'));
    };
    return {checked:true, progress:panel('[data-progress]').textContent};
}

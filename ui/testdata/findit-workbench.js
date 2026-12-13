async () => {
    const { app, FindItModel: model } = window;
    const host = app.host;
    const assert = (ok, message) => { if (!ok) throw new Error(message); };
    const wait = async (predicate, label) => {
        const deadline = performance.now() + 12000;
        while (!predicate()) {
            if (performance.now() > deadline) throw new Error('Timed out: ' + label + ' ' + app.error);
            await new Promise(resolve => setTimeout(resolve, 25));
        }
    };
    const idle = () => !app.busy && !app.actionBusy;
    const find = selector => host.querySelector(selector);
    const click = selector => {
        const target = find(selector);
        assert(target && !target.disabled, 'Unavailable: ' + selector);
        target.click();
    };
    const input = (selector, value) => {
        const field = find(selector);
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const create = (entity, data) => model.command({ operation: 'create', entity, data });
    const room = await create('locations', { name: 'Elektronikwerkstatt', kind: 'room' });
    const tray = await create('locations', { name: 'Widerstände', kind: 'drawer', parent_id: room.id });
    const parts = [];
    for (const [part, resistance, hand] of [['RC0603-1K', 1000, '15'], ['RC0603-4K7', 4700, '4'], ['RC0603-10K', 10000, '26']]) {
        const record = await create('items', {
            name: 'Chipwiderstand ' + resistance / 1000 + ' kΩ', manufacturer: 'Yageo', part_number: part,
            category: 'electronic_component', template_id: 'resistor', package_family: '0603', unit: 'piece',
            properties: { resistance_ohms: resistance, tolerance_pct: 1 }, minimum_stock: '5',
            datasheet_urls: ['https://example.test/' + part + '.pdf']
        });
        await model.command({ operation: 'stock', entity: 'items', data: { kind: 'receive', item_id: record.id, location_id: tray.id, quantity: hand } });
        parts.push(record);
    }
    const [first, second, third] = parts;
    click('[data-action="refresh"]');
    await wait(() => idle() && app.rows.some(row => row.id === first.id), 'refresh after receiving parts');
    assert(host.querySelectorAll('[data-action="new-item"]').length === 1, 'Duplicate new item actions');
    assert(find('.fi-warn-mark'), 'Low stock lacks a non-color indicator');
    click('.fi-options summary');
    assert(find('.fi-options[open]'), 'Workbench menu did not open');
    find('.fi-options summary').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert(!find('.fi-options[open]') && document.activeElement === find('.fi-options summary'), 'Escape must restore menu focus');

    const otherHost = document.createElement('div');
    otherHost.style.cssText = 'position:fixed;left:-2000px;width:750px;height:660px';
    document.body.append(otherHost);
    const other = FindItApp.render(otherHost, 'favorites-window', window.findItContext);
    const star = `[data-favorite="${first.id}"]`;
    try {
        await wait(() => other.status && !other.busy && otherHost.querySelector(star), 'second workbench');
        click(star);
        await wait(() => idle() && find(star)?.getAttribute('aria-pressed') === 'true', 'shared favorite');
        assert(!app.selected, 'Star selected a row');
        otherHost.querySelector(star).click();
        await wait(() => !other.busy && !!other.error && otherHost.querySelector(star)?.getAttribute('aria-pressed') === 'true', 'conflict reload');
        other.status = { ...other.status, can_write: false, readonly: true }; other.draw();
        assert(otherHost.querySelector(star).disabled, 'Read-only favorite can change');
        otherHost.querySelector('[data-action="favorites"]').click();
        await wait(() => other.total === 1 && other.rows[0].id === first.id, 'read-only shared filter');
        assert(!otherHost.querySelector('[data-compare]').disabled, 'Comparison unavailable for readers');
    } finally { FindItApp.dispose(other.windowId); otherHost.remove(); }

    click('[data-mode="tiles"]');
    click(`[data-favorite="${second.id}"]`);
    await wait(() => idle() && app.rows.some(row => row.id === second.id && row.favorite), 'tile favorite');
    click('[data-action="favorites"]');
    await wait(() => app.total === 2, 'two favorites');
    input('[data-search]', '4k7');
    await wait(() => app.total === 1 && app.rows[0].id === second.id, 'favorite and engineering search');
    click(`[data-select-item="${second.id}"]`);
    await wait(() => idle() && app.selected?.id === second.id, 'favorite detail');
    click('.fi-detail-actions [data-action="item-menu"]');
    await wait(() => find('dialog[open] [data-menu-action="edit-item"]'), 'working detail menu');
    click('dialog[open] [data-close]');
    click('.fi-detail-actions [data-favorite]');
    await wait(() => idle() && !app.total && !app.selectedId, 'unstar last visible favorite');
    click('[data-action="clear-filters"]');
    await wait(() => app.total > app.limit && !app.queryText && !app.favoritesOnly, 'reset search');
    click(`[data-compare="${first.id}"]`);
    click('[data-mode="list"]');
    click('[data-page="next"]');
    await wait(() => app.rows.length && !app.rows.some(row => row.id === first.id), 'second page');
    const remote = app.rows[0];
    click(`[data-compare="${remote.id}"]`);
    assert(!find('[data-action="compare-open"]').disabled, 'Cross-page selection lost');
    click('[data-action="compare-open"]');
    await wait(() => find('.fi-compare-scroll td'), 'mixed comparison');
    assert(find('.fi-compare-scroll .fi-unknown'), 'Missing values must be explicit');
    click('dialog[open] [data-close]');
    click('[data-page="prev"]');
    await wait(() => app.rows.some(row => row.id === first.id), 'first page');
    for (const part of [second, third]) click(`[data-compare="${part.id}"]`);
    assert(find('.fi-row-actions [data-compare][aria-pressed="false"]').disabled, 'Fifth item not blocked');
    click('[data-action="compare-open"]');
    await wait(() => find('.fi-compare-scroll td'), 'comparison grid');
    assert(host.querySelectorAll('.fi-compare-scroll thead th').length === 5, 'Expected four columns plus field names');
    assert(find('.fi-compare-scroll a') && find('.fi-compare-scroll').textContent.includes('4700'), 'Datasheets and typed properties');
    click('[data-differences]');
    assert([...host.querySelectorAll('.fi-compare-scroll .is-same')].every(row => !row.getClientRects().length), 'Equal fields not hidden');
    click('dialog[open] [data-close]');
    click('[data-action="compare-clear"]');
    assert(!find('.fi-compare-bar'), 'Compare bar not cleared');

    input('[data-search]', 'Chipwiderstand');
    await wait(() => app.total === 3, 'workbench search');
    await FindItApp.open(app.windowId, { location_id: room.id });
    assert(host.querySelectorAll('[data-location-item]').length === 3, 'Location deep link must show nested inventory');
    click('[data-location-scope="direct"]');
    await wait(() => find('[data-action="create-here"]'), 'empty direct location');
    click(`.fi-subplaces [data-select-location="${tray.id}"]`);
    await wait(() => idle() && find('[data-location-item]'), 'child location');
    input('[data-contents-search]', '4k7');
    await wait(() => host.querySelectorAll('[data-location-item]').length === 1, 'location search');
    assert(find('[data-location-item]').dataset.locationItem === second.id, 'Wrong filtered location item');
    click('[data-location-item]');
    await wait(() => idle() && app.view === 'items' && app.selected?.id === second.id, 'open item from location');
    click('[data-action="back-location"]');
    await wait(() => idle() && find('[data-contents-search]')?.value === '4k7' && find('[data-location-item]'), 'return with scope and query');
    click('.fi-place-path [data-select-location]');
    await wait(() => idle() && app.locationSelected?.id === room.id && find('[data-location-item]'), 'parent breadcrumb');
    click('[data-view="items"]');
    await wait(() => idle() && app.queryText === 'Chipwiderstand' && app.total === 3, 'preserved workbench search');
    await app.openItem(second.id);
    for (const part of [first, second]) click(`.fi-row-actions [data-compare="${part.id}"]`);
    click('[data-action="compare-open"]');
    await wait(() => find('.fi-compare-scroll .is-same'), 'equal fields in the resistor comparison');
    click('[data-differences]');
    assert(!find('.fi-compare-scroll .is-same').getClientRects().length, 'Same fields still visible');
    assert(find('.fi-compare-scroll .is-different').getClientRects().length, 'Differing fields disappeared');
    click('dialog[open] [data-close]');
    window.findItReview = { room: room.id, first: first.id, second: second.id };
    return 'Shared favorites, stale writer, read-only, scoped contents and cross-page comparison';
}

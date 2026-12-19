/* Docker Manager map: the Map section (hosts, stacks, ports and shared networks as a graph) and the "Map" tab of the stack pane. A classic
   script (window.DockerManagerMap) with no DOM work at load. FOUNDATION STUB: it registers the section object and the mount of the tab and
   shows a heading. create(deps) gets the deps of docker-manager.js (see "sections" there) and returns a section object
   {id, html, patch, live, loads, action, key, dispose} plus mount(el, {hostId, stack, name, key}) -> {update(opts), dispose()}, which panes.js
   calls for the stack pane tab; mount() is also available without create() as window.DockerManagerMap.mount. */
(function () {
    'use strict';

    function mount(el, opts, deps) {
        const t = deps && deps.t ? deps.t : key => key, esc = deps && deps.esc ? deps.esc : value => String(value);
        let current = opts || {};
        const paint = () => { el.innerHTML = '<div class="dm-map-stub"><h3 class="dm-map-title">' + esc(t('nav_map')) + (current.name ? ' · ' + esc(current.name) : '') + '</h3></div>'; };
        paint();
        return { update(next) { current = next || current; }, dispose() { el.replaceChildren(); } };
    }

    function create(deps) {
        const { t, esc } = deps;
        return {
            id: 'map',
            html: () => '<div class="dm-map"><h2 class="dm-map-title">' + esc(t('nav_map')) + '</h2></div>',
            patch() {},
            live() {},
            loads: () => ({}),
            action: () => false,
            key: () => false,
            mount: (el, opts) => mount(el, opts, deps),
            dispose() {}
        };
    }

    window.DockerManagerMap = { create, mount };
})();

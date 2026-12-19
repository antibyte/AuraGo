/* Docker Manager overview: the cockpit section (KPI tiles, needs attention, fleet grid, stack cards, activity). A classic script
   (window.DockerManagerOverview) with no DOM work at load. FOUNDATION STUB: it registers a section object and shows its heading; the
   real section follows with the overview task. create(deps) gets the deps of docker-manager.js (see "sections" there) and returns
   {id, html(snap), patch(el, snap), live(el, keys), loads(el), action(name, el, event), key(event), dispose()}. */
(function () {
    'use strict';

    function create(deps) {
        const { t, esc } = deps;
        return {
            id: 'overview',
            html: () => '<div class="dm-ov"><h2 class="dm-ov-title">' + esc(t('nav_overview')) + '</h2></div>',
            patch() {},
            live() {},
            loads: () => ({}),
            action: () => false,
            key: () => false,
            dispose() {}
        };
    }

    window.DockerManagerOverview = { create };
})();

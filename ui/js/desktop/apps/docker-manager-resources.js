/* Docker Manager resources: the Images, Volumes and Networks sections. A classic script (window.DockerManagerResources) with no DOM work at
   load. FOUNDATION STUB: it registers one section object per kind and shows a heading. create(deps) gets the deps of docker-manager.js (see
   "sections" there) and returns {images, volumes, networks}, each {id, html(snap), patch(el, snap), live(el, keys), loads(el),
   action(name, el, event), key(event), dispose()}. The data comes from deps.store.state.resources[kind][hostId] = {items, loading, error, at}
   (store.loadResources / store.ensureResources) and the "used by" joins of DockerManagerInsight.usage. */
(function () {
    'use strict';

    function section(kind, deps) {
        const { t, esc } = deps;
        return {
            id: kind,
            html: () => '<div class="dm-res" data-kind="' + kind + '"><h2 class="dm-res-title">' + esc(t('nav_' + kind)) + '</h2></div>',
            patch() {},
            live() {},
            loads: () => ({}),
            action: () => false,
            key: () => false,
            dispose() {}
        };
    }

    function create(deps) {
        return { images: section('images', deps), volumes: section('volumes', deps), networks: section('networks', deps) };
    }

    window.DockerManagerResources = { create };
})();

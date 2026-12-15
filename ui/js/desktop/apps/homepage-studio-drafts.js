/* Local draft recovery (filled in by the drafts task). */
(function () {
    'use strict';
    function create(ed) {
        return {
            schedule() {},
            clear(siteId, page) {},
            offer(siteId, page, loaded) { return Promise.resolve(null); }
        };
    }
    window.HomepageStudioDrafts = { create };
})();

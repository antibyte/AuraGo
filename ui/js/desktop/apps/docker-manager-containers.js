/* Docker Manager containers: the helpers of the container table and the container drawer (sorting, selection, bulk runs, the drawer's
   overview with its charts). A classic script (window.DockerManagerContainers) with no DOM work at load. FOUNDATION STUB: the Containers
   section itself is still painted by docker-manager.js; this module only registers the helper object the root consults.
   create(deps) gets the deps of docker-manager.js (see "sections" there) and returns {action(name, el, event) -> bool, key(event) -> bool, dispose()}.
   The root offers it every data-action it does not know (after the active section) and every key press (after the active section). */
(function () {
    'use strict';

    function create() {
        return { action: () => false, key: () => false, dispose() {} };
    }

    window.DockerManagerContainers = { create };
})();

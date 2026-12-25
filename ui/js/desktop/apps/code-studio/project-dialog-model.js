/* The rules of the dialog for a new project: templates, names, folders, and which field an error of the server belongs to. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioProjectDialog = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});

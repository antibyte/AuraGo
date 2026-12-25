/* What to ask before a desktop app of the workspace is published: publishPlan(review) -> { ask, isFirst, rows, agreed }. review
   is the answer of GET /projects/publish, agreed the list of permissions to send. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioPublish = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});

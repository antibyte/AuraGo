// The findings of a review: at which lines they stand after an edit, and how they are listed. Pure functions, see
// review-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioReviewModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});

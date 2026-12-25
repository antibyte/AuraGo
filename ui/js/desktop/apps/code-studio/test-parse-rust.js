/* Reads the text of cargo test: the format 'rust-text' of test-events.js, where the events are described. */
(function (events) {
    'use strict';

    if (!events) return;
})(typeof window !== 'undefined' ? window.CodeStudioTestEvents : require('./test-events.js'));

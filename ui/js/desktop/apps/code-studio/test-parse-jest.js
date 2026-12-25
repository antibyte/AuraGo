/* Reads the report of vitest and jest behind its marker: the format 'jest-json' of test-events.js, where the events are described. */
(function (events) {
    'use strict';

    if (!events) return;
})(typeof window !== 'undefined' ? window.CodeStudioTestEvents : require('./test-events.js'));

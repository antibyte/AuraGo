/* Start page of Code Studio: what the state of Git says in one sentence. No DOM access and no texts. Runs in the code-studio bundle (window.CodeStudioStartModel) and under node (start-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioStartModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MAX_FACTS = 3;

    function count(value) { return Math.max(0, Math.floor(Number(value) || 0)); }

    // What the sentence tells, the most urgent first: [{ id, count }]. Nothing to tell gives one fact: 'pushed', 'committed'
    // when there is no place to push to, 'no-git', or 'unknown'.
    // git: { isRepo, changes, conflicts, ahead, behind, published, remote }. isRepo is null while nobody has asked Git yet.
    function gitFacts(git) {
        if (!git || git.isRepo === null || git.isRepo === undefined) return [{ id: 'unknown', count: 0 }];
        if (!git.isRepo) return [{ id: 'no-git', count: 0 }];
        const conflicts = count(git.conflicts);
        const facts = [
            { id: 'conflicts', count: conflicts },
            { id: 'push', count: git.published ? count(git.ahead) : 0 },
            { id: 'unpublished', count: git.remote && !git.published ? 1 : 0 },
            { id: 'pull', count: count(git.behind) },
            { id: 'changed', count: Math.max(0, count(git.changes) - conflicts) }
        ].filter(fact => fact.count > 0).slice(0, MAX_FACTS);
        return facts.length ? facts : [{ id: git.published ? 'pushed' : 'committed', count: 0 }];
    }

    // The number as a word, when the language has a list of words from two to twelve. Languages in which the word depends on
    // what is counted have none and show the digits.
    function numberWord(value, list) {
        const words = String(list || '').split(',').map(word => word.trim());
        return words.length === 11 && words[value - 2] || '';
    }

    function capitalize(text, language) {
        const [first = ''] = String(text || '');
        // In Greek the rule of the language is made for words in capitals only, and takes the accent away.
        return first ? (/^el\b/i.test(language) ? first.toUpperCase() : first.toLocaleUpperCase(language || undefined)) + text.slice(first.length) : '';
    }

    return { gitFacts, numberWord, capitalize };
});

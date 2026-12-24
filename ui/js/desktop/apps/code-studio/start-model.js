/* Start page of Code Studio: what the state of Git says in one sentence, and the tasks that stand in the code. No DOM access
   and no texts. Runs in the code-studio bundle (window.CodeStudioStartModel) and under node (start-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioStartModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MAX_FACTS = 3;
    // For the search of the server, which knows POSIX expressions only. taskOf() sorts out what is no task.
    const TASK_QUERY = 'TODO|FIXME';
    const TASK_LIMIT = 200;
    const MAX_TASK_TEXT = 200;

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
        return first ? first.toLocaleUpperCase(language || undefined) + text.slice(first.length) : '';
    }

    // The task in a line of code: { tag, text }, or null. It has to stand in a comment or a list, so that a variable or a
    // text with this name is none.
    const TASK = /(?:\/\/|#|\/\*|^\s*[*+-]\s|<!--|--|;|%|"""|'''|^\s*(?:REM|')\s)(?:[^\w]*|.*[\s([*])(TODO|FIXME)(?![\w-])(?:\([^)]*\))?\s*[:\-\u2013\u2014]?\s*(.*)$/;

    function taskOf(line) {
        const match = TASK.exec(String(line || '').slice(0, 2000));
        if (!match) return null;
        const text = match[2].replace(/\s*(?:\*\/|-->|"""|''')\s*$/, '').trim();
        return text ? { tag: match[1], text: text.slice(0, MAX_TASK_TEXT) } : null;
    }

    // results: [{ path, line, preview }] of the search. The files used last come first, the rest stays in its order.
    function tasksOf(results, recent) {
        const rank = new Map((recent || []).map((path, index) => [path, index]));
        const place = task => (rank.has(task.path) ? rank.get(task.path) : rank.size);
        return (Array.isArray(results) ? results : [])
            .map(hit => (hit && hit.path ? Object.assign({ path: hit.path, line: Math.max(1, Number(hit.line) || 1) }, taskOf(hit.preview)) : null))
            .filter(task => task && task.tag)
            .map((task, index) => ({ task, index }))
            .sort((a, b) => place(a.task) - place(b.task) || a.index - b.index)
            .map(({ task }) => task);
    }

    return { TASK_QUERY, TASK_LIMIT, gitFacts, numberWord, capitalize, taskOf, tasksOf };
});

/* Which part of a session names files. The arrangement of a window says nothing about anybody and is needed before the first
   thing is drawn, so it stays readable. The tabs, folders, comparisons and files used last are locked, see sealed-values.js.
   Pure functions, tested in session-names-model.test.cjs. Runs in the code-studio bundle (window.CodeStudioSessionNames).

     split(sessions)              { open, names }: both by the key of the record
     join(open, names)            the sessions again. A record that has its tabs itself is from an older build and newer
     late(names, stored)          the names are known only now, and windows have written some of their own meanwhile: what
                                  they have wins, unless it is nothing
     rebase(before, own, theirs)  two pages have changed the same thing, which was "before": what this page has changed goes
                                  into what the other one has written. Two levels deep, so by record and part of a record */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioSessionNames = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const NAMES = ['openTabs', 'pinnedTabs', 'activeTabIndex', 'recentFiles', 'beside', 'asText', 'folders', 'diffs', 'split'];

    const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
    const records = value => Object.entries(isObject(value) ? value : {}).filter(([, record]) => isObject(record));

    function split(sessions) {
        const [open, names] = [{}, {}];
        records(sessions).forEach(([key, session]) => {
            const parts = Object.entries(session);
            open[key] = Object.fromEntries(parts.filter(([name]) => !NAMES.includes(name)));
            names[key] = Object.fromEntries(parts.filter(([name]) => NAMES.includes(name)));
        });
        return { open, names };
    }

    function join(open, names) {
        const known = isObject(names) ? names : {};
        return Object.fromEntries(records(open).map(([key, session]) => [key, 'openTabs' in session || !isObject(known[key]) ? session : { ...session, ...known[key] }]));
    }

    const isEmpty = names => !['openTabs', 'beside', 'diffs', 'folders'].some(name => Array.isArray(names[name]) && names[name].length);

    function late(names, stored) {
        const result = { ...(isObject(stored) ? stored : {}) };
        records(names).forEach(([key, own]) => {
            const before = isObject(result[key]) ? result[key] : own;
            const recent = before === own ? [] : [...(own.recentFiles || []), ...(before.recentFiles || [])];
            result[key] = { ...(isEmpty(own) ? before : own), ...(recent.length ? { recentFiles: recent } : {}) };
        });
        return result;
    }

    function rebase(before, own, theirs, depth = 2) {
        const [old, mine, other] = [before, own, theirs].map(value => (isObject(value) ? value : {}));
        const result = { ...other };
        new Set([...Object.keys(old), ...Object.keys(mine)]).forEach(name => {
            if (JSON.stringify(old[name]) === JSON.stringify(mine[name])) return;
            if (!(name in mine)) delete result[name];
            else result[name] = depth > 1 && isObject(mine[name]) && isObject(other[name]) ? rebase(old[name], mine[name], other[name], depth - 1) : mine[name];
        });
        return result;
    }

    return { NAMES, split, join, late, rebase };
});

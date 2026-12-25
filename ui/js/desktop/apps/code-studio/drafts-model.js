/* The rules for drafts: when an unsaved text is written, which drafts have to go, and which ones nobody has on screen. Pure functions, without storage and without DOM. Runs in the code-studio bundle (window.CodeStudioDraftsModel)
   and under node (drafts-model.test.cjs). The storage and the tabs are in drafts.js.

   A draft: { key, kind: 'file' | 'commit' | 'aura', workspace, path, page, sha, eol, mixed, at, size, id }. page is the tab of the
   browser, so that two of them with the same file do not write over each other. sha, eol and mixed belong to the version on
   disk that the text comes from. id is another one for every write: who wants to delete a draft has to name the one he has
   written or read, so that no window deletes what another one wrote later. The text is stored beside it. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDraftsModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MAX_TOTAL = 50 * 1024 * 1024;
    const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
    const REST_MS = 1000; // A pause in typing.
    const BUSY_MS = 5000; // Somebody who never pauses.

    // Ids of workspaces and pages have no "|"; a path may have one, so it stands last.
    function keyOf(kind, workspace, page, path) { return [kind, workspace, page, path].join('|'); }

    // How long the next write waits. since: the time of the first change that is in no draft yet.
    function delay(since, now) { return Math.max(0, Math.min(REST_MS, since + BUSY_MS - now)); }

    // The keys that go: what is too old, then the oldest ones until the rest fits. held: what others take of the room.
    function leaving(drafts, now, held = 0, limit = MAX_TOTAL) {
        const old = drafts.filter(draft => !(now - draft.at < MAX_AGE_MS));
        const rest = drafts.filter(draft => !old.includes(draft)).sort((a, b) => b.at - a.at);
        let sum = held;
        return [...old, ...rest.filter(draft => (sum += draft.size) > limit)].map(draft => draft.key);
    }

    // Which draft is the text of which path, when nobody has them on screen any more: { chosen, older }. The one of this page
    // comes first, because this page showed it before it was loaded again. Among the others the text typed last wins. older are
    // those that it replaces; one that was typed after the chosen one stays for later.
    function choose(drafts, page) {
        const byPath = new Map();
        for (const draft of [...drafts].sort((a, b) => (b.page === page) - (a.page === page) || b.at - a.at)) {
            if (!byPath.has(draft.path)) byPath.set(draft.path, draft);
        }
        const chosen = [...byPath.values()];
        return { chosen, older: drafts.filter(draft => draft.at < byPath.get(draft.path).at) };
    }

    // What a page that was left has put into localStorage: [{ draft, text }]. Anything else there is ignored.
    function parseLeft(value) {
        let items = null;
        try { items = JSON.parse(value); } catch (_) { /* not ours */ }
        const isDraft = draft => !!draft && ['key', 'kind', 'workspace', 'path', 'page', 'id'].every(name => typeof draft[name] === 'string')
            && Number.isFinite(draft.at) && Number.isFinite(draft.size) && draft.key === keyOf(draft.kind, draft.workspace, draft.page, draft.path);
        return Array.isArray(items) ? items.filter(item => !!item && typeof item.text === 'string' && isDraft(item.draft)) : [];
    }

    return { MAX_TOTAL, MAX_AGE_MS, REST_MS, BUSY_MS, keyOf, delay, leaving, choose, parseLeft };
});

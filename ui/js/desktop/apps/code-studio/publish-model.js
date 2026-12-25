/* What to ask before a desktop app of the workspace is published. The answer of GET /projects/publish becomes one plan, and the
   plan is everything there is: the dialog draws its rows, and the request sends its list. Whatever is in the list is in a
   row, so nobody agrees to something they have not seen.
     publishPlan(review, asked)    { ask, isFirst, rows, known, agreed }, or null for an answer that says nothing about permissions
       ask       whether the user has to agree
       isFirst   the app was never published
       rows      what the user agrees to, and known what the app was allowed before: { ids, label, name, icon, isNew }. Permissions
                 that mean the same are one row. A permission nobody knows has label null and its name
       agreed    the permissions to send
     asked: the list the user has already agreed to, when the server found more in the meantime
     appTitle(review)              the name of the app as one short, harmless line
     wasPublished(...)             whether a publication whose answer was lost took place
   Everything in a manifest comes from its author, who may be a stranger. Pure functions without DOM access. Runs in the
   code-studio bundle (window.CodeStudioPublish, behind run-model.js) and under node (publish-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioRuns);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioPublish = api;
})(typeof window !== 'undefined' ? window : null, RUNS => {
    'use strict';

    // In the order of what they can do to the files of the user. The desktop has two names for the same right.
    const RIGHTS = [
        { ids: ['files:write', 'filesystem:write'], icon: 'edit', name: 'files_write', text: 'Create and change your files on the desktop' },
        { ids: ['files:read', 'filesystem:read'], icon: 'eye', name: 'files_read', text: 'Read your files on the desktop' },
        { ids: ['widgets:write'], icon: 'layout', name: 'widgets_write', text: 'Add and change widgets on the desktop' },
        { ids: ['apps:open'], icon: 'external', name: 'apps_open', text: 'Open other apps' },
        { ids: ['notifications'], icon: 'info', name: 'notifications', text: 'Show notifications' }
    ];
    // What nobody sees, and all kinds of quotation marks. One of them is the apostrophe of a name.
    const UNSEEN = /[\p{Cf}\p{Cs}\p{DI}]/gu;
    const QUOTES = /["\p{Pi}\p{Pf}„‚「」『』〝〞〟｢｣＂]/gu;
    const APOSTROPHE = String.fromCharCode(0x2019);
    const CLOCK_MS = 2500; // How far the clock of the page may be wrong, see noteServerTime() in runs.js.

    function rowsOf(agreed, fresh) {
        const isNew = ids => ids.some(id => fresh.includes(id));
        const unknown = agreed.filter(id => !RIGHTS.some(right => right.ids.includes(id)))
            .map(id => ({ ids: [id], label: null, name: plainLine(id) || '?', icon: 'warning', isNew: isNew([id]) }));
        const known = RIGHTS.map(right => ({ ...right, ids: right.ids.filter(id => agreed.includes(id)) })).filter(right => right.ids.length)
            .map(({ ids, icon, name, text }) => ({ ids, label: { key: 'codeStudio.appPermission_' + name, text }, name: '', icon, isNew: isNew(ids) }));
        const rows = [...unknown, ...known];
        return [...rows.filter(row => row.isNew), ...rows.filter(row => !row.isNew)];
    }

    function publishPlan(review, asked = null) {
        if (!review || !Array.isArray(review.permissions)) return null;
        const list = value => (Array.isArray(value) ? value.map(String) : []);
        const isFirst = !Array.isArray(review.previous_permissions);
        const before = list(review.previous_permissions);
        const said = list(review.new_permissions);
        const agreed = Object.freeze(Array.from(new Set([...list(review.permissions), ...said])));
        // Either side can call it new: the server, or the comparison with what it allowed before.
        const open = agreed.filter(id => said.includes(id) || !before.includes(id));
        const added = asked ? open.filter(id => !asked.includes(id)) : open;
        const all = rowsOf(agreed, isFirst && !asked ? [] : added);
        const isOpen = row => isFirst || row.ids.some(id => open.includes(id));
        return { ask: added.length > 0 || (isFirst && !asked), isFirst, rows: all.filter(isOpen), known: all.filter(row => !isOpen(row)), agreed };
    }

    // Beside what cleanLabel() takes out: what nobody sees, more than two marks on one letter, which would grow over the lines
    // around it, and quotation marks, which would seem to end the name where a sentence of the dialog goes on.
    function plainLine(text) {
        const line = RUNS.cleanLabel(text, 2000).replace(UNSEEN, '').replace(/(\p{M}{2})\p{M}+/gu, '$1')
            .replace(QUOTES, mark => (mark === APOSTROPHE ? mark : "'"));
        return RUNS.cleanLabel(line);
    }

    function appTitle(review) { return plainLine(review && review.name) || plainLine(review && review.app_id) || '?'; }

    // before and after: the answers of GET around the lost request. sentAt: when it was sent, by the clock of the server.
    // updatedAt: when the desktop wrote the app down last, seenAt: the same as the page knew it before. The clocks alone cannot tell
    // two publications apart that follow each other quickly. null means that nobody can tell.
    function wasPublished({ before, after, sentAt, updatedAt, seenAt = '' }) {
        const written = Date.parse(updatedAt || '');
        if (Number.isFinite(written)) return updatedAt !== seenAt && written >= sentAt - CLOCK_MS;
        const allowed = review => (review && Array.isArray(review.previous_permissions) ? review.previous_permissions : null);
        const missing = (publishPlan(before) || { agreed: [] }).agreed.filter(id => !(allowed(before) || []).includes(id));
        if (allowed(before) && !missing.length) return null; // It was allowed all this before, so its rights tell nothing.
        return !!allowed(after) && missing.every(id => allowed(after).includes(id));
    }

    return { publishPlan, appTitle, plainLine, wasPublished };
});

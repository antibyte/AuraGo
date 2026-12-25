/* What a browser remembers of each workspace: the tabs, the split, the arrangement of the docks, the open folders and the
   files used last. Pure functions over a storage, without DOM access. Runs in the code-studio bundle
   (window.CodeStudioSessionModel) and under node (session-model.test.cjs).

   Several windows can show the same workspace. The rule: every window has a place of its own. The first one has place 1 and
   is stored under the id of the workspace, the next ones under "<id>#2" to "<id>#4"; a window beyond that stores nothing.
   So no window writes over the tabs of another. When a window closes and another one of the workspace stays, the two change
   places (swapPlaces), so that the window used last is the one that comes back first. The files used last belong to the
   workspace and not to a window: they stand in place 1 and are changed one by one, never written as a whole. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioSessionModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    // Older builds read and write the same key. They know the ids without "#" and the first 20 tabs.
    const SESSIONS_KEY = 'aurago.codeStudio.workspaceSessions.v1';
    const LOCAL_ID = 'local';
    const RECORD_KEY = /^([A-Za-z0-9_-]{1,64})(?:#([2-4]))?$/;
    const MAX_WORKSPACES = 24;
    const MAX_PLACES = 4;
    const MAX_TABS = 200;
    const MAX_FOLDERS = 200;
    const MAX_RECENT = 20;
    const MAX_DIFFS = 40;

    function isObject(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
    function timeValue(value) {
        const time = typeof value === 'string' ? Date.parse(value) : Number(value);
        return Number.isFinite(time) && time > 0 ? time : 0;
    }
    function filePath(item) {
        const path = typeof item === 'string' ? item : (item && typeof item.path === 'string' ? item.path : '');
        const valid = /^\/workspace\/./.test(path) && !path.includes('\0') && !path.split('/').some(part => part === '..' || part === '.');
        return valid ? path : '';
    }
    // The valid paths of a list, each once. keep is one that must not fall victim to the limit.
    function paths(list, limit, keep) {
        const all = [...new Set((Array.isArray(list) ? list : []).map(filePath).filter(Boolean))];
        const result = all.slice(0, limit);
        if (keep && all.includes(keep) && !result.includes(keep)) result[limit - 1] = keep;
        return result;
    }

    function recordKey(id, place) { return place > 1 ? id + '#' + place : id; }

    /* ---- One record ---- */

    function sanitize(raw) {
        if (!isObject(raw)) return null;
        const index = Number(raw.activeTabIndex);
        const wanted = Array.isArray(raw.openTabs) && Number.isInteger(index) ? filePath(raw.openTabs[index]) : '';
        const openTabs = paths(raw.openTabs, MAX_TABS, wanted);
        const session = {
            openTabs,
            pinnedTabs: paths(raw.pinnedTabs, MAX_TABS).filter(path => openTabs.includes(path)),
            activeTabIndex: !openTabs.length ? -1 : wanted ? openTabs.indexOf(wanted) : Math.min(Math.max(Number.isInteger(index) ? index : 0, 0), openTabs.length - 1),
            recentFiles: sanitizeRecent(raw.recentFiles),
            // The tabs beside a text, with their place among all of them, and the files that are open as text for once.
            beside: sanitizeBeside(raw.beside, openTabs.length),
            asText: paths(raw.asText, MAX_TABS).filter(path => openTabs.includes(path)),
            split: isObject(raw.split) ? raw.split : null,
            updatedAt: timeValue(raw.updatedAt)
        };
        // Older builds did not store these. Then nothing is known, which is not the same as "no folder is open".
        if (Array.isArray(raw.folders)) session.folders = paths(raw.folders, MAX_FOLDERS);
        if (isObject(raw.layout)) session.layout = raw.layout;
        // The comparisons among the tabs, checked by those who open them again (diff-open.js).
        const diffs = (Array.isArray(raw.diffs) ? raw.diffs : []).filter(isObject).slice(0, MAX_DIFFS);
        if (diffs.length) session.diffs = diffs;
        if (raw.diffMode === 'split' || raw.diffMode === 'unified') session.diffMode = raw.diffMode;
        if (raw.start === true && !openTabs.length) session.start = true; // The start page without the docks.
        if (typeof raw.conversation === 'string' && /^[a-z0-9]{8,32}$/.test(raw.conversation)) session.conversation = raw.conversation; // The one with Aura that is shown.
        return session;
    }

    // [{ path, at, active }] in rising order, each path once. at never lies behind the end of the tabs.
    function sanitizeBeside(list, files) {
        const entries = [];
        for (const item of Array.isArray(list) ? list : []) {
            const path = filePath(item);
            const at = Number(item && item.at);
            if (path && Number.isInteger(at) && at >= 0 && !entries.some(entry => entry.path === path)) entries.push({ path, at, active: item.active === true });
        }
        return entries.sort((a, b) => a.at - b.at).slice(0, MAX_TABS).map((entry, index) => ({ ...entry, at: Math.min(entry.at, files + index) }));
    }

    /* ---- Reading and writing ---- */

    function readAll(storage) {
        let data = null;
        try { data = JSON.parse(storage.getItem(SESSIONS_KEY) || 'null'); } catch (_) { /* damaged text, or no storage */ }
        const sessions = {};
        if (!isObject(data)) return sessions;
        for (const key of Object.keys(data)) {
            const session = RECORD_KEY.test(key) ? sanitize(data[key]) : null;
            if (session) sessions[key] = session;
        }
        return sessions;
    }

    // The workspaces used last stay, each with all its places. The container always stays.
    function writeAll(storage, sessions) {
        const used = new Map();
        for (const [key, session] of Object.entries(sessions)) {
            const id = RECORD_KEY.exec(key)[1];
            used.set(id, Math.max(used.get(id) || 0, id === LOCAL_ID ? Infinity : session.updatedAt));
        }
        const kept = [...used.keys()].sort((a, b) => (used.get(b) > used.get(a) ? 1 : used.get(b) < used.get(a) ? -1 : 0)).slice(0, MAX_WORKSPACES);
        const result = {};
        for (const [key, session] of Object.entries(sessions)) if (kept.includes(RECORD_KEY.exec(key)[1])) result[key] = session;
        try {
            storage.setItem(SESSIONS_KEY, JSON.stringify(result));
            return true;
        } catch (_) {
            return false; // private mode, or the storage is full
        }
    }

    // The record of a place, or null. The list of recent files is that of the workspace for every place.
    function read(storage, id, place = 1) {
        const sessions = readAll(storage);
        const session = sessions[recordKey(id, place)];
        return session ? Object.assign(session, { recentFiles: (sessions[id] || session).recentFiles }) : null;
    }

    // Writes the record of a place. The recent files stay as they are stored.
    function write(storage, id, place, session, now = Date.now()) {
        const key = recordKey(id, place);
        if (!RECORD_KEY.test(key)) return false;
        const sessions = readAll(storage);
        const known = sessions[key];
        const clean = sanitize(Object.assign({}, session, { recentFiles: known ? known.recentFiles : [], updatedAt: now }));
        if (!clean) return false;
        sessions[key] = clean;
        return writeAll(storage, sessions);
    }

    function forget(storage, id) {
        const sessions = readAll(storage);
        const keys = Object.keys(sessions).filter(key => RECORD_KEY.exec(key)[1] === id);
        if (!keys.length) return false;
        keys.forEach(key => { delete sessions[key]; });
        return writeAll(storage, sessions);
    }

    /* ---- Places ---- */

    // taken: the places of the other windows with this workspace. 0 when every place is taken.
    function freePlace(taken) {
        for (let place = 1; place <= MAX_PLACES; place++) if (!taken.includes(place)) return place;
        return 0;
    }

    // Two windows of a workspace change places. The recent files stay with the workspace.
    function swapPlaces(storage, id, from, to) {
        const sessions = readAll(storage);
        const [a, b] = [recordKey(id, from), recordKey(id, to)];
        const recent = (sessions[id] || {}).recentFiles || [];
        const moved = [[a, sessions[b]], [b, sessions[a]]];
        for (const [key, session] of moved) {
            if (session) sessions[key] = Object.assign({}, session, { recentFiles: key === id ? recent : [] });
            else if (key === id && recent.length) sessions[key] = sanitize({ recentFiles: recent, updatedAt: Date.now() });
            else delete sessions[key];
        }
        return writeAll(storage, sessions);
    }

    /* ---- The files used last: [{ path, at }], the newest first. at is 0 when the time is not known. ---- */

    function sanitizeRecent(list) {
        const entries = [];
        for (const item of Array.isArray(list) ? list : []) {
            const path = filePath(item);
            if (path && !entries.some(entry => entry.path === path)) entries.push({ path, at: isObject(item) ? timeValue(item.at) : 0 });
        }
        return entries.slice(0, MAX_RECENT);
    }

    function readRecent(storage, id) { return (readAll(storage)[id] || { recentFiles: [] }).recentFiles; }

    // change(list) returns the new list. Returns what is stored now.
    function changeRecent(storage, id, change, now = Date.now()) {
        const sessions = readAll(storage);
        const session = sessions[id] || sanitize({ updatedAt: now });
        session.recentFiles = sanitizeRecent(change(session.recentFiles));
        sessions[id] = session;
        writeAll(storage, sessions);
        return session.recentFiles;
    }

    function withRecent(list, path, at) { return [{ path, at }, ...list.filter(entry => entry.path !== path)]; }

    // A file or a folder with everything in it got another name. Without a new one it is gone.
    function renameRecent(list, from, to) {
        return list.map(entry => {
            if (entry.path !== from && !entry.path.startsWith(from + '/')) return entry;
            return to ? { path: to + entry.path.slice(from.length), at: entry.at } : null;
        }).filter(Boolean);
    }

    /* ---- Folders ---- */

    // The open folders that can be seen: every folder above them is open too. Parents come before their children.
    function visibleFolders(folders, top) {
        const open = new Set(folders);
        const seen = [...open].filter(path => {
            if (!path.startsWith(top + '/')) return false;
            for (let parent = path.slice(0, path.lastIndexOf('/')); parent !== top; parent = parent.slice(0, parent.lastIndexOf('/'))) {
                if (!open.has(parent)) return false;
            }
            return true;
        });
        return seen.sort((a, b) => a.split('/').length - b.split('/').length || (a < b ? -1 : 1));
    }

    return {
        SESSIONS_KEY, MAX_WORKSPACES, MAX_PLACES, MAX_TABS, MAX_FOLDERS, MAX_RECENT,
        sanitize, read, write, forget, freePlace, swapPlaces, readRecent, changeRecent, withRecent, renameRecent, visibleFolders
    };
});

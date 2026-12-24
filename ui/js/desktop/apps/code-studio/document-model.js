// The rules for files in the editor that need no page: line ends, what an answer of the server means for a file, how a long
// name is cut and which parts of a path the crumbs show. documents.js, tabs.js and breadcrumbs.js work with them.
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioDocumentModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const CRLF = '\r\n';
    const LF = '\n';
    const ELLIPSIS = String.fromCharCode(0x2026);
    // The codes of the server that mean: the workspace cannot be reached now, trying again helps.
    const CONNECTION_CODES = new Set(['workspace_unavailable', 'ssh_unavailable', 'ssh_unreachable', 'ssh_disconnected', 'ssh_connection_lost',
        'sftp_unavailable', 'inventory_unavailable', 'unreachable', 'connection_lost']);
    // These codes name what is wrong with the access to the host. Trying again does not help before that is put right.
    const ACCESS_CODES = new Set(['ssh_auth_failed', 'auth_failed', 'ssh_access_invalid', 'unknown_host_key', 'host_key_mismatch',
        'device_not_found', 'remote_scope_required', 'workspace_not_found', 'invalid_workspace']);
    const LOCKED_CODES = new Set(['desktop_readonly', 'docker_readonly', 'code_studio_disabled', 'desktop_disabled', 'docker_disabled']);

    /* ---- Line ends ---- */

    // The editor counts every line end as one character. The text in the tab therefore always has "\n", and eol says what
    // the file has on disk. A file with mixed line ends keeps its "\r" in the text, so that saving changes nothing else.
    function splitDiskText(value) {
        const text = String(value == null ? '' : value);
        if (!text.includes('\r')) return { text, eol: LF, mixed: false };
        const plain = text.split(CRLF).join(LF);
        const pairs = text.length - plain.length;
        const breaks = plain.split(LF).length - 1;
        if (pairs === breaks && !plain.includes('\r')) return { text: plain, eol: CRLF, mixed: false };
        return { text, eol: LF, mixed: true };
    }

    function joinDiskText(text, eol) {
        return eol === CRLF ? String(text).split(LF).join(CRLF) : String(text);
    }

    // For editors that cannot hold a "\r" (a plain text field): the line end that the file has most often.
    function plainText(value) {
        const text = String(value == null ? '' : value);
        const pairs = text.split(CRLF).length - 1;
        const breaks = text.split(LF).length - 1;
        return { text: text.replace(/\r\n?/g, LF), eol: pairs * 2 > breaks ? CRLF : LF, mixed: false };
    }

    /* ---- What went wrong ---- */

    // missing: the file may be gone; the listing of its folder has to confirm it, because the server gives the same
    // answer for a link that leads out of the workspace.
    function readErrorKind(err) {
        const status = Number(err && err.status) || 0;
        const code = String(err && (err.code || (err.body && err.body.code)) || '');
        const message = String(err && err.message || '');
        if (code === 'file_not_found') return 'gone';
        if (code === 'file_too_large' || status === 413) return 'too-large';
        if (LOCKED_CODES.has(code)) return 'locked';
        if (ACCESS_CODES.has(code)) return 'access';
        if (CONNECTION_CODES.has(code)) return 'connection';
        if (!code && (status === 502 || status === 503 || status === 504)) return 'connection';
        if (!status && err && err.name === 'TypeError') return 'offline';
        if (!code && (status === 401 || status === 403)) return 'signed-out';
        if (!code && status === 404) return 'gone';
        if (/\[Errno 13\]|\[Errno 1\]|permission denied/i.test(message)) return 'denied';
        if (/\[Errno 21\]|not a regular file|is a directory/i.test(message)) return 'no-file';
        if (!code && status === 400) return 'missing';
        return 'other';
    }

    function saveErrorKind(err) {
        const code = String(err && (err.code || (err.body && err.body.code)) || '');
        const message = String(err && err.message || '');
        if (code === 'file_changed' || code === 'file_unreadable' || code === 'file_exists') return code;
        if (/\[Errno 28\]|\[Errno 122\]|no space left|quota exceeded/i.test(message)) return 'disk-full';
        if (/\[Errno 30\]|read-only file system/i.test(message)) return 'denied';
        const kind = readErrorKind(err);
        return kind === 'missing' || kind === 'gone' || kind === 'no-file' ? 'no-place' : kind;
    }

    // Trying the same thing again can only help when something outside the file was in the way.
    function canRetry(kind) {
        return !['too-large', 'binary', 'no-file'].includes(kind);
    }

    // Looks for the file in the listing of its folder. list(path) answers { files: [{ path }] } or throws. true: the file
    // is gone, false: it is there, null: nobody knows, so nothing may be thrown away.
    async function fileIsGone(path, rootPath, list) {
        let child = String(path || '');
        while (child.startsWith(rootPath + '/')) {
            const folder = child.slice(0, child.lastIndexOf('/')) || rootPath;
            let entries;
            try {
                const answer = await list(folder);
                entries = answer && answer.files;
            } catch (err) {
                // The folder itself may be gone: then it is missing in the folder above.
                if (folder !== rootPath && ['missing', 'gone', 'no-file'].includes(readErrorKind(err))) {
                    child = folder;
                    continue;
                }
                return null;
            }
            if (!Array.isArray(entries)) return null;
            return !entries.some(entry => entry && entry.path === child);
        }
        return null;
    }

    /* ---- Did the file change? ---- */

    // The mark of a file version in a listing. The listing knows fractions of a second, the file answer does not.
    function fileStamp(entry) {
        if (!entry || !entry.modified) return '';
        const time = Math.floor(Date.parse(entry.modified) / 1000);
        return Number.isFinite(time) ? time + '/' + (Number(entry.size) || 0) : '';
    }

    // Two texts are equal. Both can be strings or the documents of CodeMirror, which compare shared parts by identity.
    function sameText(a, b) {
        if (a === b) return true;
        if (a == null || b == null) return false;
        if (typeof a !== 'string' && typeof b !== 'string') return a.eq(b);
        if (a.length !== b.length) return false;
        return String(a) === String(b);
    }

    /* ---- Names ---- */

    // Cuts a long name in the middle: the beginning says what it is about, the end tells the files apart.
    function cutMiddle(value, max) {
        const chars = Array.from(String(value == null ? '' : value));
        const limit = Math.max(5, Number(max) || 0);
        if (chars.length <= limit) return chars.join('');
        const room = limit - 1;
        const tail = Math.max(2, Math.min(Math.ceil(room * 0.55), room - 1));
        return chars.slice(0, room - tail).join('') + ELLIPSIS + chars.slice(chars.length - tail).join('');
    }

    // The two halves of a name for a flexible row: the first may shrink, the second stays.
    function splitName(value, tailLength) {
        const chars = Array.from(String(value == null ? '' : value));
        const tail = Math.max(1, Number(tailLength) || 12);
        if (chars.length <= tail + 6) return { head: chars.join(''), tail: '' };
        return { head: chars.slice(0, chars.length - tail).join(''), tail: chars.slice(chars.length - tail).join('') };
    }

    /* ---- Crumbs ---- */

    // The symbols around a line, from the outside in. Every symbol has { name, kind, line, level } and reaches to the next
    // one that is not deeper, or to its endLine when that is known.
    function symbolPath(symbols, line) {
        const path = [];
        for (const symbol of Array.isArray(symbols) ? symbols : []) {
            if (!symbol || symbol.line > line) break;
            const level = Number(symbol.level) || 0;
            while (path.length && (Number(path[path.length - 1].level) || 0) >= level) path.pop();
            path.push(symbol);
        }
        return path.filter(symbol => !symbol.endLine || symbol.endLine >= line);
    }

    // How the lines of a text begin: { tabs: true }, { tabs: false, size: 2 } or null when they do not say. The size is the step
    // that is taken most often from one line to the next; the lines of a block comment do not count.
    function detectIndent(text) {
        const steps = new Map();
        let tabs = 0;
        let spaces = 0;
        let before = 0;
        for (const line of String(text).split('\n', 1200)) {
            const lead = /^[ \t]*/.exec(line)[0];
            if (!line.trim() || /^ +\*/.test(line)) continue;
            if (lead[0] === '\t') {
                tabs += 1;
                before = 0;
                continue;
            }
            const step = Math.abs(lead.length - before);
            before = lead.length;
            if (lead) spaces += 1;
            if (step > 1 && step <= 8) steps.set(step, (steps.get(step) || 0) + 1);
        }
        if (tabs && tabs >= spaces) return { tabs: true };
        const [best] = Array.from(steps).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
        return best && spaces ? { tabs: false, size: best[0] } : null;
    }

    return {
        splitDiskText, joinDiskText, plainText, readErrorKind, saveErrorKind, canRetry, fileIsGone, fileStamp, sameText,
        cutMiddle, splitName, symbolPath, detectIndent
    };
});

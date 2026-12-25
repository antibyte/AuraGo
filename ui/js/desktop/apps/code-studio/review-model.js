// The findings of a review: how they are read, at which lines they stand after an edit, and how they are listed. Below them what
// a pull request needs: the branches to compare with, and the page that opens it. Pure functions, see review-model.test.cjs.
//
// A finding is { id, path, line, severity, title, detail, lineText, savedText, where, hidden }. line counts from one and is the
// one where it stands now. where says what is known about its place:
//   'here'     the line has the text that Aura has read
//   'edited'   the line is still there, with another text
//   'gone'     the line was deleted
//   'lost'     the file has changed while nobody had it open, and the line is not to be found again
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioHiddenSigns);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioReviewModel = api;
})(typeof window !== 'undefined' ? window : null, SIGNS => {
    'use strict';

    const SEVERITIES = ['high', 'medium', 'low'];
    const SEARCHED = 50;     // so many lines above and below its place a line is looked for
    const LINE_TEXT = 200;   // so many characters of a line come from the server
    const MAIN_BRANCHES = ['main', 'master', 'develop'];

    // Signs that turn the direction of a text or show nothing could make it look like something else. In what is only read each of
    // them is a point. What goes into a field has none of them, and hidden says how many that were.
    const lines = text => String(text === undefined || text === null ? '' : text).replace(/\r\n?/g, '\n');
    const shown = text => lines(text).split('\n').map(line => SIGNS.mark(line).text).join('\n').trim();
    const cleaned = text => ({ text: SIGNS.without(lines(text)).trim(), hidden: SIGNS.parts(lines(text)).filter(({ sign }) => sign).length });

    // A finding is about a file of the repository. No name leads out of it, whatever the model writes.
    const isInside = path => path !== '' && !path.startsWith('/') && !/^[a-z]:[\\/]/i.test(path) && !path.split(/[\\/]/).includes('..');

    // The answer of the server as findings, without what points nowhere. pathOf makes a path of the workspace.
    function readFindings(list, pathOf = path => path) {
        const read = [];
        (Array.isArray(list) ? list : []).forEach(item => {
            const line = Math.floor(Number(item && item.line));
            const path = item && typeof item.path === 'string' ? item.path : '';
            const detail = shown(item && item.detail);
            const title = shown(item && item.title).replace(/\s+/g, ' ') || detail.split('\n')[0];
            if (!isInside(path) || !(line >= 1) || !title) return;
            read.push({
                id: 'f' + (read.length + 1), path: pathOf(path), line, severity: SEVERITIES.includes(item.severity) ? item.severity : 'low', title,
                detail: detail === title ? '' : detail, lineText: typeof item.line_text === 'string' ? item.line_text.replace(/\r$/, '') : '', savedText: null, where: 'here', hidden: false
            });
        });
        return read;
    }

    // The start of a line as the server counts it, in whole characters.
    function startOfLine(text) {
        const line = String(text).replace(/\r$/, '');
        return line.length <= LINE_TEXT ? line : Array.from(line.slice(0, 2 * LINE_TEXT)).slice(0, LINE_TEXT).join('');
    }

    // Where a finding stands in a text that nobody has followed: { line, where }. textOf(line) is the text of a line. At its own
    // line first, then at the only equal one near it. Two equal lines could both be meant, so none of them is.
    function relocate(finding, { lines, textOf }) {
        const { line, lineText, savedText } = finding;
        // What was saved after an edit is newer than what Aura has read.
        const known = [...new Set([savedText, lineText])].filter(text => text !== null && text !== '');
        if (!known.length) return line <= lines ? { line, where: finding.where === 'edited' ? 'edited' : 'here' } : { line, where: 'lost' };
        const place = Math.min(line, lines);
        for (const text of known) {
            const where = text === lineText ? 'here' : 'edited';
            if (line <= lines && startOfLine(textOf(line)) === text) return { line, where };
            const found = [];
            for (let at = Math.max(1, place - SEARCHED); at <= Math.min(lines, place + SEARCHED) && found.length < 2; at += 1) if (startOfLine(textOf(at)) === text) found.push(at);
            if (found.length === 1) return { line: found[0], where };
        }
        return { line, where: 'lost' };
    }

    const stands = ({ where }) => where === 'here' || where === 'edited';

    // [{ path, worst, findings }]: files with the worst findings first, in a file from top to bottom. Those that stand nowhere
    // come last.
    function groupFindings(findings) {
        const files = new Map();
        findings.filter(finding => !finding.hidden).forEach(finding => {
            if (!files.has(finding.path)) files.set(finding.path, []);
            files.get(finding.path).push(finding);
        });
        const rank = ({ severity }) => SEVERITIES.indexOf(severity);
        return [...files].map(([path, list]) => ({
            path, worst: SEVERITIES[Math.min(...list.map(rank))], findings: list.sort((a, b) => stands(b) - stands(a) || a.line - b.line || rank(a) - rank(b))
        })).sort((a, b) => SEVERITIES.indexOf(a.worst) - SEVERITIES.indexOf(b.worst) || (a.path < b.path ? -1 : 1));
    }

    // The names of "git branch --all" that something can be compared with: without the current one and its copy on the server.
    function baseBranches(names, current = '') {
        const all = (Array.isArray(names) ? names : []).map(name => String(name || '').trim()).filter(name => name && !name.startsWith('(') && !name.includes(' -> '))
            .map(name => name.replace(/^[+*] /, '')).map(name => (name.startsWith('remotes/') ? name.split('/').slice(2).join('/') : name));
        const found = [...new Set(all)].filter(name => name && name !== current && name !== 'HEAD');
        return [...MAIN_BRANCHES.filter(name => found.includes(name)), ...found.filter(name => !MAIN_BRANCHES.includes(name))];
    }

    // The page on which a pull request is opened: { url, host }, null for an address that is none. The title goes along where the
    // host has a field in the address for it.
    function comparePage(link, provider, title = '') {
        let url;
        try {
            url = new URL(String(link || ''));
        } catch (_) {
            return null;
        }
        if (!['http:', 'https:'].includes(url.protocol) || !url.host || url.username || url.password) return null;
        const field = { github: 'title', gitea: 'title', gitlab: 'merge_request[title]' }[provider];
        if (field && title.trim()) url.searchParams.set(field, title.trim().slice(0, 300));
        return { url: url.href, host: url.host };
    }

    return { SEVERITIES, SEARCHED, LINE_TEXT, cleaned, readFindings, relocate, startOfLine, stands, groupFindings, baseBranches, comparePage };
});

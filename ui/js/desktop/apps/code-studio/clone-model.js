/* Cloning without the network and the page: what is wrong with an address, the other way to write it, the progress of Git from
   its output, and the next step for a code of the server.

     readAddress(text)       what the server will say about it: { code, scheme, user, host, port, path, name, isPrivate }.
                             The rules are those of parseCodeStudioCloneURL in internal/server/code_studio_clone.go
     addressHint(text)       a code only for what is certain while somebody still types
     createProgress()        reads the output of a clone: write(text), gap(), view()
     nextStep(code, address) where the sentence of a code stands, and what can be done about it
     keepable(text)          what the form may remember of an address: never a password, also not half of one

   Nothing here keeps an address. Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioClone)
   and under node (clone-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioHiddenSigns, root && root.CodeStudioLimits);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioClone = api;
})(typeof window !== 'undefined' ? window : null, (SIGNS, SERVER) => {
    'use strict';

    const label = (name, text, vars = {}) => ({ key: 'codeStudio.' + name, text, vars });

    /* ---- Addresses ---- */

    const HOST = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
    const USER = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
    const SHORT = /^([^@:/]+)@([^@:/[\]]+|\[[0-9A-Fa-f:.]+\]):([^:-].*)$/;      // git@host:path
    const LONG = /^([^:/?#]+):\/\/(?:([^/?#]*)@)?(\[[^\]/?#]*\]|[^:/?#]*)(?::(\d*))?(\/[^?#]*)?$/;
    const TOKEN = /^(?:gh[a-z]_|github_pat_|gl[a-z]+-|x-token-auth$|x-access-token$)/;
    const UNSAFE = new RegExp('[\\p{Cc}\\s\\\\' + String.fromCodePoint(0xfffd) + ']', 'u');

    // The large hosts, where the same repository is at both addresses for certain. The value: how many parts its path has.
    const FORGES = { 'github.com': [2, 2], 'gitlab.com': [2, 20], 'bitbucket.org': [2, 2], 'codeberg.org': [2, 2] };

    function decoded(text) {
        try { return decodeURIComponent(text); } catch (_) { return null; }
    }

    // A long user name of letters and digits is more likely a token.
    function looksSecret(user) { return user.length > 39 || TOKEN.test(user) || (user.length >= 20 && /[0-9]/.test(user) && /[A-Za-z]/.test(user)); }

    function isPrivateHost(host) {
        const numbers = host.split('.');
        if (numbers.length === 4 && numbers.every(part => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) < 256)) {
            const [a, b] = numbers.map(Number);
            return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
        }
        if (host.includes(':')) return host === '::1' || /^f[cd]/i.test(host);
        const name = host.toLowerCase();
        if (!name.includes('.')) return !!name && !/^\d/.test(name); // 134744072 and 0x8080808 are addresses as well
        return ['.local', '.lan', '.home.arpa', '.internal', '.localhost'].some(zone => name.endsWith(zone));
    }

    function nameOf(path) { return path.replace(/\/+$/, '').split('/').pop().replace(/\.git$/, ''); }

    function readAddress(raw) {
        const text = String(raw || '').trim();
        const refused = code => ({ code, scheme: '', user: '', host: '', port: '', path: '', name: '', isPrivate: false });
        if (!text || SERVER.bytesOf(text) > SERVER.LIMITS.address || text.startsWith('-') || UNSAFE.test(text)) return refused('clone_url_invalid');
        if (!text.includes('://')) {
            const short = SHORT.exec(text);
            if (/^[^/@]*:[^/@]*@/.test(text)) return refused('clone_credentials_in_url');
            if (!short || !USER.test(short[1]) || !(HOST.test(short[2]) || short[2].startsWith('['))) return refused('clone_url_invalid');
            const host = short[2].replace(/^\[|\]$/g, '');
            return { code: '', scheme: 'ssh', user: short[1], host, port: '', path: short[3], name: nameOf(short[3]), isPrivate: isPrivateHost(host) };
        }
        const long = LONG.exec(text);
        if (!long) return refused('clone_url_invalid');
        const scheme = long[1].toLowerCase();
        const [who, ...password] = (long[2] || '').split(':');
        const user = decoded(who);
        const path = decoded(long[5] || '');
        const host = long[3].replace(/^\[|\]$/g, '');
        if (password.length || (scheme !== 'ssh' && user !== null && (user.length > 39 || TOKEN.test(user)))) return refused('clone_credentials_in_url');
        if (!['https', 'http', 'ssh'].includes(scheme) || !(HOST.test(host) || (long[3].startsWith('[') && /^[0-9a-f:.]+$/i.test(host))) || user === null || path === null
            || (long[2] !== undefined && !USER.test(user.replaceAll('@', '.'))) || !path.replaceAll('/', '') || path.startsWith('/-')) return refused('clone_url_invalid');
        if (scheme !== 'ssh' && looksSecret(user)) return refused('clone_credentials_in_url');
        const isPrivate = isPrivateHost(host);
        if (scheme === 'http' && !isPrivate) return { ...refused('clone_http_public'), host, port: long[4] || '' };
        return { code: '', scheme, user, host, port: long[4] || '', path, name: nameOf(path), isPrivate };
    }

    // While somebody types, half an address is none that is wrong. This says only what the rest of it cannot put right.
    function addressHint(raw) {
        const text = String(raw || '').trim();
        const long = /^([^:/?#\s]+):\/\/([^/?#]*)(\/?)/.exec(text);
        const who = long ? long[2].slice(0, long[2].lastIndexOf('@') + 1) : (/^[^/@\s]+:[^/@\s]+@/.exec(text) || [''])[0];
        if (who.includes(':') || (long && long[1].toLowerCase() !== 'ssh' && who && looksSecret(who.slice(0, -1)))) return 'clone_credentials_in_url';
        if (/^[-/.]/.test(text) || /\s/.test(text) || /^\w+::/.test(text) || (long && !['https', 'http', 'ssh'].includes(long[1].toLowerCase()))) return 'clone_url_invalid';
        if (long && long[1].toLowerCase() === 'http' && long[3]) {
            const host = long[2].slice(who.length).replace(/:\d*$/, '').replace(/^\[|\]$/g, '');
            if (HOST.test(host) && !isPrivateHost(host)) return 'clone_http_public';
        }
        return '';
    }

    // What somebody copied: a whole command, an address in quotation marks, or the page of a repository in the browser. An
    // address that is not one of these comes back as it is.
    function pastedAddress(raw) {
        const text = String(raw || '').trim();
        const command = /^(?:\$\s+)?git\s+clone\s+(.+)$/.exec(text);
        const words = (command ? command[1].split(/\s+/) : [text]).map(word => word.replace(/^["'<]+|["'>]+$/g, ''));
        const address = command ? words.find(word => /:\/\/|^[^-/]+@.+:/.test(word)) || text : words[0];
        const page = /^https:\/\/([^/?#@:]+)\/([^/?#]+)\/([^/?#]+)(?:\/(?:tree|blob|issues|pulls?|commits?|actions|releases|src|-)(?:\/[^?#]*)?|\/)?(?:[?#].*)?$/.exec(address);
        return page && Object.hasOwn(FORGES, page[1].toLowerCase()) ? `https://${page[1]}/${page[2]}/${page[3]}` : address;
    }

    // The same address without its password, and without a user name that is a token itself.
    function withoutCredentials(raw) {
        const text = String(raw || '').trim();
        const long = /^([^:/?#]+:\/\/)([^/?#]*)@(.*)$/.exec(text);
        const short = long ? null : /^([^/@]+)@(.+)$/.exec(text);
        if (!long && !short) return text;
        const [start, who, rest] = long ? long.slice(1) : ['', short[1], short[2]];
        const user = who.split(':')[0];
        return start + (user && USER.test(user) && !looksSecret(user) ? user + '@' : '') + rest;
    }

    // Before the "@" is typed a password looks like the port of a server. So a port only stays with a path behind it.
    function keepable(raw) {
        const text = withoutCredentials(raw);
        const long = /^([^:/?#]+:\/\/)(\[[^\]]*\]|[^/?#:]*)(:[^/?#]*)?(.*)$/.exec(text);
        if (long) return !long[3] || (/^:\d+$/.test(long[3]) && long[4]) ? text : /^:\d*$/.test(long[3]) ? long[1] + long[2] : long[1];
        return /^[^/@]*:/.test(text) ? '' : text;
    }

    // The way with ssh for an address with https and the other way round, or '' when that is not certain.
    function otherWay(raw) {
        const { code, scheme, user, host, port, path } = readAddress(raw);
        const name = host.toLowerCase();
        const parts = path.split('/').filter(Boolean);
        if (code || !Object.hasOwn(FORGES, name) || parts.length < FORGES[name][0] || parts.length > FORGES[name][1] || !parts.every(part => /^[\w.~-]+$/.test(part))) return '';
        if (scheme === 'https') return ['', '443'].includes(port) ? `git@${name}:${parts.join('/')}` : '';
        return scheme === 'ssh' && user === 'git' && ['', '22'].includes(port) ? `https://${name}/${parts.join('/')}` : '';
    }

    // The https address for one with http. Another port than the usual one belongs to http and says nothing about https.
    function withHttps(raw) {
        const text = String(raw || '').trim();
        const { port } = readAddress(text);
        return /^http:\/\//i.test(text) && ['', '80'].includes(port) ? text.replace(/^http/i, 'https').replace(/^(https:\/\/[^/]*?):80?(?=\/)/, '$1') : '';
    }

    // Branches and tags the server passes on to Git.
    function isBranchName(raw) {
        const name = String(raw || '').trim();
        return !!name && Array.from(name).length <= 200 && /^[\p{L}\p{Nd}/_.-]+$/u.test(name) && !/^-|\.\.|\/\/|\/$|\.$|\.lock$/.test(name);
    }

    /* ---- Progress ---- */

    // share: the part of the whole bar a step has. Nobody knows beforehand which of them will come and how long they take, so
    // the bar gives most of it to the transfer. It never goes back.
    // The first two are said by the server and therefore begin with "remote:". Nothing else is believed of such a line.
    const STEPS = [
        { id: 'count', remote: true, words: /^(?:Enumerating|Counting) objects$/, share: [0, 0.03] },
        { id: 'pack', remote: true, words: /^Compressing objects$/, share: [0.03, 0.06] },
        { id: 'receive', words: /^Receiving objects$/, share: [0.06, 0.8] },
        { id: 'join', words: /^Resolving deltas$/, share: [0.8, 0.87] },
        { id: 'files', words: /^(?:Updating|Checking out) files$/, share: [0.87, 0.92] },
        { id: 'large', words: /^Filtering content$/, share: [0.92, 1] }
    ];
    const PROGRESS = /^(remote: )?([A-Z][a-z]+(?: [a-z]+)+): +(?:(\d{1,3})% \(\d+\/\d+\)|\d+)(?:, ([\d.]+) (bytes?|[KMGT]iB)(?: \| ([\d.]+) (bytes?|[KMGT]iB)\/s)?)?/;
    const UNITS = { K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 };
    const LINES_MAX = 20;
    const LINE_MAX = 400;

    function bytes(count, unit) { return count ? Math.round(Number(count) * (UNITS[unit[0]] || 1)) : 0; }

    // One line of a program as a line of text: without colours, and with a point for each sign nobody sees.
    function plainLine(text) {
        const line = text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\t/g, ' ');
        const shown = SIGNS.mark(line).text.trimEnd();
        return shown.length > LINE_MAX ? shown.slice(0, LINE_MAX - 1) + '…' : shown;
    }

    function readProgress(line) {
        const found = PROGRESS.exec(line);
        const step = found && STEPS.find(entry => entry.words.test(found[2]) && !!entry.remote === !!found[1]);
        return step ? { step, words: found[2], percent: found[3] === undefined ? null : Math.min(100, Number(found[3])), size: bytes(found[4], found[5] || ''), speed: bytes(found[6], found[7] || '') } : null;
    }

    // Git writes over its own line while it counts, so of each counter only the newest line is kept. The lines of the server
    // come in between.
    function createProgress() {
        let rest = '';
        let lines = [];
        const counters = new Map();
        const seen = { step: 'connect', percent: null, size: 0, speed: 0, share: 0, empty: false };

        function take(raw) {
            const line = plainLine(raw);
            if (!line.trim()) return;
            const progress = readProgress(line);
            lines = [...lines.filter(other => !progress || other !== counters.get(progress.words)), line].slice(-LINES_MAX);
            if (progress) counters.set(progress.words, line);
            if (/^warning: You appear to have cloned an empty repository/.test(line)) seen.empty = true;
            if (!progress) return;
            const [from, to] = progress.step.share;
            seen.share = Math.max(seen.share, from + (to - from) * (progress.percent || 0) / 100);
            Object.assign(seen, { step: progress.step.id, percent: progress.percent, size: progress.size, speed: progress.speed });
        }

        return {
            write(text) {
                const parts = (rest + text).split(/[\r\n]/);
                rest = parts.pop().slice(-LINE_MAX * 4);
                parts.forEach(take);
            },
            // Some of the output is lost. What was begun before it does not belong to what comes now.
            gap() { rest = ''; },
            // The end of the output may have no line break.
            end() {
                if (rest) take(rest);
                rest = '';
            },
            view: () => ({ ...seen, line: lines.length ? lines[lines.length - 1].trim() : '', lines: [...lines] })
        };
    }

    // What the dialog says about a step. size(bytes) writes a number of bytes.
    function stepLabel({ step, percent, size: count }, size) {
        const known = percent !== null;
        const vars = { percent, size: count ? size(count) : '' };
        switch (step) {
            case 'count': return label('cloneStepCount', 'Counting objects');
            case 'pack': return known ? label('cloneStepPack', 'The server is packing {{percent}}%', vars) : label('cloneStepCount', 'Counting objects');
            case 'receive': return count ? label('cloneStepReceiveSize', 'Transferring {{percent}}%, {{size}}', vars) : label('cloneStepReceive', 'Transferring {{percent}}%', vars);
            case 'join': return label('cloneStepJoin', 'Putting changes together {{percent}}%', vars);
            case 'files': return label('cloneStepFiles', 'Writing files {{percent}}%', vars);
            case 'large': return count ? label('cloneStepLargeSize', 'Getting large files {{percent}}%, {{size}}', vars) : label('cloneStepLarge', 'Getting large files {{percent}}%', vars);
            default: return label('cloneStepConnect', 'Connecting…');
        }
    }

    /* ---- What can be done about it ---- */

    const AT = {
        address: ['clone_url_invalid', 'clone_credentials_in_url', 'clone_http_public', 'clone_not_found', 'clone_redirected', 'clone_protocol_refused', 'clone_auth_required',
            'clone_host_key_unknown', 'clone_host_key_changed', 'clone_ssh_missing', 'clone_certificate'],
        folder: ['invalid_path', 'target_not_empty', 'target_busy', 'permission_denied', 'disk_full', 'git_not_installed'],
        branch: ['clone_branch_invalid', 'clone_branch_not_found']
    };
    // Trying the same once more can help.
    const AGAIN = ['clone_unreachable', 'clone_interrupted', 'clone_failed', 'workspace_timeout', 'workspace_unavailable', 'interrupted', 'server_shutdown', 'container_stopped', 'container_not_running', 'container_changed'];

    // at: 'address', 'folder', 'branch' or '' for the whole form. steps: { id, value }:
    //   use        takes the address in value. way: 'ssh', 'https' or 'clean', which is the one without the password
    //   sign-in    types a command into the terminal, see signInCommand()
    //   host-key   the same with hostKeyCommand()
    //   forget-key the same with forgetKeyCommand()
    //   default    clones the default branch
    //   settings   the settings of Code Studio
    //   retry      the same once more
    // note: one more sentence. output: the last lines of Git say more than the sentence.
    function nextStep(code, raw) {
        const at = Object.keys(AT).find(field => AT[field].includes(code)) || '';
        const address = readAddress(raw);
        const use = (way, value) => (value && value !== String(raw || '').trim() ? [{ id: 'use', way, value }] : []);
        const other = otherWay(raw);
        const step = { at, steps: [], note: null, output: false };
        switch (code) {
            case 'clone_credentials_in_url': step.steps = use('clean', withoutCredentials(raw)); break;
            case 'clone_http_public': step.steps = use('https', withHttps(raw)); break;
            case 'clone_ssh_missing': step.steps = use('https', other); break;
            case 'clone_auth_required':
                if (address.scheme === 'ssh') step.steps = use('https', other);
                else {
                    step.steps = [...(address.code ? [] : [{ id: 'sign-in' }]), ...use('ssh', other)];
                    step.note = label('cloneSignInNote', 'Git asks for your login there and remembers it for 10 hours, as long as that terminal is open. Many hosts want an access token instead of the password.');
                }
                break;
            case 'clone_host_key_unknown':
                step.steps = address.code ? [] : [{ id: 'host-key' }];
                step.note = label('cloneHostKeyNote', 'Compare the fingerprint with the one the host has published. Answer yes only if both are the same.');
                break;
            case 'clone_host_key_changed':
                step.steps = address.code ? [] : [{ id: 'host-key' }, { id: 'forget-key' }];
                step.note = label('cloneHostKeyChangedNote', 'The terminal shows the new fingerprint. Only when the host has published the same one, remove the old key and clone again.');
                break;
            case 'clone_certificate':
                if (address.isPrivate) step.note = label('cloneCertificateNote', 'The workspace may lack the certificate of your own server.');
                break;
            case 'clone_branch_invalid': case 'clone_branch_not_found': step.steps = [{ id: 'default' }]; break;
            case 'network_disabled': step.steps = [{ id: 'settings' }]; break;
            case 'network_not_yet': step.steps = [{ id: 'replace' }]; break;
            case 'clone_failed': step.output = true; break;
        }
        if (AGAIN.includes(code)) step.steps.push({ id: 'retry' });
        return step;
    }

    // Asks for the login once and lets the cache of Git keep it in memory. A helper that is set up already stays. quote: shellQuote.
    function signInCommand(raw, quote) {
        return `git config --get credential.helper || git config --global credential.helper 'cache --timeout=36000'; git ls-remote ${quote(String(raw).trim())} HEAD`;
    }

    // Shows the fingerprint of the server and asks whether it is the right one.
    function hostKeyCommand(raw, quote) {
        const { user, host, port } = readAddress(raw);
        return ['ssh', '-T', ...(port ? ['-p', port] : []), quote((user ? user + '@' : '') + host)].join(' ');
    }

    // Takes the key out of known_hosts. The next connection asks for the new one again.
    function forgetKeyCommand(raw, quote) {
        const { host, port } = readAddress(raw);
        return 'ssh-keygen -R ' + quote(port && port !== '22' ? `[${host}]:${port}` : host);
    }

    // The server could not remove what a stopped clone had written.
    function hasLeftover(run) { return !!run && / A part of it can still be in /.test(String(run.reason || '')); }

    // Fetches submodules with the rule the clone follows: only https and ssh, whatever the repository says.
    const SUBMODULES = 'git -c protocol.allow=never -c protocol.https.allow=always -c protocol.ssh.allow=always submodule update --init --recursive';

    return { readAddress, addressHint, pastedAddress, withoutCredentials, keepable, otherWay, isBranchName, createProgress, stepLabel, nextStep, signInCommand, hostKeyCommand, forgetKeyCommand, hasLeftover, SUBMODULES };
});

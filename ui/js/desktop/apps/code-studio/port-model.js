/* The ports of the programs in a workspace, without asking for them or drawing them. Texts are labels { key, text, vars } for
   runText(). Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioPorts, behind run-model.js)
   and under node (port-model.test.cjs).

   The page of a port is a foreign program. These functions decide about it, and nobody else does:
     frameSandbox()     whether an address may be shown in a frame, and with which rights
     pagePath()         whether a typed path may go to the server
     messageCode()      whether a message has the form of the error page of AuraGo, and isPageCode() whether that page can say it
     keyboardIsGiven()  whether the user has put the keyboard into the page, and takenTooOften() when the page has to go */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioRuns);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioPorts = api;
})(typeof window !== 'undefined' ? window : null, RUNS => {
    'use strict';

    const { cleanLabel } = RUNS;
    const label = (name, text, vars = {}) => ({ key: 'codeStudio.' + name, text, vars });
    const isPort = number => Number.isInteger(number) && number >= 1 && number <= 65535;

    /* ---- Addresses ---- */

    // The names of the computer itself, as URL() writes them. 127.0.0.1 and 0.0.0.0 can also stand in an IPv6 address.
    const OWN_COMPUTER = /^(?:localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[::1?\]|\[::(?:ffff:(?:7f[0-9a-f]{2}|0)|7f[0-9a-f]{2}):[0-9a-f]{1,4}\])$/;

    function parsed(text, base) {
        try { return new URL(text, base); } catch (_) { return null; } // its message can hold the address
    }

    // { port, path } of an address that means the workspace itself, or null.
    function localAddress(text) {
        const url = parsed(text);
        if (!url || !/^https?:$/.test(url.protocol) || !(OWN_COMPUTER.test(url.hostname) || url.hostname.endsWith('.localhost'))) return null;
        return { port: Number(url.port) || (url.protocol === 'https:' ? 443 : 80), path: url.pathname + url.search + url.hash };
    }

    // What somebody types to open a port: "8080", ":8080/admin" or "localhost:8080". => { port, path } or null.
    function typedPort(text) {
        const typed = String(text == null ? '' : text).trim();
        const short = /^:?(\d{1,5})(\/.*)?$/.exec(typed);
        const found = short ? { port: Number(short[1]), path: short[2] || '/' } : localAddress(/^https?:\/\//i.test(typed) ? typed : 'http://' + typed);
        const path = found ? pagePath(found.path) : null;
        return path !== null && isPort(found.port) ? { port: found.port, path } : null;
    }

    // The path of a page as the server takes it (codeStudioPortStart), or null for what is no path: an address, a way out of the
    // page, a line break, half a character. A missing first slash is added, so "admin" is "/admin".
    function pagePath(text) {
        const typed = String(text == null ? '' : text);
        if (/[\x00-\x1f\x7f\p{Cs}]/u.test(typed)) return null;
        const path = typed.trim();
        if (!path) return '/';
        if (path.includes('\\') || path.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(path)) return null;
        const whole = path.startsWith('/') ? path : '/' + path;
        const names = whole.split(/[?#]/, 1)[0];
        if (/%(?![0-9a-f]{2})/i.test(names)) return null;
        return names.replace(/%2e/gi, '.').replace(/%2f/gi, '/').split('/').includes('..') ? null : whole;
    }

    /* ---- The frame ---- */

    // Without allow-modals: alert() and prompt() would come up in front of the whole desktop, stop it and could ask for a password.
    const SANDBOX = 'allow-scripts allow-forms allow-popups allow-downloads';
    const PAGE_OF_PATH = /^\/code-studio-port\/[0-9A-Za-z_-]{16,}(?:\/|$)/;
    const HOST_OF_LOCALHOST = /^cs-[0-9a-f]{32}\.localhost$/;

    // The rights of the frame for this address, or null when it must not be shown at all. There is no frame with fewer rights
    // instead: an address that does not look as the server makes it is a mistake that should be seen.
    //   mode         of the server: 'gateway', 'localhost' or 'path'
    //   url          of the page, exactly as the server has sent it
    //   pageOrigin   location.origin of AuraGo
    // allow-same-origin gives the page its own origin back. On an address of AuraGo that would be the origin of AuraGo, with all
    // its rights. So it needs another host: another port is not enough, because cookies do not know ports.
    function frameSandbox(mode, url, pageOrigin) {
        const own = parsed(pageOrigin);
        if (!own || !/^https?:$/.test(own.protocol) || !own.hostname) return null;
        // A browser reads over spaces and line breaks, and takes a backslash for a slash.
        if (typeof url !== 'string' || /[\x00-\x20\x7f\\]/.test(url)) return null;
        if (mode === 'path') {
            const page = /^\/(?!\/)/.test(url) ? parsed(url, own.origin) : null;
            return page && page.origin === own.origin && PAGE_OF_PATH.test(page.pathname) ? SANDBOX : null;
        }
        if (mode !== 'gateway' && mode !== 'localhost') return null;
        const authority = /^https?:\/\/([^/?#]+)/i.exec(url);
        const page = authority && !authority[1].includes('@') ? parsed(url) : null;
        if (!page || page.hostname.endsWith('.')) return null;
        const host = own.hostname.replace(/\.+$/, '');
        if (page.hostname === host || (OWN_COMPUTER.test(page.hostname) && OWN_COMPUTER.test(host) && page.port === own.port)) return null;
        if (mode === 'localhost' ? !HOST_OF_LOCALHOST.test(page.hostname) : own.protocol === 'https:' && page.protocol !== 'https:') return null;
        return SANDBOX + ' allow-same-origin';
    }

    // The code in a message of an error page, '' when it is no such message. Any page can send one, so it is only a hint.
    function messageCode(data) {
        if (!data || typeof data !== 'object' || data.type !== 'aurago:port-error' || typeof data.code !== 'string') return '';
        return /^[a-z_]{1,40}$/.test(data.code) ? data.code : '';
    }

    // What the proxy of a port can say on its error page (writeCodeStudioPortError and what leads there). The login and the rules
    // are not among it: only an answer to AuraGo itself says how those are.
    const PAGE_CODES = [
        'port_expired', 'forbidden_origin', 'no_service_worker', 'port_https', 'port_not_http', 'port_headers_too_large', 'port_redirect_blocked', 'port_redirect_invalid', 'port_timeout',
        'port_connection_lost', 'port_not_listening', 'port_not_loopback', 'port_refused', 'port_forwarding_disabled', 'ports_busy', 'ports_unavailable', 'ports_unsupported', 'tunnel_unavailable', 'container_changed'
    ];

    function isPageCode(code) { return PAGE_CODES.includes(code); }

    /* ---- The keyboard ---- */

    // Whether the user has put the keyboard into the page. A browser tells the desktop that it went there, but not by whom.
    //   tab       Tab was pressed last, and no control of AuraGo got the keyboard by it
    //   over      the mouse is over the page
    //   typed     the last thing that was done in AuraGo was a key, so the hand is not known to be at the mouse
    //   finger    the last press was one of a finger or a pen, which nobody sees coming
    //   pressed   the browser knows of a press, and it was none in AuraGo
    function keyboardIsGiven({ tab = false, over = false, typed = false, finger = false, pressed = false }) { return tab || pressed || (over || finger) && !typed; }

    const TAKEN_WITHIN_MS = 60000;
    const TAKEN_MAX = 2;

    // times: when a page has taken the keyboard by itself, the last time at the end. Once can be an accident.
    function takenTooOften(times) { return times.length >= TAKEN_MAX && times.at(-1) - times.at(-TAKEN_MAX) < TAKEN_WITHIN_MS; }

    /* ---- The list ---- */

    // The answer of the server with nothing in it that cannot be drawn or compared.
    function readPorts(list) {
        const seen = new Set();
        return (Array.isArray(list) ? list : []).filter(entry => entry && isPort(entry.port) && !seen.has(entry.port) && seen.add(entry.port)).map(entry => ({
            port: entry.port, pid: Number(entry.pid) || 0, process: cleanLabel(entry.process), run_id: typeof entry.run_id === 'string' ? entry.run_id : '',
            debug_session: typeof entry.debug_session === 'string' ? entry.debug_session : '', // never both
            addresses: (Array.isArray(entry.addresses) ? entry.addresses : []).map(address => cleanLabel(address))
        })).sort((a, b) => a.port - b.port);
    }

    function sameProcess(a, b) { return a.pid === b.pid && a.run_id === b.run_id && a.debug_session === b.debug_session; }

    // came, went: entries. again: those of the ports another process listens on now. changed: anything is different at all.
    function diffPorts(before, after) {
        const known = new Map(before.map(entry => [entry.port, entry]));
        const there = new Set(after.map(entry => entry.port));
        return {
            came: after.filter(entry => !known.has(entry.port)), went: before.filter(entry => !there.has(entry.port)),
            again: after.filter(entry => known.has(entry.port) && !sameProcess(known.get(entry.port), entry)), changed: JSON.stringify(before) !== JSON.stringify(after)
        };
    }

    // Who is behind a port: the entry a run was started with, so that a restart is no stranger, else the name of the process.
    function ownerOf(entry, run) { return run ? `run:${run.entry || run.name}` : `process:${entry.process}`; }

    // What has happened to the program behind a page that is open. page: { entry, owner } as it was opened. entry, owner: now.
    //   'same'   nothing      'gone'   nobody listens      'again'   it was restarted      'other'   somebody else listens
    function whatHappened(page, entry, owner) {
        if (!entry) return 'gone';
        if (!page.entry || sameProcess(page.entry, entry)) return 'same';
        return page.owner === owner ? 'again' : 'other';
    }

    // Databases, and the debugger of Node, which opens beside the program.
    const NO_PAGES = [3306, 5432, 6379, 9229, 11211, 27017];
    const FIRST_RANDOM_PORT = 32768;

    // Whether a port is worth an offer. run: the one that listens, or null. named: the ports its output has named.
    function isOffered(entry, run, named) {
        if (!run || run.state !== 'running' || ['test', 'clone'].includes(run.kind) || NO_PAGES.includes(entry.port)) return false;
        return entry.port < FIRST_RANDOM_PORT || !!(named && named.has(entry.port));
    }

    // The page people want comes first: a program with several ports names that one.
    function offeredFirst(entries, named) {
        const rank = entry => (named && named.has(entry.port) ? 0 : 1);
        return entries.slice().sort((a, b) => rank(a) - rank(b) || a.port - b.port);
    }

    // The ports of addresses in the output of a program: "http://localhost:5173/", "listening on :8080", "port 3000".
    const COLOURS = /\x1b\[[0-9;:]*[A-Za-z]/g; // Vite writes the number in bold
    const NAMED_PORT = /(?:https?:\/\/[^\s/:"'<>]+|(?<![\w.:\])])(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]|\*)?):(\d{2,5})(?!\d)|\bport[ :=]{1,3}(\d{2,5})(?!\d)/gi;

    function portsIn(output) {
        const ports = new Set();
        for (const [, address, word] of String(output).replace(COLOURS, '').matchAll(NAMED_PORT)) ports.add(Number(address || word));
        return Array.from(ports).filter(isPort);
    }

    // The pause before the next question. since: of the last start, or of the last sign that a server is coming.
    function pollDelay({ now, since = 0, failures = 0 }) {
        const age = Math.abs(now - since);
        const pause = age < 10000 ? 1000 : age < 60000 ? 3000 : 10000;
        return failures ? Math.max(pause, Math.min(30000, 1000 * 2 ** Math.min(failures, 5))) : pause;
    }

    /* ---- Words ---- */

    // Who can reach the port. remote: on a server over SSH. The container of AuraGo is in no network but that of Docker.
    function audienceText(addresses, remote) {
        const own = address => /^(?:127\.|::1$|\[::1\]$|::ffff:127\.)/.test(address);
        const all = address => /^(?:0\.0\.0\.0|::|\[::\]|\*)$/.test(address);
        if (!addresses.length) return null;
        if (addresses.every(own)) return label('portAudienceOwn', 'only in this workspace');
        if (addresses.some(all)) return remote ? label('portAudienceNetwork', 'visible in the network') : label('portAudienceContainer', 'visible to other containers');
        return label('portAudienceSome', 'on {{address}}', { address: addresses.filter(address => !own(address)).join(', ') });
    }

    const MODES = {
        gateway: 'Own address below the preview domain',
        localhost: 'Own address on this computer',
        path: 'Shown inside AuraGo, with limits'
    };
    const REASONS = {
        local_browser: 'Your browser runs on the same computer as AuraGo.',
        preview_domain_missing: 'No preview domain is set. With one, every page works without limits.',
        preview_domain_invalid: 'The preview domain does not fit. It must be on another site than AuraGo.',
        preview_disabled: 'A preview domain is set, but isolated previews are switched off.',
        https_required: 'The preview domain needs HTTPS. AuraGo is open over plain HTTP.',
        login_disabled: 'The preview domain needs the login of AuraGo, which is switched off.'
    };
    const WAYS_OUT = { preview_domain_missing: 'domain', preview_domain_invalid: 'domain', preview_disabled: 'domain', https_required: 'https', login_disabled: 'login' };
    const LIMITS = {
        cookies: 'Cookies do not work, and with them most logins.',
        script_cookies: 'Cookies that a script sets only work when the page is open in its own tab.',
        storage: 'What the page stores is gone after a reload.',
        databases: 'Databases in the browser (IndexedDB, Cache Storage) do not work.',
        workers: 'Web workers and service workers do not run.',
        client_routing: 'Client-side routers that read the address of the page can show the wrong view.',
        script_location: 'A script that sends the browser to an address from the root leaves the page.'
    };
    const textOf = (area, texts, id) => (Object.hasOwn(texts, id) ? label(`${area}_${id}`, texts[id]) : null);

    function modeText(mode) { return textOf('portMode', MODES, mode); }

    function reasonText(reason) { return textOf('portReason', REASONS, reason); }

    function limitText(limit) { return textOf('portLimit', LIMITS, limit); }

    // 'domain' (set up the preview domain), 'https', 'login' or ''.
    function wayOut(reason) { return Object.hasOwn(WAYS_OUT, reason) ? WAYS_OUT[reason] : ''; }

    // What a page in this mode cannot do, for as long as none is open that has said it itself.
    function limitsOf(mode) {
        if (mode === 'path') return Object.keys(LIMITS).filter(limit => limit !== 'script_cookies');
        return Object.hasOwn(MODES, mode) ? ['script_cookies'] : [];
    }

    /* ---- What to do about an error ---- */

    const OUTPUT = { steps: ['output'], waits: true };
    const AGAIN = { steps: ['retry'], waits: true };
    const START = { steps: ['start', 'output', 'retry'], waits: true, late: true }; // the last only while it runs
    const ERRORS = {
        port_not_listening: START,
        port_refused: START,
        port_not_loopback: { steps: ['output', 'retry'], waits: true, hint: label('portHintHost', 'Vite and Uvicorn, for example, take --host 127.0.0.1.') },
        port_https: OUTPUT,
        port_not_http: OUTPUT,
        port_headers_too_large: OUTPUT,
        port_redirect_invalid: OUTPUT,
        port_redirect_blocked: OUTPUT,
        port_timeout: AGAIN,
        port_connection_lost: { ...AGAIN, late: true },
        container_changed: AGAIN,
        port_expired: { steps: ['reopen'] },
        port_forwarding_disabled: { hint: label('portHintForwarding', 'Whoever manages this server can allow it in sshd_config with "AllowTcpForwarding local".') },
        ports_unsupported: { steps: [] },
        invalid_port: { steps: [] },
        invalid_path: { steps: [], place: 'path' },
        forbidden_origin: { steps: [], place: 'note' },
        no_service_worker: { steps: [], place: 'note' },
        unauthorized: { steps: ['sign-in', 'retry'] },
        access_revoked: { steps: ['sign-in', 'retry'] },
        desktop_readonly: { steps: [] }
    };

    // steps   the ways on, the best one first: 'start', 'retry', 'reopen', 'output', 'sign-in'
    // waits   it can be over as soon as the program was started again, so the page then loads by itself
    // late    a program that is just starting answers like this for a moment
    // place   where it is said: 'page' instead of the page, 'path' at the field, 'note' beside a page that goes on
    // hint    one more sentence that helps, or null
    function portErrorInfo(code) {
        return { steps: ['retry'], waits: false, late: false, place: 'page', hint: null, ...(Object.hasOwn(ERRORS, code) ? ERRORS[code] : {}) };
    }

    return {
        isPort, localAddress, typedPort, pagePath, frameSandbox, messageCode, isPageCode, PAGE_CODES, keyboardIsGiven, takenTooOften, readPorts, diffPorts, ownerOf, whatHappened, isOffered, offeredFirst, portsIn, pollDelay,
        audienceText, modeText, reasonText, limitText, wayOut, limitsOf, portErrorInfo
    };
});

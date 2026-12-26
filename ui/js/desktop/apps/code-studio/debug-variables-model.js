/* The tree of values: what is open, what has changed, what is covered. Package D3. It asks nothing and draws nothing; all that
   changes is the tree it is given.
     What must not be read by somebody who looks over a shoulder. For every part that shows a value or hands it on:
       isSecretName(name)           password, apiKey, "X-Auth-Token" …, also when one of these stands in an expression
       coverText(text)              the text with a cover over what stands behind such a name in it, over logins in addresses and keys
       coverValue(name, value)      the same for a value with a name; the whole of it when the name says so
       coverRefusal(text, refusal)  what the debugger says when it cannot evaluate a text: "invalid literal for int(): 'hunter2'"
       coverOutput(text, secrets)   the same for the many lines a program has printed
       COVER                        what is shown instead
     toneOf(value)                  'string', 'number', 'keyword' or '', for the colours of the code

     newTree() -> tree
     beginStop(tree, place, stop)   everything in it is old now, and stays until something new comes. place: which function at which
                                    depth, for the comparison with the last stop there. stop: the same for the same stop
     useRoots(tree, roots)          [{ key, name, item, scope, closed, note }]. scope: a heading, which goes when it is the only one
     useRoot(tree, root)            only this one, for a list whose values come one by one
     arrangeRoots(tree, roots)      which there are, and their order; what is known of them stays
     toLoad(tree) -> [node]         what is open and has not been read since
     partsOf(tree, node) -> { item, options } or null    what to ask for it; null when that is known without a question
     beginLoad(tree, node)          useParts(tree, node, items)     failLoad(tree, node, { why, text })     retryLoad(tree, node)
     setOpen(tree, node, open)      showMore(tree, node)     uncover(tree, node, on)
     endTree(tree)                  nothing can be asked for any more: what was read stays, all else is only its text
     rowsOf(tree) -> [row]          { key, kind, node, level, size, place, parent, open, parts }, see there
     shownOf(tree, node) -> { name, type, text, covered, secret }     typeBeside(item) -> its type, where the value does not say it
     node      { path, item, name, kind: 'scope', 'value' or 'group', changed, … }. The path is the same at every stop */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugVariablesModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const GROUP = 100;       // elements in a group. A list with fewer of them has none
    const PAGE = 200;        // rows at once of what has no groups
    const DEEP = 20;         // what lies deeper is not opened again by itself
    const LONG = 2000;       // so much of a value is looked at. No row shows more
    const PLACES = 40;       // functions whose last values are remembered
    const COVER = '••••••';
    const STEP = String.fromCharCode(31); // between the parts of a path

    /* ---- What is covered ---- */

    // Also in the languages of AuraGo, as far as nobody means something else by the word.
    const PASSWORD = 'password|passwd|passwort|passwoerter|passw\u00f6rter|passphrase|passcode|kennwort|kennwoerter|kennw\u00f6rter|motdepasse|contrase(?:n|\u00f1|ny)a|senha|wachtwoord|adgangskode|passord|'
        + 'l(?:o|\u00f6)senord|has(?:l|\u0142)o|heslo|\u03ba\u03c9\u03b4\u03b9\u03ba\u03cc\u03c2|\u30d1\u30b9\u30ef\u30fc\u30c9|\u5bc6\u7801|\u5bc6\u78bc|\u53e3\u4ee4';
    const KEY = '(?:api|access|auth|private|secret|master|encrypt(?:ion)?|decrypt(?:ion)?|cipher|crypto|sign(?:ing|ature)?|hmac|aes|shared|service|session|account|vault|webhook|deploy|licen[cs]e)key';
    const MORE = `secret|${KEY}|credential|sess(?:ion)?id|conn(?:ection)?(?:string|str)|pincode|zugangsdaten|geheimnis`;
    const SECRET = new RegExp(`^(?:${PASSWORD}|${MORE}|pwd|pw|mdp|token|bearer|jwt|otp|totp|cvv|cvc|dsn|authorization|cookie|cred)s?$`);
    // Written in one word: dbpassword, accesstoken, userpass.
    const SECRET_END = new RegExp(`(?:${PASSWORD}|(?:${MORE})s?|(?:access|auth|refresh|session|bearer|csrf|xsrf|login|api|id|bot|user)tokens?|(?:db|sql|user|smtp|imap|mail|root|admin|login|ssh|ftp|app|http|proxy|redis)pass)$`);
    // The last pass, a low pass and the pass of a test open nothing, and most pins are those of a chip.
    const OTHER_PASS = new Set(['first', 'second', 'third', 'last', 'next', 'prev', 'previous', 'current', 'final', 'one', 'two', 'three', 'single', 'multi', 'per', 'each', 'by', 'sub', 'low', 'high', 'band', 'all',
        'render', 'shadow', 'depth', 'light', 'forward', 'backward', 'geometry', 'post', 'compute', 'optimization', 'compiler', 'did', 'does', 'will', 'can', 'could', 'must', 'should', 'may', 'to', 'not', 'no',
        'is', 'test', 'tests', 'check', 'checks', 'boarding', 'mountain']);
    const OWN_PIN = new Set(['user', 'card', 'sim', 'login', 'door', 'access', 'unlock', 'security', 'account', 'parental', 'alarm', 'phone', 'bank', 'new', 'old', 'my', 'the', 'admin', 'device']);
    // tokenCount and secret_name are about a secret, they are none.
    const ABOUT = new Set(['count', 'counts', 'counter', 'length', 'len', 'limit', 'limits', 'max', 'min', 'size', 'total', 'used', 'usage', 'budget', 'name', 'names', 'type',
        'types', 'kind', 'expires', 'expiry', 'expiration', 'ttl', 'age', 'index', 'position', 'pos', 'start', 'end', 'offset', 'enabled', 'required', 'valid', 'field', 'label']);

    const wordsOf = name => name.replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

    function isSecretWord(name) {
        const words = wordsOf(name);
        const [before, last] = [words.at(-2), words.at(-1)];
        if (!words.length || ABOUT.has(last)) return false;
        if ((last === 'pass' && !OTHER_PASS.has(before)) || (last === 'pin' && (!before || OWN_PIN.has(before)))) return true;
        return SECRET_END.test(words.join('')) || words.some((word, i) => SECRET.test(word) || SECRET_END.test(word) || (i > 0 && SECRET.test(words[i - 1] + word)));
    }

    // headers["X-Auth-Token"] and cfg.Password: one of the names in it is enough.
    function isSecretName(name) {
        return (String(name || '').slice(0, LONG).match(/[\p{L}_$][\p{L}\p{N}_$-]*/gu) || []).some(isSecretWord);
    }

    // There is nothing to see in these, and an empty password is what somebody may be looking for.
    const NOTHING = /^(?:|true|false|nil|null|none|undefined|<nil>|<optimized out>|""|''|``|b''|b""|\[\]|\{\}|\(\)|0|(?:\[\][^ ]+ )?len: 0, cap: 0.*)$/i;
    const NUMBER = /^[-+]?\d[\d_.,]*$/;
    const COUNTED = /\btokens\b|_tokens|Tokens|\(|^[Pp]ass$/; // maxTokens, len(password), and how many tests have passed

    function hidesNothing(name, value) {
        const text = value.trim();
        return NOTHING.test(text) || (NUMBER.test(text) && COUNTED.test(name));
    }

    const BETWEEN = /\s{0,4}(?::=|=>|:|=(?!=))\s{0,4}/y;
    const WORD = /[\p{L}_$][\p{L}\p{N}_$.-]*/uy;
    // In a text: password=x&…, {\"token\":\"x\"}, Authorization: Bearer x
    const INSIDE = /(?:\\*["'])?([A-Za-z_$][\w$.-]*)(?:\\*["'])?\s{0,4}(?::=|=>|[:=])\s{0,4}/g;
    const HELD = /((?:\\*["'])?(?:(?:Bearer|Basic|Digest|Token) +)?)([^\s"'\\&;,<>{}[\]()]+)/y;
    const LOGIN = /(\b[a-z][a-z0-9+.-]{0,20}:\/\/[^\s:@/"'\\]{0,200}:)([^\s@/"'\\]+)(?=@)/gi;
    const LOOKS = new RegExp('\\b(?:(Bearer|Basic) +[\\w.~+/=-]{8,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\\w{20,}|glpat-[\\w-]{16,}|sk-[\\w-]{20,}|xox[abeoprs]-[\\w-]{10,}'
        + '|AKIA[0-9A-Z]{16}|eyJ[\\w-]{8,}\\.[\\w-]{8,}(?:\\.[\\w-]+)?)', 'g');
    const PRIVATE_KEY = /(-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----)[\s\S]*|AGE-SECRET-KEY-[\s\S]*/;

    const KEY_LINES = /(-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----)[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----|$)/g;

    function coverInside(text) {
        const plain = text.replace(PRIVATE_KEY, (all, head = '') => `${head} ${COVER}`.trim()).replace(LOGIN, `$1${COVER}`).replace(LOOKS, (all, scheme) => (scheme ? `${scheme} ${COVER}` : COVER));
        return coverNamed(plain);
    }

    // "log in: password=x": what stands behind a harmless name can be the name of a secret, so the next look begins there.
    function coverNamed(text) {
        let covered = '';
        let at = 0;
        INSIDE.lastIndex = 0;
        for (let found = INSIDE.exec(text); found; found = INSIDE.exec(text)) {
            const [, name] = found;
            if (!isSecretWord(name)) continue;
            HELD.lastIndex = INSIDE.lastIndex;
            const held = HELD.exec(text);
            if (!held || held[2].startsWith(COVER) || hidesNothing(name, held[2]) || (/^pass$/i.test(name) && !/["']$/.test(held[1]) && !/=\s*$/.test(found[0]))) continue;
            covered += text.slice(at, INSIDE.lastIndex) + held[1] + COVER;
            at = INSIDE.lastIndex = HELD.lastIndex;
        }
        return covered + text.slice(at);
    }

    // "First pass: reading the files" is a sentence. A password stands in quotation marks or is one word.
    const isSentence = (name, held) => /^pass$/i.test(name) && !/^["'`]/.test(held) && /\s/.test(held.trim());

    // Behind the end of a text in quotation marks, which may be cut off.
    function afterQuoted(text, from) {
        for (let at = from + 1; at < text.length; at++) {
            if (text[at] === '\\') at++;
            else if (text[at] === text[from]) return at + 1;
        }
        return text.length;
    }

    // The one in "can't log in" begins no quotation. In b'x' and f'x' of Python it does.
    function isApostrophe(text, at) {
        return text[at] === "'" && at > 0 && /^\p{L}/u.test(text.slice(at + 1, at + 3)) && /[\p{L}\p{N}]$/u.test(text.slice(Math.max(0, at - 2), at))
            && !/(?:^|[^\p{L}\p{N}_])[bfru]{1,2}$/iu.test(text.slice(Math.max(0, at - 3), at));
    }

    // Behind a value that stands in a summary: at the comma or the bracket that ends it. A list of Delve has commas before it begins.
    function afterValue(text, from) {
        let depth = 0;
        let at = from;
        while (at < text.length) {
            const sign = text[at];
            if ('"\'`'.includes(sign)) {
                at = afterQuoted(text, at);
                continue;
            }
            if ('{[('.includes(sign)) {
                depth++;
            } else if ('}])'.includes(sign)) {
                if (!depth) return at;
                depth--;
            } else if (!depth && ',;\n'.includes(sign) && !/(?:len|cap): \d+$/.test(text.slice(Math.max(from, at - 24), at))) {
                return at;
            }
            at++;
        }
        return at;
    }

    // Behind a value as a shell reads it: up to the next space that stands in no quotation marks.
    function afterWord(text, from) {
        const word = /^(?![`{[(])(?:"(?:\\.|[^"\\])*"?|'[^']*'?|[^\s"'])+/.exec(text.slice(from, from + LONG));
        return word ? from + word[0].length : afterValue(text, from);
    }

    // words: in a command and in most messages "TOKEN=x ./start" goes on behind the word.
    function coverText(value, { words = false } = {}) {
        const text = String(value === undefined || value === null ? '' : value);
        // Most values are short and have no name in them.
        if (!/[:=_-]|["'`]\s*,|AKIA|eyJ|Bearer|Basic/.test(text)) return text;
        let covered = '';
        let at = 0;
        while (at < text.length) {
            const quoted = '"\'`'.includes(text[at]) && !isApostrophe(text, at);
            WORD.lastIndex = at;
            const word = quoted ? null : WORD.exec(text);
            if (!quoted && !word) {
                covered += text[at++];
                continue;
            }
            const end = quoted ? afterQuoted(text, at) : at + word[0].length;
            const name = quoted ? text.slice(at + 1, end - 1) : word[0];
            BETWEEN.lastIndex = end;
            const between = name.length < 200 && BETWEEN.exec(text);
            if (between && isSecretWord(name)) {
                const from = end + between[0].length;
                const to = words && between[0] === '=' ? afterWord(text, from) : afterValue(text, from);
                const own = text.slice(from, to);
                covered += text.slice(at, from) + (hidesNothing(name, own) || isSentence(name, own) ? own : COVER);
                at = to;
                continue;
            }
            const from = quoted && isSecretWord(name) ? besideName(text, at, end) : between && NAMER.test(name) ? besideNamer(text, end + between[0].length) : 0;
            const to = from ? afterValue(text, from) : 0;
            covered += text.slice(at, from || end) + (from ? hidesNothing(name, text.slice(from, to)) ? text.slice(from, to) : COVER : '');
            at = to || end;
        }
        return coverInside(covered);
    }

    // ('password', 'x') and ["password","x"]: where the value begins, 0 when this is no pair. A list of names has more or fewer of them.
    function besideName(text, at, end) {
        if (!/[([{]\s*[rbuf]{0,2}$/i.test(text.slice(Math.max(0, at - 6), at))) return 0;
        const comma = /^\s{0,4},\s{0,4}/.exec(text.slice(end, end + 9));
        const from = comma ? end + comma[0].length : 0;
        return from && /^\s*(?:[)\]}\u2026]|\.\.\.|$)/.test(text.slice(afterValue(text, from))) ? from : 0;
    }

    // {Key: "password", Value: "x"}, seen from the first value.
    const NAMER = /^(?:key|name|k|header|field)$/i;
    const NAMED = /^\s{0,4},\s{0,4}["']?(?:value|val|v|content|data)["']?\s{0,4}[:=]\s{0,4}/i;

    function besideNamer(text, at) {
        if (!'"\'`'.includes(text[at]) || !text[at]) return 0;
        const end = afterQuoted(text, at);
        const found = isSecretWord(text.slice(at + 1, end - 1)) && NAMED.exec(text.slice(end, end + 40));
        return found ? end + found[0].length : 0;
    }

    // The same for what a program has printed. Every line for itself: an apostrophe or "token:" at the end of a line says nothing about
    // the next one. Only a key goes over many lines, and what stands behind it is wanted. secrets: values to cover wherever they stand.
    function coverOutput(value, secrets = []) {
        const text = secrets.reduce((rest, secret) => rest.replaceAll(secret, COVER), String(value === undefined || value === null ? '' : value));
        return text.replace(KEY_LINES, `$1 ${COVER}`).split('\n').map(line => coverText(line, { words: true })).join('\n');
    }

    function coverValue(name, value) {
        const text = String(value === undefined || value === null ? '' : value);
        return isSecretName(name) && !hidesNothing(String(name), text) ? COVER : coverText(text);
    }

    // The same pair, seen from the parts of the value: the first or `key` says what the second or `value` is.
    const FIRST = /^(?:\[?0\]?|key|name|k|header|field)$/i;
    const SECOND = /^(?:\[?1\]?|value|val|v|content|data)$/i;
    const inQuotes = value => (/^[rbuf]{0,2}(["'`])([^]*)\1$/i.exec(String(value || '').trim()) || [])[2] || '';

    function isNamedBeside(parent, name) {
        const items = parent && parent.items;
        if (!items || !SECOND.test(name)) return false;
        const first = items.find(item => !item.group && FIRST.test(item.name));
        return !!first && isSecretWord(inQuotes(first.value)) && items.filter(item => !item.group && /^\[?\d+\]?$/.test(item.name)).length <= 2;
    }

    // Python and JavaScript name the value that did not fit. What stands in the text itself and the name of a type are no secret.
    const KINDS = /^(?:int|str|bytes|float|complex|bool|list|dict|tuple|set|object|function|method|module|type|NoneType|string|number|boolean|undefined|null)$/;

    function coverRefusal(text, refusal) {
        const words = coverText(refusal);
        if (!isSecretName(text)) return words;
        let covered = '';
        for (let at = 0; at < words.length;) {
            const end = '"\'`'.includes(words[at]) && !isApostrophe(words, at) ? afterQuoted(words, at) : at + 1;
            const own = words.slice(at + 1, end - 1);
            covered += end > at + 1 && own && own !== COVER && !text.includes(own) && !KINDS.test(own) ? words[at] + COVER + words[at] : words.slice(at, end);
            at = end;
        }
        return covered;
    }

    /* ---- Words of a row ---- */

    function toneOf(value) {
        const text = String(value || '');
        if (/^[rbuf]{0,2}["'`]/i.test(text)) return 'string';
        if (/^[-+]?(?:\d|\.\d|Infinity$|NaN$|inf$|nan$)/.test(text)) return 'number';
        return /^(?:true|false|nil|null|none|undefined|<nil>)$/i.test(text) ? 'keyword' : '';
    }

    // A value that says what it is needs no type beside it.
    function typeBeside({ shown, ref }) {
        const { value, type } = shown;
        if (!type || (type.length > 1 && value.startsWith(type))) return '';
        if (value === 'nil' || value === '<nil>' || /^chan /.test(type)) return type;
        return ref > 0 && /^(?:$|[{[(<*&]|len: |0x)/.test(value) ? type : '';
    }

    /* ---- The tree ---- */

    function newTree() {
        return { nodes: new Map(), roots: [], wish: new Map(), uncovered: new Set(), seen: new Map(), memory: { stop: -1, now: new Map(), before: null }, place: '', stop: -1, round: 0, confirmed: new Map() };
    }

    // Whoever holds a key goes on before every value is known. A row that still shows the one of an earlier stop is compared with
    // that, otherwise its mark would come and go with the speed of the answers.
    function keepSkipped(tree) {
        const { memory, place, nodes } = tree;
        const visit = path => {
            const node = nodes.get(path);
            if (!node.fresh && node.text && node.place === place && !memory.now.has(path)) memory.now.set(path, node.text);
            if (isOpen(tree, node)) (node.kids || []).forEach(visit);
        };
        tree.roots.forEach(visit);
    }

    function beginStop(tree, place, stop) {
        keepSkipped(tree);
        tree.round++;
        tree.nodes.forEach(node => { node.fresh = node.done = node.busy = node.asked = false; });
        if (tree.stop !== stop) {
            tree.uncovered.clear();
            tree.confirmed.clear();
        }
        Object.assign(tree, { stop, place });
        const known = tree.seen.get(place);
        tree.seen.delete(place);
        // Once more at the same stop: somebody has changed a value, or comes back to this function.
        const before = !known ? null : known.stop === stop ? new Map([...known.now, ...(known.before || [])]) : known.now;
        tree.memory = { stop, now: new Map(), before };
        tree.seen.set(place, tree.memory);
        if (tree.seen.size > PLACES) tree.seen.delete(tree.seen.keys().next().value);
    }

    // The same name twice gets a number: a shadowed variable, two blocks.
    function pathsOf(parent, names) {
        const times = new Map();
        return names.map(name => {
            const part = String(name).slice(0, 400).replaceAll(STEP, ' ');
            const nth = (times.get(part) || 0) + 1;
            times.set(part, nth);
            return parent + part + (nth > 1 ? `${STEP}#${nth}` : '');
        });
    }

    // Some debuggers read a scope once per stop and go on showing the old value of a variable that was set in between. The answer to
    // setting it is newer than that. As soon as anything but the old value is read, or code was run, that counts.
    const confirmedKey = (place, path) => place + STEP + STEP + path;

    function confirmValue(tree, path, item, before, place = tree.place) { tree.confirmed.set(confirmedKey(place, path), { item, before }); }

    function forgetConfirmed(tree) { tree.confirmed.clear(); }

    function readItem(tree, path, item) {
        const key = confirmedKey(tree.place, path);
        const known = item && tree.confirmed.get(key);
        if (!known) return item;
        if (item.value === known.before) {
            const { value, type, shown, ref, named, indexed, at } = known.item;
            return { ...item, value, type: type || item.type, shown: { ...shown, type: shown.type || item.shown.type }, ref, named, indexed, at };
        }
        tree.confirmed.delete(key);
        return item;
    }

    function put(tree, path, fields) {
        const node = tree.nodes.get(path) || { path, kids: null, items: null, most: PAGE };
        const parent = tree.nodes.get(fields.parent) || null;
        Object.assign(node, { note: null }, fields, { item: readItem(tree, path, fields.item), level: parent ? parent.level + 1 : 0, fresh: true, done: false, busy: false, asked: false });
        node.secret = (node.kind === 'value' && (isSecretName(node.name) || isNamedBeside(parent, node.name))) || !!(parent && parent.secret);
        remember(tree, node);
        if (!hasParts(node)) dropKids(tree, node);
        tree.nodes.set(path, node);
    }

    function remember(tree, node) {
        node.changed = false;
        node.shown = null;
        node.text = '';
        if (node.kind !== 'value' || !node.item) return;
        const { value, type } = node.item;
        const text = [type, value.length, value.slice(0, LONG)].join(STEP);
        const { now, before } = tree.memory;
        node.changed = !!before && before.has(node.path) && before.get(node.path) !== text;
        now.set(node.path, text);
        Object.assign(node, { text, place: tree.place });
    }

    function dropKids(tree, node) {
        (node.kids || []).forEach(path => dropNode(tree, path));
        node.kids = node.items = null;
    }

    function dropNode(tree, path) {
        const node = tree.nodes.get(path);
        if (!node) return;
        dropKids(tree, node);
        tree.nodes.delete(path);
    }

    function useRoots(tree, roots) {
        // The outermost of two blocks keeps its name when the program goes into another one.
        const paths = pathsOf('', roots.map(({ key, name }) => (key === undefined ? name : key)).reverse()).reverse();
        const wanted = new Set(paths);
        tree.roots.filter(path => !wanted.has(path)).forEach(path => dropNode(tree, path));
        roots.forEach(({ name, item = null, scope = false, closed = false, note = null }, i) => put(tree, paths[i], { parent: '', name, item, note, closed, kind: scope ? 'scope' : 'value' }));
        tree.roots = paths;
    }

    function useRoot(tree, { key, name, item = null, note = null }) {
        if (tree.roots.includes(key)) put(tree, key, { parent: '', name, item, note, closed: false, kind: 'value' });
    }

    function arrangeRoots(tree, roots) {
        const keys = roots.map(({ key }) => key);
        tree.roots.filter(path => !keys.includes(path)).forEach(path => dropNode(tree, path));
        roots.filter(({ key }) => !tree.nodes.has(key)).forEach(({ key, name }) => {
            tree.nodes.set(key, { path: key, parent: '', name, kind: 'value', item: null, kids: null, items: null, most: PAGE, level: 0, note: null, fresh: false, done: false, busy: false, asked: false, changed: false, secret: isSecretName(name) });
        });
        tree.roots = keys;
    }

    const isGrouped = node => node.kind !== 'group' && !!node.item && node.item.indexed >= GROUP;
    const hasParts = node => node.kind !== 'value' || (!!node.item && node.item.ref > 0);

    // The headings that say something. One alone does not.
    function headsOf(tree) {
        const all = tree.roots.map(path => tree.nodes.get(path));
        const some = all.filter(node => node.kind !== 'scope' || node.closed || !node.kids || node.note || node.kids.length);
        const nodes = some.length ? some : all.slice(0, 1);
        return { nodes, bare: nodes.length === 1 && nodes[0].kind === 'scope' && !nodes[0].closed };
    }

    function isOpen(tree, node) {
        if (!hasParts(node) || (node.item && node.item.lazy)) return false;
        const wish = tree.wish.get(node.path);
        if (node.kind !== 'scope') return !!wish;
        return headsOf(tree).bare || (wish === undefined ? !node.closed : wish);
    }

    function setOpen(tree, node, open) {
        if (!hasParts(node)) return;
        // A getter runs when it is asked for. That is once, for this stop, and never by itself.
        if (node.item && node.item.lazy) node.asked = open;
        else tree.wish.set(node.path, open);
    }

    function endTree(tree) {
        tree.nodes.forEach(node => {
            if (!node.kids && node.item && node.item.ref > 0) Object.assign(node, { item: { ...node.item, ref: 0 }, ended: true });
        });
    }

    function toLoad(tree) {
        const found = [];
        const visit = path => {
            const node = tree.nodes.get(path);
            const open = isOpen(tree, node);
            if (!open && !node.asked) return;
            if (node.fresh && !node.done && !node.busy && !node.note && node.level < DEEP) found.push(node);
            if (open) (node.kids || []).forEach(visit);
        };
        tree.roots.forEach(visit);
        return found;
    }

    /* ---- Parts ---- */

    // Not more groups than rows at once. Of a very long list they have groups themselves.
    function groupsOf([from, to]) {
        let size = GROUP;
        while ((to - from) / size > PAGE) size *= GROUP;
        const groups = [];
        for (let start = from; start < to; start += size) groups.push({ group: [start, Math.min(to, start + size)] });
        return groups;
    }

    const isLarge = ({ range }) => range[1] - range[0] > GROUP;

    function partsOf(tree, node) {
        if (node.kind === 'group') {
            const [start, end] = node.range;
            return isLarge(node) ? null : { item: tree.nodes.get(node.owner).item, options: { filter: 'indexed', start, count: end - start } };
        }
        const { item } = node;
        if (!isGrouped(node)) return { item, options: {} };
        return item.named > 0 ? { item, options: { filter: 'named' } } : null;
    }

    function beginLoad(tree, node) { node.busy = true; }

    // debugpy puts these first, before the variables of the program.
    const isExtra = ({ name, value, type, ref }) => !value && !type && ref > 0 && /^(?:special|function|class|protected|private) variables$/.test(name);

    function useParts(tree, node, items = []) {
        node.busy = false;
        node.note = null;
        if (node.item && node.item.lazy) {
            node.asked = false;
            if (items.length === 1) node.item = { ...items[0], name: node.item.name, lazy: false };
            else node.note = { why: 'empty', text: '' };
            remember(tree, node);
            return;
        }
        node.done = true;
        const range = node.kind === 'group' ? isLarge(node) && node.range : isGrouped(node) && [0, node.item.indexed];
        node.items = [...(range ? groupsOf(range) : []), ...items.filter(item => !isExtra(item)), ...items.filter(isExtra)];
        useKids(tree, node);
    }

    function useKids(tree, node) {
        const items = node.items.slice(0, node.most);
        const paths = pathsOf(node.path + STEP, items.map(({ group, name }) => (group ? `[${group[0]}…` : name)));
        const wanted = new Set(paths);
        (node.kids || []).filter(path => !wanted.has(path)).forEach(path => dropNode(tree, path));
        items.forEach((item, i) => {
            const old = tree.nodes.get(paths[i]);
            if (old && old.fresh && old.raw === item) return;
            const own = item.group ? { kind: 'group', item: null, owner: node.kind === 'group' ? node.owner : node.path, range: item.group, name: `[${item.group[0]} … ${item.group[1] - 1}]` }
                : { kind: 'value', item, name: item.name };
            put(tree, paths[i], { parent: node.path, raw: item, ...own });
        });
        node.kids = paths;
    }

    function failLoad(tree, node, { why = '', text = '' }) {
        node.busy = node.asked = false;
        if (why === 'old') {
            node.fresh = false; // Its number means nothing any more, so nobody asks with it again until the next stop.
            return;
        }
        node.done = true;
        node.note = { why, text };
    }

    function retryLoad(tree, node) { Object.assign(node, { note: null, done: false }); }

    function showMore(tree, node) {
        node.most += PAGE;
        if (node.items) useKids(tree, node);
    }

    function uncover(tree, node, on) {
        if (on) tree.uncovered.add(node.path);
        else tree.uncovered.delete(node.path);
        node.shown = null;
    }

    /* ---- Rows ---- */

    const inOneLine = text => text.replace(/\s*[\r\n]\s*/g, ' ');

    // covered: something of it is hidden now. secret: the eye has a use, also after it was opened.
    function shownOf(tree, node) {
        const plain = tree.uncovered.has(node.path);
        if (node.shown && node.shown.plain === plain) return node.shown;
        const item = node.kind === 'value' ? node.item : null; // That of a scope is only a number to ask with.
        const all = item ? item.shown.value : '';
        const value = inOneLine(all.slice(0, LONG)) + (all.length > LONG ? '…' : '');
        const cover = node.secret && !hidesNothing(node.name, value) ? COVER : coverText(value);
        const secret = cover !== value;
        node.shown = {
            plain, secret, covered: secret && !plain, name: node.name.replace(/\r\n|[\r\n]/g, '↵'), text: plain ? value : cover, type: item ? typeBeside(item) : '',
            fullType: item ? item.shown.type : ''
        };
        return node.shown;
    }

    // kind 'scope', 'value', 'group'; 'more': there are `left` further rows of the node; 'note': the node has nothing to show, and
    // note says why: null when it is empty, else { why, text }. parent is the key of the row it hangs on.
    function rowsOf(tree) {
        const rows = [];
        const walk = (paths, level, parent) => paths.forEach((path, i) => {
            const node = tree.nodes.get(path);
            const open = isOpen(tree, node);
            rows.push({ key: path, kind: node.kind, node, level, parent, size: paths.length, place: i + 1, open, parts: hasParts(node) });
            if (open) below(node, level + 1, path);
            else if (node.note) note(node, level + 1, path);
        });
        const note = (node, level, parent) => rows.push({ key: `${node.path}${STEP}${STEP}note`, kind: 'note', node, level, parent, note: node.note });
        const below = (node, level, parent) => {
            if (node.kids && !node.note) walk(node.kids, level, parent);
            const left = node.items && !node.note ? node.items.length - node.kids.length : 0;
            if (left > 0) rows.push({ key: `${node.path}${STEP}${STEP}more`, kind: 'more', node, level, parent, left });
            if (node.note || (node.done && !node.kids.length)) note(node, level, parent);
        };
        const { nodes, bare } = headsOf(tree);
        if (bare) below(nodes[0], 1, '');
        else walk(nodes.map(node => node.path), 1, '');
        return rows;
    }

    return {
        GROUP, PAGE, DEEP, COVER, isSecretName, coverText, coverOutput, coverValue, coverRefusal, toneOf, newTree, beginStop, confirmValue, forgetConfirmed, useRoots, useRoot, arrangeRoots, toLoad, partsOf, beginLoad, useParts, failLoad, retryLoad, setOpen, showMore,
        endTree, uncover, shownOf, typeBeside, rowsOf
    };
});

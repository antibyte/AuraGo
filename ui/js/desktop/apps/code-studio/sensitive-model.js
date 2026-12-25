/* Which files and texts are likely to hold credentials. The local history does not keep them, and they do not go to a language
   model. The same rules as internal/codehistory/sensitive.go and key_excerpt.go: the server decides, the page uses them to say
   beforehand what the server will refuse, and to send nothing that it would have to throw away. The test takes its cases from
   the test of the Go package. No DOM access. Runs in the code-studio bundle (window.CodeStudioSensitiveModel) and under node
   (sensitive-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioSensitiveModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    // Nothing below these folders is an ordinary file, except what a project itself keeps in two of them.
    const FOLDERS = ['.ssh', '.aws', '.gnupg', '.kube', '.docker', '.git'];
    const PROJECT_FILES = {
        '.docker': /^(?:dockerfile(?:\..+)?|(?:docker-)?compose.*\.ya?ml|.+\.(?:dockerfile|conf|cnf|ini|sh|md|php|sql))$/,
        '.aws': /^task-?def(?:inition)?.*\.json$/
    };
    const NAMES = ['.npmrc', '.pypirc', '.netrc', '_netrc', '.pgpass', '.git-credentials', '.dockercfg', 'htpasswd', 'wp-config.php', '.vault-token', '.my.cnf',
        '.s3cfg', '.boto', 'rclone.conf', 'oauth_creds.json', 'settings-security.xml'];
    // Files with an ordinary name in the folder where a tool keeps its login. The names of WireGuard are those of its network
    // interfaces: wg0.conf.
    const LOGINS = new RegExp('/(?:gh/hosts\\.yml|glab-cli/config\\.yml|\\.m2/settings\\.xml|\\.gradle/gradle\\.properties|'
        + '(?:\\.composer|\\.config/composer|\\.config/containers|\\.codex|opencode)/auth\\.json|\\.?(?:age|sops)/keys\\.txt|wg[^/]*\\.conf)$|^(?:/workspace)?/auth\\.json$');
    const ENV_TEMPLATES = ['.env.example', '.env.sample', '.env.template', '.env.dist', 'example.env', 'sample.env'];
    const BACKUPS = ['~', '.bak', '.backup', '.old', '.orig', '.save'];
    const KEY_NAMES = ['id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519'];
    const ENDINGS = ['.pem', '.key', '.p12', '.pfx', '.jks', '.keystore', '.kdbx', '.ppk', '.gpg', '.asc', '.tfstate', '.tfvars', '.tfvars.json', '.htpasswd', '.kubeconfig', '.ovpn'];
    const WORDS = ['secret', 'credential', 'kubeconfig', 'vault_pass', 'vault-pass'];
    // Only in such a file does one of the words mean its content; secret_store.go stays usable.
    const DATA_EXTENSIONS = ['', '.json', '.yaml', '.yml', '.toml', '.ini', '.conf', '.txt', '.env', '.properties'];

    const without = (text, ending) => (text.endsWith(ending) ? text.slice(0, -ending.length) : text);

    function cleanPath(path) {
        const parts = [];
        String(path || '').toLowerCase().replaceAll('\\', '/').split('/').forEach(part => {
            if (part === '..') parts.pop();
            else if (part && part !== '.') parts.push(part);
        });
        return '/' + parts.join('/');
    }

    // Is the file likely to hold credentials? Case does not matter, and a listed folder itself counts, too.
    function isSensitivePath(path) {
        let clean = cleanPath(path);
        const parts = clean.split('/');
        let name = parts[parts.length - 1] || '/';
        if (parts.some(part => FOLDERS.includes(part) && !(PROJECT_FILES[part] && PROJECT_FILES[part].test(name)))) return true;
        // What editors and people append to a name does not change the content.
        BACKUPS.forEach(ending => {
            clean = without(clean, ending);
            name = without(name, ending);
        });
        if (NAMES.includes(name) || LOGINS.test(clean)) return true;
        if (name.startsWith('.env') || name.endsWith('.env')) return !ENV_TEMPLATES.includes(name);
        if (KEY_NAMES.some(start => name.startsWith(start)) || ENDINGS.some(ending => name.endsWith(ending))) return true;
        // ".credentials" is a hidden file without an extension.
        const visible = name.replace(/^\.+/, '');
        const extension = visible.includes('.') ? visible.slice(visible.lastIndexOf('.')) : '';
        return DATA_EXTENSIONS.includes(extension) && WORDS.some(word => name.includes(word));
    }

    const KEY_LABEL = '(?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----';
    const KEY_HEADER = new RegExp('-----BEGIN ' + KEY_LABEL);
    const KEY_FOOTER = new RegExp('-----END ' + KEY_LABEL + '|Private-MAC: *[0-9a-f]{40}');
    // The keys of age, PuTTY and WireGuard have no such header, so a part of the key itself has to be there: source code that only
    // looks for them is no secret.
    const OTHER_KEYS = [
        /AGE-SECRET-KEY-(?:PQ-)?1[02-9AC-HJ-NP-Z]{32}/,
        /Private-Lines: *[0-9]+(?:[\t\n\f\r ]|\\[nr])+[A-Za-z0-9+/]{28}/,
        /(?:^|\n)[ \t#;]*(?:PrivateKey|PresharedKey)[ \t]*=[ \t]*[a-z0-9+/]{43}=[ \t\r]*(?:[#;][^\n]*)?(?:\n|$)/i
    ];

    // Does a whole file hold a private key?
    function hasPrivateKey(value) {
        const text = String(value || '');
        return KEY_HEADER.test(text) || OTHER_KEYS.some(key => key.test(text));
    }

    // A line of a key, also inside a string or a list of strings: its start with the characters of the key, and what may follow.
    // In two steps and without spaces at the end, because one long line must not keep the page busy.
    const KEY_LINE = /^[\t\n\f\r ]*["'`]?(=?[A-Za-z0-9+/]+={0,2})/;
    const KEY_LINE_END = /^["'`]?[\t\n\f\r ]*[+.,;)\\]*$/;
    // What is left of such a string between two lines of the key, and the end of a BEGIN line whose start is missing.
    const KEY_LINE_REST = /^[\t\n\f\r "'`+.,;()\\]*$/;
    const CUT_KEY_HEADER = /^[A-Z0-9 ]*-{5}["'`]?$/;
    const KEY_LINE_LENGTHS = [64, 70, 76]; // PEM and PGP, OpenSSH, MIME

    function withoutEnd(text, characters) {
        let end = text.length;
        while (end > 0 && characters.includes(text[end - 1])) end -= 1;
        return text.slice(0, end);
    }

    function keyCharacters(line) {
        const match = KEY_LINE.exec(line);
        return match && KEY_LINE_END.test(withoutEnd(line.slice(match[0].length), '\t\n\f\r ')) ? match[1] : '';
    }

    // The same for an excerpt, which can hold only the end of a key or a part from its middle. Then nothing but the form of
    // its lines says what they are. They could as well come from a certificate; for an excerpt that goes away, that counts.
    function showsPrivateKey(excerpt) {
        const text = String(excerpt || '');
        if (hasPrivateKey(text) || KEY_FOOTER.test(text)) return true;
        const lines = text.replace(/\\r\\n|\\n|\r\n/g, '\n').replace(/^\n+/, '').split('\n');
        while (lines.length > 1 && !lines[lines.length - 1]) lines.pop();
        const lengths = new Map();
        let upper = false, lower = false;
        for (const line of lines) {
            const characters = keyCharacters(line);
            if (characters) {
                lengths.set(characters.length, (lengths.get(characters.length) || 0) + 1);
                // Hashes have 64 characters, too, but only the digits of hexadecimal numbers.
                upper = upper || /[G-Z]/.test(characters);
                lower = lower || /[g-z]/.test(characters);
            } else if (!KEY_LINE_REST.test(line) && !(!lengths.size && CUT_KEY_HEADER.test(line.trim()))) {
                // Something else follows. In a key that is only its END line, which was found above unless it is cut itself.
                if (!/^[ \t"'`]*-----E/.test(line) || withoutEnd(line, ' \t"\'`,;').endsWith('-----')) return false;
            }
        }
        return upper && lower && KEY_LINE_LENGTHS.some(length => lengths.get(length) > 1);
    }

    return { isSensitivePath, hasPrivateKey, showsPrivateKey };
});

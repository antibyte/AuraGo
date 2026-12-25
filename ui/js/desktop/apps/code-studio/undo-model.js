/* What can come back after a file was discarded, resolved or deleted. The server puts the old contents into the local history
   and answers with "kept" and "not_kept"; this part knows beforehand what the server will refuse, so that a question can say
   it, and brings kept files back afterwards. No DOM access and no texts. Runs in the code-studio bundle
   (window.CodeStudioUndoModel) and under node (undo-model.test.cjs).

   The rules repeat internal/codehistory/sensitive.go and the limits of internal/server/code_studio_keep.go. They only serve the
   question; what really happened is what the server answers. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioUndoModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MAX_FILES = 200;
    const MAX_FILE_BYTES = 1024 * 1024;
    const PARALLEL = 4;
    const SECRET_FOLDERS = ['.ssh', '.aws', '.gnupg', '.kube', '.docker', '.git'];
    const SECRET_NAMES = ['.npmrc', '.pypirc', '.netrc', '.pgpass', '.git-credentials', '.dockercfg'];
    const ENV_TEMPLATES = ['.env.example', '.env.sample', '.env.template'];
    const SECRET_NAME = /^id_(rsa|dsa|ecdsa|ed25519)|\.(pem|key|p12|pfx|jks|keystore|kdbx|ppk|gpg|asc|tfstate|tfstate\.backup)$/;
    const SECRET_DATA = /^\.?[^.]*(secret|credential)[^.]*$|(secret|credential).*\.(json|ya?ml|toml|ini|conf|txt|env|properties)$/;
    const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|psd|pdf|zip|gz|tgz|bz2|xz|zst|7z|rar|tar|jar|war|whl|exe|dll|so|dylib|a|o|obj|class|pyc|wasm|bin|dat|db|sqlite3?|woff2?|ttf|otf|eot|mp[34]|m4[av]|ogg|opus|wav|flac|aac|mov|avi|mkv|webm|glb|blend|docx?|xlsx?|pptx?|odt|ods|odp)$/;

    function isSecretPath(path) {
        const parts = String(path || '').toLowerCase().split('/').filter(Boolean);
        const name = parts[parts.length - 1] || '';
        if (parts.some(part => SECRET_FOLDERS.includes(part)) || SECRET_NAMES.includes(name)) return true;
        if (name.startsWith('.env') || name.endsWith('.env')) return !ENV_TEMPLATES.includes(name);
        return SECRET_NAME.test(name) || SECRET_DATA.test(name);
    }

    // Will the history take this file? item: { path, size?, binary? }.
    function canComeBack(item) {
        return !item.binary && !(item.size > MAX_FILE_BYTES) && !BINARY.test(String(item.path || '').toLowerCase()) && !isSecretPath(item.path);
    }

    // What a question has to say. items: { path, size?, binary?, folder? }.
    //   comesBack: 'all' | 'some' | 'none' | 'texts' (a folder, whose contents nobody has listed)
    //   lost: the files that will not come back, as far as their names tell
    function outlook(items) {
        const lost = items.filter(item => !item.folder && !canComeBack(item));
        const files = items.length - lost.length;
        if (!files) return { comesBack: 'none', lost };
        if (items.some(item => item.folder)) return { comesBack: 'texts', lost };
        return { comesBack: lost.length || items.length > MAX_FILES ? 'some' : 'all', lost };
    }

    // "kept" and "not_kept" of an answer in a form that is always complete. Several answers count as one.
    function readKept(...answers) {
        const kept = [];
        const lost = { count: 0, paths: [], reasons: {} };
        answers.forEach(answer => {
            if (!answer) return;
            (Array.isArray(answer.kept) ? answer.kept : []).forEach(item => { if (item && item.id && item.path) kept.push({ path: item.path, id: item.id, sha: item.sha || '' }); });
            lost.count += Number(answer.not_kept && answer.not_kept.count) || 0;
            lost.paths.push(...(answer.not_kept && Array.isArray(answer.not_kept.paths) ? answer.not_kept.paths : []));
            Object.assign(lost.reasons, answer.not_kept && answer.not_kept.reasons);
        });
        return { kept, lost };
    }

    // Why something is not in the local history, as the server names it. First what the user can change, then what is worth
    // knowing about a file, and last what everybody expects.
    const REASONS = ['full', 'off', 'unavailable', 'unreadable', 'limit', 'secret', 'large', 'repository', 'special', 'link', 'binary'];

    // The reason that is worth a sentence: { reason, path, all }. path is a file it is true for, all says that it is the only
    // one there is. reason is '' when the server gave none that is known.
    function mainReason({ paths, reasons, count }) {
        const known = paths.filter(path => REASONS.includes(reasons[path]));
        const reason = REASONS.find(name => known.some(path => reasons[path] === name)) || '';
        return { reason, path: known.find(path => reasons[path] === reason) || paths[0] || '', all: !!reason && known.length === count && known.every(path => reasons[path] === reason) };
    }

    // Brings the files back, a few at a time. restore(item) writes one and throws the error of the server.
    //   restored, changed (somebody has written the file since), failed: lists of { path, error? }
    //   left: the items that were not touched because the window shows another workspace now
    async function bringBack(kept, restore) {
        const result = { restored: [], changed: [], failed: [], left: [] };
        const waiting = [...kept];
        const work = async () => {
            for (let item = waiting.shift(); item; item = waiting.shift()) {
                try {
                    await restore(item);
                    result.restored.push({ path: item.path });
                } catch (error) {
                    const code = error && error.code;
                    if (code === 'workspace_changed') {
                        result.left.push(item, ...waiting.splice(0));
                        return;
                    }
                    result[code === 'history_file_changed' || code === 'file_changed' ? 'changed' : 'failed'].push({ path: item.path, error });
                }
            }
        };
        await Promise.all(Array.from({ length: Math.min(PARALLEL, kept.length) }, work));
        return result;
    }

    return { MAX_FILES, isSecretPath, canComeBack, outlook, readKept, REASONS, mainReason, bringBack };
});

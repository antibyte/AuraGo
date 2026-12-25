/* What every AI feature of Code Studio needs before and after a request: the limits of the server, texts cut as the server cuts
   them, and what a refusal means for the window. The sentences are in error-text.js, the buttons in ai-api.js. No DOM access.
   Runs in the code-studio bundle (window.CodeStudioAIModel) and under node (ai-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioAIModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    // Characters are code points, as in internal/server/code_studio_ai.go. The server cuts what surrounds the cursor itself, and
    // only then does it know that the file goes on there. So around the cursor SPARE characters more than it uses are sent.
    const LIMITS = {
        prefix: 6000, suffix: 2000, related: 3, excerpt: 1500,
        selection: 40000, around: 8000, instruction: 4000, problems: 20,
        attachments: 20, attachmentBytes: 64 * 1024
    };
    const SPARE = 500;

    const isPair = (text, at) => /^[\ud800-\udbff][\udc00-\udfff]/.test(text.slice(at, at + 2));

    function countCharacters(text) {
        const value = String(text || '');
        return value.length - (value.match(/[\ud800-\udbff][\udc00-\udfff]/g) || []).length;
    }

    function firstCharacters(text, count) {
        const value = String(text || '');
        let end = 0;
        for (let left = count; left > 0 && end < value.length; left -= 1) end += isPair(value, end) ? 2 : 1;
        return value.slice(0, end);
    }

    function lastCharacters(text, count) {
        const value = String(text || '');
        let start = value.length;
        for (let left = count; left > 0 && start > 0; left -= 1) start -= start > 1 && isPair(value, start - 2) ? 2 : 1;
        return value.slice(start);
    }

    // The end of a text with at most max characters, in whole lines when there is a line break in it.
    function clipBefore(text, max) {
        const value = String(text || '');
        const cut = lastCharacters(value, max);
        return cut.length === value.length ? value : cut.slice(cut.indexOf('\n') + 1);
    }

    // The start of a text, in the same way.
    function clipAfter(text, max) {
        const value = String(text || '');
        const cut = firstCharacters(value, max);
        return cut.length === value.length ? value : cut.slice(0, cut.lastIndexOf('\n') + 1) || cut;
    }

    /* ---- What a refusal means ---- */

    // The way forward for each code; '' when no button helps. The ids are those of aiAction() in ai-api.js. A code that is not
    // here can be tried again.
    const WAYS = {
        // Who may do what
        unauthorized: 'sign-in', access_revoked: 'sign-in',
        desktop_readonly: 'desktop-settings', desktop_disabled: 'desktop-settings', code_studio_disabled: 'desktop-settings', desktop_scope_required: '',
        // The model and what it costs
        ai_provider_unavailable: 'provider', ai_budget: 'budget', ai_busy: 'again', ai_rate_limited: 'again', ai_failed: 'again', ai_timeout: 'again',
        ai_unreadable: 'again', ai_truncated: '', ai_secret_copied: 'again',
        // What was asked for
        ai_secret_file: '', ai_ignored_file: '', ai_file_unchecked: 'again', ai_too_large: '', ai_many_staged: 'show-changes', ai_many_changes: 'show-changes', ai_long_branch: 'choose-base', request_too_large: '', attachments_too_large: '',
        ai_nothing_to_do: '', ai_nothing_staged: 'stage-all', ai_no_base: 'choose-base', ai_no_branch: 'new-branch', invalid_attachment: '',
        // Conversations and turns
        invalid_conversation: 'resend', invalid_mode: 'resend', conversation_not_found: '', conversation_running: '', conversations_unavailable: 'again',
        conversations_failed: 'again', deletion_incomplete: 'again', turn_failed: 'resend', turn_timeout: 'resend', turn_cut: 'resend', restore_running: 'resend',
        // Checkpoints
        checkpoint_unavailable: 'send-anyway', checkpoint_failed: 'again', checkpoint_not_found: '', checkpoint_used: 'resend', checkpoint_running: '', agent_working: '',
        checkpoint_stale: '', checkpoint_file_not_found: 'open-file', checkpoint_file_sensitive: 'open-file', checkpoint_file_binary: 'open-file',
        checkpoint_file_too_large: 'open-file', checkpoint_content_missing: 'open-file', checkpoint_content_lost: 'open-file',
        // Single files that could not be reset
        file_changed: 'again', folder_not_empty: 'again', permission_denied: 'again', write_failed: 'again', timeout: 'again', skipped: 'again',
        // The page itself
        network: 'again', answer_unreadable: 'again', not_available: '', workspace_changed: ''
    };
    const CONNECTION = /^(?:ssh_(?!sessions_busy)|sftp_)|^(?:workspace_unavailable|unreachable|connection_lost)$/;
    const PROVIDER_REASONS = ['auth', 'quota'];
    // "Choose less" is no advice where nothing is selected.
    const TOO_LARGE = { 'commit-message': 'ai_many_staged', 'review-staged': 'ai_many_staged', 'review-worktree': 'ai_many_changes', 'review-branch': 'ai_long_branch', 'pull-request': 'ai_long_branch' };
    // Until somebody does something, the next request ends in the same way.
    const HARD = ['ai_provider_unavailable', 'ai_budget'];

    // feature: 'complete' | 'edit' | 'commit-message' | 'review-staged' | 'review-worktree' | 'review-branch' | 'pull-request' | 'chat' | 'checkpoint'.
    //   code     what errorText() has the sentence for. Other than the code of the server where a feature needs its own words.
    //   action   the way forward, see WAYS, or ''
    //   silent   nobody asked for a sentence here: the request was given up, or it was a suggestion while typing
    //   hard     the next request would fail as well
    //   retryAt  the time in ms from which on it makes sense again, or 0
    function errorInfo(error, feature = '', now = Date.now()) {
        const err = error || {};
        const status = Number(err.status) || 0;
        const reason = String(err.body && err.body.reason || err.reason || '');
        let code = String(err.code && typeof err.code === 'string' ? err.code : '');
        const ended = err.name === 'AbortError' || code === 'workspace_changed';
        if (!code && status === 401) code = 'unauthorized';
        else if (!code && status === 403) code = 'desktop_readonly';
        else if (!code && status === 413) code = 'ai_too_large';
        else if (!code && !status && err.name === 'TypeError') code = 'network';
        // The connection of a turn has broken, not the one to a computer.
        if (feature === 'chat' && code === 'connection_lost' && !status) code = 'turn_cut';
        if (code === 'request_too_large') code = 'ai_too_large';
        if (['ai_too_large', 'ai_truncated'].includes(code) && TOO_LARGE[feature]) code = TOO_LARGE[feature];
        if (code === 'ai_nothing_to_do' && feature === 'commit-message') code = 'ai_nothing_staged';
        const provider = code === 'ai_failed' && PROVIDER_REASONS.includes(reason);
        let action = provider ? 'provider-check' : CONNECTION.test(code) ? 'reconnect' : Object.hasOwn(WAYS, code) ? WAYS[code] : 'again';
        if (code === 'ai_too_large' && feature === 'edit') action = 'ask';
        // Before a turn: without a kept state it can still be sent, and a state that is gone is replaced by a new one.
        if (code === 'checkpoint_failed' && feature === 'chat') action = 'send-anyway';
        if (code === 'checkpoint_not_found' && feature === 'chat') action = 'resend';
        return {
            code, action,
            silent: feature === 'complete' || ended || (code === 'ai_file_unchecked' && reason === 'waiting') || (code === 'invalid_conversation' && status === 409),
            hard: provider || HARD.includes(code),
            retryAt: Number(err.retryAfter) > 0 ? now + err.retryAfter * 1000 : 0
        };
    }

    // The value of a Retry-After header in seconds: a number or a date. 0 when it says nothing.
    function retryAfterSeconds(header, now = Date.now()) {
        const value = String(header || '').trim();
        const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - now) / 1000);
        return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
    }

    // The server takes 8 to 32 characters. bytes: at least 20 random ones.
    function newConversationId(bytes) {
        return Array.from(bytes).slice(0, 20).map(byte => (byte % 36).toString(36)).join('');
    }

    // What each answer has to have. Without it nothing was read: an empty proposal would take the lines away, and no findings would
    // look like good news.
    const CONTENTS = { complete: 'text', edit: 'replacement', 'commit-message': 'subject', review: 'findings', 'pull-request': 'title' };
    const isAnswer = (kind, answer) => {
        const content = answer ? answer[CONTENTS[kind]] : undefined;
        return kind === 'review' ? Array.isArray(content) || content === null : typeof content === 'string';
    };

    // What a file is good for by its name: 'code', 'page' (code that nobody writes tests for), 'text' or 'data'.
    const FILE_USES = [
        ['page', /\.(html?|xhtml|css|scss|sass|less|svg|dockerfile)$|^(dockerfile|containerfile|makefile)(\.|$)/],
        ['text', /\.(md|markdown|mdown|mkd|mdx|txt|text|rst|adoc|asciidoc|org|tex)$|^(readme|license|licence|changelog|contributing|authors|notice|copying)$/],
        ['data', /\.(csv|tsv|tab|json|jsonc|json5|jsonl|ndjson|geojson|ipynb|xml|ya?ml|toml|ini|cfg|conf|properties|log|lock|sum|mod|po|srt|vtt|ics|map)$|^\.[^.]+$/]
    ];
    function fileUse(path) {
        const name = String(path || '').split('/').pop().toLowerCase();
        const found = FILE_USES.find(([, names]) => names.test(name));
        return found ? found[0] : name.includes('.') ? 'code' : 'data';
    }

    return {
        LIMITS, SPARE, WAYS, fileUse, isAnswer, countCharacters, firstCharacters, lastCharacters, clipBefore, clipAfter, errorInfo, retryAfterSeconds, newConversationId
    };
});

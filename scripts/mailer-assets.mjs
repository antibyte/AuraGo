// What the Mailer's browser checks share. The script and style URLs come from the desktop module
// loader, so the checks follow the app when its files change. Below them: the server for ui/, the
// browser launch, a small stateful fake of the Mailer API and the window the app is mounted in.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const loader = await readFile(new URL('../ui/js/desktop/core/module-loader.js', import.meta.url), 'utf8');
const start = loader.indexOf("'mailer': {");
if (start < 0) throw new Error('mailer entry not found in module-loader.js');
const entry = loader.slice(start, loader.indexOf('},', start));

export const mailerScripts = [...entry.matchAll(/'(\/js\/[^']+\.js)'/g)].map(match => match[1]);
export const mailerStyles = [...entry.matchAll(/'(\/css\/[^']+\.css)'/g)].map(match => match[1]);
if (!mailerScripts.length || !mailerStyles.length) throw new Error('mailer entry in module-loader.js lists no files');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function mailerWords(language = 'en') {
    const read = async section => JSON.parse(await readFile(path.join(root, 'ui/lang', section, language + '.json'), 'utf8'));
    return {...await read('desktop'), ...await read('mailer')};
}

export function launchBrowser() {
    const env = process.env;
    const {chromium} = createRequire(import.meta.url)(env.AURAGO_PLAYWRIGHT || globalThis.AURAGO_PLAYWRIGHT || 'playwright');
    const channel = env.PLAYWRIGHT_CHANNEL || globalThis.PLAYWRIGHT_CHANNEL;
    const executablePath = env.AURAGO_CHROMIUM_EXECUTABLE || globalThis.AURAGO_CHROMIUM_EXECUTABLE;
    return chromium.launch({headless: true, ...(channel ? {channel} : {}), ...(executablePath ? {executablePath} : {})});
}

const TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2'};
const PAGE = '<!doctype html><meta charset="utf-8">'
    + ['/css/desktop-shell.bundle.css', ...mailerStyles].map(url => `<link rel="stylesheet" href="${url}">`).join('')
    + '<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}'
    + '#host,#compose{position:absolute;inset:0}#compose{z-index:5}#compose[hidden]{display:none}</style><div id="host"></div><div id="compose" hidden></div>'
    + mailerScripts.map(url => `<script src="${url}"></script>`).join('');

export async function serveUI() {
    const ui = path.join(root, 'ui');
    const server = createServer(async (request, response) => {
        const name = new URL(request.url, 'http://localhost').pathname;
        if (name === '/') { response.setHeader('Content-Type', 'text/html; charset=utf-8'); response.end(PAGE); return; }
        try {
            const file = path.resolve(ui, '.' + name);
            if (!file.startsWith(ui + path.sep)) throw new Error('invalid path');
            response.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
            response.end(await readFile(file));
        } catch { response.statusCode = 404; response.end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return {origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); })};
}

export const NOW = new Date('2026-12-01T09:00:00Z');
const ZERO = '0001-01-01T00:00:00Z';
const ago = minutes => new Date(NOW.getTime() - minutes * 60000).toISOString();
const FULL = ['read', 'search', 'send', 'read_state', 'star', 'move', 'archive', 'junk', 'trash', 'restore', 'delete', 'labels', 'folders_read', 'folders_create'];

// The mailbox: 90 conversations, the even ones in the work account, the odd ones in a read-only POP3 one.
// t0 has rule runs, t4 has two messages (m44 is the older one, with a reply-to).
function mailbox() {
    const accounts = [
        {id: 'email:work', source: 'email', protocol: 'imap', name: 'Work', address: 'owner@example.test', linked: true, reauthorize_supported: true, capabilities: FULL},
        {id: 'email:private', source: 'email', protocol: 'pop3', name: 'Personal', address: 'personal@example.test', linked: true, capabilities: ['read', 'search', 'folders_read']}
    ];
    const folders = accounts.flatMap(account => ['inbox', 'archive', 'trash', 'sent', 'travel'].map(kind => ({
        id: `${account.id}:${kind}`, account_id: account.id, provider_id: kind, name: kind[0].toUpperCase() + kind.slice(1), kind: kind === 'travel' ? 'user' : kind
    })));
    const message = (index, extra) => {
        const account = accounts[index % 2];
        return {
            id: 'm' + index, thread_id: 't' + index, account_id: account.id, folder_id: account.id + ':inbox', message_id: `<m${index}@example.test>`,
            from: index % 2 ? 'Mara Example <mara@example.test>' : 'Alice Example <alice@example.test>', to: [account.address], cc: ['cc@example.test'],
            subject: index === 0 ? 'Project update and next steps' : 'Mailbox fixture ' + index, date: ago(index * 7 + 1),
            text: 'Please review the next steps.', snippet: 'A clear preview of the selected conversation.',
            html: '<p>Please review the next steps.</p><img src="https://tracker.invalid/pixel.png" width="40" height="40"><script>parent.__mailInjection = true</script>',
            unread: index < 8, starred: index === 2, attachments: [], snoozed_until: ZERO, ...extra
        };
    };
    const messages = Array.from({length: 90}, (_, index) => message(index));
    messages.push(message(4, {
        id: 'm44', from: 'First <first@example.test>', reply_to: ['reply@example.test'], cc: ['original-cc@example.test'], subject: 'First question',
        message_id: '<first@example.test>', text: 'Original body', html: '', unread: false, date: ago(600),
        attachments: [{id: 'a44', filename: 'plan.txt', content_type: 'text/plain', size: 4}]
    }));
    return {accounts, folders, messages};
}

export function createMailbox(flags = {}) {
    const {accounts, folders, messages} = mailbox();
    const box = {
        accounts, folders, messages, drafts: [], outbox: [], writes: [], queries: [],
        // Faults and results a check switches on.
        refuse: new Set(), outcome: '', failUpload: false, holdUpload: null, holdThread: null, conflict: false,
        templates: [{id: 'tpl1', name: 'Short answer', subject: 'Answer', text: 'Thank you.', revision: 1}],
        signatures: [], rules: [],
        ruleRuns: [
            {message_id: 'm0', rule_id: 'rule-failed', rule_revision: 2, action_index: 1, action_count: 3, status: 'failed', error: 'Move action failed', updated_at: ago(3)},
            {message_id: 'm0', rule_id: 'rule-unknown', rule_revision: 1, action_index: 0, action_count: 2, status: 'unknown', error: 'Provider response was lost', updated_at: ago(2)}
        ],
        sent(kind) { return box.writes.filter(write => write.kind === kind); },
        arrive(id) { messages.push({...messages[0], id: 'm-' + id, thread_id: id, subject: 'Just arrived', date: new Date(NOW.getTime() + 60000).toISOString(), unread: true}); }
    };
    let serial = 0;
    const threadRows = query => {
        const view = query.get('view') || '', folder = query.get('folder_id'), text = (query.get('query') || query.get('q') || '').toLowerCase();
        const asleep = message => message.snoozed_until !== ZERO;
        const matching = messages.filter(message => {
            const kind = message.folder_id.split(':')[2];
            if (query.get('account_id') && message.account_id !== query.get('account_id')) return false;
            if (folder) return message.folder_id === folder;
            if (view === 'snoozed') return asleep(message);
            if (view !== 'all' && (asleep(message) || kind !== 'inbox')) return false;
            if (text && !(message.subject + ' ' + message.from).toLowerCase().includes(text)) return false;
            if (query.get('unread') === 'true' && !message.unread) return false;
            return query.get('starred') !== 'true' || message.starred;
        });
        const groups = new Map();
        for (const message of [...matching].sort((a, b) => a.date.localeCompare(b.date))) groups.set(message.thread_id, [...groups.get(message.thread_id) || [], message]);
        const rows = [...groups].map(([id, list]) => {
            const latest = list.at(-1);
            return {
                id, message_id: latest.id, account_id: latest.account_id, folder_id: latest.folder_id, subject: latest.subject, from: latest.from, to: latest.to,
                participants: id === 't0' ? ['"Alice Example" <alice@example.test>', 'owner@example.test', 'notes@example.test'] : [latest.from, ...latest.to],
                preview: latest.snippet, date: latest.date, unread: list.some(item => item.unread), starred: latest.starred, message_count: list.length,
                conversation_count: list.length, attachment_count: 0, snoozed_until: latest.snoozed_until
            };
        });
        const way = query.get('sort') === 'oldest' ? 1 : -1;
        return rows.sort((a, b) => way * a.date.localeCompare(b.date));
    };
    const act = (id, kind, body) => {
        for (const message of messages.filter(item => item.thread_id === id)) {
            const move = to => { message.folder_id = `${message.account_id}:${to}`; };
            if (kind === 'mark_read' || kind === 'mark_unread') message.unread = kind === 'mark_unread';
            else if (kind === 'star' || kind === 'unstar') message.starred = kind === 'star';
            else if (kind === 'archive' || kind === 'trash') move(kind);
            else if (kind === 'restore') move('inbox');
            else if (kind === 'move') message.folder_id = body.destination;
            else if (kind === 'snooze') message.snoozed_until = body.until;
            else if (kind === 'unsnooze') message.snoozed_until = ZERO;
            else if (kind === 'delete') messages.splice(messages.indexOf(message), 1);
        }
    };

    // Answers one request: {status, body}.
    box.handle = async request => {
        const url = new URL(request.url()), method = request.method();
        const parts = url.pathname.split('/api/desktop/mailer/')[1].split('/').map(decodeURIComponent);
        const [head, id, sub] = parts;
        let data = {};
        if (request.headers()['content-type']?.includes('application/json')) data = request.postDataJSON() || {};
        const ok = body => ({status: 200, body}), fail = (status, error) => ({status, body: {error, code: error}});
        const note = (kind, extra) => box.writes.push({kind, path: parts.join('/'), data, ...extra});
        if (head === 'state') {
            return ok({
                enabled: true, readonly: !!flags.readonly, timezone: 'Local', accounts, sources: accounts, folders, account_settings: {},
                templates: box.templates, signatures: box.signatures, rules: box.rules, contacts: [{name: 'Alice Example', email: 'alice@example.test'}],
                providers: [{id: 'fixture', name: 'Local assistant', model: 'test-model'}], default_provider_id: 'fixture',
                assist_guardian: {id: 'scanner', name: 'Security scanner', model: 'scan-model'}, assist_policy: 'fixture-policy',
                counts: {folders: {}, inbox_unread: 8, snoozed: messages.filter(item => item.snoozed_until !== ZERO).length}
            });
        }
        if (head === 'threads' && !id) {
            box.queries.push(url.searchParams);
            const rows = threadRows(url.searchParams), from = Number(url.searchParams.get('cursor')) || 0, limit = Number(url.searchParams.get('limit')) || 40;
            return ok({items: rows.slice(from, from + limit), total: rows.length, next_cursor: from + limit < rows.length ? String(from + limit) : '', search_scope: url.searchParams.get('remote') ? 'provider' : 'local'});
        }
        if (head === 'threads' && method === 'GET') {
            // Holds the next load of one thread, so that a check can refresh the list underneath it.
            if (box.holdThread?.id === id) {
                const held = box.holdThread;
                box.holdThread = null;
                held.started = true;
                await held.wait;
            }
            const list = messages.filter(item => item.thread_id === id).sort((a, b) => a.date.localeCompare(b.date));
            if (!list.length) return fail(404, 'not_found');
            const latest = list.at(-1);
            return ok({id, account_id: latest.account_id, subject: latest.subject, participants: threadRows(new URLSearchParams({view: 'all'})).find(row => row.id === id).participants,
                count: list.length, unread: list.some(item => item.unread), starred: latest.starred, messages: list});
        }
        if (head === 'threads') {
            const kind = sub === 'read' ? (data.read === false ? 'mark_unread' : 'mark_read') : data.kind || data.action;
            note(kind, {thread: id});
            if (box.refuse.has(`${kind}:${id}`)) return fail(409, 'partial_action');
            act(id, kind, data);
            return ok({ok: true});
        }
        if (head === 'messages') {
            if (sub === 'rule-runs' && method === 'GET') return ok({items: box.ruleRuns.filter(run => run.message_id === id)});
            note(sub === 'rule-runs' ? 'rule_retry' : sub, {message: id});
            if (sub === 'rule-runs') for (const run of box.ruleRuns) if (run.rule_id === parts[3]) run.status = 'executing';
            if (sub === 'snooze' || sub === 'unsnooze') act('t' + id.slice(1), sub, data);
            return ok({ok: true});
        }
        if (head === 'drafts') {
            const draft = box.drafts.find(item => item.id === id);
            if (sub === 'attachments') {
                if (method === 'DELETE') { note('upload_remove'); draft.attachments = draft.attachments.filter(item => item.id !== parts[3]); }
                else if (parts[3] === 'from-message') {
                    note('copy_file');
                    draft.attachments = [...draft.attachments || [], {id: 'file' + ++serial, filename: 'plan.txt', content_type: 'text/plain', size: 4}];
                } else {
                    note('upload');
                    if (box.failUpload) { box.failUpload = false; return fail(500, 'upload_failed'); }
                    await box.holdUpload;
                    const name = request.postDataBuffer()?.toString('utf8', 0, 600).match(/filename="([^"]*)"/)?.[1] || 'file.txt';
                    draft.attachments = [...draft.attachments || [], {id: 'file' + ++serial, filename: name, content_type: 'text/plain', size: 7}];
                }
                draft.revision++;
                return ok(structuredClone(draft));
            }
            if (method === 'GET') return id ? (draft ? ok(draft) : fail(404, 'not_found')) : ok({items: box.drafts});
            if (method === 'DELETE') { note('draft_delete'); box.drafts.splice(box.drafts.indexOf(draft), 1); return ok({ok: true}); }
            note(draft ? 'draft_save' : 'draft_new');
            // Somebody else saved in the meantime: this write is refused once.
            if (draft && box.conflict) {
                box.conflict = false;
                Object.assign(draft, {revision: draft.revision + 1, ...box.theirs});
                return fail(409, 'conflict');
            }
            if (draft) { Object.assign(draft, data, {id: draft.id, revision: draft.revision + 1, attachments: draft.attachments}); return ok(structuredClone(draft)); }
            const fresh = {attachments: [], ...data, id: 'draft' + ++serial, revision: 1, updated_at: NOW.toISOString()};
            box.drafts.unshift(fresh);
            return ok(structuredClone(fresh));
        }
        if (head === 'outbox' && method === 'GET') {
            const from = Number(url.searchParams.get('cursor')) || 0, limit = Number(url.searchParams.get('limit')) || 50;
            // box.outcome is what the server knows about a send of this session once its undo time is over.
            const rows = box.outbox.map(item => item.live && box.outcome && item.status === 'scheduled' ? {...item, status: box.outcome, ...(box.outcome === 'failed' ? {error: 'smtp_rejected'} : {})} : item);
            return ok({items: rows.slice(from, from + limit), has_more: from + limit < rows.length, next_cursor: from + limit < rows.length ? String(from + limit) : ''});
        }
        if (head === 'outbox') {
            const item = box.outbox.find(entry => entry.id === id);
            const undoUntil = async () => new Date(await request.frame().evaluate(() => Date.now()) + 10000).toISOString();
            if (method === 'DELETE') { note('cancel_send'); if (!item) return fail(404, 'not_found'); box.outbox.splice(box.outbox.indexOf(item), 1); return ok({ok: true}); }
            if (sub === 'retry') {
                note('retry_send');
                Object.assign(item, {status: 'scheduled', live: true, undo_until: await undoUntil()});
                delete item.error;
                return ok(item);
            }
            note('send');
            const queued = {id: 'out' + ++serial, account_id: box.drafts.find(draft => draft.id === data.draft_id)?.account_id, draft_id: data.draft_id, revision: data.revision, status: 'scheduled', live: true, undo_until: await undoUntil(), send_at: NOW.toISOString(), updated_at: NOW.toISOString()};
            box.outbox.unshift(queued);
            return {status: 201, body: queued};
        }
        if (head === 'assist') {
            note('assist');
            return ok({preview: {text: 'Improved ' + data.action + ' text', html: '<p>Improved ' + data.action + ' text</p>'}, source_revision: data.revision, provider_id: 'fixture', model: 'test-model'});
        }
        if (head === 'accounts') { note('account'); return ok(id === 'test' ? {receive: 'ok'} : {ok: true}); }
        if (head === 'templates' || head === 'signatures' || head === 'rules') return ok({items: box[head]});
        note(head);
        return ok({ok: true});
    };
    return box;
}

// Mounts the app in #host with the desktop services it asks for. Composer windows open in #compose.
export async function mountMailer(page, origin, words) {
    await page.goto(origin);
    await page.evaluate(words => {
        const host = document.querySelector('#host'), compose = document.querySelector('#compose');
        document.body.dataset.theme = 'standard';
        document.body.dataset.themeMode = 'dark';
        window.confirmations = [];
        window.opened = [];
        window.ctx = {
            t: (key, vars = {}) => String(words[key] || key).replace(/{{?\s*(\w+)\s*}}?/g, (_, name) => vars[name] ?? ''),
            api: async (url, options = {}) => {
                const response = await fetch(url, options);
                const body = await response.json();
                if (!response.ok) { const error = new Error(body.error); error.status = response.status; error.body = body; throw error; }
                return body;
            },
            confirmDialog: async (title, message) => { window.confirmations.push({title, message}); return true; },
            promptDialog: async () => '',
            registerWindowCleanup: () => {}, setWindowBeforeClose: () => {},
            closeWindow: () => { compose.hidden = true; window.MailerCompose.dispose('composer'); window.closedWindows = (window.closedWindows || 0) + 1; },
            openApp: (_, options) => {
                window.opened.push(options);
                if (!options.compose) return;
                compose.hidden = false;
                // The desktop hands the launch context to the app as part of its ctx.
                window.MailerApp.render(compose, 'composer', {...options, ...window.ctx}, options);
            }
        };
        window.mailWindow = window.MailerApp.render(host, 'mail', window.ctx, {});
    }, words);
}

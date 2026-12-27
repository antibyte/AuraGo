// Mailer reader parts: words for people and times, the recipient details, the contact card, the rule
// line, the sign-in code, the reply bar, saving files and printing. Painting stays in mailer-reader.js.
(function () {
    'use strict';

    const RUN_STATUS = { pending: 'rule_run_pending', executing: 'rule_run_executing', unknown: 'rule_run_unknown', failed: 'rule_run_failed', completed: 'rule_run_completed', skipped: 'rule_run_skipped' };
    const RULE_HELP = { unknown: 'rule_run_unknown_help', failed: 'rule_run_failed_help' };
    const RULE_WORDS = { move: 'reader_rule_move', label_add: 'reader_rule_label', label_remove: 'reader_rule_unlabel', mark_read: 'reader_rule_read', mark_unread: 'reader_rule_unread', star: 'reader_rule_star', unstar: 'reader_rule_unstar', archive: 'reader_rule_archive', trash: 'reader_rule_trash', junk: 'reader_rule_junk', snooze: 'reader_rule_snooze' };

    const ownNames = new Map();

    function create(inst) {
        const V = window.MailerViews, { esc } = V;
        const t = (key, vars) => V.t(inst.ctx, key, vars);
        const tn = (key, count, vars) => V.tn(inst.ctx, key, count, vars);
        const icon = (name, size = 18) => window.MailerIcons.icon(name, size);
        const locale = () => document.documentElement.lang || undefined;
        const zone = () => inst.state?.timezone || undefined;
        const format = (value, shape) => V.formatter(locale(), Object.assign({ timeZone: zone() }, shape)).format(value);
        const capital = text => text.charAt(0).toLocaleUpperCase(locale()) + text.slice(1);

        const list = names => window.Intl?.ListFormat ? new Intl.ListFormat(locale(), { type: 'conjunction' }).format(names) : names.join(', ');

        // ---- times ----------------------------------------------------------------------------

        const dayNumber = date => {
            const found = {};
            for (const part of V.formatter('en', { timeZone: zone(), year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(date)) found[part.type] = Number(part.value);
            return Date.UTC(found.year, found.month - 1, found.day) / 86400000;
        };

        // "Heute, 14:02", "Sa, 10:12", "12. Dez., 10:12"; short drops the clock for older days.
        function when(value, short) {
            const date = new Date(value);
            if (!value || Number.isNaN(date.getTime())) return '';
            const age = dayNumber(new Date()) - dayNumber(date);
            const clock = format(date, { hour: '2-digit', minute: '2-digit' });
            if (age === 0) return short ? clock : `${capital(new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(0, 'day'))}, ${clock}`;
            let day;
            if (age === 1) day = capital(new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(-1, 'day'));
            else if (age > 1 && age < 7) day = capital(format(date, { weekday: 'short' }).replace(/\.$/, ''));
            else if (new Date().getFullYear() === date.getFullYear()) day = format(date, { day: 'numeric', month: 'short' });
            else return format(date, { day: '2-digit', month: '2-digit', year: 'numeric' });
            return `${day}, ${clock}`;
        }

        const full = value => {
            const date = new Date(value);
            return !value || Number.isNaN(date.getTime()) ? '' : format(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        };

        // ---- people ---------------------------------------------------------------------------

        const bare = value => (String(value || '').match(/<([^<>]+)>/)?.[1] || String(value || '')).trim().toLowerCase();
        const ownAddresses = () => new Set((inst.state?.accounts || []).map(account => String(account.address || '').toLowerCase()).filter(Boolean));
        const isOwn = value => ownAddresses().has(bare(value));

        function person(value) {
            const sender = V.parseSender(String(value || ''));
            const address = sender.address || (String(value).includes('@') ? bare(value) : '');
            const contact = (inst.state?.contacts?.items || inst.state?.contacts || []).find?.(item => String(item.email || '').toLowerCase() === bare(value));
            const own = isOwn(value);
            const known = own ? ownName(value) : '';
            const name = (known && known !== bare(value) ? known : sender.name && sender.name !== '?' && sender.name !== address ? sender.name : contact?.name) || address || String(value || '');
            return { name, address, own };
        }

        // "Tom" for "Tom Berger <tom@...>", the whole name when it is not clearly a first name.
        function shortName(value) {
            const { name, address } = person(value);
            const words = name.split(/\s+/);
            const fold = text => String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            if (words.length < 2 || words.length > 3 || words[0].length < 2 || words[0].endsWith('.')) return name;
            const local = fold(address.split('@')[0]);
            return local.startsWith(fold(words[0])) || local === fold(words[0].replace(/ü/gi, 'ue').replace(/ö/gi, 'oe').replace(/ä/gi, 'ae')) ? words[0] : name;
        }

        // The own name is what mail calls this address; once seen it stays, so every place shows the same.
        function ownName(address) {
            const key = bare(address);
            if (!key) return '';
            if (ownNames.has(key)) return ownNames.get(key);
            const values = [];              // accounts carry only a label, not a sender name
            for (const item of [inst.activeThreadData, ...(inst.threads || [])]) {
                if (!item) continue;
                values.push(item.from, ...(item.participants || []));
                for (const message of item.messages || []) values.push(message.from, ...(message.to || []), ...(message.cc || []));
            }
            for (const value of values) {
                if (!value || bare(value) !== key) continue;
                const name = V.parseSender(String(value)).name;
                if (name && name !== '?' && !name.includes('@')) { ownNames.set(key, name); return name; }
            }
            return key;
        }

        const ownPicture = (address, className) => V.avatar(ownName(address), { seed: bare(address), className });

        // "an dich und Emil Frings"
        function recipientsInWords(message) {
            const everybody = [...(message.to || []), ...(message.cc || []), ...(message.bcc || [])].filter(Boolean);
            if (!everybody.length) return '';
            const me = !isOwn(message.from) && everybody.some(isOwn);
            const others = everybody.filter(value => !me || !isOwn(value)).map(value => person(value).name);
            let names = (me ? [t('reader_you')] : []).concat(others);
            if (names.length > 3) names = names.slice(0, 2).concat(t('reader_more_people', { count: names.length - 2 }));
            return t('reader_to', { names: list(names) });
        }

        function personButton(value) {
            const who = person(value);
            return `<button type="button" class="vd-mailer-person" data-contact data-name="${esc(who.name)}" data-address="${esc(who.address)}" aria-label="${esc(t('reader_contact', { name: who.name }))}">
                <b>${esc(who.name)}</b>${who.address && who.address !== who.name ? `<span>${esc(who.address)}</span>` : ''}</button>`;
        }

        // Everyone, the full date and the parts the head line leaves out.
        function detailsMarkup(message, thread) {
            const row = (label, values) => values.length ? `<dt>${esc(t(label))}</dt><dd>${values.map(personButton).join('')}</dd>` : '';
            const people = (thread.participants || []).filter(Boolean).length;
            const subject = String(message.subject || '').trim();
            return `${people > 2 ? `<p class="vd-mailer-participant-chip">${esc(t('participants_count', { count: people }))}</p>` : ''}<dl>
                ${row('from', [message.from].filter(Boolean))}${row('to', message.to || [])}${row('cc', message.cc || [])}${row('bcc', message.bcc || [])}${row('reader_reply_to', [].concat(message.reply_to || []).filter(Boolean))}
                <dt>${esc(t('reader_date'))}</dt><dd>${esc(full(message.date))}</dd>
                ${subject && subject !== V.threadSubject(thread) ? `<dt>${esc(t('subject'))}</dt><dd>${esc(subject)}</dd>` : ''}</dl>`;
        }

        // ---- contact card ---------------------------------------------------------------------

        function contactCard(anchor) {
            const name = anchor.dataset.name, address = anchor.dataset.address;
            const who = name || address;
            const writable = address && !inst.state.readonly && !V.takesNoAnswers({ from: address }) && (inst.state.accounts || []).some(account => inst.app.can({ account_id: account.id }, 'send'));
            const option = (action, glyph, label) => `<button type="button" class="vd-mailer-option" data-contact-action="${action}" data-address="${esc(address)}">${icon(glyph)}<span>${esc(label)}</span></button>`;
            const html = `${V.avatar(who, { square: !V.isPerson(address), className: 'vd-mailer-avatar--contact' })}
                <h4>${esc(who)}</h4>
                ${address ? `<p><span>${esc(address)}</span><button type="button" class="vd-mailer-icon-button" data-contact-action="copy" data-address="${esc(address)}" title="${esc(t('reader_copy_address'))}" aria-label="${esc(t('reader_copy_address'))}">${icon('copy', 15)}</button></p>` : ''}
                ${writable ? option('write', 'compose', t('reader_write_to', { name: shortName(`${who} <${address}>`) })) : ''}
                ${address ? option('search', 'search', t('reader_all_from', { name: who })) : ''}
                ${address && !inst.state.readonly ? option('rule', 'rule', t('reader_rule_for')) : ''}`;
            inst.layer.open(anchor, { html, label: t('reader_contact', { name: who }), className: 'vd-mailer-contact', focus: '[data-contact-action="write"], [data-contact-action="search"]' });
        }

        async function copy(text) {
            try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* plain http has no clipboard API */ }
            const area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
            area.style.cssText = 'position:fixed;left:-9999px';
            document.body.append(area);
            area.select();
            let done = false;
            try { done = document.execCommand('copy'); } catch (_) {}
            area.remove();
            return done;
        }

        async function contactAction(action, address) {
            if (action === 'copy') {
                const done = await copy(address);
                inst.app.notice(t(done ? 'reader_address_copied' : 'action_failed'), { error: !done });
                return;
            }
            inst.layer.close();
            if (action === 'write') inst.app.openCompose({ mailto: address });
            else if (action === 'rule') inst.settings.show('rules', { prefill: { sender: address } });
            else {
                await inst.app.changeMailbox({ view: 'all', accountId: inst.scopeAccountId });
                inst.app.search({ query: '', filters: { sender: address } });
            }
        }

        // ---- sign-in code ---------------------------------------------------------------------

        function codeOf(message) {
            if (isOwn(message.from)) return null;
            const read = window.MailerContent.oneTimeCode;
            // Without a plain part the line breaks come from the blocks of the HTML.
            let text = message.text || '';
            if (!text && message.html) {
                const blocks = String(message.html).replace(/<(?:style|script)\b[\s\S]*?<\/(?:style|script)>/gi, '').replace(/<\/(?:p|div|tr|h[1-6]|li|table)>|<br\s*\/?>/gi, '\n$&');
                text = new DOMParser().parseFromString(blocks, 'text/html').body.textContent;
            }
            return read(text) || read(`${message.subject || ''}\n${text}`);
        }

        function codeMarkup(found) {
            if (!found) return '';
            return `<button type="button" class="vd-mailer-code" data-copy-code="${esc(found.code)}">${icon('shield')}<span>${esc(t('reader_code'))}</span><b>${esc(found.shown)}</b><span data-code-word>${esc(t('reader_code_copy'))}</span>${icon('copy', 16)}</button>`;
        }

        async function copyCode(button) {
            if (!await copy(button.dataset.copyCode)) { inst.app.notice(t('action_failed'), { error: true }); return; }
            const word = button.querySelector('[data-code-word]');
            button.classList.add('is-copied');
            word.textContent = t('reader_code_copied');
            clearTimeout(button.codeTimer);
            button.codeTimer = setTimeout(() => { button.classList.remove('is-copied'); word.textContent = t('reader_code_copy'); }, 2200);
        }

        // ---- rule results ---------------------------------------------------------------------

        // Action names are shown only when the rule that ran is still the rule we know.
        function ruleWords(runs) {
            const words = [];
            for (const run of runs) {
                if (run.status !== 'completed') continue;
                const rule = (inst.state.rules || []).find(item => item.id === run.rule_id);
                if (!rule || rule.revision !== run.rule_revision) return '';
                for (const action of rule.actions || []) {
                    const key = RULE_WORDS[action.kind];
                    if (!key) return '';
                    const folder = (inst.state.folders || []).find(item => item.id === action.destination_folder_id);
                    const label = (inst.state.labels || []).find(item => String(item.id) === String(action.label));
                    if (action.kind === 'move' && !folder) return '';
                    words.push(t(key, { folder: V.folderName(inst.ctx, folder, inst.state.folders), label: label?.name || action.label || '' }));
                }
            }
            return [...new Set(words)].join(', ');
        }

        function rulesMarkup(messageId, state, open) {
            if (state.error) return `<div class="vd-mailer-rule-line is-bad">${icon('warning', 15)}<span>${esc(t('rule_runs_unavailable'))}</span><button type="button" class="vd-mailer-button" data-retry-rule-runs="${esc(messageId)}">${esc(t('retry'))}</button></div>`;
            const runs = state.items || [];
            if (!runs.length) return '';
            const bad = runs.filter(run => run.status === 'failed' || run.status === 'unknown').length;
            const words = bad ? '' : ruleWords(runs);
            const line = bad ? tn('reader_rules_failed', bad, { count: bad }) : tn('reader_rules', runs.length, { count: runs.length }) + (words ? ': ' + words : '');
            const items = runs.map(run => {
                const status = String(run.status);
                const rule = (inst.state.rules || []).find(item => item.id === run.rule_id);
                const count = Number(run.action_count) || 0;
                const number = status === 'completed' ? count : Math.min(count || Number.MAX_SAFE_INTEGER, (Number(run.action_index) || 0) + 1);
                const progress = count && status !== 'skipped' ? `<small>${esc(t('rule_run_action_progress', { current: number, total: count }))}</small>` : '';
                const help = RULE_HELP[status] ? `<p class="vd-mailer-rule-run-error">${esc(t(RULE_HELP[status]))}</p>` : '';
                const diagnostic = run.error ? `<details class="vd-mailer-rule-run-diagnostic"><summary>${esc(t('rule_run_error_details'))}</summary><p>${esc(run.error)}</p></details>` : '';
                const retry = (status === 'failed' || status === 'unknown') && !inst.state.readonly
                    ? `<button type="button" class="vd-mailer-button" data-retry-rule-run="${esc(run.rule_id)}" data-message-id="${esc(messageId)}" data-run-status="${esc(status)}">${esc(t('retry'))}</button>` : '';
                return `<li data-rule-id="${esc(run.rule_id)}">${rule?.name ? `<span class="vd-mailer-rule-name">${esc(rule.name)}</span>` : ''}<b>${esc(t(RUN_STATUS[status] || 'rule_run_unknown'))}</b>${progress}${help}${diagnostic}${retry}</li>`;
            }).join('');
            return `<button type="button" class="vd-mailer-rule-line${bad ? ' is-bad' : ''}" data-toggle-runs="${esc(messageId)}" aria-expanded="${open}">${icon(bad ? 'warning' : 'rule', 15)}<span>${esc(line)}</span>${icon(open ? 'chevronUp' : 'chevronDown', 13)}</button>
                <ul ${open ? '' : 'hidden'} aria-label="${esc(t('rule_runs_title'))}">${items}</ul>`;
        }

        // ---- reply bar ------------------------------------------------------------------------

        // What the reply field would answer: the newest message somebody else wrote.
        function replyInfo(thread) {
            const messages = thread.messages || [];
            const last = messages[messages.length - 1];
            if (!last) return null;
            const silent = V.takesNoAnswers(last) && !isOwn(last.from);
            const prepared = !silent && inst.app.composeOptions({ replyType: 'reply_all', thread });
            const to = prepared ? [...(prepared.draft.to || []), ...(prepared.draft.cc || [])] : [];
            const known = [last.from, ...(last.to || []), ...(last.cc || [])];
            const names = to.map(address => shortName(known.find(value => bare(value) === bare(address)) || address));
            return { silent, many: to.length > 1, names };
        }

        function replyMarkup(thread, info, draft, suggest) {
            const account = inst.app.accountOf(thread);
            const me = ownPicture(account?.address || '', 'vd-mailer-avatar--reply');
            const button = (action, glyph, label, primary, extra = '') => `<button type="button" class="vd-mailer-button${primary ? ' vd-mailer-primary' : ''}" data-reader-action="${action}" data-reply-open="${action}"${extra}>${icon(glyph, 16)}<span>${esc(label)}</span></button>`;
            const forward = button('forward', 'forward', t('forward'), false);
            if (info.silent) return `${me}<p class="vd-mailer-reply-none">${esc(t('reader_no_answers'))}</p><div class="vd-mailer-reply-buttons">${forward}</div>`;
            const kind = info.many ? 'reply_all' : 'reply';
            const names = info.names.length > 3 ? info.names.slice(0, 2).concat(t('reader_more_people', { count: info.names.length - 2 })) : info.names;
            const hint = draft ? t('reader_reply_continue') : names.length ? t('reader_reply_names', { names: list(names) }) : t('reply') + ' …';
            return `${me}<button type="button" class="vd-mailer-reply-field" data-reply-field="${draft ? draft : kind}" title="${esc(hint)}"><span>${esc(hint)}</span></button>
                <div class="vd-mailer-reply-buttons">${suggest ? `<button type="button" class="vd-mailer-button" data-suggest="${kind}">${icon('sparkle', 16)}<span>${esc(t('reader_suggest'))}</span></button>` : ''}${forward}${button(kind, info.many ? 'replyAll' : 'reply', t(info.many ? 'reply_all' : 'reply'), true)}</div>`;
        }

        // ---- files and printing ---------------------------------------------------------------

        function hand(url, name) {
            const link = document.createElement('a');
            link.href = url;
            link.download = name;
            link.hidden = true;
            document.body.append(link);
            link.click();
            link.remove();
        }

        // Fetched first, so a failure is told in words instead of saving an error page.
        async function save(url, name) {
            try {
                const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
                if (!response.ok) throw new Error(String(response.status));
                const address = URL.createObjectURL(await response.blob());
                hand(address, name);
                setTimeout(() => URL.revokeObjectURL(address), 30000);
                return true;
            } catch (_) {
                if (!inst.disposed) inst.app.notice(t('reader_file_failed', { name }), { error: true });
                return false;
            }
        }

        const saveEML = message => {
            const name = String(message.subject || t('title')).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'mail';
            return save(inst.api.emlURL(message.id), name + '.eml');
        };

        // images: content id -> blob address of each message, so embedded pictures are printed too.
        function print(thread, images, approvals) {
            const quoted = t('quoted_message');
            const body = thread.messages.map(message => {
                const allowRemote = approvals.has(String(message.id));
                let content;
                if (message.html && window.DOMPurify) {
                    const safe = document.createElement('template');
                    safe.innerHTML = window.MailerContent.cleanMailBody(message.html, {
                        quotedLabel: quoted, foldQuotes: false, allowRemote, images: images.get(String(message.id))
                    });
                    safe.content.querySelectorAll('style').forEach(node => node.remove());
                    for (const attr of ['class', 'style', 'id']) {
                        safe.content.querySelectorAll('[' + attr + ']').forEach(node => node.removeAttribute(attr));
                    }
                    content = safe.innerHTML;
                } else content = `<div class="plain">${esc(window.MailerContent.messageText(message))}</div>`;
                const to = (message.to || []).concat(message.cc || []).join(', ');
                return `<article><header><p><b>${esc(message.from || '')}</b></p><p>${esc(to)}</p><p>${esc(full(message.date))}</p></header>${content}</article>`;
            }).join('');
            const popup = window.open('', '_blank');
            if (!popup) { inst.app.notice(t('print_blocked'), { error: true }); return; }
            popup.opener = null;
            const sources = approvals.size ? 'blob: https:' : 'blob:';
            popup.document.write(`<!doctype html><html lang="${esc(locale() || '')}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${sources}; style-src 'unsafe-inline'; script-src 'none'; form-action 'none'; base-uri 'none'"><title>${esc(V.threadSubject(thread) || t('title'))}</title><style>body{font:14px/1.6 system-ui,sans-serif;max-width:820px;margin:32px auto;padding:0 16px;color:#1d2632}h1{font-size:21px;line-height:1.3}header{margin:0 0 12px;color:#566274;font-size:12px}header p{margin:0}header b{color:#1d2632;font-size:13px}article{padding:16px 0;border-top:1px solid #d5dae1}img{max-width:100%;height:auto}table{max-width:100%}pre,.plain{white-space:pre-wrap;overflow-wrap:anywhere}blockquote{margin-left:0;padding-left:12px;border-left:3px solid #c2cbd6;color:#566274}</style></head><body><h1>${esc(V.threadSubject(thread) || t('no_subject'))}</h1>${body}</body></html>`);
            popup.document.close();
            // Pictures first, else they are missing on paper.
            const start = () => { try { popup.focus(); popup.print(); } catch (_) {} };
            const pending = [...popup.document.images].filter(image => !image.complete);
            if (!pending.length) { setTimeout(start, 50); return; }
            let left = pending.length, done = false;
            const one = () => { if (--left <= 0 && !done) { done = true; start(); } };
            pending.forEach(image => { image.addEventListener('load', one); image.addEventListener('error', one); });
            setTimeout(() => { if (!done) { done = true; start(); } }, 3000);
        }

        return { ownPicture, when, full, person, shortName, isOwn, recipientsInWords, detailsMarkup, contactCard, contactAction, copy, codeOf, codeMarkup, copyCode, rulesMarkup, replyInfo, replyMarkup, save, saveEML, print };
    }

    window.MailerReaderParts = { create };
})();

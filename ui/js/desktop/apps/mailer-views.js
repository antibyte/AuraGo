// Mailer views: rendering and text helpers shared by the Mailer windows.
//
// No DOM access, no window state, no network: every helper is a pure function
// of its arguments, so ui/testdata/mailer-views.cjs can check them in Node.
// safeMailHTML() and the shapes of iconSVG() only serve while mailer-content.js
// and mailer-icons.js are not loaded.
(function () {
    'use strict';

    // displayName resolves a raw mail address or "Name <address>" header into
    // a readable name. Participants arrive as raw header values, so quoting and
    // angle brackets are removed before the name is used for display.
    function displayName(value) {
        const raw = String(value || '').trim();
        if (!raw) return '';
        const parsed = parseSender(raw);
        const name = String(parsed.name || '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
        if (name && name !== '?') return name;
        return raw.replace(/^["'`]+|["'`]+$/g, '').trim();
    }

    // initials derives up to two letters from one sender label. Mail headers
    // carry quotes, angle brackets and stray punctuation ("Andreas Jakob"
    // <a@b.de>), so only real letters and digits may reach the avatar.
    // The label has to describe a single person: a thread participant list
    // would otherwise lend its letters to an unrelated address.
    function initials(value) {
        const source = displayName(value);
        const base = source.includes('@') ? source.split('@')[0] : source;
        const words = base.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
        if (!words.length) return '?';
        const first = [...words[0]][0] || '';
        if (words.length === 1) return first.toUpperCase();
        // A single leading letter is an initial ("J. R. R. Tolkien"), so the
        // family name carries the second letter; a spelled-out first name
        // pairs with the word right after it ("GitHub Actions").
        const second = words[0].length === 1 ? words[words.length - 1] : words[1];
        return (first + ([...second][0] || '')).toUpperCase();
    }

    function parseSender(value) {
        const raw = String(value || '').trim();
        const match = raw.match(/^\s*(?:"([^"]+)"|([^<]+?))?\s*<([^>]+)>\s*$/);
        if (!match) return { name: raw || '?', address: '' };
        const address = match[3].trim();
        return { name: (match[1] || match[2] || '').trim() || address, address };
    }

    function formatDate(value, timezone) {
        if (!value) return '';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '';
        try { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone || undefined }).format(date); }
        catch (_) { return date.toLocaleString(); }
    }

    const formatters = new Map();
    function formatter(locale, options) {
        const key = (locale || '') + JSON.stringify(options);
        let found = formatters.get(key);
        if (!found) {
            try { found = new Intl.DateTimeFormat(locale || undefined, options); }
            catch (_) { found = new Intl.DateTimeFormat(undefined, Object.assign({}, options, { timeZone: undefined })); }
            formatters.set(key, found);
        }
        return found;
    }

    function toDate(value) {
        const date = value ? new Date(value) : null;
        return date && !Number.isNaN(date.getTime()) ? date : null;
    }

    // The calendar day of a moment in the mail time zone, as a day number.
    function civil(date, timezone) {
        const parts = {};
        for (const part of formatter('en-US', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: timezone || undefined }).formatToParts(date)) parts[part.type] = Number(part.value);
        const utc = Date.UTC(parts.year, parts.month - 1, parts.day);
        return { day: utc / 86400000, weekday: new Date(utc).getUTCDay(), month: parts.month, year: parts.year };
    }

    function capital(text, locale) {
        const [first = '', ...rest] = String(text);
        return first.toLocaleUpperCase(locale || undefined) + rest.join('');
    }

    // 0 = Sunday, 1 = Monday. Without Intl week data: Sunday for en, hi, ja and pt, else Monday.
    function weekStart(locale) {
        try {
            const intl = new Intl.Locale(locale || 'de');
            const info = typeof intl.getWeekInfo === 'function' ? intl.getWeekInfo() : intl.weekInfo;
            if (info) return info.firstDay % 7;
        } catch (_) { /* unknown locale */ }
        return /^(?:en|hi|ja|pt)\b/.test(String(locale || '')) ? 0 : 1;
    }

    function relativeDay(days, locale) {
        return capital(new Intl.RelativeTimeFormat(locale || undefined, { numeric: 'auto' }).format(days, 'day'), locale);
    }

    // List time in words: 14:02, Gestern, Mi, 12. Dez., 12.03.2025.
    function smartDate(value, options) {
        const set = options || {};
        const date = toDate(value);
        if (!date) return '';
        const now = toDate(set.now) || new Date();
        const then = civil(date, set.timezone), today = civil(now, set.timezone);
        const age = today.day - then.day;
        const format = shape => formatter(set.locale, Object.assign({ timeZone: set.timezone || undefined }, shape)).format(date);
        if (age === 0) return format({ timeStyle: 'short' });
        if (age === 1) return set.words?.yesterday || relativeDay(-1, set.locale);
        // The short Japanese weekday is a single character that reads like "month".
        if (age > 1 && age < 7) return capital(format({ weekday: /^ja\b/.test(String(set.locale || '')) ? 'long' : 'short' }).replace(/\.$/, ''), set.locale);
        if (then.year === today.year) return format({ day: 'numeric', month: 'short' });
        return format({ day: '2-digit', month: '2-digit', year: 'numeric' });
    }

    // Group of a list row: today, yesterday, this week, last week, then months.
    function dayGroup(value, options) {
        const set = options || {};
        const date = toDate(value);
        if (!date) return { key: '', label: '' };
        const now = toDate(set.now) || new Date();
        const then = civil(date, set.timezone), today = civil(now, set.timezone);
        const age = today.day - then.day;
        const words = set.words || {};
        if (age <= 0) return { key: 'today', label: words.today || relativeDay(0, set.locale) };
        if (age === 1) return { key: 'yesterday', label: words.yesterday || relativeDay(-1, set.locale) };
        const intoWeek = (today.weekday - weekStart(set.locale) + 7) % 7;
        if (age <= intoWeek) return { key: 'week', label: words.week || '' };
        if (age <= intoWeek + 7) return { key: 'lastweek', label: words.lastweek || '' };
        const shape = { month: 'long', timeZone: set.timezone || undefined };
        if (then.year !== today.year) shape.year = 'numeric';
        // Greek names a lone month in the genitive; next to a year it is the nominative a heading needs.
        const greek = /^el\b/.test(String(set.locale || ''));
        const month = formatter(set.locale, greek && !shape.year ? Object.assign({ year: 'numeric' }, shape) : shape).formatToParts(date);
        const name = greek && !shape.year ? month.find(part => part.type === 'month').value : month.map(part => part.value).join('');
        return { key: then.year + '-' + String(then.month).padStart(2, '0'), label: capital(name, set.locale) };
    }

    function formatBytes(size) {
        const n = Number(size) || 0;
        if (n < 1024) return n + ' B';
        const [value, unit] = n < 1048576 ? [n / 1024, ' KB'] : [n / 1048576, ' MB'];
        const language = typeof document === 'object' && document.documentElement?.lang || undefined;
        return byteFormat(language).format(value) + unit;
    }

    const byteFormats = new Map();
    function byteFormat(language) {
        if (!byteFormats.has(language)) byteFormats.set(language, new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
        return byteFormats.get(language);
    }

    const COLOURS = ['#4b7bec', '#20a27b', '#d9822b', '#9b5de5', '#e0567a', '#1f97b5', '#6a7bd9', '#b0762f'];

    function hash(value) {
        const text = String(value || '');
        let result = 0;
        for (let index = 0; index < text.length; index++) result = (result * 31 + text.charCodeAt(index)) >>> 0;
        return result;
    }

    // The same sender or account keeps its colour between renders and windows.
    const toneFor = value => hash(value) % COLOURS.length;
    // Accounts never share a tone: each keeps its hash tone if it is free, else takes the next free one.
    // Two blues and two oranges look alike, so a tone counts as free only while its twin is unused too.
    const FAMILY = [0, 1, 2, 3, 4, 5, 0, 2];
    const accountTones = new Map();
    function rememberAccounts(accounts) {
        const ids = (accounts || []).map(account => String(account.id));
        for (const id of [...accountTones.keys()]) if (!ids.includes(id)) accountTones.delete(id);
        for (const id of ids) {
            if (accountTones.has(id)) continue;
            const taken = new Set(accountTones.values());
            const families = new Set([...taken].map(tone => FAMILY[tone]));
            const order = COLOURS.map((_, step) => (hash(id) + step) % COLOURS.length);
            accountTones.set(id, order.find(tone => !families.has(FAMILY[tone])) ?? order.find(tone => !taken.has(tone)) ?? order[0]);
        }
    }
    const accountColour = id => COLOURS[accountTones.has(String(id)) ? accountTones.get(String(id)) : hash(id) % COLOURS.length];

    // A label is named by its folder id in the rail and the reader and by its name in list rows,
    // so both must lead to the same tone. Labels known at the same time differ while tones last.
    const labelTitles = new Map();
    const labelTones = new Map();
    const labelKey = value => String(value || '').trim().toLocaleLowerCase();
    function rememberLabels(entries) {
        labelTitles.clear();
        for (const entry of entries || []) {
            if (!entry?.name || (entry.kind && entry.kind !== 'label')) continue;
            for (const id of [entry.id, entry.provider_id, entry.folder_id]) if (id) labelTitles.set(String(id), labelKey(entry.name));
        }
        const names = [...new Set(labelTitles.values())].sort();
        for (const name of [...labelTones.keys()]) if (!names.includes(name)) labelTones.delete(name);
        for (const name of names) {
            if (labelTones.has(name)) continue;
            const taken = new Set(labelTones.values());
            const order = COLOURS.map((_, step) => (hash(name) + step) % COLOURS.length);
            labelTones.set(name, order.find(tone => !taken.has(tone)) ?? order[0]);
        }
    }
    // The raw tone: for dots, squares and soft tints. Text on a tint mixes it with the text colour.
    function labelColour(id) {
        const name = labelTitles.get(String(id)) || labelKey(id);
        return COLOURS[labelTones.has(name) ? labelTones.get(name) : hash(name) % COLOURS.length];
    }

    // Reply and forward marks of the mail programs in use, also numbered ("Re[2]:", "AW (3):").
    const SUBJECT_PREFIX = /^\s*(?:(?:re|aw|antw|antwort|sv|vs|vl|fwd?|wg|tr|rv|enc|odp|pd|doorst|r|i|ΑΠ|ΣΧΕΤ|ΠΡΘ)(?:\s*[[(]\d+[\])])?\s*[:：]|(?:回复|答复|转发|回覆|轉寄)\s*[:：])\s*/iu;

    // The headline of a conversation: without reply marks as soon as it has more than one mail.
    function threadSubject(thread) {
        const subject = String(thread?.subject ?? thread?.thread?.subject ?? '').trim();
        const count = Number(thread?.conversation_count || thread?.count || thread?.messages?.length || 0);
        if (count < 2) return subject;
        let rest = subject;
        while (SUBJECT_PREFIX.test(rest)) rest = rest.replace(SUBJECT_PREFIX, '');
        return rest.trim();
    }

    const KEY_NAMES = {
        ctrl: { de: 'Strg', default: 'Ctrl' },
        shift: { de: 'Umschalt', fr: 'Maj', es: 'Mayús', it: 'Maiusc', sv: 'Skift', da: 'Skift', no: 'Skift', default: 'Shift' },
        delete: { de: 'Entf', fr: 'Suppr', es: 'Supr', it: 'Canc', pl: 'Delete', cs: 'Delete', sv: 'Delete', da: 'Delete', no: 'Delete', default: 'Del' },
        enter: { de: 'Eingabe', fr: 'Entrée', es: 'Intro', it: 'Invio', sv: 'Retur', default: 'Enter' }
    };
    const KEY_ALIASES = { control: 'ctrl', strg: 'ctrl', mod: 'ctrl', del: 'delete', entf: 'delete', return: 'enter', eingabe: 'enter', umschalt: 'shift' };

    // The name of a key in the desktop language; "Ctrl+K" comes back as "Strg K". Other keys stay.
    function keyName(combo, language) {
        const code = String(language || (typeof document === 'object' && document.documentElement?.lang) || 'en').toLowerCase().split(/[-_]/)[0];
        const mac = typeof navigator === 'object' && /Mac|iP(?:hone|ad)/.test(navigator.platform || '');
        return String(combo || '').split(/\s*\+\s*(?=.)/).map(part => {
            const lower = part.toLowerCase();
            const key = KEY_ALIASES[lower] || lower;
            if (mac && (lower === 'mod' || key === 'ctrl')) return '⌘';
            const names = KEY_NAMES[key];
            return names ? names[code] || names.default : part;
        }).join(' ');
    }

    // The span holds only the letters; the account dot and the colour come from variables.
    // A class name as second argument is the older call and keeps its six tones.
    function avatar(name, options) {
        const label = String(name || '').trim();
        if (!options || typeof options === 'string') {
            return `<span class="vd-mailer-avatar vd-mailer-avatar--tone-${hash(label) % 6}${options ? ' ' + options : ''}" aria-hidden="true">${initials(label)}</span>`;
        }
        const tone = toneFor(options.seed || label);
        const account = options.account?.id || options.account || '';
        const classes = ['vd-mailer-avatar', `vd-mailer-avatar--tone-${tone}`, options.square ? 'is-square' : '', account ? 'has-account' : '', options.className || ''].filter(Boolean).join(' ');
        return `<span class="${esc(classes)}" style="--c:${COLOURS[tone]}${account ? ';--account:' + accountColour(account) : ''}" aria-hidden="true">${initials(label)}</span>`;
    }

    const MACHINE_NAMES = new Set(['noreply', 'news', 'newsletter', 'newsletters', 'info', 'support', 'service', 'notification', 'notifications', 'billing', 'rechnung', 'updates', 'mailer']);

    const addressLocal = value => {
        const text = String(value || '');
        return (text.match(/<([^<>]*)>\s*$/)?.[1] || text).trim().split('@')[0].toLowerCase();
    };
    const NO_ANSWER = /(?:^|[-_.+])(?:no|donot|do[-_.]not)[-_.]?reply(?:$|[-_.+\d])|^(?:keine|nicht)[-_.]?antwort|^mailer-daemon$/i;

    // reply_to wins: many automatic senders name a real address there.
    function takesNoAnswers(message) {
        const reply = [].concat(message?.reply_to || []).find(Boolean);
        return NO_ANSWER.test(addressLocal(reply || message?.from));
    }

    // False for senders that are clearly no person: they get a square picture.
    function isPerson(sender) {
        const text = String(sender || '');
        if (!text.includes('@')) return true;
        const local = addressLocal(text);
        return !NO_ANSWER.test(local) && !local.split(/[-_.+]/).some(part => MACHINE_NAMES.has(part));
    }

    const FILE_KINDS = [
        ['pdf', '#d64550', /^pdf$/, /pdf/],
        ['image', '#9b5de5', /^(?:png|jpe?g|gif|webp|bmp|heic|heif|tiff?|svg|avif)$/, /^image\//],
        ['sheet', '#20a27b', /^(?:xlsx?|xlsm|ods|csv|tsv|numbers)$/, /spreadsheet|ms-excel|text\/csv/],
        ['slides', '#d9822b', /^(?:pptx?|odp|key)$/, /presentation|ms-powerpoint/],
        ['doc', '#4b7bec', /^(?:docx?|odt|rtf|txt|md|pages)$/, /wordprocessing|msword|opendocument\.text|rtf|text\/plain|text\/markdown/],
        ['archive', '#a9772f', /^(?:zip|rar|7z|tar|gz|tgz|bz2|xz|zst)$/, /zip|compressed|x-tar|x-7z|x-rar/],
        ['audio', '#e0567a', /^(?:mp3|wav|m4a|ogg|oga|opus|flac|aac)$/, /^audio\//],
        ['video', '#6a7bd9', /^(?:mp4|m4v|mov|mkv|webm|avi)$/, /^video\//],
        ['mail', '#1f97b5', /^(?:eml|msg|mbox)$/, /message\/rfc822|ms-outlook/],
        ['code', '#3c8c9c', /^(?:js|mjs|ts|go|py|rs|java|c|h|cpp|cs|sh|ps1|json|xml|html?|css|ya?ml|toml|sql|ics)$/, /json|xml|javascript|^text\//]
    ];

    // What an attachment is, with the short text and colour of its card.
    function fileKind(filename, contentType) {
        const extension = String(filename || '').match(/\.([a-z0-9]{1,8})\s*$/i)?.[1].toLowerCase() || '';
        const type = String(contentType || '').split(';')[0].trim().toLowerCase();
        const found = FILE_KINDS.find(entry => entry[2].test(extension)) || FILE_KINDS.find(entry => entry[3].test(type));
        const label = extension && extension.length <= 4 ? extension.toUpperCase() : found ? found[0].toUpperCase().slice(0, 4) : 'FILE';
        return found ? { kind: found[0], label, colour: found[1] } : { kind: 'file', label, colour: '#7b8494' };
    }

    const SYSTEM_LABEL = /^(?:inbox|unread|sent|draft|drafts|trash|spam|junk|important|starred|chat|category_.*|[\\$].*)$/i;
    // Provider identifiers that say nothing to a person.
    const RAW_LABEL = /^label_|^[0-9a-f]{8}-[0-9a-f-]{27,}$|^(?=\S*\d)[\w+\/=-]{20,}$|^[a-z_]+:\S+$/i;

    // The labels of a row or message as people named them.
    function labelNames(item, state) {
        const account = item?.account_id;
        const known = [...(state?.folders || []), ...(state?.labels || [])].filter(entry => !account || !entry.account_id || entry.account_id === account);
        const names = [];
        for (const label of item?.labels || []) {
            const id = String((label && typeof label === 'object' ? label.id || label.name : label) || '');
            if (!id || SYSTEM_LABEL.test(id)) continue;
            const entry = known.find(folder => folder.id === id || folder.provider_id === id || folder.folder_id === id);
            // A folder of a system kind is a place, not a label.
            if (entry && entry.kind && !['label', 'custom', 'folder', ''].includes(entry.kind)) continue;
            const name = entry?.name || (label && typeof label === 'object' && label.name) || (RAW_LABEL.test(id) ? '' : id);
            if (name && !names.includes(name)) names.push(name);
        }
        return names;
    }

    // Words that promise a file, with their inflected forms. A word starts after a non-letter;
    // hi, ja and zh are matched anywhere because their words are not set apart.
    const ATTACHMENT_WORDS = {
        cs: /(?<!\p{L})(?:příloh|příloz|přikládá|přiložen|přiložil|přiložit)\p{L}*/iu,
        da: /(?<!\p{L})(?:vedhæft\p{L}*|vedlagt\p{L}*|bilag(?:et|ene)?(?!\p{L})|bilagt)/iu,
        de: /(?<!\p{L})(?:anhang(?:s|es)?(?!\p{L})|anh(?:ä|ae)ng(?:e|en|ens|st|t)?(?!\p{L})|anzuh(?:ä|ae)ngen|angeh(?:ä|ae)ngt\p{L}*|anbei|beigef(?:ü|ue)gt\p{L}*|beigelegt\p{L}*|beiliegend\p{L}*|(?:in der|als) anlage(?!\p{L})|h(?:ä|ae)ng(?:e|st|t)?(?!\p{L})[^.!?\n]{0,60}(?<!\p{L})an(?=\s*(?:$|[.!?,;)]|und(?!\p{L})))|füg(?:e|st|t)(?!\p{L})[^.!?\n]{0,60}(?<!\p{L})bei(?=\s*(?:$|[.!?,;)])))/imu,
        el: /(?<!\p{L})(?:συνημμ[εέ]ν|επισυν|επισύν)\p{L}*/iu,
        en: /(?<!\p{L})(?:attach(?:ed|ing|es)?|attachments?|enclos(?:ed|ing|ure))(?!\p{L})/iu,
        es: /(?<!\p{L})(?:adjunt\p{L}*|anex(?:o|a|os|as|amos|é|ado|ada|ar)(?!\p{L}))/iu,
        fr: /(?<!\p{L})(?:ci-joint\p{L}*|ci-inclus\p{L}*|pi(?:è|e)ces? jointes?|en (?:pièce )?jointe?(?!\p{L})|en annexe|j['’]ai joint|(?:je|nous) (?:te |vous )?joi(?:ns|gnons)(?!\p{L}))/iu,
        hi: /संलग्न|अटैच|अनुलग्नक/u,
        it: /(?<!\p{L})(?:allegat[oaie]|alleg(?:o|hiamo|are|herò)|in allegato)(?!\p{L})/iu,
        ja: /添付|同封/u,
        nl: /(?<!\p{L})(?:bijlagen?|bijgevoegde?|bijgaande?|bijgesloten|bijvoegen|voeg(?!\p{L})[^.!?\n]{0,60}(?<!\p{L})(?:bij|toe)(?=\s*(?:$|[.!?,;)])))/imu,
        no: /(?<!\p{L})(?:vedlegg\p{L}*|vedlagt\p{L}*|(?:legger|la|lagt) ved(?!\p{L}))/iu,
        pl: /(?<!\p{L})(?:załącz|załączn|załączo)\p{L}*/iu,
        pt: /(?<!\p{L})(?:anex(?:o|a|os|as|ei|ado|ada|ados|adas|ar|amos)(?!\p{L})|em anexo)/iu,
        sv: /(?<!\p{L})(?:bifog\p{L}*|bilag(?:a|an|or|orna)(?!\p{L}))/iu,
        zh: /附件|附上|随信附|隨信附|附档|附檔/u
    };
    // From here on the text is someone else's or boilerplate.
    const BELOW_OWN_TEXT = /^(?:-- ?$|-{2,}\s*(?:original|forwarded|ursprüngliche|weitergeleitete|message d['’]origine|mensaje original|messaggio originale|oorspronkelijk|mensagem original)|_{8,}$)/i;
    const HEADER_BLOCK = /^(?:from|von|de|da|van|fra|från|od):\s.+\n(?:.+\n){0,3}?(?:sent|date|gesendet|datum|envoyé|enviado|inviato|verzonden|sendt|skickat|wysłano|odesláno):/i;

    // True when the person's own text speaks of an attachment. English is checked in every language.
    function mentionsAttachment(text, language) {
        const lines = String(text || '').normalize('NFC').split(/\r\n?|\n/);
        const own = [];
        for (let index = 0; index < lines.length; index++) {
            const line = lines[index].trim();
            if (BELOW_OWN_TEXT.test(line) || HEADER_BLOCK.test(lines.slice(index, index + 5).map(part => part.trim()).join('\n'))) break;
            if (!line.startsWith('>')) own.push(line);
        }
        const mine = own.join('\n');
        const code = String(language || 'en').toLowerCase().split(/[-_]/)[0];
        const local = ATTACHMENT_WORDS[code === 'nb' || code === 'nn' ? 'no' : code];
        return ATTACHMENT_WORDS.en.test(mine) || (!!local && local.test(mine));
    }

    // Mirrors the server's list rules (Store.messageWhere): only inbox and folder views depend on the place.
    function leavesView(kind, payload, view, folder) {
        if (kind === 'delete') return true;
        if (kind === 'snooze') return view !== 'snoozed' && view !== 'all';
        if (kind === 'unsnooze') return view === 'snoozed';
        if (!['archive', 'trash', 'junk', 'move', 'restore'].includes(kind)) return false;
        if (view === 'inbox') return kind !== 'restore';
        if (view !== 'folder') return false;
        const place = folder ? folder.kind : '';
        if (kind === 'move') return !folder || payload?.destination_folder_id !== folder.id;
        if (kind === 'archive') return place !== 'archive' && place !== 'label';
        if (kind === 'trash') return place !== 'trash' && place !== 'deleted';
        if (kind === 'junk') return place !== 'junk';
        return place !== 'inbox';
    }

    function insertRows(rows, back, oldestFirst) {
        const known = new Set(rows.map(row => row.id));
        const time = row => new Date(row.date || row.last_message_at || 0).getTime() || 0;
        return rows.concat(back.filter(row => !known.has(row.id)))
            .sort((a, b) => (oldestFirst ? 1 : -1) * (time(a) - time(b)));
    }

    // emptyState renders the shared "nothing here" card.
    function emptyState(esc, options) {
        const opts = options || {};
        const icon = opts.icon || '✉';
        const action = opts.action
            ? `<button type="button" class="vd-mailer-button" data-${esc(opts.action)}>${esc(opts.actionLabel || '')}</button>`
            : '';
        return `<div class="vd-mailer-empty">
            <span class="vd-mailer-empty-badge" aria-hidden="true">${esc(icon)}</span>
            <b>${esc(opts.title || '')}</b>
            ${opts.hint ? `<p>${esc(opts.hint)}</p>` : ''}
            ${action}
        </div>`;
    }

    // skeleton renders the loading placeholder rows of the message list.
    function skeleton(rows) {
        const count = Math.max(1, Math.min(Number(rows) || 6, 12));
        return `<div class="vd-mailer-skeleton">${'<i></i>'.repeat(count)}</div>`;
    }

    function normalizeContentID(value) {
        let id = String(value || '').replace(/^cid:/i, '');
        try { id = decodeURIComponent(id); } catch (_) {}
        return id.trim().replace(/^<|>$/g, '').toLowerCase();
    }

    // safeMailHTML renders a mail body into a self-contained document that
    // can be shown inside a sandboxed frame. Remote images stay blocked
    // unless the reader explicitly allowed them, inline images are mapped to
    // the object URLs the shell created, and quoted text collapses.
    function safeMailHTML(html, allowRemote, inlineImages, quotedLabel, collapseQuotes) {
        const source = document.createElement('template');
        source.innerHTML = String(html || '');
        const placeholders = new Map();
        let placeholderNumber = 0;
        for (const image of source.content.querySelectorAll('img[src]')) {
            const src = (image.getAttribute('src') || '').trim();
            image.setAttribute('src', src);
            if (/^cid:/i.test(src)) {
                const mapped = inlineImages && inlineImages.get(normalizeContentID(src));
                if (mapped) {
                    const marker = `https://mailer.invalid/${window.crypto?.randomUUID?.() || (++placeholderNumber).toString(36)}`;
                    placeholders.set(marker, mapped);
                    image.setAttribute('src', marker);
                } else image.removeAttribute('src');
                continue;
            }
            if (/^(?:https?:)?\/\//i.test(src)) {
                if (!allowRemote) image.removeAttribute('src');
                else if (src.startsWith('//')) image.setAttribute('src', 'https:' + src);
            }
        }
        if (collapseQuotes !== false) {
            for (const quote of Array.from(source.content.querySelectorAll('blockquote'))) {
                const details = document.createElement('details');
                const summary = document.createElement('summary');
                summary.textContent = quotedLabel || 'Quoted message';
                quote.replaceWith(details);
                details.append(summary, quote);
            }
        }
        const safe = window.DOMPurify ? window.DOMPurify.sanitize(source.innerHTML, {
            FORBID_TAGS: ['script', 'form', 'input', 'button', 'select', 'textarea', 'iframe', 'object', 'embed', 'video', 'audio', 'svg', 'math', 'base', 'meta', 'link'],
            FORBID_ATTR: ['srcset', 'action', 'formaction', 'xlink:href'],
            ALLOW_DATA_ATTR: false
        }) : '<pre>' + String(html || '').replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch])) + '</pre>';
        const output = document.createElement('template');
        output.innerHTML = safe;
        for (const image of output.content.querySelectorAll('img[src]')) {
            const marker = image.getAttribute('src') || '';
            if (placeholders.has(marker)) image.setAttribute('src', placeholders.get(marker));
        }
        for (const link of output.content.querySelectorAll('a[href]')) {
            link.setAttribute('target', '_blank');
            link.setAttribute('rel', 'noopener noreferrer');
            link.setAttribute('referrerpolicy', 'no-referrer');
        }
        const cleaned = output.innerHTML;
        const imagePolicy = ['blob:', allowRemote ? 'https:' : '', allowRemote ? 'http:' : ''].filter(Boolean).join(' ');
        return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${imagePolicy}; style-src 'unsafe-inline'; font-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none';"><meta name="referrer" content="no-referrer"><style>html{color-scheme:light}body{font:15px/1.6 system-ui,-apple-system,sans-serif;color:#252a33;overflow-wrap:anywhere;margin:0;padding:22px 24px}img{max-width:100%;height:auto}table{max-width:100%;border-collapse:collapse}td,th{border:1px solid #c8cdd5;padding:5px 8px}pre{white-space:pre-wrap}blockquote{border-left:3px solid #c2cbd6;margin-left:0;padding-left:14px;color:#566274}details{margin:8px 0}details>summary{cursor:pointer;color:#566274;font-size:13px;font-weight:600}</style></head><body>${cleaned}</body></html>`;
    }

    function iconSVG(name) {
        if (window.MailerIcons) return window.MailerIcons.icon(name);
        const shapes = {
            filter: '<path d="M3 5h4m4 0h6M3 15h7m4 0h3"/><circle cx="9" cy="5" r="2"/><circle cx="12" cy="15" r="2"/>',
            attach: '<path d="m8 10 5-5a2 2 0 0 1 3 3l-7 7a3.5 3.5 0 1 1-5-5l7-7m1 6-5 5"/>',
            unread: '<path d="M10 5H3v11h14V9M3 6l7 5 3-2"/><circle cx="15" cy="5" r="2.5" fill="currentColor"/>',
            unstar: '<path d="M3 3l14 14M8 5l2-3 2 5 6 1-4 4M4 8l-2 .2 4 4-1 5 5-2.7 2 1"/>',
            all: '<path d="M3 6h14v11H3zM3 7l7 5 7-5M6 3h8"/>',
            archive: '<path d="M3 5h14v3H3zM4 8v8h12V8M8 11h4"/>',
            junk: '<path d="M5 17V3l11 2-3 4 3 4-11 2"/>',
            trash: '<path d="M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11M9 9v5M11 9v5"/>',
            restore: '<path d="M4 8V4m0 4h4M4 8a6.5 6.5 0 1 1-1 5"/>',
            delete: '<path d="m5 5 10 10M15 5 5 15"/>',
            read: '<path d="M3 5h14v10H3zM3 6l7 5 7-5M7 3h8"/>',
            snooze: '<circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2"/>',
            unsnooze: '<path d="M3 3l14 14M8 3.3a7 7 0 0 1 8.7 8.7M4.6 5.6a7 7 0 0 0 9.8 9.8M10 6v1"/>',
            search: '<circle cx="8.5" cy="8.5" r="5.5"/><path d="m13 13 4 4"/>',
            refresh: '<path d="M16 7V3l-2 2a7 7 0 1 0 2 9M16 3l-2 2"/>',
            compose: '<path d="M11 4H4v12h12V9M9 11l7-7 2 2-7 7-3 1z"/>',
            folder: '<path d="M2.5 5.5h6l1.5 2h7.5v8h-15z"/>',
            inbox: '<path d="M3 5h14v11H3zM3 11h4l1 2h4l1-2h4"/>',
            outbox: '<path d="M4 15h12V6H4zM8 9l2-2 2 2M10 7v6"/>',
            drafts: '<path d="M4 3h8l4 4v10H4zM12 3v4h4M7 11h6M7 14h4"/>',
            star: '<path d="m10 2 2.3 5 5.4.7-4 3.8 1 5.5-4.7-2.7-4.7 2.7 1-5.5-4-3.8L7.7 7z"/>',
            label: '<path d="M3 4h8l6 6-7 7-7-6zM7 8h.01"/>',
            reply: '<path d="M8 5 3 9l5 4M3 9h9a5 5 0 0 1 5 5v1"/>',
            replyAll: '<path d="M6 4 1 8l5 4M1 8h8a4 4 0 0 1 4 4v2M11 4l4 4-4 4"/>',
            forward: '<path d="m12 5 5 4-5 4M17 9H8a5 5 0 0 0-5 5v1"/>',
            print: '<path d="M6 8V3h8v5M6 8h8a2 2 0 0 1 2 2v4h-3M6 14H4v-4a2 2 0 0 1 2-2M7 12h6v5H7z"/>',
            download: '<path d="M10 3v9M6 9l4 4 4-4M4 16h12"/>',
            back: '<path d="M12 4 6 10l6 6M6 10h11"/>',
            help: '<circle cx="10" cy="10" r="7.5"/><path d="M8 8a2 2 0 1 1 2.6 1.9c-.8.3-1.1.8-1.1 1.6M10 14h.01"/>',
            density: '<path d="M3 5h14M3 10h14M3 15h14"/>'
        };
        return `<svg class="vd-mailer-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${shapes[name] || shapes.folder}</svg>`;
    }

    function esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    function t(ctx, key, vars) {
        return ctx && typeof ctx.t === 'function' ? ctx.t('mailer.' + key, vars) : 'mailer.' + key;
    }

    // Count texts come in two forms; languages with more use a neutral "Archived: {count}" phrase.
    function tn(ctx, key, count, vars) {
        return t(ctx, key + (Number(count) === 1 ? '_one' : '_many'), Object.assign({ count }, vars));
    }

    function cssEscape(value) {
        return window.CSS && CSS.escape ? CSS.escape(String(value)) : String(value).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
    }

    function clamp(value, min, max) { return Math.max(min, Math.min(max, Number(value) || min)); }

    // Servers name their system folders as they like ("INBOX.Trash", "[Gmail]/All Mail"): the app
    // says its own word for the first folder of each kind, a second one keeps its name.
    const KIND_WORDS = { inbox: 'inbox', sent: 'folder_sent', drafts: 'drafts', archive: 'folder_archive', junk: 'junk', spam: 'junk', trash: 'trash', deleted: 'trash' };
    const kindWord = folder => KIND_WORDS[String(folder?.kind || '').toLowerCase()];
    function folderName(ctx, folder, folders) {
        if (!folder) return '';
        const word = kindWord(folder);
        const first = word && (folders || []).find(item => item.account_id === folder.account_id && kindWord(item) === word);
        return word && (!first || first.id === folder.id) ? t(ctx, word) : folder.name || folder.id || '';
    }

    window.MailerViews = {
        esc, t, tn, cssEscape, clamp, formatter,
        displayName, initials, parseSender, formatBytes, formatDate, iconSVG,
        smartDate, dayGroup,
        avatar, toneFor, accountColour, rememberAccounts, labelColour, rememberLabels, folderName, threadSubject, keyName, isPerson, takesNoAnswers, fileKind, labelNames,
        mentionsAttachment, leavesView, insertRows, emptyState, skeleton,
        normalizeContentID,
        safeMailHTML: (...args) => (window.MailerContent ? window.MailerContent.safeMailHTML : safeMailHTML)(...args)
    };
})();

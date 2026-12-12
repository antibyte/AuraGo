// Mailer views: DOM-free rendering helpers shared by the Mailer shell.
//
// The module owns every pure markup or formatting helper of the Mailer so
// the window shell (mailer.js) can stay inside the desktop JS line budget
// and so the visual language of a message, a folder and an empty state is
// defined in exactly one place.
//
// Contract:
// - No DOM access, no window state, no network. Every helper is a pure
//   function of its arguments.
// - All text is escaped by the caller-provided esc() helper; the helpers
//   never interpolate untrusted markup themselves.
// - safeMailHTML() keeps the mail CSP, the quote collapsing and the
//   inline image mapping; it is re-exported as window.MailerApp.safeMailHTML.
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

    function formatBytes(size) {
        const n = Number(size) || 0;
        if (n < 1024) return n + ' B';
        if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
        return (n / 1048576).toFixed(1) + ' MB';
    }

    // toneFor derives a stable avatar tone from a name so the same sender
    // keeps its colour between renders and across windows.
    function toneFor(value) {
        const text = String(value || '');
        let hash = 0;
        for (let index = 0; index < text.length; index++) hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
        return hash % 6;
    }

    // avatar renders the round sender badge used by the list and the reader.
    function avatar(name, extraClass) {
        const label = String(name || '').trim();
        return `<span class="vd-mailer-avatar vd-mailer-avatar--tone-${toneFor(label)}${extraClass ? ' ' + extraClass : ''}" aria-hidden="true">${initials(label)}</span>`;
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

    window.MailerViews = {
        iconSVG,
        avatar,
        displayName,
        emptyState,
        formatBytes,
        formatDate,
        initials,
        normalizeContentID,
        parseSender,
        safeMailHTML,
        skeleton,
        toneFor
    };
})();

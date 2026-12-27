// Mailer content: everything that reads or rewrites the text and HTML of a mail.
//
// Mail HTML is hostile input. cleanMailBody() sanitizes once, then only edits
// the sanitized tree, so nothing comes back through re-parsing. Scripts and
// remote requests are additionally stopped by the policy of mailDocument().
(function () {
    'use strict';

    const FORBID_TAGS = ['script', 'noscript', 'noembed', 'noframes', 'xmp', 'plaintext', 'form', 'input', 'button', 'select', 'textarea', 'iframe', 'frame', 'frameset', 'portal', 'object', 'embed', 'video', 'audio', 'svg', 'math', 'base', 'meta', 'link', 'template', 'dialog'];
    // Stands for an accepted url( while every other one is disabled.
    const MARK = String.fromCharCode(1);

    function normalizeContentID(value) {
        let id = String(value || '').replace(/^cid:/i, '');
        try { id = decodeURIComponent(id); } catch (_) {}
        return id.trim().replace(/^<|>$/g, '').toLowerCase();
    }

    const LOCAL_HOST = /^(?:localhost|0\.0\.0\.0|127(?:\.\d+){3}|10(?:\.\d+){3}|192\.168(?:\.\d+){2}|169\.254(?:\.\d+){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}|\[.*\])$/;
    // Names a public resolver does not know: they lead into the reader's own network.
    const PRIVATE_NAME = /\.(?:localhost|local|lan|home|home\.arpa|internal|intranet|corp|private|localdomain)$|(?:^|\.)fritz\.box$/;

    // Only absolute web addresses of other, public hosts. The frame shares AuraGo's origin, so an image
    // on AuraGo's own host (any port: cookies ignore ports) would be requested with the user's session.
    function remoteURL(value) {
        const raw = String(value || '').trim();
        if (!/^(?:https?:)?\/\//i.test(raw)) return '';
        try {
            const url = new URL(raw.startsWith('//') ? 'https:' + raw : raw);
            const host = url.hostname.replace(/\.+$/, '');
            const own = String(window.location.hostname || '').replace(/\.+$/, '');
            if (!host || host === own || LOCAL_HOST.test(host) || PRIVATE_NAME.test(host) || (!host.includes('.') && !host.startsWith('[')) || url.username || url.password) return '';
            url.protocol = 'https:';               // the page policy blocks http images anyway
            return url.href;
        } catch (_) { return ''; }
    }

    function cleanCSS(text, allowRemote) {
        const kept = [];
        return String(text || '')
            .split(MARK).join('')
            // No escapes, so url( cannot be hidden. No "<", so a style sheet cannot close itself.
            .replace(/[\\<]/g, '')
            // No comments, so no name can be written around one.
            .replace(/\/\*[\s\S]*?(?:\*\/|$)/g, '')
            // Renaming every other at-rule (@import above all) cannot be undone by nesting it.
            .replace(/@(?!(?:media|supports|keyframes|-webkit-keyframes)\b)/gi, '@x-')
            // Every other function that takes a picture or an address as a string. Only url() is checked below.
            .replace(/(?<![a-z0-9_])(?:-[a-z]+-)?(?:image-set|image|cross-fade|element|filter|src)\s*\(/gi, 'none(')
            .replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/gi, (whole, a, b, c) => {
                const url = allowRemote ? remoteURL(a ?? b ?? c ?? '') : '';
                if (!url) return 'none';
                kept.push(`url("${url.replace(/["\\]/g, encodeURIComponent)}")`);
                return MARK + (kept.length - 1) + MARK;
            })
            // Whatever is left is unterminated or malformed; CSS would still close and load it.
            .replace(/url\(/gi, 'none(')
            .replace(new RegExp(MARK + '(\\d+)' + MARK, 'g'), (whole, index) => kept[Number(index)]);
    }

    function textBefore(content, node) {
        const range = document.createRange();
        range.setStart(content, 0);
        range.setEndBefore(node);
        const before = range.cloneContents();
        before.querySelectorAll('style').forEach(style => style.remove());
        return before.textContent.trim();
    }

    function foldQuotes(content, label) {
        const quotes = [...content.querySelectorAll('blockquote, .gmail_quote')]
            .filter(quote => !quote.parentElement?.closest('blockquote, .gmail_quote'));   // only the outermost
        for (const quote of quotes) {
            if (/^-{3,}\s*(?:forwarded|weitergeleitete)/i.test(quote.textContent.trim())) continue;
            if (!textBefore(content, quote)) continue;          // the mail consists only of the quote
            // The mail's inert document: moving a quote into a live element would start its pictures.
            const inert = content.ownerDocument;
            const details = inert.createElement('details');
            const summary = inert.createElement('summary');
            const name = inert.createElement('span');
            name.textContent = label || 'Quoted message';
            summary.append(name);
            quote.replaceWith(details);
            details.append(summary, quote);
        }
    }

    // Takes a mail without its own design to the colours and font of the desktop.
    function dropColours(content) {
        content.querySelectorAll('style').forEach(node => node.remove());
        content.querySelectorAll('[color], [bgcolor], [face]').forEach(node => ['color', 'bgcolor', 'face'].forEach(name => node.removeAttribute(name)));
        content.querySelectorAll('[style]').forEach(node => {
            for (const name of ['color', 'background', 'background-color', 'background-image', 'font-family']) node.style.removeProperty(name);
            if (!node.getAttribute('style')) node.removeAttribute('style');
        });
    }

    // options: allowRemote, images (Map content id -> blob URL), quotedLabel, foldQuotes (default true), surface.
    function cleanMailBody(html, options) {
        const set = options || {};
        if (!window.DOMPurify) return '<pre>' + window.MailerViews.esc(html) + '</pre>';
        // Head styles only survive when the document wrapper is gone first.
        const source = document.createElement('template');
        source.innerHTML = String(html || '');
        const output = document.createElement('template');
        output.innerHTML = window.DOMPurify.sanitize(source.innerHTML, {
            FORBID_TAGS, FORBID_ATTR: ['srcset', 'action', 'formaction', 'xlink:href', 'ping'],
            ALLOW_DATA_ATTR: false, FORCE_BODY: true, SANITIZE_DOM: true,
            ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|cid):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i
        });
        const content = output.content;
        for (const image of content.querySelectorAll('img')) {
            const src = (image.getAttribute('src') || '').trim();
            image.removeAttribute('src');
            if (/^cid:/i.test(src)) {
                const id = normalizeContentID(src), url = set.images?.get(id);
                if (url) image.setAttribute('src', url);
                image.setAttribute('data-mail-cid', id);
            } else if (set.allowRemote && remoteURL(src)) image.setAttribute('src', remoteURL(src));
        }
        for (const node of content.querySelectorAll('[background]')) {
            const url = set.allowRemote ? remoteURL(node.getAttribute('background')) : '';
            if (url) node.setAttribute('background', url); else node.removeAttribute('background');
        }
        content.querySelectorAll('[style]').forEach(node => node.setAttribute('style', cleanCSS(node.getAttribute('style'), set.allowRemote)));
        content.querySelectorAll('style').forEach(node => { node.textContent = cleanCSS(node.textContent, set.allowRemote); });
        if (set.surface === 'theme') dropColours(content);
        if (set.foldQuotes !== false) foldQuotes(content, set.quotedLabel);
        for (const link of content.querySelectorAll('a, area')) {
            const href = (link.getAttribute('href') || '').trim();
            link.removeAttribute('target');
            if (/^#./.test(href)) { link.setAttribute('data-mail-anchor', href.slice(1)); link.removeAttribute('href'); continue; }
            // A relative link would open AuraGo.
            if (!/^(?:https?:\/\/|mailto:|tel:)/i.test(href)) { link.removeAttribute('href'); continue; }
            link.setAttribute('target', '_blank');
            link.setAttribute('rel', 'noopener noreferrer');
            link.setAttribute('referrerpolicy', 'no-referrer');
        }
        return output.innerHTML;
    }

    function mailDocument({ body, css, allowRemote, view }) {
        const images = allowRemote ? 'blob: https:' : 'blob:';
        // The frame has allow-same-origin so that it can be measured; a script in it would be AuraGo's own.
        // Sandbox (no allow-scripts) and this policy each forbid that on their own.
        return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; object-src 'none'; frame-src 'none'; img-src ${images}; style-src 'unsafe-inline'; font-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none';"><meta name="referrer" content="no-referrer"><meta http-equiv="x-dns-prefetch-control" content="off"><style>${css}</style></head><body><div class="aura-mail" data-view="${Number(view) || 0}">${body}</div></body></html>`;
    }

    const PAPER_CSS = 'html{color-scheme:light;background:#fff}body{margin:0;font:15px/1.6 system-ui,sans-serif;color:#252a33;overflow-wrap:anywhere}.aura-mail{padding:20px 22px}img{max-width:100%;height:auto}table{max-width:100%;border-collapse:collapse}pre{white-space:pre-wrap}blockquote{margin-left:0;padding-left:14px;border-left:3px solid #c2cbd6;color:#566274}details{margin:8px 0}summary{cursor:pointer;color:#566274;font-size:13px;font-weight:600}';

    function safeMailHTML(html, allowRemote, inlineImages, quotedLabel, collapseQuotes) {
        return mailDocument({ body: cleanMailBody(html, { allowRemote, images: inlineImages, quotedLabel, foldQuotes: collapseQuotes }), css: PAPER_CSS, allowRemote });
    }

    // True only when "load images" would really load something.
    function hasRemoteImages(html) {
        const source = document.createElement('template');
        source.innerHTML = String(html || '');
        const content = source.content;
        if ([...content.querySelectorAll('img[src]')].some(node => remoteURL(node.getAttribute('src')))) return true;
        if ([...content.querySelectorAll('[background]')].some(node => remoteURL(node.getAttribute('background')))) return true;
        const sheets = [...content.querySelectorAll('style')].map(node => node.textContent.replace(/@font-face\s*\{[^}]*\}|@import[^;]*;/gi, ''))
            .concat([...content.querySelectorAll('[style]')].map(node => node.getAttribute('style')));
        return sheets.some(css => [...css.matchAll(/url\(\s*["']?([^"')\s]+)/gi)].some(match => remoteURL(match[1])));
    }

    const NAMED = { black: [0, 0, 0], windowtext: [0, 0, 0], inherit: [0, 0, 0], initial: [0, 0, 0], unset: [0, 0, 0], currentcolor: [0, 0, 0], gray: [128, 128, 128], grey: [128, 128, 128], dimgray: [105, 105, 105], white: [255, 255, 255], window: [255, 255, 255] };

    function rgb(value) {
        const text = String(value || '').trim().toLowerCase();
        if (Object.prototype.hasOwnProperty.call(NAMED, text)) return NAMED[text];
        const hex = text.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/);
        if (hex) return (hex[1].length === 3 ? [...hex[1]].map(ch => ch + ch) : hex[1].match(/../g)).map(part => parseInt(part, 16));
        const parts = text.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
        return parts ? parts.slice(1, 4).map(Number) : null;
    }

    // Black, the greys of signatures and quote headers, and the reply blue Outlook sets by itself.
    function isInk(value) {
        if (!value) return true;
        const c = rgb(value);
        if (!c) return false;
        return (Math.max(...c) <= 160 && Math.max(...c) - Math.min(...c) <= 24) || c.join() === '31,73,125';
    }

    function isClear(value) {
        const text = String(value || '').trim().toLowerCase();
        const c = rgb(text);
        return !text || ['transparent', 'none', 'initial', 'inherit'].includes(text) || (!!c && Math.min(...c) >= 250);
    }

    // 'theme': the mail has only default colours. 'paper': it has a design and stays on white.
    function mailSurface(html) {
        const raw = String(html || ''), body = raw.match(/<body\b[^>]*>/i)?.[0] || '';
        const source = document.createElement('template');
        source.innerHTML = raw;
        const all = selector => [...source.content.querySelectorAll(selector)];
        if (/\bbackground\s*=|background(?:-image)?\s*:[^;"']*(?:url\(|gradient)/i.test(body)) return 'paper';
        if (/\bbgcolor\s*=|background/i.test(body) && !isClear(body.match(/bgcolor\s*=\s*["']?([^"'\s>]+)/i)?.[1] || body.match(/background(?:-color)?\s*:\s*([^;"']+)/i)?.[1])) return 'paper';
        if (all('table table, center, [background]').length) return 'paper';
        if (all('[bgcolor]').some(node => !isClear(node.getAttribute('bgcolor')))) return 'paper';
        if (all('[color]').some(node => !node.closest('a') && !isInk(node.getAttribute('color')))) return 'paper';
        if (all('[style]').some(node => !isClear(node.style.backgroundColor) || /url\(|gradient/i.test(node.style.backgroundImage) || (!node.closest('a') && !isInk(node.style.color)))) return 'paper';
        // Word and Outlook add a style sheet to every plain mail; it is not a design.
        return all('style').some(node => !/MsoNormal|WordSection/.test(node.textContent) && /(?:^|[^-])color\s*:|background/i.test(node.textContent)) ? 'paper' : 'theme';
    }

    const extracted = new WeakMap();
    function messageText(message) {
        if (message.text) return String(message.text);
        if (!message.html) return '';
        const cached = extracted.get(message);
        if (cached?.html === message.html) return cached.text;
        const safe = window.DOMPurify ? window.DOMPurify.sanitize(String(message.html), { FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math'] }) : String(message.html).replace(/<[^>]*>/g, ' ');
        const doc = new DOMParser().parseFromString(safe, 'text/html');
        const text = String(doc.body.textContent || '').replace(/\s+/g, ' ').trim();
        extracted.set(message, { html: message.html, text });
        return text;
    }

    function linkify(line) {
        const esc = window.MailerViews.esc;
        const pattern = /\b(?:https?:\/\/|www\.)[^\s<>"']+|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu;
        let out = '', from = 0;
        for (const match of line.matchAll(pattern)) {
            let hit = match[0];
            // Punctuation that ends a sentence, and a bracket that closes the sentence's own, stay outside.
            while (/[.,;:!?»“”]$/.test(hit) || (/[)\]}]$/.test(hit) && !balanced(hit))) hit = hit.slice(0, -1);
            const href = /^https?:/i.test(hit) ? hit : /^www\./i.test(hit) ? 'https://' + hit : 'mailto:' + hit;
            out += esc(line.slice(from, match.index)) + `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${esc(hit)}</a>`;
            from = match.index + hit.length;
        }
        return out + esc(line.slice(from));
    }

    function balanced(text) {
        const close = text.slice(-1), open = { ')': '(', ']': '[', '}': '{' }[close];
        return text.split(open).length === text.split(close).length;
    }

    // Markup for a plain text mail; the container has to keep line breaks (white-space: pre-wrap).
    function plainBody(text, options) {
        const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
        const blocks = [];
        for (const line of lines) {
            const quoted = /^\s{0,3}>/.test(line);
            const last = blocks[blocks.length - 1];
            if (last && last.quoted === quoted) last.lines.push(line);
            else blocks.push({ quoted, lines: [line] });
        }
        const onlyQuote = !blocks.some(block => !block.quoted && block.lines.join('').trim());
        const label = window.MailerViews.esc(options?.quotedLabel || 'Quoted message');
        return blocks.map(block => {
            if (!block.quoted) return block.lines.map(linkify).join('\n');
            const inner = `<blockquote>${block.lines.map(line => linkify(line.replace(/^\s{0,3}(?:> ?)+/, ''))).join('\n')}</blockquote>`;
            return onlyQuote ? inner : `<details><summary><span>${label}</span></summary>${inner}</details>`;
        }).join('\n');
    }

    // Phrases that can only mean a one-time code.
    const CODE_PHRASES = /(?:verification|security|one[- ]?time|log[- ]?in|sign[- ]?in|confirmation|authentication|authori[sz]ation|2fa)\s+(?:code|pin|password)|\botp\b|\btan\b|(?:best(?:ä|ae)tigungs|sicherheits|einmal|anmelde|verifizierungs|freischalt|zugangs)[- ]?(?:code|kennwort|passwort|pin)|code de (?:v(?:é|e)rification|s(?:é|e)curit(?:é|e)|connexion|confirmation)|c(?:ó|o)digo de (?:verificaci(?:ó|o)n|seguridad|acceso|confirmaci(?:ó|o)n|verificaç(?:ã|a)o|segurança|acesso)|codice (?:di (?:verifica|sicurezza|accesso|conferma)|otp)|(?:verificatie|beveiligings|bevestigings|inlog)code|kod (?:weryfikacyjny|zabezpieczaj(?:ą|a)cy|logowania|potwierdzaj(?:ą|a)cy)|(?:ov(?:ě|e)(?:ř|r)ovac(?:í|i)|bezpe(?:č|c)nostn(?:í|i)|potvrzovac(?:í|i)) k(?:ó|o)d|(?:bekr(?:æ|ae)ftelses|bekreftelses|verifikations|verifiserings|sikkerheds|sikkerhets|engangs)[- ]?kode|(?:verifierings|bekräftelse|säkerhets|engångs|inloggnings)kod|κωδικ(?:ός|ό) (?:επαλήθευσης|ασφαλείας|επιβεβαίωσης)|सत्यापन कोड|確認コード|認証コード|ワンタイム(?:コード|パスワード)|验证码|校验码|动态码/giu;
    // Words that name a code only when the mail is about signing in or confirming something.
    const CODE_WORDS = /(?<![\p{L}-])(?:code|pin|kod|kód|koden|koodi|kode|koden|koda|c(?:ó|o)digo|codice|κωδικ(?:ός|ό|ου)|कोड)(?![\p{L}])|コード|代码/giu;
    const CODE_CONTEXT = /verif|sign(?:ing)?[- ]?in|log(?:ging)?[- ]?in|anmeld|einloggen|best(?:ä|ae)tig|confirm|expires?\b|\bvalid\b|\benter (?:the|this|your)\b|\bwe(?:'ve| have)? sent\b|\byour (?:code|pin)\b|\b(?:dein|ihr) (?:code|pin)\b|g(?:ü|ue)ltig|l(?:ä|ae)uft .{0,20}ab|minut|security|sicherheit|authenti|do not share|never share|nicht weiter|connexion|valable|caduca|sesi(?:ó|o)n|accesso|scade|inloggen|geldig|zalogowa|logowani|wa(?:ż|z)n[yae]|p(?:ř|r)ihl(?:á|a)|platn(?:ý|y|os)|log ind|logga in|logg inn|gyldig|giltig|σύνδε|λήγει|लॉग|ログイン|有効|登录|有效/iu;
    // A qualifier in front of "code" that makes it something else.
    const OTHER_CODE = /(?:post(?:al)?|zip|area|country|dial|error|status|exit|promo(?:tion)?(?:al)?|coupon|discount|voucher|gift|qr|bar|source|product|item|invoice|receipt|contract|member|dress|room|tracking|order|booking|reference|referral|customer|sort|swift|hs|rabatt|gutschein|aktions|vorteils|fehler|bestell|rechnungs|kunden|artikel|buchungs|sendungs|r(?:é|e)duction|promotionnel|descuento|sconto|korting|rabat|slev|rabattkod)[- ]?$/iu;
    const OTHER_AFTER = /^[- ]?(?:postal|promo(?:cional|zionale)?|promotionnel|de (?:r(?:é|e)duction|descuento|sconto|postal|barras|pedido|erreur|error)|sconto|rabatowy|pocztowy)\b/iu;
    // A label that stands right before the number: then it is that, not the code.
    const OTHER_LEAD = /(?<!\p{L})(?:invoice|order|rechnung\p{L}*|bestell\p{L}*|kunden\p{L}*|ticket|booking|buchung\p{L}*|tracking|sendung\p{L}*|facture|commande|factura|pedido|fattura|ordine|telefon\p{L}*|tel\.|call|hotline|fax|\p{L}*nummer|number|nr\.?|no\.|#)(?:\s+(?:is|ist|lautet))?\s*[:#]?\s*$/iu;
    const CODE_NUMBER = /(?<![\d.,€$£#/+_A-Za-z]|\d[ :-])(\d{3}[ -]\d{3}|\d{4}[ -]\d{4}|\d{4,8})(?![\d_A-Za-z]|[.,:/-]\d| \d|\s?(?:[€$£%]|(?:EUR|USD|CHF|GBP|Euro)\b))/g;

    function codeFrom(line, start, end) {
        const before = line.slice(0, start);
        if (OTHER_CODE.test(before) || OTHER_AFTER.test(line.slice(end))) return null;
        const hits = [...line.matchAll(CODE_NUMBER)]
            .filter(hit => hit.index >= start - 60 && hit.index <= end + 60)
            // The number after the word wins over one in front of it ("482913 is your code").
            .sort((a, b) => (a.index < start) - (b.index < start) || Math.abs(a.index - end) - Math.abs(b.index - end));
        for (const hit of hits) {
            const code = hit[1].replace(/\D/g, '');
            if (/^(?:19|20)\d\d$/.test(code)) continue;
            if (/(?:[€$£]|EUR|USD|CHF|GBP)\s*$/i.test(line.slice(0, hit.index))) continue;
            if (OTHER_LEAD.test(line.slice(0, hit.index))) continue;
            return { code, shown: code.length === 6 ? code.slice(0, 3) + ' ' + code.slice(3) : code };
        }
        return null;
    }

    // A code counts only next to a word that names it, and never when it looks like a year, a price,
    // a phone, order or invoice number. Returns {code, shown} or null.
    function oneTimeCode(text) {
        const lines = String(text || '').slice(0, 6000).split(/\n+/).map(line => line.trim()).filter(line => line && !line.startsWith('>'));
        const related = CODE_CONTEXT.test(lines.join('\n'));
        for (const [pattern, allowed] of [[CODE_PHRASES, true], [CODE_WORDS, related]]) {
            if (!allowed) continue;
            for (let index = 0; index < lines.length; index++) {
                for (const word of lines[index].matchAll(pattern)) {
                    let found = codeFrom(lines[index], word.index, word.index + word[0].length);
                    // The code often stands alone on the line below the sentence that announces it.
                    const next = lines[index + 1] || '';
                    if (!found && /^\d[\d -]{2,7}\d$/.test(next) && !OTHER_CODE.test(lines[index].slice(0, word.index))) found = codeFrom(next, 0, 0);
                    if (found) return found;
                }
            }
        }
        return null;
    }

    window.MailerContent = { cleanMailBody, cleanCSS, remoteURL, mailDocument, safeMailHTML, mailSurface, hasRemoteImages, normalizeContentID, messageText, plainBody, oneTimeCode };
})();

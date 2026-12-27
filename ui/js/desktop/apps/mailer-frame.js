// Mail frame: shows cleaned mail HTML in a sandboxed frame that is exactly as tall as its content.
// The app listens inside the frame; nothing inside it can run.
(function () {
    'use strict';

    // allow-scripts must never be added here. Together with allow-same-origin it would remove the sandbox.
    const SANDBOX = 'allow-same-origin allow-popups allow-popups-to-escape-sandbox';
    const MAX_HEIGHT = 60000;
    const LATE_CHECKS = [0, 100, 400, 1200, 3000, 8000];   // WebKit may not report events from a frame without scripts
    const VIEWPORT_UNIT = /(\d*\.?\d+)(?:d|s|l)?v(?:h|min|max|b)\b/gi;
    const ASSUMED_VIEWPORT = 600;

    function isLight(colour) {
        const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
        pen.fillStyle = colour;
        pen.fillRect(0, 0, 1, 1);
        const [r, g, b] = pen.getImageData(0, 0, 1, 1).data;
        return r * 0.299 + g * 0.587 + b * 0.114 > 140;
    }

    // Reads the resolved colours of .vd-mailer-frame-probe, so no theme name is needed.
    function readTokens(host) {
        const probe = document.createElement('span');
        probe.className = 'vd-mailer-frame-probe';
        host.append(probe);
        const style = getComputedStyle(probe);
        const tokens = { text: style.color, line: style.borderTopColor, accent: style.outlineColor, muted: style.columnRuleColor, soft: style.backgroundColor, font: style.fontFamily.replace(/[<>{};]/g, '') };
        probe.remove();
        tokens.scheme = isLight(tokens.text) ? 'dark' : 'light';
        return tokens;
    }

    // The mail's own style sheets come later in the document, so whatever the height and the card
    // padding depend on is marked important.
    function frameCSS(surface, tokens) {
        const paper = surface === 'paper';
        const c = paper ? { text: '#1d2733', line: '#c8cdd5', accent: '#0b57d0', muted: '#566274', soft: '#eef1f5', font: 'Arial,sans-serif' } : tokens;
        const padding = paper ? '26px 28px 24px' : '1px 0';
        return `html{color-scheme:${paper ? 'light' : tokens.scheme};background:${paper ? '#fff' : 'transparent'};overflow:hidden!important}`
            + 'html,body{margin:0!important;padding:0!important;width:auto!important;height:auto!important;min-height:0!important;max-height:none!important}'
            + `body{font:14.5px/1.62 ${c.font};color:${c.text}}`
            // Marked text: a pale blue with dark ink on the white paper, a tint of the accent otherwise.
            + (paper ? '::selection{background:#b9d4ff;color:#10161d}' : `::selection{background:color-mix(in srgb,${c.accent} 35%,transparent);color:${c.text}}`)
            + '.aura-mail{display:flow-root!important;margin:0!important;height:auto!important;min-height:0!important;max-height:none!important;overflow-x:auto!important;overflow-y:hidden!important;'
            + `overflow-wrap:${paper ? 'break-word' : 'anywhere'};padding:${padding}!important}`
            + (paper ? '@media (max-width:460px){.aura-mail{padding:18px 16px!important}}' : '')
            + 'img{max-width:100%;height:auto}pre{white-space:pre-wrap}img[data-mail-cid]:not([src]){visibility:hidden}'
            + `.aura-noimg{display:inline-flex;box-sizing:border-box;max-width:100%;min-height:2em;padding:2px 10px;align-items:center;justify-content:center;overflow:hidden;vertical-align:middle;border:1px dashed ${c.line};border-radius:6px;background:${c.soft};color:${c.muted};font:12.5px/1.35 ${c.font};letter-spacing:normal;text-align:center}`
            + `.aura-mail{scrollbar-width:thin;scrollbar-color:${c.muted} ${c.soft}}.aura-mail:focus-visible{outline:2px solid ${c.accent};outline-offset:-2px}`
            + `a{color:${c.accent}}a:not([href]):not([data-mail-anchor]){color:inherit;text-decoration:none}[data-mail-anchor]{color:${c.accent};text-decoration:underline;cursor:pointer}`
            + `table[border]:not([border="0"]) td,table[border]:not([border="0"]) th{border:1px solid ${c.line};padding:5px 8px}table[border]{border-collapse:collapse}`
            + `blockquote,.gmail_quote{margin:0 0 0 1px;padding-left:14px;border-left:2px solid ${c.line};color:${c.muted}}.gmail_quote blockquote:first-of-type{border:0;padding:0}`
            + 'details{margin:10px 0}summary{position:relative;display:inline-grid;place-items:center;width:34px;height:18px;list-style:none;cursor:pointer;border-radius:999px;'
            + `background:${c.soft};color:${c.muted}}summary::-webkit-details-marker{display:none}summary::after{content:"";position:absolute;inset:-6px -4px}`
            + 'summary::before{content:"";width:16px;height:3px;background:radial-gradient(circle 1.5px at 1.5px 1.5px,currentColor 98%,transparent) 0 0/6.5px 3px repeat-x}'
            + 'summary span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}'
            + `summary:focus-visible,a:focus-visible{outline:2px solid ${c.accent};outline-offset:2px}details[open]>summary{margin-bottom:8px}`;
    }

    // A mail sized by the viewport would grow with the frame. It gets a viewport of fixed height instead.
    function fixViewportUnits(root) {
        const fixed = text => text.replace(VIEWPORT_UNIT, (whole, number) => (Number(number) * ASSUMED_VIEWPORT / 100) + 'px');
        for (const node of root.querySelectorAll('style')) {
            const next = fixed(node.textContent);
            if (next !== node.textContent) node.textContent = next;
        }
        for (const node of root.querySelectorAll('[style]')) {
            const value = node.getAttribute('style'), next = fixed(value);
            if (next !== value) node.setAttribute('style', next);
        }
    }

    // A newsletter built with fixed pixel widths would be cut off in a narrow pane. Only widths are
    // touched, and only when the mail really overflows; a data table without them keeps scrolling.
    const PIXELS = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/i;
    function fitWidth(root) {
        if (root.scrollWidth <= root.clientWidth + 1) return;
        const wide = value => { const found = PIXELS.exec(value || ''); return found && Number(found[1]) > 120 ? Number(found[1]) : 0; };
        const set = (node, name, value) => node.style.setProperty(name, value, 'important');
        for (const node of root.querySelectorAll('table, td, th, div, img')) {
            if (wide(node.style.minWidth)) set(node, 'min-width', '0');
            const width = wide(node.style.width || node.getAttribute('width'));
            if (!width) continue;
            if (node.tagName === 'IMG') { set(node, 'max-width', '100%'); set(node, 'height', 'auto'); }
            else if (node.tagName === 'TD' || node.tagName === 'TH') set(node, 'width', 'auto');
            else { set(node, 'width', '100%'); set(node, 'max-width', width + 'px'); }
        }
    }

    // A picture without an address (held back, or one the sanitizer refused) would show the browser's
    // broken sign. It becomes a quiet box of its size with its text; tracker dots disappear. Loading
    // pictures writes the document anew, so the real ones come back by themselves. Only text and
    // lengths of the already cleaned element are reused.
    const LENGTH = /^\s*(\d+(?:\.\d+)?)(px|%)?\s*$/i;
    function boxImages(root) {
        for (const image of root.querySelectorAll('img[data-mail-cid]:not([src])')) {
            const width = LENGTH.exec(image.getAttribute('width') || ''), height = LENGTH.exec(image.getAttribute('height') || '');
            if (!width || !height || width[2] === '%' || height[2] === '%' || !Number(width[1]) || !Number(height[1])) continue;
            image.style.display = 'inline-block';
            image.style.aspectRatio = width[1] + ' / ' + height[1];
            image.style.overflow = 'hidden';                 // sits on the baseline like the loaded picture
            image.style.width = width[1] + 'px';
        }
        for (const image of root.querySelectorAll('img:not([src]):not([data-mail-cid])')) {
            const size = name => LENGTH.exec(image.style[name] || image.getAttribute(name) || '');
            const width = size('width'), height = size('height');
            const dot = found => found && found[2] !== '%' && Number(found[1]) <= 3;
            const text = (image.getAttribute('alt') || '').trim();
            if (dot(width) || dot(height) || (!text && !width && !height) || image.style.display === 'none') { image.style.setProperty('display', 'none', 'important'); image.removeAttribute('alt'); continue; }
            const box = image.ownerDocument.createElement('span');
            box.className = 'aura-noimg';
            box.textContent = text;
            if (width) box.style.width = width[1] + (width[2] || 'px');
            if (height && height[2] !== '%') box.style.height = height[1] + 'px';
            image.replaceWith(box);
        }
    }

    // options: id, html, title, surface, quotedLabel, allowRemote, images, onLink(url), onMail(url), onKey(event), onPress().
    function mount(host, options) {
        const set = Object.assign({ allowRemote: false, images: null }, options);
        if (!set.surface) set.surface = window.MailerContent.mailSurface(set.html);
        const frame = document.createElement('iframe');
        frame.setAttribute('sandbox', SANDBOX);
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.className = 'vd-mailer-frame';
        frame.title = set.title || '';
        frame.dataset.emailFrame = String(set.id);
        frame.dataset.surface = set.surface;
        let version = 0, observer = null, timers = [], height = 0, growth = 0, repeats = 0, changedAt = 0, flips = 0, frozen = false, css = '', disposed = false;

        const inner = () => { try { return frame.contentDocument; } catch (_) { return null; } };
        const rootOf = doc => doc?.querySelector(`.aura-mail[data-view="${version}"]`) || null;

        function style() {
            const tokens = readTokens(host);
            frame.style.colorScheme = set.surface === 'paper' ? 'light' : tokens.scheme;   // must equal the inner scheme, else the canvas turns white
            return frameCSS(set.surface, tokens);
        }

        function detach() { observer?.disconnect(); observer = null; timers.forEach(clearTimeout); timers = []; }

        const contentHeight = root => Math.min(MAX_HEIGHT, Math.max(20, Math.ceil(root.getBoundingClientRect().height)));

        function freeze() {
            frozen = true;
            inner().documentElement.style.setProperty('overflow-y', 'auto', 'important');
        }

        function measure() {
            const root = rootOf(inner());
            if (disposed || frozen || !root || !frame.clientWidth) return;      // a folded card keeps its last height
            boxImages(root);
            fitWidth(root);
            const next = contentHeight(root);
            const delta = next - height;
            sides();
            if (!delta) return;
            const at = performance.now();
            const quick = at - changedAt < 250;
            repeats = quick && delta > 0 && delta === growth ? repeats + 1 : 0;
            flips = quick && delta * growth < 0 ? flips + 1 : 0;
            growth = delta; changedAt = at; height = next;
            frame.style.height = next + 'px';
            // A media query on the frame height can switch the content back and forth for ever.
            if (next === MAX_HEIGHT || flips >= 6) { freeze(); return; }
            if (repeats < 4) return;
            // Equal steps can be images arriving one by one, or content that follows the frame height.
            // Only the second kind changes when the frame alone gets taller.
            repeats = 0;
            frame.style.height = (next + 100) + 'px';
            const follows = contentHeight(root) !== next;
            frame.style.height = next + 'px';
            if (follows) freeze();
        }

        // A table wider than the card scrolls: the side with more fades, and the keyboard can reach it.
        function sides() {
            const root = rootOf(inner());
            if (disposed || !root || !frame.clientWidth) return;
            const spare = root.scrollWidth - root.clientWidth;
            const wide = spare > 1;
            frame.classList.toggle('is-more-left', wide && root.scrollLeft > 1);
            frame.classList.toggle('is-more-right', wide && root.scrollLeft < spare - 1);
            if (wide) root.tabIndex = 0; else root.removeAttribute('tabindex');
        }

        function showLink(event) {
            const link = event.target.closest?.('a[href]');
            set.onLink?.(link ? link.href : '');
        }

        const hideLink = () => set.onLink?.('');

        // The page around the frame scrolls, not the frame. scrollIntoView would also move the
        // clipped containers of the desktop, so only the nearest real scroller is moved.
        function reveal(target) {
            let box = host;
            while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
            if (frozen) inner().documentElement.scrollTop += target.getBoundingClientRect().top;
            else if (box) box.scrollTop += frame.getBoundingClientRect().top + target.getBoundingClientRect().top - box.getBoundingClientRect().top;
        }

        function press(event) {
            const link = event.target.closest?.('a');
            if (!link) return;
            const anchor = link.getAttribute('data-mail-anchor');
            if (anchor) {
                event.preventDefault();
                const target = inner().getElementById(anchor) || inner().getElementsByName(anchor)[0];
                if (target) reveal(target);
            } else if (link.protocol === 'mailto:' && set.onMail) { event.preventDefault(); set.onMail(link.href); }
        }

        function attach() {
            const doc = inner(), root = rootOf(doc);
            if (disposed || !root) return;
            detach();
            fixViewportUnits(root);
            observer = new ResizeObserver(measure);
            observer.observe(root);
            root.addEventListener('scroll', sides, { passive: true });
            const loaded = image => {
                if (image?.naturalWidth && image.dataset.mailCid && image.src === set.images?.get(image.dataset.mailCid)) {
                    set.onInline?.(image.dataset.mailCid);
                }
            };
            doc.addEventListener('load', event => { loaded(event.target); measure(); }, true);
            root.querySelectorAll('img[data-mail-cid]').forEach(loaded);
            doc.addEventListener('error', measure, true);
            doc.addEventListener('toggle', measure, true);     // folded quotes
            doc.addEventListener('click', press);
            doc.addEventListener('pointerdown', () => set.onPress?.());
            doc.addEventListener('pointerover', showLink);
            doc.addEventListener('focusin', showLink);
            doc.addEventListener('focusout', hideLink);
            doc.documentElement.addEventListener('pointerleave', hideLink);
            doc.addEventListener('keydown', event => set.onKey?.(event));
            measure();
            timers = LATE_CHECKS.map(ms => setTimeout(measure, ms));
        }

        function write() {
            const mine = ++version, started = performance.now();
            detach();
            frozen = false; repeats = 0; flips = 0; css = style();
            const body = window.MailerContent.cleanMailBody(set.html, { allowRemote: set.allowRemote, images: set.images, quotedLabel: set.quotedLabel, surface: set.surface });
            frame.srcdoc = window.MailerContent.mailDocument({ body, css, allowRemote: set.allowRemote, view: mine });
            // The load event waits for slow images, so the height is set as soon as the text is there.
            const wait = () => {
                if (disposed || mine !== version || observer) return;
                if (rootOf(inner())) attach();
                else if (performance.now() - started < 8000) setTimeout(wait, 16);
            };
            wait();
        }

        frame.addEventListener('load', () => {
            const root = rootOf(inner());
            if (observer && root) { fixViewportUnits(root); measure(); }      // the rest of a long mail is parsed now
            else attach();
        });
        host.append(frame);
        write();
        return {
            frame, measure,
            setImages(images) {                    // inline images arrive later: no reload, no flash
                set.images = images;
                const root = rootOf(inner());
                if (!root) { write(); return; }
                for (const image of root.querySelectorAll('img[data-mail-cid]')) {
                    const url = images.get(image.getAttribute('data-mail-cid'));
                    if (url && image.getAttribute('src') !== url) image.src = url;
                }
            },
            allowRemote() { if (!set.allowRemote) { set.allowRemote = true; write(); } },   // a loaded policy cannot be loosened
            restyle() {
                const next = style();
                if (next === css) return;
                css = next;
                const node = inner()?.head?.querySelector('style');
                if (node) node.textContent = next;
                measure();
            },
            dispose() { disposed = true; detach(); hideLink(); frame.remove(); }
        };
    }

    // The desktop announces a theme change only through attributes on html and body.
    function watchTheme(run) {
        let frameId = 0, timer = 0;
        const observer = new MutationObserver(() => {
            cancelAnimationFrame(frameId); clearTimeout(timer);
            frameId = requestAnimationFrame(run);
            timer = setTimeout(run, 400);          // a theme style sheet may arrive after the attribute
        });
        for (const node of [document.documentElement, document.body]) observer.observe(node, {
            attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-theme-mode', 'data-shell', 'data-scheme', 'data-polish', 'data-animations']
        });
        return () => { observer.disconnect(); cancelAnimationFrame(frameId); clearTimeout(timer); };
    }

    window.MailerFrame = { SANDBOX, mount, watchTheme };
})();

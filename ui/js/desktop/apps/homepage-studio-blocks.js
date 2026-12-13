/* The canvas and exported document share one renderer. Only the editor gets
   selection handles, empty drop targets and editable fields. */
(function () {
    'use strict';

    const groups = {
        layout: ['nav', 'hero', 'split', 'columns', 'thirds', 'banner', 'footer'],
        text: ['heading', 'text', 'quote', 'list', 'steps', 'button', 'divider', 'space'],
        media: ['image', 'gallery', 'feature', 'price', 'stat', 'faq', 'contact']
    };
    const types = Object.values(groups).flat();
    const fonts = ['system-ui, sans-serif', 'Georgia, serif', 'Verdana, sans-serif', 'monospace'];
    const palettes = [
        ['#faf8f2', '#1d352f', '#b74528'],
        ['#f3f5ff', '#162350', '#3e50c4'],
        ['#1e2130', '#fdf6e3', '#ffb77c'],
        ['#fff8f9', '#432639', '#9d2757'],
        ['#ffffff', '#20242b', '#156252']
    ];
    const imagePattern = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
    const filename = /^[a-z0-9][a-z0-9_-]{0,62}\.html$/;
    const color = /^#[0-9a-f]{6}$/i;
    const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const validLink = href => !href || filename.test(href) || /^#[a-zA-Z][\w-]*$/.test(href) ||
        /^(?:https?:\/\/[^\s\\]+|mailto:[^\s<>]+@[^\s<>]+|tel:\+?[0-9(). -]+)$/.test(href);
    const safeAnchor = value => !value || /^[a-zA-Z][\w-]*$/.test(value);
    const columns = type => type === 'columns' ? 2 : type === 'thirds' ? 3 : 0;
    const keyOf = (path, index) => path ? path + '.' + index : String(index);

    function locate(page, path) {
        const parts = path.split('.').map(Number);
        const list = parts.length === 3 ? page.blocks[parts[0]].cols[parts[1]] : page.blocks;
        const index = parts.at(-1);
        return { list, index, block: list[index] };
    }

    function makeBlock(type, label) {
        const block = { type, pad: 18, align: 'left', radius: 0 };
        const studio = 'Atelier Miro';
        const cta = { label: label('contact'), href: 'mailto:studio@example.org' };
        const photo = { src: '', alt: '' };
        const head = label('sampleTitle');
        const text = label('sampleText');
        const items = ['Paper', 'Terra', 'Maris'];
        const preset = {
            nav: { title: studio, ...cta, links: [], pad: 24 },
            hero: { eyebrow: studio, title: head, text, ...cta, ...photo, pad: 48 },
            split: { title: head, text, ...photo, reverse: true, pad: 30 },
            banner: { title: head, ...cta, accent: true, pad: 36 },
            footer: { text: '© ' + studio, ...cta, pad: 28 },
            heading: { title: head },
            text: { text },
            quote: { text, by: studio, pad: 32 },
            list: { items },
            steps: { items },
            button: cta,
            divider: { pad: 14 },
            space: { pad: 40 },
            image: { ...photo, caption: studio },
            gallery: { ...photo, src2: '', alt2: '', src3: '', alt3: '' },
            feature: { title: items[0], text, ...cta, pad: 30, radius: 14, tint: true },
            price: { title: items[1], value: '38 €', text, ...cta, pad: 30, radius: 14, tint: true },
            stat: { value: '24', text: head, align: 'center', pad: 24 },
            faq: { title: label('sampleQuestion'), text: label('sampleAnswer') },
            contact: { title: label('contact'), text: studio, label: 'studio@example.org', href: cta.href, pad: 36 }
        };
        if (columns(type)) block.cols = Array.from({ length: columns(type) }, () => []);
        return Object.assign(block, preset[type]);
    }

    function newPage(layout, label, lang) {
        const make = key => makeBlock(key, label);
        const page = { title: label('newSite'), description: '', lang: /^[a-z]{2}$/.test(lang) ? lang : 'en',
            paper: palettes[0][0], ink: palettes[0][1], accent: palettes[0][2], font: 0, width: 1120, blocks: [] };
        if (!layout) return page;
        page.title = 'Atelier Miro';
        const row = make('columns');
        row.cols = [[make('feature')], [make('price')]];
        if (layout === 'portfolio') {
            page.font = 1;
            page.blocks = ['nav', 'hero', 'gallery', 'quote', 'contact', 'footer'].map(make);
        } else {
            [page.paper, page.ink, page.accent] = palettes[1];
            page.blocks = [make('nav'), make('split'), row, make('faq'), make('banner'), make('footer')];
        }
        page.blocks[2].anchor = 'about';
        page.blocks[0].links.push({ label: label(layout), href: '#about' });
        page.blocks[0].href = '#contact';
        page.blocks.at(-2).anchor = 'contact';
        return page;
    }

    // Reject malformed imports instead of silently dropping unsupported data.
    function check(page) {
        const fail = () => { throw new Error('invalid'); };
        const string = s => typeof s === 'string' && s.length <= 64000;
        const number = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
        if (!page || !string(page.title) || !string(page.description) || !/^[a-z]{2}$/.test(page.lang) ||
            ![page.paper, page.ink, page.accent].every(c => color.test(c)) || !number(page.font, 0, fonts.length - 1) ||
            !number(page.width, 480, 1600)) fail();
        const anchors = new Set();
        let count = 0;
        function visit(blocks, nested) {
            if (!Array.isArray(blocks)) fail();
            for (const b of blocks) {
                if (++count > 300 || !b || !types.includes(b.type) || !number(b.pad, 0, 160) ||
                    !number(b.radius, 0, 80) || !['left', 'center', 'right'].includes(b.align) ||
                    (b.size != null && !number(b.size, 10, 112)) || (b.bg && !color.test(b.bg)) ||
                    (b.fg && !color.test(b.fg)) || !safeAnchor(b.anchor) || (b.anchor && anchors.has(b.anchor)) ||
                    !validLink(b.href)) fail();
                if (b.anchor) anchors.add(b.anchor);
                if (b.type === 'nav' && (!Array.isArray(b.links) || b.links.length > 8 ||
                    !b.links.every(link => link && string(link.label) && string(link.href) && validLink(link.href)))) fail();
                const schema = makeBlock(b.type, key => key);
                for (const [k, def] of Object.entries(schema)) {
                    if (typeof def === 'string' && (k.startsWith('src') ?
                        typeof b[k] !== 'string' || (b[k] && !imagePattern.test(b[k])) : !string(b[k]))) fail();
                }
                if (schema.items && (!Array.isArray(b.items) || b.items.length > 50 || !b.items.every(string))) fail();
                if (columns(b.type)) {
                    if (nested || !Array.isArray(b.cols) || b.cols.length !== columns(b.type)) fail();
                    b.cols.forEach(list => visit(list, true));
                }
            }
        }
        visit(page.blocks, false);
    }

    const styles = `
*{box-sizing:border-box}
.sheet{container-type:inline-size;display:block;background:var(--paper);color:var(--ink);font:400 17px/1.6 var(--font);overflow-wrap:anywhere;min-height:100%;text-rendering:optimizeLegibility}
.sheet :where(h1,h2,h3,p,blockquote,figure,ul,ol){margin:0}
.sheet :where(h1,h2,h3){font-weight:600;line-height:1.04;letter-spacing:-.043em;text-wrap:balance}
.sheet h1{font-size:clamp(34px,6.4cqw,82px)}
.sheet h2{font-size:clamp(27px,4.2cqw,56px)}
.sheet h3{font-size:clamp(23px,3cqw,34px)}
.sheet :where(a,summary){color:inherit;text-underline-offset:.2em;cursor:pointer}
.sheet a:hover{text-decoration:underline}
.part{position:relative;padding-inline:5cqw;scroll-margin-top:12px}
.inner{max-width:var(--width);margin:auto;padding-block:var(--pad)}
.stack{display:flex;flex-direction:column;align-items:var(--align);gap:18px;min-width:0}
.line{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap}
.nav strong{font-size:1.28em;letter-spacing:-.05em}
.nav a,.footer a{font-size:.92em}
.nav .links{display:flex;flex-wrap:wrap;gap:8px 24px;align-items:center}
.nav .links a{text-decoration:none}
.nav .links a:hover{text-decoration:underline}
.heavy>.inner :is(h1,h2,h3,strong,summary,a){font-weight:800}
.slant>.inner a{font-style:italic}
.footer{font-size:.9em;border-top:1px solid color-mix(in srgb,currentColor 22%,transparent)}
.grid{display:grid;grid-template-columns:repeat(var(--cols,2),minmax(0,1fr));gap:clamp(14px,3.8cqw,52px)}
.hero .grid,.split .grid{align-items:center;column-gap:5cqw}
.hero .grid{grid-template-columns:1.15fr 1fr}
.flip .stack{order:2}
.eyebrow{font:600 12px/1.4 system-ui,sans-serif;letter-spacing:.15em;text-transform:uppercase}
.cta{display:inline-block;text-decoration:none;background:var(--accent);color:var(--button);font:600 15px/1.45 system-ui,sans-serif;border-radius:var(--corner,8px);padding:13px 23px;max-width:100%}
.banner .cta{color:var(--ink);background:var(--paper)}
.sheet p{max-width:70ch;white-space:pre-wrap}
.sized>.inner,.sized>.inner :is(h1,h2,h3,p,strong,blockquote,a,summary){font-size:var(--size)}
.sheet img,.art{display:block;width:100%;border-radius:var(--corner,0);object-fit:cover}
.sheet img{height:auto}
.sheet .gallery img,.gallery .art{height:100%;aspect-ratio:4/5}
.gallery .grid{gap:1.4cqw}
.sheet figcaption{font-size:.85em;padding-top:8px}
.sheet blockquote{font-size:clamp(24px,3.5cqw,48px);line-height:1.23;letter-spacing:-.03em}
.sheet cite{display:block;margin-top:12px;font-size:15px}
.sheet summary{font-size:1.18em;font-weight:600}
.sheet details p{margin-block:14px 0}
.sheet .number{font-size:clamp(36px,6cqw,72px);line-height:1;letter-spacing:-.04em}
.sheet hr{margin:0;border:0;border-top:1px solid currentColor;opacity:.38}
.sheet li{padding-block:3px}
.col{min-width:0;container-type:inline-size}
.col>.part{padding-inline:0}
.col>.part.tone{padding-inline:7cqw}
.tone{background:color-mix(in srgb,var(--ink) 6%,var(--paper))}
.art{position:relative;isolation:isolate;overflow:hidden;aspect-ratio:1.12;background:radial-gradient(circle at 68% 30%,#fff5cd 0 11%,transparent 11.25%),linear-gradient(158deg,#e59c70,#f5d399 60%,#c47c55)}
.art::before,.art::after,.art span{content:"";position:absolute;inset:0;clip-path:polygon(0 60%,28% 22%,66% 76%,100% 34%,100% 100%,0 100%);background:linear-gradient(52deg,#98432d,#cc6538)}
.art span{clip-path:polygon(0 88%,48% 58%,65% 61%,100% 42%,100% 100%,0 100%);background:#486c5c}
.art::after{clip-path:polygon(0 68%,26% 74%,64% 93%,100% 70%,100% 100%,0 100%);background:#163e3a}
.gallery .art{background:radial-gradient(circle at 50% 33%,#f0aa61 0 18%,transparent 18.4%),#f5e1c7}
.gallery .art::before{background:#da7346;clip-path:ellipse(100% 56% at 90% 100%)}
.gallery .art span{background:#a7482f;clip-path:ellipse(85% 50% at 10% 110%)}
.gallery .art::after{background:#542923;clip-path:ellipse(92% 43% at 100% 110%)}
.gallery .v2{background:radial-gradient(circle at 29% 25%,#f6edd1 0 8%,transparent 8.3%),#abc6bc}
.gallery .v2::before{background:#668f87;clip-path:polygon(0 60%,67% 17%,100% 42%,100% 100%,0 100%)}
.gallery .v2 span{background:#3e7167;clip-path:polygon(0 47%,100% 76%,100% 100%,0 100%)}
.gallery .v2::after{background:#183f40;clip-path:polygon(0 88%,100% 42%,100% 100%,0 100%)}
.gallery .v3{background:radial-gradient(circle at 70% 41%,#f7d8a2 0 16%,transparent 16.4%),#876168}
.gallery .v3::before{background:#513b4e;clip-path:polygon(0 30%,62% 60%,100% 48%,100% 100%,0 100%)}
.gallery .v3 span{background:#db9876;clip-path:polygon(0 62%,100% 62%,100% 100%,0 100%)}
.gallery .v3::after{background:#302638;clip-path:polygon(0 65%,40% 72%,65% 100%,0 100%)}
@container (max-width:640px){
 .sheet .grid:not(.gallery .grid){grid-template-columns:minmax(0,1fr)}
 .inner{padding-block:min(var(--pad),38px)}
 .flip .stack{order:0}
 .sized>.inner,.sized>.inner :is(h1,h2,h3,p,strong,blockquote,a,summary){font-size:min(var(--size),10cqw)}
 .sheet .cta{font-size:14px;padding:11px 16px}
}
`;

    function buttonInk(hex) {
        const [r, g, b] = hex.match(/../g).map(h => (parseInt(h, 16) / 255) ** 2.2);
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) > .19 ? '#151515' : '#ffffff';
    }

    function render(page, edit = false) {
        function list(blocks, path) {
            return blocks.map((block, i) => part(block, keyOf(path, i))).join('');
        }

        function part(b, path) {
            const field = (key, value = b[key]) => {
                const text = esc(value);
                return edit ? `<span data-field="${key}" contenteditable="plaintext-only" spellcheck="true">${text}</span>` : text;
            };
            const text = () => `<p>${field('text')}</p>`;
            const title = () => `<h2>${field('title')}</h2>`;
            const action = (cls = 'cta') => {
                const href = b.href && validLink(b.href) ? ` href="${esc(b.href)}"` : '';
                return `<a class="${cls}"${href}>${field('label')}</a>`;
            };
            function navigation() {
                const links = b.links.map((link, i) => {
                    const href = link.href && validLink(link.href) ? ` href="${esc(link.href)}"` : '';
                    return `<a${href}>${field('link' + i, link.label)}</a>`;
                });
                return `<div class="line"><strong>${field('title')}</strong><div class="links">${links.join('')}${action('link')}</div></div>`;
            }
            function image(suffix = '') {
                const src = b['src' + suffix];
                if (src && imagePattern.test(src)) return `<img src="${src}" alt="${esc(b['alt' + suffix])}">`;
                return `<div class="art v${suffix || 1}" aria-hidden="true"><span></span></div>`;
            }
            const tone = b.tint ? ' tone' : '';
            const accent = b.accent ? 'background:var(--accent);color:var(--button);' : '';
            const bg = color.test(b.bg) ? 'background:' + b.bg + ';' : '';
            const fg = color.test(b.fg) ? 'color:' + b.fg + ';' : '';
            const corner = b.radius ? `border-radius:${b.radius}px;--corner:${b.radius}px;` : '';
            const align = { left: 'flex-start', center: 'center', right: 'flex-end' }[b.align];
            const style = `${accent}${bg}${fg}${corner}--pad:${b.pad}px;text-align:${b.align};--align:${align};`;
            const font = (b.size ? '--size:' + b.size + 'px;' : '') + (b.bold ? 'font-weight:750;' : '') + (b.italic ? 'font-style:italic;' : '');
            const id = b.anchor && safeAnchor(b.anchor) ? ` id="${esc(b.anchor)}"` : '';
            let body = '';
            const tag = ({ nav: 'nav', footer: 'footer', hero: 'header' })[b.type] || 'section';
            switch (b.type) {
                case 'nav':
                    body = navigation();
                    break;
                case 'hero':
                case 'split':
                    body = `<div class="grid"><div class="stack">${b.type === 'hero'
                        ? `<span class="eyebrow">${field('eyebrow')}</span><h1>${field('title')}</h1>` : title()}
                        ${text()}${'label' in b ? action() : ''}</div>${image()}</div>`;
                    break;
                case 'heading': body = title(); break;
                case 'text': body = text(); break;
                case 'image': body = `<figure>${image()}<figcaption>${field('caption')}</figcaption></figure>`; break;
                case 'gallery': body = `<div class="grid" style="--cols:3">${image()}${image('2')}${image('3')}</div>`; break;
                case 'quote': body = `<blockquote>${field('text')}</blockquote><cite>${field('by')}</cite>`; break;
                case 'stat': body = `<strong class="number">${field('value')}</strong>${text()}`; break;
                case 'faq': body = `<details${edit ? ' open' : ''}><summary>${field('title')}</summary>${text()}</details>`; break;
                case 'button': body = action(); break;
                case 'banner': {
                    // Keep the original distributed layout byte-for-byte for v1 imports.
                    const layout = b.stacked || b.align !== 'left'
                        ? 'class="stack" style="padding-inline:min(6cqw,26px)"'
                        : 'class="line"';
                    body = `<div ${layout}>${title()}${action()}</div>`;
                    break;
                }
                case 'contact':
                case 'feature':
                case 'price':
                    body = `<div class="stack"><h3>${field('title')}</h3>${'value' in b ? `<strong class="number">${field('value')}</strong>` : ''}${text()}${action()}</div>`;
                    break;
                case 'footer': body = `<div class="line">${text()}${action('link')}</div>`; break;
                case 'steps':
                case 'list': {
                    const el = b.type === 'list' ? 'ul' : 'ol';
                    body = `<${el}>${b.items.map((s, i) => `<li>${field(i, s)}</li>`).join('')}</${el}>`;
                    break;
                }
                case 'columns':
                case 'thirds':
                    body = `<div class="grid" style="--cols:${b.cols.length}">` + b.cols.map((col, i) => {
                        const slot = keyOf(path, i);
                        const center = col.length === 1 && col[0].type === 'banner' && col[0].align === 'center';
                        return `<div class="col"${center ? ' style="align-content:center"' : ''}${edit ? ` data-slot="${slot}"` : ''}>${list(col, slot)}</div>`;
                    }).join('') + '</div>';
                    break;
                case 'divider': body = '<hr>'; break;
                case 'space': break;
            }
            const data = edit ? ` data-block="${path}" tabindex="0"` : '';
            const grip = edit ? `<button type="button" class="grip" data-grip="${path}" draggable="true">⠿</button>` : '';
            const modifiers = (b.reverse ? ' flip' : '') + (b.size ? ' sized' : '') + (b.bold ? ' heavy' : '') + (b.italic ? ' slant' : '');
            return `<${tag} class="part ${b.type}${tone}${modifiers}"${id}${data} style="${style}${font}">${grip}<div class="inner">${body}</div></${tag}>`;
        }
        const vars = `--paper:${page.paper};--ink:${page.ink};--accent:${page.accent};--button:${buttonInk(page.accent)};--font:${fonts[page.font]};--width:${page.width}px`;
        return `<main class="sheet" style="${vars}">${list(page.blocks, '')}</main>`;
    }

    // Raster data appears once, in the image itself. The model refers to it
    // by ordinal, so uploaded photos do not consume the revision budget twice.
    const marker = '<template id="aurago-page">';
    const end = '</template>\n</body></html>';
    function serialize(page) {
        check(page);
        let index = 0;
        const model = JSON.stringify(page, (k, v) => /^src[23]?$/.test(k) && v ? ++index : v)
            .replace(/</g, '\\u003c').replace(/&/g, '\\u0026').replace(/>/g, '\\u003e');
        return `<!doctype html>
<!-- AuraGo Builder v1 -->
<html lang="${page.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title)}</title><meta name="description" content="${esc(page.description)}">
<style>body{margin:0}body>.sheet{min-height:100vh}${styles}</style></head>
<body>${render(page)}
${marker}${model}${end}`;
    }

    function parse(source) {
        const start = source.lastIndexOf(marker);
        if (start < 0 || !source.endsWith(end)) throw new Error('invalid');
        const images = Array.from(source.matchAll(/<img src="([^"]+)"/g), match => match[1]);
        const page = JSON.parse(source.slice(start + marker.length, -end.length), (k, v) => {
            if (k === '__proto__' || k === 'prototype' || k === 'constructor') throw new Error('invalid');
            return /^src[23]?$/.test(k) && v ? images[v - 1] : v;
        });
        // Never feed imported markup, CSS or unknown field values into the DOM.
        if (serialize(page) !== source) throw new Error('invalid');
        return page;
    }

    window.HomepageStudioBlocks = { groups, types, palettes, fonts, filename, validLink, safeAnchor, columns, keyOf,
        esc, locate, makeBlock, newPage, buttonInk, styles, render, serialize, parse };
})();

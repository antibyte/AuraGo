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
    const fonts = ['system-ui, sans-serif', 'Georgia, serif', 'Verdana, sans-serif', 'monospace',
        'Arial, Helvetica, sans-serif', 'Palatino, Palatino Linotype, serif', 'Trebuchet MS, sans-serif',
        'Impact, Arial Narrow, sans-serif'];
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
            paper: palettes[0][0], ink: palettes[0][1], accent: palettes[0][2], autoInk: true, font: 0, width: 1120, blocks: [] };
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

    // Text is always plain data. Decoration ranges use UTF-16 offsets, as in DOM selections.
    const markFields = ['title', 'text', 'caption', 'by', 'eyebrow', 'value'];
    function formatted(b, key, value) {
        const runs = b.marks?.[key];
        if (!runs?.length) return esc(value);
        let output = '', end = 0;
        for (const [start, stop, bits, href, ink] of runs) {
            output += esc(value.slice(end, start));
            const text = esc(value.slice(start, stop));
            const css = (bits & 1 ? 'font-weight:800;' : '') + (bits & 2 ? 'font-style:italic;' : '') +
                (bits & 4 ? 'text-decoration:underline;' : '') + (color.test(ink) ? 'color:' + ink + ';' : '');
            const style = css ? ` style="${css}"` : '';
            output += href && validLink(href) ? `<a href="${esc(href)}"${style}>${text}</a>` : `<span${style}>${text}</span>`;
            end = stop;
        }
        return output + esc(value.slice(end));
    }

    // Split at selection boundaries and preserve other marks on overlapping ranges.
    function mark(b, key, start, end, tool, value) {
        if (!markFields.includes(key) || !b[key] || end <= start || start < 0 || end > b[key].length) return;
        const prev = b.marks?.[key] || [];
        const points = [...new Set([start, end, ...prev.flatMap(r => r.slice(0, 2))])].sort((a, b) => a - b);
        const flag = { bold: 1, italic: 2, underline: 4 }[tool];
        const parts = points.slice(1).map((right, i) => {
            const left = points[i];
            const active = prev.find(([a, z]) => a <= left && right <= z);
            return [left, right, ...(active ? active.slice(2) : [0, '', ''])];
        });
        const inside = r => r[0] >= start && r[1] <= end;
        const clear = flag && parts.filter(inside).every(r => r[2] & flag);
        const next = [];
        for (const run of parts) {
            if (inside(run)) {
                if (flag) run[2] = clear ? run[2] & ~flag : run[2] | flag;
                if (tool === 'link' && validLink(value)) run[3] = value;
                if (tool === 'ink' && color.test(value)) run[4] = value;
                if (tool === 'reset') continue;
            }
            if (!run[2] && !run[3] && !run[4]) continue;
            const last = next.at(-1);
            if (last && last[1] === run[0] && last[2] === run[2] && last[3] === run[3] && last[4] === run[4]) last[1] = run[1];
            else next.push(run);
        }
        if (next.length) (b.marks ||= {})[key] = next;
        else if (b.marks) {
            delete b.marks[key];
            if (!Object.keys(b.marks).length) delete b.marks;
        }
    }

    function editText(b, key, value) {
        const old = b[key], runs = b.marks?.[key];
        if (runs && old !== value) {
            let a = 0, z = old.length;
            const delta = value.length - old.length;
            while (a < old.length && old[a] === value[a]) a++;
            while (z > a && z + delta > a && old[z - 1] === value[z - 1 + delta]) z--;
            for (const r of runs) {
                if (r[1] <= a) continue;
                if (r[0] >= z) { r[0] += delta; r[1] += delta; }
                else {
                    if (r[0] > a) r[0] = z + delta;
                    r[1] = r[1] >= z ? r[1] + delta : a;
                }
            }
            b.marks[key] = runs.filter(r => r[1] > r[0]);
            if (!b.marks[key].length) delete b.marks[key];
            if (!Object.keys(b.marks).length) delete b.marks;
        }
        b[key] = value;
    }

    const limits = {
        gap: [0, 96], ratio: [20, 80], inset: [0, 160], border: [0, 12], focal: [0, 100], focalX: [0, 100],
        shade: [10, 90], headingSize: [12, 144], lineHeight: [100, 220], tracking: [-6, 16],
        mobilePad: [0, 120], tabletPad: [0, 160], mobileSize: [12, 96], tabletSize: [12, 120]
    };
    const choices = {
        heading: ['h1','h2','h3'], crop: ['auto','square','portrait','wide','landscape'],
        cta: ['solid','outline','pill','plain'], valign: ['top','middle','bottom','stretch'],
        visible: ['all','desktop','mobile','tablet','noMobile','noDesktop','noTablet'],
        layout: ['normal','cover'], stack: ['normal','reverse','keep']
    };
    function validDesign(b) {
        const d = b.design;
        if (d != null) {
            if (typeof d !== 'object' || Array.isArray(d)) return false;
            for (const [k,v] of Object.entries(d)) {
                if (Object.hasOwn(limits, k)) {
                    const [lo, hi] = limits[k];
                    if (!Number.isInteger(v) || v < lo || v > hi) return false;
                } else if (Object.hasOwn(choices,k)) {
                    if (!choices[k].includes(v)) return false;
                } else if (k === 'shadow') {
                    if (typeof v !== 'boolean') return false;
                } else if (k !== 'edge' || typeof v !== 'string' || !color.test(v)) return false;
            }
        }
        if (b.marks != null) {
            if (typeof b.marks !== 'object' || Array.isArray(b.marks)) return false;
            for (const [key, runs] of Object.entries(b.marks)) {
                if (!markFields.includes(key) || typeof b[key] !== 'string' || !Array.isArray(runs) || runs.length > 1024) return false;
                let prev = 0;
                for (const r of runs) {
                    if (!Array.isArray(r) || r.length !== 5) return false;
                    const [a,z,bits,href,ink] = r;
                    if (!Number.isInteger(a) || !Number.isInteger(z) || a < prev || z <= a || z > b[key].length ||
                        !Number.isInteger(bits) || bits < 0 || bits > 7 || typeof href !== 'string' || !validLink(href) ||
                        typeof ink !== 'string' || (ink && !color.test(ink))) return false;
                    prev = z;
                }
            }
        }
        return true;
    }

    // Reject malformed imports instead of silently dropping unsupported data.
    function check(page) {
        const fail = () => { throw new Error('invalid'); };
        const string = s => typeof s === 'string' && s.length <= 64000;
        const number = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
        if (!page || !string(page.title) || !string(page.description) || !string(page.lang) || !/^[a-z]{2}$/.test(page.lang) ||
            (page.autoInk != null && typeof page.autoInk !== 'boolean') ||
            ![page.paper, page.ink, page.accent].every(c => string(c) && color.test(c)) || !number(page.font, 0, fonts.length - 1) ||
            !number(page.width, 480, 1600) || (page.headingFont != null && !number(page.headingFont, 0, fonts.length - 1))) fail();
        const anchors = new Set();
        let count = 0;
        function visit(blocks, nested) {
            if (!Array.isArray(blocks)) fail();
            for (const b of blocks) {
                if (++count > 300 || !b || !types.includes(b.type) || !number(b.pad, 0, 160) ||
                    !number(b.radius, 0, 80) || !['left', 'center', 'right'].includes(b.align) ||
                    (b.size != null && !number(b.size, 10, 112)) || (b.bg && (!string(b.bg) || !color.test(b.bg))) ||
                    (b.fg && (!string(b.fg) || !color.test(b.fg))) || (b.anchor && !string(b.anchor)) ||
                    !safeAnchor(b.anchor) || (b.anchor && anchors.has(b.anchor)) ||
                    !validLink(b.href) || !validDesign(b) || (b.links != null && b.type !== 'nav') ||
                    (b.cols != null && !columns(b.type)) || (b.items != null && !['list','steps'].includes(b.type))) fail();
                if (b.anchor) anchors.add(b.anchor);
                if (b.type === 'nav' && (!Array.isArray(b.links) || b.links.length > 8 ||
                    !b.links.every(link => link && string(link.label) && string(link.href) && validLink(link.href)))) fail();
                const schema = makeBlock(b.type, key => key);
                for (const k of ['src','src2','src3','title','text','value','label','caption','by','eyebrow','href']) {
                    if (k in b && !(k in schema)) fail();
                }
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

    function luminance(hex) {
        return hex.slice(1).match(/../g).reduce((sum, pair, i) => {
            const c = parseInt(pair,16) / 255;
            return sum + [0.2126,0.7152,0.0722][i] * (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
        }, 0);
    }

    function buttonInk(hex) {
        const l = luminance(hex) + .05;
        return l / .05 > 1.05 / l ? '#000000' : '#ffffff';
    }

    function accentInk(page) {
        // Earlier v1 files always emitted white. Retain their canonical bytes
        // until the user picks a new accent or palette.
        return page.autoInk ? buttonInk(page.accent) : '#ffffff';
    }

    function walk(page, visit) {
        function list(blocks, root) {
            blocks.forEach((b, i) => {
                const path = keyOf(root, i);
                visit(b, path);
                if (columns(b.type)) b.cols.forEach((col, j) => list(col, keyOf(path, j)));
            });
        }
        list(page.blocks, '');
    }

    function heading(b) {
        const level = { hero: 'h1', heading: 'h2', split: 'h2', banner: 'h2', contact: 'h3', feature: 'h3', price: 'h3' }[b.type];
        return level && (b.design?.heading || level);
    }

    // Keep the original v1 stylesheet stable. Optional overrides use the page
    // container (not the desktop window or the width of a nested column).
    function designCSS(page) {
        let css = '';
        if (page.headingFont != null) css += '.sheet :is(h1,h2,h3){font-family:' + fonts[page.headingFont] + '}';
        const queries = { desktop: '(width > 960px)', tablet: '(640px < width <= 960px)', mobile: '(width <= 640px)' };
        const rules = { desktop: '', tablet: '', mobile: '' };
        walk(page, (b, path) => {
            const d = b.design;
            if (!d) return;
            const part = '.sheet .part.b' + path.replaceAll('.', '-');
            const inner = part + '>.inner';
            const grid = inner + '>.grid';
            const stack = grid + '>.stack';
            const head = inner + ' :is(h1,h2,h3)';
            const type = heading(b) ? head : inner;
            const picture = inner + ' :is(img,.art)';
            if (d.inset != null) css += part + '{padding-inline:min(' + d.inset + 'px,22cqw)}';
            if (d.border) css += part + '{border:' + d.border + 'px solid ' + (d.edge || 'currentColor') + '}';
            if (d.shadow) css += part + '{box-shadow:0 10px 32px #0002;z-index:1}';
            if (d.headingSize) css += head + '{font-size:' + d.headingSize + 'px}';
            if (d.lineHeight) css += type + '{line-height:' + d.lineHeight / 100 + '}';
            if (d.tracking != null) css += type + '{letter-spacing:max(-.065em,' + d.tracking + 'px)}';
            if (d.gap != null) css += grid + ',' + inner + '>.line,' + inner + '>.stack,' + stack + '{gap:' + d.gap + 'px}';
            if (d.valign === 'stretch') {
                const child = grid + '>.col>.part:only-child';
                css += child + '{height:100%;display:flex;flex-direction:column;justify-content:center}' +
                    child + '>.inner{margin-block:0;flex:1;display:flex;flex-direction:column;justify-content:center;width:100%}' +
                    child + '>.inner>.stack{flex:1}' + child + '>.inner>.stack>.cta{margin-top:auto}';
            } else if (d.valign) css += grid + '>.col{align-content:' + ({ top: 'start', middle: 'center', bottom: 'end' })[d.valign] + '!important}';
            const cols = d.ratio != null ? 'minmax(0,' + d.ratio + 'fr) minmax(0,' + (100 - d.ratio) + 'fr)' :
                'repeat(var(--cols,2),minmax(0,1fr))';
            if (d.ratio || d.stack === 'keep') {
                const layout = grid + '{grid-template-columns:' + cols + '}';
                css += d.stack === 'keep' ? layout : '@container website (width > 640px){' + layout + '}';
            }
            if (d.stack === 'reverse') rules.mobile += grid + '>:last-child{order:-1}' + grid + '>:first-child{order:1}';
            const aspect = { square: '1', portrait: '4/5', wide: '16/9', landscape: '3/2' }[d.crop];
            if (aspect) css += picture + '{aspect-ratio:' + aspect + ';height:auto}';
            if (d.focalX != null) css += picture + '{object-position:' + d.focalX + '% ' + (d.focal ?? 50) + '%}';
            else if (d.focal != null) css += picture + '{object-position:center ' + d.focal + '%}';
            if (d.layout === 'cover') {
                const shade = d.shade ?? 45;
                const dim = 'rgb(0 0 0 / ' + shade + '%)';
                const wash = b.align === 'center' ? dim : 'linear-gradient(' + (b.align === 'left' ? '90' : '270') +
                    'deg,rgb(0 0 0 / ' + Math.min(shade + 24, 95) + '%) 10%,' + dim + ' 76%)';
                css += part + '{overflow:hidden;isolation:isolate}' + grid + '{display:flex;min-height:clamp(340px,36cqw,660px);justify-content:var(--align)}' +
                    grid + '>:is(img,.art){position:absolute;inset:0;height:100%;width:100%;z-index:-2}' +
                    grid + '::before{content:"";position:absolute;inset:0;z-index:-1;background:' + wash + '}' +
                    stack + '{width:min(100%,760px);' + (b.fg ? '' : 'color:white') + '}';
            }
            const action = { outline: 'border:2px solid currentColor;background:transparent;color:inherit',
                plain: 'background:transparent;color:inherit;text-decoration:underline;padding:0', pill: 'border-radius:100px' }[d.cta];
            if (action) css += inner + ' .cta{' + action + '}';
            for (const device of Object.keys(queries)) {
                const pad = d[device + 'Pad'], size = d[device + 'Size'];
                if (pad != null) rules[device] += inner + '{padding-block:' + pad + 'px}';
                if (size) {
                    const target = heading(b) ? head : inner + ',' + inner + ' :is(p,strong,blockquote,a,summary)';
                    rules[device] += target + '{font-size:' + size + 'px}';
                }
                if ((Object.hasOwn(queries, d.visible) && d.visible !== device) ||
                    d.visible?.toLowerCase() === 'no' + device) rules[device] += part + '{display:none!important}';
            }
        });
        for (const [device, rule] of Object.entries(rules)) {
            if (rule) css += '@container website ' + queries[device] + '{' + rule + '}';
        }
        return css ? '.sheet{container-name:website}' + css : '';
    }

    function render(page, edit = false) {
        function list(blocks, path) {
            return blocks.map((block, i) => part(block, keyOf(path, i))).join('');
        }

        function part(b, path) {
            const field = (key, value = b[key]) => {
                const text = formatted(b, key, value);
                return edit ? `<span data-field="${key}" contenteditable="plaintext-only" spellcheck="true">${text}</span>` : text;
            };
            const text = () => `<p>${field('text')}</p>`;
            const title = () => `<${heading(b)}>${field('title')}</${heading(b)}>`;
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
                        ? `<span class="eyebrow">${field('eyebrow')}</span>${title()}` : title()}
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
                    body = `<div class="stack">${title()}${'value' in b ? `<strong class="number">${field('value')}</strong>` : ''}${text()}${action()}</div>`;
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
            const modifiers = (b.reverse ? ' flip' : '') + (b.size ? ' sized' : '') + (b.bold ? ' heavy' : '') + (b.italic ? ' slant' : '') +
                (b.design ? ' b' + path.replaceAll('.', '-') : '');
            return `<${tag} class="part ${b.type}${tone}${modifiers}"${id}${data} style="${style}${font}">${grip}<div class="inner">${body}</div></${tag}>`;
        }
        const vars = `--paper:${page.paper};--ink:${page.ink};--accent:${page.accent};--button:${accentInk(page)};--font:${fonts[page.font]};--width:${page.width}px`;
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
<style>body{margin:0}body>.sheet{min-height:100vh}${styles}${designCSS(page)}</style></head>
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
        esc, locate, makeBlock, newPage, buttonInk, styles, render, serialize, parse,
        walk, heading, designCSS, mark, editText, markFields, choices, limits, luminance, accentInk };
})();

/* Section presets of the Homepage Studio library. Pure data builders: no DOM.

   Every preset returns one or more top-level blocks. Most of them are free sections whose frames sit on a
   12-column grid over 1120 px with 24 px gutters (the content width of a default page), centred in the section. Colours are theme
   tokens (@paper, @ink, @accent) and the fonts are the page fonts, so a preset adopts every template.
   Image places stay empty: they render the neutral placeholder artwork of the editor.
   build(label, page) reads its sample texts through label('sec_<id>_<name>'). */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const GRID = 1120, MIN_W = 1120, PITCH = (GRID + 24) / 12;
    const round = Math.round;
    // [x, width] of `span` columns that start at column `start`; whole pixels, gutters stay 24 px
    const edge = c => round(c * PITCH);
    const col = (start, span) => [edge(start), edge(start + span) - 24 - edge(start)];
    // Average glyph width per em. Deliberately a little wide: a frame that is too tall is harmless, one that is too short grows.
    const EM = { body: .5, head: .47, caps: .66 };
    // Order of the built-in scenes for pages with several pictures.
    const SCENES = [1, 5, 6, 4, 3, 2];
    const DESIGN = ['weight', 'caps', 'tracking', 'lineHeight', 'heading', 'headingSize', 'opacity', 'elevation', 'fill2', 'angle',
        'hover', 'enter', 'filter', 'mask', 'cta', 'border', 'edge', 'edgeShape'];

    function lineCount(text, width, size, em, tracking = 0) {
        const glyph = size * em + tracking, space = size * .28;
        let total = 0;
        for (const paragraph of String(text).split('\n')) {
            let used = 0, rows = 1;
            for (const word of paragraph.split(/\s+/).filter(Boolean)) {
                const length = word.length * glyph;
                if (used && used + space + length > width) { rows++; used = 0; }
                used += (used ? space : 0) + length;
                while (used > width) { rows++; used -= width; }
            }
            total += rows;
        }
        return total;
    }
    const heightOf = (lines, size, lineHeight) => Math.ceil(lines * size * lineHeight) + 2;

    function kit(id, label, page) {
        const width = Math.max(MIN_W, Math.min(1600, round((page && page.width) || MIN_W)));
        const ox = round((width - GRID) / 2);
        const list = [];
        let groups = 0, scenes = 0;
        const F = window.HomepageStudioFree;
        const text = key => label('sec_' + id + '_' + key);
        const bottom = b => b.f.d[1] + b.f.d[3];
        const item = (type, props) => Object.assign(B.makeBlock(type, label), { pad: 0, align: 'left', radius: 0 }, props);
        // rect: [x, y, w, h], x relative to the content area (bleeding items use the whole section).
        function put(b, rect, o = {}) {
            b.f = { d: [o.bleed ? rect[0] : ox + rect[0], rect[1], rect[2], rect[3]].map(round) };
            for (const key of ['rot', 'group', 'bleed', 'fg', 'bg', 'name']) if (o[key]) b[key] = o[key];
            if (o.size) b.size = o.size;
            if (o.italic) b.italic = true;
            const design = {};
            for (const key of DESIGN) if (o[key] != null) design[key] = o[key];
            if (Object.keys(design).length) b.design = design;
            list.push(b);
            return b;
        }
        const words = (key, o) => o.raw ? key : text(key);
        const api = {
            width, ox, text, bottom, put, items: list,
            group: () => ++groups,
            labelWidth: (key, plain) => round(text(key).length * 8.8 + (plain ? 8 : 64)),
            // Phone layout for presets that need their own: the height of a text item at the phone font size.
            phoneHeight(b, w) {
                const size = F.fontSize(b, 'm', 'main'), heading = b.type === 'heading';
                const caps = b.design && b.design.caps, tracking = (b.design && b.design.tracking) || 0;
                const lines = lineCount(heading ? b.title : b.text, w, size, caps ? EM.caps : heading ? EM.head : EM.body, tracking);
                return heightOf(lines, size, heading ? ((b.design && b.design.lineHeight) || 104) / 100 : 1.6);
            },
            phone(b, rect) { b.f.m = rect.map(round); return b; },
            // Moves decoration whose size depends on the finished layout to the back.
            behind(b) { list.splice(list.indexOf(b), 1); list.unshift(b); return b; },
            heading(key, [x, w], y, o = {}) {
                const content = words(key, o), size = o.size || 56, lh = (o.lineHeight || 104) / 100;
                const em = (o.caps ? EM.caps : EM.head) + (o.weight >= 800 ? .02 : 0);
                const h = heightOf(lineCount(content, w, size, em, o.tracking || 0), size, lh);
                return put(item('heading', { title: content, align: o.align || 'left' }), [x, y, w, h], { ...o, size: 0, headingSize: size });
            },
            quote(key, [x, w], y, o = {}) {
                const content = words(key, o), size = o.size || 40;
                const h = heightOf(lineCount(content, w, size, EM.head), size, 1.23) + 14;
                return put(item('quote', { text: content, by: '' }), [x, y, w, h], { ...o, size: 0, headingSize: size });
            },
            copy(key, [x, w], y, o = {}) {
                const content = words(key, o), size = o.size || 18;
                const em = (o.caps ? EM.caps : EM.body) + (o.weight >= 700 ? .03 : 0);
                const h = heightOf(lineCount(content, w, size, em, o.tracking || 0), size, 1.6);
                return put(item('text', { text: content, align: o.align || 'left' }), [x, y, w, h], { ...o, size });
            },
            eyebrow(key, span, y, o = {}) {
                return api.copy(key, span, y, { size: 13, caps: true, weight: 600, tracking: 2, fg: '@accent', ...o });
            },
            list(keys, [x, w], y, o = {}) {
                const size = o.size || 16, rows = keys.map(key => text(key));
                const h = rows.reduce((sum, row) => sum + heightOf(lineCount(row, w - 40, size, EM.body), size, 1.6) + 4, 0);
                return put(item('list', { items: rows }), [x, y, w, h], { ...o, size });
            },
            button(key, x, y, o = {}) {
                const content = words(key, o), plain = o.cta === 'plain';
                const w = o.w || round(content.length * 8.8 + (plain ? 8 : 64));
                return put(item('button', { label: content, href: '' }), [x, y, w, o.h || (plain ? 36 : 52)], o);
            },
            shape(kind, rect, o = {}) {
                return put(item('shape', { kind, bg: o.bg || '@accent' }), rect, { ...o, bg: null });
            },
            photo(rect, o = {}) {
                const radius = o.radius || 0, props = { caption: '', radius };
                // Each picture of a preset shows another built-in scene (1 to 6).
                props.art = o.art || SCENES[scenes++ % SCENES.length];
                return put(item('image', props), rect, o);
            },
            icon(name, [x, y, s], o = {}) {
                return put(item('icon', { icon: name, align: 'center' }), [x, y, s, s], o);
            },
            // An invisible column box: its contents stay together in the automatic phone layout.
            cell(rect, o = {}) {
                return api.behind(api.shape('rect', rect, { bg: o.bg || '@paper', name: label('sec_cell') }));
            },
            rule([x, w], y, o = {}) {
                return put(item('divider'), [x, y, w, 2], o);
            },
            done(height, props = {}) {
                const section = Object.assign(B.makeBlock('free', label), { w: width, h: { d: round(height) }, cols: [list] }, props);
                return section;
            }
        };
        return api;
    }

    // A round badge: coloured disc with an icon.
    function badge(k, name, [x, y, s], o = {}) {
        const disc = k.shape('ellipse', [x, y, s, s], { bg: o.bg || '@accent', group: o.group });
        const glyph = k.icon(name, [x + round(s * .25), y + round(s * .25), round(s * .5)], { fg: o.fg || '@paper', group: o.group });
        return [disc, glyph];
    }

    const tint = { bg: '@ink', opacity: 10 };

    const presets = [
        {
            id: 'hero_editorial', cat: 'hero',
            build(label, page) {
                const k = kit('hero_editorial', label, page), [lx, lw] = col(0, 7), [rx, rw] = col(7, 5);
                k.shape('ellipse', [rx - 72, 436, 210, 210], { bg: '@accent' });
                k.photo([rx, 64, rw, 584], { art: 1, mask: 'arch', enter: 'fade', hover: 'grow' });
                k.shape('ellipse', [rx + rw - 136, 508, 116, 116], { bg: '@ink' });
                k.icon('arrow-up-right', [rx + rw - 98, 546, 40], { fg: '@paper' });
                k.shape('star', [rx + rw - 64, 40, 64, 64], { bg: '@accent' });
                const eyebrow = k.eyebrow('eyebrow', [lx, lw], 150);
                const title = k.heading('title', [lx, lw], k.bottom(eyebrow) + 20,
                    { size: 100, weight: 800, lineHeight: 100, level: 'h1', enter: 'up' });
                const lead = k.copy('lead', col(0, 5), k.bottom(title) + 28, { size: 20 });
                const y = k.bottom(lead) + 36;
                const main = k.button('primary', 0, y, { w: 200, hover: 'lift' });
                k.button('secondary', 216, y, { w: 200, cta: 'outline' });
                return [k.done(Math.max(724, k.bottom(main) + 96))];
            }
        },
        {
            id: 'hero_bold', cat: 'hero',
            build(label, page) {
                const k = kit('hero_bold', label, page), [px, pw] = col(8, 4);
                k.photo([px, 96, pw, 480], { art: 2, rot: 3, elevation: 'strong', filter: 'contrast', enter: 'fade' });
                k.shape('ellipse', [640, 400, 230, 230], { bg: '@accent' });
                const eyebrow = k.eyebrow('eyebrow', col(0, 6), 100, { tracking: 3, fg: '@paper', opacity: 75 });
                const title = k.heading('title', col(0, 8), k.bottom(eyebrow) + 20,
                    { size: 112, weight: 900, caps: true, tracking: -3, lineHeight: 100, level: 'h1', enter: 'up' });
                const lead = k.copy('lead', col(0, 5), k.bottom(title) + 32, { size: 19 });
                const y = k.bottom(lead) + 32;
                const main = k.button('primary', 0, y, { w: 210, bg: '@paper', fg: '@ink', hover: 'lift' });
                k.button('secondary', 226, y, { w: 190, cta: 'outline' });
                return [k.done(Math.max(740, k.bottom(main) + 130), { bg: '@ink', fg: '@paper', design: { edgeShape: 'curve' } })];
            }
        },
        {
            id: 'hero_fan', cat: 'hero',
            build(label, page) {
                const k = kit('hero_fan', label, page), centre = { align: 'center' };
                const eyebrow = k.eyebrow('eyebrow', col(2, 8), 96, centre);
                const title = k.heading('title', col(1, 10), k.bottom(eyebrow) + 18,
                    { ...centre, size: 88, weight: 800, lineHeight: 100, level: 'h1', enter: 'up' });
                const lead = k.copy('lead', col(3, 6), k.bottom(title) + 24, { ...centre, size: 20 });
                const y = k.bottom(lead) + 32, w1 = 200, w2 = 200, x = round((GRID - w1 - w2 - 16) / 2);
                const main = k.button('primary', x, y, { w: w1, hover: 'lift' });
                const second = k.button('secondary', x + w1 + 16, y, { w: w2, cta: 'outline' });
                const top = y + 52 + 72;
                const blob = k.shape('blob', [160, top - 30, 804, 340], { bg: '@accent', opacity: 14 });
                const left = k.photo([104, top + 50, 318, 240], { art: 5, rot: -6, radius: 16, filter: 'warm', elevation: 'medium', enter: 'fade' });
                const right = k.photo([698, top + 50, 318, 240], { art: 6, rot: 6, radius: 16, filter: 'soft', elevation: 'medium', enter: 'fade' });
                const middle = k.photo([362, top, 396, 300], { art: 1, radius: 16, elevation: 'strong', enter: 'zoom' });
                const section = k.done(top + 300 + 96);
                // Phone: the texts, then the three pictures as an overlapping fan.
                let at = 28;
                for (const [b, gap] of [[eyebrow, 14], [title, 14], [lead, 24]]) {
                    const h = k.phoneHeight(b, 330);
                    k.phone(b, [10, at, 330, h]);
                    at += h + gap;
                }
                k.phone(main, [6, at, 163, 52]);
                k.phone(second, [181, at, 163, 52]);
                at += 52 + 48;
                k.phone(blob, [10, at - 16, 330, 200]);
                k.phone(left, [2, at + 40, 166, 124]);
                k.phone(right, [182, at + 40, 166, 124]);
                k.phone(middle, [70, at, 210, 158]);
                section.h.m = at + 158 + 48;
                return [section];
            }
        },
        {
            id: 'hero_classic', cat: 'hero',
            build(label, page) {
                const k = kit('hero_classic', label, page);
                const hero = B.makeBlock('hero', label);
                Object.assign(hero, { eyebrow: k.text('eyebrow'), title: k.text('title'), text: k.text('lead'), label: k.text('primary'),
                    href: '', pad: 72, design: { enter: 'up' } });
                return [hero];
            }
        },
        {
            id: 'about_story', cat: 'about',
            build(label, page) {
                const k = kit('about_story', label, page), [rx, rw] = col(6, 6);
                const plate = k.shape('rect', [36, 116, 500, 600], { bg: '@accent', radius: 28 });
                const photo = k.photo([0, 80, 500, 600], { art: 6, radius: 28, elevation: 'medium', enter: 'fade' });
                const disc = k.shape('ellipse', [440, 44, 104, 104], { bg: '@ink', group: k.group() });
                const glyph = k.icon('award', [468, 72, 48], { fg: '@paper', group: 1 });
                const eyebrow = k.eyebrow('eyebrow', [rx, rw], 128);
                const title = k.heading('title', [rx, rw], k.bottom(eyebrow) + 16, { size: 56, weight: 700, enter: 'up' });
                const first = k.copy('first', [rx, rw], k.bottom(title) + 24);
                const second = k.copy('second', [rx, rw], k.bottom(first) + 14);
                const line = k.rule([rx, rw], k.bottom(second) + 24, {});
                const name = k.heading('name', [rx, 300], k.bottom(line) + 20, { size: 22, weight: 700, level: 'h3' });
                const role = k.copy('role', [rx, 300], k.bottom(name) + 4, { size: 15, opacity: 70 });
                const more = k.labelWidth('more', true);
                const link = k.button('more', rx + rw - more, k.bottom(line) + 28, { w: more, cta: 'plain', hover: 'dim' });
                const section = k.done(Math.max(776, k.bottom(role) + 96));
                // Phone: the badge sits on the corner of the photo.
                k.phone(plate, [24, 52, 326, 326]);
                k.phone(photo, [0, 28, 326, 326]);
                k.phone(disc, [262, 4, 76, 76]);
                k.phone(glyph, [280, 22, 40, 40]);
                let at = 404;
                for (const [b, gap] of [[eyebrow, 10], [title, 16], [first, 10], [second, 18]]) {
                    const h = k.phoneHeight(b, 350);
                    k.phone(b, [0, at, 350, h]);
                    at += h + gap;
                }
                k.phone(line, [0, at, 350, 2]);
                at += 18;
                k.phone(name, [0, at, 350, k.phoneHeight(name, 350)]);
                at += k.phoneHeight(name, 350) + 2;
                k.phone(role, [0, at, 350, k.phoneHeight(role, 350)]);
                at += k.phoneHeight(role, 350) + 14;
                k.phone(link, [0, at, more, 36]);
                section.h.m = at + 36 + 40;
                return [section];
            }
        },
        {
            id: 'about_values', cat: 'about',
            build(label, page) {
                const k = kit('about_values', label, page);
                const eyebrow = k.eyebrow('eyebrow', col(0, 6), 96);
                const title = k.heading('title', col(0, 8), k.bottom(eyebrow) + 16, { size: 56, weight: 800, enter: 'up' });
                const lead = k.copy('lead', col(8, 4), k.bottom(eyebrow) + 20, { size: 18 });
                const y0 = Math.max(k.bottom(title), k.bottom(lead)) + 64, icons = ['heart', 'compass', 'sparkles'];
                let low = 0;
                icons.forEach((name, i) => {
                    const [x, w] = col(i * 4, 4), id = String(i + 1), g = k.group();
                    k.rule([x, w], y0, {});
                    badge(k, name, [x, y0 + 36, 64], { group: g });
                    const head = k.heading('v' + id, [x, w], y0 + 130, { size: 28, weight: 700, level: 'h3', group: g });
                    const body = k.copy('t' + id, [x, w - 24], k.bottom(head) + 12, { size: 17, group: g });
                    low = Math.max(low, k.bottom(body));
                });
                icons.forEach((_, i) => { const [x, w] = col(i * 4, 4); k.cell([x, y0, w, low - y0]); });
                return [k.done(low + 110)];
            }
        },
        {
            id: 'about_team', cat: 'about',
            build(label, page) {
                const k = kit('about_team', label, page);
                const eyebrow = k.eyebrow('eyebrow', col(0, 6), 96);
                const title = k.heading('title', col(0, 6), k.bottom(eyebrow) + 16, { size: 56, weight: 800, enter: 'up' });
                const lead = k.copy('lead', col(7, 5), k.bottom(eyebrow) + 20, { size: 18 });
                const y0 = Math.max(k.bottom(title), k.bottom(lead)) + 64;
                const people = [
                    { mask: 'arch', filter: 'warm', dy: 0, h: 440 },
                    { mask: 'circle', filter: 'soft', dy: 88, h: 352 },
                    { mask: 'arch', filter: 'contrast', dy: 32, h: 400 }
                ];
                let low = 0;
                people.forEach((p, i) => {
                    const [x, w] = col(i * 4, 4), id = String(i + 1);
                    const photo = k.photo([x, y0 + p.dy, w, p.h], { art: 4 + i, mask: p.mask, filter: p.filter, enter: 'fade', hover: 'grow' });
                    const name = k.heading('n' + id, [x, w], k.bottom(photo) + 20, { size: 24, weight: 700, level: 'h3' });
                    const role = k.copy('r' + id, [x, w], k.bottom(name) + 4, { size: 15, opacity: 70 });
                    low = Math.max(low, k.bottom(role));
                });
                people.forEach((_, i) => { const [x, w] = col(i * 4, 4); k.cell([x, y0, w, low - y0]); });
                return [k.done(low + 96)];
            }
        },
        {
            id: 'services_cards', cat: 'services',
            build(label, page) {
                const k = kit('services_cards', label, page);
                const eyebrow = k.eyebrow('eyebrow', col(0, 6), 96);
                const title = k.heading('title', col(0, 7), k.bottom(eyebrow) + 16, { size: 56, weight: 800, enter: 'up' });
                const lead = k.copy('lead', col(8, 4), k.bottom(eyebrow) + 20, { size: 18 });
                const y0 = Math.max(k.bottom(title), k.bottom(lead)) + 64, icons = ['pen-tool', 'layers', 'rocket'];
                let low = 0;
                icons.forEach((name, i) => {
                    const [x, w] = col(i * 4, 4), id = String(i + 1), g = k.group(), middle = i === 1;
                    const top = middle ? y0 - 32 : y0, height = middle ? 412 : 380;
                    const ink = middle ? '@paper' : '@ink';
                    k.shape('rect', [x, top, w, height], middle ? { bg: '@accent', radius: 28, elevation: 'strong', group: g } :
                        { ...tint, radius: 28, group: g });
                    badge(k, name, [x + 32, top + 32, 64], { group: g, bg: middle ? '@paper' : '@accent', fg: middle ? '@accent' : '@paper' });
                    const head = k.heading('s' + id, [x + 32, w - 64], top + 128, { size: 28, weight: 700, level: 'h3', fg: ink, group: g });
                    k.copy('t' + id, [x + 32, w - 64], k.bottom(head) + 12, { size: 17, fg: ink, group: g });
                    const link = k.button('more', x + 32, top + height - 32 - 36, { w: k.labelWidth('more', true), h: 36, cta: 'plain', fg: ink, hover: 'dim', group: g });
                    low = Math.max(low, k.bottom(link));
                });
                return [k.done(low + 110)];
            }
        },
        {
            id: 'services_list', cat: 'services',
            build(label, page) {
                const k = kit('services_list', label, page), [lx, lw] = col(0, 4), [rx, rw] = col(5, 7);
                const eyebrow = k.eyebrow('eyebrow', [lx, lw], 104);
                const title = k.heading('title', [lx, lw], k.bottom(eyebrow) + 16, { size: 52, weight: 800, enter: 'up' });
                const lead = k.copy('lead', [lx, lw], k.bottom(title) + 20, { size: 18 });
                const action = k.button('primary', 0, k.bottom(lead) + 32, { w: 200, hover: 'lift' });
                let y = 96;
                for (let i = 1; i <= 4; i++) {
                    k.rule([rx, rw], y, {});
                    k.copy(String(i).padStart(2, '0'), [rx, 56], y + 36, { raw: true, size: 14, weight: 700, fg: '@accent' });
                    const head = k.heading('s' + i, [rx + 72, rw - 144], y + 28, { size: 30, weight: 700, level: 'h3' });
                    const body = k.copy('t' + i, [rx + 72, rw - 144], k.bottom(head) + 8, { size: 17, opacity: 80 });
                    k.icon('arrow-up-right', [rx + rw - 32, y + 32, 32], { hover: 'grow' });
                    y = k.bottom(body) + 32;
                }
                k.rule([rx, rw], y, {});
                k.cell([rx, 96, rw, y + 2 - 96]);
                return [k.done(Math.max(y + 2, k.bottom(action)) + 96)];
            }
        },
        {
            id: 'services_bento', cat: 'services',
            build(label, page) {
                const k = kit('services_bento', label, page);
                const eyebrow = k.eyebrow('eyebrow', col(0, 6), 96);
                const title = k.heading('title', col(0, 7), k.bottom(eyebrow) + 16, { size: 52, weight: 800, enter: 'up' });
                const lead = k.copy('lead', col(8, 4), k.bottom(eyebrow) + 20, { size: 18 });
                const y0 = Math.max(k.bottom(title), k.bottom(lead)) + 64;
                const [ax, aw] = col(0, 6), [bx, bw] = col(6, 3), [cx, cw] = col(9, 3), [dx, dw] = col(6, 6);
                k.shape('rect', [ax, y0, aw, 424], { radius: 32, fill2: '@ink', angle: 150, group: 1 });
                k.icon('sparkles', [ax + 40, y0 + 40, 48], { fg: '@paper', group: 1 });
                const big = k.heading('a_title', [ax + 40, aw - 80], y0 + 128, { size: 44, weight: 800, fg: '@paper', group: 1 });
                k.copy('a_text', [ax + 40, aw - 120], k.bottom(big) + 14, { size: 17, fg: '@paper', group: 1 });
                k.button('a_more', ax + 40, y0 + 424 - 40 - 52, { w: 180, bg: '@paper', fg: '@ink', hover: 'lift', group: 1 });
                [[bx, bw, 'layout-dashboard', 'b', 2], [cx, cw, 'message-circle', 'c', 3]].forEach(([x, w, name, id, g]) => {
                    k.shape('rect', [x, y0, w, 200], { ...tint, radius: 28, group: g });
                    k.icon(name, [x + 28, y0 + 28, 36], { fg: '@accent', group: g });
                    const head = k.heading(id + '_title', [x + 28, w - 56], y0 + 92, { size: 22, weight: 700, level: 'h3', group: g });
                    k.copy(id + '_text', [x + 28, w - 56], k.bottom(head) + 6, { size: 15, opacity: 80, group: g });
                });
                k.photo([dx, y0 + 224, dw, 200], { art: 3, radius: 32, filter: 'warm', hover: 'grow', enter: 'fade' });
                k.shape('rect', [dx + 24, y0 + 224 + 200 - 24 - 40, 188, 40], { bg: '@paper', radius: 20, elevation: 'soft', group: 4 });
                k.copy('d_chip', [dx + 24, 188], y0 + 224 + 200 - 24 - 40 + 8, { size: 14, weight: 700, align: 'center', group: 4 });
                return [k.done(y0 + 424 + 110)];
            }
        },
        {
            id: 'gallery_mosaic', cat: 'gallery',
            build(label, page) {
                const k = kit('gallery_mosaic', label, page);
                const eyebrow = k.eyebrow('eyebrow', col(0, 6), 96);
                const title = k.heading('title', col(0, 8), k.bottom(eyebrow) + 16, { size: 64, weight: 800, enter: 'up' });
                const lead = k.copy('lead', col(8, 4), k.bottom(eyebrow) + 20, { size: 18 });
                const y0 = Math.max(k.bottom(title), k.bottom(lead)) + 56;
                const [a, b, c] = [col(0, 4), col(4, 4), col(8, 4)];
                k.photo([a[0], y0, a[1], 636], { radius: 28, filter: 'warm', hover: 'grow' });
                k.photo([b[0], y0 + 60, b[1], 352], { mask: 'circle', hover: 'grow' });
                k.photo([b[0], y0 + 436, b[1], 200], { radius: 28, filter: 'soft', hover: 'grow' });
                k.photo([c[0], y0, c[1], 260], { radius: 28, filter: 'sepia', hover: 'grow' });
                k.photo([c[0], y0 + 284, c[1], 352], { radius: 28, filter: 'contrast', hover: 'grow' });
                k.shape('star', [a[0] + a[1] - 22, y0 + 12, 76, 76], { bg: '@accent' });
                return [k.done(y0 + 636 + 96)];
            }
        },
        {
            id: 'gallery_showcase', cat: 'gallery',
            build(label, page) {
                const k = kit('gallery_showcase', label, page), [sx, sw] = col(8, 4);
                const [bx, bw] = col(0, 8);
                k.photo([bx, 96, bw, 520], { radius: 12, enter: 'fade', hover: 'grow' });
                k.photo([sx, 96, sw, 248], { radius: 12, filter: 'warm', hover: 'grow' });
                k.photo([sx, 368, sw, 248], { radius: 12, filter: 'soft', hover: 'grow' });
                k.shape('rect', [420, 468, 440, 236], { bg: '@paper', radius: 24, elevation: 'strong', group: 1 });
                const eyebrow = k.eyebrow('eyebrow', [452, 376], 500, { group: 1 });
                const title = k.heading('title', [452, 376], k.bottom(eyebrow) + 10, { size: 32, weight: 800, group: 1 });
                const text = k.copy('text', [452, 376], k.bottom(title) + 10, { size: 15, group: 1 });
                k.button('more', 452, 704 - 28 - 32, { w: k.labelWidth('more', true), h: 32, cta: 'plain', hover: 'dim', group: 1 });
                return [k.done(Math.max(800, k.bottom(text) + 100))];
            }
        },
        {
            id: 'gallery_trio', cat: 'gallery',
            build(label, page) {
                const k = kit('gallery_trio', label, page);
                const eyebrow = k.eyebrow('eyebrow', col(0, 6), 96);
                const title = k.heading('title', col(0, 8), k.bottom(eyebrow) + 16, { size: 56, weight: 800, enter: 'up' });
                const y0 = k.bottom(title) + 56;
                const shots = [{ dy: 40, mask: 'arch', filter: 'warm' }, { dy: 0, filter: 'soft', radius: 28 }, { dy: 80, mask: 'arch', filter: 'contrast' }];
                let low = 0;
                shots.forEach((s, i) => {
                    const [x, w] = col(i * 4, 4), id = String(i + 1);
                    const photo = k.photo([x, y0 + s.dy, w, 440], { mask: s.mask, filter: s.filter, radius: s.radius, hover: 'grow', enter: 'fade' });
                    const no = k.copy('0' + id, [x, 60], k.bottom(photo) + 20, { raw: true, size: 13, weight: 700, fg: '@accent' });
                    const head = k.heading('c' + id, [x + 60, w - 60], k.bottom(photo) + 14, { size: 22, weight: 700, level: 'h3' });
                    low = Math.max(low, k.bottom(head), k.bottom(no));
                });
                shots.forEach((_, i) => { const [x, w] = col(i * 4, 4); k.cell([x, y0, w, low - y0]); });
                return [k.done(low + 96)];
            }
        },
        {
            id: 'testimonial_big', cat: 'testimonials',
            build(label, page) {
                const k = kit('testimonial_big', label, page), [qx, qw] = col(1, 9);
                k.icon('quote', [0, 108, 72], { fg: '@accent' });
                const quote = k.quote('quote', [qx, qw], 120, { size: 46, weight: 500, enter: 'up' });
                const y = k.bottom(quote) + 40;
                badge(k, 'user', [qx, y, 72], { group: k.group() });
                const name = k.heading('name', [qx + 96, 360], y + 8, { size: 20, weight: 700, level: 'h3' });
                k.copy('role', [qx + 96, 360], k.bottom(name) + 2, { size: 15, opacity: 70 });
                const height = y + 72 + 110;
                k.behind(k.shape('ellipse', [930, y - 16, 150, 150], { bg: '@accent', opacity: 25 }));
                return [k.done(height, { bg: '@ink', fg: '@paper' })];
            }
        },
        {
            id: 'testimonial_trio', cat: 'testimonials',
            build(label, page) {
                const k = kit('testimonial_trio', label, page), centre = { align: 'center' };
                const eyebrow = k.eyebrow('eyebrow', col(2, 8), 96, centre);
                const title = k.heading('title', col(1, 10), k.bottom(eyebrow) + 16, { ...centre, size: 52, weight: 800, enter: 'up' });
                const y0 = k.bottom(title) + 72;
                const quoteH = i => heightOf(lineCount(k.text('q' + i), 288, 19, EM.body), 19, 1.6);
                const body = Math.max(quoteH(1), quoteH(2), quoteH(3));
                const cardH = 32 + 40 + 24 + body + 24 + 24 + 22 + 2 + 20 + 32;
                let low = 0;
                [1, 2, 3].forEach(i => {
                    const [x, w] = col((i - 1) * 4, 4), main = i === 2, top = main ? y0 - 32 : y0, g = k.group();
                    const ink = main ? '@paper' : '@ink';
                    k.shape('rect', [x, top, w, cardH + (main ? 32 : 0)], main ?
                        { bg: '@accent', radius: 28, elevation: 'strong', group: g } : { ...tint, radius: 28, group: g });
                    k.icon('quote', [x + 32, top + 32, 40], { fg: main ? '@paper' : '@accent', group: g });
                    const text = k.copy('q' + i, [x + 32, w - 64], top + 96, { size: 19, fg: ink, group: g });
                    const name = k.heading('n' + i, [x + 32, w - 64], top + cardH + (main ? 32 : 0) - 32 - 22 - 2 - 20 - 6, { size: 17, weight: 700, level: 'h3', fg: ink, group: g });
                    const role = k.copy('r' + i, [x + 32, w - 64], k.bottom(name) + 2, { size: 14, fg: ink, opacity: 70, group: g });
                    low = Math.max(low, top + cardH + (main ? 32 : 0), k.bottom(role) + 32, k.bottom(text));
                });
                return [k.done(low + 100)];
            }
        },
        {
            id: 'prices_three', cat: 'prices',
            build(label, page) {
                const k = kit('prices_three', label, page), centre = { align: 'center' };
                const eyebrow = k.eyebrow('eyebrow', col(2, 8), 96, centre);
                const title = k.heading('title', col(1, 10), k.bottom(eyebrow) + 16, { ...centre, size: 52, weight: 800, enter: 'up' });
                const lead = k.copy('lead', col(3, 6), k.bottom(title) + 20, { ...centre, size: 18 });
                const y0 = k.bottom(lead) + 72, start = y0 + 28 + 40;
                const cards = ['basic', 'plus', 'pro'].map((id, i) => {
                    const [x, w] = col(i * 4, 4), main = i === 1, g = k.group(), ink = main ? '@paper' : '@ink';
                    const inner = [x + 32, w - 64];
                    const plan = k.eyebrow('plan_' + id, inner, start, main ? { fg: '@paper', opacity: 75, group: g } : { group: g });
                    const price = k.heading('price', inner, k.bottom(plan) + 12, { size: 64, weight: 800, fg: ink, group: g });
                    const period = k.copy('period', inner, k.bottom(price) + 4, { size: 15, fg: ink, opacity: 70, group: g });
                    const rule = k.rule(inner, k.bottom(period) + 20, { fg: ink, group: g });
                    const features = k.list(['f1', 'f2', 'f3', 'f4'], inner, k.bottom(rule) + 20, { size: 16, fg: ink, group: g });
                    const buy = k.button('choose', x + 32, k.bottom(features) + 28, main ? { w: w - 64, group: g, hover: 'lift' } :
                        { w: w - 64, cta: 'outline', fg: ink, group: g, hover: 'lift' });
                    return { x, w, main, g, end: k.bottom(buy) + 32 };
                });
                const end = Math.max(...cards.map(c => c.end));
                for (const c of cards) {
                    const rect = c.main ? [c.x, y0, c.w, end - y0 + 28] : [c.x, y0 + 28, c.w, end - y0 - 28];
                    k.behind(k.shape('rect', rect, c.main ? { bg: '@ink', radius: 28, elevation: 'strong', group: c.g } : { ...tint, radius: 28, group: c.g }));
                    if (c.main) {
                        k.shape('rect', [c.x + c.w - 32 - 132, y0 - 16, 132, 32], { bg: '@accent', radius: 16, group: c.g });
                        k.copy('badge', [c.x + c.w - 32 - 132, 132], y0 - 16 + 5, { size: 13, weight: 700, caps: true, tracking: 1, fg: '@paper', align: 'center', group: c.g });
                    }
                }
                return [k.done(end + 28 + 100)];
            }
        },
        {
            id: 'prices_offer', cat: 'prices',
            build(label, page) {
                const k = kit('prices_offer', label, page), [lx, lw] = col(0, 5), cx = 660, cw = 436, inner = [cx + 48, cw - 96];
                const eyebrow = k.eyebrow('eyebrow', [lx, lw], 104);
                const title = k.heading('title', [lx, lw], k.bottom(eyebrow) + 16, { size: 56, weight: 800, enter: 'up' });
                const lead = k.copy('lead', [lx, lw], k.bottom(title) + 20, { size: 18 });
                let y = k.bottom(lead) + 40;
                for (const id of ['b1', 'b2', 'b3']) {
                    k.icon('circle-check', [0, y, 32], { fg: '@accent' });
                    const row = k.copy(id, [52, lw - 52], y + 2, { size: 18, weight: 600 });
                    y = k.bottom(row) + 18;
                }
                const plan = k.eyebrow('plan', inner, 144, { fg: '@paper', opacity: 75, group: 1 });
                const price = k.heading('price', inner, k.bottom(plan) + 12, { size: 96, weight: 800, fg: '@paper', group: 1 });
                const period = k.copy('period', inner, k.bottom(price) + 4, { size: 16, fg: '@paper', opacity: 70, group: 1 });
                const rule = k.rule(inner, k.bottom(period) + 24, { fg: '@paper', group: 1 });
                const features = k.list(['f1', 'f2', 'f3', 'f4'], inner, k.bottom(rule) + 24, { size: 17, fg: '@paper', group: 1 });
                const buy = k.button('choose', cx + 48, k.bottom(features) + 32, { w: cw - 96, h: 56, hover: 'lift', group: 1 });
                const height = k.bottom(buy) + 48 - 96;
                k.behind(k.shape('rect', [cx, 96, cw, height], { bg: '@ink', radius: 32, elevation: 'strong', group: 1 }));
                k.behind(k.shape('rect', [cx - 14, 82, cw + 28, height + 28], { bg: '@accent', radius: 36, rot: 3 }));
                return [k.done(Math.max(y, 96 + height + 28) + 110)];
            }
        },
        {
            id: 'faq_split', cat: 'faq',
            build(label, page) {
                const k = kit('faq_split', label, page), [lx, lw] = col(0, 4), [rx, rw] = col(5, 7);
                const eyebrow = k.eyebrow('eyebrow', [lx, lw], 104);
                const title = k.heading('title', [lx, lw], k.bottom(eyebrow) + 16, { size: 48, weight: 800, enter: 'up' });
                const lead = k.copy('lead', [lx, lw], k.bottom(title) + 20, { size: 17 });
                const action = k.button('contact', 0, k.bottom(lead) + 32, { w: 210, hover: 'lift' });
                let y = 96;
                for (let i = 1; i <= 5; i++) {
                    k.rule([rx, rw], y, {});
                    const head = k.heading('q' + i, [rx, rw - 56], y + 30, { size: 24, weight: 600, level: 'h3' });
                    k.icon('plus', [rx + rw - 28, y + 32, 28], { fg: '@accent' });
                    const body = k.copy('a' + i, [rx, rw - 56], k.bottom(head) + 10, { size: 17, opacity: 80 });
                    y = k.bottom(body) + 30;
                }
                k.rule([rx, rw], y, {});
                k.cell([rx, 96, rw, y + 2 - 96]);
                return [k.done(Math.max(y + 2, k.bottom(action)) + 96)];
            }
        },
        {
            id: 'contact_split', cat: 'faq',
            build(label, page) {
                const k = kit('contact_split', label, page), [lx, lw] = col(0, 6), [rx, rw] = col(7, 5);
                const eyebrow = k.eyebrow('eyebrow', [lx, lw], 112, { fg: '@paper', opacity: 75 });
                const title = k.heading('title', [lx, lw], k.bottom(eyebrow) + 16, { size: 80, weight: 800, lineHeight: 100, enter: 'up' });
                const lead = k.copy('lead', col(0, 5), k.bottom(title) + 24, { size: 19 });
                const action = k.button('write', 0, k.bottom(lead) + 32, { w: 220, hover: 'lift' });
                let y = 112;
                [['mail', 'mail'], ['phone', 'phone'], ['map-pin', 'place']].forEach(([name, id]) => {
                    const g = k.group();
                    k.shape('rect', [rx, y, rw, 92], { bg: '@paper', opacity: 10, radius: 20, group: g });
                    badge(k, name, [rx + 18, y + 18, 56], { group: g });
                    const tag = k.eyebrow(id + '_label', [rx + 96, rw - 120], y + 16, { size: 12, fg: '@paper', opacity: 70, group: g });
                    k.copy(id, [rx + 96, rw - 120], k.bottom(tag) + 2, { size: 19, weight: 600, group: g });
                    y += 108;
                });
                const height = Math.max(y + 56, k.bottom(action) + 112);
                return [k.done(height, { bg: '@ink', fg: '@paper' })];
            }
        },
        {
            id: 'contact_location', cat: 'faq',
            build(label, page) {
                const k = kit('contact_location', label, page);
                k.photo([0, 64, 640, 520], { art: 5, radius: 28, filter: 'soft', enter: 'fade' });
                k.shape('rect', [520, 140, 600, 400], { bg: '@paper', radius: 28, elevation: 'strong', group: 1 });
                const eyebrow = k.eyebrow('eyebrow', [564, 512], 180, { group: 1 });
                const title = k.heading('title', [564, 512], k.bottom(eyebrow) + 12, { size: 44, weight: 800, group: 1 });
                const address = k.copy('address', [564, 512], k.bottom(title) + 16, { size: 18, group: 1 });
                const hours = k.copy('hours', [564, 512], k.bottom(address) + 14, { size: 16, opacity: 80, group: 1 });
                k.button('route', 564, 540 - 40 - 52, { w: 190, hover: 'lift', group: 1 });
                badge(k, 'map-pin', [484, 96, 72], { group: 2 });
                return [k.done(Math.max(648, k.bottom(hours) + 140))];
            }
        },
        {
            id: 'cta_wave', cat: 'cta',
            build(label, page) {
                const k = kit('cta_wave', label, page);
                k.shape('ellipse', [740, 44, 340, 340], { bg: '@paper', opacity: 10 });
                k.shape('ellipse', [920, 250, 184, 184], { bg: '@paper', opacity: 14 });
                const eyebrow = k.eyebrow('eyebrow', col(0, 6), 104, { fg: '@paper' });
                const title = k.heading('title', col(0, 8), k.bottom(eyebrow) + 16, { size: 84, weight: 800, lineHeight: 100, enter: 'up' });
                const y = k.bottom(title) + 36;
                const main = k.button('primary', 0, y, { w: 220, bg: '@paper', fg: '@ink', hover: 'lift' });
                k.button('secondary', 236, y, { w: 200, cta: 'outline' });
                return [k.done(k.bottom(main) + 150, { bg: '@accent', fg: '@paper', design: { fill2: '@ink', angle: 120, edgeShape: 'wave' } })];
            }
        },
        {
            id: 'cta_split', cat: 'cta',
            build(label, page) {
                const k = kit('cta_split', label, page), [rx, rw] = col(8, 4);
                const eyebrow = k.eyebrow('eyebrow', col(0, 6), 88, { fg: '@paper', opacity: 75 });
                const title = k.heading('title', col(0, 7), k.bottom(eyebrow) + 14, { size: 60, weight: 800, enter: 'up' });
                const lead = k.copy('lead', [rx, rw], 88, { size: 17 });
                const main = k.button('primary', rx, k.bottom(lead) + 24, { w: rw, h: 60, hover: 'lift' });
                const second = k.button('secondary', rx, k.bottom(main) + 12, { w: rw, h: 52, cta: 'outline' });
                k.behind(k.shape('arrow', [656, 88 + round((k.bottom(title) - 88) / 2) - 30, 88, 60], { bg: '@accent' }));
                // The dark band is the section background itself, so it joins its neighbours without a stripe.
                return [k.done(Math.max(k.bottom(title), k.bottom(second)) + 88, { bg: '@ink', fg: '@paper' })];
            }
        },
        {
            id: 'cta_band', cat: 'cta',
            build(label, page) {
                const k = kit('cta_band', label, page);
                const banner = B.makeBlock('banner', label);
                Object.assign(banner, { title: k.text('title'), label: k.text('primary'), href: '', accent: true, pad: 64, design: { enter: 'up' } });
                return [banner];
            }
        }
    ];

    for (const preset of presets) preset.free = preset.id !== 'hero_classic' && preset.id !== 'cta_band';
    const categories = ['hero', 'about', 'services', 'gallery', 'testimonials', 'prices', 'faq', 'cta'];

    window.HomepageStudioPresets = { list: presets, categories, lineCount, PITCH, GRID };
})();

/* Editor navigation, deterministic page checks and a portable multi-page download. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const esc = B.esc;
    const styleKeys = ['align','size','pad','bg','fg','radius','stacked','bold','italic','design'];

    function copy(block, page) {
        const used = new Set();
        B.walk(page, b => { if (b.anchor) used.add(b.anchor); });
        const result = structuredClone(block);
        const tree = { blocks: [result] };
        const rename = new Map();
        B.walk(tree, b => {
            if (!b.anchor) return;
            const name = b.anchor;
            let i = 1;
            while (used.has(b.anchor)) b.anchor = name + '-' + ++i;
            used.add(b.anchor);
            if (name !== b.anchor) rename.set('#' + name, '#' + b.anchor);
        });
        B.walk(tree, b => {
            for (const link of [b, ...(b.links || [])]) if (rename.has(link.href)) link.href = rename.get(link.href);
            for (const run of Object.values(b.marks || {}).flat()) if (rename.has(run[3])) run[3] = rename.get(run[3]);
        });
        return result;
    }

    function pasteStyle(from, to) {
        for (const key of styleKeys) {
            if (Object.hasOwn(from,key)) to[key] = structuredClone(from[key]);
            else delete to[key];
        }
        if (to.design && from.type !== to.type) {
            for (const key of ['layout','heading','ratio','stack','valign','visible']) delete to.design[key];
        }
    }

    function contrast(a,b) {
        const ratio = (B.luminance(a) + .05) / (B.luminance(b) + .05);
        return Math.max(ratio, 1 / ratio);
    }

    // Colour behind an item of a free section: the item's own fill, else the topmost fill that lies under its centre
    // (a shape or box), else the section or the paper. null when it cannot be known (photo, gradient).
    function backdrop(page, section, j) {
        const own = section.cols[0][j];
        if (own.bg || own.accent) return B.resolve(page, own.bg || page.accent);
        const r = own.f?.d;
        if (r) {
            const x = r[0] + r[2] / 2, y = r[1] + r[3] / 2;
            for (let k = j - 1; k >= 0; k--) {
                const o = section.cols[0][k], q = o.f?.d;
                if (!q || x < q[0] || x > q[0] + q[2] || y < q[1] || y > q[1] + q[3]) continue;
                if (o.type === 'image' || o.design?.fill2) return null;
                const fill = o.type === 'shape' ? (o.kind === 'line' ? '' : o.bg) : o.bg || (o.accent ? page.accent : '');
                if (fill) return B.resolve(page, fill);
            }
        }
        return B.resolve(page, section.bg || page.paper);
    }

    const bigImage = 400 * 1024;
    const headingTypes = ['heading', 'hero', 'split', 'banner'];

    // Findings that only exist in free sections: text too small on a phone, items outside the visible area.
    function checkFree(section, path, warn) {
        const F = window.HomepageStudioFree;
        if (!F) return;
        section.cols[0].forEach((item, j) => {
            const at = path + '.0.' + j;
            if (F.visibleAt(item, 'm')) {
                const sizes = F.roles(item.type).map(r => F.fontSize(item, 'm', r.role));
                if (sizes.length && Math.min(...sizes) < 12) warn('smallText', at, Math.min(...sizes) + ' px');
            }
        });
        for (const bp of F.BPS) {
            if (bp !== 'd' && F.mode(section, bp) !== 'manual') continue;
            const frame = F.frames(section, bp), ref = F.refWidth(section, bp), height = (section.h || {})[bp] || section.h.d;
            frame.rects.forEach((r, j) => {
                if (!r) return;
                const item = section.cols[0][j], wide = item.bleed === 'x' || item.bleed === 'all';
                if ((!wide && (r[0] < -2 || r[0] + r[2] > ref + 2)) || r[1] + r[3] > height + 2) warn('offscreen', path + '.0.' + j, bp);
            });
        }
    }

    const isExampleContact = href => /^mailto:(?:studio@example\.org|[^@\s?]+@[^@\s?]+\.example)(?:\?|$)/i.test(href);
    function replaceContacts(page, address) {
        if (!/^[^\s@<>?#]+@[^\s@<>?#]+\.[^\s@<>?#]+$/.test(address) || isExampleContact('mailto:' + address)) return false;
        const replace = href => 'mailto:' + address + href.slice(href.split('?')[0].length);
        B.walk(page, block => {
            for (const link of [block, ...(block.links || [])]) {
                if (!isExampleContact(link.href)) continue;
                if (link.label === link.href.slice(7).split('?')[0]) link.label = address;
                link.href = replace(link.href);
            }
            for (const run of Object.values(block.marks || {}).flat()) {
                if (isExampleContact(run[3])) run[3] = replace(run[3]);
            }
        });
        return true;
    }

    function check(page, names, limit) {
        const issues = [], anchors = new Set(), heads = [];
        function warn(key, path = '', detail = '') { issues.push({ key, path, detail }); }
        if (!page.title.trim()) warn('title');
        if (!page.description.trim()) warn('description');
        B.walk(page, (b, path) => {
            if (B.heading(b) === 'h1' && b.title.trim()) heads.push(path);
            if (!b.anchor) return;
            if (anchors.has(b.anchor) || !B.safeAnchor(b.anchor)) warn('anchor', path, b.anchor);
            anchors.add(b.anchor);
        });
        if (heads.length !== 1) warn('oneHeading', heads[1] || (page.blocks.length ? '0' : ''));
        let level = 0;
        B.walkRender(page, (b, path) => {
            if (!headingTypes.includes(b.type) || !b.title?.trim()) return;
            const next = Number(B.heading(b)[1]);
            if (level && next > level + 1) warn('headingOrder', path, 'h' + level + ' → h' + next);
            level = next;
        });
        B.walk(page, (b,path) => {
            if (b.type === 'free') checkFree(b, path, warn);
            for (const suffix of ['', '2', '3']) {
                if (!('src' + suffix in b)) continue;
                const src = b['src' + suffix];
                if (!src) warn('placeholder', path, suffix);
                else {
                    if (!b['alt' + suffix].trim()) warn('alt', path, suffix);
                    if (src.length * .75 > bigImage) warn('bigImage', path, Math.round(src.length * .75 / 1024) + ' KiB');
                }
            }
            if (b.type === 'icon' && b.href && !b.label.trim()) warn('alt', path, 'icon');
            const links = [...(b.links || [])].map(l => l.href);
            if ('href' in b && (b.type !== 'icon' || b.href)) links.push(b.href);
            for (const run of Object.values(b.marks || {}).flat()) if (run[3]) links.push(run[3]);
            for (const href of new Set(links)) {
                if (!href || !B.validLink(href) || isExampleContact(href) ||
                    (href.startsWith('#') && !anchors.has(href.slice(1))) ||
                    (B.filename.test(href) && !names.includes(href))) warn('href', path, href);
            }
            if (['button','hero','feature','price','contact'].includes(b.type) && !['outline','plain'].includes(b.design?.cta)) {
                const ratio = contrast(B.accentInk(page),B.resolve(page,page.accent));
                if (ratio < 4.5) warn('contrast',path,ratio.toFixed(2) + ' ∶ 1');
            }
            if (b.design?.layout === 'cover' || b.cols || !('text' in b || 'title' in b)) return;
            const free = B.inFree(page, path);
            const parent = path.includes('.') && page.blocks[Number(path.split('.')[0])];
            const fg = B.resolve(page, b.fg || (b.accent ? B.accentInk(page) : parent?.fg || page.ink));
            const bg = free ? backdrop(page, parent, Number(path.split('.')[2])) : B.resolve(page, b.bg || (b.accent ? page.accent : parent?.bg || page.paper));
            if (!bg) return;
            const ratio = contrast(fg,bg);
            if (ratio < ('text' in b ? 4.5 : 3)) warn('contrast',path,ratio.toFixed(2) + ' ∶ 1');
        });
        let bytes = 0;
        try {
            bytes = new TextEncoder().encode(B.serialize(page)).length;
            if (bytes > limit) warn('tooLarge');
        } catch { warn('invalid'); }
        return { issues, bytes };
    }

    // The layers tab belongs to HomepageStudioLayers; this wires the tabs and renders the checks panel.
    const size = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KiB' : (n / 1048576).toFixed(1) + ' MiB';
    const devices = { d: 'desktop', t: 'tablet', m: 'mobile' };
    function sidebar({ shell, label, state, jump, button, pictures, optimise, commit, canEdit }) {
        const panel = shell.querySelector('.hpb-library');
        const content = panel.querySelector('.hpb-list');
        const layers = panel.querySelector('.hpb-layers');
        const tabs = panel.querySelector('.hpb-tabs');
        const titles = ['blocks','outline','checks'];
        const names = { blocks: 'blocks', outline: 'layers', checks: 'checks' };
        const icons = ['M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
            'M3 4h18M3 8v11h5M3 12h5m4 0h9m-9 7h9', 'M21 12a9 9 0 1 1-9-9h2M8 11l4 4 9-10'];
        tabs.innerHTML = titles.map((key,i) => `<button type="button" data-tab="${key}" title="${esc(label(names[key]))}" aria-label="${esc(label(names[key]))}">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[i]}"/></svg></button>`).join('');
        let tab = 'blocks', last;
        // Findings read as short instructions; the generic field labels stay for the other places.
        const finding = (key, text) => {
            if (key === 'href') return label(isExampleContact(text) ? 'check_hrefExample' : 'check_href');
            if (key === 'alt') return label(text === 'icon' ? 'check_altIcon' : 'check_alt');
            return label(['title', 'description', 'anchor'].includes(key) ? 'check_' + key : key);
        };
        const detail = (key, text) => ['offscreen'].includes(key) ? label(devices[text]) : text;
        function refresh({ name, names: files, limit, other }) {
            last = { name, names: files, limit, other };
            panel.querySelector('h3').textContent = label(names[tab]);
            for (const el of tabs.children) el.setAttribute('aria-pressed',String(el.dataset.tab === tab));
            const blocks = tab === 'blocks';
            panel.querySelector('[data-search]').hidden = panel.querySelector('.hpb-blocks').hidden = !blocks;
            layers.hidden = tab !== 'outline';
            content.hidden = tab !== 'checks';
            if (tab !== 'checks') return;
            const report0 = check(state.page,files,limit), reports = [[name, report0], ...other];
            const pics = pictures?.(), heavy = pics && (pics.total > 307200 || report0.bytes > limit / 2);
            const contacts = canEdit() && report0.issues.some(issue => issue.key === 'href' && isExampleContact(issue.detail))
                ? `<form data-contacts><input type="email" required maxlength="254" aria-label="${esc(label('sec_contact_split_mail_label'))}"
                    placeholder="${esc(label('sec_contact_split_mail_label'))}"><button type="submit">${esc(label('check_hrefExample'))}</button></form>` : '';
            content.innerHTML = button('scan','✓','scan',true) + contacts + reports.map(([file,report]) => {
                const shrink = file === name && heavy ? `<button type="button" data-optimise><b>${esc(label('optimise'))}</b><small>${esc(label('imageSize'))} · ${size(pics.total)}</small></button>` : '';
                const warnings = shrink + report.issues.map(({ key,path,detail: text }) => {
                    const block = file === name && path ? label(B.locate(state.page,path).block.type) : '';
                    return `<button type="button" data-jump="${path}" data-file="${esc(file)}">
                        <b>${esc(finding(key,text))}</b><small>${esc([block,detail(key,text)].filter(Boolean).join(' · '))}</small></button>`;
                }).join('');
                return `<h4>${esc(file)} · ${Math.ceil(report.bytes / 1024)} KiB</h4>` + (warnings || `<p>✓ ${esc(label('passed'))}</p>`);
            }).join('');
        }
        tabs.addEventListener('click', e => {
            const key = e.target.closest('button')?.dataset.tab;
            if (!key) return;
            tab = key;
            refresh(last);
            content.scrollTop = 0;
        });
        content.addEventListener('submit', event => {
            event.preventDefault();
            const input = event.target.querySelector('input[type="email"]');
            if (!input || !canEdit()) return;
            commit(page => {
                if (!replaceContacts(page, input.value.trim())) {
                    input.setCustomValidity(label('check_hrefExample'));
                    input.reportValidity();
                    input.addEventListener('input', () => input.setCustomValidity(''), { once: true });
                }
            });
        });
        content.addEventListener('click', async e => {
            const run = e.target.closest('[data-optimise]');
            if (run) {
                run.disabled = true;
                try { await optimise(); } finally { if (last) refresh(last); }
                return;
            }
            const el = e.target.closest('[data-jump]');
            if (el) jump(el.dataset.jump, el.dataset.file);
        });
        return refresh;
    }

    // ZIP32, stored entries. Images are already compressed. Only flat, verified
    // builder filenames are accepted, and the caller bounds total bytes.
    function zip(files) {
        const table = Uint32Array.from({ length: 256 }, (_, n) => {
            for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
            return n;
        });
        const data = [], index = [];
        let offset = 0, size = 0;
        for (const [file, bytes] of files) {
            if (!B.filename.test(file)) throw new Error('invalid');
            const name = new TextEncoder().encode(file);
            let crc = -1;
            for (const v of bytes) crc = table[(crc ^ v) & 255] ^ (crc >>> 8);
            const record = new DataView(new ArrayBuffer(30));
            record.setUint32(0, 0x04034b50, true);
            record.setUint16(4, 20, true);
            record.setUint16(6, 0x800, true);
            record.setUint16(12, 33, true);
            record.setUint32(14, ~crc, true);
            record.setUint32(18, bytes.length, true);
            record.setUint32(22, bytes.length, true);
            record.setUint16(26, name.length, true);
            data.push(record,name,bytes);
            const dir = new DataView(new ArrayBuffer(46));
            dir.setUint32(0, 0x02014b50, true);
            dir.setUint16(4, 20, true);
            new Uint8Array(dir.buffer).set(new Uint8Array(record.buffer, 4), 6);
            dir.setUint32(42, offset, true);
            index.push(dir,name);
            offset += 30 + name.length + bytes.length;
            size += 46 + name.length;
        }
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true);
        end.setUint16(8, files.length, true);
        end.setUint16(10, files.length, true);
        end.setUint32(12, size, true);
        end.setUint32(16, offset, true);
        return new Blob([...data,...index,end], { type:'application/zip' });
    }
    window.HomepageStudioWorkspace = { sidebar, check, isExampleContact, replaceContacts, zip, copy, pasteStyle };
})();

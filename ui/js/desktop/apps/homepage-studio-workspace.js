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
        B.walk(page, (b,path) => {
            for (const suffix of ['', '2', '3']) {
                if (!('src' + suffix in b)) continue;
                if (!b['src' + suffix]) warn('placeholder', path, suffix);
                else if (!b['alt' + suffix].trim()) warn('alt', path, suffix);
            }
            const links = [...(b.links || [])].map(l => l.href);
            if ('href' in b) links.push(b.href);
            for (const run of Object.values(b.marks || {}).flat()) if (run[3]) links.push(run[3]);
            for (const href of new Set(links)) {
                if (!href || !B.validLink(href) || href === 'mailto:studio@example.org' ||
                    (href.startsWith('#') && !anchors.has(href.slice(1))) ||
                    (B.filename.test(href) && !names.includes(href))) warn('href', path, href);
            }
            if (['button','hero','feature','price','contact'].includes(b.type) && !['outline','plain'].includes(b.design?.cta)) {
                const ratio = contrast(B.accentInk(page),page.accent);
                if (ratio < 4.5) warn('contrast',path,ratio.toFixed(2) + ' ∶ 1');
            }
            if (b.design?.layout === 'cover' || b.cols || !('text' in b || 'title' in b)) return;
            const parent = path.includes('.') && page.blocks[Number(path.split('.')[0])];
            const fg = b.fg || (b.accent ? B.accentInk(page) : parent?.fg || page.ink);
            const bg = b.bg || (b.accent ? page.accent : parent?.bg || page.paper);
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

    function sidebar({ shell, label, state, jump, move, button }) {
        const panel = shell.querySelector('.hpb-library');
        const content = panel.querySelector('.hpb-list');
        const tabs = panel.querySelector('.hpb-tabs');
        const titles = ['blocks','outline','checks'];
        const icons = ['M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
            'M3 4h18M3 8v11h5M3 12h5m4 0h9m-9 7h9', 'M21 12a9 9 0 1 1-9-9h2M8 11l4 4 9-10'];
        tabs.innerHTML = titles.map((key,i) => `<button type="button" data-tab="${key}" title="${esc(label(key))}" aria-label="${esc(label(key))}">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[i]}"/></svg></button>`).join('');
        let tab = 'blocks', last, dragged = '';
        function refresh({ name, names, limit, other }) {
            last = { name, names, limit, other };
            const title = panel.querySelector('h3');
            title.textContent = label(tab);
            for (const el of tabs.children) el.setAttribute('aria-pressed',String(el.dataset.tab === tab));
            const blocks = tab === 'blocks';
            panel.querySelector('[data-search]').hidden = panel.querySelector('.hpb-blocks').hidden = !blocks;
            content.hidden = blocks;
            if (blocks) return;
            if (tab === 'outline') {
                let html = `<button type="button" data-jump="" aria-pressed="${!state.path}">${esc(name)}</button>`;
                B.walk(state.page, (b, path) => {
                    const text = b.title || b.value || b.text || b.label || b.caption || b.anchor || '';
                    const part = path.split('.');
                    const number = part.length === 3 ? (Number(part[1]) + 1) + ' · ' : '';
                    html += `<button type="button" data-jump="${path}" draggable="true" aria-pressed="${state.path === path}" class="${number ? 'is-child' : ''}">
                        <b>${number}${esc(label(b.type))}${b.design?.visible && b.design.visible !== 'all' ? ' ◐' : ''}</b>` +
                        (text ? `<small>${esc(text.slice(0,100))}</small>` : '') + '</button>';
                });
                content.innerHTML = html;
                return;
            }
            const reports = [[name, check(state.page,names,limit)], ...other];
            content.innerHTML = button('scan','✓','scan',true) + reports.map(([file,report]) => {
                const warnings = report.issues.map(({ key,path,detail }) => {
                    const block = file === name && path ? label(B.locate(state.page,path).block.type) : '';
                    return `<button type="button" data-jump="${path}" data-file="${esc(file)}">
                        <b>${esc(label(key))}</b><small>${esc([block,detail].filter(Boolean).join(' · '))}</small></button>`;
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
        content.addEventListener('click', e => {
            const el = e.target.closest('[data-jump]');
            if (el) jump(el.dataset.jump, el.dataset.file);
        });
        content.addEventListener('dragstart', e => {
            dragged = e.target.dataset.jump;
            if (dragged) e.dataTransfer.setData('application/x-aurago-outline',dragged);
        });
        function target(e) {
            const el = e.target.closest('[draggable]');
            if (!dragged || !el || el.dataset.jump === dragged) return;
            const path = el.dataset.jump.split('.');
            const index = Number(path.pop()), rect = el.getBoundingClientRect();
            if (path.length && B.columns(B.locate(state.page,dragged).block.type)) return;
            const after = e.clientY > rect.top + rect.height / 2;
            el.dataset.drop = after ? 'after' : 'before';
            e.preventDefault();
            return { path: path.join('.'), index: index + Number(after) };
        }
        function clear() { content.querySelectorAll('[data-drop]').forEach(el => delete el.dataset.drop); }
        content.addEventListener('dragover', e => { clear(); target(e); });
        content.addEventListener('dragleave', clear);
        content.addEventListener('dragend', () => { clear(); dragged = ''; });
        content.addEventListener('drop', e => {
            const to = target(e);
            if (to) move({ path: dragged, type: B.locate(state.page,dragged).block.type },to);
            dragged = '';
            clear();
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
    window.HomepageStudioWorkspace = { sidebar, check, zip, copy, pasteStyle };
})();

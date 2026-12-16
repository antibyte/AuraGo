/* Arrange: every model command of the Homepage Studio pro editor. Drops (C15), frame changes with
   materialize and notice, conversion of structured sections (C7), click insert (C12), order, group,
   lock, align, clipboard, keyboard shortcuts, context menu and the shortcut help.

   Rules: every public command is exactly one ed.commit (one undo step) and leaves a page that
   Blocks.serialize accepts. Moving an item never touches another item's frame. The only exception
   is the first manual change at tablet or phone: the automatic layout is written down first
   (F.materialize), so nothing else moves, and the notice 'madeManual' is shown. */
(function () {
    'use strict';

    const FREE_REJECT = ['inset', 'gap', 'ratio', 'valign', 'stack', 'layout', 'crop', 'shadow', 'tabletPad', 'mobilePad'];
    const NEW_KEYS = ['font', 'weight', 'caps', 'opacity', 'elevation', 'fill2', 'angle', 'glass', 'hover', 'enter', 'filter', 'mask',
        'edgeShape', 'minH', 'sticky', 'menu'];
    const ITEM_KEYS = ['f', 'rot', 'name', 'lock', 'group', 'bleed'];
    const HEAD_LED = ['heading', 'quote', 'stat', 'faq', 'feature', 'price', 'contact', 'banner'];
    const LEAF_ZERO = ['heading', 'text', 'list', 'steps', 'button', 'divider', 'image', 'gallery', 'faq'];
    const CONVERTIBLE = ['hero', 'split', 'banner', 'contact', 'gallery', 'heading', 'text', 'quote', 'list', 'steps', 'button',
        'divider', 'image', 'feature', 'price', 'stat', 'faq'];
    const VISIBLE = { dtm: 'all', dt: 'noMobile', tm: 'noDesktop', dm: 'noTablet', d: 'desktop', t: 'tablet', m: 'mobile' };
    const TEXT_KEYS = ['title', 'text', 'value', 'label', 'eyebrow', 'by'];
    const ALIGNS = ['left', 'hcenter', 'right', 'top', 'vmiddle', 'bottom'];
    const ALIGN_LABEL = { left: 'alignLeft', hcenter: 'alignCenter', right: 'alignRight', top: 'alignTop', vmiddle: 'alignMiddle', bottom: 'alignBottom' };

    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const round = Math.round;
    const pathOf = (P, j) => P + '.0.' + j;
    const arr = r => Array.isArray(r) ? r.slice() : r && typeof r === 'object' && 'x' in r ? [r.x, r.y, r.w, r.h] : null;
    const scaleRect = (r, sc) => r.map(v => round(sc === 1 ? v : v * sc));
    const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
    const hasClass = (el, name) => !!(el && el.classList && el.classList.contains && el.classList.contains(name));
    const matches = (el, sel) => !!(el && typeof el.matches === 'function' && el.matches(sel));

    function create(ed) {
        const B = ed.B || window.HomepageStudioBlocks;
        const F = ed.F || window.HomepageStudioFree;
        const St = ed.St || window.HomepageStudioStyle;
        const st = ed.state;
        const lab = key => ed.label(key);
        let rev = 0;
        if (ed.on) ed.on('commit', () => { rev++; });

        // F.convertible is the list of convertible types (a predicate is accepted too)
        const convertible = b => {
            if (!b) return false;
            const c = F.convertible;
            if (typeof c === 'function') { try { return !!(c(b) || c(b.type)); } catch (err) { return false; } }
            return (Array.isArray(c) ? c : CONVERTIBLE).includes(b.type);
        };
        const isFree = b => !!b && b.type === 'free';
        const isItem = b => !!b && B.itemTypes.includes(b.type);
        const bpNow = () => ed.bp();
        const freeW = () => clamp(round(st.page.width || 1120), 480, 1600);
        // an entered group is kept; the builder drops it when the new selection is no longer inside it
        const setSel = paths => { st.paths = paths; st.slot = ''; };
        const selectKeys = (paths, opts) => ed.select(paths, opts || {});

        // ---- selection context ---------------------------------------------------------------------
        function context() {
            const paths = st.paths || [];
            if (!paths.length || !st.page) return { kind: 'page' };
            const parts = paths.map(p => String(p).split('.').map(Number));
            const pg = st.page;
            if (parts.length === 1 && parts[0].length === 1) {
                const block = pg.blocks[parts[0][0]];
                return block ? { kind: 'section', P: parts[0][0], block, path: paths[0] } : { kind: 'page' };
            }
            const P = parts[0][0], section = pg.blocks[P];
            if (isFree(section) && parts.every(q => q.length === 3 && q[0] === P && q[1] === 0 && section.cols[0][q[2]])) {
                const idx = [...new Set(parts.map(q => q[2]))].sort((a, b) => a - b);
                return { kind: 'items', P, section, idx, items: idx.map(j => section.cols[0][j]), paths: idx.map(j => pathOf(P, j)) };
            }
            const last = paths[paths.length - 1];
            if (parts.length === 1 && parts[0].length === 3) {
                const loc = B.locate(pg, last);
                if (loc.block) return { kind: 'block', P, path: last, block: loc.block, loc };
            }
            return { kind: 'page' };
        }
        const contextName = path => {
            const n = String(path).split('.').length;
            return n === 1 ? 'section' : B.inFree(st.page, path) ? 'item' : 'column';
        };

        // ---- model helpers -------------------------------------------------------------------------
        // Removes design keys that the target context does not accept (plan A3, A13, B.1).
        function fit(b, context) {
            const d = b.design;
            if (!d) return b;
            if (context === 'item' && d.shadow && !d.elevation && St.allowed(b.type, 'item').has('elevation')) d.elevation = 'medium';
            const ok = St.allowed(b.type, context);
            for (const k of Object.keys(d)) {
                if (b.type === 'free' && k !== 'visible' && !NEW_KEYS.includes(k)) delete d[k];
                else if (NEW_KEYS.includes(k) && !ok.has(k)) delete d[k];
                else if (context === 'item' && FREE_REJECT.includes(k)) delete d[k];
            }
            if (!Object.keys(d).length) delete b.design;
            return b;
        }
        const strip = b => { for (const k of ITEM_KEYS) delete b[k]; return b; };
        const toItem = b => { strip(b); if (!isItem(b)) throw new Error('not an item'); return fit(b, 'item'); };
        const asItem = b => b.f && b.f.d ? fit(b, 'item') : toItem(b);
        const toColumn = b => { strip(b); return fit(b, 'column'); };
        // A block that was created for a free section gets its normal padding back outside one.
        const plain = b => {
            if (b.pad === 0 && LEAF_ZERO.includes(b.type)) b.pad = B.makeBlock(b.type, lab).pad;
            return b;
        };

        // Clone with unique anchors (and links that follow a renamed anchor), as Workspace.copy does.
        function copyBlock(block, pg) {
            const result = B.clone(block), used = new Set(), rename = new Map(), tree = { blocks: [result] };
            B.walk(pg, b => { if (b.anchor) used.add(b.anchor); });
            B.walk(tree, b => {
                if (!b.anchor) return;
                const name = b.anchor;
                let i = 1;
                while (used.has(b.anchor)) b.anchor = name + '-' + ++i;
                used.add(b.anchor);
                if (name !== b.anchor) rename.set('#' + name, '#' + b.anchor);
            });
            if (rename.size) B.walk(tree, b => {
                for (const link of [b, ...(b.links || [])]) if (rename.has(link.href)) link.href = rename.get(link.href);
                for (const run of Object.values(b.marks || {}).flat()) if (rename.has(run[3])) run[3] = rename.get(run[3]);
            });
            return result;
        }

        const freeGroup = (list, taken) => {
            let g = 1;
            while (list.some(it => it.group === g) || (taken && [...taken.values()].includes(g))) g++;
            return g;
        };
        const newFreeSection = h => {
            const s = B.makeBlock('free', lab);
            s.w = freeW();
            s.h = { d: clamp(h, 40, 6000) };
            return s;
        };
        // The section grows to hold rects (already scaled to the breakpoint's reference width).
        function grow(s, bp, rects) {
            if (!rects.length || (bp !== 'd' && F.mode(s, bp) !== 'manual')) return;
            const low = Math.max(...rects.map(r => r[1] + r[3]));
            s.h = s.h || {};
            s.h[bp] = F.height(Math.max(s.h[bp] || 0, low));
        }
        function visibleSet(b) { return F.BPS.filter(bp => F.visibleAt(b, bp)); }
        function setVisible(b, set) {
            const key = VISIBLE[set.join('')];
            if (key === 'all') {
                if (b.design) { delete b.design.visible; if (!Object.keys(b.design).length) delete b.design; }
            } else (b.design || (b.design = {})).visible = key;
        }
        function setFont(item, bp, value) {
            if (!F.roles(item.type).length) return;
            const d = item.design || (item.design = {}), n = round(value);
            if (bp === 't') d.tabletSize = clamp(n, 12, 120);
            else if (bp === 'm') d.mobileSize = clamp(n, 12, 96);
            else {
                const old = F.fontSize(item, 'd', 'main') || n, k = n / old;
                if (HEAD_LED.includes(item.type)) d.headingSize = clamp(n, 12, 144); else item.size = clamp(n, 10, 112);
                if (d.tabletSize) d.tabletSize = clamp(round(d.tabletSize * k), 12, 120);
                if (d.mobileSize) d.mobileSize = clamp(round(d.mobileSize * k), 12, 96);
            }
        }

        // ---- transaction ---------------------------------------------------------------------------
        // One ed.commit. An exception inside restores the blocks and the selection and reports 'invalid'.
        const selectionSections = () => [...new Set((st.paths || []).map(x => Number(String(x).split('.')[0])))].filter(P => isFree(st.page.blocks[P]));
        function tx(fn, opts, measured, touched) {
            const flags = { manual: false, measured: measured || new Map() };
            let error = null;
            const ok = ed.commit(p => {
                const backup = B.clone(p.blocks), sel = [st.paths.slice(), st.slot, st.group];
                try {
                    // the visible frames become the stored ones first, so a grown text never makes neighbours jump
                    if (ed.presettle) for (const P of touched || selectionSections()) if (isFree(p.blocks[P])) ed.presettle(p, P);
                    fn(p, flags);
                } catch (err) { error = err; p.blocks = backup; [st.paths, st.slot, st.group] = sel; }
            }, opts || {});
            if (error) { if (ed.reportError) ed.reportError(error); ed.message('invalid', true); return false; }
            if (ok && flags.manual) ed.notice('madeManual');
            return ok;
        }
        const measureItems = P => {
            try { return ed.live ? ed.live(P) : ed.canvas && ed.canvas.measureItems ? ed.canvas.measureItems(P) : null; } catch (err) { return null; }
        };
        // Real rects of an automatic section at this breakpoint, read before the commit (the DOM is still current).
        function premeasure(P, bp) {
            const m = new Map(), s = st.page.blocks[P];
            if (bp !== 'd' && isFree(s) && F.mode(s, bp) === 'auto') m.set(P, measureItems(P));
            return m;
        }
        // Inside a commit: writes the automatic layout of bp down. Returns the factor that converts rects of
        // the displayed (automatic) design space into the manual one (tablet changes its reference width).
        function prepare(s, P, bp, flags) {
            if (bp === 'd' || F.mode(s, bp) !== 'auto') return 1;
            const sc = bp === 't' ? F.REF.t / (s.w || 1) : 1;
            if (s.cols[0].length) { F.materialize(s, bp, flags.measured.get(P) || null); flags.manual = true; }
            return sc;
        }

        // ---- applyFrames ---------------------------------------------------------------------------
        // rects: Map<index, [x, y, w, h]> in the design space of the displayed breakpoint. opts.fonts: Map<index, px at bp>,
        // opts.rot: Map<index, degrees>, opts.merge: commit merge key.
        function applyFrames(P, rects, opts = {}) {
            const s = st.page && st.page.blocks[P];
            if (!isFree(s) || !ed.canEdit()) return false;
            const bp = opts.bp || bpNow();
            const entries = [...(rects && typeof rects.get === 'function' ? rects : new Map(Object.entries(rects || {})))].map(([j, r]) => [Number(j), arr(r)])
                .filter(([j, r]) => r && s.cols[0][j]);
            const fonts = [...(opts.fonts || [])], rot = [...(opts.rot || [])];
            if (!entries.length && !fonts.length && !rot.length) return false;
            return tx((p, flags) => {
                const sec = p.blocks[P], list = sec.cols[0], sc = prepare(sec, P, bp, flags), done = [];
                for (const [j, r] of entries) {
                    const q = scaleRect(r, sc);
                    F.setFrame(sec, j, bp, q);
                    done.push(sec.cols[0][j].f[bp]);
                }
                for (const [j, v] of fonts) if (list[j]) setFont(list[j], bp, v);
                for (const [j, v] of rot) {
                    if (!list[j]) continue;
                    const n = ((round(v) + 540) % 360) - 180;
                    if (n) list[j].rot = n; else delete list[j].rot;
                }
                grow(sec, bp, done);
            }, { merge: opts.merge || '', mode: opts.mode || '', amend: !!opts.amend }, premeasure(P, bp), [P]);
        }

        // ---- convert -------------------------------------------------------------------------------
        function buildSection(P) {
            const pg = st.page, b = pg.blocks[P];
            if (!b) return null;
            if (b.type === 'free') return b;
            if (!convertible(b) || !ed.canvas || !ed.canvas.measureOffscreen) {
                ed.message('convertNo', true);
                return null;
            }
            const maxW = Math.max(pg.width, ...pg.blocks.filter(isFree).map(s => s.w));
            const m = ed.canvas.measureOffscreen(pg, P, [Math.max(1280, maxW + 160), 768, 390]);
            const sec = m && m[0] ? F.toFree(b, pg, { d: m[0], t: m[1], m: m[2] }, { accentInk: B.accentInk, systemFont: Math.max(0, B.fonts.indexOf('system-ui, sans-serif')) }) : null;
            if (!sec) { ed.message('convertNo', true); return null; }
            fit(sec, 'section');
            sec.cols[0].forEach(it => fit(it, 'item'));
            return sec;
        }
        function convert(P) {
            if (!ed.canEdit() || !st.page.blocks[P] || isFree(st.page.blocks[P])) return false;
            const sec = buildSection(P);
            if (!sec) return false;
            const ok = tx(p => { p.blocks[P] = sec; setSel([String(P)]); }, { scroll: false });
            if (ok) ed.notice('converted');
            return ok;
        }

        // ---- make and insert -----------------------------------------------------------------------
        function make(type) {
            const b = B.makeBlock(type, lab);
            if (type === 'free') { b.w = freeW(); return b; }
            if (LEAF_ZERO.includes(type)) b.pad = 0;
            if (type === 'image') b.caption = '';
            return b;
        }
        const defSize = b => b.f && b.f.d ? [b.f.d[2], b.f.d[3]] : (F.defaults[b.type] || [320, 200]).slice();

        // Free spot near the visible part of the section (C12), else the plain F.findSpot.
        function spotNear(s, P, bp, w, h) {
            let view = null;
            try {
                const cv = ed.canvas, stage = ed.q && ed.q('.hpb-stage');
                if (stage && cv.field && cv.toPaper) {
                    const r = stage.getBoundingClientRect(), f = cv.field(P);
                    view = [(cv.toPaper(r.left, r.top).y - f.y0) / f.u, (cv.toPaper(r.right, r.bottom).y - f.y0) / f.u];
                }
            } catch (err) { view = null; }
            if (view && view[1] > view[0]) {
                const ref = F.refWidth(s, bp), rects = F.frames(s, bp).rects.filter(Boolean);
                const uniq = l => [...new Set(l)].sort((a, b) => a - b);
                const xs = uniq([0, ...rects.map(r => r[0] + r[2] + 24)].filter(x => x + w <= ref));
                const ys = uniq([24, round(view[0] + 24), ...rects.map(r => r[1] + r[3] + 24)]).filter(y => y >= view[0] && y + h <= view[1]);
                for (const y of ys) for (const x of xs) {
                    if (!rects.some(r => r[0] < x + w + 16 && r[0] + r[2] > x - 16 && r[1] < y + h + 16 && r[1] + r[3] > y - 16)) return [x, y];
                }
            }
            return F.findSpot(s, bp, w, h);
        }

        // Items into a free section at their own frames (paste) or at free spots (new). Inside a commit.
        function placeItems(p, flags, P, blocks, bp, frames) {
            const s = p.blocks[P], list = s.cols[0], paths = [], groups = new Map();
            prepare(s, P, bp, flags);
            const items = blocks.map(b => asItem(copyBlock(b, p)));
            let shift = [0, 0];
            if (frames) {
                const taken = r => list.some(o => o.f && o.f.d && o.f.d[0] === r[0] + shift[0] && o.f.d[1] === r[1] + shift[1]);
                for (let n = 0; n < 20 && items.some(it => it.f && it.f.d && taken(it.f.d)); n++) shift = [shift[0] + 16, shift[1] + 16];
            }
            const ds = items.map(it => (it.f && it.f.d ? it.f.d : [0, 0, ...defSize(it)]).slice());
            ds.forEach(r => { r[0] += shift[0]; r[1] += shift[1]; });
            let at = null;
            if (frames && bp !== 'd') {
                const x0 = Math.min(...ds.map(r => r[0])), y0 = Math.min(...ds.map(r => r[1]));
                const uw = Math.max(...ds.map(r => r[0] + r[2])) - x0, uh = Math.max(...ds.map(r => r[1] + r[3])) - y0;
                const k = F.refWidth(s, bp) / (s.w || 1), spot = spotNear(s, P, bp, round(uw * k), round(uh * k));
                at = ds.map(r => [spot[0] + round((r[0] - x0) * k), spot[1] + round((r[1] - y0) * k), Math.max(1, round(r[2] * k)), Math.max(1, round(r[3] * k))]);
            }
            items.forEach((it, k) => {
                let r = ds[k];
                if (!frames) { const w = r[2], h = r[3]; r = bp === 'd' && !list.length ? [round((s.w - w) / 2), 40, w, h] : [...spotNear(s, P, bp, w, h), w, h]; }
                else if (at) r = at[k];
                it.f = { d: [0, 0, r[2], r[3]] };
                F.adopt(it, { cols: [[]] }, s, bp, r, { groups });
                if (frames && bp !== 'd') it.f.d = ds[k].map(v => clamp(v, -4000, 12000));
                grow(s, 'd', [it.f.d]);
                grow(s, bp, [it.f[bp]]);
                paths.push(pathOf(P, list.length - 1));
            });
            return paths;
        }

        function insertBlocks(list, { section = false, frames = false } = {}) {
            if (!list.length || !ed.canEdit()) return false;
            const bp = bpNow(), c = context(), top = c.kind === 'page' ? -1 : c.P;
            const blocks = list.map(b => B.clone(b));
            const items = blocks.every(isItem);
            let first = '', ok;
            if (section || !items) {
                const at = top < 0 ? st.page.blocks.length : top + 1;
                ok = tx(p => {
                    let k = at;
                    for (const b of blocks) {
                        let blk = copyBlock(b, p);
                        if (B.itemOnly.includes(blk.type)) {
                            const sec = newFreeSection(160), f = defSize(blk);
                            blk = strip(blk);
                            blk.f = { d: [round((sec.w - f[0]) / 2), 40, f[0], f[1]] };
                            sec.h.d = clamp(Math.max(160, f[1] + 80), 40, 6000);
                            sec.cols[0].push(blk);
                            blk = sec;
                        } else if (blk.type !== 'free') { strip(blk); plain(blk); fit(blk, 'section'); }
                        p.blocks.splice(k++, 0, blk);
                    }
                    first = String(at);
                    setSel([first]);
                }, { scroll: true });
            } else if (!frames && st.slot && !blocks.some(b => B.itemOnly.includes(b.type)) && st.page.blocks[Number(String(st.slot).split('.')[0])] &&
                B.columns(st.page.blocks[Number(String(st.slot).split('.')[0])].type) > 1) {
                const [P, col] = String(st.slot).split('.').map(Number);
                ok = tx(p => {
                    const target = p.blocks[P].cols[col];
                    let at = target.length;
                    if (c.kind === 'block' && String(c.path).startsWith(st.slot + '.')) at = Number(c.path.split('.')[2]) + 1;
                    const paths = [];
                    blocks.forEach((b, k) => { target.splice(at + k, 0, plain(toColumn(copyBlock(b, p)))); paths.push(P + '.' + col + '.' + (at + k)); });
                    first = paths[0];
                    setSel(paths);
                    st.slot = P + '.' + col;
                }, { scroll: true });
            } else if (c.kind === 'items' || (c.kind === 'section' && isFree(c.block))) {
                const P = c.P;
                ok = tx((p, flags) => {
                    const paths = placeItems(p, flags, P, blocks, bp, frames);
                    first = paths[0];
                    setSel(paths);
                }, { scroll: true }, premeasure(P, bp));
            } else {
                const at = top < 0 ? st.page.blocks.length : top + 1;
                ok = tx(p => {
                    const s = newFreeSection(160);
                    s.w = freeW();
                    p.blocks.splice(at, 0, s);
                    const paths = [];
                    blocks.forEach(b => {
                        const it = asItem(copyBlock(b, p));
                        const [w, h] = defSize(it);
                        it.f = { d: frames && b.f && b.f.d ? b.f.d.slice() : s.cols[0].length ? [...F.findSpot(s, 'd', w, h), w, h] : [round((s.w - w) / 2), 40, w, h] };
                        s.cols[0].push(it);
                        s.h.d = clamp(Math.max(160, ...s.cols[0].map(o => o.f.d[1] + o.f.d[3] + 40)), 40, 6000);
                        paths.push(pathOf(at, s.cols[0].length - 1));
                    });
                    first = paths[0];
                    setSel(paths);
                }, { scroll: true });
            }
            if (ok && first && ed.canvas && ed.canvas.reveal) ed.canvas.reveal(first);
            return ok;
        }
        function insert(blocks, opts = {}) { insertBlocks(blocks, { section: !!opts.section }); }

        // ---- drop (C15) ----------------------------------------------------------------------------
        const findRect = (rects, keys, single) => {
            if (!rects) return null;
            const map = typeof rects.get === 'function', get = k => map ? (rects.has(k) ? rects.get(k) : rects.get(String(k))) : rects[k];
            for (const k of keys) { const r = arr(get(k)); if (r) return r; }
            const vals = map ? [...rects.values()] : Object.values(rects);
            return single && vals.length === 1 ? arr(vals[0]) : null;
        };
        // Which item of a converted section a role of the structured block turned into.
        function roleIndex(sec, role) {
            const its = sec.cols[0], nth = (type, n) => { let k = -1; return its.findIndex(it => it.type === type && ++k === n); };
            const i = ({ image: nth('image', 0), image2: nth('image', 1), image3: nth('image', 2), title: its.findIndex(it => it.type === 'heading'),
                eyebrow: its.findIndex(it => it.type === 'text' && it.design && it.design.caps), cta: its.findIndex(it => it.type === 'button'), label: its.findIndex(it => it.type === 'button'),
                text: its.findIndex(it => it.type === 'text' && !(it.design && it.design.caps)) })[role];
            return its.length === 1 || i == null || i < 0 ? 0 : i;
        }

        function dropFile(payload, target) {
            const pg = st.page, mark = rev, media = ed.media;
            const apply = src => {
                if (st.page !== pg || rev !== mark) return;
                if (target.kind === 'replace') {
                    tx(p => { B.locate(p, target.path).block['src' + (target.suffix || '')] = src; setSel([target.path]); });
                    return;
                }
                const img = make('image'), name = payload.file && payload.file.name ? payload.file.name.replace(/\.[^.]+$/, '') : '';
                img.src = src;
                img.alt = '';
                drop({ from: 'new', blocks: [img], section: false }, target);
            };
            if (payload.from === 'new') {
                const src = payload.blocks[0] && payload.blocks[0].src;
                if (!src) return false;
                apply(src);
                return true;
            }
            if (!media || !media.prepare || !payload.file) return false;
            Promise.resolve(media.prepare(payload.file)).then(apply, () => ed.message('pasteFailed', true));
            return true;
        }

        function drop(payload, target, opts = {}) {
            if (!payload || !target || !ed.canEdit() || !st.page) return false;
            if (payload.from === 'file' || target.kind === 'replace') return dropFile(payload, target);
            const dup = !!opts.duplicate, kind = target.kind, bp = target.bp || bpNow(), pg = st.page;
            if (!['free', 'convert', 'list', 'gap'].includes(kind)) return false;
            if (kind !== 'gap' && (payload.from === 'section' || (payload.from === 'new' && payload.section))) return false;
            // conversions and measurements need the DOM, so they happen before the commit
            const prepared = new Map();
            const need = P => { if (!prepared.has(P)) prepared.set(P, buildSection(P)); return prepared.get(P); };
            if (payload.from === 'virtual' && !need(payload.section)) return false;
            if (kind === 'convert' && !need(target.section)) return false;
            if (kind === 'free' && !isFree(pg.blocks[target.section])) return false;
            const measured = kind === 'free' ? premeasure(target.section, bp) : new Map();

            const pick = p => {
                if (payload.from === 'items' || payload.from === 'virtual') {
                    const from = p.blocks[payload.section];
                    if (!isFree(from)) throw new Error('payload');
                    const want = payload.from === 'virtual' ? [roleIndex(from, payload.role)] : payload.indices;
                    const idx = [...new Set(want)].filter(j => from.cols[0][j]).sort((a, b) => a - b);
                    if (!idx.length) throw new Error('payload');
                    return { type: 'items', Q: payload.section, from, idx, blocks: idx.map(j => from.cols[0][j]) };
                }
                if (payload.from === 'block') {
                    const loc = B.locate(p, payload.path);
                    if (!loc.block) throw new Error('payload');
                    return { type: 'block', loc, blocks: [loc.block] };
                }
                if (payload.from === 'new') return { type: 'new', blocks: payload.blocks.map(b => B.clone(b)) };
                if (payload.from === 'section') return { type: 'section', index: payload.index };
                throw new Error('payload');
            };
            // Detaches the picked blocks (unless duplicating) and returns the blocks to place.
            const take = g => {
                if (g.type === 'items') {
                    if (dup) return g.blocks.map(b => copyBlock(b, st.page));
                    for (let k = g.idx.length - 1; k >= 0; k--) g.from.cols[0].splice(g.idx[k], 1);
                    return g.blocks;
                }
                if (g.type === 'block') {
                    if (dup) return [copyBlock(g.blocks[0], st.page)];
                    g.loc.list.splice(g.loc.index, 1);
                    return g.blocks;
                }
                return g.blocks;
            };

            return tx((p, flags) => {
                for (const [i, sec] of prepared) if (sec) p.blocks[i] = sec;
                const g = pick(p);
                const sel = [];
                if (kind === 'free' || kind === 'convert') {
                    const P = target.section, s = p.blocks[P];
                    if (!isFree(s) || g.type === 'section') throw new Error('target');
                    const sc = prepare(s, P, bp, flags), rects = target.rects;
                    const rectOf = (keys, k) => {
                        const r = findRect(rects, keys, g.blocks.length === 1);
                        if (!r) throw new Error('rect');
                        return scaleRect(r, sc);
                    };
                    const done = [], groups = new Map();
                    if (g.type === 'items' && g.Q === P) {
                        const list = s.cols[0];
                        g.idx.forEach((j, k) => {
                            const r = rectOf([j], k);
                            if (!dup) { F.setFrame(s, j, bp, r); done.push(list[j].f[bp]); sel.push(pathOf(P, j)); return; }
                            const c = copyBlock(list[j], p);
                            if (c.group != null) { if (!groups.has(c.group)) groups.set(c.group, freeGroup(list, groups)); c.group = groups.get(c.group); }
                            delete c.lock;
                            list.push(c);
                            F.setFrame(s, list.length - 1, bp, r);
                            done.push(c.f[bp]);
                            sel.push(pathOf(P, list.length - 1));
                        });
                    } else {
                        const blocks = take(g);
                        blocks.forEach((b, k) => {
                            const r = rectOf(g.type === 'items' ? [g.idx[k]] : ['n' + k, k], k);
                            const it = g.type === 'items' ? b : toItem(b);
                            if (g.type !== 'items') it.f = { d: [0, 0, r[2], r[3]] };
                            F.adopt(it, { cols: [[]] }, s, bp, r, { groups });
                            done.push(it.f[bp]);
                            sel.push(pathOf(P, s.cols[0].length - 1));
                        });
                    }
                    grow(s, bp, done);
                } else if (kind === 'list') {
                    const [P, c] = String(target.slot).split('.').map(Number), host = p.blocks[P], col = host && host.cols && host.cols[c];
                    if (!col || isFree(host)) throw new Error('target');
                    let index = clamp(Number(target.index) || 0, 0, col.length);
                    if (g.type === 'block' && !dup && g.loc.list === col && g.loc.index < index) index--;
                    const blocks = take(g);
                    if (g.type === 'new') blocks.forEach(plain);
                    if (g.type === 'section' || blocks.some(b => B.itemOnly.includes(b.type) || b.type === 'free' || B.columns(b.type))) throw new Error('target');
                    blocks.forEach(toColumn);
                    col.splice(index, 0, ...blocks);
                    blocks.forEach((_, k) => sel.push(P + '.' + c + '.' + (index + k)));
                } else {
                    let at = clamp(Number(target.index) || 0, 0, p.blocks.length);
                    if (g.type === 'section') {
                        const blk = p.blocks[g.index];
                        if (!blk) throw new Error('payload');
                        if (dup) p.blocks.splice(at, 0, copyBlock(blk, p));
                        else { p.blocks.splice(g.index, 1); if (g.index < at) at--; p.blocks.splice(at, 0, blk); }
                        sel.push(String(at));
                    } else if (g.type === 'new' && payload.section) {
                        g.blocks.forEach((b, k) => {
                            let blk = copyBlock(b, p);
                            if (B.itemOnly.includes(blk.type)) {
                                const sec = newFreeSection(160), f = defSize(blk);
                                strip(blk);
                                blk.f = { d: [round((sec.w - f[0]) / 2), 40, f[0], f[1]] };
                                sec.h.d = clamp(Math.max(160, f[1] + 80), 40, 6000);
                                sec.cols[0].push(blk);
                                blk = sec;
                            } else if (blk.type !== 'free') { strip(blk); plain(blk); fit(blk, 'section'); }
                            p.blocks.splice(at + k, 0, blk);
                        });
                        sel.push(String(at));
                    } else {
                        // a new free section that holds the dropped items, relative positions kept
                        const blocks = take(g), W = freeW();
                        const ds = blocks.map(b => (g.type === 'items' && b.f && b.f.d ? b.f.d : [0, 0, ...defSize(b)]).slice());
                        const y0 = Math.min(...ds.map(r => r[1])), main = ds[ds.length - 1];
                        const x = Number.isFinite(target.x) ? clamp(round(target.x), -round(main[2] / 2), W - round(main[2] / 2)) :
                            g.type === 'items' ? main[0] : round((W - main[2]) / 2);
                        const dx = x - main[0];
                        const sec = newFreeSection(160), items = [];
                        blocks.forEach((b, k) => {
                            const it = g.type === 'items' ? b : toItem(b);
                            delete it.f;
                            it.f = { d: [clamp(ds[k][0] + dx, -4000, 5600), clamp(ds[k][1] - y0 + 40, 0, 12000), ds[k][2], ds[k][3]] };
                            sec.cols[0].push(it);
                            items.push(it.f.d);
                            sel.push(pathOf(at, k));
                        });
                        sec.h.d = clamp(Math.max(160, ...items.map(r => r[1] + r[3] + 40)), 40, 6000);
                        p.blocks.splice(at, 0, sec);
                    }
                }
                setSel(sel);
            }, { scroll: false }, measured, [...new Set([payload.section, target.section].filter(x => Number.isInteger(x)))]);
        }

        // ---- commands ------------------------------------------------------------------------------
        function frameRects(c, bp) {
            const fr = F.frames(c.section, bp), map = new Map(), live = measureItems(c.P);
            if (live) fr.rects = fr.rects.map((r, j) => r && live[j] ? live[j].map(round) : r);
            c.idx.forEach(j => { const it = c.section.cols[0][j]; if (fr.rects[j] && !it.lock && it.bleed !== 'all') map.set(j, fr.rects[j]); });
            return { fr, map };
        }
        function arrangeRects(how, axis) {
            const c = context();
            if (c.kind !== 'items') return false;
            const bp = bpNow(), { fr, map } = frameRects(c, bp), ks = [...map.keys()], cur = ks.map(j => map.get(j));
            let next;
            if (how === 'distribute') { if (ks.length < 3) return false; next = F.distribute(cur, axis); }
            else if (!ks.length) return false;
            else next = F.align(cur, how, ks.length === 1 ? [0, 0, fr.width, fr.height] : null);
            const out = new Map();
            ks.forEach((j, k) => { if (next[k].some((v, i) => v !== cur[k][i])) out.set(j, next[k]); });
            return applyFrames(c.P, out, { bp });
        }
        function nudge(arg) {
            const c = context();
            if (c.kind !== 'items' || !arg) return false;
            const bp = bpNow(), { map } = frameRects(c, bp), out = new Map();
            for (const [j, r] of map) {
                const n = [clamp(r[0] + (arg.dx || 0), -4000, 5600), clamp(r[1] + (arg.dy || 0), 0, 12000), r[2], r[3]];
                if (n[0] !== r[0] || n[1] !== r[1]) out.set(j, n);
            }
            return applyFrames(c.P, out, { bp, merge: 'nudge:' + c.paths.join() });
        }
        function order(how) {
            const c = context();
            if (c.kind !== 'items') return false;
            const list = c.section.cols[0], units = new Map(), chosen = new Set(c.idx);
            list.forEach((it, i) => {
                const key = it.group ? 'g' + it.group : 'i' + i, u = units.get(key) || units.set(key, { members: [], sel: false }).get(key);
                u.members.push(i);
                if (chosen.has(i)) u.sel = true;
            });
            let seq = [...units.values()];
            if (how === 'front') seq = seq.filter(u => !u.sel).concat(seq.filter(u => u.sel));
            else if (how === 'back') seq = seq.filter(u => u.sel).concat(seq.filter(u => !u.sel));
            else if (how === 'forward') for (let k = seq.length - 2; k >= 0; k--) { if (seq[k].sel && !seq[k + 1].sel) [seq[k], seq[k + 1]] = [seq[k + 1], seq[k]]; }
            else if (how === 'backward') for (let k = 1; k < seq.length; k++) { if (seq[k].sel && !seq[k - 1].sel) [seq[k], seq[k - 1]] = [seq[k - 1], seq[k]]; }
            else return false;
            const next = seq.flatMap(u => u.members);
            if (next.every((v, i) => v === i)) return false;
            return tx(p => {
                const s = p.blocks[c.P], old = s.cols[0];
                s.cols[0] = next.map(i => old[i]);
                setSel(c.idx.map(j => pathOf(c.P, next.indexOf(j))));
            });
        }
        function group(on) {
            const c = context();
            if (c.kind !== 'items') return false;
            if (!on) {
                if (!c.items.some(it => it.group != null)) return false;
                return tx(p => { p.blocks[c.P].cols[0].forEach((it, j) => { if (c.idx.includes(j)) delete it.group; }); });
            }
            if (c.items.length < 2) return false;
            return tx(p => {
                const list = p.blocks[c.P].cols[0], rest = list.filter((_, j) => !c.idx.includes(j)), g = freeGroup(rest);
                c.idx.forEach(j => { list[j].group = g; });
            });
        }
        function lock() {
            const c = context();
            if (c.kind !== 'items') return false;
            const all = c.items.every(it => it.lock);
            return tx(p => { c.idx.forEach(j => { const it = p.blocks[c.P].cols[0][j]; if (all) delete it.lock; else it.lock = true; }); });
        }
        function targets() {
            const c = context();
            if (c.kind === 'items') return { c, blocks: c.items };
            return c.kind === 'section' || c.kind === 'block' ? { c, blocks: [c.block] } : { c, blocks: [] };
        }
        function hide(arg) {
            const { c, blocks } = targets();
            if (!blocks.length) return false;
            const bp = ['d', 't', 'm'].includes(arg) ? arg : bpNow(), show = blocks.some(b => !F.visibleAt(b, bp));
            if (!show && blocks.some(b => visibleSet(b).filter(x => x !== bp).length === 0)) { ed.message('hideLast', true); return false; }
            const paths = c.kind === 'items' ? c.paths : [c.path];
            return tx(p => {
                paths.forEach(path => {
                    const b = B.locate(p, path).block, set = visibleSet(b).filter(x => x !== bp);
                    if (show) set.push(bp);
                    setVisible(b, F.BPS.filter(x => set.includes(x)));
                });
            });
        }
        function del() {
            const c = context();
            if (c.kind === 'items') {
                return tx(p => { const l = p.blocks[c.P].cols[0]; for (let k = c.idx.length - 1; k >= 0; k--) l.splice(c.idx[k], 1); setSel([String(c.P)]); });
            }
            if (c.kind === 'block') {
                return tx(p => {
                    const loc = B.locate(p, c.path);
                    loc.list.splice(loc.index, 1);
                    const parent = c.path.split('.').slice(0, 2).join('.');
                    setSel([loc.list[loc.index] ? parent + '.' + loc.index : loc.list.length ? parent + '.' + (loc.list.length - 1) : String(c.P)]);
                });
            }
            if (c.kind === 'section') {
                return tx(p => {
                    p.blocks.splice(c.P, 1);
                    setSel(p.blocks.length ? [String(Math.min(c.P, p.blocks.length - 1))] : []);
                });
            }
            return false;
        }
        function duplicate() {
            const c = context();
            if (c.kind === 'items') {
                return tx(p => {
                    const s = p.blocks[c.P], list = s.cols[0], sel = [], map = new Map();
                    for (const j of c.idx) {
                        const cl = copyBlock(list[j], p);
                        if (cl.group != null) { if (!map.has(cl.group)) map.set(cl.group, freeGroup(list, map)); cl.group = map.get(cl.group); }
                        delete cl.lock;
                        list.push(cl);
                        sel.push(pathOf(c.P, list.length - 1));
                        for (const bp of F.BPS) if (cl.f[bp]) {
                            const r = cl.f[bp];
                            if (cl.bleed !== 'all') F.setFrame(s, list.length - 1, bp, [r[0] + 16, r[1] + 16, r[2], r[3]]);
                            grow(s, bp, [cl.f[bp]]);
                        }
                    }
                    setSel(sel);
                });
            }
            if (c.kind === 'section' || c.kind === 'block') {
                const path = c.kind === 'section' ? String(c.P) : c.path;
                return tx(p => {
                    const loc = B.locate(p, path);
                    loc.list.splice(loc.index + 1, 0, copyBlock(loc.block, p));
                    setSel([B.keyOf(path.split('.').slice(0, -1).join('.'), loc.index + 1)]);
                }, { scroll: true });
            }
            return false;
        }
        function copy(quiet) {
            const c = context();
            if (c.kind === 'page') return false;
            const blocks = c.kind === 'items' ? c.items : [c.block];
            ed.clipboard.set({ kind: 'blocks', blocks: blocks.map(b => B.clone(b)), free: c.kind === 'items' });
            if (!quiet) ed.message('copied');
            return true;
        }
        function cut() { return copy(true) && del(); }
        function paste() {
            const cb = ed.clipboard.get();
            if (!cb) return false;
            if (cb.kind === 'style') return pasteStyle();
            return insertBlocks(cb.blocks, { frames: !!cb.free });
        }
        function copyStyle() {
            const c = context();
            if (c.kind === 'page') return false;
            ed.clipboard.set({ kind: 'style', block: B.clone(c.kind === 'items' ? c.items[c.items.length - 1] : c.block) });
            return true;
        }
        function pasteStyle() {
            const cb = ed.clipboard.get(), src = cb && (cb.kind === 'style' ? cb.block : cb.blocks && cb.blocks[0]);
            const { c, blocks } = targets();
            if (!src || !blocks.length) return false;
            const paths = c.kind === 'items' ? c.paths : [c.path];
            return tx(p => {
                for (const path of paths) {
                    const to = B.locate(p, path).block, free = to.type === 'free';
                    for (const k of free ? ['bg', 'fg', 'radius', 'design'] : ['align', 'size', 'pad', 'bg', 'fg', 'radius', 'stacked', 'bold', 'italic', 'design']) {
                        if (Object.hasOwn(src, k)) to[k] = B.clone(src[k]); else delete to[k];
                    }
                    if (to.design && src.type !== to.type) for (const k of ['layout', 'heading', 'ratio', 'stack', 'valign', 'visible']) delete to.design[k];
                    fit(to, contextName(path));
                }
            });
        }
        function selectAll() {
            const c = context(), s = c.kind === 'items' ? c.section : c.kind === 'section' && isFree(c.block) ? c.block : null;
            if (!s || !s.cols[0].length) return false;
            selectKeys(s.cols[0].map((_, j) => pathOf(c.P, j)), { focus: true });
            return true;
        }
        function selectParent() {
            const c = context();
            if (c.kind === 'items' || c.kind === 'block') selectKeys(String(c.P), { focus: true });
            else if (c.kind === 'section') selectKeys([], { focus: true });
            else return false;
            return true;
        }
        function fullFrames(s, it) {
            for (const bp of F.BPS) if (it.f[bp]) {
                const w = bp === 'd' ? s.w : F.REF[bp], h = Math.max(F.frames(s, bp).height, it.f[bp][3]);
                it.f[bp] = [0, 0, w, clamp(h, 1, 6000)];
            }
        }
        function bleed(arg) {
            const c = context();
            if (c.kind !== 'items' || !c.items.every(it => it.type === 'shape' || it.type === 'image')) return false;
            const mode = arg === 'x' || arg === 'all' ? arg : '';
            return tx(p => {
                const s = p.blocks[c.P];
                for (const j of c.idx) {
                    const it = s.cols[0][j];
                    if (!mode || it.bleed === mode) { delete it.bleed; continue; }
                    it.bleed = mode;
                    if (mode === 'all') { delete it.group; fullFrames(s, it); }
                    else for (const bp of F.BPS) if (it.f[bp]) it.f[bp] = [0, it.f[bp][1], bp === 'd' ? s.w : F.REF[bp], it.f[bp][3]];
                }
            });
        }
        function background() {
            const c = context();
            if (c.kind !== 'items' || c.items.length !== 1 || !['image', 'shape'].includes(c.items[0].type)) return false;
            if (c.items[0].bleed === 'all' && c.idx[0] === 0) return false;
            return tx(p => {
                const s = p.blocks[c.P], it = s.cols[0].splice(c.idx[0], 1)[0];
                it.bleed = 'all';
                delete it.group;
                fullFrames(s, it);
                s.cols[0].unshift(it);
                setSel([pathOf(c.P, 0)]);
            });
        }
        function auto(arg) {
            const c = context(), s = c.kind === 'items' ? c.section : c.kind === 'section' && isFree(c.block) ? c.block : null;
            const bp = ['t', 'm'].includes(arg) ? arg : bpNow();
            if (!s || bp === 'd' || F.mode(s, bp) !== 'manual') return false;
            return tx(p => {
                const sec = p.blocks[c.P];
                sec.cols[0].forEach(it => { delete it.f[bp]; });
                delete sec.h[bp];
            });
        }
        function editKey(b) {
            if (['list', 'steps'].includes(b.type)) return b.items && b.items.length ? '0' : null;
            return TEXT_KEYS.find(k => typeof b[k] === 'string' && (k !== 'label' || b.type === 'button' || b.type === 'contact')) || null;
        }
        function edit() {
            const c = context();
            if (c.kind === 'page' || (c.kind === 'items' && c.items.length !== 1)) return false;
            const b = c.kind === 'items' ? c.items[0] : c.block, key = editKey(b), path = c.kind === 'items' ? c.paths[0] : c.path;
            if (key == null || !ed.canvas || !ed.canvas.startEdit) return false;
            return ed.canvas.startEdit(path, key, { selectAll: true }) !== false;
        }
        function replaceImage() {
            const c = context(), b = c.kind === 'items' ? c.items[0] : c.block;
            if (!b || !('src' in b) || !ed.media || !ed.media.pick) return false;
            ed.media.pick({ path: c.kind === 'items' ? c.paths[0] : c.path, suffix: '' });
            return true;
        }
        function move(dir) {
            const c = context();
            if (c.kind !== 'section' && c.kind !== 'block') return false;
            const path = c.kind === 'section' ? String(c.P) : c.path, loc = B.locate(st.page, path), to = loc.index + (dir === 'up' ? -1 : 1);
            if (!loc.list[to]) return false;
            return tx(p => {
                const l = B.locate(p, path);
                [l.list[to], l.list[l.index]] = [l.list[l.index], l.list[to]];
                setSel([B.keyOf(path.split('.').slice(0, -1).join('.'), to)]);
            });
        }
        // Reading-order stops: free items, column children, other sections.
        function stops() {
            const out = [];
            st.page.blocks.forEach((b, P) => {
                let n = 0;
                if (isFree(b)) F.order(b).forEach(j => { out.push({ path: pathOf(P, j), P }); n++; });
                else if (B.columns(b.type) > 1) b.cols.forEach((col, ci) => col.forEach((_, j) => { out.push({ path: P + '.' + ci + '.' + j, P }); n++; }));
                if (!n) out.push({ path: String(P), P });
            });
            return out;
        }
        function step(back) {
            const c = context();
            if (c.kind === 'page') return false;
            const list = stops(), cur = c.kind === 'items' ? c.paths[c.paths.length - 1] : c.path, at = list.findIndex(x => x.path === cur);
            let to;
            if (at >= 0) to = list[at + (back ? -1 : 1)];
            else if (back) to = list.filter(x => x.P < c.P).pop();
            else to = list.find(x => x.P === c.P);
            if (!to) return false;
            selectKeys(to.path, { focus: true, scroll: true });
            return true;
        }

        const commands = { align: a => arrangeRects(a), distribute: a => arrangeRects('distribute', a === 'v' || a === 'y' ? 'y' : 'x'),
            order, group: () => group(true), ungroup: () => group(false), lock, hide, delete: del, duplicate, copy: () => copy(), cut, paste,
            copyStyle, pasteStyle, nudge, selectAll, selectParent, bleed, background, auto, edit, replaceImage, move,
            convert: () => { const c = context(); return c.kind === 'section' ? convert(c.P) : false; }, next: () => step(false), prev: () => step(true),
            help: () => { help(); return true; } };
        function run(cmd, arg) {
            if (!ed.canEdit() && cmd !== 'help') return false;
            const fn = commands[cmd];
            return fn ? !!fn(arg) : false;
        }

        // System clipboard: an image becomes an image item, plain text a text item (wire this to the shell's paste event).
        function systemPaste(e) {
            const data = e && e.clipboardData;
            if (!data || !ed.canEdit() || (e.composedPath && e.composedPath().some(el => el && (el.isContentEditable || matches(el, 'input,textarea,select'))))) return false;
            const file = [...(data.files || [])].find(f => /^image\/(png|jpe?g|webp)$/.test(f.type));
            if (file) {
                if (!ed.media || !ed.media.prepare) return false;
                e.preventDefault();
                const pg = st.page, mark = rev;
                Promise.resolve(ed.media.prepare(file)).then(src => {
                    if (st.page !== pg || rev !== mark) return;
                    const img = make('image');
                    img.src = src;
                    img.alt = '';
                    insertBlocks([img]);
                }, () => ed.message('pasteFailed', true));
                return true;
            }
            const text = String(data.getData('text/plain') || '').trim();
            if (!text || text.length > 60000) return false;
            e.preventDefault();
            const b = make('text');
            b.text = text;
            insertBlocks([b]);
            return true;
        }

        // ---- keyboard ------------------------------------------------------------------------------
        const typing = path => path.some(el => el && (el.isContentEditable || matches(el, 'input,textarea,select,[contenteditable]:not([contenteditable=false])')));
        const shielded = path => path.some(el => matches(el, '.hpb-menu,.hpb-help,[role=dialog],[role=menu]'));
        const inStage = path => path.some(el => hasClass(el, 'hpb-stage') || hasClass(el, 'hpb-paper') || hasClass(el, 'hpb-overlay') ||
            (el && typeof el.hasAttribute === 'function' && el.hasAttribute('data-block')));

        function keydown(e) {
            if (!e || e.isComposing || !ed.canEdit()) return false;
            const path = e.composedPath ? e.composedPath() : [e.target];
            if (typing(path) || shielded(path)) return false;
            if (ed.shell && path.length && !path.includes(ed.shell)) return false;
            if (ed.drag && ed.drag.active && ed.drag.active()) return false;
            const key = String(e.key || ''), k = key.length === 1 ? key.toLowerCase() : key, mod = e.ctrlKey || e.metaKey;
            const bracket = ['[', ']', '{', '}'].includes(key), stage = inStage(path), c = context();
            const handled = () => { e.preventDefault(); e.stopPropagation(); return true; };
            if (mod && e.altKey && !bracket) return false;           // AltGr produces characters
            if (mod) {
                if (bracket) {
                    if (c.kind !== 'items') return false;
                    const back = key === '[' || key === '{', big = e.shiftKey || key === '{' || key === '}';
                    run('order', big ? (back ? 'back' : 'front') : back ? 'backward' : 'forward');
                    return handled();
                }
                if (k === 'a' && !e.shiftKey) return stage && selectAll() ? handled() : false;
                if (k === 'c' && !e.shiftKey) return c.kind !== 'page' && copy() ? handled() : false;
                if (k === 'x' && !e.shiftKey) return c.kind !== 'page' && cut() ? handled() : false;
                if (k === 'v') {
                    // Plain Ctrl+V stays native: the builder's paste listener decides between the internal and the system clipboard.
                    if (!e.shiftKey || !ed.clipboard.get()) return false;
                    pasteStyle();
                    return handled();
                }
                if (k === 'd' && !e.shiftKey) return c.kind !== 'page' ? (duplicate(), handled()) : false;
                if (k === 'g') return c.kind === 'items' ? (group(!e.shiftKey), handled()) : false;
                if (k === 'l' && e.shiftKey) return c.kind === 'items' ? (lock(), handled()) : false;
                return false;
            }
            if (key === '?' && !e.altKey) { help(); return handled(); }
            if (!stage) return false;
            if (e.altKey) {
                if ((key === 'ArrowUp' || key === 'ArrowDown') && (c.kind === 'section' || c.kind === 'block')) { move(key === 'ArrowUp' ? 'up' : 'down'); return handled(); }
                return false;
            }
            if (key === 'Delete' || key === 'Backspace') return c.kind !== 'page' ? (del(), handled()) : false;
            if (key.startsWith('Arrow')) {
                if (c.kind !== 'items') return false;
                const n = e.shiftKey ? 10 : 1;
                nudge({ dx: key === 'ArrowLeft' ? -n : key === 'ArrowRight' ? n : 0, dy: key === 'ArrowUp' ? -n : key === 'ArrowDown' ? n : 0 });
                return handled();
            }
            if (key === 'Tab') return step(e.shiftKey) ? handled() : false;
            if (key === 'Enter') return !e.shiftKey && edit() ? handled() : false;
            if (key === 'Escape') {
                if (st.group && c.kind === 'items') { selectKeys(st.paths.slice(), { focus: true, group: '' }); return handled(); }
                if (c.kind === 'items' || c.kind === 'block') { selectKeys(String(c.P), { focus: true }); return handled(); }
                if (c.kind === 'section') { if (st.slot) selectKeys(c.path, { slot: '', focus: true }); else selectKeys([], { focus: true }); return handled(); }
            }
            return false;
        }

        // ---- context menu --------------------------------------------------------------------------
        const NAMES = { mod: isMac() ? '\u2318' : null, shift: isMac() ? '\u21e7' : null, alt: isMac() ? '\u2325' : null, up: '\u2191', down: '\u2193' };
        const LABELED = { mod: 'key_ctrl', shift: 'key_shift', del: 'key_delete', space: 'key_space', arrows: 'key_arrows', click: 'key_click', drag: 'key_drag' };
        const kname = t => NAMES[t] || (LABELED[t] ? lab(LABELED[t]) : t === 'alt' ? 'Alt' : t === 'esc' ? 'Esc' : t === 'tab' ? 'Tab' : t === 'enter' ? 'Enter' : t);
        // one combination as a list of key names; the same names feed the menu texts and the help dialog
        const combo = toks => toks.map(kname);
        const sc = (...toks) => combo(toks).join(isMac() ? '' : '+');
        // 'Ctrl+Shift+L' / 'Del' style ids to the localized text
        const TOKEN = { ctrl: 'mod', cmd: 'mod', shift: 'shift', alt: 'alt', del: 'del', delete: 'del', esc: 'esc', tab: 'tab', enter: 'enter', space: 'space' };
        const shortcut = id => sc(...String(id || '').split('+').map(t => TOKEN[t.toLowerCase()] || t));
        function menu(e, hit) {
            if (!ed.canEdit() || !ed.overlay || !ed.overlay.menu) return;
            if (e && e.preventDefault) e.preventDefault();
            if (hit && hit.path != null && hit.kind !== 'paper' && !st.paths.includes(hit.path)) ed.select(hit.path, { focus: true });
            else if (!hit || hit.kind === 'paper' || hit.path == null) { if (st.paths.length) ed.select([]); }
            const c = context(), bp = bpNow();
            const E = (key, label, cmd, extra) => Object.assign({ key, label: lab(label), run: () => run(cmd, extra && extra.arg) }, extra && extra.opts);
            const items = [], clip = !!ed.clipboard.get();
            const add = (...list) => items.push(...list);
            const sub = (key, label, list, extra) => Object.assign({ key, label: lab(label), items: list }, extra);
            if (c.kind === 'page') {
                add(E('paste', 'pasteHere', 'paste', { opts: { shortcut: sc('mod', 'V'), disabled: !clip } }),
                    { key: 'addFree', label: lab('free'), run: () => insertBlocks([make('free')], { section: true }) });
            } else {
                const block = c.kind === 'items' ? c.items[0] : c.block, many = c.kind === 'items' && c.items.length > 1;
                const textual = !many && editKey(block) != null, picture = !many && 'src' in block && !B.columns(block.type);
                if (textual) add(E('edit', 'editText', 'edit', { opts: { shortcut: sc('enter') } }));
                if (picture) add(E('replaceImage', 'replaceImage', 'replaceImage'));
                add(E('copy', 'copy', 'copy', { opts: { shortcut: sc('mod', 'C') } }), E('cut', 'cut', 'cut', { opts: { shortcut: sc('mod', 'X') } }),
                    E('paste', 'pasteHere', 'paste', { opts: { shortcut: sc('mod', 'V'), disabled: !clip } }),
                    E('duplicate', 'duplicate', 'duplicate', { opts: { shortcut: sc('mod', 'D') } }), E('delete', 'delete', 'delete', { opts: { shortcut: sc('del') } }));
                if (c.kind === 'items') {
                    add(sub('order', 'order', [E('front', 'bringToFront', 'order', { arg: 'front', opts: { shortcut: sc('mod', 'shift', ']') } }),
                        E('forward', 'bringForward', 'order', { arg: 'forward', opts: { shortcut: sc('mod', ']') } }),
                        E('backward', 'sendBackward', 'order', { arg: 'backward', opts: { shortcut: sc('mod', '[') } }),
                        E('back', 'sendToBack', 'order', { arg: 'back', opts: { shortcut: sc('mod', 'shift', '[') } })]));
                    const al = ALIGNS.map(a => E('align-' + a, ALIGN_LABEL[a], 'align', { arg: a }));
                    if (many) al.push(E('dist-h', 'distributeH', 'distribute', { arg: 'x', opts: { disabled: c.items.length < 3 } }),
                        E('dist-v', 'distributeV', 'distribute', { arg: 'y', opts: { disabled: c.items.length < 3 } }));
                    add(sub('align', 'align', al));
                    if (many) add(E('group', 'group', 'group', { opts: { shortcut: sc('mod', 'G') } }));
                    if (c.items.some(it => it.group != null)) add(E('ungroup', 'ungroup', 'ungroup', { opts: { shortcut: sc('mod', 'shift', 'G') } }));
                    add(E('lock', c.items.every(it => it.lock) ? 'unlock' : 'lock', 'lock', { opts: { shortcut: sc('mod', 'shift', 'L') } }));
                    if (!many && ['image', 'shape'].includes(block.type)) add(E('background', 'useAsBackground', 'background'));
                }
                add(E('hide', 'hideDevice', 'hide'));
                if (c.kind === 'section' && convertible(block)) add(E('convert', 'convert', 'convert'));
                if (c.kind === 'section' && isFree(block) && block.cols[0].length) add(E('selectAll', 'selectAll', 'selectAll', { opts: { shortcut: sc('mod', 'A') } }));
                if ((c.kind === 'section' || c.kind === 'block') && !(c.kind === 'section' && st.page.blocks.length < 2)) {
                    add(E('up', 'up', 'move', { arg: 'up', opts: { shortcut: sc('alt', 'up') } }), E('down', 'down', 'move', { arg: 'down', opts: { shortcut: sc('alt', 'down') } }));
                }
                if (bp !== 'd') {
                    const s = c.kind === 'items' ? c.section : isFree(block) ? block : null;
                    if (s && F.mode(s, bp) === 'manual') add(E('auto', 'backToAuto', 'auto'));
                }
                add(E('copyStyle', 'copyStyle', 'copyStyle'), E('pasteStyle', 'pasteStyle', 'pasteStyle', { opts: { shortcut: sc('mod', 'shift', 'V'), disabled: !clip } }));
                if (c.kind !== 'section') add(E('parent', 'selectParent', 'selectParent'));
            }
            ed.overlay.menu(items, e ? e.clientX : 0, e ? e.clientY : 0);
        }

        // ---- shortcut help -------------------------------------------------------------------------
        function help() {
            if (!ed.overlay || !ed.overlay.dialog || typeof document === 'undefined') return;
            const C = (...t) => t, M = 'mod';
            const groups = [
                ['help_g_select', [[[C('click')], 'help_select'], [[C('shift', 'click'), C(M, 'click')], 'help_multi'], [[C('drag')], 'help_marquee'],
                    [[C(M, 'A')], 'selectAll'], [[C('tab'), C('shift', 'tab')], 'help_tab'], [[C('esc')], 'help_escape']]],
                ['help_g_move', [[[C('drag')], 'help_drag'], [[C('alt', 'drag')], 'help_altdrag'], [[C('alt')], 'help_distance'], [[C('shift', 'drag')], 'help_axis'],
                    [[C(M, 'drag')], 'help_nosnap'], [[C('arrows')], 'help_nudge'], [[C('shift', 'arrows')], 'help_nudge10']]],
                ['help_g_edit', [[[C('enter')], 'editText'], [[C(M, 'C'), C(M, 'X'), C(M, 'V')], 'help_clip'], [[C(M, 'shift', 'V')], 'pasteStyle'],
                    [[C(M, 'D')], 'duplicate'], [[C('del')], 'delete']]],
                ['help_g_arrange', [[[C(M, 'G')], 'group'], [[C(M, 'shift', 'G')], 'ungroup'], [[C(M, ']'), C(M, '[')], 'help_order'],
                    [[C(M, 'shift', ']'), C(M, 'shift', '[')], 'help_orderEnd'], [[C(M, 'shift', 'L')], 'lock'], [[C('alt', 'up'), C('alt', 'down')], 'help_moveBlock']]],
                ['help_g_view', [[[C(M, 'Z'), C(M, 'shift', 'Z')], 'help_history'], [[C(M, 'S')], 'save'], [[C(M, '+'), C(M, '-'), C(M, '0')], 'help_zoom'],
                    [[C('space', 'drag')], 'help_pan'], [[C('?')], 'shortcuts']]]
            ];
            const node = document.createElement('div');
            node.className = 'hpb-help-groups';
            for (const [title, rows] of groups) {
                const sec = document.createElement('section'), h = document.createElement('h3'), dl = document.createElement('dl');
                h.textContent = lab(title);
                for (const [combos, text] of rows) {
                    const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
                    combos.forEach((toks, n) => {
                        if (n) dt.append(' / ');
                        for (const name of combo(toks)) { const kbd = document.createElement('kbd'); kbd.textContent = name; dt.appendChild(kbd); }
                    });
                    dd.textContent = lab(text);
                    row.append(dt, dd);
                    dl.appendChild(row);
                }
                sec.append(h, dl);
                node.appendChild(sec);
            }
            ed.overlay.dialog(node, { label: lab('shortcuts') });
        }

        return { drop, applyFrames, convert, make, insert, run, keydown, menu, help, paste: systemPaste, shortcut };
    }

    window.HomepageStudioArrange = { create };
})();

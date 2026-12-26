// Homepage Studio builder, pure modules: T1 (icons, snap, style), T2 (free layout core) and T3 (page model, validation,
// renderer). The modules are loaded with node:vm, as the browser loads them. Run: node scripts/test-homepage-builder.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const appsDir = fileURLToPath(new URL('../ui/js/desktop/apps/', import.meta.url));

// ---------------------------------------------------------------- T1: icons, snap, style
{

    const ctx = vm.createContext({ window: {}, encodeURIComponent, Number, Math, Object, Set, Map, JSON, String, Array });
    for (const f of ['icons', 'snap', 'style']) vm.runInContext(fs.readFileSync(appsDir + 'homepage-studio-' + f + '.js', 'utf8'), ctx, { filename: f });
    const { HomepageStudioIcons: Ic, HomepageStudioSnap: S, HomepageStudioStyle: St } = ctx.window;
    let n = 0;
    const ok = (name, fn) => { fn(); n++; console.log('PASS ' + name); };
    const jd = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));
    const frame = { w: 1000, h: 600 };

    ok('equal gap continues an existing gap on the right', () => {
        const targets = [{ x: 0, y: 100, w: 100, h: 50, id: 'a' }, { x: 150, y: 100, w: 100, h: 50, id: 'b' }];
        const r = S.move({ box: { x: 303, y: 100, w: 100, h: 50 }, targets, frame, t: 6 });
        assert.equal(r.dx, -3);
        assert.ok(r.gaps.length >= 2, 'new gap plus reference gap');
        assert.ok(r.gaps.some(g => g.axis === 'x' && g.from === 250 && g.to === 300));
        assert.ok(r.gaps.some(g => g.axis === 'x' && g.from === 100 && g.to === 150));
    });
    ok('equal gap continues to the left side', () => {
        const targets = [{ x: 400, y: 0, w: 100, h: 50 }, { x: 550, y: 0, w: 100, h: 50 }];
        const r = S.move({ box: { x: 247, y: 0, w: 100, h: 50 }, targets, frame, t: 6 });
        assert.equal(r.dx, 3);
    });
    ok('centred gap between two neighbours', () => {
        const targets = [{ x: 0, y: 200, w: 100, h: 40 }, { x: 600, y: 200, w: 100, h: 40 }];
        const r = S.move({ box: { x: 303, y: 200, w: 100, h: 40 }, targets, frame, t: 6 });
        assert.equal(r.dx, -3); // x* = (100 + 600 - 100) / 2 = 300
        assert.ok(r.gaps.some(g => g.from === 100 && g.to === 300) && r.gaps.some(g => g.from === 400 && g.to === 600));
    });
    ok('equal gaps on the y axis', () => {
        const targets = [{ x: 100, y: 0, w: 80, h: 100 }, { x: 100, y: 150, w: 80, h: 100 }];
        const r = S.move({ box: { x: 100, y: 304, w: 80, h: 100 }, targets, frame, t: 6 });
        assert.equal(r.dy, -4);
        assert.ok(r.gaps.every(g => g.axis === 'y'));
    });
    ok('an edge beats an equal-gap candidate at the same distance', () => {
        const targets = [{ x: 0, y: 0, w: 100, h: 50 }, { x: 150, y: 0, w: 100, h: 50 }, { x: 300, y: 400, w: 60, h: 20 }];
        const r = S.move({ box: { x: 304, y: 0, w: 100, h: 50 }, targets, frame, t: 6 });
        assert.equal(r.dx, -4);
        assert.equal(r.gaps.length, 0, 'edge candidate wins, so no gap markers');
        const g = S.move({ box: { x: 304, y: 0, w: 100, h: 50 }, targets: targets.slice(0, 2), frame, t: 6 });
        assert.equal(g.dx, -4);
        assert.ok(g.gaps.length > 0, 'without the edge the gap snap applies');
    });
    ok('nearest target wins ties', () => {
        const targets = [{ x: 500, y: 400, w: 50, h: 50, id: 'far' }, { x: 506, y: 60, w: 50, h: 50, id: 'near' }];
        assert.equal(S.move({ box: { x: 503, y: 0, w: 50, h: 50 }, targets, frame, t: 6 }).dx, 3);
    });
    ok('guides merge all aligned objects with the box', () => {
        const targets = [{ x: 300, y: 400, w: 50, h: 50 }, { x: 300, y: 60, w: 50, h: 50 }];
        const r = S.move({ box: { x: 303, y: 0, w: 50, h: 50 }, targets, frame, t: 6 });
        assert.equal(r.dx, -3);
        const g = r.guides.filter(x => x.axis === 'x' && x.pos === 300);
        assert.equal(g.length, 1);
        jd([g[0].from, g[0].to], [0, 450]);
    });
    ok('frame centre and edges snap, disabled and lock are honoured', () => {
        assert.equal(S.move({ box: { x: 448, y: 5, w: 100, h: 50 }, targets: [], frame, t: 6 }).dx, 2);
        assert.equal(S.move({ box: { x: 448, y: 5, w: 100, h: 50 }, targets: [], frame, t: 6 }).dy, -5);
        const d = S.move({ box: { x: 448, y: 5, w: 100, h: 50 }, targets: [], frame, t: 6, disabled: true });
        jd([d.dx, d.dy, d.guides.length], [0, 0, 0]);
        const l = S.move({ box: { x: 448, y: 5, w: 100, h: 50 }, targets: [], frame, t: 6, lock: 'x' });
        jd([l.dx, l.dy], [0, -5]);
    });
    ok('move is deterministic', () => {
        const o = { box: { x: 303, y: 100, w: 100, h: 50 }, targets: [{ x: 0, y: 100, w: 100, h: 50 }, { x: 150, y: 100, w: 100, h: 50 }], frame, t: 6 };
        assert.equal(JSON.stringify(S.move(o)), JSON.stringify(S.move(JSON.parse(JSON.stringify(o)))));
    });
    ok('resize keepRatio on a corner derives the other side from the ratio', () => {
        const r = S.resize({ rect: { x: 100, y: 100, w: 200, h: 100 }, handle: 'se', dx: 60, dy: 5, keepRatio: true, targets: [], frame, t: 6, min: 8 });
        jd(r.rect, { x: 100, y: 100, w: 260, h: 130 });
        const nw = S.resize({ rect: { x: 100, y: 100, w: 200, h: 100 }, handle: 'nw', dx: 20, dy: 0, keepRatio: true, targets: [], frame, t: 6 });
        jd(nw.rect, { x: 120, y: 110, w: 180, h: 90 }, 'opposite corner stays fixed');
    });
    ok('resize snaps to an edge and to an equal size', () => {
        const edge = S.resize({ rect: { x: 100, y: 100, w: 200, h: 100 }, handle: 'e', dx: 197, dy: 0, targets: [{ x: 500, y: 300, w: 10, h: 10 }], frame, t: 6 });
        assert.equal(edge.rect.w, 400);
        assert.ok(edge.guides.some(g => g.axis === 'x' && g.pos === 500));
        const size = S.resize({ rect: { x: 100, y: 100, w: 200, h: 100 }, handle: 'e', dx: 118, dy: 0, targets: [{ x: 600, y: 300, w: 320, h: 40 }], frame, t: 6 });
        assert.equal(size.rect.w, 320);
        jd(size.sizes, [{ axis: 'x', value: 320 }]);
    });
    ok('resize fromCenter, min size and disabled', () => {
        const c = S.resize({ rect: { x: 100, y: 100, w: 200, h: 100 }, handle: 'e', dx: 20, dy: 0, fromCenter: true, targets: [], frame, t: 6 });
        jd(c.rect, { x: 80, y: 100, w: 240, h: 100 });
        const m = S.resize({ rect: { x: 100, y: 100, w: 200, h: 100 }, handle: 'w', dx: 500, dy: 0, targets: [], frame, t: 6, min: 8 });
        jd([m.rect.x, m.rect.w], [292, 8]);
        const d = S.resize({ rect: { x: 100, y: 100, w: 200, h: 100 }, handle: 'e', dx: 99.6, dy: 0, targets: [{ x: 400, y: 0, w: 5, h: 5 }], frame, t: 6, disabled: true });
        assert.equal(d.rect.w, 300, 'raw rounded result, no snap to 400');
        assert.equal(d.guides.length, 0);
    });
    ok('distances', () => {
        const d = S.distances({ x: 0, y: 0, w: 100, h: 50 }, { x: 140, y: 10, w: 50, h: 20 }, frame);
        assert.ok(d.some(x => x.axis === 'x' && x.from === 100 && x.to === 140 && x.value === 40));
        assert.equal(S.distances({ x: 10, y: 20, w: 100, h: 50 }, null, frame).length, 4);
        const o = S.distances({ x: 0, y: 393, w: 99, h: 40 }, null, { x: -40, y: 0, w: 1000, h: 527 });
        assert.ok(o.some(x => x.axis === 'x' && x.from === -40 && x.to === 0 && x.value === 40), 'left edge offset');
        assert.ok(o.some(x => x.axis === 'x' && x.from === 99 && x.to === 960 && x.value === 861), 'right edge offset');
        assert.ok(o.some(x => x.axis === 'y' && x.to === 393 && x.value === 393));
    });

    const part = { part: '.sheet .part.b3', inner: '.sheet .part.b3>.inner' };
    const fonts = ['a', 'b'];
    const cssColor = c => c[0] === '@' ? 'var(--' + c.slice(1) + ')' : c;
    const sc = ctx2 => ctx2;
    ok('blockCSS is deterministic and compact', () => {
        const b = { type: 'hero', bg: '#101010', design: { elevation: 'medium', hover: 'lift', enter: 'up', fill2: '@accent', angle: 45, glass: true, weight: 700, caps: true, opacity: 85, mask: 'blob', filter: 'warm', edgeShape: 'wave', font: 1, minH: 400 } };
        const c = { edit: false, fonts, cssColor };
        const a1 = St.blockCSS(b, part, c), a2 = St.blockCSS(JSON.parse(JSON.stringify(b)), part, c);
        assert.equal(a1, a2);
        assert.ok(!/\n|\s{2}/.test(a1));
        assert.ok(a1.includes('linear-gradient(45deg,#101010,var(--accent))!important'));
        assert.ok(a1.includes('backdrop-filter:blur(16px)'));
        assert.ok(a1.includes('opacity:.85'));
        assert.ok(a1.includes('@media (hover:hover){') && a1.includes('translate:0 -6px'));
        assert.ok(a1.includes('@supports (animation-timeline:view()){@media (prefers-reduced-motion:no-preference){') && a1.includes('animation-range:entry 5% entry 60%'));
        assert.ok(a1.includes(':is(img,.art){filter:') && a1.includes('mask:url("data:image/svg+xml,'));
        assert.ok(!/\d\.\d{6}|NaN|undefined/.test(a1));
        assert.equal(St.blockCSS({ type: 'text', design: { heading: 'h2' } }, part, c), '', 'old keys produce no new CSS');
        assert.ok(St.blockCSS({ type: 'text', design: { caps: true, trackEm: 15 } }, part, c).includes('letter-spacing:.15em}'));
        assert.ok(!St.blockCSS({ type: 'text', design: { caps: true, trackEm: 15, tracking: 2 } }, part, c).includes('letter-spacing'), 'the px tracking wins');
    });
    ok('edit mode drops hover, enter and sticky but keeps looks', () => {
        const b = { type: 'nav', design: { sticky: true, hover: 'grow', enter: 'fade', elevation: 'soft', menu: 'burger' } };
        const live = St.blockCSS(b, part, { edit: false, fonts, cssColor });
        const edit = St.blockCSS(b, part, { edit: true, fonts, cssColor });
        assert.ok(live.includes('position:sticky;top:0;z-index:50;background:var(--paper)'));
        assert.ok(!/sticky|hover|animation/.test(edit) && edit.includes('box-shadow:') && edit.includes('.line>.links{display:none}'));
        assert.ok(!St.blockCSS({ type: 'nav', bg: '#fff', design: { sticky: true } }, part, { fonts, cssColor }).includes('background:'));
    });
    ok('globalCSS burger sheet and secret-word hygiene', () => {
        const g = St.globalCSS({ burger: true, enter: true });
        assert.ok(g.includes('width:44px;height:44px') && g.includes('left:0;right:0;top:100%') && g.includes('background:var(--paper)'));
        assert.equal(St.globalCSS({}), '');
        const all = g + St.blockCSS({ type: 'hero', design: { enter: 'zoom', hover: 'glow', edgeShape: 'curve' } }, part, { fonts, cssColor }) + St.shapeCSS('star') + St.shapeCSS('wave');
        assert.ok(!/(key|pin|token|auth|secret|password|credential)\s*[:=]/i.test(all), 'no scanner words');
        assert.ok(St.shapeCSS('triangle').startsWith('clip-path:polygon(') && St.shapeCSS('ellipse') === 'border-radius:50%');
        assert.ok(St.allowed('nav', 'section').has('menu') && !St.allowed('hero', 'item').size && St.allowed('shape', 'item').has('fill2'));
    });
    ok('edge shapes overlap the next section, enter animates the inner of top-level sections', () => {
        const b = { type: 'hero', design: { edgeShape: 'slant', elevation: 'soft', enter: 'up' } };
        const top = St.blockCSS(b, part, { fonts, cssColor, path: '2' });
        assert.ok(top.includes('z-index:38;clip-path:polygon('));
        assert.ok(top.includes(part.part + ':not(:last-child){padding-bottom:var(--edge);margin-bottom:calc(var(--edge)*-1)}'));
        assert.ok(!top.includes('z-index:1') && top.includes('@media (prefers-reduced-motion:no-preference){' + part.inner + '{animation-name:hs-up'));
        assert.ok(St.blockCSS(b, part, { fonts, cssColor }).includes('z-index:40;'));
        const nested = St.blockCSS({ type: 'text', design: { enter: 'fade' } }, part, { fonts, cssColor, path: '2.0.1' });
        assert.ok(nested.includes('no-preference){' + part.part + '{animation-name'));
        assert.ok(St.globalCSS({ enter: true }).startsWith('.sheet{overflow-x:clip}'));
    });
    ok('Ic.url and Ic.svg', () => {
        assert.ok(Ic.ids.length >= 150 && Ic.has('star') && Ic.has('undo-2') && !Ic.has('nope'));
        for (const id of Ic.ids) {
            const m = Ic.url(id).match(/^url\("(data:image\/svg\+xml,[^"]*)"\)$/);
            assert.ok(m, id);
            assert.ok(!/[<>"'#\s]/.test(m[1]), id + ' has unsafe characters');
        }
        const svg = Ic.svg('star', { size: 20 });
        assert.ok(svg.startsWith('<svg') && svg.includes('stroke="currentColor"') && svg.includes('width="20"') && svg.includes('aria-hidden="true"'));
        assert.equal(Ic.svg('nope'), '');
    });
    ok('Ic.url decodes to a valid 24px outline', () => {
        const svg = decodeURIComponent(Ic.url('house').match(/svg\+xml,([^"]*)/)[1]);
        assert.ok(svg.startsWith('<svg') && svg.includes("viewBox='0 0 24 24'") && svg.includes("stroke-width='2'"));
    });
    console.log('\n' + n + ' T1 groups passed');

}

// ---------------------------------------------------------------- T2: free layout core
{

    const ctx = vm.createContext({ window: {} });
    vm.runInContext(fs.readFileSync(appsDir + 'homepage-studio-free.js', 'utf8'), ctx, { filename: 'free.js' });
    const F = ctx.window.HomepageStudioFree;
    const J = v => JSON.parse(JSON.stringify(v)); // normalise cross-realm arrays

    let count = 0;
    const test = (name, fn) => { fn(); count++; console.log('ok   ' + name); };

    const item = (type, d, extra = {}) => ({ type, pad: 0, align: 'left', radius: 0, f: { d }, ...extra });
    const section = (list, extra = {}) => ({ type: 'free', pad: 0, align: 'left', radius: 0, w: 1120, h: { d: 520 }, cols: [list], ...extra });
    const blocks = css => ({ d: css.split('@container')[0], t: css.split('@container')[1], m: css.split('@container')[2] });
    const ints = v => typeof v === 'number' ? Number.isInteger(v) : Array.isArray(v) ? v.every(ints) : v && typeof v === 'object' ? Object.values(v).every(ints) : true;

    test('compile: exact tracks, minmax only on auto bottom rows, areas', () => {
        const s = section([item('heading', [0, 0, 560, 60]), item('text', [0, 80, 480, 110]), item('image', [600, 0, 420, 300])]);
        const fr = F.frames(s, 'd');
        const c = F.compile(fr.rects, fr.height, fr.width, s.cols[0], 'd');
        assert.deepEqual(J(c.cols), [480, 80, 40, 420, 100]);
        assert.deepEqual(J(c.rows), [60, 20, 110, 110, 220]);
        assert.deepEqual([...c.autoRows], [0, 2]);
        const d = blocks(F.sectionCSS(s, 3)).d;
        assert.ok(d.includes('grid-template-columns:calc(480*var(--u)) calc(80*var(--u)) calc(40*var(--u)) calc(420*var(--u)) calc(100*var(--u));'));
        assert.ok(d.includes('grid-template-rows:minmax(calc(60*var(--u)),auto) calc(20*var(--u)) minmax(calc(110*var(--u)),auto) calc(110*var(--u)) calc(220*var(--u))}'));
        assert.ok(d.includes('.sheet .b3>.inner>.field>.b3-0-2{grid-area:1/4/5/5;align-self:start;height:calc(300*var(--u));z-index:3}'));
        assert.ok(d.includes('.b3-0-0{grid-area:1/1/2/3;align-self:start;height:auto;z-index:1}'));
        assert.ok(d.startsWith('.sheet .b3>.inner>.field{--u:min(1px,calc((100cqw - 48px)/1120));margin-inline-start:calc((100cqw - 1120*var(--u))/2 + 0*var(--u));'));
    });

    test('compile: negative x gives minX < 0 and a leading track', () => {
        const s = section([item('shape', [-120, 20, 200, 100], { kind: 'rect' }), item('text', [100, 40, 300, 60])]);
        const fr = F.frames(s, 'd');
        const c = F.compile(fr.rects, fr.height, fr.width, s.cols[0], 'd');
        assert.equal(c.minX, -120);
        assert.deepEqual(J(c.cols).slice(0, 2), [120, 80]);
        assert.ok(F.sectionCSS(s, 0).includes('/2 + -120*var(--u))'));
    });

    test('compile: shape behind an auto item stretches, bleed items span the field', () => {
        const s = section([item('shape', [100, 100, 400, 300], { kind: 'rect' }), item('text', [120, 120, 360, 80]),
            item('shape', [0, 440, 1120, 40], { kind: 'rect', bleed: 'x' }), item('image', [0, 0, 10, 10], { bleed: 'all' })]);
        const fr = F.frames(s, 'd');
        const c = F.compile(fr.rects, fr.height, fr.width, s.cols[0], 'd');
        assert.equal(c.areas[0].align, 'stretch');
        assert.equal(c.areas[0].fixedH, null);
        assert.equal(c.areas[1].align, 'start');
        assert.equal(c.areas[2].bleed, 'x');
        assert.equal(c.areas[2].c1, 1);
        assert.equal(c.areas[2].c2, -1);
        assert.deepEqual(J({ ...c.areas[3] }), { r1: 1, c1: 1, r2: -1, c2: -1, align: 'stretch', fixedH: null, bleed: 'all' });
        assert.ok(!c.cols.includes(0));
        const css = F.sectionCSS(s, 1);
        assert.ok(css.includes('justify-self:start;width:100cqw;margin-inline-start:calc(-1*((100cqw - 1120*var(--u))/2 + 0*var(--u)))'));
    });

    test('order and flow: a text column beside a tall image stays together, image after it', () => {
        const s = section([item('image', [620, 0, 400, 600]), item('heading', [0, 0, 500, 80]), item('text', [0, 100, 500, 200]),
            item('button', [0, 320, 180, 52], { label: 'Go' })], { h: { d: 640 } });
        assert.deepEqual(J(F.order(s)), [1, 2, 3, 0]);
        const m = F.frames(s, 'm');
        const r = J(m.rects);
        assert.ok(r[1][1] < r[2][1] && r[2][1] < r[3][1] && r[3][1] + r[3][3] <= r[0][1]);
        assert.deepEqual(r[0].slice(0, 3).concat(r[0][3]), [0, r[0][1], 350, 438]); // 350*600/400 capped to 4:5
        assert.equal(m.width, 350);
        assert.equal(m.mode, 'auto');
    });

    test('flow: three small icons stay side by side, a decorative shape is hidden, a line is kept', () => {
        const s = section([item('heading', [100, 40, 600, 60]), item('icon', [100, 200, 48, 48]), item('icon', [170, 200, 48, 48]),
            item('icon', [240, 200, 48, 48]), item('shape', [700, 20, 100, 100], { kind: 'ellipse' }),
            item('shape', [0, 300, 300, 2], { kind: 'line' }), item('shape', [0, 400, 1120, 60], { kind: 'rect', bleed: 'x' })]);
        const f = F.flow(s), r = J(f.rects);
        assert.equal(r[1][1], r[2][1]);
        assert.equal(r[2][1], r[3][1]);
        assert.deepEqual([r[1][0], r[2][0], r[3][0]], [0, 70, 140]);
        assert.ok(r[3][0] + r[3][2] <= 350);
        assert.ok(f.hidden.has(4));
        assert.equal(r[4], null);
        assert.ok(r[5] && r[5][2] === 350 && r[6]);
        assert.ok(blocks(F.sectionCSS(s, 0)).m.includes('.b0-0-4{display:none}'));
    });

    test('flow: a centred button stays centred on the phone, a left one stays left', () => {
        const s = section([item('heading', [200, 20, 720, 80], { align: 'center' }), item('button', [470, 140, 180, 52]), item('button', [0, 240, 180, 52])]);
        const r = J(F.flow(s).rects);
        assert.deepEqual([r[1][0], r[1][2]], [85, 180]);
        assert.equal(r[2][0], 0);
    });

    test('flow: a parent surrounds its children with an inset of 16..24', () => {
        const s = section([item('shape', [100, 100, 600, 400], { kind: 'rect' }), item('heading', [120, 120, 300, 60]), item('text', [120, 200, 560, 200])]);
        const r = J(F.flow(s).rects);
        assert.deepEqual([r[0][0], r[0][2]], [0, 350]);
        assert.equal(r[1][0], 20);
        assert.equal(r[1][2], 310);
        assert.equal(r[1][1], r[0][1] + 20);
        const inset = r[0][1] + r[0][3] - (r[2][1] + r[2][3]);
        assert.ok(inset >= 16 && inset <= 24, 'bottom inset ' + inset);
        const wide = section([item('shape', [100, 100, 600, 400], { kind: 'rect' }), item('text', [110, 110, 300, 60])]);
        const w = J(F.flow(wide).rects);
        assert.equal(w[1][0], 16);
    });

    test('frames: manual mobile appends an item without a frame; manual tablet appends scaled', () => {
        const s = section([item('heading', [0, 0, 500, 60]), item('text', [0, 80, 500, 100]), item('button', [0, 200, 180, 52])]);
        s.cols[0][0].f.m = [10, 0, 330, 40];
        s.cols[0][1].f.m = [10, 60, 330, 100];
        assert.equal(F.mode(s, 'm'), 'manual');
        assert.equal(F.mode(s, 't'), 'auto');
        assert.equal(F.refWidth(s, 't'), 1120);
        const m = F.frames(s, 'm');
        assert.deepEqual(J(m.rects), [[10, 0, 330, 40], [10, 60, 330, 100], [0, 184, 180, 52]]);
        assert.equal(m.height, 260);
        assert.equal(m.width, 350);
        s.cols[0][1].f.t = [0, 80, 700, 100];
        const t = F.frames(s, 't');
        assert.deepEqual(J(t.rects), [[0, 204, 321, 39], [0, 80, 700, 100], [0, 267, 116, 33]]);
        assert.equal(t.width, 720);
        assert.equal(t.height, 324);
    });

    test('fontSize follows the formulas', () => {
        const h = { type: 'heading' };
        assert.deepEqual([F.fontSize(h, 'd'), F.fontSize(h, 't'), F.fontSize(h, 'm')], [44, 36, 30]);
        const big = { type: 'heading', design: { heading: 'h1', headingSize: 80 } };
        assert.deepEqual([F.fontSize(big, 'd'), F.fontSize(big, 't'), F.fontSize(big, 'm')], [80, 62, 48]);
        const fixed = { type: 'heading', design: { headingSize: 80, tabletSize: 40, mobileSize: 28 } };
        assert.deepEqual([F.fontSize(fixed, 't'), F.fontSize(fixed, 'm')], [40, 28]);
        const t = { type: 'text' };
        assert.deepEqual([F.fontSize(t, 'd'), F.fontSize(t, 't'), F.fontSize(t, 'm')], [17, 16, 17]);
        assert.equal(F.fontSize({ type: 'stat', size: 20 }, 'd', 'body'), 20);
        assert.equal(F.fontSize({ type: 'quote' }, 'd', 'cite'), 15);
        assert.equal(F.fontSize({ type: 'feature' }, 'd'), 30);
        const s = section([item('heading', [0, 0, 500, 60]), item('text', [0, 80, 500, 100])]);
        const css = F.sectionCSS(s, 2);
        assert.ok(css.includes('.sheet .b2>.inner>.field>.b2-0-0>.inner :is(h1,h2,h3){font-size:max(calc(44*var(--u)),26px)}'));
        assert.ok(css.includes('.b2-0-1>.inner p{font-size:max(calc(17*var(--u)),15px)}'));
        assert.ok(css.includes('.b2-0-0>.inner :is(h1,h2,h3){font-size:max(calc(30*var(--u)),18px)}'));
    });

    test('materialize keeps flow-hidden items hidden and scales tablet frames', () => {
        const s = section([item('heading', [0, 0, 560, 60]), item('shape', [600, 10, 100, 100], { kind: 'ellipse' })]);
        F.materialize(s, 'm');
        assert.deepEqual(J(s.cols[0][1].f.m), [0, 0, 1, 1]);
        assert.equal(s.cols[0][1].design.visible, 'noMobile');
        assert.ok(F.visibleAt(s.cols[0][1], 'd') && F.visibleAt(s.cols[0][1], 't') && !F.visibleAt(s.cols[0][1], 'm'));
        assert.equal(F.frames(s, 'm').rects[1], null);
        assert.equal(F.mode(s, 'm'), 'manual');
        F.materialize(s, 't');
        assert.equal(s.cols[0][0].f.t[2], 360);
        assert.equal(F.refWidth(s, 't'), 720);
        assert.ok(s.h.t > 0 && s.h.m > 0);
        const only = section([item('shape', [600, 10, 100, 100], { kind: 'ellipse', design: { visible: 'mobile' } })]);
        F.materialize(only, 'm');
        assert.equal(only.cols[0][0].design.visible, 'mobile');
    });

    test('adopt across sections on desktop and on mobile', () => {
        const a = item('text', [10, 10, 100, 40], { group: 2 });
        a.f.t = [0, 0, 1, 1]; a.f.m = [0, 0, 1, 1];
        const from = section([a]), to = section([item('image', [0, 0, 400, 100], { group: 2 })]);
        F.adopt(a, from, to, 'd', [50, 60, 100, 40]);
        assert.equal(from.cols[0].length, 0);
        assert.equal(to.cols[0].at(-1), a);
        assert.deepEqual(J(a.f), { d: [50, 60, 100, 40] });
        assert.notEqual(a.group, 2);
        const b = item('button', [10, 10, 120, 44]);
        const from2 = section([b]), to2 = section([item('image', [0, 0, 400, 100])]);
        F.adopt(b, from2, to2, 'm', [20, 500, 120, 44]);
        assert.equal(F.mode(to2, 'm'), 'manual');
        assert.deepEqual(J(to2.cols[0][0].f.m), [0, 0, 350, 88]);
        assert.deepEqual(J(b.f.m), [20, 500, 120, 44]);
        assert.deepEqual(J(b.f.d), [64, 124, 120, 44]);
        assert.ok(to2.h.d >= 168);
        assert.ok(!('t' in b.f));
    });

    test('findSpot never overlaps and align/distribute/groupScale are exact', () => {
        const s = section([item('text', [0, 24, 300, 100]), item('text', [324, 24, 300, 100])]);
        const spot = F.findSpot(s, 'd', 200, 100);
        assert.deepEqual(J(spot), [648, 24]);
        const full = section([item('text', [0, 24, 1100, 100]), item('text', [0, 148, 1100, 100])]);
        const [x, y] = F.findSpot(full, 'd', 400, 80);
        assert.ok(!full.cols[0].some(it => { const r = it.f.d; return r[0] < x + 400 + 16 && r[0] + r[2] > x - 16 && r[1] < y + 80 + 16 && r[1] + r[3] > y - 16; }));
        assert.deepEqual(J(F.findSpot(full, 'd', 400, 80)), [0, 272]);
        const rs = [[0, 0, 100, 50], [150, 20, 100, 50], [400, 40, 100, 60]];
        assert.deepEqual(J(F.distribute(rs, 'x')).map(r => r[0]), [0, 200, 400]);
        assert.deepEqual(J(F.align(rs, 'right')).map(r => r[0]), [400, 400, 400]);
        assert.deepEqual(J(F.align(rs, 'vmiddle', [0, 0, 500, 200])).map(r => r[1]), [75, 75, 70]);
        assert.deepEqual(J(F.align([[10, 10, 20, 20]], 'hcenter', { x: 0, y: 0, w: 100, h: 100 })), [[40, 10, 20, 20]]);
        assert.deepEqual(J(F.groupScale([[10, 10, 20, 20], [30, 10, 20, 20]], [10, 10, 40, 20], [10, 10, 80, 40])), [[10, 10, 40, 40], [50, 10, 40, 40]]);
    });

    test('order: slight overlaps between a band and a circle still give reading order', () => {
        const s = section([item('shape', [0, 520, 1120, 120], { kind: 'rect', bleed: 'x' }), item('shape', [560, 40, 560, 500], { kind: 'ellipse' }),
            item('image', [620, 60, 440, 440]), item('text', [0, 60, 300, 24]), item('heading', [0, 100, 500, 100]),
            item('text', [0, 220, 500, 100]), item('button', [0, 350, 190, 52])], { h: { d: 640 } });
        assert.deepEqual(J(F.order(s)), [3, 4, 5, 6, 1, 2, 0]);
    });

    test('flow: badges and tiles keep their shape, a row of tiles stays side by side', () => {
        const s = section([item('heading', [100, 40, 600, 60]),
            item('shape', [100, 200, 64, 64], { kind: 'ellipse' }), item('text', [108, 218, 48, 28]),
            item('shape', [100, 400, 64, 64], { kind: 'rect' }), item('icon', [116, 416, 32, 32]),
            item('shape', [180, 400, 64, 64], { kind: 'rect' }), item('icon', [196, 416, 32, 32]),
            item('shape', [260, 400, 64, 64], { kind: 'rect' }), item('icon', [276, 416, 32, 32])]);
        const r = J(F.flow(s).rects);
        assert.deepEqual([r[1][2], r[1][3]], [64, 64]);
        assert.deepEqual(r[2], [r[1][0] + 8, r[1][1] + 18, 48, 28]);
        assert.equal(r[3][1], r[5][1]);
        assert.equal(r[5][1], r[7][1]);
        assert.deepEqual([r[3][0], r[5][0], r[7][0]], [0, 80, 160]);
        assert.deepEqual(r[4], [r[3][0] + 16, r[3][1] + 16, 32, 32]);
        assert.deepEqual([r[3][2], r[3][3]], [64, 64]);
    });

    const measure = (width, h, roles) => ({ width, h, roles });
    const page = { width: 1120, paper: '#faf8f2', ink: '#1d352f', accent: '#b74528', autoInk: true };

    test('toFree: hero gives integer frames at three widths', () => {
        const hero = { type: 'hero', pad: 48, align: 'left', radius: 8, eyebrow: 'Atelier', title: 'Hello', text: 'Body', label: 'Go', href: '#a',
            src: '', alt: 'x', marks: { title: [[0, 2, 1, '', '']] }, design: { lineHeight: 110, focal: 30 } };
        const m = {
            d: measure(1280, 600.4, { eyebrow: { rect: [80, 100, 300, 20], fontSize: 12 }, title: { rect: [80, 130, 500, 160.5], fontSize: 64 },
                text: { rect: [80, 300, 500, 80], fontSize: 17 }, cta: { rect: [80, 400, 150, 48.2], fontSize: 15 }, image: { rect: [680, 60, 520, 480] } }),
            t: measure(768, 800, { eyebrow: { rect: [24, 40, 300, 20], fontSize: 12 }, title: { rect: [24.4, 70, 600, 100], fontSize: 36.2 },
                text: { rect: [24, 180, 600, 80], fontSize: 16 }, cta: { rect: [24, 280, 150, 48], fontSize: 15 }, image: { rect: [24, 340, 720, 400] } }),
            m: measure(390, 900, { eyebrow: { rect: [20, 30, 300, 20], fontSize: 12 }, title: { rect: [20, 60, 350, 90.7], fontSize: 30 },
                text: { rect: [20, 160, 350, 90], fontSize: 17 }, cta: { rect: [20, 270, 150, 48], fontSize: 14 }, image: { rect: [20, 340, 350, 420] } })
        };
        const s = F.toFree(hero, page, m);
        assert.equal(s.type, 'free');
        assert.equal(s.w, 1120);
        assert.deepEqual(J(s.h), { d: 601, t: 800, m: 900 });
        assert.deepEqual(J(s.cols[0].map(i => i.type)), ['image', 'text', 'heading', 'text', 'button']);
        const [image, eyebrow, head, text, button] = s.cols[0];
        assert.deepEqual(J(image.f.d), [600, 60, 520, 480]);
        assert.deepEqual(J(image.f.t), [0, 340, 720, 400]);
        assert.deepEqual(J(image.f.m), [0, 340, 350, 420]);
        assert.equal(image.radius, 8);
        assert.equal(image.design.focal, 30);
        assert.deepEqual(J(eyebrow.design), { font: 0, caps: true, weight: 600, lineHeight: 140, trackEm: 15 });
        assert.equal(eyebrow.size, 12);
        assert.deepEqual(J(head.design), { heading: 'h1', lineHeight: 110, headingSize: 64, tabletSize: 36, mobileSize: 30 });
        assert.deepEqual(J(head.f.d), [0, 130, 501, 161]);
        // 36.2 px became 36 px, so the box shrinks with the letters and the lines keep their breaks.
        assert.deepEqual(J(head.f.t), [0, 70, 598, 100]);
        assert.deepEqual(J(head.marks), { title: [[0, 2, 1, '', '']] });
        assert.equal(text.size, 17);
        assert.equal(button.label, 'Go');
        assert.ok(!('size' in button));
        assert.ok(ints(J(s.cols[0].map(i => i.f))), 'integer frames');
        assert.ok(ints(J(s.h)));
    });

    test('toFree: cover hero adds a bleed image, a shade and white text', () => {
        const hero = { type: 'hero', pad: 48, align: 'center', radius: 0, eyebrow: '', title: 'T', text: 'B', label: 'Go', href: '', src: '', alt: '',
            design: { layout: 'cover', shade: 60 } };
        const roles = { title: { rect: [100, 200, 1080, 90], fontSize: 70 }, text: { rect: [100, 300, 1080, 40], fontSize: 17 },
            cta: { rect: [565, 360, 150, 48], fontSize: 15 }, image: { rect: [0, 0, 1280, 520] } };
        const s = F.toFree(hero, page, { d: measure(1280, 520, roles) });
        const t = s.cols[0].map(i => i.type);
        assert.deepEqual(J(t), ['image', 'shape', 'heading', 'text', 'button']);
        assert.equal(s.cols[0][0].bleed, 'all');
        assert.equal(s.cols[0][1].bleed, 'all');
        assert.equal(s.cols[0][1].design.opacity, 60);
        assert.equal(s.cols[0][2].fg, '#ffffff');
        assert.ok(!('fg' in s.cols[0][4]));
        assert.ok(!('t' in s.cols[0][2].f) && !('h' in s.h && 't' in s.h));
    });

    test('toFree: banner moves accent to the section, gallery gives three images, plain heading drops its padding', () => {
        const banner = { type: 'banner', pad: 36, align: 'left', radius: 0, title: 'Banner', label: 'Go', href: '', accent: true };
        const bm = { d: measure(1280, 160, { title: { rect: [80, 60, 600, 40], fontSize: 44 }, cta: { rect: [900, 60, 140, 44], fontSize: 15 } }) };
        const b = F.toFree(banner, page, bm);
        assert.equal(b.bg, '@accent');
        assert.match(b.fg, /^#[0-9a-f]{6}$/);
        assert.deepEqual([b.cols[0][1].bg, b.cols[0][1].fg], ['@paper', '@ink']);
        const custom = F.toFree(banner, page, bm, { accentInk: () => '#123456' });
        assert.equal(custom.fg, '#123456');
        const gallery = { type: 'gallery', pad: 18, align: 'left', radius: 12, src: 'a', alt: 'A', src2: 'b', alt2: 'B', src3: 'c', alt3: 'C' };
        const gm = { d: measure(1280, 400, { image: { rect: [80, 20, 360, 360] }, image2: { rect: [460, 20, 360, 360] }, image3: { rect: [840, 20, 360, 360] } }) };
        const g = F.toFree(gallery, page, gm);
        assert.deepEqual(J(g.cols[0].map(i => [i.src, i.alt, i.radius])), [['a', 'A', 12], ['b', 'B', 12], ['c', 'C', 12]]);
        assert.deepEqual(J(g.cols[0][1].f.d), [380, 20, 360, 360]);
        const plain = { type: 'heading', pad: 18, align: 'center', radius: 0, title: 'Hi', tint: true, design: { headingSize: 50, shadow: true, gap: 4, opacity: 80 } };
        const pm = { d: measure(1280, 120, { inner: { rect: [80, 10, 1120, 80.5] }, main: { rect: [80, 28, 1120, 44], fontSize: 50 } }) };
        const p = F.toFree(plain, page, pm);
        const h = p.cols[0][0];
        assert.deepEqual(J(h.f.d), [0, 28, 1120, 45]);
        assert.equal(h.pad, 0);
        assert.match(p.bg, /^#[0-9a-f]{6}$/);
        assert.deepEqual(J(p.design), { opacity: 80, elevation: 'medium' });
        assert.deepEqual(J(h.design), { headingSize: 50 });
        assert.equal(F.toFree({ type: 'nav' }, page, pm), null);
    });

    test('toFree: eyebrow font, shared text width, auto heights, horizontal clip', () => {
        assert.ok(F.baseCSS().includes('.sheet .part.free{padding-inline:0;overflow-x:clip}'));
        const hero = { type: 'hero', pad: 48, align: 'left', radius: 0, eyebrow: 'Atelier', title: 'Hello', text: 'Body', label: 'Go', href: '', src: '', alt: '' };
        const roles = { eyebrow: { rect: [80, 100, 200, 19.5], fontSize: 12 }, title: { rect: [80, 130, 480, 60.04], fontSize: 64 },
            text: { rect: [82, 200, 420, 38.4], fontSize: 17 }, cta: { rect: [80, 260, 150, 48.4], fontSize: 15 }, image: { rect: [700, 60, 400, 400] } };
        const s = F.toFree(hero, page, { d: measure(1280, 500, roles) }, { systemFont: 3 });
        const [, eyebrow, head, text, button] = s.cols[0];
        assert.deepEqual(J(eyebrow.design), { font: 3, caps: true, weight: 600, lineHeight: 140, trackEm: 15 });
        assert.deepEqual([eyebrow.f.d[0], eyebrow.f.d[2], head.f.d[2], text.f.d[2]], [0, 481, 481, 481]);
        assert.equal(text.f.d[0], 2);
        assert.equal(head.f.d[3], 60);
        assert.equal(text.f.d[3], 39);
        assert.equal(button.f.d[3], 49);
        const centred = F.toFree({ ...hero, align: 'center' }, page, { d: measure(1280, 500, { eyebrow: { rect: [540, 100, 200, 20], fontSize: 12 },
            title: { rect: [400, 130, 480, 60], fontSize: 64 }, text: { rect: [440, 200, 400, 40], fontSize: 17 } }) });
        assert.deepEqual(J(centred.cols[0].map(i => i.f.d[0] + i.f.d[2] / 2)), [480, 480, 480].map((v, k) => centred.cols[0][k].f.d[0] + centred.cols[0][k].f.d[2] / 2));
        const [e2, h2] = centred.cols[0];
        assert.equal(e2.f.d[2], 481);
        assert.ok(Math.abs((e2.f.d[0] + e2.f.d[2] / 2) - 560.5) <= 1 && Math.abs((h2.f.d[0] + h2.f.d[2] / 2) - 560.5) <= 1);
        const auto = section([item('text', [0, 0, 300, 100]), item('button', [0, 200, 100, 50])]);
        F.materialize(auto, 'm', [[0, 0, 300, 38.4], [0, 50, 100, 52.4]]);
        assert.deepEqual([auto.cols[0][0].f.m[3], auto.cols[0][1].f.m[3]], [39, 52]);
    });

    test('toFree: columns and thirds become backgrounds plus content with shared groups', () => {
        assert.ok(F.convertible.includes('columns') && F.convertible.includes('thirds') && F.convertible.includes('hero'));
        const feature = { type: 'feature', pad: 30, align: 'left', radius: 14, tint: true, title: 'Paper', text: 'T', label: 'Go', href: '#a', design: { shadow: true, valign: 'top' } };
        const plain = { type: 'text', pad: 18, align: 'left', radius: 0, text: 'Hello' };
        const space = { type: 'space', pad: 40, align: 'left', radius: 0 };
        const block = { type: 'columns', pad: 18, align: 'left', radius: 0, cols: [[feature], [plain, space]] };
        const roles = { '0.0:part': { rect: [80, 40, 540, 300.2] }, '0.0:inner': { rect: [170, 40, 400, 300] }, '0.0:main': { rect: [170, 70, 400, 40], fontSize: 30 },
            '0.0:body': { rect: [170, 120, 400, 60], fontSize: 17 }, '1.0:inner': { rect: [660, 40, 500, 100] }, '1.0:main': { rect: [660, 58, 500, 28], fontSize: 17 } };
        const s = F.toFree(block, page, { d: measure(1280, 400, roles) });
        const [shape, feat, txt] = s.cols[0];
        assert.deepEqual(J(s.cols[0].map(i => i.type)), ['shape', 'feature', 'text']);
        assert.match(shape.bg, /^#[0-9a-f]{6}$/);
        assert.equal(shape.radius, 14);
        assert.deepEqual(J(shape.design), { elevation: 'medium' });
        assert.deepEqual(J(shape.f.d), [0, 40, 540, 301]);
        assert.deepEqual(J(feat.f.d), [90, 70, 400, 240]);
        assert.ok(shape.group > 0 && shape.group === feat.group);
        assert.ok(!('tint' in feat) && !('shadow' in (feat.design || {})) && !('valign' in (feat.design || {})));
        assert.equal(feat.design.headingSize, 30);
        assert.equal(feat.size, 17);
        assert.ok(!('group' in txt));
        assert.deepEqual(J(txt.f.d), [580, 58, 500, 64]);
        assert.ok(ints(J(s.cols[0].map(i => i.f))));
        const many = { type: 'thirds', pad: 0, align: 'left', radius: 0, cols: [Array.from({ length: 201 }, () => ({ ...plain })), [], []] };
        const mr = {}; for (let i = 0; i < 201; i++) mr['0.' + i + ':inner'] = { rect: [80, 10 + i, 100, 20] };
        assert.equal(F.toFree(many, page, { d: measure(1280, 400, mr) }), null);
    });

    test('free cards use the column button and number rules at card widths up to 640 px', () => {
        const s = section([item('price', [0, 0, 500, 300], { value: '38' }), item('feature', [0, 320, 700, 200])]);
        const css = F.sectionCSS(s, 0), d = css.split('@container')[0];
        assert.ok(d.includes('.b0-0-0>.inner .cta{font-size:max(calc(14*var(--u)),14px)}'));
        assert.ok(d.includes('.b0-0-0>.inner .cta{padding:11px 16px}'));
        assert.ok(d.includes('.b0-0-0>.inner .number{font-size:max(calc(36*var(--u)),22px)}'));
        assert.ok(d.includes('.b0-0-1>.inner .cta{font-size:max(calc(15*var(--u)),15px)}'));
        assert.ok(d.includes('.b0-0-1>.inner .cta{padding:13px 23px}'));
    });

    test('flow: a small icon beside one text line stays in a row with it', () => {
        const s = section([item('heading', [100, 20, 600, 60]),
            item('icon', [100, 200, 32, 32]), item('text', [150, 202, 400, 28]),
            item('icon', [100, 260, 32, 32]), item('text', [150, 262, 400, 28]),
            item('icon', [100, 400, 64, 64]), item('text', [190, 410, 300, 100], { text: 'long' }),
            item('icon', [100, 600, 100, 100]), item('text', [230, 620, 300, 40])]);
        const r = J(F.flow(s).rects);
        assert.deepEqual([r[1][0], r[1][2], r[2][0], r[2][2]], [0, 32, 50, 300]);
        assert.ok(r[2][1] >= r[1][1] - 2 && Math.abs((r[1][1] + 16) - (r[2][1] + r[2][3] / 2)) <= 2);
        assert.equal(r[3][1] + 32 + 0 > r[1][1] + 32, true);
        assert.equal(r[4][0], 50);
        assert.ok(r[5][0] === 0 && r[6][0] === 84 && r[6][2] === 266 && r[6][1] >= r[5][1]);
        assert.ok(r[8][1] >= r[7][1] + r[7][3], 'a large icon is not paired');
    });

    test('limits: every stored frame and height passes the validator whatever goes in', () => {
        const whole = (v, lo, hi) => Number.isInteger(v) && !Object.is(v, -0) && v >= lo && v <= hi;
        const okRect = r => Array.isArray(r) && r.length === 4 && whole(r[0], -4000, 5600) && whole(r[1], 0, 12000) && whole(r[2], 1, 6000) && whole(r[3], 1, 6000);
        const valid = sec => sec.cols[0].every(it => Object.entries(it.f).every(([k, r]) => 'dtm'.includes(k) && okRect(r))) &&
            Object.entries(sec.h).every(([k, v]) => 'dtm'.includes(k) && whole(v, 40, 6000)) && whole(sec.w, 480, 1600);
        const nasty = [0, -0, -3.7, 0.2, 7777.5, 99999, -99999, NaN, Infinity, 1e9];
        const s = section([item('text', [0, 0, 300, 50]), item('button', [0, 60, 100, 40])]);
        for (const v of nasty) for (const bp of ['d', 't', 'm']) {
            F.setFrame(s, 0, bp, [v, v, v, v]);
            assert.ok(okRect(s.cols[0][0].f[bp]), 'setFrame ' + v);
        }
        assert.ok(okRect(F.rect([-0, -0, 0, 0])) && F.height(NaN) === 40 && F.height(1e9) === 6000);
        const tall = () => section([item('text', [0, 5900, 300, 100]), item('image', [0, 0, 100, 100])], { h: { d: 6000 } });
        const to = tall(), moved = item('image', [0, 0, 400, 3000]);
        F.adopt(moved, section([moved]), to, 'd', [10, 20, 400, 3000]);
        assert.ok(valid(to));
        const m2 = item('image', [0, 0, 400, 3000]), to2 = tall();
        F.adopt(m2, section([m2]), to2, 'm', [20, 11000, 300, 99999]);
        assert.ok(valid(to2) && to2.cols[0].at(-1).f.d[1] + to2.cols[0].at(-1).f.d[3] <= 6000, JSON.stringify(to2.cols[0].at(-1).f));
        const m3 = item('image', [0, 0, 400, 200]), to3 = tall();
        F.adopt(m3, section([m3]), to3, 't', [0, 0, 400, 200]);
        assert.ok(valid(to3));
        const grown = section([item('text', [0, 0, 300, 50]), item('text', [0, 12000, 300, 6000])], { h: { d: 6000 } });
        for (const bp of ['t', 'm']) { F.materialize(grown, bp, [[0, 0, 300, 0], [NaN, 99999, -5, 1e7]]); assert.ok(valid(grown), bp); }
        assert.ok(F.align([[0, 0, 5, 5], [-9000, 20000, 7000, 0]], 'bottom').every(okRect));
        assert.ok(F.distribute([[0, 0, 5, 5], [900, 0, 5, 5], [400, 0, 5, 5]], 'y').every(okRect));
        assert.ok(F.groupScale([[10, 10, 20, 20]], [0, 0, 1, 1], [0, 0, 1e6, 1e6]).every(okRect));
        assert.ok(okRect([...F.findSpot(tall(), 'd', 500, 500), 1, 1]));
        const roles = { inner: { rect: [80, -5, 1120, 0] }, main: { rect: [80, 0, 1, 1], fontSize: NaN } };
        const free = F.toFree({ type: 'text', pad: 18, align: 'left', radius: 0, text: 'x' }, page, { d: measure(1280, 999999, roles), t: measure(30, NaN, roles) });
        assert.ok(valid(free) && free.h.t === undefined, JSON.stringify(free.h));
    });

    test('conversion fidelity: picture containment, caption size, empty caption trim, narrow column pad', () => {
        assert.ok(F.baseCSS().includes('.sheet .field>.image{contain:size}'));
        const css = F.sectionCSS(section([item('image', [0, 0, 400, 300], { caption: 'x' })]), 0);
        assert.ok(css.includes('figcaption{font-size:max(calc(14.45*var(--u)),14px)}'));
        const img = { type: 'image', pad: 0, align: 'left', radius: 0, src: '', alt: '', caption: '' };
        const s = F.toFree(img, page, { d: measure(1280, 331.5, { inner: { rect: [80, 0, 1120, 331.5] }, caption: { rect: [80, 300, 1120, 31.5] } }) });
        assert.equal(s.cols[0][0].f.d[3], 300);
        const col = w => ({ type: 'columns', pad: 0, align: 'left', radius: 0, cols: [[{ type: 'heading', pad: 40, align: 'left', radius: 0, title: 'A' }], []] });
        const roles = w => ({ '0.0:inner': { rect: [80, 30, w, 104] }, '0.0:main': { rect: [80, 70, w, 28], fontSize: 27 }, '0.0:part': { rect: [80, 0, w, 140] } });
        assert.deepEqual(J(F.toFree(col(), page, { d: measure(1280, 200, roles(468)) }).cols[0][0].f.d), [0, 68, 468, 28]);
        assert.deepEqual(J(F.toFree(col(), page, { d: measure(1280, 200, roles(700)) }).cols[0][0].f.d), [0, 70, 700, 24]);
        const btn = F.toFree({ type: 'button', pad: 0, align: 'left', radius: 0, label: 'Go', href: '' }, page, { d: measure(1280, 60, { cta: { rect: [80, 4, 100.2, 48] } }) });
        assert.equal(btn.cols[0][0].f.d[2], 101);
    });

    test('eyebrow moving to a pre-wrap text collapses blanks and shifts marks', () => {
        const hero = { type: 'hero', pad: 48, align: 'left', radius: 0, eyebrow: 'A   b\nc  \u00a0d', title: 'T', text: '', label: 'Go', href: '#a', src: '', alt: '',
            marks: { eyebrow: [[0, 1, 1, '', ''], [4, 7, 2, '', ''], [7, 9, 1, '', '']] } };
        const one = { eyebrow: { rect: [80, 100, 300, 20], fontSize: 12 }, title: { rect: [80, 130, 500, 60], fontSize: 64 }, text: { rect: [80, 200, 500, 40], fontSize: 17 }, cta: { rect: [80, 260, 150, 48], fontSize: 15 } };
        const s = F.toFree(hero, page, { d: measure(1280, 400, one), t: measure(768, 400, one), m: measure(390, 400, one) });
        const eb = s.cols[0].find(i => i.size === 12);
        assert.equal(eb.text, 'A b c \u00a0d');
        assert.deepEqual(J(eb.marks), { text: [[0, 1, 1, '', ''], [2, 5, 2, '', ''], [5, 6, 1, '', '']] });
    });

    console.log(count + ' T2 tests passed');

}

// ---------------------------------------------------------------- T3: page model, validation, renderer
{
    const ctx = vm.createContext({ window: {}, structuredClone, TextEncoder, Intl, console });
    const load = (c, files) => { for (const f of files) vm.runInContext(fs.readFileSync(appsDir + 'homepage-studio-' + f + '.js', 'utf8'), c, { filename: f }); return c.window; };
    const W = load(ctx, ['icons', 'free', 'snap', 'style', 'blocks', 'templates']);
    const B = W.HomepageStudioBlocks, T = W.HomepageStudioTemplates, F = W.HomepageStudioFree;
    let n3 = 0;
    const t3 = (name, fn) => { fn(); n3++; console.log('ok   ' + name); };
    const px = n => 'data:image/webp;base64,' + Buffer.from('img' + n).toString('base64');
    const key = k => k;
    const J = v => JSON.stringify(v);
    const rejects = (page, why) => assert.throws(() => B.serialize(page), /invalid/, why);
    const copy = v => JSON.parse(JSON.stringify(v));
    const sha = html => crypto.createHash('sha256').update(html).digest('hex').slice(0, 16);

    // Every block type of the v1 renderer plus legacy design keys. Only for byte-identity checks.
    const OLD_TYPES = ['nav', 'hero', 'split', 'columns', 'thirds', 'banner', 'footer', 'heading', 'text', 'quote', 'list', 'steps',
        'button', 'divider', 'space', 'image', 'gallery', 'feature', 'price', 'stat', 'faq', 'contact'];
    // The old service page used the split block's default heading. Keep
    // testing those saved bytes independently of the current starter.
    function legacyService(B, label, lang) {
        const page = B.newPage('service', label, lang);
        assert.equal(page.blocks[1].design.heading, 'h1');
        delete page.blocks[1].design;
        return page;
    }
    function allOld(B, label, px) {
        const page = legacyService(B, label, 'en');
        for (const t of OLD_TYPES) page.blocks.push(B.makeBlock(t, label));
        const by = t => page.blocks.filter(b => b.type === t).at(-1);
        by('thirds').cols[0].push(B.makeBlock('banner', label));
        by('thirds').cols[1].push(B.makeBlock('image', label));
        by('image').src = px(1);
        by('gallery').src2 = px(2);
        by('hero').design = { headingSize: 60, tabletSize: 40, layout: 'cover', shade: 50, border: 2, edge: '#112233', shadow: true, cta: 'pill' };
        by('columns').design = { ratio: 40, gap: 20, valign: 'middle', stack: 'reverse', inset: 40 };
        by('text').design = { visible: 'noMobile', mobileSize: 15, tabletPad: 10 };
        by('feature').design = { crop: 'square', focal: 30, focalX: 60, lineHeight: 120, tracking: 2 };
        by('quote').bg = '#223344';
        by('quote').bold = true;
        by('steps').italic = true;
        return page;
    }


    const GOLDEN = {
        "en:portfolio": "7fcb85c981e9e6f4",
        "en:service": "c365ca5cec07b4b5",
        "en:haus": "0f7ebb70ef95856f",
        "en:miso": "b380422f2518a131",
        "en:fjord": "3d627b6108c7e18b",
        "en:flux": "1e44a84cead8245f",
        "en:flora": "2eb356b8a60e9951",
        "en:velo": "3e0a50fcabd8c07b",
        "en:orbit": "45b4b70371744b35",
        "en:neroli": "def0ccdbe995da6d",
        "en:jazz": "3ad5c5ca1d355eaf",
        "en:press": "24ec25a58af1e548",
        "en:paws": "1683e3da413d6969",
        "en:wedding": "88d2283da422ffa8",
        "en:sound": "d92bdae68ec15c7a",
        "en:crumb": "6c35323f29a6abb2",
        "en:ocean": "7021a8b4f3b48039",
        "en:portrait": "4b4a1041e7255560",
        "en:yoga": "71db3e13bc4bafa3",
        "en:pulse": "5a0bb4599f9c93f2",
        "en:form": "352a118b964ad332",
        "en:clay": "1480a58e8e4fc767",
        "en:gallery": "abfc683f4ac8827c",
        "de:portfolio": "a6081393cb2042fa",
        "de:service": "303a2fd535a790c1",
        "de:haus": "332ab33d25f79230",
        "de:miso": "7d8637fc371e256e",
        "de:fjord": "09e7fda47cc49ef9",
        "de:flux": "3eea03331261df7c",
        "de:flora": "c1da44148ec5ef48",
        "de:velo": "693e9d4ee6cfcc31",
        "de:orbit": "ea2038b4936944de",
        "de:neroli": "af5fc3d2561184c0",
        "de:jazz": "71a84e96491d2c6c",
        "de:press": "99244288143e3290",
        "de:paws": "e6770c9041337331",
        "de:wedding": "9cbd4a9b07456adc",
        "de:sound": "2afe522cfc5d5c0f",
        "de:crumb": "0ba619c45e5ff9a0",
        "de:ocean": "092c5eacafe18894",
        "de:portrait": "b9815f134a724c62",
        "de:yoga": "10b1300d775fbfb9",
        "de:pulse": "07c60f832c7d3d8c",
        "de:form": "9a16bf601d066b9b",
        "de:clay": "bf9b0705b4188e00",
        "de:gallery": "03be6370460aa9ee",
        "en:allold": "793fe822d6840a97",
        "de:allold": "16619bf8862b5e08"
    };

    t3('byte identity: pages without a new feature serialize to the frozen bytes', () => {
        const got = {};
        for (const lang of ['en', 'de']) {
            const dict = JSON.parse(fs.readFileSync(appsDir + '../../../lang/desktop/' + lang + '.json', 'utf8'));
            const label = k => dict['homepage_studio.builder_' + k] || k;
            const images = Object.fromEntries([...T.entries.map(e => e.id), 'wheel'].map((id, i) => [id, px(i)]));
            const pages = { portfolio: B.newPage('portfolio', label, lang), service: legacyService(B, label, lang) };
            for (const e of T.entries) pages[e.id] = T.build(e, label, lang, images);
            const gal = B.newPage('portfolio', label, lang), g = gal.blocks.find(b => b.type === 'gallery');
            g.src = px(90); g.src3 = px(91); g.alt3 = 'x'; gal.blocks[1].src = px(92); gal.blocks[1].bg = '#112233'; gal.blocks[1].bold = true;
            pages.gallery = gal;
            pages.allold = allOld(B, label, px);
            for (const [k, p] of Object.entries(pages)) {
                const html = B.serialize(p);
                assert.equal(B.serialize(B.parse(html)), html, 'round trip ' + k);
                got[lang + ':' + k] = sha(html);
            }
        }
        assert.equal(Object.keys(got).length, 48);
        assert.deepEqual(got, GOLDEN);
    });

    t3('the plain renderer loads on its own: old pages need no other module', () => {
        const solo = load(vm.createContext({ window: {}, structuredClone, TextEncoder, Intl, console }), ['blocks']);
        const S = solo.HomepageStudioBlocks;
        const html = S.serialize(allOld(S, key, px));
        assert.equal(html, B.serialize(allOld(B, key, px)), 'same bytes with and without the optional modules');
        assert.equal(S.serialize(S.parse(html)), html);
        const free = S.makeBlock('free', key), page = S.newPage('service', key, 'en');
        page.blocks.push(free);
        assert.throws(() => S.serialize(page), /invalid/, 'free section without the Free module');
        const shaped = S.newPage('service', key, 'en');
        shaped.blocks[1].design = { weight: 500 };
        assert.throws(() => S.serialize(shaped), /invalid/, 'new design key without the Style module');
    });

    t3('model: groups, types, fonts, free defaults', () => {
        assert.deepEqual([...B.groups.shapes], ['free', 'shape', 'icon']);
        assert.deepEqual([...B.types.slice(-3)], ['free', 'shape', 'icon']);
        assert.deepEqual([...B.sectionTypes], ['nav', 'hero', 'split', 'columns', 'thirds', 'footer', 'space', 'free']);
        assert.ok(B.itemTypes.includes('shape') && B.itemTypes.includes('icon') && !B.itemTypes.includes('nav') && !B.itemTypes.includes('free'));
        assert.deepEqual([...B.itemOnly], ['shape', 'icon']);
        assert.deepEqual([...B.shapeKinds], ['rect', 'ellipse', 'triangle', 'diamond', 'star', 'arrow', 'line', 'blob', 'wave']);
        assert.equal(B.columns('free'), 1);
        assert.equal(B.columns('columns') + B.columns('thirds') + B.columns('heading'), 5);
        assert.deepEqual([...B.fonts.slice(0, 3)], ['system-ui, sans-serif', 'Georgia, serif', 'Verdana, sans-serif']);
        assert.ok(B.fonts.length > 8 && B.fonts[7] === 'Impact, Arial Narrow, sans-serif');
        assert.equal(J(B.makeBlock('free', key)), '{"type":"free","pad":0,"align":"left","radius":0,"cols":[[]],"w":1120,"h":{"d":520}}');
        assert.equal(J(B.makeBlock('shape', key)), '{"type":"shape","pad":0,"align":"left","radius":0,"kind":"rect","bg":"@accent"}');
        assert.equal(J(B.makeBlock('icon', key)), '{"type":"icon","pad":0,"align":"center","radius":0,"icon":"star","href":"","label":""}');
    });

    // A page that uses every new feature. The image at the back of the z-order sits lower on the page than the one in front.
    function freePage() {
        const page = B.newPage('service', key, 'en');
        const it = (type, d, extra = {}) => Object.assign(B.makeBlock(type, key), { pad: 0, f: { d } }, extra);
        const back = it('image', [0, 420, 420, 260], { src: px(1), alt: 'back', caption: '' });
        const front = it('image', [620, 20, 400, 300], { src: px(2), alt: 'front', caption: 'Front', design: { filter: 'sepia', mask: 'arch', elevation: 'medium' } });
        const items = [back,
            it('shape', [0, 0, 1120, 400], { kind: 'rect', bg: '@ink', bleed: 'x', design: { fill2: '@accent', angle: 120, opacity: 90 } }),
            it('shape', [600, 0, 440, 440], { kind: 'blob', bg: '@accent', name: 'Blob', group: 2 }),
            front,
            it('heading', [0, 60, 560, 120], { title: 'Free <b> & "bold"', f: { d: [0, 60, 560, 120], t: [0, 40, 720, 90], m: [0, 20, 350, 80] },
                design: { headingSize: 56, tabletSize: 40, mobileSize: 30, weight: 800, font: 9, caps: true, hover: 'grow', enter: 'up' }, rot: -3 }),
            it('text', [0, 200, 480, 110], { fg: '@paper', group: 1, lock: true }),
            it('button', [0, 340, 180, 52], { bg: '@paper', fg: '@ink', design: { elevation: 'soft', hover: 'lift', enter: 'fade' } }),
            it('icon', [900, 360, 48, 48], { icon: 'house', fg: '@accent', href: '#top', label: 'Home' }),
            it('icon', [960, 360, 48, 48], { icon: 'star', design: { opacity: 50 } }),
            it('feature', [100, 700, 320, 260], { design: { glass: true, fill2: '#ffcc00', hover: 'glow', enter: 'zoom' } })];
        items[1].f.d = [0, 0, 1120, 400];
        const free = Object.assign(B.makeBlock('free', key), { w: 1120, h: { d: 1000 }, bg: '@paper', anchor: 'studio',
            design: { elevation: 'soft', edgeShape: 'wave', opacity: 95, fill2: '@accent' } });
        free.cols = [items];
        page.blocks.splice(1, 0, free);
        page.blocks[0].design = { menu: 'burger', sticky: true, weight: 600 };
        page.blocks[0].menuLabel = 'Menu';
        page.blocks[0].links.push({ label: 'Studio', href: '#studio' });
        page.blocks[2].design = { minH: 480, edgeShape: 'slant', filter: 'warm', mask: 'circle', font: 1, enter: 'right' };
        page.blocks.push(Object.assign(B.makeBlock('free', key), { w: 900, h: { d: 300, m: 500 }, cols: [[it('text', [10, 10, 300, 90]), it('divider', [10, 120, 300, 16])]] }));
        return page;
    }

    t3('free page: serializes, round trips byte for byte and numbers images in render order', () => {
        const page = freePage();
        const html = B.serialize(page);
        const back = B.parse(html);
        assert.equal(B.serialize(back), html);
        assert.ok(B.equal(back, page));
        // reading order differs from array order, so the front image (array index 3) is the first <img>
        const ord = [...F.order(page.blocks[1])];
        assert.ok(ord.indexOf(3) < ord.indexOf(0), 'front image reads before the back image');
        const srcs = [...html.matchAll(/<img src="([^"]+)" alt="([^"]*)"/g)].map(m => m[2]);
        assert.deepEqual(srcs, ['front', 'back']);
        const model = html.slice(html.lastIndexOf('<template id="aurago-page">'), -'</template>\n</body></html>'.length);
        assert.ok(model.indexOf('"src":2,"alt":"back"') > 0 && model.indexOf('"src":1,"alt":"front"') > 0, 'back image is numbered 2, front 1');
        assert.ok(!model.slice('<template id="aurago-page">'.length).includes('<'), 'no raw < in the model');
        assert.ok(!html.includes('contenteditable'));
        const model2 = JSON.parse(model.slice('<template id="aurago-page">'.length));
        assert.equal(model2.blocks[1].cols[0][0].src, 2);
    });

    t3('free page: markup contract', () => {
        const page = freePage(), html = B.serialize(page);
        assert.match(html, /<section class="part free b1" id="studio" style="[^"]*"><div class="inner"><div class="field">/);
        assert.ok(html.includes('class="part heading b1-0-4"'));
        assert.ok(html.includes('<div class="part shape b1-0-1" aria-hidden="true" style="background:var(--ink);'));
        assert.ok(html.includes('<div class="part shape b1-0-2" aria-hidden="true" style="background:var(--accent);'));
        assert.match(html, /<div class="part icon b1-0-7"[^>]*style="[^"]*color:var\(--accent\);[^"]*"><div class="inner"><a class="glyph" href="#top" aria-label="Home" style="--m:url\(&quot;data:image\/svg\+xml,[^"]+&quot;\)"><\/a><\/div><\/div>/);
        assert.match(html, /<div class="inner"><span class="glyph" aria-hidden="true" style="--m:url\(&quot;data:image\/svg\+xml,[^"]+&quot;\)"><\/span><\/div>/);
        assert.ok(html.includes('<a class="cta" style="background:var(--paper);color:var(--ink);">') || html.includes('<a class="cta" style="background:var(--paper);color:var(--ink);"'));
        // bg and fg of a free button belong to the cta, not to its part
        const buttonPart = html.match(/<section class="part button b1-0-6"[^>]*style="([^"]*)"/)[1];
        assert.ok(!buttonPart.includes('background') && !buttonPart.includes('color:'));
        // the back image has no caption element, the front one has
        assert.equal((html.match(/<figcaption>/g) || []).length, 1, 'only the front image has a caption');
        assert.ok(!/<figure><img src="[^"]*" alt="back"><figcaption>/.test(html));
        assert.ok(html.includes('<h2>Free &lt;b&gt; &amp; &quot;bold&quot;</h2>'));
        // the item order in the DOM is the reading order
        const classes = [...html.matchAll(/class="part [^"]*?b1-0-(\d+)"/g)].map(m => +m[1]);
        assert.deepEqual(classes, [...F.order(page.blocks[1])]);
        assert.equal(classes.length, 10);
    });

    t3('burger navigation markup and its stored label', () => {
        const page = freePage(), html = B.serialize(page);
        assert.ok(html.includes('<details class="burger"><summary aria-label="Menu"><span class="glyph" aria-hidden="true"></span></summary><div class="links">'));
        assert.equal((html.match(/<details class="burger">/g) || []).length, 1);
        assert.ok(html.includes('.sheet .nav .burger{display:none}') && html.includes('.line>.links{display:none}'));
        page.blocks[0].menuLabel = 'Menü';
        assert.ok(B.serialize(page).includes('aria-label="Menü"'));
        const ed = B.render(page, true);
        assert.equal((ed.match(/data-field="link0"/g) || []).length, 1, 'the static copy of the links has no field keys');
        delete page.blocks[0].menuLabel;
        assert.ok(B.serialize(page).includes('aria-label="Menu"'), 'a fixed fallback, never the UI language');
        page.blocks[0].design.menu = 'wrap';
        assert.ok(!B.serialize(page).includes('burger'));
    });

    t3('tokens render as variables, hex stays hex, resolve gives the page colours', () => {
        const page = freePage(), html = B.serialize(page);
        for (const t of ['paper', 'ink', 'accent']) assert.ok(html.includes('var(--' + t + ')'));
        assert.equal(B.cssColor('#aa00bb'), '#aa00bb');
        assert.equal(B.cssColor('@accent'), 'var(--accent)');
        assert.equal(B.cssColor('@paper'), 'var(--paper)');
        assert.equal(B.colorValue('@ink') && B.colorValue('#abcdef') && B.colorValue('#ABCDEF'), true);
        for (const bad of ['@Ink', '@x', 'var(--ink)', 'red', '#abc', '', null, 5, '@ink;color:red']) assert.equal(B.colorValue(bad), false, String(bad));
        assert.equal(B.resolve(page, '@accent'), page.accent);
        assert.equal(B.resolve(page, '@paper'), page.paper);
        assert.equal(B.resolve(page, '#123456'), '#123456');
        assert.ok(html.includes('linear-gradient(120deg,var(--ink),var(--accent))'), 'gradient from a token');
    });

    t3('designCSS: shared rules once, per-section rules, edit mode drops motion and sticky', () => {
        const page = freePage();
        const css = B.designCSS(page), ed = B.designCSS(page, true);
        const count = (s, sub) => s.split(sub).length - 1;
        assert.ok(css.startsWith('.sheet{container-name:website}'));
        assert.equal(count(css, F.baseCSS()), 1);
        assert.equal(count(css, F.sectionCSS(page.blocks[1], '1')), 1);
        assert.equal(count(css, F.sectionCSS(page.blocks[page.blocks.length - 1], String(page.blocks.length - 1))), 1);
        assert.equal(count(css, '.sheet .nav .burger{display:none}'), 1);
        assert.equal(count(css, '@keyframes hs-up{'), 1);
        assert.ok(css.includes('position:sticky') && css.includes('animation-timeline:view()') && css.includes(':hover{'));
        assert.ok(!ed.includes('position:sticky') && !ed.includes('animation-timeline') && !ed.includes(':hover{') && !/@keyframes hs-(?:fade|up|left|right|zoom)/.test(ed));
        assert.ok(ed.includes('.sheet .nav .burger{display:none}'), 'the burger menu is also drawn in the editor');
        assert.ok(!css.includes('container-type') && !ed.includes('container-type'));
        assert.ok(!/\b(?:key|secret|password|pin|token|auth|credential)\s*[:=]/i.test(B.serialize(page)), 'secret scanner words');
        // the free item rules beat the legacy size rules: legacy headingSize is not emitted for a free item
        assert.ok(!css.includes('.sheet .part.b1-0-4>.inner :is(h1,h2,h3){font-size:'));
        assert.ok(css.includes('.sheet .b1>.inner>.field>.b1-0-4>.inner :is(h1,h2,h3){font-size:max(calc(56*var(--u)),34px)}'));
        // St rules receive the path: the lift of a free item has no top-level z-index
        assert.ok(css.includes('.sheet .part.b2{--edge:'), 'edge shape of a top-level section');
        // a page without any new feature never gets the free or style rules
        assert.ok(!B.designCSS(B.newPage('service', key, 'en')).includes('.free'));
        assert.equal(B.designCSS(B.newPage('service', key, 'en')), '');
    });

    t3('edit render: sheet class, no grips or contenteditable, field spans, block paths, image mapping', () => {
        const page = freePage();
        const html = B.render(page, true, { image: src => 'blob:' + src.length });
        assert.ok(html.startsWith('<main class="sheet editing" style="'));
        assert.ok(!html.includes('contenteditable') && !html.includes('grip') && !html.includes('draggable'));
        assert.ok(html.includes('data-block="1" tabindex="0"') && html.includes('data-block="1.0.4" tabindex="0"'));
        assert.ok(html.includes('<span data-field="title">'));
        assert.ok(html.includes('<img src="blob:' + px(1).length + '"') && !html.includes('data:image/webp'));
        assert.ok(B.render(page).startsWith('<main class="sheet" style="'));
        const joined = '<main class="sheet editing" style="' + html.match(/^<main class="sheet editing" style="([^"]*)"/)[1] + '">' +
            page.blocks.map((_, i) => B.renderSection(page, i, true, { image: src => 'blob:' + src.length })).join('') + '</main>';
        assert.equal(joined, html);
        assert.ok(B.render(page).includes(B.renderSection(page, 1)) && B.renderSection(page, 1).startsWith('<section class="part free b1"'));
        // an empty free image caption gives no figcaption in the editor either
        assert.ok(!/alt="back"><figcaption/.test(html));
    });

    t3('walkRender, clone, equal, inFree', () => {
        const page = freePage();
        const seen = [];
        B.walkRender(page, (b, path) => { if (path.startsWith('1.0.')) seen.push(+path.split('.')[2]); });
        assert.deepEqual(seen, [...F.order(page.blocks[1])]);
        const all = [];
        B.walk(page, (b, p) => all.push(p));
        const rendered = [];
        B.walkRender(page, (b, p) => rendered.push(p));
        assert.deepEqual([...rendered].sort(), [...all].sort());
        const c = B.clone(page);
        assert.ok(B.equal(c, page) && c !== page && c.blocks[1].cols[0] !== page.blocks[1].cols[0] && c.blocks[1].cols[0][0].src === page.blocks[1].cols[0][0].src);
        c.blocks[1].cols[0][4].f.d[2] = 561;
        assert.ok(!B.equal(c, page));
        assert.ok(B.equal({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }) && !B.equal({ a: 1 }, { a: 1, b: undefined }) && !B.equal([1], { 0: 1 }) && !B.equal({ a: 1, b: 2 }, { a: 1, c: 2 }));
        assert.ok(B.equal(1, 1) && !B.equal(1, '1') && !B.equal(null, {}) && B.equal(null, null));
        const evil = JSON.parse('{"__proto__":{"x":1},"y":[1]}');
        assert.ok(Object.hasOwn(B.clone(evil), '__proto__') && B.clone(evil).x === undefined);
        assert.ok(B.inFree(page, '1.0.3') && !B.inFree(page, '1') && !B.inFree(page, '2.0.0') && !B.inFree(page, '3.0.0'));
        assert.equal(B.locate(page, '1.0.3').block.alt, 'front');
    });

    // Every mutation of a valid page must be refused, never repaired.
    const mut = (fn, why) => { const p = freePage(); fn(p, p.blocks[1], p.blocks[1].cols[0]); rejects(p, why); };

    t3('rejects: placement and types', () => {
        mut((p, s) => p.blocks.push(B.makeBlock('shape', key)), 'shape at top level');
        mut((p, s) => p.blocks.push(B.makeBlock('icon', key)), 'icon at top level');
        mut(p => { const col = B.makeBlock('columns', key); col.cols[0].push(Object.assign(B.makeBlock('shape', key))); p.blocks.push(col); }, 'shape in a column');
        mut(p => { const col = B.makeBlock('columns', key); col.cols[0].push(B.makeBlock('free', key)); p.blocks.push(col); }, 'free in a column');
        mut((p, s, items) => items.push(Object.assign(B.makeBlock('free', key), { f: { d: [0, 0, 10, 10] } })), 'free in free');
        for (const t of ['nav', 'hero', 'split', 'columns', 'thirds', 'footer', 'space']) {
            mut((p, s, items) => items.push(Object.assign(B.makeBlock(t, key), { f: { d: [0, 0, 10, 10] } })), t + ' in free');
        }
        mut((p, s, items) => items.push(B.makeBlock('text', key)), 'free item without a frame');
        mut((p, s, items) => { items[0].f = { t: [0, 0, 5, 5] }; }, 'frame without f.d');
        mut(p => { p.blocks[0].f = { d: [0, 0, 5, 5] }; }, 'f on a top-level block');
        mut(p => { p.blocks[2].rot = 5; }, 'rot on a top-level block');
        mut(p => { const col = B.makeBlock('columns', key); col.cols[0].push(Object.assign(B.makeBlock('text', key), { f: { d: [0, 0, 5, 5] } })); p.blocks.push(col); }, 'f in a column');
        for (const k of ['name', 'lock', 'group', 'bleed']) mut(p => { p.blocks[2][k] = k === 'lock' ? true : k === 'group' ? 1 : k === 'bleed' ? 'x' : 'n'; }, k + ' outside free');
        mut((p, s, items) => { s.cols.push([]); }, 'two columns');
        mut((p, s) => { s.cols = []; }, 'no columns');
        mut((p, s, items) => { for (let i = 0; i < 200; i++) items.push(Object.assign(B.makeBlock('divider', key), { pad: 0, f: { d: [0, 0, 10, 10] } })); }, 'too many items in one free section');
    });

    t3('rejects: frames and item fields', () => {
        const bad = [[0, 0, 10], [0, 0, 10, 10, 1], [0.5, 0, 10, 10], [0, 0.5, 10, 10], [0, 0, 10.5, 10], [-4001, 0, 10, 10], [5601, 0, 10, 10],
            [0, -1, 10, 10], [0, 12001, 10, 10], [0, 0, 0, 10], [0, 0, 10, 0], [0, 0, 6001, 10], [0, 0, 10, 6001], ['0', 0, 10, 10], [null, 0, 10, 10], [NaN, 0, 10, 10]];
        for (const r of bad) mut((p, s, items) => { items[4].f.d = r; }, 'frame ' + J(r));
        mut((p, s, items) => { items[4].f.t = [0, 0, 5]; }, 'bad tablet frame');
        mut((p, s, items) => { items[4].f.x = [0, 0, 5, 5]; }, 'unknown breakpoint');
        mut((p, s, items) => { items[4].f = [0, 0, 5, 5]; }, 'f as array');
        mut((p, s, items) => { items[4].f = null; }, 'f null');
        for (const [k, v] of [['rot', 181], ['rot', -181], ['rot', 1.5], ['rot', '5'], ['rot', null], ['name', 'x'.repeat(81)], ['name', 5], ['lock', false], ['lock', 1],
            ['group', 0], ['group', 1000], ['group', 1.5], ['bleed', 'y'], ['bleed', true], ['extra', 1]]) {
            mut((p, s, items) => { items[4][k] = v; }, k + '=' + J(v));
        }
        mut((p, s, items) => { items[4].bleed = 'x'; }, 'bleed on a heading');
        mut((p, s, items) => { items[7].bleed = 'all'; }, 'bleed on an icon');
        for (const k of ['inset', 'gap', 'ratio', 'valign', 'stack', 'layout', 'crop', 'shadow', 'tabletPad', 'mobilePad']) {
            const v = { inset: 40, gap: 10, ratio: 40, valign: 'top', stack: 'keep', layout: 'cover', crop: 'square', shadow: true, tabletPad: 10, mobilePad: 10 }[k];
            mut((p, s, items) => { items[4].design[k] = v; }, 'free item ' + k);
        }
        // the same keys stay valid on a structured block
        const ok = B.newPage('service', key, 'en'); ok.blocks[1].design = { inset: 40, gap: 10, shadow: true };
        B.serialize(ok);
    });

    t3('rejects: free section fields', () => {
        mut((p, s) => { s.pad = 4; }, 'pad');
        for (const w of [479, 1601, 800.5, '1120', null]) mut((p, s) => { s.w = w; }, 'w ' + w);
        for (const h of [{ d: 39 }, { d: 6001 }, { d: 1.5 }, {}, null, [520], { d: 520, x: 100 }, { d: 520, t: 10 }, { d: 520, m: 7000 }, 520]) mut((p, s) => { s.h = h; }, 'h ' + J(h));
        mut((p, s) => { s.design.minH = 100; }, 'minH on a free section');
        mut((p, s) => { s.design.border = 2; }, 'border on a free section');
        mut((p, s) => { s.design.headingSize = 40; }, 'legacy size key on a free section');
        mut((p, s) => { s.design.hover = 'lift'; }, 'hover on a free section');
        mut((p, s) => { s.extra = 1; }, 'unknown field on a free section');
        mut((p, s) => { s.bg = '@nope'; }, 'bad token');
        mut((p, s) => { s.src = ''; }, 'src on a free section');
        mut((p, s) => { s.f = { d: [0, 0, 1, 1] }; }, 'f on the section');
    });

    t3('rejects: new block types and icons', () => {
        for (const kind of ['cube', '', 'RECT', 5, null, undefined]) mut((p, s, items) => { items[1].kind = kind; }, 'kind ' + kind);
        mut((p, s, items) => { delete items[1].bg; }, 'shape without bg');
        mut((p, s, items) => { items[1].extra = 1; }, 'unknown shape field');
        mut((p, s, items) => { items[1].src = ''; }, 'src on a shape');
        for (const id of ['nope', 'House', 'house ', '../house', 'x'.repeat(49), '', 5, null, 'house;color:red', "house'"]) mut((p, s, items) => { items[7].icon = id; }, 'icon ' + id);
        mut((p, s, items) => { items[7].href = 'javascript:alert(1)'; }, 'icon href');
        mut((p, s, items) => { items[7].label = 'x'.repeat(121); }, 'icon label length');
        mut((p, s, items) => { items[7].label = 5; }, 'icon label type');
        mut((p, s, items) => { items[7].extra = 1; }, 'unknown icon field');
        mut((p, s, items) => { items[7].items = ['x']; }, 'items on an icon');
    });

    t3('rejects: colours', () => {
        for (const c of ['@Paper', '@x', '@', 'var(--ink)', 'red', '#abc', '#12345g', 5, '@ink;}body{x:y', 'url(x)']) {
            mut((p, s, items) => { items[2].bg = c; }, 'bg ' + c);
            mut((p, s, items) => { items[5].fg = c; }, 'fg ' + c);
            mut((p, s, items) => { items[1].design.fill2 = c; }, 'fill2 ' + c);
            mut((p, s, items) => { items[4].design.edge = c; }, 'edge ' + c);
        }
        mut((p, s, items) => { items[4].marks = { title: [[0, 3, 1, '', '@ink']] }; }, 'mark ink stays hex only');
        // tokens are fine in edge and in marks never
        const ok = freePage(); ok.blocks[1].cols[0][4].design.border = 2; ok.blocks[1].cols[0][4].design.edge = '@accent';
        assert.ok(B.serialize(ok).includes('border:2px solid var(--accent)'));
    });

    t3('rejects: new design keys', () => {
        const cases = [['weight', 450], ['weight', 250], ['weight', 1000], ['weight', 600.5], ['weight', '600'], ['opacity', 5], ['opacity', 101], ['opacity', 50.5], ['elevation', 'huge'],
            ['elevation', 1], ['hover', 'spin'], ['enter', 'rainbow'], ['filter', 'blur'], ['mask', 'star'], ['edgeShape', 'zigzag'], ['menu', 'drawer'], ['font', 99], ['font', -1], ['font', 1.5],
            ['font', '1'], ['caps', 'yes'], ['caps', 1], ['glass', 'true'], ['sticky', 1], ['angle', 361], ['angle', -1], ['angle', 1.5], ['minH', 1201], ['fill2', 'blue'], ['fill2', 5], ['zoom', 2], ['elevation', null],
            ['hover', null]];
        for (const [k, v] of cases) {
            mut((p, s, items) => { items[4].design[k] = v; }, 'free heading ' + k + '=' + J(v));
            mut(p => { p.blocks[3].design = { [k]: v }; }, 'top-level ' + k + '=' + J(v));
        }
        // keys that belong to other places
        mut(p => { p.blocks[2].design = { menu: 'burger' }; }, 'menu on a split');
        mut(p => { p.blocks[2].design = { sticky: true }; }, 'sticky on a split');
        mut(p => { p.blocks.at(-1).design = { sticky: true }; }, 'sticky on a free section');
        mut(p => { p.blocks[0].design = { edgeShape: 'wave' }; }, 'edgeShape on a nav');
        mut(p => { p.blocks[0].design = { minH: 100 }; }, 'minH on a nav');
        mut(p => { p.blocks.at(-2).design = { edgeShape: 'wave' }; }, 'edgeShape on a footer');
        mut(p => { p.blocks[3].design = { filter: 'gray' }; }, 'filter on columns');
        mut((p, s, items) => { items[4].design.minH = 100; }, 'minH on an item');
        mut((p, s, items) => { items[4].design.edgeShape = 'wave'; }, 'edgeShape on an item');
        mut((p, s, items) => { items[4].design.menu = 'burger'; }, 'menu on an item');
        mut((p, s, items) => { items[4].design.filter = 'gray'; }, 'filter on a heading item');
        mut((p, s, items) => { items[1].design.caps = true; }, 'caps on a shape');
        mut((p, s, items) => { items[1].design.weight = 400; }, 'weight on a shape');
        mut((p, s, items) => { items[7].design = { glass: true }; }, 'glass on an icon');
        mut(p => { const c = B.makeBlock('columns', key); c.cols[0].push(Object.assign(B.makeBlock('nav', key), { design: { weight: 500 } })); p.blocks.push(c); }, 'weight on a nav in a column');
        mut(p => { p.blocks.push(Object.assign(B.makeBlock('space', key), { design: { opacity: 50 } })); }, 'opacity on space');
        mut(p => { p.blocks[0].menuLabel = 5; }, 'menuLabel type');
        mut(p => { p.blocks[0].menuLabel = 'x'.repeat(41); }, 'menuLabel length');
        mut(p => { p.blocks[2].menuLabel = 'Menu'; }, 'menuLabel on a split');
        mut(p => { p.blocks[0].menuLabel = null; }, 'menuLabel null');
        // every in-range value is accepted where the key belongs
        const ok = freePage();
        Object.assign(ok.blocks[3].design = {}, { weight: 300, opacity: 10, elevation: 'strong', hover: 'dim', enter: 'zoom', edgeShape: 'curve', minH: 1200, font: B.fonts.length - 1, caps: true, glass: true, fill2: '#000000', angle: 360 });
        B.serialize(ok);
    });

    t3('rejects: limits and tampering', () => {
        mut(p => { while (p.blocks.length < 801) p.blocks.push(B.makeBlock('divider', key)); }, 'more than 800 blocks');
        const page = freePage(), html = B.serialize(page);
        for (const [a, b] of [['<main class="sheet"', '<main onclick="x" class="sheet"'], ['--ink:', '--ink :'], ['class="part shape b1-0-1"', 'class="part shape b1-0-1 x"'],
            ['aria-hidden="true" style="background:var(--ink)', 'style="background:var(--ink)'], ['"kind":"blob"', '"kind":"rect"'], ['"rot":-3', '"rot":3'],
            ['"icon":"house"', '"icon":"star"'], ['"menu":"burger"', '"menu":"wrap"'], ['"w":1120', '"w":1119']]) {
            assert.ok(html.includes(a), a);
            assert.throws(() => B.parse(html.replace(a, b)), /invalid/, 'tampered: ' + a);
        }
        // a model value that would reach CSS is refused before any markup is built
        const evil = freePage(); evil.blocks[1].cols[0][2].bg = '#ff0000;position:fixed';
        rejects(evil, 'css injection through bg');
        const evil2 = freePage(); evil2.blocks[1].cols[0][2].kind = 'rect;x:y';
        rejects(evil2, 'css injection through kind');
        const evil3 = freePage(); evil3.blocks[1].cols[0][4].design.font = '1;x:y';
        rejects(evil3, 'css injection through font');
    });

    t3('new pages round trip; icons and shapes of every kind', () => {
        const page = B.newPage('portfolio', key, 'en');
        const free = Object.assign(B.makeBlock('free', key), { w: 1120, h: { d: 700 } });
        B.shapeKinds.forEach((kind, i) => free.cols[0].push(Object.assign(B.makeBlock('shape', key), { kind, f: { d: [i * 120, 10, 100, 100] } })));
        W.HomepageStudioIcons.ids.slice(0, 40).forEach((icon, i) => free.cols[0].push(Object.assign(B.makeBlock('icon', key), { icon, f: { d: [(i % 20) * 50, 200 + 50 * Math.floor(i / 20), 40, 40] } })));
        page.blocks.splice(2, 0, free);
        const html = B.serialize(page);
        assert.equal(B.serialize(B.parse(html)), html);
        assert.ok(!/<[^>]*\s(?:on\w+|srcdoc|formaction)=/.test(html.replace(/<template[\s\S]*$/, '')));
        // every attribute of every tag is on the server whitelist
        const allowed = new Set(['lang', 'charset', 'name', 'content', 'class', 'style', 'id', 'alt', 'aria-hidden', 'aria-label', 'rel', 'open', 'src', 'href']);
        for (const m of html.matchAll(/<([a-z0-9]+)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*\/?>/g)) {
            for (const a of m[2].matchAll(/\s([a-z-]+)(?:="[^"]*")?/g)) assert.ok(allowed.has(a[1]) || m[1] === 'template', m[1] + ' ' + a[1]);
        }
        const tags = new Set([...html.matchAll(/<([a-z0-9]+)[\s>]/g)].map(m => m[1]));
        for (const t of tags) assert.ok(['html', 'head', 'meta', 'title', 'style', 'body', 'main', 'section', 'div', 'header', 'nav', 'footer', 'h1', 'h2', 'h3', 'p', 'span', 'a', 'img', 'figure', 'figcaption', 'blockquote', 'cite', 'ul', 'ol', 'li', 'strong', 'small', 'details', 'summary', 'hr', 'br', 'template', 'article'].includes(t), 'tag ' + t);
    });
    t3('art scenes of empty image places: render, scoped CSS, validation, gallery conversion, column opacity', () => {
        const page = freePage();
        const base = B.designCSS(page);
        assert.ok(!base.includes('.art.s'), 'no scene rules unless used');
        const img = page.blocks[1].cols[0][0];
        delete img.src; delete img.alt;
        img.src = ''; img.alt = '';
        for (const art of [1, 2, 3, 4, 5, 6]) {
            img.art = art;
            const html = B.serialize(page);
            assert.equal(B.serialize(B.parse(html)), html);
            assert.equal(html.includes(' s' + art + '" aria-hidden'), art > 1);
            assert.equal(B.designCSS(page).includes('.art.s' + art), art > 1);
        }
        img.art = 5;
        const css = B.designCSS(page);
        assert.ok(css.includes('.art.s5{background:radial-gradient(circle at 29% 25%') && css.includes('.art.s5::before{background:#668f87'), 'gallery v2 scene under its own class');
        assert.ok(css.includes('.art.s5 span{') && !css.includes('.gallery .v2'), 'no duplicated gallery selectors');
        for (const bad of [0, 7, 1.5, '4', null]) { img.art = bad; rejects(page, 'art ' + bad); }
        img.art = 4;
        page.blocks[1].cols[0][4].art = 4;
        rejects(page, 'art on a heading');
        const old = B.newPage('portfolio', key, 'en'); old.blocks[1].art = 2;
        rejects(old, 'art on a hero');
        // a gallery converted by toFree keeps its three scenes
        const g = { type: 'gallery', pad: 18, align: 'left', radius: 0, src: '', alt: '', src2: '', alt2: '', src3: px(1), alt3: 'c' };
        const r = [80, 20, 360, 360], m = { width: 1280, h: 400, roles: { image: { rect: r }, image2: { rect: [460, 20, 360, 360] }, image3: { rect: [840, 20, 360, 360] } } };
        const free = F.toFree(g, B.newPage('service', key, 'en'), { d: m });
        assert.equal(J(free.cols[0].map(i => i.art ?? 0)), '[4,5,0]');
        const host = B.newPage('service', key, 'en'); host.blocks.push(free);
        B.serialize(host);
        // opacity of a column child reaches both its background and its content
        const col = { type: 'columns', pad: 18, align: 'left', radius: 0, cols: [[{ type: 'feature', pad: 30, align: 'left', radius: 14, title: 'T', text: 'x', label: 'L', href: '#a', tint: true, design: { opacity: 70 } }], []] };
        const sh = { width: 1280, h: 300, roles: {} };
        for (const k of ['0.0:part', '0.0:inner', '0.0:main', '0.0:body', '0.0:cta']) sh.roles[k] = { rect: [80, 20, 300, 200], fontSize: 20 };
        const cf = F.toFree(col, B.newPage('service', key, 'en'), { d: sh });
        assert.ok(cf, 'column converts'); { const ops = cf.cols[0].map(i => i.design && i.design.opacity); assert.ok(ops.filter(o => o === 70).length >= 2, J(ops)); }
    });



    console.log('\n' + n3 + ' T3 tests passed');

}

// The eight dashboard themes, the miniatures of the dashboard list, the list's menu, the title switcher and the look editor from the view mode.
import assert from 'node:assert/strict'; import { APP_ORDER, ENGINE_ORDER, loadEngine, loadFiles, read, eq, noStyleAttr } from './harness.mjs'; import { HELLO } from './live-fakes.mjs';
import { mountApp, SEED } from './app.test.mjs';
const IDS = ['glass', 'aurora', 'minimal', 'blueprint', 'tactile', 'clay', 'instrument', 'deco'];
const HOME = APP_ORDER.map(f => 'ui/js/homedash/' + f).concat(['ui/js/desktop/apps/homedash-home.js']);
const TILES = [{ x: 0, y: 0, w: 3, h: 3, type: 'light', variant: 'dial' }, { x: 3, y: 0, w: 2, h: 1, type: 'switch', variant: 'pill' }];
const D = { id: 'd_aaaaaaaaaaab', name: 'One', revision: 1, updated_at: new Date().toISOString(), saved_by: 'user', look: { family: 'aurora', palette: { mode: 'signature' }, backdrop: { kind: 'theme' }, density: 'comfortable', radius_scale: 1 }, preview: TILES };
function home(extra) {
  const { window, document } = loadFiles(HOME, { dom: true }), calls = [], on = k => () => calls.push(k), pin = { state: 'off' };
  const h = window.HomeDashHome.create(Object.assign({ t: (k, v) => (v && v.name ? k + ':' + v.name : k), lang: 'en', onOpen: id => calls.push('open:' + id), onStarter: on('starter'), onEmpty: on('empty'), onHa: on('ha'), onImport: on('import'), sourceName: x => x, onDelete: on('delete'), pinState: () => pin.state, onPin: on('pin'), scheme: () => 'light' }, extra));
  document.body.appendChild(h.el); const q = s => h.el.querySelector(s);
  return { h, q, calls, pin, click: s => h.el.dispatchEvent({ type: 'click', target: q(s) }), fire: (type, ev) => h.el.dispatchEvent(Object.assign({ type, preventDefault() {}, stopPropagation() {} }, ev)) };
}
export const tests = [
  ['themes: eight ids, each with a base family, its own dark and light palette block and a place in the server catalog', () => {
    const { E } = loadEngine(ENGINE_ORDER, { dom: true }), css = read('ui/css/homedash-theme-palettes.css'), catalog = JSON.parse(read('internal/homedash/testdata/widget_catalog.json'));
    eq([...E.themes.IDS], IDS); eq(catalog.families, IDS);
    for (const id of IDS) { assert.ok(['glass', 'tactile', 'minimal', 'instrument'].includes(E.themes.base(id)), id); eq(E.themes.attrs(id), { 'data-hd-family': E.themes.base(id), 'data-hd-theme': id });
      assert.ok(css.includes('.hd-root[data-hd-theme="' + id + '"] {'), id + ' dark'); assert.ok(css.includes('.hd-root[data-hd-theme="' + id + '"][data-hd-scheme="light"] {'), id + ' light'); }
    assert.equal(E.themes.has('neon'), false); assert.equal(E.themes.scheme({ mode: 'signature' }, 'light'), 'light'); assert.equal(E.themes.scheme({ mode: 'dark' }, 'light'), 'dark'); }],
  ['mini: a root in the theme of the dashboard with one clamped tile per preview entry, no values, no style markup', () => {
    const { E } = loadEngine(APP_ORDER, { dom: true }), m = E.mini.create({ look: D.look, tiles: TILES.concat([{ x: 99, y: -4, w: 50, h: 'x', type: '<b>', variant: null }]), scheme: 'light' });
    eq(['data-hd-family', 'data-hd-theme', 'data-hd-palette', 'data-hd-scheme', 'data-hd-motion', 'aria-hidden'].map(a => m.el.getAttribute(a)), ['glass', 'aurora', 'signature', 'light', 'none', 'true']);
    const tiles = m.el.querySelectorAll('.hd-mini-tile'); eq(tiles.map(x => x.getAttribute('data-hd-size')), ['3x3', '2x1', '1x1']); assert.equal(m.el.textContent, ''); assert.equal(tiles[0].style.getPropertyValue('--hd-mw'), '276px');
    m.fit(E.mini.PAGE / 4); assert.equal(m.el.style.getPropertyValue('--hd-mini-s'), '0.25'); m.destroy();
    const odd = E.mini.create({ look: { family: 'neon' }, tiles: null }); assert.equal(odd.el.getAttribute('data-hd-theme'), 'glass'); assert.ok(odd.el.querySelector('.hd-mini-none')); odd.destroy();
    assert.equal(E.mini.create({ look: D.look, tiles: Array.from({ length: 60 }, () => TILES[1]) }).el.querySelectorAll('.hd-mini-tile').length, 24); }],
  ['home: a card with a look shows the miniature and the theme name, keeps the picture when only the pin changes and repaints it for another scheme', () => {
    let scheme = 'light'; const { h, q, pin } = home({ scheme: () => scheme }); h.render({ dashboards: [D] });
    const box = q('.hdx-card-preview'); assert.equal(box.querySelector('.hd-mini').getAttribute('data-hd-theme'), 'aurora'); assert.ok(q('.hdx-card-meta').textContent.startsWith('homedash.family.aurora')); assert.equal(q('.hdx-card-icon'), null);
    pin.state = 'on'; h.render({ dashboards: [D] }); assert.equal(q('.hdx-card-preview'), box, 'the same picture'); assert.equal(q('.hdx-card-pin').getAttribute('aria-pressed'), 'true');
    scheme = 'dark'; h.render({ dashboards: [D] }); assert.notEqual(q('.hdx-card-preview'), box); assert.equal(q('.hd-mini').getAttribute('data-hd-scheme'), 'dark'); h.destroy(); }],
  ['home: New dashboard opens the three starting points, a choice or Escape closes the menu, a read-only desktop has no button', () => {
    const { h, q, calls, click, fire } = home(), open = () => [q('[data-action="new-menu"]').getAttribute('aria-expanded'), q('.hdx-new-menu').hasAttribute('hidden')]; h.render({ dashboards: [D], templates: ['home_assistant'] });
    eq(open(), ['false', true]); click('[data-action="new-menu"]'); eq(open(), ['true', false]); assert.equal(q('.hdx-new-menu').querySelectorAll('.hdx-choice').length, 3);
    fire('keydown', { key: 'Escape', target: q('.hdx-new-menu') }); eq(open(), ['false', true]); click('[data-action="new-menu"]'); click('.hdx-new-menu [data-action="create-empty"]'); eq(calls, ['empty']); eq(open(), ['false', true]);
    h.render({ dashboards: [D], desktopReadonly: true }); assert.ok(q('[data-action="new-menu"]').hasAttribute('hidden')); }],
  ['app: Look opens over the live dashboard without the edit mode, saves a theme at once, Reset brings the found look back and Done releases the lock', async () => {
    const m = mountApp({ seed: SEED, dashboardId: SEED.id, en: true }); await m.clock.advance(50); m.es.last().emit('hello', HELLO); await m.clock.advance(20);
    const root = () => m.host.querySelector('.hd-root'), puts = () => m.server.calls.filter(c => c.method === 'PUT' && c.path === 'dashboard'), q = s => m.host.querySelector(s), foot = id => q('.hd-sheet-foot').dispatchEvent({ type: 'click', target: q('.hd-sheet-foot [data-action="' + id + '"]') });
    const before = root().getAttribute('data-hd-theme'), done = m.inst.run('look'); await m.clock.advance(20); assert.equal(m.inst.state().edit.mode, 'view'); assert.ok(q('.hd-look')); assert.equal(await m.inst.run('look'), false, 'one editor at a time');
    q('.hd-look-families').dispatchEvent({ type: 'click', target: q('[data-family="deco"]') }); assert.equal(root().getAttribute('data-hd-theme'), 'deco'); assert.equal(root().getAttribute('data-hd-family'), 'minimal'); noStyleAttr(q('.hd-look'));
    await m.clock.advance(900); assert.equal(puts().length, 1); assert.equal(puts()[0].body.document.look.family, 'deco');
    foot('reset'); assert.equal(root().getAttribute('data-hd-theme'), before); assert.ok(q('.hd-look'), 'the editor stays'); await m.clock.advance(900); assert.equal(puts().at(-1).body.document.look.family, before);
    foot('done'); assert.equal(await done, true); assert.equal(q('.hd-look'), null); assert.equal(await m.inst.enterEdit(), true, 'the lock is free'); m.inst.dispose(); }],
  ['app: the look editor closes for the edit mode, for the home view and on a read-only desktop', async () => {
    const m = mountApp({ seed: SEED, dashboardId: SEED.id, en: true }); await m.clock.advance(50); const look = () => m.host.querySelector('.hd-look');
    const a = m.inst.run('look'); await m.clock.advance(20); assert.ok(look()); assert.equal(await m.inst.enterEdit(), true); assert.equal(look(), null); await a; assert.equal(await m.inst.exitEdit(), 'left');
    const b = m.inst.run('look'); await m.clock.advance(20); assert.ok(look()); m.inst.setReadonly(true); assert.equal(look(), null); await b; assert.equal(await m.inst.run('look'), false); m.inst.setReadonly(false);
    const c = m.inst.run('look'); await m.clock.advance(20); await m.inst.home(); await m.clock.advance(20); assert.equal(m.inst.state().mode, 'home'); await c; eq((await m.inst.dashboards()).map(x => x.id), [SEED.id]); m.inst.dispose(); }]
];

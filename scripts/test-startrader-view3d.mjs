// StarTrader WP-K static checks: files, syntax, limits, forbidden strings, shape of the modules and the pure helpers.
// Usage: node scripts/test-startrader-view3d.mjs [--allow-missing]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { APP_DIR, ROOT_DIR, createSandbox, loadInto, CORE } from './startrader-test-kit.mjs';

const allowMissing = process.argv.includes('--allow-missing');

// K.0-13 order: the files of WP-K (models-props loads before models).
const FILES = ['models-props', 'models', 'view3d-star', 'view3d-sky', 'view3d-planet-shaders', 'view3d-planets', 'view3d-ships', 'view3d-fx-shaders', 'view3d-fx-particles', 'view3d-fx',
    'view3d-post', 'view3d-hyper', 'view3d-cameras', 'view3d', 'ship-viewer'];
const full = (n) => path.join(ROOT_DIR, APP_DIR, n + '.js');
const present = FILES.filter((n) => fs.existsSync(full(n)));
const missing = FILES.filter((n) => !present.includes(n));
const src = {};
for (const n of present) src[n] = fs.readFileSync(full(n), 'utf8');
const pendingNotes = [];

function pass(name) { console.log('PASS ' + name); }
function pending(name, why) { pendingNotes.push(name); console.log('PENDING ' + name + ' (' + why + ')'); }
function check(name, fn) {
    try {
        fn();
        pass(name);
    } catch (err) {
        console.log('FAIL ' + name + ': ' + (err && err.message ? err.message : err));
        process.exit(1);
    }
}
function needs(name, files, fn) {
    const absent = files.filter((n) => !present.includes(n));
    if (absent.length) {
        if (allowMissing) { pending(name, 'missing ' + absent.join(', ')); return; }
        console.log('FAIL ' + name + ': missing ' + absent.join(', '));
        process.exit(1);
    }
    check(name, fn);
}
function each(fn) { for (const n of present) fn(n, src[n]); }

// 1
if (missing.length && !allowMissing) {
    console.log('FAIL files-exist: missing ' + missing.join(', '));
    process.exit(1);
}
if (missing.length) pending('files-exist', 'missing ' + missing.join(', ')); else pass('files-exist');

// 2
check('syntax', () => each((n, s) => { new vm.Script(s, { filename: full(n) }); }));

// 3
check('line-limit', () => each((n, s) => {
    const lines = s.split('\n').length;
    assert.ok(lines < 1000, n + ' has ' + lines + ' lines');
    if (n === 'view3d-fx-shaders') assert.ok(lines < 450, n + ' has ' + lines + ' lines');
}));

// 4
check('header-iife', () => each((n, s) => {
    assert.match(s.split('\n')[0], /^\/\* StarTrader [\w-]+: /, n + ' header');
    assert.ok(s.includes('const ST = root.StarTrader = root.StarTrader || {};'), n + ' namespace line');
    assert.ok(s.includes("})(typeof window !== 'undefined' ? window : globalThis);"), n + ' IIFE closer');
    assert.ok(s.includes("'use strict';"), n + ' strict');
}));

// 5
check('fetch-only-models', () => each((n, s) => {
    if (n === 'models') return;
    assert.ok(!/\bfetch\(/.test(s), n + ' calls fetch(');
}));

// 6
check('forbidden-strings', () => each((n, s) => {
    for (const bad of ['http://', 'https://', '.innerHTML', 'new Function', 'insertAdjacentHTML']) {
        assert.ok(!s.includes(bad), n + ' contains ' + bad);
    }
    assert.ok(!/\beval\(/.test(s), n + ' contains eval(');
    assert.ok(!/\bimport\(/.test(s), n + ' contains import(');
    assert.ok(!/^\s*(import|export)\s/m.test(s), n + ' has module syntax');
    assert.ok(!/document\.write/.test(s), n + ' contains document.write');
}));

// 7
check('three-source', () => each((n, s) => {
    assert.ok(!/window\.THREE/.test(s), n + ' uses window.THREE');
    assert.ok(!/\bTHREE\./.test(s), n + ' uses THREE.');
    const count = (s.match(/AuraDriftThree/g) || []).length;
    assert.equal(count, n === 'view3d-fx-shaders' || n === 'view3d-planet-shaders' ? 0 : 1, n + ' AuraDriftThree count');
}));

// 8
check('missing-addons', () => each((n, s) => {
    for (const bad of ['OrbitControls', 'DRACOLoader', 'MeshoptDecoder', 'RoomEnvironment', 'KTX2Loader', 'setDRACOLoader', 'setMeshoptDecoder']) {
        assert.ok(!s.includes(bad), n + ' mentions ' + bad);
    }
}));

// 9
check('no-shadows', () => each((n, s) => {
    assert.ok(!/shadowMap\.enabled\s*=\s*true/.test(s), n + ' enables shadows');
    assert.ok(!/castShadow\s*=\s*true/.test(s), n + ' sets castShadow');
}));

// 10
check('class-prefix', () => each((n, s) => {
    const re = /className\s*=\s*(['"`])([^'"`]*)\1/g;
    let m;
    while ((m = re.exec(s))) assert.ok(m[2].startsWith('stt-'), n + ' className ' + m[2]);
}));

// 11
needs('material-names', ['models'], () => {
    const s = src.models;
    for (const name of ['st_body', 'st_hull', 'st_paint_a', 'st_paint_b', 'st_dark', 'st_metal', 'st_glass', 'st_glow_engine', 'st_glow_light',
        '/3d/startrader/v1/', 'manifest.json', 'versionedURL', 'BUILD_VERSION', '20000']) {
        assert.ok(s.includes(name), 'models.js lacks ' + name);
    }
});

// 12, 13
needs('software-probe', ['view3d', 'ship-viewer'], () => {
    for (const n of ['view3d', 'ship-viewer']) {
        assert.ok(src[n].includes('/swiftshader|llvmpipe|software/'), n + ' regex');
        assert.ok(src[n].includes('WEBGL_debug_renderer_info'), n + ' probe');
    }
});
needs('context-loss', ['view3d', 'ship-viewer'], () => {
    for (const n of ['view3d', 'ship-viewer']) {
        for (const w of ['webglcontextlost', 'webglcontextrestored', 'preventDefault', 'forceContextLoss']) assert.ok(src[n].includes(w), n + ' lacks ' + w);
    }
});

// Sandbox with the core modules and the WP-K files that exist, in K.0-13 order.
const sandbox = createSandbox();
loadInto(sandbox, CORE, { need: [] });
let loadError = null;
try { loadInto(sandbox, present, { need: [] }); } catch (err) { loadError = err; }
const ST = sandbox.StarTrader;

// 14
needs('exports-load', ['models'], () => {
    assert.equal(loadError, null, 'load threw: ' + (loadError && loadError.message));
    for (const k of ['manifest', 'load', 'ship', 'prop', 'standIn', 'acquire', 'release', 'stats', 'shipInfo', 'preload', 'instance', 'propInstance', 'onChange']) {
        assert.equal(typeof ST.models[k], 'function', 'ST.models.' + k);
    }
    const parts = ST.view3dParts || {};
    const wanted = { sky: 'view3d-sky', planets: 'view3d-planets', ships: 'view3d-ships', particles: 'view3d-fx-particles', fx: 'view3d-fx',
        post: 'view3d-post', hyper: 'view3d-hyper', cameras: 'view3d-cameras' };
    for (const k of Object.keys(wanted)) {
        if (!present.includes(wanted[k])) { pendingNotes.push('part ' + k); continue; }
        assert.equal(typeof (parts[k] && parts[k].create), 'function', 'ST.view3dParts.' + k + '.create');
    }
    if (present.includes('view3d-fx-shaders')) assert.ok(parts.fxShaders, 'fxShaders');
    if (present.includes('view3d')) { assert.equal(typeof ST.view3d.create, 'function'); assert.equal(typeof ST.view3d.supported, 'function'); }
    if (present.includes('ship-viewer')) assert.equal(typeof ST.shipViewer.create, 'function');
});

// 15
needs('fx-shaders-shape', ['view3d-fx-shaders'], () => {
    const fx = ST.view3dParts.fxShaders;
    assert.ok(typeof fx.NOISE === 'string' && fx.NOISE.length > 0, 'NOISE');
    const attrs = { axial: ['iPos', 'iDir'], flipbook: ['iFrame'], shell: ['uHitDir'], ring: ['iRad'], points: ['aFrame'] };
    for (const k of Object.keys(attrs)) {
        for (const side of ['vertex', 'fragment']) {
            const s = fx[k][side];
            assert.equal(typeof s, 'string', k + '.' + side);
            assert.ok(s.includes('void main'), k + '.' + side + ' main');
            assert.ok(!s.includes('#version') && !s.includes('#include'), k + '.' + side + ' directives');
        }
        const both = fx[k].vertex + fx[k].fragment;
        for (const a of attrs[k]) assert.ok(both.includes(a), k + ' names ' + a);
    }
    assert.equal(fx.fallbackParticles(), null);
    assert.equal(fx.fallbackFlipbook('fx-explosion-a', { a: '#000000', b: '#000000', c: '#ffffff', sky: '#000000' }), null);
});

// 16
needs('null-without-three', ['models', 'view3d', 'ship-viewer'], () => {
    assert.equal(ST.view3d.create({}), null);
    assert.equal(ST.shipViewer.create({}), null);
    assert.equal(ST.models.standIn('sparrow'), null);
    assert.equal(ST.models.instance('sparrow'), null);
    assert.equal(ST.models.stats().refs, 0);
});

// 17
needs('ship-info-derived', ['models'], () => {
    assert.ok(ST.hulls, 'ST.hulls is not loaded');
    assert.equal(ST.models.shipInfo('bastion').length, 120);
    assert.equal(ST.models.shipInfo('sparrow').engines.length, 1);
    assert.equal(ST.models.shipInfo('leviathan').engines.length, 3);
    const i = ST.models.shipInfo('sparrow');
    assert.equal(i.scale, 1);
    assert.equal(i.lights.length, 3);
    assert.ok(i.livery && i.livery.a, 'livery');
    assert.equal(ST.models.shipInfo('no-such-hull').radius, 12);
});

// marker overlay (A4)
needs('marks-overlay', ['view3d'], () => {
    assert.ok(src.view3d.includes('stt-view-marks'), 'view3d.js lacks the marker canvas');
    assert.ok(src.view3d.includes('ST.viewMarks'), 'view3d.js does not call ST.viewMarks');
});

// 18
needs('quality-table', ['view3d'], () => {
    const Q = ST.view3d.QUALITY;
    const keys = ['dpr', 'post', 'bloom', 'aa', 'msaa', 'skyFace', 'env', 'stars', 'twinkle', 'planetTex', 'planetSeg', 'clouds', 'atmosphere',
        'flare', 'particles', 'fxScale', 'bolts', 'trailPoints', 'beltRocks', 'beltDust', 'rockSpin', 'flashLights', 'shipsFull', 'shields'];
    const tiers = ['low', 'medium', 'high', 'ultra'];
    for (const t of tiers) {
        assert.ok(Q[t] && Object.isFrozen(Q[t]), t + ' row');
        for (const k of keys) assert.ok(k in Q[t], t + ' lacks ' + k);
    }
    // R6: rows nobody reads are not advertised (draw-call and triangle budgets, shellsAll); every row is read by a part
    for (const k of ['calls', 'triangles', 'shellsAll']) assert.ok(!(k in Q.high), 'unread row ' + k);
    for (const k of ['clouds', 'atmosphere']) assert.ok(src['view3d-planets'].includes('q.' + k), 'row ' + k + ' is not read by the planets');
    for (const k of ['dpr', 'particles', 'bolts']) {
        for (let i = 1; i < tiers.length; i++) assert.ok(Q[tiers[i]][k] >= Q[tiers[i - 1]][k], k + ' decreases at ' + tiers[i]);
    }
    assert.ok(Object.isFrozen(Q));
});

// 19
needs('math-mapping', ['view3d'], () => {
    const m = ST.view3d.math;
    assert.deepEqual(Array.from(m.toScene(10, 20, 0, 0)), [10, 0, -20]);
    assert.equal(m.rotY(0), Math.PI / 2);
    assert.equal(m.hullScale(9, 12), 1.5);
    assert.equal(m.hullScale(9, 0), 1);
    assert.equal(m.interp(0, 60, 0), -1);
    assert.equal(m.chase(9, 0, false).dist, 51.7);
    const c = m.chase(9, 1000, true);
    assert.equal(Number(c.dist.toFixed(6)), Number((51.7 * 1.25).toFixed(6)));
    assert.equal(c.ahead, 18 + 220);
    assert.equal(Number(c.height.toFixed(6)), Number((0.32 * 51.7 * 1.25 + 6).toFixed(6)));
});

// 21: prop ids come from the manifest; three rocks; unknown ids fall back safely
needs('props-from-manifest', ['models-props', 'models'], () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'ui', '3d', 'startrader', 'v1', 'manifest.json'), 'utf8'));
    const P = ST.modelsProps;
    const ids = P.idsOf(manifest);
    for (const id of Object.keys(manifest.props)) assert.ok(ids.includes(id), 'idsOf lacks ' + id);
    for (const id of ['mine', 'missile', 'buoy', 'escape-pod', 'derelict', 'station-military', 'station-research', 'station-mining', 'station-agri']) {
        assert.ok(manifest.props[id] && P.defOf(manifest, id), 'no default for ' + id);
    }
    assert.equal(P.defOf(manifest, 'escape-pod').node, 'escape_pod');
    assert.equal(P.defOf(manifest, 'no-such-prop'), null);
    /* a prop only the manifest knows becomes a table row of its own */
    const extra = { props: { 'station-extra': { file: 'station-extra.glb', length: 100, width: 40, height: 20, flat: true } } };
    assert.deepEqual(Object.assign({}, P.defOf(extra, 'station-extra')), { file: 'station-extra.glb', node: undefined, nodes: undefined, radius: 50, flat: true });
    assert.ok(P.idsOf(extra).includes('station-extra') && P.idsOf(extra).includes('pod'));
    assert.equal(P.ALIAS['station-base'], 'station-dock');
    assert.equal(P.halfLongest({ length: 4, width: 1.6, height: 1.6 }, 9), 2);
    assert.equal(P.halfLongest({ length: 3.2, width: 3.6, height: 3.6 }, 9), 1.8);
    assert.equal(P.halfLongest(null, 9), 9);
});
needs('three-rocks', ['models-props', 'models'], () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'ui', '3d', 'startrader', 'v1', 'manifest.json'), 'utf8'));
    const P = ST.modelsProps;
    assert.deepEqual(Array.from(P.rockNames(manifest.props.asteroids)), ['rock_0', 'rock_1', 'rock_2']);
    assert.deepEqual(Array.from(P.rockNames(null)), ['rock_0', 'rock_1', 'rock_2']);
    assert.deepEqual(Array.from(P.rockNames({ nodes: ['a', 'b'] })), ['a', 'b']);
    assert.equal(P.DEFAULTS.asteroids.nodes.length, 3);
    assert.ok(!src['models-props'].includes('rock_3') && !src.models.includes('rock_3'), 'a fourth rock is assumed');
    if (present.includes('view3d-planets')) assert.ok(!src['view3d-planets'].includes('rock_3') && !/i < 4\b/.test(src['view3d-planets']), 'planets assume four rocks');
    assert.equal(ST.models.prop('asteroids').id, 'asteroids');
    assert.equal(ST.models.prop('no-such-prop').id, 'pod');
    assert.equal(ST.models.prop('station-base').id, 'station-dock');
});
needs('station-rule', ['view3d', 'view3d-planets'], () => {
    for (const n of ['view3d', 'view3d-planets']) {
        assert.ok(src[n].includes('ST.propArt.stationProp'), n + ' does not use the shared station rule');
        assert.ok(/typeof ST\.propArt\.stationProp === 'function'/.test(src[n]), n + ' does not guard a missing ST.propArt');
        assert.ok(src[n].includes("'station-haven'") && src[n].includes("'station-ring'") && src[n].includes("'station-dock'"), n + ' lost the old three-way fallback');
    }
    assert.ok(src['view3d-planets'].includes("e.propId === 'station-dock'") || src['view3d-planets'].includes("propId === 'station-dock'"), 'the rock under a dock is not tied to station-dock');
    assert.ok(src['view3d-planets'].includes('ST.propArt.buoys') && src['view3d-planets'].includes("propInstance('buoy')"), 'buoys are not drawn');
});
needs('belt-from-shared-generator', ['view3d-planets'], () => {
    const s = src['view3d-planets'];
    assert.ok(s.includes('P.belt(') && s.includes('ST.propArt'), 'the belt does not come from ST.propArt.belt');
    assert.ok(s.includes('cellsNear') && s.includes('.rocks(') && s.includes('beltShare'), 'cells, rocks or the tier share are not used');
    const fill = s.slice(s.indexOf('function fillBelt'), s.indexOf('function writeBelt'));
    assert.ok(fill.length > 100 && !fill.includes('stream(') && !fill.includes('Math.random') && !s.includes("'belt', sys.id"), 'the 3D view keeps a random stream of its own for belt rocks');
    assert.ok(s.includes('beltBudget') && s.includes('a.keep - b.keep || a.d - b.d'), 'the 3D budget or its order differs from the 2D view');
    assert.ok(s.includes('REACH + REFILL') && !s.includes('indexOf(rk.node))'), 'far rocks pop in or an unknown node is drawn as kind 0');
    assert.ok(!s.includes('r.rx') && !s.includes('rz:'), 'belt rocks tumble: only the vertical axis may turn');
});
needs('shots-and-wrecks-as-models', ['view3d-fx', 'view3d-ships'], () => {
    assert.ok(/shotModel\('missile'\)/.test(src['view3d-fx']) && /shotModel\('mine'\)/.test(src['view3d-fx']), 'missile and mine models');
    assert.ok(src['view3d-fx'].includes("'torpedo'"), 'torpedo scale');
    assert.ok(src['view3d-ships'].includes("propInstance('derelict')") && src['view3d-ships'].includes('flags.derelict'), 'wrecks use the derelict prop');
});

// first browser session: the sky was a bright tiled nebula, the star washed the picture out, the capsule was missing
needs('sky-dark-and-seamless', ['view3d-sky'], () => {
    const s = src['view3d-sky'];
    const neb = s.slice(s.indexOf('const NEB_FRAG'), s.indexOf('const STAR_VERT'));
    assert.ok(neb.includes('fract(p * 0.1031)') && neb.includes('f * f * f * (f * (f * 6.0 - 15.0) + 10.0)'), 'the nebula hash or its blend can show lattice blocks again');
    assert.ok(!neb.includes('0.3183099'), 'the old product hash is back');
    const cap = /col \*= min\(1\.0, ([0-9.]+) \/ max\(l/.exec(neb);
    assert.ok(cap && Number(cap[1]) <= 0.15, 'the nebula may not exceed a dim luminance cap (space stays mostly dark)');
    assert.ok(/ST\.skyPalette\.of\(pal\)/.test(s) && /sc\.base/.test(s), 'the sky base does not come from the shared sky palette');
    const st = src['view3d-star'], disc = st.slice(st.indexOf('const DISC_FRAG'), st.indexOf('const BELT_Y'));
    assert.ok(st.includes('exp(-offset * offset)') && !st.includes('pow((el - 0.90)'), 'the signed prominence offset is squared without pow');
    assert.ok(/\* \(0\.[0-9]+ \+ 0\.[0-9]+ \* pow\(mu/.test(disc) && /PlaneGeometry\(2, 2\)/.test(st) && /smoothstep\(0.93, 1.03, r\)/.test(disc), 'the star disc lost its limb darkening, its soft edge or its camera-facing quad');
    assert.ok(/uColor/.test(disc) && /heat \* pow\(mu/.test(disc) && /exp\(-x \* /.test(disc) && /pn\(ang/.test(disc) && /DISC_Q/.test(st), 'the star disc lost its hot core, its limb colour or its corona with streamers');
    const peak = Number(/vec3\(1\.0, 0\.97, 0\.9\) \* ([0-9.]+), heat/.exec(disc)[1]);
    assert.ok(peak < 1.0, 'the star core is above the bloom threshold of 1 and washes the ships in front of it white');
    assert.ok(s.includes('function blocked()') && s.includes('star.fill'), 'flare occlusion or the shadow-side fill light is gone');
});
needs('capsule-from-shared-rule', ['view3d-fx'], () => {
    const s = src['view3d-fx'];
    assert.ok(/case 'death':/.test(s) && s.includes('ST.propArt') && s.includes('P.capsule(death.ev, t)'), 'the death event does not drive ST.propArt.capsule');
    assert.ok(s.includes("propInstance('escape-pod')") && s.includes('function freeCap'), 'the capsule model is not built or freed');
    assert.ok(/freeCap\(\);/.test(s.slice(s.indexOf('function dispose'))), 'dispose does not free the capsule');
    assert.ok(!/CAPSULE_SPEED|40 \* Math\.PI/.test(s), 'the 3D view keeps a capsule path rule of its own');
});
needs('planet-atmosphere-soft', ['view3d-planet-shaders'], () => {
    const s = src['view3d-planet-shaders'];
    assert.ok(s.includes('float path = b < 1.0') && !s.includes('pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0)'), 'the atmosphere shell has a hard outer edge again');
});
needs('fx-fire-is-warm', ['view3d-fx'], () => {
    assert.ok(/mixHex\(pc, '#ff9a4a', 0\.8\)/.test(src['view3d-fx']), 'the fallback explosions follow the galaxy palette instead of fire colours');
});
needs('own-fast-aa', ['view3d-post'], () => {
    const s = src['view3d-post'];
    assert.ok(s.includes('AA_FRAG') && !s.includes('FXAAPass'), 'the medium tier uses the vendor FXAA pass (texture reads in loops)');
});

// second round: the sky reads as deep blue space with structure, the capsule as a capsule, hardening of the view and the models
needs('sky-structure-and-palette', ['view3d-sky'], () => {
    const s = src['view3d-sky'];
    const neb = s.slice(s.indexOf('const NEB_FRAG'), s.indexOf('const STAR_VERT'));
    assert.ok(neb.includes('float ridge(') && neb.includes('float lane') && neb.includes('uCool') && neb.includes('uWarm'), 'filaments, dust lanes or the cool/warm split are gone');
    assert.ok((neb.match(/fbm\(p/g) || []).length >= 6, 'the nebula lost its layers of different scale');
    assert.ok(/function skyColours\(/.test(s) && /function bandOf\(/.test(s), 'the sky colours or the shared band are gone');
    assert.ok(/inBand/.test(s) && /big \? 12/.test(s), 'the dense star band or the bright glowing stars are gone');
    assert.ok(s.includes('TEMPS') && (s.match(/\{ c: '#/g) || []).length >= 6, 'star colours are not varied');
    assert.ok(neb.includes('h3(d * 913.0)'), 'the bake lost its dither (banding)');
});
// mean brightness of the baked nebula, from the shader's own constants: base plus the strongest emission stays a dim picture
needs('sky-mean-brightness-cap', ['view3d-sky'], () => {
    const neb = src['view3d-sky'];
    const cool = Number(/col \+= cool \* dens \* ([0-9.]+);/.exec(neb)[1]);
    const hi = Number(/\* ([0-9.]+) \* dens \* dens \* fil;/.exec(neb)[1]);
    const warm = Number(/col \+= uWarm \* ([0-9.]+) \* core;/.exec(neb)[1]);
    const cap = Number(/col \*= min\(1\.0, ([0-9.]+) \/ max\(l/.exec(neb)[1]);
    // cool and warm are scaled to luminance 0.30 (unit() in the bake); a coverage of one third is the worst case of the clouds
    const mean = 0.003 + (cool * 0.30 + hi * 0.65 * 0.3) * 0.33 + warm * 0.30 * 0.02;
    assert.ok(mean < 0.03, 'the nebula mean luminance estimate ' + mean.toFixed(4) + ' is not dark');
    assert.ok(cap <= 0.15, 'cap');
});
needs('capsule-and-death-camera', ['view3d-fx', 'view3d-cameras', 'view3d'], () => {
    assert.ok(/cap\.inst\.root\.rotation\.set\(0, 0, /.test(src['view3d-fx']), 'the capsule does not roll about its nose axis');
    assert.ok(src['view3d-fx'].includes('const tail = cap.len * 0.5'), 'the thruster glow is not at the middle of the tail');
    assert.ok(/function deathPose\(/.test(src['view3d-cameras']) && /death: deathBegin/.test(src['view3d-cameras']), 'no death camera');
    assert.ok(/ev\.heading/.test(src['view3d-cameras']) && src['view3d-cameras'].includes('Number.isFinite(ev.heading)'), 'the death camera ignores ev.heading');
    assert.ok(src.view3d.includes("ev.type === 'death'") && src.view3d.includes('parts.cameras.death'), 'view3d does not route the death event to the camera');
});
needs('lose-context-guarded', ['view3d', 'ship-viewer'], () => {
    for (const n of ['view3d', 'ship-viewer']) {
        assert.ok(/function loseContext\(/.test(src[n]) && src[n].includes('isContextLost') && src[n].includes("getExtension('WEBGL_lose_context')"), n + ' does not check the context first');
        const calls = src[n].split('.forceContextLoss(').length - 1;
        assert.equal(calls, 1, n + ' calls forceContextLoss outside the guard');
    }
});
needs('first-frame-held-back', ['view3d'], () => {
    const s = src.view3d;
    assert.ok(s.includes("canvas.style.visibility = 'hidden'") && s.includes('renderer.compile(far.scene') && s.includes("canvas.style.visibility = ''"), 'the first frames are shown while shaders compile');
});
needs('no-msaa-composer', ['view3d'], () => {
    const m = /msaa: \[([0-9, ]+)\]/.exec(src.view3d);
    assert.ok(m && m[1].split(',').every((v) => Number(v) === 0), 'a multisampled half-float composer target gave black frames at the ultra tier');
});
needs('view-pending', ['view3d'], () => {
    assert.ok(/pending\(\)/.test(src.view3d) && /setOptions, stats, pending, dispose/.test(src.view3d), 'the view object has no pending()');
    assert.ok(/standIns/.test(src['view3d-planets']), 'planets do not report stand-ins');
});
needs('pending-counts-this-scene-only', ['view3d'], () => {
    const i0 = src.view3d.indexOf('function pending()');
    const f = i0 >= 0 ? [src.view3d.slice(i0, src.view3d.indexOf('function stats()', i0))] : null;
    assert.ok(f, 'pending() not found');
    assert.ok(!/m\.pending \| 0\) \+/.test(f[0]) && /standIns/.test(f[0]), 'pending() counts unrelated model loads again instead of the scene stand-ins');
});
// decision E1: one sky colour source; the 3D sky draws with ST.skyPalette and only scales brightness (no pick, shift or saturation of its own)
needs('sky-colours-only-from-sky-palette', ['view3d-sky'], () => {
    const s = src['view3d-sky'];
    const neb = s.slice(s.indexOf('const NEB_FRAG'), s.indexOf('const STAR_VERT'));
    assert.ok(/ST\.skyPalette \? ST\.skyPalette\.of\(pal\)/.test(s), 'the 3D sky does not take its colours from ST.skyPalette');
    assert.ok(!/hueGap|hueOfHex|coolWarm|getHSL|setHSL|nearest to blue/.test(s), 'the 3D sky picks or shifts a colour of its own');
    assert.ok(!/mix\(uCool, vec3|vec3\(0\.62, 0\.74, 1\.0\)/.test(neb) && !/uCool \* vec3|uWarm \* vec3/.test(neb), 'the nebula shader mixes in a colour of its own');
    assert.ok(/function unit\(c\)/.test(s) && /c\[0\] \* m, c\[1\] \* m, c\[2\] \* m/.test(s), 'unit() scales the channels differently');
});
needs('camera-framing-round-2', ['view3d-cameras', 'ship-viewer'], () => {
    assert.ok(/const want = Math\.max\(34, 0\.95 \* sep \+ 22\)/.test(src['view3d-cameras']), 'the death camera does not keep wreck and capsule together');
    assert.ok(/function measure\(\)/.test(src['ship-viewer']) && /const fill = 0\.9/.test(src['ship-viewer']), 'the ship viewer does not frame the measured hull');
});
// each loop is one page load of a browser whose sessionStorage throws; the window name survives the reload like in a tab
let reloadsSeen = -1;
if (present.includes('models')) {
    reloadsSeen = 0;
    let name = '';
    for (let page = 0; page < 8; page++) {
        const sb = createSandbox();
        sb.name = name;
        sb.location = { reload() { reloadsSeen++; } };
        Object.defineProperty(sb, 'sessionStorage', { get() { throw new Error('denied'); } });
        sb.fetch = () => Promise.resolve({ status: 409, ok: false, json: () => Promise.resolve({}) });
        loadInto(sb, CORE, { need: [] });
        loadInto(sb, ['models-props', 'models'].filter((n) => present.includes(n)), { need: [] });
        await sb.StarTrader.models.load().catch(() => {});
        name = sb.name;
    }
}
needs('reload-cap-without-storage', ['models'], () => {
    assert.equal(reloadsSeen, 3, 'a broken sessionStorage must still cap the reloads at 3 (got ' + reloadsSeen + ')');
});

// ---- final round (V3D) -------------------------------------------------------------------------------------------------------
const MANIFEST = { version: 1, ships: {} };
// R1: a manifest request that is still in flight when the last user lets go must not leave the cache stuck on a dead promise
let retry = null;
if (present.includes('models')) {
    const sb = createSandbox();
    const waiting = [];
    let calls = 0;
    sb.AuraDriftThree = {};
    sb.fetch = () => { calls++; return new Promise((resolve) => waiting.push(() => resolve({ status: 200, ok: true, json: () => Promise.resolve(MANIFEST) }))); };
    loadInto(sb, CORE, { need: [] });
    loadInto(sb, ['models-props', 'models'].filter((n) => present.includes(n)), { need: [] });
    const M = sb.StarTrader.models;
    M.acquire();
    const first = M.load();
    M.release();
    waiting.shift()();
    const late = await first;
    const again = M.load();
    const callsAfter = calls;
    if (waiting.length) waiting.shift()();
    const m2 = await again;
    retry = { late, callsAfter, got: !!m2, kept: !!M.manifest() };
}
needs('manifest-refetched-after-release', ['models'], () => {
    assert.equal(retry.late, null, 'the stale answer is dropped');
    assert.equal(retry.callsAfter, 2, 'the next load() must fetch the manifest again (it reused the dead request)');
    assert.ok(retry.got && retry.kept, 'the second manifest request did not fill the cache');
});
// R4: a tab that has run for a while forgets its earlier reloads; a loop (fast reloads) stays capped
async function reloadsWith(upMs, stored) {
    const sb = createSandbox();
    const store = { 'aurago.startrader.version-reload': String(stored) };
    sb.sessionStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
    sb.performance = { now: () => upMs };
    let n = 0;
    sb.location = { reload() { n++; } };
    sb.fetch = () => Promise.resolve({ status: 409, ok: false, json: () => Promise.resolve({}) });
    loadInto(sb, CORE, { need: [] });
    loadInto(sb, ['models-props', 'models'].filter((x) => present.includes(x)), { need: [] });
    await sb.StarTrader.models.load().catch(() => {});
    return { n, stored: store['aurago.startrader.version-reload'] };
}
let quickLoop = null, oldTab = null;
if (present.includes('models')) { quickLoop = await reloadsWith(2000, 3); oldTab = await reloadsWith(120000, 3); }
needs('reload-count-forgotten-after-a-minute', ['models'], () => {
    assert.equal(quickLoop.n, 0, 'a reload loop (3 reloads within a minute) must stay capped');
    assert.equal(oldTab.n, 1, 'a tab that ran for two minutes must heal itself again after earlier reloads');
    assert.equal(oldTab.stored, '1', 'the count starts again from the forgotten state');
});

// R2 / R8: the software probe judges every quality tier; a browser without WebGL 2 gets its own reason
function fakeGl(name, hidden) {
    return {
        getExtension: (n) => (n === 'WEBGL_debug_renderer_info' && !hidden ? { UNMASKED_RENDERER_WEBGL: 1, UNMASKED_VENDOR_WEBGL: 2 } : null),
        getParameter: (p) => (p === 1 ? name : p === 2 ? 'Google Inc.' : ''), isContextLost: () => false
    };
}
function viewSandbox(glName, o = {}) {
    const sb = createSandbox();
    const gl = o.noWebgl2 ? null : fakeGl(glName, o.hidden);
    sb.document = { createElement: () => ({ className: '', style: {}, addEventListener() {}, remove() {}, getContext: (t) => (t === 'webgl2' ? gl : null) }) };
    sb.AuraDriftThree = {
        WebGLRenderer: class { constructor() { if (o.noWebgl2) throw new Error('no context'); } getContext() { return gl; } dispose() {} forceContextLoss() {} }
    };
    loadInto(sb, CORE, { need: [] });
    loadInto(sb, present, { need: [] });
    return { sb };
}
needs('software-probe-every-tier', ['view3d', 'ship-viewer'], () => {
    for (const quality of ['auto', 'low', 'medium', 'high', 'ultra']) {
        const { sb } = viewSandbox('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)');
        const V = sb.StarTrader.view3d;
        assert.equal(V.create({ settings: () => ({ quality }) }), null, quality + ': a software rasteriser must not get the 3D view');
        assert.equal(V.lastFailure, 'software', quality + ': failure reason');
        assert.equal(sb.StarTrader.shipViewer.create({ settings: () => ({ quality }) }), null, quality + ': ship viewer');
    }
    const hw = viewSandbox('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)');
    try { hw.sb.StarTrader.view3d.create({ settings: () => ({ quality: 'low' }) }); } catch (_) { /* the fake renderer lacks the rest */ }
    assert.notEqual(hw.sb.StarTrader.view3d.lastFailure, 'software', 'a hardware name was taken for software');
    const p = viewSandbox('llvmpipe (LLVM 15.0.7, 256 bits)').sb.StarTrader.view3d.probe();
    assert.deepEqual([p.ok, p.reason, p.webgl2], [false, 'software', true]);
    assert.equal(viewSandbox('Intel(R) UHD Graphics').sb.StarTrader.view3d.probe().ok, true);
});
needs('no-webgl2-has-its-own-reason', ['view3d'], () => {
    const { sb } = viewSandbox('', { noWebgl2: true });
    assert.equal(sb.StarTrader.view3d.supported(), false);
    assert.equal(sb.StarTrader.view3d.create({ settings: () => ({ quality: 'high' }) }), null);
    assert.equal(sb.StarTrader.view3d.lastFailure, 'webgl2');
    assert.equal(sb.StarTrader.view3d.probe().reason, 'webgl2');
});

// R3, R7, R10-R14, L1: what the sources must do (the browser pictures show the rest)
needs('wrecks-are-pooled', ['view3d-ships'], () => {
    const s = src['view3d-ships'];
    assert.ok(s.includes('pool[WRECK_KEY]') && !s.includes('!inst.wreck && list.length < POOL_MAX'), 'wrecks are rebuilt each time they come back');
});
needs('srgb-follows-the-composer', ['view3d', 'view3d-sky', 'view3d-planets', 'view3d-fx', 'view3d-fx-particles'], () => {
    assert.ok(/srgb\(\) \{[\s\S]{0,200}p\.enabled \? 0 : 1/.test(src.view3d), 'view3d has no K.srgb from the composer state');
    for (const n of ['view3d-sky', 'view3d-planets', 'view3d-fx', 'view3d-fx-particles']) assert.ok(src[n].includes('K.srgb()'), n + ' reads the tier instead of the composer state');
});
needs('both-views-draw-the-same', ['view3d-ships', 'view3d-fx', 'view3d-sky'], () => {
    const s = src['view3d-ships'];
    assert.ok(s.includes('stanceColor(rec.ent.stance)') && !s.includes('rec.ent.livery.glow ? tmpC.set'), 'far ships are not dots in their stance colour');
    assert.ok(s.includes('ST.shipArt.DAMAGE') && s.includes('lim.heavy') && s.includes('lim.smoke'), 'damage smoke thresholds do not come from ST.shipArt.DAMAGE');
    assert.ok(s.includes('wreckSpin(rec.ent') && !s.includes('rotation.set(0.25 * Math.sin'), 'the wreck turn does not come from ST.shipArt.wreckSpin');
    assert.ok(src['view3d-fx'].includes('ST.shipArt.blastOf(r)') && src['view3d-fx'].includes('blast.scale'), 'the blast class does not come from ST.shipArt.blastOf');
    const sky = src['view3d-sky'];
    assert.ok(!sky.includes("typeof info.binary === 'object'") && sky.includes('shadeHex(colHex, -0.2)') && sky.includes('star.sx + 2.5 * R'), 'the companion star differs from decision G8');
    // the fallbacks are exactly the numbers of decision G7
    assert.ok(s.includes('t * 0.12 + ((ent.id * 2.399963) % 6.283185)') && s.includes('d.smoke > 0 ? d.smoke : 0.5') && s.includes('d.heavy > 0 ? d.heavy : 0.25'), 'G7 fallbacks');
});
needs('set-up-in-slices', ['view3d', 'view3d-sky', 'view3d-planets'], () => {
    assert.ok(/yieldNow\(\) \{ return turn\(\); \}/.test(src.view3d) && src.view3d.includes('.then(() => turn()).then(() => run(i + 1))'), 'setSystem does not yield between the parts');
    assert.ok(src.view3d.includes('compileAsync') && src.view3d.includes('gate > 0 && drawn === 0'), 'the shader link is not done in parallel');
    assert.ok(/parts\.sky\.busy\(\)/.test(src.view3d) && /parts\.planets\.busy\(\)/.test(src.view3d), 'pending() does not count the slices');
    assert.ok(src['view3d-sky'].includes('compileAsync') && src['view3d-sky'].includes('fenceSync') && src['view3d-sky'].includes('busy: function () { return bakeBusy; }'), 'the nebula bake is one block again');
    assert.ok(src['view3d-planets'].includes('ST.planetArt.request(') && !/ST\.planetArt\.texture\(e\.body, size\)/.test(src['view3d-planets']), 'planet textures are made in one block again');
});

// R9 / G5: the turntable stops drawing and asking for frames while its window is not visible, and comes back
needs('turntable-honours-isactive', ['ship-viewer'], () => {
    const v = src['ship-viewer'];
    assert.ok(v.includes('opts.isActive') && /if \(!active\(\)\) \{[\s\S]{0,400}return;\s*\}/.test(v), 'tick does not stop while inactive');
    assert.ok(v.includes('napTimer') && /clearTimeout\(napTimer\)/.test(v) && /function wake\(\)/.test(v), 'the sleeping turntable cannot come back or leaks its timer');
});

// follow-up round (V3D): H1 fall-back by frame time, plumes by the 2D rule, hull colours of the 2D picture, the turntable's late model
needs('slow-meter-fake-clock', ['view3d'], () => {
    const { sb } = viewSandbox('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)');
    const make = sb.StarTrader.view3d.slowMeter;
    assert.equal(typeof make, 'function', 'ST.view3d.slowMeter is missing');
    const ok = { active: true, lowest: true, busy: false };
    // runs `seconds` of frames of `dt` seconds with the state; returns how often the meter answered true
    const run = (m, seconds, dt, st) => { let n = 0; for (let t = 0; t < seconds; t += dt) if (m.tick(dt, st)) n++; return n; };
    let m = make();
    assert.equal(run(m, 5, 0.2, ok), 0, 'the first 5 seconds after set-up must not count');
    assert.equal(run(m, 12, 0.2, ok), 1, 'a mean of 200 ms at the lowest tier calls onSlow exactly once');
    assert.equal(run(m, 30, 0.2, ok), 0, 'onSlow is never called again for the same view');
    m = make(); run(m, 5, 0.01, ok);
    assert.equal(run(m, 20, 0.05, ok), 0, 'a mean of 50 ms is fast enough');
    assert.equal(run(m, 20, 0.082, ok), 1, 'a mean above 80 ms is too slow');
    m = make(); run(m, 5, 0.01, ok);
    assert.equal(run(m, 20, 0.2, Object.assign({}, ok, { lowest: false })), 0, 'frames at a higher tier do not count');
    assert.equal(run(m, 20, 0.2, Object.assign({}, ok, { busy: true })), 0, 'frames with set-up work pending do not count');
    assert.equal(run(m, 20, 0.2, Object.assign({}, ok, { active: false })), 0, 'frames while the view is inactive do not count');
    // slow frames in pieces shorter than the window, interrupted by an inactive spell, never add up
    m = make(); run(m, 5, 0.01, ok);
    let hits = 0;
    for (let i = 0; i < 6; i++) { hits += run(m, 3, 0.2, ok); hits += run(m, 1, 0.2, { active: false, lowest: true, busy: false }); }
    assert.equal(hits, 0, 'an inactive spell restarts the window');
    m = make(); run(m, 5, 0.01, ok); m.reset();
    assert.equal(run(m, 4.5, 0.2, ok), 0, 'reset() (a new system) opens a new grace period');
    const v = src.view3d;
    assert.ok(/opts\.onSlow\(\)/.test(v) && /meter\.tick\(gap/.test(v) && /meter\.reset\(\)/.test(v), 'create() does not feed the meter and call opts.onSlow');
});
needs('plumes-follow-the-2d-rule', ['view3d-ships'], () => {
    const s = src['view3d-ships'];
    assert.ok(s.includes('3 * re * (0.6 + 0.8 * thr + (rec.boost ? 0.4 : 0))') && s.includes('(0.6 + 2.2 * burn)') && s.includes('const wid = 0.3 * size'), 'the plume size is not the 2D rule of drawGlows');
    assert.ok(!/stats\.accel/.test(s) && /Number\.isFinite\(ent\.ctl\.thrust\)/.test(s), 'the burn must be ctl.thrust, never a change of speed');
    assert.ok(/burn <= 0\.05\) continue/.test(s), 'a ship that does not burn still draws a cone');
    assert.ok(/trailPos = new T\.BufferAttribute\(new Float32Array\(trailCap \* 3 \* 3\)/.test(s) && /s === 0 \? a : 0/.test(s), 'the trail ribbon has hard edges (three vertices per point, clear at both sides)');
    assert.ok(/const view = smooth\(0\.45, 0\.95, sin\) \* smooth\(0\.7, 0\.97, eyeD \/ headD\)/.test(s) && /const reach = 1 - smooth\(0\.8 \* rec\.r, 2\.5 \* rec\.r/.test(s), 'the trail is not faded along the eye ray, towards the camera and with its length (the pole behind the own ship)');
    const frag = s.slice(s.indexOf('const PLUME_FRAG'), s.indexOf('const TRAIL_VERT'));
    assert.ok(/abs\(dot\(normalize\(vN\), normalize\(-vP\)\)\)/.test(frag) && /smoothstep\(0\.0, 0\.14, vT\)/.test(frag), 'the cone edge and its root are not soft');
    const vert = s.slice(s.indexOf('const PLUME_VERT'), s.indexOf('const PLUME_FRAG'));
    assert.ok(/along = abs\(dot\(flame, normalize\(-nozzle\)\)\)/.test(vert) && /p\.z \*= 1\.0 - 0\.9 \* smoothstep/.test(vert) && /vA = 1\.0 - smoothstep/.test(vert) && /\* vA;/.test(frag), 'the cone is not shortened when seen along its axis');
});
needs('ship-colours-follow-the-2d-sprite', ['view3d-sky'], () => {
    const s = src['view3d-sky'];
    const num = (n) => { const m = new RegExp('const ' + n + ' = ([0-9.]+);').exec(s); assert.ok(m, n + ' is missing'); return Number(m[1]); };
    assert.ok(num('SHIP_ENV') >= 0.3 && num('SHIP_ENV') <= 0.6 && num('SHIP_HEMI') >= 2 && num('SHIP_FILL') >= 2, 'the fill of the shadow side is below what lifts a hull to its 2D colours');
    assert.ok(num('SHIP_HEMI') <= 4 && num('SHIP_FILL') <= 3.5, 'the fill is so strong that the star no longer shades the hull');
    assert.ok(s.includes('environmentIntensity = SHIP_ENV') && s.includes('near ? SHIP_HEMI : 0.25') && s.includes("DirectionalLight(new t3.Color('#e6e9fa'), SHIP_FILL)"), 'the lights do not use the constants');
});
needs('turntable-ignores-a-late-model-of-an-older-hull', ['ship-viewer'], () => {
    // ST.models.instance() answers at once (the real model or a stand-in); a model that arrives later is announced by name through
    // onChange and only the current hull's name rebuilds the instance, so no sequence number is needed
    const v = src['ship-viewer'];
    assert.ok(/ST\.models\.onChange\(\(name\) => \{\s*if \(name === 'ship:' \+ hull \|\| name === '\*manifest'\) buildInstance\(\);/.test(v), 'a model of another hull rebuilds the turntable');
    assert.ok(/inst = ST\.models\.instance\(hull, livery\)/.test(v), 'the instance is not asked for synchronously');
});

// 20
check('timers-paired', () => each((n, s) => {
    if (/requestAnimationFrame/.test(s)) assert.ok(/cancelAnimationFrame/.test(s), n + ' lacks cancelAnimationFrame');
    if (/setTimeout/.test(s)) assert.ok(/clearTimeout/.test(s), n + ' lacks clearTimeout');
}));

if (pendingNotes.length) console.log('NOTE pending: ' + pendingNotes.join(', '));
console.log('DONE view3d static checks' + (missing.length ? ' (missing files: ' + missing.join(', ') + ')' : ''));

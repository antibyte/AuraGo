import assert from 'node:assert/strict';
import { createMenus } from '../ui/js/desktop/apps/minigolf-menus.js';
import fs from 'node:fs';
import { MAX_NAME_LENGTH, PALETTE, DEFAULT_COLORS, FLOOR_SURFACES, colorValue, assignColors, cleanName, uniqueNames, worldIds, formatToPar, fillText, powerHex, createQualityGovernor, flagPolePivot, clothPinFactors, edgeSamples } from '../ui/js/desktop/apps/minigolf-shared.js';
import { formatPower, formatDistance, placeMeter, placePointer } from '../ui/js/desktop/apps/minigolf-hud.js';
import { holeStars, starTally } from '../ui/js/desktop/apps/minigolf-menus.js';
import { laneGeometry, obstacleOutlines } from '../ui/js/desktop/apps/minigolf-minimap.js';
import { rankPlayers, relativeToPar, holeGrade, finishedHoles, gradeTitle } from '../ui/js/desktop/apps/minigolf-scorecard.js';
import { tutorialStart, tutorialNext, tutorialView } from '../ui/js/desktop/apps/minigolf-tutorial.js';

const close = (actual, expected, tolerance, message) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} vs ${expected}`);

// --- Shared palette, names and helpers (Task 1) -------------------------------
assert.equal(MAX_NAME_LENGTH, 24);
assert.equal(PALETTE.length, 8);
assert.equal(new Set(PALETTE.map(color => color.id)).size, 8, 'unique colour ids');
assert.equal(new Set(PALETTE.map(color => color.hex)).size, 8, 'unique colour values');
assert.deepEqual(DEFAULT_COLORS, ['cream', 'coral', 'sky', 'lilac']);
assert.equal(colorValue('cream'), '#fff0c5', 'player 1 keeps the HUD cream everywhere');
assert.equal(colorValue('teal'), PALETTE[7].hex);
assert.equal(colorValue('unknown'), '#fff0c5');
assert.deepEqual(assignColors(['coral', undefined]), ['coral', 'cream'], 'a new player whose default is taken gets the first free colour');
assert.deepEqual(assignColors(['teal', 'teal', 'x']), ['teal', 'coral', 'sky']);
assert.equal(cleanName('  Ada\x07 ', 'Player 1'), 'Ada');
assert.equal(cleanName('\x00\x1f  ', 'Player 2'), 'Player 2');
assert.equal(cleanName('x'.repeat(30)), 'x'.repeat(24));
assert.equal(Array.from(cleanName(String.fromCodePoint(0x1f600).repeat(30))).length, 24, 'cuts code points');
assert.equal(cleanName('Ada' + ' '.repeat(21) + 'Lovelace'), 'Ada', 'trims again after cutting');
assert.deepEqual(uniqueNames(['Ada 2', 'Ada', 'ada']), ['Ada 2', 'Ada', 'ada 3']);
assert.deepEqual(uniqueNames(['y'.repeat(24), 'y'.repeat(24)]), ['y'.repeat(24), 'y'.repeat(22) + ' 2'], 'suffix stays within 24 code points');
assert.deepEqual(worldIds([{ world: 'temple' }, { world: 'pirate' }, { world: 'temple' }, { world: 'Bad' }]), ['temple', 'pirate']);
assert.ok(FLOOR_SURFACES.has('grass') && FLOOR_SURFACES.has('sand') && !FLOOR_SURFACES.has('wood'));
assert.equal(formatToPar(0, 'Par'), 'Par');
assert.equal(formatToPar(-2, 'Par'), String.fromCharCode(0x2212) + '2');
assert.equal(formatToPar(3, 'Par'), '+3');
assert.equal(fillText('{a} / {b}', { a: '$&', b: 2 }), '$& / 2', 'placeholders fill literally, even with $ in a name');
assert.equal(powerHex(0), '#7fe0a6');
assert.equal(powerHex(0.25), '#bfdc98');
assert.equal(powerHex(0.5), '#ffd789');
assert.equal(powerHex(1), '#ff8f77');

// The hole flag is a world-space triangle. Turning that node about Z orbits the cloth
// around the origin (course 1's hoist rises about 36 cm at 0.045 rad). The pivot is the hoist.
{
    const flag = [[8.03, 0.82, -6.2], [8.03, 0.55, -6.2], [8.42, 0.67, -6.2]];
    const pivot = flagPolePivot(flag);
    close(pivot[0], 8.03, 1e-9, 'hoist x');
    close(pivot[1], 0.685, 1e-9, 'hoist mid height');
    close(pivot[2], -6.2, 1e-9, 'hoist z');
    const angle = 0.045, local = flag.map(point => [point[0] - pivot[0], point[1] - pivot[1], point[2] - pivot[2]]);
    const turned = point => [point[0] * Math.cos(angle) + point[2] * Math.sin(angle), point[1], -point[0] * Math.sin(angle) + point[2] * Math.cos(angle)];
    for (const point of local.slice(0, 2)) {
        const next = turned(point);
        assert.ok(Math.hypot(next[0], next[2]) < 1e-9, 'the hoist stays on the pole');
    }
    const fly = turned(local[2]);
    assert.ok(Math.hypot(fly[0] - local[2][0], fly[2] - local[2][2]) > 0.01, 'the fly still waves');
    const orbited = flag[0];
    const risen = orbited[0] * Math.sin(angle) + orbited[1] * Math.cos(angle);
    assert.ok(Math.abs(risen - orbited[1]) > 0.3, 'the old world-Z turn lifts this flag off the pole');
    assert.equal(flagPolePivot([[0, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 0]]), null, 'two vertical edges are not a pole');
    assert.equal(flagPolePivot([[0, 0, 0]]), null);
}

// Decorative flags are cloth on a pole. The hoist weight stays 0 and the fly reaches 1.
{
    const pole = [];
    for (let y = 0; y <= 2.2; y += 0.04) for (let step = 0; step < 8; step++) {
        const angle = step / 8 * Math.PI * 2;
        pole.push([Math.cos(angle) * 0.034, y, Math.sin(angle) * 0.034]);
    }
    const hoist = [0.03, 1.8, 0], fly = [0.03, 1.8, 1.05], neck = [0.03, 1.8, 0.1];
    const [hoistPin, flyPin, neckPin] = clothPinFactors([hoist, fly, neck], pole);
    assert.equal(hoistPin, 0, 'cloth on the pole does not sway');
    assert.equal(flyPin, 1, 'the fly takes the full wind');
    assert.ok(neckPin > 0 && neckPin < 1, `the cloth bends away from the pole (${neckPin})`);
    assert.deepEqual(clothPinFactors([fly], []), [1], 'cloth with nothing to hold it still sways');
    assert.deepEqual(clothPinFactors([], pole), []);
    // A pole edge can run the whole mast with vertices only at the ends. The hoist
    // in the middle is on the wood, and still a metre from either vertex.
    const sparse = [[0, 0, 0], [0, 2, 0], [0.02, 0, 0]];
    const middle = [0.02, 1, 0];
    assert.equal(clothPinFactors([middle], sparse)[0], 1, 'end vertices alone do not hold the middle of the hoist');
    assert.equal(clothPinFactors([middle], edgeSamples(sparse, [0, 1, 2]))[0], 0, 'samples along the pole edge hold it');
}

// Auto quality: medium first, low below 38 FPS after 6 s, back after ~10 s >= 55 FPS and 12 s.
const governor = createQualityGovernor();
let clock = 0;
const feed = (fps, seconds) => {
    const changes = [], end = clock + seconds;
    while (clock < end - 1e-9) { clock += 1 / fps; const change = governor.frame(1 / fps, clock); if (change) changes.push({ change, at: clock }); }
    return changes;
};
assert.equal(governor.tier, 'medium', 'auto starts at medium');
const slow = feed(30, 8);
assert.deepEqual(slow.map(entry => entry.change), ['down']);
assert.ok(slow[0].at > 6, `no downgrade within 6 s (${slow[0].at.toFixed(2)} s)`);
assert.deepEqual(feed(60, 10), [], 'no upgrade within 12 s of the downgrade');
const fast = feed(60, 4);
assert.deepEqual(fast.map(entry => entry.change), ['up']);
assert.ok(fast[0].at - slow[0].at >= 12, 'upgrade waits 12 s');
assert.equal(governor.tier, 'medium');

// --- HUD formats (Task 5) -----------------------------------------------------
const nb = '\xa0';
assert.equal(formatPower(0.54, 11.2, 'de').percent, '54' + nb + '%');
assert.equal(formatPower(0.54, 11.2, 'en').percent, '54%');
assert.equal(formatPower(0.54, 11.2, 'de').text, '54' + nb + '% · ≈' + nb + '11' + nb + 'm');
assert.equal(formatPower(0.3, 0.42, 'de').distance, '≈' + nb + '0,4' + nb + 'm', 'below 1 m: 0.1 m steps');
assert.equal(formatPower(0.3, 7.3, 'de').distance, '≈' + nb + '7,5' + nb + 'm', 'below 10 m: 0.5 m steps');
assert.equal(formatPower(0.3, 7.3, 'en').distance, '≈' + nb + '7.5' + nb + 'm');
assert.equal(formatPower(0.3, NaN, 'en').text, '30%');
assert.equal(formatPower(0.3, 2, 'not a tag!').percent, '30%', 'invalid language tags fall back to English');
assert.deepEqual(placeMeter({ x: 100, y: 200, visible: true }, 800, 600, 96), { x: 108, y: 88 });
assert.deepEqual(placeMeter({ x: 780, y: 200, visible: true }, 800, 600, 96), { x: 676, y: 88 }, 'mirrors left at the right edge');
assert.deepEqual(placeMeter({ x: 100, y: 40, visible: true }, 800, 600, 96), { x: 108, y: 56 }, 'mirrors below at the top edge');
assert.deepEqual(placeMeter({ visible: false }, 800, 600, 96), { x: 352, y: 492 }, 'hidden ball: bottom centre');
// Cup pointer (polish round): on the stage edge in the direction of the cup, inset 24 px, turned to that direction.
{
    const right = placePointer({ x: 1, y: 0 }, 800, 600, 44);
    assert.deepEqual([right.x, right.y], [754, 278], 'right edge, vertically centred');
    close(right.angle, 0, 1e-9, 'points right');
    const down = placePointer({ x: 0, y: 1 }, 800, 600, 44);
    assert.deepEqual([down.x, down.y], [378, 554], 'bottom edge, horizontally centred');
    close(down.angle, Math.PI / 2, 1e-9, 'points down');
    const diagonal = placePointer({ x: Math.SQRT1_2, y: Math.SQRT1_2 }, 800, 600, 44);
    assert.deepEqual([diagonal.x, diagonal.y], [654, 554], 'a diagonal stops at the nearer edge');
    close(diagonal.angle, Math.PI / 4, 1e-9, 'points along the diagonal');
    const left = placePointer({ x: -1, y: 0 }, 800, 600, 44);
    assert.deepEqual([left.x, left.y], [2, 278], 'left edge');
    close(Math.abs(left.angle), Math.PI, 1e-9, 'points left');
    assert.deepEqual([placePointer({ x: 1, y: 0 }, 30, 30, 44).x, placePointer({ x: 1, y: 0 }, 30, 30, 44).y], [-7, -7], 'a stage smaller than the inset keeps the pointer at its centre');
    close(placePointer(null, 800, 600, 44).angle, 0, 1e-9, 'no direction is treated as right');
    // HUD panels in the corners: the pointer slides along the top edge out of the plaque, or drops below the panels.
    const zones = { left: [210, 250], right: [550, 190] };
    const upLeft = placePointer({ x: -Math.SQRT1_2, y: -Math.SQRT1_2 }, 800, 600, 44, 24, zones);
    assert.deepEqual([upLeft.x, upLeft.y], [216, 2], 'top edge: slides right, clear of the plaque and the map');
    close(upLeft.angle, -Math.PI * .75, 1e-9, 'still points up-left');
    const upRight = placePointer({ x: Math.SQRT1_2, y: -Math.SQRT1_2 }, 800, 600, 44, 24, zones);
    assert.deepEqual([upRight.x, upRight.y], [500, 2], 'top edge: slides left, clear of the chips');
    const leftSide = placePointer({ x: -1 / Math.sqrt(1.04), y: -.2 / Math.sqrt(1.04) }, 800, 600, 44, 24, zones);
    assert.deepEqual([leftSide.x, leftSide.y], [2, 256], 'left edge beside the map: drops below the panels');
    const crowded = placePointer({ x: -Math.SQRT1_2, y: -Math.SQRT1_2 }, 800, 600, 44, 24, { left: [300, 250], right: [340, 190] });
    assert.deepEqual([crowded.x, crowded.y], [102, 256], 'no room on the top edge: drops below the panels');
    assert.deepEqual([placePointer({ x: 1, y: 0 }, 800, 600, 44, 24, zones).x, placePointer({ x: 1, y: 0 }, 800, 600, 44, 24, zones).y], [754, 278], 'a free edge is untouched');
}

// Stars and the plaque distance (polish round 2).
assert.deepEqual([[undefined, 3], [0, 3], [1, 2], [1, 3], [2, 3], [3, 3], [4, 3]].map(([strokes, par]) => holeStars(strokes, par)), [0, 0, 3, 3, 3, 2, 1], 'one star over par, two at par, three under; no value gives none');
assert.equal(holeStars(1, 2), 3, 'an ace on par 2 earns three stars');
assert.deepEqual(starTally({ holes: { a: 1, b: 3, gone: 1 } }, [{ id: 'a', par: 3 }, { id: 'b', par: 3 }, { id: 'c', par: 4 }]), { stars: 5, max: 9 }, 'unknown holes are ignored, max is three per course');
assert.deepEqual(starTally(null, [{ id: 'a', par: 3 }]), { stars: 0, max: 3 });
assert.equal(formatDistance(3.4, 'de'), '3,4' + nb + 'm');
assert.equal(formatDistance(12.4, 'de'), '12' + nb + 'm', 'no decimals from 10 m');
assert.equal(formatDistance(3.4, 'en'), '3.4' + nb + 'm');

// --- Lane map geometry (Task 6) ----------------------------------------------
const lane = laneGeometry({
    bounds: { min: [-5, -1, -5], max: [5, 2, 5] },
    water: [{ min: [2, -1, -1], max: [3, 0, 1] }],
    colliders: [
        { type: 'mesh', surface: 'grass', vertices: [-1, 0, -3, 1, 0, -3, 1, 0, 3, -1, 0, 3], indices: [0, 1, 2, 0, 3, 2] },
        { type: 'mesh', surface: 'sand', vertices: [1, 0, -1, 2, 0, -1, 2, 0, 1], indices: [0, 2, 1] },
        { type: 'mesh', surface: 'wood', vertices: [-1.2, 0.3, -3, -1, 0.3, -3, -1, 0.3, 3, -1.2, 0.3, 3, -1.2, 0, -3], indices: [0, 1, 2, 0, 2, 3, 4, 0, 3] }
    ]
});
assert.equal(lane.floor.grass.length, 12, 'both grass triangles count regardless of winding');
assert.equal(lane.floor.sand.length, 6);
assert.equal(lane.walls.length, 12, 'rail tops count, the vertical rail side does not');
assert.deepEqual(lane.frame, { min: [-1.5, -3.5], max: [2.5, 3.5] }, 'floor bounds plus 0.5 m');
assert.deepEqual(lane.water, [{ min: [2, -1], max: [3, 1] }]);
assert.deepEqual(laneGeometry({ bounds: { min: [-5, -1, -4], max: [5, 2, 4] } }).frame, { min: [-5, -4], max: [5, 4] }, 'no floor falls back to bounds');
const typedLane = laneGeometry({ bounds: { min: [-5, -1, -5], max: [5, 2, 5] }, colliders: [{ type: 'mesh', surface: 'grass', vertices: Float32Array.of(-1, 0, -3, 1, 0, -3, 1, 0, 3, -1, 0, 3), indices: Uint32Array.of(0, 1, 2, 0, 3, 2) }] });
assert.deepEqual(typedLane.floor.grass, lane.floor.grass, 'typed collider arrays give the same lane triangles');
const area = (list, at) => ((list[at + 2] - list[at]) * (list[at + 5] - list[at + 1]) - (list[at + 4] - list[at]) * (list[at + 3] - list[at + 1])) / 2;
assert.equal(new Set([area(lane.floor.grass, 0), area(lane.floor.grass, 6), area(lane.floor.sand, 0)].map(Math.sign)).size, 1, 'floor triangles share one winding, so one fill never cancels overlaps');
const gate = { obstacles: [{ id: 'gate', position: [0, 0.3, 0], halfExtents: [1, 0.1, 1], colliders: [{ position: [0, 0, 0], halfExtents: [1, 0.1, 0.2] }, { position: [0, 0, 0], halfExtents: [0.2, 0.1, 1] }] }] };
const xs = outline => outline.filter((_, index) => index % 2 === 0), zs = outline => outline.filter((_, index) => index % 2 === 1);
const still = obstacleOutlines(gate);
assert.equal(still.length, 2, 'one outline per obstacle part');
close(Math.max(...xs(still[0])), 1, 1e-9, 'unrotated bar width'); close(Math.max(...zs(still[0])), 0.2, 1e-9, 'unrotated bar depth');
const round = obstacleOutlines({ obstacles: [{ id: 'post', position: [1, 0.3, 2], colliders: [{ shape: 'ball', position: [0, 0, 0], radius: 0.5 }, { shape: 'cylinder', position: [1, 0, 0], radius: 0.25, halfHeight: 0.3 }] }] });
assert.equal(round.length, 2, 'ball and cylinder parts get an outline');
close(Math.max(...xs(round[0])), 1.5, 1e-9, 'ball outline radius'); close(Math.max(...zs(round[0])), 2.5, 1e-9, 'ball outline depth'); close(Math.max(...xs(round[1])), 2.25, 1e-9, 'cylinder outline centre and radius');
const turned = obstacleOutlines(gate, [{ id: 'gate', position: [2, 0.3, 0], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] }]);
close(Math.max(...xs(turned[0])), 2.2, 1e-9, 'physics pose turns and moves the bar'); close(Math.max(...zs(turned[0])), 1, 1e-9, 'turned bar depth');
close(Math.min(...xs(obstacleOutlines({ obstacles: [{ id: 'box', position: [2, 0, 0], halfExtents: [0.5, 0.1, 0.5] }] })[0])), 1.5, 1e-9, 'single-box obstacle');

// --- Ranking and par (Task 8) --------------------------------------------------
const ranking = rankPlayers([{ scores: [3, 4], strokes: 0 }, { scores: [2, 4], strokes: 0 }, { scores: [3, 3], strokes: 0 }, { scores: [5, 5], strokes: 0 }]);
assert.deepEqual(ranking.map(entry => [entry.index, entry.place, entry.total]), [[1, 1, 6], [2, 1, 6], [0, 3, 7], [3, 4, 10]], 'ties share a place (1, 1, 3)');
const parRound = { courseIds: ['a', 'b'], holeIndex: 1, completed: false }, parCourses = [{ id: 'a', par: 2 }, { id: 'b', par: 3 }];
assert.equal(relativeToPar({ scores: [3], strokes: 2, done: true }, parRound, parCourses), 0, 'a finished current hole counts');
assert.equal(relativeToPar({ scores: [3], strokes: 2, done: false }, parRound, parCourses), 1, 'an open hole does not count');
assert.equal(relativeToPar({ scores: [3, 2], strokes: 0, done: true }, { courseIds: ['a', 'b'], holeIndex: 2, completed: true }, parCourses), 0, 'a completed round counts every hole once');

// Hole grades, the finished-hole count behind the "±Par" dash, and the banner titles.
assert.deepEqual([[1, 4], [2, 4], [3, 4], [4, 4], [5, 4], [8, 4], [1, 1], [1, 2], [2, 5]].map(([strokes, par]) => holeGrade(strokes, par)), ['ace', 'eagle', 'birdie', 'par', 'bogey', 'over', 'ace', 'ace', 'eagle']);
assert.equal(holeGrade(1, 4), 'ace', 'one stroke on a par 4 is an ace, not an eagle');
assert.equal(holeGrade(2, 4), 'eagle');
assert.equal(finishedHoles({ scores: [], strokes: 2, done: false }, parRound), 0, 'a fresh player mid-hole has no finished hole');
assert.equal(finishedHoles({ scores: [], strokes: 2, done: true }, parRound), 1, 'done on the current hole counts');
assert.equal(finishedHoles({ scores: [3, 2], strokes: 0, done: true }, { courseIds: ['a', 'b'], holeIndex: 2, completed: true }), 2, 'a completed round counts every hole once');
const echo = key => key;
assert.equal(gradeTitle('ace', echo), 'hole_in_one');
assert.equal(gradeTitle('over', echo), 'sunk');
assert.deepEqual(['eagle', 'birdie', 'par', 'bogey'].map(name => gradeTitle(name, echo)), ['eagle', 'birdie', 'par', 'bogey']);

// --- Tutorial state machine (Task 9) ----------------------------------------
let step = tutorialStart();
assert.equal(step.step, 'aim');
assert.equal(tutorialNext(step, { type: 'cancel' }), step, 'a cancelled drag keeps the step');
step = tutorialNext(step, { type: 'drag', strength: 0.05 }); assert.equal(step.step, 'power');
assert.equal(tutorialNext(step, { type: 'drag', strength: 0.1 }).step, 'power');
step = tutorialNext(step, { type: 'strength', strength: 0.25 }); assert.equal(step.step, 'release');
step = tutorialNext(step, { type: 'shot' }); assert.equal(step.step, 'watch');
assert.equal(tutorialNext(step, { type: 'panel' }).step, 'watch');
step = tutorialNext(step, { type: 'resolved' }); assert.equal(step.step, 'done');
assert.deepEqual(tutorialNext(step, { type: 'confirm' }), { step: null, finished: true });
assert.deepEqual(tutorialNext(step, { type: 'shot' }), { step: null, finished: true });
assert.deepEqual(tutorialNext(step, { type: 'panel' }), { step: null, finished: true });
assert.equal(tutorialNext(tutorialNext(tutorialStart(), { type: 'turn' }), { type: 'shot' }).step, 'watch', 'an early shot jumps to watch');
assert.deepEqual(tutorialNext(tutorialStart(), { type: 'skip' }), { step: null, finished: true });
const finished = tutorialNext(tutorialStart(), { type: 'skip' });
assert.equal(tutorialNext(finished, { type: 'shot' }), finished, 'a finished tutorial stays finished');
const powerStep = { step: 'power', finished: false };
assert.equal(tutorialView(powerStep, { canAim: true }).text, 'tutorial_power');
assert.equal(tutorialView(powerStep, { canAim: true, camera: true }).text, 'tutorial_camera', 'camera mode hides the aiming steps');
assert.equal(tutorialView(powerStep, { canAim: true, panel: true }), null);
assert.equal(tutorialView(powerStep, { canAim: true, ballVisible: false }).anchor, 'top');
assert.equal(tutorialView({ step: 'done', finished: false }, {}).anchor, 'help');
// Every text the tutorial shows has an English string.
const english = JSON.parse(fs.readFileSync(new URL('../ui/lang/desktop/en.json', import.meta.url), 'utf8'));
for (const name of ['aim', 'power', 'release', 'watch', 'done']) {
    const view = tutorialView({ step: name, finished: false }, { canAim: true });
    for (const key of [view.text, view.keys].filter(Boolean)) assert.ok(english['minigolf.' + key], 'missing en string minigolf.' + key);
}
assert.ok(english['minigolf.' + tutorialView(powerStep, { canAim: true, camera: true }).text], 'missing en string for the camera hint');
assert.ok(english['minigolf.hole_in_one'], 'missing en string minigolf.hole_in_one');
assert.ok(english['minigolf.overview'], 'missing en string minigolf.overview');
for (const key of ['weather', 'weather_hint', 'group_weather', 'weather_clear', 'weather_cloudy', 'weather_rain', 'weather_storm', 'weather_puddles']) {
    assert.ok(english['minigolf.' + key], 'missing en string minigolf.' + key);
}

// The start page puts the practice card beside the full round, so the Tab order follows the layout.
{
    let html = '';
    const menus = createMenus({ showPanel: value => { html = value; }, panel: { addEventListener() {} }, tr: key => key, esc: String, icon: () => '', assetURL: path => path });
    const worlds = [{ id: 'pirate' }, { id: 'temple' }];
    menus.menu({ step: 'home', courses: [{ id: 'a', world: 'pirate', par: 2 }, { id: 'b', world: 'temple', par: 3 }], worlds, best: {} });
    assert.deepEqual([...html.matchAll(/data-round="([^"]+)"/g)].map(match => match[1]), ['full', 'practice', 'pirate', 'temple']);
}

console.log('minigolf ui: all checks passed');

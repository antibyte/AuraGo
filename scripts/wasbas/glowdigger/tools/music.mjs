// music.mjs - tunes, sound effects, note table and texts of GLOWDIGGER (all original)
const NAMES = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
// n = 1 is C4 (261.6 Hz)
export function noteNo(name) {
  const m = /^([A-G]#?)(\d)$/.exec(name);
  if (!m) throw new Error('bad note ' + name);
  return 1 + NAMES[m[1]] + (Number(m[2]) - 4) * 12;
}
export function noteTable(count) {
  const out = [];
  for (let n = 1; n <= count; n++) {
    const f = 261.63 * Math.pow(2, (n - 1) / 12);
    const half = 1750000 / f;                    // T-states per half period
    const total = Math.max(2, Math.round((half - 40) / 13));
    const n1 = Math.max(1, Math.min(255, Math.ceil(total / 2)));
    const n2 = Math.max(1, Math.min(255, total - n1));
    out.push(n1, n2);
  }
  return out;
}

// Tune source: bars of "NOTE:eighths" tokens; "R:n" = rest; a second note after '/' alternates with the first every
// frame (a poor man's chord). A silent frame separates repeated notes. u = frames per eighth note.
function tune(u, text) {
  const out = [];
  let prev = -1;
  for (const tok of text.trim().split(/\s+/)) {
    if (tok === '|') continue;
    const [nm, len] = tok.split(':');
    const [a, b] = nm.split('/');
    const n1 = a === 'R' ? 0 : noteNo(a);
    const n2 = b ? noteNo(b) : 0;
    let frames = Math.round(Number(len) * u);
    if (n1 === prev && n1 !== 0 && frames > 2) { out.push(0, 0, 1); frames -= 1; }
    out.push(n1, n2, frames);
    prev = n1;
  }
  out.push(255);
  return out;
}

// In-game tune "Lamp Hop": four-bar hook in A minor, then a turn-around. 9 frames per eighth.
const GAME = `
 A5:1 C6:1 E6:2/A4 C6:1 A5:1 E5:2/A4 |
 F5:1 A5:1 C6:2/F4 A5:1 F5:1 C5:2/F4 |
 C6:1 B5:1 G5:2/C5 E5:1 G5:1 C6:2/C5 |
 D6:1 C6:1 B5:2/G4 G5:1 B5:1 D6:2/G4 |
 A5:1 C6:1 E6:2/A4 C6:1 A5:1 E5:2/A4 |
 F5:1 A5:1 C6:2/F4 A5:1 F5:1 C5:2/F4 |
 E6:1 D6:1 C6:2/C5 B5:1 C6:1 E6:2/C5 |
 D6:2/G4 B5:1 G5:1 D6:2/G4 R:2 |
 E6:2/A4 E6:1 D6:1 C6:2/A4 A5:2/A4 |
 F6:2/F4 E6:1 C6:1 A5:2/F4 C6:2/F4 |
 G5:2/C5 C6:2/C5 E6:2/C5 G6:2/C5 |
 D6:1 B5:1 G5:1 B5:1 D6:2/G4 R:2 |
`;
// Title tune: slower, rising arpeggios. 10 frames per eighth.
const TITLE = `
 E5:2 G5:2 C6:4/C5 | B5:2 G5:2 D6:4/G4 | C6:2 A5:2 E6:4/A4 | D6:2 B5:2 G5:4/G4 |
 A5:2 C6:2 E6:4/A4 | F6:2 E6:2 D6:2 C6:2/F4 | B5:2 D6:2 G6:4/G4 | C6:6/C5 R:2 |
 E6:2 D6:2 C6:2 B5:2 | A5:2 C6:2 E6:4/A4 | F5:2 A5:2 C6:2 F6:2/F4 | E6:2 D6:2 C6:4/C5 |
 B5:2 C6:2 D6:2 G5:2/G4 | A5:2 B5:2 C6:2 E6:2/A4 | D6:2 C6:2 B5:2 D6:2/G4 | C6:6/C5 R:2 |
`;
export const TUNES = { GAME: tune(9, GAME), TITLE: tune(10, TITLE) };

const seq = (...n) => [...n.map((x) => (typeof x === 'string' ? noteNo(x) : x)), 255];
const range = (a, b, step = 1) => { const r = []; for (let n = a; step > 0 ? n <= b : n >= b; n += step) r.push(n); return r; };
export const SFX = {
  JUMP: seq(...range(16, 30, 3)),
  SPRING: seq(...range(12, 40, 4)),
  CRYSTAL: seq(40, 40, 44, 44, 47, 47, 47, 47),
  CRUMBLE: seq(14, 10, 14, 8, 12, 6, 10, 5),
  LIFT: seq(13, 13, 17, 17, 20, 20, 25, 25, 29, 29, 32, 32, 37, 37, 37, 37),
  DEATH: seq(...range(34, 5, -1).flatMap((n, i) => (i % 2 ? [n, n] : [n + 3, n]))),
  OVER: seq(...range(24, 8, -2).flatMap((n) => [n, n, n, n])),
  BLIP: seq(44),
  TICK: seq(33),
  LOW: seq(12, 12, 0, 0, 7, 7),
  SWITCH: seq(25, 25, 22, 22, 29, 29, 32, 32, 20, 20),
};

const centre = (row, attr, text) => [Math.floor((32 - text.length) / 2), row, attr, ...[...text].map((c) => c.charCodeAt(0)), 0];
const str = (text) => [...text].map((c) => c.charCodeAt(0));
export const TEXTS = {
  HUD1: [0, 22, 0x47, ...str('BATT'), 0],
  HUD2: [19, 22, 0x47, ...str('SCORE'), 0],
  HUD3: [19, 23, 0x46, ...str('HIGH'), 0],
  CAVERN: [...str('CAVERN '), 0],
  PAUSED: [...str(' PAUSED '), 0],
  GAMEOVER: [...str('  GAME  OVER  '), 0],
  PANEL: [...str('              '), 0],
  HIGH: [...str('HIGH SCORE '), 0],
  SCORE: [...str('FINAL SCORE '), 0],
  PRESS: [...str('PRESS SPACE OR FIRE'), 0],
  TITLE: [
    ...centre(6, 0x45, 'AN ORIGINAL CAVE ROBOT GAME'),
    ...centre(8, 0x47, 'COLLECT EVERY GLOW CRYSTAL'),
    ...centre(10, 0x47, "BEFORE PIP'S BATTERY RUNS OUT"),
    ...centre(12, 0x44, 'O P MOVE    SPACE JUMP'),
    255,
  ],
  END: [
    ...centre(2, 0x45, 'WELL DONE, PIP!'),
    ...centre(4, 0x47, 'ALL TWELVE CAVERNS ARE LIT'),
    ...centre(6, 0x46, 'THE MINE GLOWS AGAIN'),
    ...centre(10, 0x44, 'BUT DEEPER TUNNELS WAIT BELOW'),
    ...centre(12, 0x44, 'AND THE BATTERIES DRAIN FASTER'),
    ...centre(22, 0x46, 'PRESS SPACE TO DIVE AGAIN'),
    255,
  ],
};
export const SCROLL = str(
  '    GLOWDIGGER    GUIDE PIP THROUGH THE CRYSTAL MINES   COLLECT EVERY GLOW CRYSTAL BEFORE THE BATTERY RUNS DOWN, THEN STEP INTO THE LIFT   ' +
  'O AND P, 5 AND 8 OR THE ARROW KEYS MOVE, SPACE JUMPS (TAP FOR A HOP)   M MUSIC, H PAUSE   CRUMBLING FLOORS DO NOT LAST, BELTS CARRY YOU, SPRINGS BOUNCE   SPARKS RUN ON RAILS, DRIPS FALL, STEAM BURNS, LEVERS OPEN DOORS   ' +
  'AN ORIGINAL GAME IN Z80 MACHINE CODE FOR THE WASBAS SPECTRUM EMULATOR    ',
).concat([0]);

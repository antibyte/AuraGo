### Task 2: Song tool and the probe's song

Songs get the pipeline pictures got in Task 1. `scripts/build-aura-saga-audio.mjs` turns a FLAC master into a seamless looping Ogg Vorbis file under `ui/3d/aura-saga/v1/<story>/audio/` and records it in `assets/aura-saga/stories/<story>/songs.json` (contract, sections 0 (D10 to D14) and 7). It reuses `encodeSong` of Aura Drift (trim, a baked loop crossfade of 3.5 s, -16 LUFS, Ogg Vorbis 96 kbps), so the loop is in the file and the client only sets `loop = true`. A master whose SHA-256 differs from `songs.json` is refused unless `--accept-new-master <id>` names it; files in `audio/` that `songs.json` does not list are removed. It needs ffmpeg 8 or newer with `libvorbis`.

The probe's song is a synthetic test master that the tool renders itself (`--make-test-master`, a calm pad in D dorian with a bell every five seconds; `-fflags +bitexact`, so the master is reproducible). It proves the path and is not music of the quality phase 5 needs: a YuE2 master replaces it with one command when the user makes one (the style text is in contract section 7). The master is never committed. This task renders it into `../aura-saga-songs`, a folder beside the worktree, so no shared work folder is touched.

The step writes `songs.json` in its first form (empty hashes, zero sizes); the tool fills in `sourceBytes`, `sourceSha256`, `bytes`, `sha256`, `lufs` and `peakDb` after the whole run succeeds.

**Files:**
- Create: `scripts/build-aura-saga-audio.mjs`
- Create: `assets/aura-saga/stories/probe/songs.json` (first form; the tool completes it)
- Generated: `ui/3d/aura-saga/v1/probe/audio/thema.ogg` (written by the tool)

- [ ] **Step 1: Write the song tool**

File: `scripts/build-aura-saga-audio.mjs`

```js
// AuraSaga song tool: FLAC master -> seamless looping Ogg Vorbis under ui/3d/aura-saga/v1/<story>/audio/, recorded in
// assets/aura-saga/stories/<story>/songs.json.
//   node scripts/build-aura-saga-audio.mjs <story> --songs DIR [--make-test-master <id>] [--accept-new-master <id>]
// DIR holds the masters <id>.flac (YuE2 Studio output, or the synthetic test master this tool renders); they are never committed.
// A master whose SHA-256 differs from songs.json is refused unless --accept-new-master <id> names it. Files in audio/ that
// songs.json does not list are removed. Needs ffmpeg 8 with libvorbis (and ffprobe is not needed).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeSong, SONG_RATE } from './aura-drift-song-encode.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ID_RE = /^[a-z0-9_]{1,40}$/;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const fail = message => { throw new Error(message); };

function run(command, args) {
    const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    if (result.error) fail(`Cannot run ${command}: ${result.error.message}`);
    if (result.status !== 0) fail(`${command} failed (exit ${result.status}): ${args.join(' ')}\n${(result.stderr || '').trim().split('\n').slice(-6).join('\n')}`);
    return `${result.stderr}\n${result.stdout}`;
}

// ---- the synthetic test master: calm D dorian ambient, 60 bpm feel ----
// Pad: D3 A3 F4 C5 (sine plus a faint 2nd harmonic), each with its own slow swell rate so the chord breathes; the right channel is
// detuned by 0.3 % and swells out of phase. Drone: D2. Bell: every 5 s, A5 / C6 / D6 / G5 chosen from floor(t/5), fast attack,
// exponential decay (~2.5 s), panned by the bell number. No fades: the encoder's baked loop crossfade handles the ends. All times are seconds; the expression is a pure function of t.
const PAD = [[146.83, 0.037, 0.0, 0.050], [220.0, 0.053, 1.7, 0.044], [349.23, 0.043, 3.1, 0.032], [523.25, 0.061, 4.4, 0.020]];
function channel(side) {
    const detune = side ? 1.003 : 1, shift = side ? 2.1 : 0;
    const pad = PAD.map(([f, rate, phase, amp]) => {
        const fr = (f * detune).toFixed(3), swell = `(0.55+0.45*sin(2*PI*${rate}*t+${(phase + shift).toFixed(2)}))`;
        return `${amp}*${swell}*(sin(2*PI*${fr}*t)+0.18*sin(4*PI*${fr}*t))`;
    }).join('+');
    const drone = `0.05*(0.7+0.3*sin(2*PI*0.021*t+${(0.8 + shift).toFixed(2)}))*sin(2*PI*${(73.42 * detune).toFixed(3)}*t)`;
    const k = 'floor(t/5)', tt = 'mod(t,5)', m = `mod(${k}*3+floor(${k}/3),4)`;
    const note = `if(eq(${m},0),880,if(eq(${m},1),1046.5,if(eq(${m},2),1174.66,783.99)))`;
    const pan = side ? `(0.5-0.3*sin(${k}*1.9))` : `(0.5+0.3*sin(${k}*1.9))`;
    const bell = `${pan}*0.11*min(${tt}*250,1)*exp(-${tt}*2.2)*(sin(2*PI*${note}*${tt})+0.3*exp(-${tt}*3)*sin(2*PI*2.76*${note}*${tt}))`;
    return `${pad}+${drone}+${bell}`;
}
export const TEST_MASTER_EXPR = `${channel(0)}|${channel(1)}`;

function renderTestMaster(dest, seconds) {
    const graph = `aevalsrc='${TEST_MASTER_EXPR}':s=${SONG_RATE}:d=${seconds},aecho=0.8:0.55:430|690:0.28|0.2`;
    run('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', graph, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'flac', '-sample_fmt', 's32', '-bits_per_raw_sample', '24', dest]);
}

// ---- songs.json ----
const ENTRY_KEYS = ['file', 'origin', 'licence', 'title', 'style', 'bpm', 'requestedSeconds', 'sourceBytes', 'sourceSha256', 'bytes', 'sha256', 'lufs', 'peakDb'];
function validate(data, story) {
    const bad = text => fail(`songs.json: ${text}`);
    if (!data || data.version !== 1) bad('version must be 1');
    if (data.story !== story) bad(`story must be "${story}"`);
    const enc = data.encode ?? {};
    if (!(enc.loopFade >= 1 && enc.loopFade <= 8) || !(enc.kbps >= 64 && enc.kbps <= 192) || !(enc.trimThresholdDb <= -30)) bad('encode needs loopFade (1-8 s), kbps (64-192) and trimThresholdDb (<= -30)');
    const entries = Object.entries(data.songs ?? {});
    if (!entries.length) bad('songs must hold at least one song');
    for (const [id, song] of entries) {
        const at = `songs.${id}`;
        if (!ID_RE.test(id)) bad(`${at}: id must match ${ID_RE}`);
        if (song.file !== `audio/${id}.ogg`) bad(`${at}.file must be audio/${id}.ogg`);
        if (song.origin !== 'yue2' && song.origin !== 'synthetic') bad(`${at}.origin must be yue2 or synthetic`);
        if (typeof song.licence !== 'string' || !song.licence) bad(`${at}.licence is required`);
        if (song.origin === 'yue2' && song.licence !== 'unverified') bad(`${at}: origin yue2 requires licence "unverified"`);
        if (song.origin === 'synthetic' && !song.licence.startsWith('own')) bad(`${at}: origin synthetic requires a licence starting with "own"`);
        for (const key of ['title', 'style']) if (typeof song[key] !== 'string' || !song[key] || song[key].length > 400) bad(`${at}.${key} must be a text of 1-400 characters`);
        if (!(Number.isFinite(song.bpm) && song.bpm >= 0 && song.bpm <= 300)) bad(`${at}.bpm must be 0-300 (0 = free time)`);
        if (!Number.isInteger(song.requestedSeconds) || song.requestedSeconds < 20 || song.requestedSeconds > 600) bad(`${at}.requestedSeconds must be an integer 20-600`);
        if (!Number.isInteger(song.sourceBytes) || song.sourceBytes < 0) bad(`${at}.sourceBytes must be an integer >= 0`);
        if (song.sourceSha256 !== '' && !/^[0-9a-f]{64}$/.test(song.sourceSha256)) bad(`${at}.sourceSha256 must be empty or a hex digest`);
        for (const key of ['bytes', 'lufs', 'peakDb']) if (!Number.isFinite(song[key])) bad(`${at}.${key} must be a number`);
        if (typeof song.sha256 !== 'string' || (song.sha256 !== '' && !/^[0-9a-f]{64}$/.test(song.sha256))) bad(`${at}.sha256 must be empty or a hex digest`);
    }
    return enc;
}
const manifestText = data => {
    const songs = {};
    for (const [id, song] of Object.entries(data.songs)) songs[id] = Object.fromEntries(ENTRY_KEYS.map(key => [key, song[key]]));
    return JSON.stringify({ version: 1, story: data.story, encode: { loopFade: data.encode.loopFade, kbps: data.encode.kbps, trimThresholdDb: data.encode.trimThresholdDb }, songs }, null, 2) + '\n';
};

// ---- main ----
async function main(argv) {
    const flags = new Set(['--songs', '--make-test-master', '--accept-new-master']), opts = {}, rest = [];
    for (let i = 0; i < argv.length; i++) {
        if (flags.has(argv[i])) { if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) fail(`${argv[i]} needs a value`); opts[argv[i]] = argv[++i]; } else if (argv[i].startsWith('--')) fail(`unknown argument ${argv[i]}`); else rest.push(argv[i]);
    }
    const usage = 'usage: node scripts/build-aura-saga-audio.mjs <story> --songs DIR [--make-test-master <id>] [--accept-new-master <id>]';
    if (rest.length !== 1 || !opts['--songs']) fail(usage);
    const story = rest[0];
    if (!ID_RE.test(story)) fail(`story id must match ${ID_RE}`);
    for (const flag of ['--make-test-master', '--accept-new-master']) if (opts[flag] !== undefined && !ID_RE.test(opts[flag])) fail(`${flag}: id must match ${ID_RE}`);
    const manifestFile = path.join(root, 'assets/aura-saga/stories', story, 'songs.json');
    const audioDir = path.join(root, 'ui/3d/aura-saga/v1', story, 'audio');
    const data = JSON.parse(await fs.readFile(manifestFile, 'utf8').catch(() => fail(`Cannot read ${manifestFile}`)));
    const enc = validate(data, story);
    const accept = opts['--accept-new-master'], make = opts['--make-test-master'];
    for (const id of [accept, make]) if (id !== undefined && !data.songs[id]) fail(`songs.json has no song "${id}"`);
    if (make !== undefined && data.songs[make].origin !== 'synthetic') fail(`--make-test-master: song "${make}" is not synthetic`);
    const version = run('ffmpeg', ['-hide_banner', '-version']);
    const major = Number(/ffmpeg version [nN]?(\d+)/.exec(version)?.[1]);
    if (!(major >= 8)) fail('ffmpeg 8 or newer is required');
    if (!/\blibvorbis\b/.test(run('ffmpeg', ['-hide_banner', '-encoders']))) fail('this ffmpeg build lacks the libvorbis encoder');
    const dir = path.resolve(opts['--songs']);
    await fs.mkdir(dir, { recursive: true });
    if (make !== undefined) renderTestMaster(path.join(dir, `${make}.flac`), data.songs[make].requestedSeconds);

    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'aurago-saga-songs-'));
    try {
        const staged = [];
        for (const [id, song] of Object.entries(data.songs)) {
            const flac = path.join(dir, `${id}.flac`), master = await fs.readFile(flac).catch(() => fail(`Missing ${flac}; every song needs <id>.flac`));
            const hash = sha256(master);
            if (song.sourceSha256 !== '' && song.sourceSha256 !== hash && accept !== id) fail(`${flac} does not match songs.json (expected SHA-256 ${song.sourceSha256}, got ${hash}); if the master is new, pass --accept-new-master ${id}`);
            const dest = path.join(tmp, `${id}.ogg`), info = encodeSong(flac, dest, tmp, enc), ogg = await fs.readFile(dest);
            if (ogg.toString('latin1', 0, 4) !== 'OggS') fail(`${id}: the encoder did not write an Ogg file`);
            Object.assign(song, { sourceBytes: master.length, sourceSha256: hash, bytes: ogg.length, sha256: sha256(ogg), lufs: info.lufs, peakDb: info.peakDb });
            staged.push([dest, `${id}.ogg`]);
            console.log(`${id}: master ${info.sourceSeconds} s (kept ${info.trimmed.join('-')} s), ${ogg.length} B, gain ${info.gainDb} dB, ${info.lufs} LUFS, decoded peak ${info.peakDb} dB, sha256 ${song.sha256}`);
        }
        await fs.mkdir(audioDir, { recursive: true });
        const keep = new Set(staged.map(item => item[1]));
        for (const entry of await fs.readdir(audioDir, { withFileTypes: true })) if (!keep.has(entry.name)) await fs.rm(path.join(audioDir, entry.name), { recursive: true, force: true });
        for (const [from, name] of staged) await fs.copyFile(from, path.join(audioDir, name));
        await fs.writeFile(manifestFile, manifestText(data));
    } finally {
        await fs.rm(tmp, { recursive: true, force: true });
    }
}

try {
    await main(process.argv.slice(2));
} catch (error) {
    console.error(`AuraSaga audio: ${error.message}`);
    process.exitCode = 1;
}
```

- [ ] **Step 2: Write `songs.json` of the probe in its first form**

One synthetic song, `thema`, 48 s long, with the encode settings of Aura Drift.

File: `assets/aura-saga/stories/probe/songs.json`

```json
{
  "version": 1,
  "story": "probe",
  "encode": {
    "loopFade": 3.5,
    "kbps": 96,
    "trimThresholdDb": -50
  },
  "songs": {
    "thema": {
      "file": "audio/thema.ogg",
      "origin": "synthetic",
      "licence": "own: rendered by build-aura-saga-audio.mjs",
      "title": "Abend am Fluss",
      "style": "Synthetic ambient pad in D dorian: slow breathing sine chord on D, A, F and C over a low D drone, with a soft high bell every five seconds and a short echo.",
      "bpm": 0,
      "requestedSeconds": 48,
      "sourceBytes": 0,
      "sourceSha256": "",
      "bytes": 0,
      "sha256": "",
      "lufs": 0,
      "peakDb": 0
    }
  }
}
```

- [ ] **Step 3: Run the tool against a story without `songs.json`**

Run: `node scripts/build-aura-saga-audio.mjs nosuch --songs ../aura-saga-songs`

Expected: FAIL (exit code not 0). The tool prints `AuraSaga audio: Cannot read` and the path of the missing file.

- [ ] **Step 4: Render the test master and encode the song**

The output names the master's length, the size of the Ogg file, the gain, the loudness and the SHA-256.

Run: `node scripts/build-aura-saga-audio.mjs probe --songs ../aura-saga-songs --make-test-master thema`

Expected: exit code 0.

- [ ] **Step 5: Check the song against its manifest**

Run: `node -e "const fs=require('fs'),c=require('crypto');const sha=b=>c.createHash('sha256').update(b).digest('hex');const o=fs.readFileSync('ui/3d/aura-saga/v1/probe/audio/thema.ogg');const m=JSON.parse(fs.readFileSync('assets/aura-saga/stories/probe/songs.json','utf8')).songs.thema;if(o.toString('latin1',0,4)!=='OggS')throw new Error('not an Ogg file');if(o.length!==219543||!sha(o).startsWith('c70feccc'))throw new Error('thema.ogg differs: '+o.length+' bytes, '+sha(o));if(m.bytes!==o.length||m.sha256!==sha(o)||!m.sourceSha256.startsWith('c4fa4b89'))throw new Error('songs.json does not describe the built song');if(fs.readdirSync('ui/3d/aura-saga/v1/probe/audio').join()!=='thema.ogg')throw new Error('unexpected files in audio/');console.log('thema.ogg '+o.length+' bytes, sha256 '+sha(o).slice(0,8)+', master '+m.sourceSha256.slice(0,8))"`

Expected: exit code 0. It prints `thema.ogg 219543 bytes, sha256 c70feccc, master c4fa4b89`: an Ogg file of exactly 219543 bytes, and `songs.json` describes it.

- [ ] **Step 6: Encode the existing master again**

No `--make-test-master` this time: the tool reads the master of the first run and checks its hash.

Run: `node scripts/build-aura-saga-audio.mjs probe --songs ../aura-saga-songs`

Expected: exit code 0.

Run: `node -e "const fs=require('fs'),c=require('crypto');const sha=b=>c.createHash('sha256').update(b).digest('hex');const o=fs.readFileSync('ui/3d/aura-saga/v1/probe/audio/thema.ogg');const m=JSON.parse(fs.readFileSync('assets/aura-saga/stories/probe/songs.json','utf8')).songs.thema;if(o.toString('latin1',0,4)!=='OggS')throw new Error('not an Ogg file');if(o.length!==219543||!sha(o).startsWith('c70feccc'))throw new Error('thema.ogg differs: '+o.length+' bytes, '+sha(o));if(m.bytes!==o.length||m.sha256!==sha(o)||!m.sourceSha256.startsWith('c4fa4b89'))throw new Error('songs.json does not describe the built song');if(fs.readdirSync('ui/3d/aura-saga/v1/probe/audio').join()!=='thema.ogg')throw new Error('unexpected files in audio/');console.log('thema.ogg '+o.length+' bytes, sha256 '+sha(o).slice(0,8)+', master '+m.sourceSha256.slice(0,8))"`

Expected: exit code 0. The same output as before: the encode is reproducible, and the master passed the hash rule of `songs.json`.

- [ ] **Step 7: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/build-aura-saga-audio.mjs assets/aura-saga/stories/probe/songs.json ui/3d/aura-saga/v1/probe/audio/thema.ogg
git diff --cached --name-only
git commit -m "feat(aura-saga): song tool and the probe's looping test song" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/build-aura-saga-audio.mjs assets/aura-saga/stories/probe/songs.json ui/3d/aura-saga/v1/probe/audio/thema.ogg
```

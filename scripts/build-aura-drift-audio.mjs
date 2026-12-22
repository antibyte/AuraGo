// Aura Drift audio pack: sfx/*.ogg, engine/*.ogg, music/*.ogg and manifest.json under ui/3d/aura-drift/audio.
//   node scripts/build-aura-drift-audio.mjs                         verify the committed pack (read-only, no ffmpeg)
//   node scripts/build-aura-drift-audio.mjs --check                 same as above
//   node scripts/build-aura-drift-audio.mjs --write [--sources DIR] rebuild the pack: own synthesis plus approved CC0 overrides in DIR
//   node scripts/build-aura-drift-audio.mjs --songs DIR             re-encode the songs from the FLAC masters in DIR (never committed): <biome>.flac for the YuE2 race songs,
//                                                                   <name>-loop.flac for the ElevenLabs loops menu, results, harbour and metro; the rest of the pack stays
//   node scripts/build-aura-drift-audio.mjs --masters DIR           re-encode the ElevenLabs sfx and engine loops from the 48 kHz WAV masters in DIR/<sfx|engine>/<name>.wav (never committed); a file
//                                                                   without a master in DIR stays as committed, so new or changed masters need only those WAVs
//   node scripts/build-aura-drift-audio.mjs --preview DIR [--only REGEX]   render normalized WAVs for listening (nothing is written to the repo)
//   node scripts/build-aura-drift-audio.mjs --list                  print every job id
// Every sound is synthesized by scripts/aura-drift-synth/*.mjs (seeded, deterministic). A `sources.json` override replaces one
// sfx group with a recording from a hash-pinned download; see assets/aura-drift/audio/README.md.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync, rmSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { encodeSong, encodeLoopSong } from './aura-drift-song-encode.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const recipeFile = path.join(root, 'assets/aura-drift/audio/sources.json');
const songsFile = path.join(root, 'assets/aura-drift/audio/yue2-songs.json');
const mastersFile = path.join(root, 'assets/aura-drift/audio/elevenlabs-masters.json');
const loopSongsFile = path.join(root, 'assets/aura-drift/audio/elevenlabs-songs.json');
const outDir = path.join(root, 'ui/3d/aura-drift/audio');
const synthDir = path.join(root, 'scripts/aura-drift-synth');
const LICENSE = 'CC0-1.0', OWN = 'own-synthesis', ELEVEN = 'elevenlabs';
export const LIMITS = { sfx: 7 * 1024 * 1024, engine: 2.5 * 1024 * 1024, music: 12.5 * 1024 * 1024, manifest: 192 * 1024 };
const PATH_RE = /^(sfx|engine|music)\/[a-z0-9-]+\.ogg$/;
const SFX_PEAK_DB = -1, ENGINE_PEAK_DB = -3, MUSIC_LUFS = -16, MUSIC_PEAK_DB = -1;
const QUALITY = { sfx: 4, engine: 3, music: 1 };
const CROSSFADE_CURVE = 'squ';
const SEAM_LIMIT = 8;
const FFMPEG = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y'];

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const fail = message => { throw new Error(message); };
const posix = file => file.split(path.sep).join('/');
const rel = file => posix(path.relative(root, file));
const isArchive = source => /\.(zip|7z)$/i.test(source.file);
const round = (value, digits = 6) => +value.toFixed(digits);
const slug = text => text.replace(/[._]/g, '-');
const registry = () => import(pathToFileURL(path.join(synthDir, 'registry.mjs')).href);

// Hash of every synth script (line endings normalised): --check refuses a pack that is older than its recipes.
async function synthHash() {
    const names = (await fs.readdir(synthDir)).filter(name => name.endsWith('.mjs')).sort();
    const h = createHash('sha256');
    for (const name of names) h.update(name + '\n').update((await fs.readFile(path.join(synthDir, name), 'utf8')).replace(/\r\n/g, '\n') + '\n');
    return h.digest('hex');
}

// Expands jobs and overrides into the exact list of output files: [{ path, group?, kind, job, source?, member?, override? }].
async function loadPlan() {
    const recipe = JSON.parse(await fs.readFile(recipeFile, 'utf8'));
    if (recipe.version !== 1) fail('sources.json: version must be 1');
    if (!Array.isArray(recipe.sources) || !Array.isArray(recipe.overrides)) fail('sources.json: sources and overrides must be arrays');
    const ids = new Set(recipe.sources.map(source => source.id));
    if (ids.size !== recipe.sources.length) fail('sources.json: duplicate source id');
    const reg = await registry();
    const songs = await loadSongs(reg);
    const sfxGroups = new Set(reg.SFX_RECIPES.map(item => item.group));
    const overrides = new Map();
    for (const entry of recipe.overrides) {
        if (!sfxGroups.has(entry.group)) fail(`sources.json: override for unknown sfx group "${entry.group}"`);
        if (!ids.has(entry.source)) fail(`sources.json: override ${entry.group} uses unknown source "${entry.source}"`);
        if (!Array.isArray(entry.members) || !entry.members.length) fail(`sources.json: override ${entry.group} needs members`);
        if (overrides.has(entry.group)) fail(`sources.json: duplicate override for ${entry.group}`);
        overrides.set(entry.group, entry);
    }
    const masters = await loadMasters(), loops = await loadLoopSongs(), files = [], seen = new Set();
    const push = file => {
        if (!PATH_RE.test(file.path) || seen.has(file.path)) fail(`invalid or duplicate output name ${file.path}`);
        seen.add(file.path); files.push(file);
    };
    // an ElevenLabs master replaces the synthesised or CC0 file of the same path; a group that has masters ships exactly its masters
    const masterFile = (path, extra) => ({ path, kind: path.split('/')[0], master: masters.files[path], origin: ELEVEN, channels: masters.files[path].channels, loop: masters.files[path].loop, ...extra });
    const masterGroups = new Set(Object.values(masters?.files ?? {}).map(entry => entry.group).filter(Boolean));
    const pushMaster = (file, group) => {
        if (masters?.files[file.path]) push(masterFile(file.path, group ? { group } : { car: file.car, layer: file.layer }));
        else if (!(group && masterGroups.has(group))) push(file);
    };
    for (const job of reg.jobs()) {
        if (job.type === 'sfx') {
            const override = overrides.get(job.group);
            if (override) {
                if (job.variant === 0) override.members.forEach((member, i) => pushMaster({ path: `sfx/${slug(job.group)}-${i + 1}.ogg`, kind: 'sfx', group: job.group, override: { ...override, member }, source: override.source, member, channels: 1, loop: !!override.loop }, job.group));
            } else pushMaster({ path: job.path, kind: 'sfx', group: job.group, job, channels: job.channels, loop: job.loop }, job.group);
        } else if (job.type === 'music' && (loops?.songs[job.biome] || songs?.songs[job.biome])) {
            // a biome with a generated song ships that single looping file instead of its three synthesised stems
            const loop = loops?.songs[job.biome], song = loop ?? songs.songs[job.biome];
            push({ path: song.path, kind: 'music', biome: job.biome, song: { ...song, biome: job.biome }, songSet: loop ? loops : songs, loopSong: !!loop, origin: loop ? ELEVEN : songs.origin, channels: 2, loop: true });
        } else if (job.type === 'music') for (const [layer, file] of Object.entries(job.paths)) push({ path: file, kind: 'music', job, biome: job.biome, layer, channels: 2, loop: true });
        else if (loops?.songs[job.name]) push({ path: job.path, kind: 'music', name: job.name, song: { ...loops.songs[job.name], biome: job.name }, songSet: loops, loopSong: true, origin: ELEVEN, channels: 2, loop: true });
        else push({ path: job.path, kind: 'music', job, name: job.name, channels: 2, loop: true });
    }
    // masters of groups that no recipe knows (engine.backfire, tyre.roll, amb.crowd ...) come last
    for (const [mp, entry] of Object.entries(masters?.files ?? {})) if (!seen.has(mp)) push(masterFile(mp, entry.group ? { group: entry.group } : { car: entry.car, layer: entry.layer }));
    for (const [name, entry] of overrides) if (!files.some(file => file.override && file.group === name)) fail(`sources.json: override ${name} is replaced by ElevenLabs masters; remove it and its source`);
    return { recipe, files, reg, overrides, songs, masters, loops };
}

// assets/aura-drift/audio/elevenlabs-masters.json: sfx and engine loops from 48 kHz WAV masters (source hash, generation id, prompt). Missing file = none.
async function loadMasters() {
    const text = await fs.readFile(mastersFile, 'utf8').catch(() => null);
    if (text === null) return null;
    const data = JSON.parse(text), enc = data.encode ?? {};
    if (data.version !== 1 || typeof data.origin !== 'string' || typeof data.license !== 'string') fail('elevenlabs-masters.json: version 1 with origin and license is required');
    if (!(enc.sfxQuality >= 0) || !(enc.engineQuality >= 0) || enc.sampleRate !== 48000 || !(enc.sfxPeakDb <= 0) || !(enc.enginePeakDb <= 0) || !(enc.seamLimit > 0)) fail('elevenlabs-masters.json: encode needs sfxQuality, engineQuality, sampleRate 48000, sfxPeakDb, enginePeakDb and seamLimit');
    for (const [name, source] of Object.entries(data.sources ?? {})) if (typeof source.generation !== 'string' || !source.generation || typeof source.prompt !== 'string' || !source.prompt || !/^[0-9a-f]{64}$/.test(source.raw)) fail(`elevenlabs-masters.json: source ${name} needs generation, prompt and a hex raw hash`);
    for (const [file, entry] of Object.entries(data.files ?? {})) {
        if (!PATH_RE.test(file) || file.startsWith('music/')) fail(`elevenlabs-masters.json: invalid path ${file}`);
        if (!/^[0-9a-f]{64}$/.test(entry.masterSha256) || !(entry.seconds > 0) || ![1, 2].includes(entry.channels) || typeof entry.loop !== 'boolean') fail(`elevenlabs-masters.json: ${file} needs masterSha256, seconds, channels and loop`);
        if (file.startsWith('sfx/') ? typeof entry.group !== 'string' : !(entry.car && entry.layer)) fail(`elevenlabs-masters.json: ${file} needs ${file.startsWith('sfx/') ? 'a group' : 'car and layer'}`);
        if (!Array.isArray(entry.sources) || !entry.sources.length || entry.sources.some(name => !data.sources?.[name])) fail(`elevenlabs-masters.json: ${file} lists an unknown source`);
    }
    return data;
}

// assets/aura-drift/audio/elevenlabs-songs.json: menu, results, harbour and metro loops (intro, loop points, source hash). Missing file = none.
async function loadLoopSongs() {
    const text = await fs.readFile(loopSongsFile, 'utf8').catch(() => null);
    if (text === null) return null;
    const data = JSON.parse(text), enc = data.encode ?? {}, paths = { menu: 'music/menu.ogg', results: 'music/results.ogg', harbour: 'music/harbour-song.ogg', metro: 'music/metro-song.ogg' };
    if (data.version !== 1 || typeof data.origin !== 'string' || typeof data.license !== 'string') fail('elevenlabs-songs.json: version 1 with origin and license is required');
    if (!(enc.kbps >= 64 && enc.kbps <= 192) || !(enc.lufs < 0) || !(enc.peakDb <= 0)) fail('elevenlabs-songs.json: encode needs kbps (64-192), lufs and peakDb');
    for (const [name, song] of Object.entries(data.songs ?? {})) {
        if (song.path !== paths[name]) fail(`elevenlabs-songs.json: ${name} path must be ${paths[name]}`);
        if (typeof song.title !== 'string' || !song.title || typeof song.prompt !== 'string' || !(song.bpm > 0)) fail(`elevenlabs-songs.json: ${name} needs title, prompt and bpm`);
        if (!/^[0-9a-f]{64}$/.test(song.sourceSha256) || !(song.sourceBytes > 0) || song.sampleRate !== 44100) fail(`elevenlabs-songs.json: ${name} needs sourceBytes, a hex sourceSha256 and sampleRate 44100`);
        if (!(song.loopStartSample >= 0) || !(song.loopEndSample > song.loopStartSample)) fail(`elevenlabs-songs.json: ${name} needs loopStartSample < loopEndSample`);
    }
    return data;
}

// assets/aura-drift/audio/yue2-songs.json: the generated race songs (prompt, source hash, encoder settings). Missing file = no songs.
async function loadSongs(reg) {
    const text = await fs.readFile(songsFile, 'utf8').catch(() => null);
    if (text === null) return null;
    const data = JSON.parse(text), biomes = new Set(reg.jobs().filter(job => job.type === 'music').map(job => job.biome));
    if (data.version !== 1 || typeof data.origin !== 'string' || typeof data.license !== 'string') fail('yue2-songs.json: version 1 with origin and license is required');
    const enc = data.encode ?? {};
    if (!(enc.loopFade >= 1 && enc.loopFade <= 8) || !(enc.kbps >= 64 && enc.kbps <= 192) || !(enc.trimThresholdDb <= -30)) fail('yue2-songs.json: encode needs loopFade (1-8 s), kbps (64-192) and trimThresholdDb (<= -30)');
    for (const [biome, song] of Object.entries(data.songs ?? {})) {
        if (!biomes.has(biome)) fail(`yue2-songs.json: unknown biome "${biome}"`);
        if (song.path !== `music/${biome}-song.ogg`) fail(`yue2-songs.json: ${biome} path must be music/${biome}-song.ogg`);
        for (const key of ['track', 'title', 'style']) if (typeof song[key] !== 'string' || !song[key]) fail(`yue2-songs.json: ${biome}.${key} is required`);
        if (!(song.bpm > 0) || !/^[0-9a-f]{64}$/.test(song.sourceSha256) || !(song.sourceBytes > 0)) fail(`yue2-songs.json: ${biome} needs bpm, sourceBytes and a hex sourceSha256`);
    }
    return data;
}

function buildManifest(plan, measured, hash) {
    const manifest = { version: 1, synth: hash, sfx: {}, engine: {}, music: {}, files: [], sources: plan.recipe.sources, overrides: plan.recipe.overrides };
    for (const file of plan.files) {
        const m = measured.get(file.path);
        const entry = { path: file.path, bytes: m.bytes, sha256: m.sha256, seconds: m.seconds, channels: file.channels, loop: !!file.loop, origin: file.source ?? file.origin ?? OWN };
        if (file.source) { entry.member = file.member; entry.license = LICENSE; } else if (file.master) {
            Object.assign(entry, { license: plan.masters.license, masterSha256: file.master.masterSha256, gainDb: m.gainDb, peakDb: m.peakDb });
        } else if (file.loopSong) {
            const { title, bpm, sourceSha256, loopStartSample, loopEndSample, sampleRate } = file.song, enc = plan.loops.encode;
            Object.assign(entry, { license: plan.loops.license, title, bpm, sourceSha256, sourceSeconds: m.sourceSeconds, loopStart: round(loopStartSample / sampleRate), loopEnd: round(loopEndSample / sampleRate), loopStartSample, loopEndSample, kbps: enc.kbps, gainDb: m.gainDb, lufs: m.lufs, peakDb: m.peakDb });
        } else if (file.song) {
            const { title, style, bpm, sourceSha256 } = file.song, enc = plan.songs.encode;
            Object.assign(entry, { license: plan.songs.license, title, style, bpm, sourceSha256, sourceSeconds: m.sourceSeconds, loopFade: enc.loopFade, kbps: enc.kbps, gainDb: m.gainDb, lufs: m.lufs, peakDb: m.peakDb });
        } else entry.license = OWN;
        manifest.files.push(entry);
        if (file.kind === 'sfx') (manifest.sfx[file.group] ??= []).push(file.path);
        else if (file.kind === 'engine') (manifest.engine[file.car] ??= {})[file.layer] = file.path;
        else if (file.song) manifest.music[file.biome ?? file.name] = file.path;
        else if (file.biome) (manifest.music[file.biome] ??= {})[file.layer] = file.path;
        else manifest.music[file.name] = file.path;
    }
    return manifest;
}
const manifestText = manifest => {
    const { files, ...rest } = manifest;
    const head = JSON.stringify(rest, null, 2).replace(/\n}$/, '');
    return `${head},\n  "files": [\n${files.map(file => '    ' + JSON.stringify(file)).join(',\n')}\n  ]\n}\n`;
};

async function listOgg(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true, recursive: true }).catch(() => []);
    return entries.filter(entry => entry.isFile() && entry.name.endsWith('.ogg')).map(entry => posix(path.relative(dir, path.join(entry.parentPath, entry.name)))).sort();
}

// ---- --check ----
async function check() {
    const plan = await loadPlan();
    const problems = [], bad = message => problems.push(message);
    const manifestFile = path.join(outDir, 'manifest.json');
    const raw = await fs.readFile(manifestFile).catch(error => fail(`Cannot read ${rel(manifestFile)} (${error.message}); run with --write`));
    const manifest = JSON.parse(raw.toString('utf8'));
    if (raw.length > LIMITS.manifest) bad(`manifest is ${raw.length} bytes (limit ${LIMITS.manifest})`);
    if (manifest.version !== 1) bad('manifest version must be 1');
    if (JSON.stringify(manifest.sources) !== JSON.stringify(plan.recipe.sources)) bad('manifest sources differ from sources.json');
    if (JSON.stringify(manifest.overrides) !== JSON.stringify(plan.recipe.overrides)) bad('manifest overrides differ from sources.json');
    for (const source of plan.recipe.sources) {
        if (!/^https:\/\//.test(source.page) || !/^https:\/\//.test(source.download)) bad(`source ${source.id}: page and download must be https URLs`);
        if (source.license !== LICENSE || !/^[0-9a-f]{64}$/.test(source.sha256)) bad(`source ${source.id}: license must be ${LICENSE} and sha256 a hex digest`);
    }
    if (manifest.synth !== await synthHash()) bad('scripts/aura-drift-synth changed since the pack was built; run with --write');
    const describe = list => list.map(file => [file.path, file.origin ?? file.source ?? OWN, file.member ?? ''].join(' | ')).join('\n');
    const files = manifest.files ?? [];
    if (describe(files) !== describe(plan.files.map(file => ({ path: file.path, origin: file.source ?? file.origin ?? OWN, member: file.member })))) bad('manifest files do not match the planned output list');
    for (const file of plan.files.filter(item => item.song && !item.loopSong)) { // the recorded prompt, source hash and encoder settings must be those of yue2-songs.json
        const entry = files.find(item => item.path === file.path), enc = plan.songs.encode;
        const want = { license: plan.songs.license, title: file.song.title, style: file.song.style, bpm: file.song.bpm, sourceSha256: file.song.sourceSha256, loopFade: enc.loopFade, kbps: enc.kbps };
        for (const [key, value] of Object.entries(want)) if (entry?.[key] !== value) bad(`${file.path}: ${key} differs from yue2-songs.json (run --songs)`);
        for (const key of ['sourceSeconds', 'gainDb', 'lufs', 'peakDb']) if (!Number.isFinite(entry?.[key])) bad(`${file.path}: ${key} is not recorded`);
    }
    for (const file of plan.files.filter(item => item.loopSong)) { // loop songs: title, tempo, loop points and the hash of the FLAC master come from elevenlabs-songs.json
        const entry = files.find(item => item.path === file.path), song = file.song, enc = plan.loops.encode;
        const want = { license: plan.loops.license, title: song.title, bpm: song.bpm, sourceSha256: song.sourceSha256, loopStartSample: song.loopStartSample, loopEndSample: song.loopEndSample, kbps: enc.kbps };
        for (const [key, value] of Object.entries(want)) if (entry?.[key] !== value) bad(`${file.path}: ${key} differs from elevenlabs-songs.json (run --songs)`);
        for (const key of ['sourceSeconds', 'gainDb', 'lufs', 'peakDb', 'loopStart', 'loopEnd']) if (!Number.isFinite(entry?.[key])) bad(`${file.path}: ${key} is not recorded`);
        if (entry && Math.abs(entry.seconds - entry.loopEnd) > 0.05) bad(`${file.path}: the file must end at the loop end (${entry.seconds} s against ${entry.loopEnd} s)`);
        if (entry && (entry.lufs > enc.lufs + 1.2 || entry.lufs < enc.lufs - 1.2 || entry.peakDb > enc.peakDb + 0.15)) bad(`${file.path}: ${entry.lufs} LUFS / ${entry.peakDb} dB peak miss the ${enc.lufs} LUFS / ${enc.peakDb} dB target`);
    }
    for (const file of plan.files.filter(item => item.master)) { // masters: the pinned hash and the recorded, honoured peak
        const entry = files.find(item => item.path === file.path), enc = plan.masters.encode, ceiling = file.kind === 'engine' ? enc.enginePeakDb : enc.sfxPeakDb;
        if (entry?.masterSha256 !== file.master.masterSha256 || entry?.license !== plan.masters.license) bad(`${file.path}: master hash or licence differs from elevenlabs-masters.json (run --masters)`);
        if (!Number.isFinite(entry?.gainDb) || !(entry?.peakDb <= ceiling + 0.15)) bad(`${file.path}: decoded peak ${entry?.peakDb} dB must be recorded and <= ${ceiling} dB`);
        if (entry && (entry.channels !== file.master.channels || entry.loop !== file.master.loop || Math.abs(entry.seconds - file.master.seconds) > 0.02)) bad(`${file.path}: channels, loop flag or length differ from the master`);
    }
    const expected = buildManifest(plan, new Map(files.map(file => [file.path, file])), manifest.synth);
    for (const key of ['sfx', 'engine', 'music']) if (JSON.stringify(manifest[key]) !== JSON.stringify(expected[key])) bad(`manifest ${key} map does not match the recipes`);
    const totals = { sfx: 0, engine: 0, music: 0 }, vorbisId = Buffer.from([1, ...Buffer.from('vorbis')]);
    for (const file of files) {
        if (!PATH_RE.test(file.path)) { bad(`invalid path ${file.path}`); continue; }
        const bytes = await fs.readFile(path.join(outDir, file.path)).catch(() => null);
        if (!bytes) { bad(`${file.path}: file is missing`); continue; }
        totals[file.path.split('/')[0]] += bytes.length;
        if (bytes.length !== file.bytes || sha256(bytes) !== file.sha256) bad(`${file.path}: size or SHA-256 differs from the manifest`);
        if (bytes.toString('latin1', 0, 4) !== 'OggS' || !bytes.subarray(0, 64).includes(vorbisId)) bad(`${file.path}: not an Ogg Vorbis file`);
        if (!(file.seconds > 0)) bad(`${file.path}: invalid duration`);
    }
    const listed = new Set(files.map(file => file.path));
    for (const found of await listOgg(outDir)) if (!listed.has(found)) bad(`${found}: not listed in the manifest (stale file)`);
    for (const key of ['sfx', 'engine', 'music']) if (totals[key] > LIMITS[key]) bad(`${key} total ${totals[key]} bytes exceeds ${LIMITS[key]}`);
    if (problems.length) fail(`audio pack verification failed:\n  - ${problems.join('\n  - ')}`);
    console.log(`Aura Drift audio verified: ${files.length} files, sfx ${totals.sfx} B, engine ${totals.engine} B, music ${totals.music} B, manifest ${raw.length} B`);
}

// ---- processes ----
function run(command, args) {
    const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
    if (result.error) fail(`Cannot run ${command}: ${result.error.message}`);
    if (result.status !== 0) fail(`${command} failed (exit ${result.status}): ${args.join(' ')}\n${(result.stderr || '').trim().split('\n').slice(-6).join('\n')}`);
    return `${result.stderr}\n${result.stdout}`;
}
function runBin(command, args) {
    const result = spawnSync(command, args, { maxBuffer: 1024 * 1024 * 1024, windowsHide: true });
    if (result.error || result.status !== 0) fail(`${command} failed: ${args.join(' ')}\n${String(result.error?.message ?? result.stderr ?? '').trim().split('\n').slice(-4).join('\n')}`);
    return result.stdout;
}
const tarCommand = () => process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'bsdtar';

async function runPool(ids, onResult) {
    const count = Math.max(1, Math.min(8, os.cpus().length - 2, ids.length)), queue = [...ids];
    const workerFile = path.join(synthDir, 'worker.mjs');
    await Promise.all(Array.from({ length: count }, () => new Promise((resolve, reject) => {
        const worker = new Worker(workerFile);
        const next = () => { const id = queue.shift(); if (id === undefined) { worker.terminate(); resolve(); } else worker.postMessage({ id }); };
        worker.on('message', async msg => {
            if (msg.error) { worker.terminate(); reject(new Error(`${msg.id}: ${msg.error}`)); return; }
            try { await onResult(msg.id, msg.payload); next(); } catch (error) { worker.terminate(); reject(error); }
        });
        worker.on('error', reject);
        next();
    })));
}

// ---- synthesized output ----
const peakOf = chans => { let p = 0; for (const ch of chans) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > p) p = a; } return p; };
const toDb = v => 20 * Math.log10(Math.max(v, 1e-12));
function wavF32(chans, gain = 1) {
    const n = chans[0].length, c = chans.length, buf = Buffer.alloc(44 + n * c * 4);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * c * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(3, 20); buf.writeUInt16LE(c, 22);
    buf.writeUInt32LE(44100, 24); buf.writeUInt32LE(44100 * c * 4, 28); buf.writeUInt16LE(c * 4, 32); buf.writeUInt16LE(32, 34); buf.write('data', 36); buf.writeUInt32LE(n * c * 4, 40);
    let off = 44;
    for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) { buf.writeFloatLE(Math.fround(chans[k][i] * gain), off); off += 4; }
    return buf;
}
// Loop seam: step across the wrap point relative to the typical sample-to-sample step (1 means indistinguishable from the rest).
function seamRatio(chans) {
    let worst = 0;
    for (const x of chans) {
        let d2 = 0; for (let i = 1; i < x.length; i++) { const d = x[i] - x[i - 1]; d2 += d * d; }
        const rms = Math.sqrt(d2 / x.length) || 1e-9;
        worst = Math.max(worst, Math.abs(x[0] - x[x.length - 1]) / rms);
    }
    return worst;
}
function decodedPeakDb(file) {
    const out = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'astats=measure_perchannel=none:measure_overall=Peak_level', '-f', 'null', '-']);
    return Number(/Peak level dB: (-?[\d.]+)/.exec(out)?.[1]);
}
// Lossy coding overshoots dense, clipped sounds; lower the gain until the decoded file honours the target peak.
function encodeGuarded(chans, wav, dest, quality, targetDb) {
    let gain = 10 ** ((targetDb - toDb(peakOf(chans))) / 20), decoded = NaN;
    for (let attempt = 0; attempt < 5; attempt++) {
        writeFileSync(wav, wavF32(chans, gain));
        encodeWav(wav, dest, quality);
        decoded = decodedPeakDb(dest);
        if (!Number.isFinite(decoded) || decoded <= targetDb + 0.15) break;
        gain *= 10 ** (-(decoded - targetDb + 0.05) / 20);
    }
    rmSync(wav);
    return decoded;
}
function encodeWav(wavPath, dest, quality) {
    run('ffmpeg', [...FFMPEG, '-i', wavPath, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-q:a', String(quality), '-ar', '44100', dest]);
}
function loudness(wavPath) {
    const out = run('ffmpeg', ['-hide_banner', '-nostats', '-i', wavPath, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-']);
    const lufs = Number(/\bI:\s+(-?[\d.]+) LUFS/.exec(out)?.[1]);
    if (!Number.isFinite(lufs)) fail(`cannot measure loudness of ${wavPath}`);
    return lufs;
}
const sumChans = list => list[0].map((_, c) => { const o = new Float32Array(list[0][0].length); for (const stem of list) for (let i = 0; i < o.length; i++) o[i] += stem[c][i]; return o; });

// Gain that puts the three summed stems at -16 LUFS (limited by -1 dBFS peak); the same gain applies to all three.
function musicGain(stems, tmp) {
    const sum = sumChans(stems), file = path.join(tmp, `sum-${process.hrtime.bigint()}.wav`);
    writeFileSync(file, wavF32(sum));
    const lufs = loudness(file), peak = toDb(peakOf(sum));
    rmSync(file);
    return { gain: Math.min(MUSIC_LUFS - lufs, MUSIC_PEAK_DB - peak), lufs, peak };
}

// ---- recordings (overrides) ----
async function materialize(source, sourcesDir, tmp) {
    // the download sits in <dir>/<source id>/<file> (one folder per source) or directly in <dir>/<file>
    const nested = path.join(sourcesDir, source.id, source.file);
    const file = await fs.stat(nested).then(stat => stat.isFile(), () => false) ? nested : path.join(sourcesDir, source.file);
    const bytes = await fs.readFile(file).catch(() => fail(`Missing ${source.file} in ${sourcesDir}; download it from ${source.download}`));
    if (bytes.length !== source.bytes || sha256(bytes) !== source.sha256) fail(`${source.file} does not match sources.json (expected ${source.bytes} bytes, SHA-256 ${source.sha256}); download it again from ${source.download}`);
    if (!isArchive(source)) return path.dirname(file);
    for (const name of run(tarCommand(), ['-tf', file]).split(/\r?\n/).filter(Boolean)) {
        if (/^([a-zA-Z]:|[\\/])/.test(name) || name.split(/[\\/]/).includes('..')) fail(`${source.file} contains an unsafe member: ${name}`);
    }
    const dir = path.join(tmp, source.id);
    await fs.mkdir(dir);
    run(tarCommand(), ['-xf', file, '-C', dir]);
    return dir;
}
async function resolveMember(base, source, member) {
    const target = path.resolve(base, member);
    if (path.isAbsolute(member) || member.split(/[\\/]/).includes('..') || !target.startsWith(base + path.sep)) fail(`${source.id}: unsafe member ${member}`);
    if (!isArchive(source) && member !== source.file) fail(`${source.id}: member must be ${source.file}`);
    const stat = await fs.lstat(target).catch(() => null);
    if (!stat?.isFile()) fail(`${source.id}: member ${member} not found in ${source.file}`);
    return target;
}
function filterGraph(job) {
    const { start = 0, end, crossfade: fade = 0 } = job;
    const head = ['aresample=44100', 'aformat=channel_layouts=mono'];
    if (job.trimSilence !== false) head.push('silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.002:detection=peak');
    const cut = (from, to) => `atrim=start=${round(from)}${to === undefined ? '' : `:end=${round(to)}`},asetpts=PTS-STARTPTS`;
    if (fade > 0) {
        if (end === undefined) fail(`${job.group}: a crossfade needs an end`);
        return `[0:a]${head.join(',')},asplit=2[x][y];[x]${cut(start + fade, end)}[a];[y]${cut(start, start + fade)}[b];[a][b]acrossfade=d=${fade}:curve1=${CROSSFADE_CURVE}:curve2=${CROSSFADE_CURVE}[out]`;
    }
    const tail = [cut(start, end)];
    if (job.fadeIn) tail.push(`afade=t=in:st=0:d=${job.fadeIn}`);
    if (job.fadeOut) tail.push(`afade=t=out:st=${job.fadeOut.start}:d=${job.fadeOut.duration}`);
    return `[0:a]${head.concat(tail).join(',')}[out]`;
}
function encodeRecording(override, input, dest, tmp) {
    const stage = path.join(tmp, 'stage.wav');
    run('ffmpeg', [...FFMPEG, '-i', input, '-filter_complex', filterGraph(override), '-map', '[out]', '-c:a', 'pcm_f32le', stage]);
    const stats = run('ffmpeg', ['-hide_banner', '-nostats', '-i', stage, '-af', 'astats=measure_perchannel=none:measure_overall=Peak_level', '-f', 'null', '-']);
    const peak = Number(/Peak level dB: (-?[\d.]+)/.exec(stats)?.[1]);
    if (!Number.isFinite(peak) || peak < -60) fail(`${override.group}: processed audio is silent or unreadable`);
    run('ffmpeg', [...FFMPEG, '-i', stage, '-af', `volume=${(SFX_PEAK_DB - peak).toFixed(3)}dB`, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-q:a', String(QUALITY.sfx), '-ar', '44100', dest]);
}

/* Overwrite in place: the caller copies every listed file. Only remove .ogg files that no recipe produces any more
   (for example the stems of a biome that now has a song), so a rebuild never mass-deletes the shipped pack. */
async function dropStale(manifest) {
    for (const folder of ['sfx', 'engine', 'music']) {
        await fs.mkdir(path.join(outDir, folder), { recursive: true });
        const keep = new Set(manifest.files.filter(item => item.path.startsWith(folder + '/')).map(item => item.path.slice(folder.length + 1)));
        for (const name of await fs.readdir(path.join(outDir, folder))) if (name.endsWith('.ogg') && !keep.has(name)) await fs.rm(path.join(outDir, folder, name));
    }
}

// ---- shared by --songs and --masters: ffmpeg check, committed manifest as the base, copy and verify ----
function needFfmpeg() {
    if (Number(/ffmpeg version [nN]?(\d+)/.exec(run('ffmpeg', ['-hide_banner', '-version']))?.[1]) < 8) fail('ffmpeg 8 or newer is required');
    if (!/\blibvorbis\b/.test(run('ffmpeg', ['-hide_banner', '-encoders']))) fail('this ffmpeg build lacks the libvorbis encoder');
}
const durationOf = file => round(Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).trim()), 6);
async function commit(plan, measured, prior, encoded) {
    const missing = plan.files.filter(item => !measured.has(item.path)).map(item => item.path);
    if (missing.length) fail(`the committed manifest lacks ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ' ...' : ''}; run the other command (--songs / --masters) first or --write`);
    /* the synth hash covers the recipes that are left; removing a recipe that a master replaced does not change a byte of the others */
    const manifest = buildManifest(plan, measured, await synthHash());
    for (const [dest, file] of encoded) { await fs.mkdir(path.dirname(path.join(outDir, file)), { recursive: true }); await fs.copyFile(dest, path.join(outDir, file)); }
    await dropStale(manifest);
    await fs.writeFile(path.join(outDir, 'manifest.json'), manifestText(manifest));
}
const priorManifest = async () => JSON.parse(await fs.readFile(path.join(outDir, 'manifest.json'), 'utf8').catch(() => '{"files":[]}'));
async function wavSha(file, expected, hint) {
    const bytes = await fs.readFile(file).catch(() => null);
    if (!bytes) return null;
    if (sha256(bytes) !== expected) fail(`${file} does not match ${hint}; if the master is new, update the pinned hash first`);
    return bytes;
}

// ---- --songs: FLAC masters -> committed Ogg Vorbis, everything else in the pack stays byte for byte ----
async function songs(dir) {
    const plan = await loadPlan();
    if (!plan.songs && !plan.loops) fail('neither yue2-songs.json nor elevenlabs-songs.json exists');
    needFfmpeg();
    const prior = await priorManifest(), measured = new Map(prior.files.map(item => [item.path, item]));
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'aurago-drift-songs-'));
    try {
        const encoded = [];
        for (const file of plan.files.filter(item => item.song)) {
            const loop = file.loopSong, name = file.song.biome, flac = path.resolve(dir, loop ? file.song.sourceFile : `${name}.flac`);
            const bytes = await fs.readFile(flac).catch(() => null);
            if (!bytes) { console.log(`${name.padEnd(9)} no ${path.basename(flac)} in ${dir}: kept as committed`); continue; }
            const hint = loop ? 'elevenlabs-songs.json' : 'yue2-songs.json';
            if (bytes.length !== file.song.sourceBytes || sha256(bytes) !== file.song.sourceSha256) fail(`${flac} does not match ${hint} (expected ${file.song.sourceBytes} bytes, SHA-256 ${file.song.sourceSha256}); if the master is new, update both values first`);
            const dest = path.join(tmp, `${name}.ogg`);
            const info = loop ? encodeLoopSong(flac, dest, tmp, plan.loops.encode, file.song) : encodeSong(flac, dest, tmp, plan.songs.encode), data = await fs.readFile(dest), seconds = durationOf(dest);
            if (loop) {
                if (info.seam > 6) fail(`${name}: the decoded loop seam is ${info.seam}x a typical step`);
                if (Math.abs(info.decodedSamples - file.song.loopEndSample) > 1) fail(`${name}: the decoded file has ${info.decodedSamples} samples, expected ${file.song.loopEndSample}`);
            }
            measured.set(file.path, { bytes: data.length, sha256: sha256(data), seconds, ...info });
            encoded.push([dest, file.path]);
            console.log(`${name.padEnd(9)} ${seconds.toFixed(3)} s, ${data.length} B, gain ${info.gainDb} dB, ${info.lufs} LUFS, decoded peak ${info.peakDb} dB${loop ? `, seam ${info.seam}x, ${info.decodedSamples} samples` : `, kept ${info.trimmed.join('-')} s`}`);
        }
        if (!encoded.length) fail(`no master found in ${dir}`);
        await commit(plan, measured, prior, encoded);
    } finally {
        await fs.rm(tmp, { recursive: true, force: true });
    }
    await check();
}

// ---- --masters: 48 kHz WAV masters of the ElevenLabs sfx and engine loops -> committed Ogg Vorbis ----
// A master is encoded as it is (they are levelled against the files they replace; AD.GROUP_GAIN_DB carries the trim). Only when the decoded
// file would exceed the peak ceiling is the gain lowered. Loops must keep their sample count and a seamless wrap after Vorbis.
function encodeMaster(wav, dest, kind, enc, loop, expected) {
    const ceiling = kind === 'engine' ? enc.enginePeakDb : enc.sfxPeakDb, quality = kind === 'engine' ? enc.engineQuality : enc.sfxQuality;
    let gainDb = 0, peak = NaN;
    for (let attempt = 0; attempt < 6; attempt++) {
        run('ffmpeg', [...FFMPEG, '-i', wav, '-af', `volume=${gainDb.toFixed(3)}dB`, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-q:a', String(quality), '-ar', String(enc.sampleRate), dest]);
        peak = decodedPeakDb(dest);
        if (!Number.isFinite(peak) || peak <= ceiling + 0.1) break;
        gainDb -= peak - ceiling + 0.05;
    }
    const out = { gainDb: +gainDb.toFixed(3), peakDb: +peak.toFixed(2) };
    if (loop) {
        const raw = runBin('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', dest, '-f', 'f32le', '-ac', String(expected.channels), '-ar', String(enc.sampleRate), '-']);
        out.samples = raw.length / 4 / expected.channels;
        const flat = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + out.samples * 4 * expected.channels)), chans = [];
        for (let c = 0; c < expected.channels; c++) chans.push(flat.filter((_, i) => i % expected.channels === c));
        out.seam = +seamRatio(chans).toFixed(2);
    }
    return out;
}
async function masters(dir) {
    const plan = await loadPlan();
    if (!plan.masters) fail('assets/aura-drift/audio/elevenlabs-masters.json is missing');
    needFfmpeg();
    const prior = await priorManifest(), measured = new Map(prior.files.map(item => [item.path, item]));
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'aurago-drift-masters-'));
    try {
        const encoded = [], kept = [], enc = plan.masters.encode, list = plan.files.filter(item => item.master);
        const worst = { seam: 0, name: '' };
        for (const file of list) {
            const wav = path.resolve(dir, file.path.replace(/\.ogg$/, '.wav'));
            if (!await wavSha(wav, file.master.masterSha256, 'elevenlabs-masters.json')) {
                // no master at hand: the committed file stays, provided it is the one encoded from the pinned master
                const entry = measured.get(file.path), bytes = await fs.readFile(path.join(outDir, file.path)).catch(() => null);
                if (entry?.masterSha256 !== file.master.masterSha256 || !bytes || sha256(bytes) !== entry.sha256) fail(`Missing ${wav} (the committed ${file.path} is not an encode of the pinned master)`);
                kept.push(file.path);
                continue;
            }
            const dest = path.join(tmp, file.path.replace('/', '_')), info = encodeMaster(wav, dest, file.kind, enc, file.loop, file.master);
            if (file.loop) {
                const wantSamples = Number(run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=duration_ts', '-of', 'csv=p=0', wav]).trim());
                if (Math.abs(info.samples - wantSamples) > 1) fail(`${file.path}: decoded ${info.samples} samples, the master has ${wantSamples}`);
                if (info.seam > enc.seamLimit) fail(`${file.path}: decoded loop seam ${info.seam}x a typical step (limit ${enc.seamLimit})`);
                if (info.seam > worst.seam) { worst.seam = info.seam; worst.name = file.path; }
            }
            const data = await fs.readFile(dest);
            measured.set(file.path, { bytes: data.length, sha256: sha256(data), seconds: durationOf(dest), gainDb: info.gainDb, peakDb: info.peakDb });
            encoded.push([dest, file.path]);
        }
        if (!encoded.length) fail(`no master found in ${dir}`);
        console.log(`${encoded.length} masters encoded, ${kept.length} kept as committed, worst decoded loop seam ${worst.seam}x (${worst.name}), lowered: ${[...measured].filter(([p, m]) => !p.startsWith('music/') && m.gainDb < 0).map(([p, m]) => `${p} ${m.gainDb} dB`).join(', ') || 'none'}`);
        await commit(plan, measured, prior, encoded);
    } finally {
        await fs.rm(tmp, { recursive: true, force: true });
    }
    await check();
}

async function write(sourcesDir) {
    const plan = await loadPlan(), hash = await synthHash();
    const version = run('ffmpeg', ['-hide_banner', '-version']);
    if (Number(/ffmpeg version [nN]?(\d+)/.exec(version)?.[1]) < 8) fail('ffmpeg 8 or newer is required');
    if (!/\blibvorbis\b/.test(run('ffmpeg', ['-hide_banner', '-encoders']))) fail('this ffmpeg build lacks the libvorbis encoder');
    if (plan.overrides.size && !sourcesDir) fail('sources.json has overrides: pass --sources <dir> with the pinned downloads');
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'aurago-drift-audio-'));
    try {
        const staged = path.join(tmp, 'out');
        for (const folder of ['sfx', 'engine', 'music']) await fs.mkdir(path.join(staged, folder), { recursive: true });
        const byPath = new Map(plan.files.map(file => [file.path, file]));
        const measured = new Map();
        // recordings first (serial, uses ffmpeg only)
        const bases = new Map();
        for (const file of plan.files.filter(item => item.override)) {
            const source = plan.recipe.sources.find(candidate => candidate.id === file.source);
            if (!bases.has(source.id)) bases.set(source.id, await materialize(source, path.resolve(sourcesDir), tmp));
            encodeRecording({ ...file.override, group: file.group }, await resolveMember(bases.get(source.id), source, file.member), path.join(staged, file.path), tmp);
        }
        // the songs come from FLAC masters that are not part of the repository: keep the committed files (and their records) as they are
        const prior = new Map(JSON.parse(await fs.readFile(path.join(outDir, 'manifest.json'), 'utf8').catch(() => '{}')).files?.map(item => [item.path, item]) ?? []);
        for (const file of plan.files.filter(item => item.song || item.master)) {
            const bytes = await fs.readFile(path.join(outDir, file.path)).catch(() => fail(`${file.path} is missing; run --songs / --masters <dir with the masters>`));
            if (sha256(bytes) !== prior.get(file.path)?.sha256) fail(`${file.path} differs from the manifest; run --songs / --masters <dir with the masters>`);
            await fs.writeFile(path.join(staged, file.path), bytes);
        }
        const jobIds = [...new Set(plan.files.filter(file => file.job).map(file => file.job.id))];
        const started = Date.now();
        await runPool(jobIds, async (id, payload) => {
            const outputs = plan.files.filter(file => file.job?.id === id);
            if (id.startsWith('music:')) {
                const stems = Array.isArray(payload) ? [payload] : Object.values(payload);
                const { gain, lufs, peak } = musicGain(stems, tmp);
                const layers = Array.isArray(payload) ? [[outputs[0].path, payload]] : Object.entries(payload).map(([layer, chans]) => [outputs.find(item => item.layer === layer).path, chans]);
                for (const [file, chans] of layers) {
                    const wav = path.join(tmp, file.replace('/', '_') + '.wav');
                    await fs.writeFile(wav, wavF32(chans, 10 ** (gain / 20)));
                    encodeWav(wav, path.join(staged, file), QUALITY.music); await fs.rm(wav);
                }
                // a drum or pluck starting on beat one is a legitimate onset at the loop seam, so music stems are not seam-checked here
                console.log(`${id.padEnd(22)} mix ${lufs.toFixed(1)} LUFS peak ${peak.toFixed(1)} dB, gain ${gain.toFixed(2)} dB`);
            } else {
                const chans = payload, file = outputs[0].path, peak = toDb(peakOf(chans)), target = file.startsWith('engine/') ? ENGINE_PEAK_DB : SFX_PEAK_DB;
                if (peak < -60) fail(`${id}: rendered audio is silent`);
                encodeGuarded(chans, path.join(tmp, file.replace('/', '_') + '.wav'), path.join(staged, file), file.startsWith('engine/') ? QUALITY.engine : QUALITY.sfx, target);
                if (outputs[0].loop) { const ratio = seamRatio(chans); if (ratio > SEAM_LIMIT) console.warn(`WARNING ${id}: loop seam ${ratio.toFixed(1)}x a typical step`); }
            }
        });
        console.log(`rendered ${jobIds.length} jobs in ${((Date.now() - started) / 1000).toFixed(1)} s`);
        for (const file of plan.files) {
            const dest = path.join(staged, file.path), bytes = await fs.readFile(dest);
            const seconds = round(Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dest]).trim()), 6);
            measured.set(file.path, { ...(file.song || file.master ? prior.get(file.path) : {}), bytes: bytes.length, sha256: sha256(bytes), seconds });
        }
        void byPath;
        const manifest = buildManifest(plan, measured, hash);
        await dropStale(manifest);
        for (const file of manifest.files) await fs.copyFile(path.join(staged, file.path), path.join(outDir, file.path));
        await fs.writeFile(path.join(outDir, 'manifest.json'), manifestText(manifest));
    } finally {
        await fs.rm(tmp, { recursive: true, force: true });
    }
    await check();
}

// ---- --preview ----
async function preview(dir, only) {
    const reg = await registry();
    const re = only ? new RegExp(only) : /./;
    const ids = reg.jobs().map(job => job.id).filter(id => re.test(id));
    if (!ids.length) fail('no job matches --only');
    await fs.mkdir(dir, { recursive: true });
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'aurago-drift-preview-'));
    try {
        await runPool(ids, async (id, payload) => {
            const name = id.replace(/[:.]/g, '_');
            if (id.startsWith('music:')) {
                const stems = Array.isArray(payload) ? [payload] : Object.values(payload), { gain, lufs, peak } = musicGain(stems, tmp);
                const entries = Array.isArray(payload) ? [[name, payload]] : Object.entries(payload).map(([layer, chans]) => [`${name}_${layer}`, chans]);
                for (const [file, chans] of entries) await fs.writeFile(path.join(dir, file + '.wav'), wavF32(chans, 10 ** (gain / 20)));
                if (!Array.isArray(payload)) await fs.writeFile(path.join(dir, `${name}_mix.wav`), wavF32(sumChans(stems), 10 ** (gain / 20)));
                console.log(`${id}: mix ${lufs.toFixed(1)} LUFS, peak ${peak.toFixed(1)} dB, gain ${gain.toFixed(2)} dB, ${(stems[0][0].length / 44100).toFixed(3)} s`);
            } else {
                const peak = toDb(peakOf(payload));
                await fs.writeFile(path.join(dir, name + '.wav'), wavF32(payload, 10 ** (((id.startsWith('engine:') ? ENGINE_PEAK_DB : SFX_PEAK_DB) - peak) / 20)));
                console.log(`${id}: ${(payload[0].length / 44100).toFixed(3)} s, raw peak ${peak.toFixed(1)} dB`);
            }
        });
    } finally { await fs.rm(tmp, { recursive: true, force: true }); }
}

const args = process.argv.slice(2);
const valueOf = flag => { const at = args.indexOf(flag); return at >= 0 ? args[at + 1] : undefined; };
try {
    const flags = ['--check', '--write', '--sources', '--preview', '--only', '--list', '--songs', '--masters'];
    const values = new Set(['--sources', '--preview', '--only', '--songs', '--masters'].map(flag => args.indexOf(flag) + 1).filter(i => i > 0));
    const unknown = args.filter((arg, i) => !flags.includes(arg) && !values.has(i));
    if (unknown.length) fail(`unknown argument ${unknown[0]}; usage: [--check] | --write [--sources <dir>] | --songs <dir> | --masters <dir> | --preview <dir> [--only <regex>] | --list`);
    if (args.includes('--list')) for (const job of (await registry()).jobs()) console.log(job.id);
    else if (args.includes('--songs')) await songs(valueOf('--songs') ?? fail('--songs needs the directory with the FLAC masters'));
    else if (args.includes('--masters')) await masters(valueOf('--masters') ?? fail('--masters needs the directory with the sfx/ and engine/ WAV masters'));
    else if (args.includes('--preview')) await preview(valueOf('--preview') ?? fail('--preview needs a directory'), valueOf('--only'));
    else if (args.includes('--write')) { if (args.includes('--check')) fail('--write and --check are exclusive'); await write(valueOf('--sources')); }
    else if (args.includes('--sources')) fail('--sources is only used with --write');
    else await check();
} catch (error) {
    console.error(`Aura Drift audio: ${error.message}`);
    process.exitCode = 1;
}

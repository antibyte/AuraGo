import './build-voxel-territory-physics.mjs';
import { painTakes } from '../ui/js/desktop/apps/voxel-territory/wounded-voices.js';
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const check = process.argv.includes('--check'),
    out = 'ui/js/vendor/voxel-territory/';
const source = 'ui/js/desktop/apps/voxel-territory/';
const three = JSON.parse(await fs.readFile('node_modules/three/package.json'));
const digest = (b) => createHash('sha256').update(b).digest('hex');
const manifest = { version: 1, three: three.version, files: {} };
if (three.version !== '0.187.0') throw Error('Review the pinned Three.js runtime');
async function emit(path, contents) {
    if (check) {
        if (!(await fs.readFile(path)).equals(Buffer.from(contents))) throw Error('Stale ' + path);
    } else {
        await fs.mkdir(out, { recursive: true });
        await fs.writeFile(path, contents);
    }
}
const root = 'ui/3d/voxel-territory/';
const radio = JSON.parse(await fs.readFile('assets/voxel-territory/radio/manifest.json', 'utf8')).clips;
const score = JSON.parse(await fs.readFile(root + 'music/manifest.json', 'utf8'));
const music = score.outputs;
for (const name of ['composition', 'source_manifest', 'title']) {
    const data = await fs.readFile('assets/voxel-territory/music/' + name + '.json');
    if (digest(data) !== score.sources[name + '_sha256']) throw Error('Stale music metadata: ' + name);
}
const title = JSON.parse(await fs.readFile('assets/voxel-territory/music/title.json', 'utf8'));
const master = await fs.readFile('assets/voxel-territory/music/die-letzte-wache.flac');
const loopFrames = title.master.frames + title.menu.silence_after_frames;
if (digest(master) !== title.master.sha256 || score.sources.master_sha256 !== title.master.sha256)
    throw Error('Stale YuE2 title master');
if (music['theme.ogg'].title !== title.request.title ||
    Math.round(music['theme.ogg'].duration_seconds * title.master.sample_rate) !== loopFrames)
    throw Error('Menu track must contain the complete title and its ending');
const effects = JSON.parse(await fs.readFile(root + 'foley/manifest.json', 'utf8')).files;
const pain = JSON.parse(await fs.readFile('assets/voxel-territory/pain/manifest.json', 'utf8'));
if (pain.length !== painTakes || pain.some((clip, i) => clip.file !== (i + 1) + '.ogg'))
    throw Error('Expected all ten wounded voices in take order');
const calls = 'start medic supply here help yes no done lost revived thanks win defeat last contact'.split(' ');
const tracks = {
    radio: ['de', 'en'].flatMap((lang) => calls.map((code) => lang + '-' + code)),
    foley: 'shot1 shot2 shot3 hit stone1 stone2 sand1 sand2 wood1 wood2 snow1 snow2 metal crack click splash wind sea rain'.split(
        ' ',
    ),
    music: ['theme', 'win', 'defeat'],
    pain: pain.map(clip => clip.file.slice(0, -4)),
};
const durations = {};
manifest.audio = {};
for (const [area, names] of Object.entries(tracks)) {
    const files = (await fs.readdir(root + area)).filter((n) => n.endsWith('.ogg')).sort();
    if (
        files.join() !==
        names
            .map((n) => n + '.ogg')
            .sort()
            .join()
    )
        throw Error('Missing or unreferenced audio in ' + area);
    for (const file of files) {
        const path = area + '/' + file;
        const bytes = await fs.readFile(root + path),
            sha256 = digest(bytes);
        const header = area === 'pain' ? 'OpusHead' : 'vorbis';
        if (bytes.toString('ascii', 0, 4) !== 'OggS' || !bytes.includes(Buffer.from(header)))
            throw Error('Invalid Ogg file ' + path);
        const info =
            area === 'radio'
                ? radio.find((r) => r.file === root + path)
                : area === 'foley'
                  ? effects.find((r) => r.id + '.ogg' === file)
                  : area === 'pain' ? pain.find(r => r.file === file) : music[file];
        if (info?.sha256 !== sha256) throw Error('Source manifest mismatch: ' + path);
        if (area === 'radio') durations[file.slice(0, -4)] = info.duration_seconds;
        manifest.audio[path] = { bytes: bytes.length, sha256 };
    }
}
for (const [entry, name] of [
    ['game.js', 'game.esm.js'],
    ['worker.js', 'simulation.js'],
]) {
    const result = await build({
        entryPoints: [source + entry],
        format: 'esm',
        target: 'es2022',
        minify: true,
        legalComments: 'eof',
        bundle: true,
        write: false,
        define: { VT_RADIO_SECONDS: JSON.stringify(durations) },
    });
    const bytes = result.outputFiles[0].contents;
    await emit(out + name, bytes);
    manifest.files[name] = { bytes: bytes.length, sha256: digest(bytes) };
}
const kit = await fs.readFile('ui/3d/voxel-territory/kit.json');
manifest.kit = digest(kit);
manifest.posters = digest(await fs.readFile(root + 'posters.webp'));
await emit(
    out + 'LICENSE.txt',
    ('Three.js (MIT)\n\n' + (await fs.readFile('node_modules/three/LICENSE', 'utf8'))).replace(/\r\n?/g, '\n'),
);
await emit(out + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
console.log('Voxel Territory ' + (check ? 'verified' : 'built'), manifest.files);

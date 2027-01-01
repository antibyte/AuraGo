import './build-voxel-territory-physics.mjs';
import { multiplayerVersion } from './voxel-territory-version.mjs';
import {
    bodyHits, bulbs, collapseTakes, fourTakes, gunshots, hitVoices, contactBanks, contactCount,
    mortarImpacts, mortarLaunch, reloadTakes, rocketImpacts,
} from '../ui/js/desktop/apps/voxel-territory/audio-takes.js';
import { missionCalls, radioClips } from '../ui/js/desktop/apps/voxel-territory/receiver.js';
import { chatterClip, chatterCodes } from '../ui/js/desktop/apps/voxel-territory/radio-chatter.js';
import { tunnelLines } from '../ui/js/desktop/apps/voxel-territory/tunnel-voices.js';
import { painFiles } from '../ui/js/desktop/apps/voxel-territory/wounded-voices.js';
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
if (three.version !== '0.188.0') throw Error('Review the pinned Three.js runtime');
async function emit(path, contents) {
    if (check) {
        if (!(await fs.readFile(path)).equals(Buffer.from(contents))) throw Error('Stale ' + path);
    } else {
        await fs.mkdir(out, { recursive: true });
        await fs.writeFile(path, contents);
    }
}
const root = 'ui/3d/voxel-territory/';
const library = 'assets/voxel-territory/';
const mixes = JSON.parse(await fs.readFile(library + 'soundtrack.json', 'utf8'));
const recipe = JSON.parse(await fs.readFile(library + 'foley/sources.json', 'utf8'));
const blasts = JSON.parse(await fs.readFile(library + 'foley/blasts.json', 'utf8'));
recipe.sounds.push(...blasts.sounds);
const originals = {
    shot1: 'shot1', shot2: 'shot2', shot3: 'shot3', crack: 'crack', splash: 'splash',
    'shot-hit': 'hit', 'blast-metal': 'metal', 'blast-stone': 'stone1',
    'blast-heavy': 'blast-heavy', 'blast-dry': 'blast-dry',
};
const supplied = {
    'foley/hand-grenade': [null, 'b3c46a3cb9937a15ff0b2ed3b5ded89851e5cd75665def03c75915de69e22e6a'],
    'foley/hand-grenade-2': [null, 'd6ce6b29577e2211adba7dae6a70aca2df46830d3bd5f1f5a7849f04feba350d'],
    'foley/hand-grenade-3': [null, '93f28f733edd988d0c393a371db3e1a703ac53fa4eee7cd30ead57a9955c59cc'],
    'foley/hand-grenade-4': [null, '24010b075847ec047ac45bf88813d9f9d1be91b6acaaf99fceb2ab5095742c83'],
    'foley/grenade-impact': [null, '17c24ceeb41860f5b3217904d654b96511d0142a21b3e7b5254b35793fe3f104'],
    'foley/rocket-launch': [null, '0c71d888a6d9e530535a05d58cee3c123f92b620145cea70ac0187626455f24c'],
    'foley/gas-grenade': [95255, 'db3f346476802061aebf3bcb2310689c3561e287b2e8ace6cea7ccb8c059621e'],
};
const calls = 'start medic supply here help yes no done lost revived thanks win defeat last thirty contact airstrike'.split(' ').concat(missionCalls);
const reports = Object.values(gunshots).map(gun => gun.name);
const weapons = [...rocketImpacts, ...mortarImpacts, mortarLaunch, ...reloadTakes];
const tracks = {
    tunnel: ['de', 'en'].flatMap(lang => tunnelLines.map(code => lang + '-' + code)),
    warning: ['de', 'en'].flatMap(lang => fourTakes(lang + '-grenade')),
    radio: [
        ...['de', 'en'].flatMap(lang => calls.flatMap(code => radioClips(lang + '-' + code))),
        ...chatterCodes.flatMap((codes, team) => codes.map(code => chatterClip(team, code))),
    ],
    foley: [
        ...fourTakes('hand-grenade'),
        'projector grenade-impact grenade-soft gas-grenade rocket-launch',
        ...weapons, ...contactBanks,
        ...Object.keys(originals), ...reports,
        'ratchet handsaw hammer helmet mine-pressure fall-thud',
        ...bodyHits, 'bullet-pass', ...bulbs, 'post-radio', 'dry-fire',
        'trunk-snap pressure pack-ammo pack-medical',
        'kit draw rung body brass chip deflect glass-chip plaster pin vent flyby',
        'pliers first-aid syringe tracks wheels winded map-fold latch',
        'click hit metal sand1 sand2 stone1 stone2 mud1 mud2 flame-jet',
        'snow1 snow2 wood1 wood2 glass smash whip rubble',
        'airfall switch strain timber', ...collapseTakes, 'branches impact static sea',
        'wind ridge rain works rail frost crypt passage motor prop fire',
        'far-booms far-rumble far-bursts far-echo far-flight far-formation',
    ].join(' ').split(' '),
    briefing: ['de', 'en'].flatMap(lang => Array.from({ length: 10 }, (_, i) => lang + '-' + i)),
    music: ['theme', 'dawn', 'iron', 'briefing', 'training', 'promotion', 'valve-tripoli', 'valve-rhein', 'valve-alpen'],
    pain: [...painFiles, ...hitVoices, ...Array.from({ length: 10 }, (_, i) => 'rise-' + (i + 1)),
        'fall-1', 'fall-2', 'fall-3', 'burn-1', 'burn-2'],
    medic: ['en', 'de'].flatMap(lang => Array.from({ length: 10 }, (_, i) => lang + '-' + (i + 1))),
};
if (Object.keys(mixes).length !== Object.values(tracks).flat().length)
    throw Error('Unexpected Voxel Territory audio catalog size');
const durations = {}, speech = {};
const performances = new Set(), grenadeTakes = new Set();
manifest.audio = {};
const bulbTakes = new Set(), broadcasts = new Set(), reportTakes = new Set();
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
        const id = path.slice(0, -4), info = mixes[id];
        const original = area === 'foley' && originals[file.slice(0, -4)];
        const input = original && recipe.sounds.find(s => s.id === original);
        if (original && (!input || info?.cc0_id !== original || info.license !== 'CC0-1.0' ||
            info.master_sha256 !== input.inputSha256 || info.channels !== 1))
            throw Error('Missing original CC0 source: ' + path);
        const source = id === 'music/training' ? 'music/briefing' : id;
        const report = area === 'foley' && reports.includes(file.slice(0, -4));
        const collapse = area === 'foley' && collapseTakes.includes(file.slice(0, -4));
        const weapon = area === 'foley' && weapons.includes(file.slice(0, -4));
        const bank = area === 'foley' && contactBanks.includes(file.slice(0, -4));
        const sound = report || collapse || weapon || bank;
        if (sound) {
            if (info?.source !== 'OpenAI Sound' || info.channels !== 1 || info.loop !== false ||
                (bank && info.duration_seconds !== contactCount(file.slice(0, -4)) * 0.5) ||
                (report && info.duration_seconds >= 1) || (collapse && info.duration_seconds < 2) ||
                (weapon && !(info.duration_seconds >= 1 && info.duration_seconds < 5)) || reportTakes.has(sha256))
                throw Error('Invalid or duplicate weapon or collapse sound: ' + path);
            reportTakes.add(sha256);
        }
        const master = original ? 'foley/' + input.input : 'masters/' + source + (sound ? '.wav' : '.mp3');
        // Pin external originals separately from the distributable encodes.
        const external = supplied[id];
        if (external && (info?.channels !== 1 || !info.source)) throw Error('Missing supplied audio: ' + path);
        if (external?.[0] && (info.pixabay_id !== external[0] || info.license !== 'Pixabay Content License' ||
            !info.source.endsWith('-' + external[0] + '/')))
            throw Error('Missing Pixabay provenance: ' + path);
        if (id === 'foley/post-radio' && (!info?.loop || info.channels !== 1 || info.duration_seconds !== 10))
            throw Error('Expected a ten-second mono field receiver loop');
        if (area === 'foley' && bulbs.includes(file.slice(0, -4)) &&
            (info?.channels !== 1 || info.loop || bulbTakes.has(sha256) || info.duration_seconds > 1.3))
            throw Error('Invalid or duplicate bulb take: ' + path);
        if (id.startsWith('foley/bulb-')) bulbTakes.add(sha256);
        if (id.startsWith('foley/hand-grenade')) {
            if (!external || info.pixabay_id || info.duration_seconds < 5.9 || info.duration_seconds > 6 ||
                grenadeTakes.has(sha256)) throw Error('Invalid or duplicate hand grenade take: ' + path);
            grenadeTakes.add(sha256);
        }
        if (info?.sha256 !== sha256 || !(info.duration_seconds > 0) || !(info.peak_4x > 0 && info.peak_4x <= 0.9) ||
            info.master_sha256 !== (external ? external[1] : digest(await fs.readFile(library + master))))
            throw Error('Source manifest mismatch: ' + path);
        if (area === 'radio' || area === 'pain' || area === 'medic' || area === 'tunnel' || area === 'warning' || area === 'briefing') {
            if (!info.voice_id || info.gender !== 'male') throw Error('Missing male performance: ' + path);
            if (info.channels !== 1 || performances.has(info.master_sha256) || performances.has(sha256))
                throw Error('Expected a distinct mono voice: ' + path);
            performances.add(info.master_sha256).add(sha256);
        }
        if (id.startsWith('music/valve-')) {
            if (!info.instrumental || !info.loop || info.channels !== 1 || info.duration_seconds !== 30 ||
                broadcasts.has(sha256)) throw Error('Expected a unique 30-second mono radio loop: ' + path);
            broadcasts.add(sha256);
        } else if (area === 'music' && (!info.instrumental || info.channels !== 2 ||
            info.duration_seconds < (id === 'music/theme' ? 200 : id === 'music/promotion' ? 2 : 14)))
            throw Error('Incomplete stereo score: ' + path);
        if (id === 'music/promotion' && info.duration_seconds > 3.2)
            throw Error('Promotion cue must end with the badge');
        if (id === 'foley/dry-fire' && (info.channels !== 1 || info.duration_seconds > 0.2))
            throw Error('Expected a single short trigger click');
        if (area === 'radio') durations[file.slice(0, -4)] = info.duration_seconds;
        if (area === 'tunnel' || area === 'briefing' || area === 'warning') speech[id] = info.duration_seconds;
        manifest.audio[path] = { bytes: bytes.length, sha256 };
    }
}
const ruleVersion = multiplayerVersion();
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
        define: { VT_RULE_VERSION: JSON.stringify(ruleVersion), VT_RADIO_SECONDS: JSON.stringify(durations), VT_SPEECH_SECONDS: JSON.stringify(speech) },
    });
    const bytes = result.outputFiles[0].contents;
    await emit(out + name, bytes);
    manifest.files[name] = { bytes: bytes.length, sha256: digest(bytes) };
}
const kit = await fs.readFile('ui/3d/voxel-territory/kit.json');
manifest.kit = digest(kit);
manifest.portraits = digest(await fs.readFile(root + 'portraits.webp'));
manifest.posters = digest(await fs.readFile(root + 'posters.webp'));
manifest.newspapers = digest(await fs.readFile(root + 'newspapers.webp'));
await emit(
    out + 'LICENSE.txt',
    ('Three.js (MIT)\n\n' + (await fs.readFile('node_modules/three/LICENSE', 'utf8'))).replace(/\r\n?/g, '\n'),
);
await emit(out + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
console.log('Voxel Territory ' + (check ? 'verified' : 'built'), manifest.files);

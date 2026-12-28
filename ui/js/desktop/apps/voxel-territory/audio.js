import { armourBuffer, mechanicalBuffer, mechanicalCues, repairTools, jetSound } from './mechanical.js';
import { actionAudio } from './action-audio.js';
import { hitCue } from './signals.js';
import { postReceiver } from './post-radio.js';
import {
    bodyHits, bulbs, collapseTakes, fourTakes, gunshots, hitVoices, contactBanks,
    mortarImpacts, mortarLaunch, reloadTakes, rocketImpacts, takeRotation,
} from './audio-takes.js';
import { primary } from './loadout.js';
import { airstrikeReport, hearing } from './airstrike-audio.js';
import { maxActors } from './maps.js';
import { distantLayers } from './horizon.js';
import { ambience } from './ambience.js';
import { radioClips, radioPadding, radioRotation, receiver } from './receiver.js';
import { inTunnel } from './tunnel-defense.js';
import { structureSound } from './collapse-sound.js';
import { groundSurface, stepBuffer, stepCue } from './footsteps.js';
import { radioChatter } from './radio-chatter.js';
import { tunnelLines, tunnelVoices } from './tunnel-voices.js';
import { fieldVoices } from './field-voices.js';
import { heartbeat } from './heartbeat.js';
import { painFiles, woundedVoices } from './wounded-voices.js';
import { scoreFilm } from './film-sound.js';

// Audio is unlocked by a user gesture and scoped to one window.
const headroom = 3;
const grenadeReport = 'foley/hand-grenade';
// Isolated attacks from the preloaded male performances. Keep the next
// breath out of the cue and leave room for the next swing at 530 ms.
const knifeGrunts = [
    { path: 'pain/2', offset: 0.533, duration: 0.48, level: 0.92 },
    { path: 'pain/4', offset: 0.829, duration: 0.376, level: 1.03 },
    { path: 'pain/10', offset: 0.038, duration: 0.51, level: 0.8 },
    { path: 'pain/15', offset: 3.138, duration: 0.437, level: 1.1 },
];
const grenadeGain = 0.8;
const theme = 'music/theme';
const outdoors = ['sea', 'wind', 'ridge', 'rain', 'works', 'rail', 'frost'];
const outdoorGain = 0.41;
const backups = new Map(Object.values(gunshots).map(gun => ['foley/' + gun.name, 'foley/' + gun.fallback]));
const reportRange = 90;

function reportFor(event, shooter) {
    // The slot and mount at trigger time survive a weapon swap between snapshots.
    if (event.mounted) return gunshots.mg42;
    if (event.slot === 2) return gunshots.luger;
    const key = primary[shooter?.role]?.key;
    if (key === 'heavy') return gunshots.mg42;
    if (key === 'compact') return (event.team ?? shooter.team) === 1 ? gunshots.mp40 : gunshots.thompson;
    return gunshots.k43;
}

// Keep the differences between recordings compensated across the street.
// The last 30 metres fade into the ambient bed instead of cutting off mid-burst.
function reportGain(distance, acrossFloor, level, scale) {
    const fade = Math.min(1, (reportRange - distance) / 30);
    return level * (acrossFloor ? 0.16 : 1) * fade / Math.hypot(1, distance / scale);
}
function blastFilter(distance, indoor, sheltered) {
    if (sheltered) return 1850;
    if (indoor) return 6100;
    return distance <= 14 ? false : Math.max(2400, 13000 / (1 + (distance - 14) * 0.07));
}

// Short, dry strikes cut through a gun report without raising the world mix.
function confirmation(context, cue) {
    const warning = cue === 'friendly', head = cue === 'headshot';
    const decay = warning ? 58 : head ? 46 : 78;
    const tone = context.createBuffer(1, warning ? 3360 : 2400, 24000);
    const wave = tone.getChannelData(0);
    for (let i = 0; i < wave.length; i++) {
        const second = warning && i >= 1680;
        const t = (second ? i - 1680 : i) / 24000;
        const frequency = warning ? (second ? 890 : 1425) : head ? 1660 : 1140;
        const phase = 2 * Math.PI * (frequency * t + 0.32 * (1 - Math.exp(-420 * t)));
        const tick = 0.58 * Math.sin(phase) + 0.26 * Math.sin(phase * 1.53) + 0.14 * Math.sin(phase * 2.71);
        wave[i] = tick * Math.min(1, t * 1600) * Math.exp(-decay * t);
    }
    return tone;
}

const roomFoley = new Set([
    ...backups.keys(), 'foley/shot2', 'foley/shot-hit',
    'foley/crack', 'foley/blast-metal', 'foley/blast-stone', 'foley/blast-heavy', 'foley/blast-dry',
]);

export function createAudio(asset, options) {
    let context,
        bus,
        close,
        ears,
        compressor,
        loop,
        titleLevel,
        outsideLevel,
        beds,
        horizon,
        effects,
        radio,
        heart,
        field,
        wounded,
        tools,
        receiverSet, jet,
        below = false,
        selected = '',
        generation = 0,
        dead = false,
        radioUntil = 0,
        leg;
    const mechanics = mechanicalCues();
    const actions = actionAudio();
    let panelTimer, line, radioTeam;
    const chooseRadio = radioRotation();
    const chooseGrenade = takeRotation(grenadeReport);
    const chooseCollapse = takeRotation(collapseTakes);
    const chooseRocket = takeRotation(rocketImpacts);
    const chooseMortar = takeRotation(mortarImpacts);
    const chooseBulb = takeRotation(bulbs);
    const chooseGrunt = takeRotation(knifeGrunts);
    const steps = new Uint32Array(maxActors);
    const cache = new Map();
    const pool = (limit) => Object.assign(new Set(), { limit });
    const details = pool(18), handling = pool(10), controls = pool(2);
    const banter = tunnelVoices(), speech = pool(1), chatter = radioChatter();
    const warnings = pool(1), warningTake = ['en', 'de'].map(lang => takeRotation('warning/' + lang + '-grenade'));
    let warningUntil = 0, asideUntil = 0, asideTeam;
    const active = pool(24), personal = pool(16), feedback = pool(10);
    const nearby = pool(24), distant = pool(24);
    const impacts = pool(26), masonry = pool(20), chips = pool(4), score = pool(4);
    const packs = pool(6), fractures = pool(6), pressure = pool(2), grunts = pool(4);
    const airstrikes = pool(60);
    function unlock() {
        if (dead || !window.AudioContext) return;
        if (!context) {
            context = new AudioContext();
            bus = context.createGain();
            ears = hearing(context, bus);
            effects = context.createGain();
            effects.connect(ears.world);
            tools = repairTools(context, effects, buffer);
            jet = jetSound(context, effects, buffer);
            receiverSet = postReceiver(context, effects, buffer);
            beds = ambience(context, effects, buffer);
            horizon = distantLayers(context, effects, buffer);
            radio = receiver(context, ears.world, effects, buffer);
            compressor = context.createDynamicsCompressor();
            compressor.threshold.value = -12;
            compressor.ratio.value = 5;
            // An entire squad can arrive in the same worker snapshot. Leave
            // quieter samples linear and catch peaks faster than compressor attack.
            const ceiling = context.createWaveShaper();
            ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
                const x = i / 1024 - 1;
                if (Math.abs(x) <= 0.5) return x;
                return Math.sign(x) * (0.5 + 0.31 * Math.tanh((Math.abs(x) - 0.5) / 0.31));
            });
            ceiling.oversample = '2x';
            bus.connect(compressor).connect(ceiling).connect(context.destination);
            close = context.createWaveShaper();
            // Match the original local mix before radio ducking and the master bus.
            close.curve = Float32Array.from({ length: 2049 }, (_, i) => {
                const x = i / 1024 - 1;
                return 0.94 * Math.tanh((headroom * x) / 0.94);
            });
            close.oversample = '2x';
            close.connect(effects);
            heart = heartbeat(context, effects);
            field = fieldVoices(context, effects, buffer);
            wounded = woundedVoices(context, ears.world, buffer);
            volume();
        }
        if (context.state === 'suspended') context.resume().catch(() => {});
    }
    function volume() {
        if (!bus) return;
        if (!options.volume) {
            ears.clear();
            mechanics.reset();
            actions.reset();
            heart?.stop();
            field?.reset();
            stopSpeech();
            tools?.stop();
            jet?.stop();
            receiverSet?.stop();
            beds?.clearSmoke();
            wounded.reset();
            horizon.clear();
            radio.clear();
            radioUntil = 0;
        }
        bus.gain.setTargetAtTime(options.volume, context.currentTime, 0.025);
        if (options.volume && selected && !loop) select(selected);
    }
    function buffer(path) {
        if (path.startsWith('confirm/') && !cache.has(path))
            cache.set(path, Promise.resolve(confirmation(context, path.slice(8))));
        if (path === 'empty' && !cache.has(path)) {
            // Short descending blip, with both edges faded to zero.
            const tone = context.createBuffer(1, 2400, 24000);
            const wave = tone.getChannelData(0);
            for (let i = 0; i < wave.length; i++) {
                const t = i / 24000;
                wave[i] = Math.sin(2 * Math.PI * t * (820 - 2200 * t)) * Math.min(1, t * 250) * (1 - 10 * t) ** 2;
            }
            cache.set(path, Promise.resolve(tone));
        }
        if (path.startsWith('mechanical/armour-') && !cache.has(path)) {
            const layers = [buffer('foley/helmet'), buffer('foley/deflect')];
            cache.set(path, Promise.all(layers).then(([plate, glance]) => {
                if (!plate || !glance) cache.delete(path);
                return dead ? null : armourBuffer(context, path, plate, glance);
            }));
        }
        if (path.startsWith('mechanical/') && !cache.has(path)) {
            const name = path.slice(11);
            const layers = name === 'tick' || name === 'tock' ? [] : [buffer('foley/metal'), buffer('foley/switch')];
            cache.set(path, Promise.all(layers).then(clips => dead ? null : mechanicalBuffer(context, name, ...clips)));
        }
        if (path.startsWith('steps/') && !cache.has(path)) {
            const surface = path.slice(6, -1), take = Number(path.at(-1));
            const clips = [surface + '1', surface + '2', 'wood1'].map(id => buffer('foley/' + id));
            cache.set(path, Promise.all(clips).then(([a, b, heel]) =>
                dead ? null : stepBuffer(context, surface, take, a, b, heel)));
        }
        if (!cache.has(path)) {
            cache.set(
                path,
                fetch(asset(path + '.ogg'), { signal: cancel.signal })
                    .then((r) => {
                        if (!r.ok) throw Error(path);
                        return r.arrayBuffer();
                    })
                    .then((b) => context.decodeAudioData(b))
                    .catch(() => {
                        // A failed preload must not silence this sample for the entire session.
                        cache.delete(path);
                        const fallback = backups.get(path);
                        return fallback && !dead ? buffer(fallback) : null;
                    }),
            );
        }
        return cache.get(path);
    }
    const cancel = new AbortController();
    function stopSpeech() {
        if (typeof line?.cancel === 'function') line.cancel();
        line = null;
        for (const source of speech) source.stop();
        speech.clear();
    }
    async function play(clip, amount, pan = 0, repeat = false, delay = 0, rate = 1, room = false, own = false, channel = active) {
        const excerpt = typeof clip === 'string' ? null : clip;
        let path = excerpt ? excerpt.path : clip;
        // Keep priority for local feedback, distant reports, impacts and the
        // score even when 32 actors produce events in the same worker tick.
        const voices = repeat || path.startsWith('music/') ? score : own ? (channel === details ? handling : personal) : channel;
        const limit = voices.limit;
        if (!context || dead || !options.volume || voices.size >= limit) return;
        if (path === grenadeReport) path = chooseGrenade();
        if (path === 'foley/fall') path = 'foley/' + chooseCollapse();
        if (path === 'foley/rocket-impact') path = 'foley/' + chooseRocket();
        if (path === 'foley/mortar-impact') path = 'foley/' + chooseMortar();
        const id = generation, speaker = line,
            data = await buffer(path);
        if (!data || id !== generation || dead || !options.volume || voices.size >= limit) return;
        if (voices === speech && speaker !== line) return;
        const source = context.createBufferSource(),
            gain = context.createGain(),
            panner = context.createStereoPanner(),
            output = own ? close : voices === airstrikes ? ears.blast : effects;
        gain.gain.value = own ? amount / headroom : amount;
        panner.pan.value = Math.min(1, Math.max(-1, pan));
        source.buffer = data;
        source.loop = repeat;
        source.playbackRate.value = rate;
        if (voices === score) source.connect(gain).connect(output);
        else {
            const cutoff = typeof room === 'number' ? room : 0;
            const echo = room && !cutoff && (roomFoley.has(path) || voices === speech);
            let input = source;
            if (room && !echo && !own) {
                const air = context.createBiquadFilter();
                air.type = 'lowpass';
                air.frequency.value = cutoff || (below ? 5200 : 9300);
                if (cutoff && air.Q) air.Q.value = 0.55;
                source.connect(air);
                input = air;
            }
            input.connect(panner).connect(gain).connect(output);
            if (echo) {
                const delay = context.createDelay(0.3), decay = context.createGain();
                delay.delayTime.value = 0.092;
                decay.gain.value = 0.18;
                gain.connect(delay).connect(decay).connect(output);
            }
        }
        if (voices === speech) speaker.volume = gain.gain;
        voices.add(source);
        source.onended = () => {
            voices.delete(source);
            source.disconnect();
            if (voices === speech && speaker === line) stopSpeech();
        };
        const at = context.currentTime + delay;
        if (excerpt) {
            const level = gain.gain.value * excerpt.level;
            const end = at + excerpt.duration / rate;
            gain.gain.setValueAtTime(0, at);
            gain.gain.linearRampToValueAtTime(level, at + 0.004);
            gain.gain.setValueAtTime(level, end - 0.038);
            gain.gain.linearRampToValueAtTime(0, end);
            source.start(at, excerpt.offset, excerpt.duration);
        } else source.start(at);
        if (repeat) {
            loop = source;
            if (path === theme) titleLevel = gain.gain;
            else {
                outsideLevel = gain.gain;
                if (below) outsideLevel.value = 0.044;
            }
        }
    }
    function stopAll(fade = false) {
        ears?.clear();
        clearTimeout(panelTimer);
        stopSpeech();
        actions.reset();
        mechanics.reset();
        tools?.stop();
        jet?.stop();
        receiverSet?.stop();
        heart?.stop();
        field?.reset();
        wounded?.reset();
        radio?.clear();
        beds?.clear();
        horizon?.clear();
        for (const voices of [active, personal, feedback, nearby, distant, impacts, masonry, chips, speech, warnings, score,
            packs, fractures, pressure, grunts, airstrikes, details, handling, controls]) {
            for (const source of voices) {
                if (fade && source === loop && titleLevel) {
                    const now = context.currentTime;
                    titleLevel.setValueAtTime(titleLevel.value, now);
                    titleLevel.linearRampToValueAtTime(0, now + 0.45);
                    source.stop(now + 0.46);
                } else source.stop();
            }
            voices.clear();
        }
        outsideLevel = titleLevel = null;
        below = false;
        loop = null;
    }
    function select(path, force = false) {
        if (!context || dead || (!force && selected === path && loop)) return;
        selected = path;
        generation++;
        radioUntil = 0;
        stopAll(true);
        if (path) play(path, path === theme ? 0.66 : outdoorGain, 0, true);
    }
    function start(index) {
        unlock();
        steps.fill(0);
        leg = undefined;
        heart?.stop();
        field?.reset();
        wounded?.reset();
        if (context) for (const surface of [groundSurface(index), 'wood', 'mud'])
            for (let take = 0; take < 4; take++) buffer('steps/' + surface + take);
        select('foley/' + outdoors[index], true);
        if (!context || !options.volume) return;
        for (const path of roomFoley) buffer(path);
        for (const cue of ['bodyHit', 'headshot', 'friendly']) buffer('confirm/' + cue);
        for (const clip of fourTakes(grenadeReport)) buffer(clip);
        for (const id of [...mortarImpacts, ...rocketImpacts, mortarLaunch, ...reloadTakes]) buffer('foley/' + id);
        buffer('foley/grenade-impact');
        buffer('foley/dry-fire');
        buffer('music/promotion');
        buffer('foley/grenade-soft');
        buffer('foley/mine-pressure');
        buffer('foley/fall-thud');
        buffer('foley/flame-jet');
        for (let i = 1; i <= 2; i++) buffer('pain/burn-' + i);
        for (let n = 1; n <= 3; n++) buffer('pain/fall-' + n);
        for (const lang of ['en', 'de']) for (const clip of fourTakes('warning/' + lang + '-grenade')) buffer(clip);
        for (const name of ['ratchet', 'handsaw', 'hammer']) buffer('foley/' + name);
        buffer('foley/rocket-launch');
        buffer('foley/gas-grenade');
        for (const id of ['hit', 'helmet', 'deflect', 'static', 'switch', ...collapseTakes, 'rubble', 'impact']) buffer('foley/' + id);
        for (const id of ['pressure', 'trunk-snap', 'pack-medical', 'pack-ammo']) buffer('foley/' + id);
        for (const id of ['kit', 'draw', 'body', 'rung', 'brass', ...contactBanks, 'pin', 'map-fold', 'latch', 'post-radio']) buffer('foley/' + id);
        if (index === 0 || index === 4 || index === 6)
            for (const lang of ['en', 'de']) for (const clip of tunnelLines) buffer('tunnel/' + lang + '-' + clip);
        for (const id of ['tick', 'tock']) buffer('mechanical/' + id);
        for (const lang of ['en', 'de']) for (const clip of radioClips(lang + '-start')) buffer('radio/' + clip);
        for (const id of painFiles) buffer('pain/' + id);
        for (const id of hitVoices) buffer('pain/' + id);
        for (const clip of [...bulbs, ...bodyHits, 'bullet-pass']) buffer('foley/' + clip);
    }
    function consume(events, s, world, subtitle) {
        const p = s.camera ?? s.actors[s.player];
        if (leg !== s.leg || radioTeam !== p.team) {
            ears?.clear();
            radioTeam = p.team;
            if (context && !dead && options.volume && radioTeam != null) {
                for (const code of ['airstrike', 'thirty', 'win', 'defeat'])
                    buffer('radio/' + chooseRadio.peek((radioTeam ? 'de-' : 'en-') + code));
            }
            leg = s.leg;
            actions.reset();
            heart?.stop();
            field?.reset();
            stopSpeech();
            mechanics.reset();
            banter.reset();
            chatter.reset();
            warningUntil = 0;
            for (const source of warnings) source.stop();
            warnings.clear();
            asideUntil = 0;
            tools?.stop();
            jet?.stop();
            radioUntil = 0;
            radio?.clear();
        }
        ears?.listen(s.camera ? -1 : s.player, p.life);
        if (s.time < asideUntil && p.team !== undefined && p.team !== asideTeam) {
            radio?.clear();
            asideUntil = 0;
        }
        const inside = (!!world.tunnel && p.y < -1) || (!!world.pass && inTunnel(world, p));
        // A tunnel shelters the listener even if the previous bomb hit outside.
        // Cancel the scheduled tail so it cannot return at the far portal.
        if (inside) ears?.clear();
        if (context && !dead && options.volume) {
            if (inside !== below) {
                below = inside;
                outsideLevel?.setTargetAtTime(inside ? 0.044 : outdoorGain, context.currentTime, 0.23);
            }
            beds.update(s, p, world, inside, play);
            mechanics.update(s, p, play);
            tools.update(s, p, world.tunnel);
            jet.update(s, p, world.tunnel);
            receiverSet.update(s, p, world);
        }
        const indoor =
            inside || world.site.blocks.some(([x, z, w, d]) => Math.abs(p.x - x) < w / 2 && Math.abs(p.z - z) < d / 2);
        let thump = 0, warning, promoted = false;
        for (const e of events) {
            if (e.type === 'promotion' || (e.type === 'action' && e.code === 'dry-fire')) {
                if (!s.camera && !s.botsOnly && e.id === s.player) {
                    if (e.type === 'action') play('foley/dry-fire', 0.78, 0, false, 0, 1, false, true, details);
                    else if (!promoted) {
                        play('music/promotion', 0.42);
                        promoted = true;
                    }
                }
                continue;
            }
            if (e.type === 'empty') {
                if (!s.camera && !s.botsOnly && e.id === s.player)
                    play('empty', 0.32, 0, false, 0, 1, false, false, controls);
                continue;
            }
            const dx = e.x - p.x,
                dz = e.z - p.z,
                dist = Math.hypot(dx, dz, s.camera ? p.y - e.y : 0);
            const pan = (dz * Math.cos(p.yaw) - dx * Math.sin(p.yaw)) / (dist + 0.5);
            const acrossFloor = world.tunnel && e.y < -1 !== inside;
            const gain = (acrossFloor ? 0.16 : 1) / (1 + dist * 0.17);
            if (e.type === 'distant' && e.code === 'shot') {
                const gun = reportFor(e, e);
                play('foley/' + gun.name, reportGain(dist, acrossFloor, gun.gain * 0.44, 10),
                    pan, false, 0, 1, indoor, false, distant);
                continue;
            }
            if (e.type === 'burn') {
                if (dist < 24) play('pain/' + e.code, gain * 1.15, pan, false, 0, 1, indoor, false, grunts);
                continue;
            }
            if (e.type === 'bulb') {
                const d = Math.hypot(dx, dz, e.y - p.y - (s.camera ? 0 : (p.height ?? 1.7) * 0.9));
                if (d < 21 && options.volume)
                    play('foley/' + chooseBulb(), gain * 0.93 * (1 - d / 21), pan, false, 0, 1, indoor, false, fractures);
                continue;
            }
            if (e.type === 'shout' && e.code === 'grenade') {
                const distance = Math.hypot(dx, dz, (e.y ?? 0) - (p.y ?? 0));
                if (distance < 24 && !acrossFloor && s.time >= warningUntil) {
                    const priority = (e.team === p.team ? 24 : 0) - distance;
                    if (!warning || priority > warning.priority) warning = { e, distance, pan, priority };
                }
                continue;
            }
            if (e.groundImpact && dist < 24) {
                const landing = e.soft ? 'foley/grenade-soft' : 'foley/grenade-impact';
                play(landing, reportGain(dist, acrossFloor, 0.88, 8) * Math.min(1, (24 - dist) / 6),
                    pan, false, 0, 1, blastFilter(dist, indoor, acrossFloor), false, details);
            }
            if (e.type === 'action' && e.code === 'deploy' && e.id === p.id && !s.camera && !s.botsOnly) {
                play('foley/draw', 0.58, 0, false, 0, 0.88, false, true, details);
                play('foley/latch', 0.52, 0, false, 0.17, 1.22, false, true, details);
            } else if (e.type === 'radio') {
                // Time-sensitive contact calls never queue behind another report.
                if (e.team !== p.team || (e.code === 'contact' && e.time < radioUntil)) continue;
                // Do not lose an objective order to an occupied channel or a
                // queued acknowledgement. The depot fuse is already running.
                if (e.command) {
                    radio?.clear();
                    radioUntil = asideUntil = 0;
                }
                const wait = Math.max(e.delay || 0, radioUntil - e.time, 0);
                // A long HQ order can occupy the channel for over three seconds.
                // Keep the warning queued during the ten-second approach.
                if (wait > 3 && e.code !== 'airstrike') continue;
                // An incoming tactical call always takes the channel immediately.
                if (e.time < asideUntil) {
                    radio?.clear();
                    asideUntil = 0;
                }
                const clip = chooseRadio((e.team ? 'de-' : 'en-') + e.code);
                radioUntil = e.time + wait + VT_RADIO_SECONDS[clip] + radioPadding;
                subtitle?.({ ...e, clip, duration: VT_RADIO_SECONDS[clip] + radioPadding }, wait);
                if (options.volume) radio?.call(clip, wait);
            } else if ((e.type === 'load' || e.type === 'launch') && dist < reportRange) {
                // Mortar load plays the continuous slide and report. The later
                // launch event is for the flash and must not double the shot.
                const mortar = e.code === 'mortar';
                if (mortar !== (e.type === 'load')) continue;
                const tank = e.code === 'tank', own = e.id === p.id;
                const clip = tank ? 'shot2' : mortar ? mortarLaunch : 'rocket-launch';
                play('foley/' + clip, own ? 0.98 : reportGain(dist, acrossFloor, 0.96, 17),
                    pan, false, 0, tank ? 0.73 : 1,
                    tank ? true : blastFilter(dist, indoor, acrossFloor), own,
                    dist < 12 && !acrossFloor ? nearby : distant);
            } else if (e.type === 'blast' && (dist < 62 || e.code === 'support')) {
                // A wall may transmit vibration without the pressure wave reaching the listener.
                const hit = !s.camera && e.strikes?.find(b => b.id === p.id);
                if (hit) {
                    const distance = Math.hypot(hit.x - e.x, hit.y - e.y, hit.z - e.z);
                    const reach = e.code === 'support' ? 50 : 10;
                    const weight = e.code === 'grenade' ? 0.62 * grenadeGain : e.code === 'mine' ? 0.62 : 1;
                    thump = Math.max(thump, weight * Math.max(0, 1 - distance / reach));
                }
                if (e.code === 'support') {
                    const distance = Math.hypot(dx, dz, (p.y ?? 0) - (e.y ?? 0));
                    if (options.volume && !dead && ears) {
                        airstrikeReport(e, distance, pan, acrossFloor, (name, level, side, delay, rate) =>
                            play('foley/' + name, level, side, false, delay, rate,
                                blastFilter(distance, indoor, acrossFloor), false, airstrikes));
                        if (!inside && distance <= 45) ears.deafen();
                    }
                    continue;
                }
                if (e.code === 'grenade' || e.code === 'mortar') {
                    const mortar = e.code === 'mortar';
                    const level = reportGain(dist, acrossFloor, mortar ? 1.04 : 0.94 * grenadeGain, mortar ? 20 : 13);
                    play(mortar ? 'foley/mortar-impact' : grenadeReport, level, pan, false, 0, 1,
                        blastFilter(dist, indoor, acrossFloor), false, impacts);
                    continue;
                }
                const small = e.code === 'mine', rocket = e.code === 'launcher';
                const clip = rocket ? 'foley/rocket-impact' : small ? 'foley/blast-dry' : 'foley/blast-heavy';
                const rate = rocket ? 1 : (small ? 1.13 : 1) +
                    0.048 * Math.sin(e.x * 2.71 + e.z * 1.36 + (e.time || 0));
                const level = reportGain(dist, acrossFloor, small ? 0.83 : 1.04, small ? 13 : 20);
                // Each field recording contains its own reflections and debris.
                // A second delayed onset would comb-filter the first.
                play(clip, level * (small ? 1.24 : 1.18),
                    pan, false, 0, rate, blastFilter(dist, indoor, acrossFloor), false, impacts);
            } else if (e.type === 'strain' || e.type === 'timber' || e.type === 'collapse' || e.type === 'settle' || e.type === 'spall') {
                const channel = e.type === 'spall' ? chips : e.type === 'timber' ? fractures : masonry;
                structureSound(e, dist, (id, level, delay, rate) =>
                    play('foley/' + id, gain * level, pan, false, delay, rate, indoor, false, channel));
            } else if (e.type === 'glass') {
                let nearest = 28, side = 0;
                for (const { tx, ty, tz } of e.panes) {
                    const x = tx - p.x, z = tz - p.z, d = Math.hypot(x, ty - p.y, z);
                    if (d >= nearest) continue;
                    nearest = d;
                    side = (z * Math.cos(p.yaw) - x * Math.sin(p.yaw)) / (d + 0.1);
                }
                if (nearest < 28) play('foley/glass', 0.76 / (1 + nearest * 0.16), side, false, 0, 1.04, indoor);
            } else if (e.type === 'splinter' && dist < 24) {
                const rate = 0.74 + ((e.cover + e.stage) % 5) * 0.064;
                const level = e.stage === 4 ? 0.64 : 0.42;
                play('foley/smash', gain * level, pan, false, 0, rate, indoor);
            } else if (e.type === 'overrun' && dist < 24 && s.time - e.time < 0.5) {
                play('foley/impact', gain * 0.32, pan, false, 0, 0.74, indoor, false, impacts);
                if (e.alive) {
                    const clip = (e.id + Math.round(e.time * 20)) % 2 ? 'pain/11' : 'pain/12';
                    play(clip, gain * 0.64, pan, false, 0, 1, indoor, false, impacts);
                }
            } else if (e.type === 'land' && dist < 12) {
                play('foley/fall-thud', gain * 0.85, pan, false, 0, 1, indoor, false, impacts);
                if (e.id === s.player) play('foley/hit', 0.49, 0, false, 0.038, 0.74);
            } else if (e.type === 'uniform' && (e.id === p.id || (e.code === 'exposed' && e.source === p.id))) {
                play('foley/click', 0.37, 0, false, 0, e.code === 'exposed' ? 0.81 : 1.26);
            } else if (e.type === 'swing') {
                if (dist < 10) {
                    play('foley/whip', gain * 0.42, pan);
                    if (e.hit) play('foley/hit', gain * 0.48, pan, false, 0.065, 0.83);
                }
                // A swing can meet a protected teammate. Only confirmed damage
                // gets a voice, positioned at the victim's point of contact.
                if (e.hit) {
                    const x = e.tx - p.x, z = e.tz - p.z;
                    const d = Math.hypot(x, z, e.ty - (p.y ?? 0) - (s.camera ? 0 : 1));
                    if (d < 12 && options.volume) {
                        const side = (z * Math.cos(p.yaw) - x * Math.sin(p.yaw)) / (d + 0.5);
                        const level = reportGain(d, acrossFloor, 0.93, 3.5) * Math.min(1, (12 - d) / 3);
                        play(chooseGrunt(), level, side, false, 0.08, 1, false, false, grunts);
                    }
                }
            } else if (e.type === 'shot' && dist < reportRange) {
                const own = e.id === s.player;
                const gun = reportFor(e, s.actors[e.id]);
                play(
                    'foley/' + gun.name,
                    own ? gun.gain : reportGain(dist, acrossFloor, gun.gain * 0.49, 10),
                    own ? 0 : pan,
                    false,
                    0,
                    e.mounted ? 0.96 + ((e.time ?? 0) * 17 % 1) * 0.055 : 0.98 + (e.id % 5) * 0.011,
                    indoor,
                    own,
                    dist < 12 && !acrossFloor ? nearby : distant,
                );
                const cue = hitCue(s, e);
                if (cue) {
                    play('confirm/' + cue, 0.35, 0, false, 0.032, 1, false, false, feedback);
                    if (e.helmetHit) play('foley/helmet', 0.28, 0, false, 0.025, 1.19, false, false, feedback);
                    else if (cue !== 'friendly') play({ path: 'foley/shot-hit', offset: 0.07, duration: 0.16, level: 1 },
                        0.18, 0, false, 0.02, 1, false, false, feedback);
                }
                if (!e.hit && !e.surface && !e.metal && !e.armour && e.victim == null && e.pass == null &&
                    Math.hypot(e.tx - p.x, e.tz - p.z) < 4)
                    play('foley/crack', 0.29, -pan);
            } else if (e.type === 'foot' && dist < 10) {
                const cue = stepCue(s.actors[e.id], s.index, steps[e.id]++, e.y, world, e);
                play(cue.path, gain * cue.level, pan, false, 0, cue.rate);
            } else if (e.type === 'pickup' && e.id === s.player) {
                play(e.code === 'health' ? 'foley/click' : 'foley/metal', 0.38, 0);
            } else if (e.type === 'skill' && (e.code === 'health' || e.code === 'ammo')) {
                if (dist < 12) play(e.code === 'health' ? 'foley/pack-medical' : 'foley/pack-ammo',
                    gain * 0.32 * (1 - dist / 12), pan, false, 0, 0.96 + (e.id % 5) * 0.02, false, false, packs);
            }
        }
        if (thump > 0) play('foley/pressure', thump * 1.28, 0, false, 0, 1, false, false, pressure);
        const audible = options.volume && !dead && context?.state === 'running';
        heart?.update(audible && !s.camera ? p : null, s.time, s.viewSince);
        if (audible) field.update(s, p, subtitle, events, world.tunnel);
        if (audible) actions.update(s, p, world, events, indoor, (path, gain, pan, delay, rate, room, own) =>
            play(path, gain, pan, false, delay, rate, room, own, details));
        if (audible || subtitle) {
            if (warning) {
                const { e, distance, pan } = warning;
                const path = warningTake[e.team]();
                const duration = Math.max(1.15, typeof VT_SPEECH_SECONDS === 'undefined' ? 0 : VT_SPEECH_SECONDS[path] ?? 0);
                warningUntil = s.time + duration;
                stopSpeech();
                subtitle?.({ ...e, time: s.time, duration }, 0);
                if (audible) {
                    play(path, reportGain(distance, false, 1.55, 10) * Math.min(1, (24 - distance) / 6),
                        pan, false, 0, 1, indoor, false, warnings);
                }
            }
            if (world.tunnel?.via || world.pass) {
                if (line) {
                    const a = s.actors[line.id];
                    // Combat and range gate new lines only. The receiver already
                    // ducks the world mix for radio. Let Web Audio finish a
                    // sentence even if its start was delayed by decoding.
                    if (!a?.hp || a.life !== line.life || (!speech.size && s.time >= line.until)) stopSpeech();
                    else if (line.volume) {
                        const distance = Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z);
                        const fade = Math.max(0, Math.min(1, (36 - distance) / 14));
                        if (fade !== line.fade) line.volume.setTargetAtTime(line.gain * fade, context.currentTime, 0.18);
                        line.fade = fade;
                    }
                }
                const cue = banter.update(s, p, world.tunnel, !!line || s.time < Math.max(warningUntil, radioUntil, asideUntil), world.pass);
                if (cue) {
                    const duration = typeof VT_SPEECH_SECONDS === 'undefined' ? 2.5 : VT_SPEECH_SECONDS[cue.path];
                    cue.until = s.time + duration;
                    // A live subtitle shares the source's onended callback. With
                    // audio disabled or missing, line.until remains the fallback.
                    cue.cancel = subtitle?.({ ...cue, time: s.time, duration: audible ? Infinity : duration }, 0);
                    line = cue;
                    if (audible) play(cue.path, cue.gain, cue.pan, false, 0, 1, true, false, speech);
                }
            }
            const aside = chatter.update(s, p, inside || speech.size || warningUntil > s.time || radioUntil + 6 > s.time ||
                events.some(e => e.type === 'down' || e.type === 'blast'));
            if (aside) {
                asideTeam = s.actors[aside.id].team;
                aside.duration = VT_RADIO_SECONDS[aside.clip] + radioPadding;
                asideUntil = s.time + aside.duration;
                if (audible) radio.call(aside.clip, 0);
                subtitle?.({ ...aside, team: asideTeam }, 0);
            }
            if (!audible) return;
            const occupied = Math.max(warningUntil, radioUntil, asideUntil);
            wounded.update(s, p, world.tunnel, speech.size ? Math.max(occupied, s.time + 0.1) : occupied, subtitle, options.volume);
            horizon.update(s, p, inside, indoor, occupied);
        }
    }
    return {
        start,
        consume,
        volume,
        film(reel) {
            unlock();
            select('', true);
            if (!context || !options.volume) return null;
            const id = generation;
            return scoreFilm(reel, context, bus, buffer, score, () => !dead && id === generation);
        },
        menu(enabled, click = true) {
            unlock();
            select(enabled ? theme : '');
            if (click) play('foley/click', 0.25);
        },
        end(winner, team) {
            select('', true);
            if (winner !== 0 && winner !== 1) return;
            const side = team ?? winner;
            const clip = chooseRadio((side ? 'de-' : 'en-') + (side === winner ? 'win' : 'defeat'));
            if (options.volume && radio) {
                const id = generation, anthem = winner === 0 ? 'music/dawn' : 'music/iron';
                // Decode in parallel, then use the actual end of the transmission.
                // A missing recording must still allow the score to play.
                buffer(anthem);
                radio.call(clip, 0).then(until => {
                    if (dead || id !== generation) return;
                    const delay = until ? Math.max(0, until + 0.08 - context.currentTime) : 0;
                    play(anthem, 0.77, 0, false, delay);
                });
            }
            return clip;
        },
        pause(value, panel) {
            if (!context || dead) return;
            clearTimeout(panelTimer);
            if (value) heart?.stop();
            if (value && panel && options.volume && context.state === 'running') {
                // Allow the paper or clasp to finish while the worker is paused.
                const map = panel === 'map' || panel === 'scores';
                play(map ? 'foley/map-fold' : 'foley/click', map ? 0.24 : 0.17, 0, false, 0, 1, false, false, controls);
                panelTimer = setTimeout(() => {
                    if (!dead) context.suspend().catch(() => {});
                }, map ? 830 : 185);
            } else (value ? context.suspend() : context.resume()).catch(() => {});
        },
        dispose() {
            dead = true;
            cancel.abort();
            generation++;
            cache.clear();
            stopAll();
            context?.close().catch(() => {});
        },
    };
}

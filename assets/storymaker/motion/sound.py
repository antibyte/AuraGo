"""Offline mastering from local, credited recordings. Requires NumPy, SciPy and SoundFile."""
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from scipy.signal import resample_poly, lfilter
import soundfile as sf

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'assets/storymaker/masters/motion/sounds'
PACK = ROOT / 'internal/gamemaker/asset_packs/aurago-sounds'
SOURCES = ROOT / 'assets/game-maker-presentation/sources'
WORLD = ROOT / 'ui/3d/system-world/audio'
RATE = 48000
EXCLUDE = set('step-wood step-grass step-carpet pistol rifle shotgun reload impact-flesh ui-click ui-error'.split())
FOLEY = dict(zip('book-open book-close book-place chop cloth creak door-close coins knife-slice latch pot belt'.split(),
                 'bookOpen bookClose bookPlace1 chop cloth1 creak1 doorClose_1 handleCoins knifeSlice metalLatch metalPot1 beltHandle1'.split(),strict=True))
BEDS = dict(water='marina', leaves='leaves', birds='city-birds', gulls='gulls', city='city', rain='drizzle')
index = []


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def verified(path, meta):
    data = path.read_bytes()
    assert sha256(data).hexdigest() == meta['sha256']
    return data


def decode(data):
    audio, rate = sf.read(BytesIO(data), always_2d=True)
    mono = audio.mean(axis=1)
    return resample_poly(mono, RATE, rate) if rate != RATE else mono


def loudest(samples):
    # BS.1770 K weighting at 48 kHz. Find the loudest sliding 50 ms.
    high = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285],
                   [1, -1.69065929318241, .73248077421585], samples)
    weighted = lfilter([1, -2, 1], [1, -1.99004745483398, .99007225036621], high)
    power = np.cumsum(np.r_[0, weighted * weighted])
    width = min(len(samples), RATE // 20)
    return -.691 + 10*np.log10(np.max(power[width:] - power[:-width])/width)


def true_peak(samples):
    return 20*np.log10(np.max(np.abs(resample_poly(samples, 4, 1))))


def master(sid, audio, loop, tags, sources):
    assert sources and all(s['license'] == 'CC0-1.0' for s in sources)
    assert np.isfinite(audio).all() and .04 < len(audio)/RATE < 35
    if not loop:
        active = np.where(np.abs(audio) > .001*np.max(np.abs(audio)))[0]
        audio = audio[max(0, active[0]-480):active[-1]+961].copy()
        audio[:48] *= np.linspace(0, 1, 48)
        audio[-480:] *= np.linspace(1, 0, 480)
    gain = min(-18-loudest(audio), -2-true_peak(audio))
    pcm = np.rint(audio*10**(gain/20)*32768).astype('<i2')
    buf = BytesIO()
    sf.write(buf, pcm, RATE, subtype='PCM_16', format='WAV')
    data = buf.getvalue()
    samples = pcm.astype(float)/32768
    magnitude = np.abs(samples)
    onset = int(np.argmax(magnitude > magnitude.max()*.1))
    peak = int(np.argmax(magnitude))
    # Ambient recordings start immediately. Time transient effects to their first audible attack.
    take = dict(dur_ms=round(len(pcm)/48, 3), onset_ms=round(onset/48, 2), peak_ms=round(peak/48, 2),
                impact_ms=0 if loop else round(onset/48, 2), l50_lufs=round(float(loudest(samples)), 2),
                true_peak_dbtp=round(float(true_peak(samples)), 2))
    if loop:
        assert abs(samples[0]-samples[-1]) < .02 + max(abs(np.diff(samples)))*.5, sid
    assert take['true_peak_dbtp'] < -1.9 and take['l50_lufs'] < -17.9, sid
    (OUT / (sid+'.wav')).write_bytes(data)
    index.append(dict(id=sid, loop=loop, tags=list(dict.fromkeys(tags)), take=take,
                      sha256=sha256(data).hexdigest(), sources=sources))


def join_loop(samples, seconds=1):
    # Move the seam into an equal-power overlap. At the file boundary the samples stay consecutive.
    length = seconds*RATE
    phase = (np.arange(length)+.5)*np.pi/(2*length)
    return np.r_[samples[length:-length], samples[-length:]*np.cos(phase)+samples[:length]*np.sin(phase)]


def produce():
    OUT.mkdir(parents=True, exist_ok=True)
    beds = {}
    for asset in read(PACK/'manifest.json')['assets']:
        sid = asset['id']
        if sid in EXCLUDE:
            continue
        take = asset['files'][0]
        samples = decode(verified(PACK/take['file'], take))
        sources = [dict(pack='aurago-sounds/'+sid, author=s['author'], page=s['page'], license=s['license'],
                        file=s.get('member',s['source_id'])) for s in asset['provenance']['layers']]
        if asset['loop']:
            beds[sid] = samples, sources
        master(sid, samples, asset['loop'], asset['tags'], sources)

    rpg = read(SOURCES/'sources.json')['rpg']
    with ZipFile(BytesIO(verified(SOURCES/rpg['file'], rpg))) as archive:
        for sid, name in FOLEY.items():
            member = 'Audio/'+name+'.ogg'
            master(sid, decode(archive.read(member)), False, ['foley', *sid.split('-')],
                   [dict(author=rpg['author'],page=rpg['page'],license=rpg['license'],file=member)])

    sources = {s['id']: s for s in read(ROOT/'assets/system-world/audio-sources.json')['recordings']}
    for rec in read(WORLD/'manifest.json')['recordings']:
        if rec['id'] not in BEDS:
            continue
        sid = BEDS[rec['id']]
        s = sources[rec['id']]
        recording = decode(verified(WORLD/rec['file'],rec))
        master(sid, join_loop(recording), True, [*sid.split('-'), rec['id']],
               [dict(author=s['author'], page=s['page_url'], license=s['licence'], file=s['title'])])

    for sid, first, second, tags in [('campsite','fire','forest-night',['camp','night','crickets','fire']),
                                     ('riverbank','stream','forest-day',['river','water','birds','spring'])]:
        a, sa = beds[first]
        b, sb = beds[second]
        count = min(len(a),len(b))
        master(sid, join_loop(a[:count]/np.std(a)+.72*b[:count]/np.std(b)), True, tags, sa+sb)

    assert len({item['sha256'] for item in index}) == len({item['id'] for item in index}) == 100
    assert sum(item['loop'] for item in index) == 20
    (OUT/'index.json').write_text(json.dumps(index, indent=2,ensure_ascii=False)+'\n', encoding='utf-8',newline='\n')
    print('Mastered', len(index), 'sounds,', sum(f.stat().st_size for f in OUT.glob('*.wav')), 'bytes')


if __name__ == '__main__':
    produce()

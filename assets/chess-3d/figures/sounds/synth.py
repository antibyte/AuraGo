"""Physically modelled foley for the living chess figures, written with earshot.forge.dsp (every sample computed,
except the CC0 Kenney footstep that the armoured step layers its clank on, as Runenpfad does).

    <earshot python> synth.py <out dir> [round]

Writes <kind>-<n>.wav (48 kHz mono, -3 dBFS peak) for kind in step-armor, step-boots, step-soft, swing, hit-armor,
hit-cloth, fall-armor, fall-cloth.
"""
import os
import sys

import numpy as np
import soundfile as sf

from earshot.forge import dsp

SR = dsp.SR
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
REPO = 'C:/Users/Andi/Documents/repo/AuraGo'
KENNEY_WOOD = REPO + '/internal/gamemaker/asset_packs/aurago-sounds/sounds/step-wood.wav'


def load(path):
    x, sr = sf.read(path, always_2d=False)
    if x.ndim == 2:
        x = x.mean(axis=1)
    if sr != SR:
        from scipy.signal import resample_poly
        x = resample_poly(x, SR, sr)
    return x


def pitch(x, factor):
    """resample to shift pitch and length together (a heavier / lighter walker)"""
    from scipy.signal import resample
    return resample(x, max(8, int(len(x) / factor)))


def finish(x, r, rt=0.22, wet=0.10, lp=11000, hp=45):
    x = dsp.butter(x, 'high', hp, order=2)
    x = dsp.butter(x, 'low', lp, order=2)
    x = dsp.room(x, r, rt60=rt, size=0.35, damp=0.7, wet=wet)
    x = dsp.mic(x, r, low_cut=35, air_db=-2.5, floor_db=-68)
    x = dsp.trim_tail(x, floor_db=-60, keep=0.02)
    return dsp.normalize(dsp.fade(x, 0.0005, 0.03), -3.0)


# -------------------------------------------------------------------------------------------------- building blocks
def wood_floor(r, seconds, f1=None):
    """the boards: a dense mode cloud over a few low panel modes"""
    f1 = f1 or r.uniform(150, 230)
    panel = dsp.modal([f1, f1 * 1.63, f1 * 2.41, f1 * 3.7], [0.035, 0.022, 0.016, 0.01], [1.0, 0.6, 0.4, 0.2], seconds, r)
    grain = dsp.modal_cloud(f1 * 1.2, 4200, 36, 0.018, 0.004, seconds, r, tilt=-3.5)
    return panel + 0.5 * grain


def strike(r, seconds, contact_s, bright, floor):
    exc = dsp.contact(contact_s, r, bright=bright)
    return dsp.excite(floor, exc)


def scuff(r, seconds, lo=900, hi=4200, ms=45, gain=0.25):
    n = dsp.noise(seconds, r, 'pink')
    n = dsp.butter(n, 'band', (lo, hi), order=2)
    env = dsp.env_curve([(0, 0), (0.004, 1), (ms / 1000.0, 0.25), (ms / 1000.0 * 2, 0)], seconds)
    return gain * n * env


def thump(r, seconds, f=85, tau=0.03, gain=1.0):
    t = dsp.t_of(dsp.n_of(seconds))
    f_inst = f * (1 + 0.6 * np.exp(-t / 0.008))
    ph = 2 * np.pi * np.cumsum(f_inst) / SR
    return gain * np.sin(ph) * dsp.env_exp(seconds, tau, attack=0.002)


def plate_clank(r, seconds, base=None, gain=1.0):
    """a steel plate (pauldron, greave) knocked: sparse inharmonic modes 1-8 kHz, short ring"""
    base = base or r.uniform(1300, 2100)
    ratios = np.array([1.0, 1.52, 2.17, 2.93, 3.61, 4.4, 5.3])
    freqs = base * ratios * (1 + r.uniform(-0.03, 0.03, len(ratios)))
    decays = r.uniform(0.012, 0.045, len(ratios)) * (ratios ** -0.5)
    amps = r.uniform(0.35, 1.0, len(ratios)) * ratios ** -0.6
    body = dsp.modal(freqs, decays, amps, seconds, r)
    exc = dsp.contact(r.uniform(0.0004, 0.0012), r, bright=0.9)
    hit = dsp.excite(body, exc)
    grit = dsp.butter(dsp.noise(seconds, r, 'white'), 'band', (1800, 7000)) * dsp.env_exp(seconds, 0.012)
    hit = hit / (np.abs(hit).max() + 1e-9) + 0.5 * grit
    return gain * hit


def mail_jingle(r, seconds, count=14, span=0.07, gain=0.25):
    """chain mail: many tiny ring contacts, 3-9 kHz"""
    out = np.zeros(dsp.n_of(seconds))
    for _ in range(count):
        f = r.uniform(3000, 9000)
        ring = dsp.modal([f, f * 1.37], [r.uniform(0.006, 0.02), 0.006], [1.0, 0.4], 0.05, r)
        dsp.place(out, ring * r.uniform(0.2, 1.0), r.uniform(0.0, span))
    return gain * out


def armour_rattle(r, seconds, hits=3, span=0.08, gain=0.5):
    out = np.zeros(dsp.n_of(seconds))
    t = 0.0
    for i in range(hits):
        dsp.place(out, plate_clank(r, 0.3, gain=1.0 / (1 + 0.5 * i)), t)
        t += r.uniform(0.012, span / max(1, hits - 1))
    out += mail_jingle(r, seconds, count=int(r.integers(8, 18)), span=span + 0.03, gain=0.35)
    return gain * out


def cloth_swish(r, seconds, dur=0.22, lo=450, hi=3200, gain=0.4):
    n = dsp.noise(seconds, r, 'pink')
    n = dsp.butter(n, 'band', (lo, hi), order=2)
    flutter = 1 + 0.35 * dsp.wander(seconds, r, rate=18.0, octaves=2)[:len(n)]
    env = dsp.env_curve([(0, 0), (dur * 0.35, 1), (dur, 0)], seconds)
    return gain * n * env * flutter


# -------------------------------------------------------------------------------------------------- sounds
def footfall(r, heavy=1.0, contact=0.003, bright=0.5, toe_db=-7, toe_ms=None, scuff_gain=0.22, thump_gain=0.8):
    sec = 0.5
    floor = wood_floor(r, sec)
    heel = strike(r, sec, contact, bright, floor)
    heel = heel / (np.abs(heel).max() + 1e-9)
    out = np.zeros(dsp.n_of(sec))
    out += heel
    out += thump(r, sec, f=r.uniform(70, 105) / heavy ** 0.3, tau=0.028 * heavy, gain=thump_gain * heavy)
    out += scuff(r, sec, ms=r.uniform(30, 60), gain=scuff_gain)
    toe_ms = toe_ms or r.uniform(55, 95)
    toe = strike(r, sec, contact * 0.6, bright + 0.15, wood_floor(r, sec))
    toe = toe / (np.abs(toe).max() + 1e-9) * 10 ** (toe_db / 20)
    dsp.place(out, toe, toe_ms / 1000.0)
    return out


def step_boots(r):
    return finish(footfall(r, heavy=1.0, contact=r.uniform(0.0022, 0.0035), bright=r.uniform(0.45, 0.65)), r)


def step_soft(r):
    x = footfall(r, heavy=0.7, contact=r.uniform(0.006, 0.009), bright=0.25, toe_db=-10, scuff_gain=0.12,
                 thump_gain=0.5)
    x = dsp.butter(x, 'low', 2600, order=2)
    sw = cloth_swish(r, 0.5, dur=r.uniform(0.18, 0.28), gain=0.5)
    sec = np.zeros(dsp.n_of(0.55))
    dsp.place(sec, sw, 0.0)
    dsp.place(sec, x * 0.8, 0.06)
    return finish(sec, r, lp=9000)


def step_armor(r, kenney):
    """Runenpfad's knight step: the CC0 wooden footstep, heavier, plus plate armour and mail"""
    base = pitch(kenney, r.uniform(0.86, 0.95))
    sec = 0.6
    out = np.zeros(dsp.n_of(sec))
    dsp.place(out, base / (np.abs(base).max() + 1e-9), 0.0)
    out += thump(r, sec, f=r.uniform(62, 85), tau=0.04, gain=0.7)
    dsp.place(out, armour_rattle(r, 0.4, hits=int(r.integers(2, 4)), span=0.09, gain=0.26), r.uniform(0.008, 0.02))
    return finish(out, r)


def swing(r, k):
    from earshot.forge import sfx
    path = os.path.join(OUT, '_swing_tmp.wav')
    sfx.sfx_render('swish/blade', path, dur=0.42, apex=0.12, seed=int(1000 + k), peak_db=-3)
    x = load(path)
    os.remove(path)
    return dsp.normalize(x, -3.0)


def hit_armor(r):
    sec = 0.9
    out = np.zeros(dsp.n_of(sec))
    for i in range(2):
        dsp.place(out, plate_clank(r, 0.8, base=r.uniform(900, 1500), gain=1.0 - 0.45 * i), i * r.uniform(0.004, 0.012))
    out += thump(r, sec, f=r.uniform(90, 130), tau=0.03, gain=0.7)
    out += mail_jingle(r, sec, count=20, span=0.12, gain=0.25)
    return finish(out, r, rt=0.3, wet=0.14)


def hit_cloth(r):
    sec = 0.5
    out = thump(r, sec, f=r.uniform(95, 140), tau=0.035, gain=1.0)
    out += scuff(r, sec, lo=300, hi=2400, ms=r.uniform(25, 45), gain=0.45)
    out += cloth_swish(r, sec, dur=0.12, gain=0.25)
    return finish(out, r, lp=7000)


def body_fall(r, armour):
    sec = 1.6
    out = np.zeros(dsp.n_of(sec))
    t = 0.0
    parts = [(0.55, 0.004), (1.0, 0.006), (0.7, 0.005)]        # knee, hip/torso, shoulder/head
    for g, contact in parts:
        floor = wood_floor(r, 0.6, f1=r.uniform(120, 170))
        hit = strike(r, 0.6, contact, 0.35, floor)
        hit = hit / (np.abs(hit).max() + 1e-9) * g
        hit += thump(r, 0.6, f=r.uniform(55, 80), tau=0.05, gain=g * 1.1)
        dsp.place(out, hit, t)
        if armour:
            dsp.place(out, armour_rattle(r, 0.5, hits=int(r.integers(3, 5)), span=0.14, gain=0.55 * g), t + 0.004)
        t += r.uniform(0.07, 0.16)
    dsp.place(out, cloth_swish(r, 0.7, dur=0.35, gain=0.3), 0.0)
    return finish(out, r, rt=0.3, wet=0.12)



KENNEY = REPO + '/internal/gamemaker/asset_packs/aurago-sounds/sounds/'


def kenney_step(r, name='step-wood.wav', lo=0.88, hi=1.08):
    x = pitch(load(KENNEY + name), r.uniform(lo, hi))
    x = dsp.peq(x, r.uniform(180, 320), r.uniform(-2, 3), 0.8)
    return x / (np.abs(x).max() + 1e-9)


def step_boots_cc0(r):
    sec = 0.5
    out = np.zeros(dsp.n_of(sec))
    dsp.place(out, kenney_step(r, r.choice(['step-wood.wav', 'step-wood.wav', 'step-stone.wav'])), 0.0)
    out += thump(r, sec, f=r.uniform(75, 100), tau=0.025, gain=0.35)
    return finish(out, r)


def bank(sound, seed, dur=None, apex=None):
    from earshot.forge import sfx
    path = os.path.join(OUT, '_bank_tmp.wav')
    kw = {}
    if dur: kw['dur'] = dur
    if apex: kw['apex'] = apex
    sfx.sfx_render(sound, path, seed=int(seed), peak_db=-3, **kw)
    x = load(path)
    os.remove(path)
    return x / (np.abs(x).max() + 1e-9)


def step_soft_cc0(r, k):
    sec = 0.7
    out = np.zeros(dsp.n_of(sec))
    dsp.place(out, bank('swipe/cloth', 300 + k, dur=0.32, apex=0.1) * 0.55, 0.0)
    st = dsp.butter(kenney_step(r, 'step-wood.wav', 0.8, 0.95), 'low', 2200, order=2)
    dsp.place(out, st * 0.75, r.uniform(0.07, 0.1))
    return finish(out, r, lp=9000)


def hit_cloth_cc0(r, k):
    sec = 0.7
    out = np.zeros(dsp.n_of(sec))
    x = pitch(load(KENNEY + 'impact-flesh.wav'), r.uniform(0.88, 1.06))
    dsp.place(out, x / (np.abs(x).max() + 1e-9), 0.0)
    dsp.place(out, bank('swipe/cloth', 500 + k, dur=0.2, apex=0.05) * 0.25, 0.0)
    return finish(out, r, lp=9000)


def body_fall2(r, k, armour):
    sec = 1.8
    out = np.zeros(dsp.n_of(sec))
    punch = load(KENNEY + 'impact-flesh.wav')
    t = 0.0
    for g in (0.55, 1.0, 0.65):
        x = pitch(punch, r.uniform(0.55, 0.72))
        x = dsp.butter(x, 'low', 3500, order=2)
        dsp.place(out, x / (np.abs(x).max() + 1e-9) * g, t)
        dsp.place(out, thump(r, 0.5, f=r.uniform(55, 75), tau=0.06, gain=0.6 * g), t)
        if armour:
            dsp.place(out, armour_rattle(r, 0.5, hits=int(r.integers(3, 5)), span=0.14, gain=0.45 * g), t + 0.004)
        t += r.uniform(0.08, 0.17)
    dsp.place(out, bank('swipe/velvet', 700 + k, dur=0.5, apex=0.12) * 0.35, 0.0)
    return finish(out, r, rt=0.3, wet=0.12)


KINDS = {
    'step-boots': (4, step_boots),
    'step-soft': (4, step_soft),
    'step-armor': (4, None),
    'swing': (3, None),
    'hit-armor': (2, hit_armor),
    'hit-cloth': (2, hit_cloth),
    'fall-armor': (2, lambda r: body_fall(r, True)),
    'fall-cloth': (2, lambda r: body_fall(r, False)),
    'step-boots-cc0': (4, step_boots_cc0),
    'step-soft-cc0': (4, None),
    'hit-cloth-cc0': (3, None),
    'fall-cloth-cc0': (2, None),
    'fall-armor-cc0': (2, None),
}

if __name__ == '__main__':
    only = sys.argv[2:] or list(KINDS)
    kenney = load(KENNEY_WOOD)
    for kind in only:
        count, fn = KINDS[kind]
        for k in range(1, count + 1):
            r = dsp.rng(hash((kind, k)) & 0xFFFF)
            if kind == 'step-armor':
                x = step_armor(r, kenney)
            elif kind == 'swing':
                x = swing(r, k)
            elif kind == 'step-soft-cc0':
                x = step_soft_cc0(r, k)
            elif kind == 'hit-cloth-cc0':
                x = hit_cloth_cc0(r, k)
            elif kind == 'fall-cloth-cc0':
                x = body_fall2(r, k, False)
            elif kind == 'fall-armor-cc0':
                x = body_fall2(r, k, True)
            else:
                x = fn(r)
            sf.write(os.path.join(OUT, f'{kind}-{k}.wav'), x.astype(np.float32), SR, subtype='PCM_24')
            print(kind, k, round(len(x) / SR, 3), 's', flush=True)

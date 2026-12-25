"""Composes and renders the music of the 8-bit chat theme: four pieces for the sound chip of a 1985 console.

usage: python build_music.py <output directory> [name ...]
       python build_music.py --check
Writes 48 kHz stereo WAV masters (32 bit float). Needs numpy and scipy only; the same arguments always give the same samples.

The chip: two pulse voices (12.5, 25 or 50 percent), one triangle voice with 16 fixed steps (bass, kick, toms) and one
noise voice. Volumes move in 16 steps at 60 frames a second. Every piece is a loop: tails and room wrap around to the start.

The score reads as follows. A bar is "chord | melody"; two chords share a bar half and half ("C D7"). Lengths count
sixteenth notes (16 in a bar of 4/4, 12 in a bar of 3/4), R is a rest and ~ slides in from the note before. A section may
add "counter" bars for the second pulse voice; without them it plays what "second" names:
  stab  short fast arpeggios between the beats     box  a music box of broken chords
  echo  a later, softer copy of the melody          roll slow broken chords in eighth notes
"""
import re
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, resample_poly, sosfiltfilt

SR = 48000
FRAME = 60

# ── Score ──────────────────────────────────────────────────────────────────────
PIECES = {
    'music-1': dict(
        title='Aufbruch', key='G major', bpm=128, steps=16, swing=0.14, bass='walk',
        sections=[
            dict(name='intro', second='box', duty=0.125, drums='..h...h...h...h.', fill='..h...h.s.s.tuuu', bars='''
                G  | D5:2 G5:2 B5:4 R:8
                C  | E5:2 G5:2 C6:4 R:8
                G  | D5:2 G5:2 B5:2 D6:2 R:8
                D7 | A5:4 F#5:4 D5:4 R:4'''),
            dict(name='A', second='stab', duty=0.25, drums='k.h.s.h.k.h.s.h.', fill='k.h.s.h.k.s.ttuu', bars='''
                G     | D5:2 G5:4 F#5:2 G5:2 A5:2 B5:4
                D/F#  | A5:6 F#5:2 D5:4 R:4
                Em    | E5:2 G5:4 F#5:2 G5:2 B5:2 A5:4
                C     | G5:6 E5:2 C5:4 D5:2 E5:2
                Am    | C5:2 E5:4 D5:2 E5:2 G5:2 A5:4
                D7    | A5:4 F#5:2 D5:2 C5:4 F#5:4
                G     | G5:6 D5:2 B4:4 D5:4
                C D7  | E5:4 G5:4 F#5:4 A4:4'''),
            dict(name="A'", second='echo', duty=0.25, drums='k.h.s.h.k.hks.h.', fill='k.h.s.h.s.s.ttuu', bars='''
                G     | D5:2 G5:2 A5:1 G5:1 F#5:2 G5:2 A5:2 B5:4
                D/F#  | A5:4 B5:2 A5:2 F#5:4 D5:4
                Em    | E5:2 G5:2 A5:1 G5:1 F#5:2 G5:2 B5:2 A5:4
                C     | G5:4 E5:4 C5:4 E5:4
                Am    | A5:6 G5:2 E5:4 C5:4
                D7    | D5:2 F#5:2 A5:4 ~C6:6 B5:2
                Am D7 | A5:4 E5:4 F#5:4 A5:4
                G     | G5:8 R:4 D5:4'''),
            dict(name='B', second='roll', duty=0.5, drums='k...h...s...h...', fill='k...h...s.s.s.ss', bars='''
                Em    | B4:6 E5:2 G5:4 F#5:4
                B7    | D#5:6 F#5:2 ~B5:4 A5:4
                Em    | G5:6 F#5:2 E5:4 B4:4
                G7    | D5:4 F5:4 B4:4 D5:4
                C     | E5:6 G5:2 ~C6:4 B5:4
                Cm    | G5:6 D#5:2 C5:4 D#5:4
                G/D   | D5:4 G5:4 B5:6 A5:2
                A7 D7 | A5:4 C#5:4 D5:4 F#5:4'''),
            dict(name="A''", second='counter', duty=0.25, drums='k.h.s.hkk.h.s.h.', fill='k.h.s.hks.sstutu', bars='''
                G      | D5:2 G5:4 F#5:2 G5:2 A5:2 B5:4
                D/F#   | A5:6 F#5:2 ~D6:4 C6:2 A5:2
                Em     | B5:2 G5:4 F#5:2 G5:2 B5:2 A5:4
                C      | G5:6 E5:2 C5:4 G5:4
                Am     | A5:4 C6:4 B5:4 A5:4
                Cm     | G5:6 D#5:2 G5:4 ~C6:4
                G/D D7 | B5:4 G5:4 A5:4 F#5:4
                G      | G5:12 R:4''', counter='''
                B4:8 D5:8
                A4:8 F#5:8
                G4:4 B4:4 E5:8
                E5:8 G4:4 C5:4
                C5:8 E5:8
                D#5:8 C5:8
                D5:8 C5:8
                B4:4 D5:4 B4:4 D5:4'''),
            dict(name='C', second='box', duty=0.5, drums='k...h.h.k...h.h.', fill='k...s...ttttuuuu', bars='''
                C    | E5:8 G5:8
                D    | F#5:8 A5:8
                Bm   | D5:8 F#5:8
                Em   | G5:6 F#5:2 E5:8
                Am   | C5:4 E5:4 A5:8
                Cm   | D#5:4 G5:4 C6:8
                D7   | A5:8 F#5:8
                D7   | D5:4 R:4 A4:4 B4:2 C5:2'''),
        ]),
    'music-2': dict(
        title='Dorf am See', key='F major', bpm=100, steps=12, swing=0.0, bass='waltz',
        sections=[
            dict(name='intro', second='box', duty=0.125, drums='', fill='', bars='''
                F    | R:4 C5:4 A5:4
                C7   | G5:12
                F    | R:4 C5:4 F5:4
                C7   | E5:8 R:4'''),
            dict(name='A', second='stab', duty=0.25, drums='k...h...h...', fill='k...h...h.h.', bars='''
                F    | A4:4 C5:4 F5:4
                C/E  | E5:8 D5:2 C5:2
                Dm   | D5:4 F5:4 A5:4
                Bb   | G5:2 F5:6 D5:4
                Gm   | A#4:4 D5:4 G5:4
                C7   | E5:6 F5:2 G5:4
                F    | A5:8 C5:4
                C7   | G5:8 R:4'''),
            dict(name="A'", second='echo', duty=0.25, drums='k...h...h...', fill='k...h...s.tu', bars='''
                F    | A4:4 C5:4 F5:4
                A7   | E5:8 F5:2 G5:2
                Dm   | F5:4 A5:4 ~D6:4
                Bb   | C6:2 A#5:6 F5:4
                Gm   | G5:4 A#5:4 A5:2 G5:2
                C7   | E5:4 G5:4 A#5:4
                F    | A5:4 F5:8
                F    | F5:8 R:4'''),
            dict(name='B', second='roll', duty=0.5, drums='....h...h...', fill='....h...s.s.', bars='''
                Dm   | A5:8 G5:2 F5:2
                A7   | E5:8 C#5:4
                Dm   | D5:4 E5:4 F5:4
                D7   | F#5:8 A5:4
                Gm   | ~A#5:8 A5:2 G5:2
                C7   | E5:8 C5:4
                F    | C5:4 F5:4 A5:4
                Bb   | D5:8 F5:4
                Gm   | G5:8 A#4:4
                A7   | A4:4 C#5:4 E5:4
                Dm   | F5:8 D5:4
                C7   | E5:4 G5:4 R:4'''),
            dict(name="A''", second='counter', duty=0.25, drums='k...h...h.h.', fill='k...s...ttuu', bars='''
                F    | A4:4 C5:4 F5:4
                C/E  | E5:8 D5:2 C5:2
                Dm   | D5:4 F5:4 A5:4
                Bb   | G5:2 F5:6 ~A#5:4
                Bbm  | C#5:4 F5:4 A#5:4
                F/C  | A5:8 F5:4
                C7   | G5:4 A#5:4 E5:4
                F    | F5:12''', counter='''
                F4:12
                G4:4 C5:4 G4:4
                F4:4 A4:4 D5:4
                D5:4 A#4:4 D5:4
                F4:4 A#4:4 C#5:4
                C5:12
                E5:4 D5:4 C5:4
                A4:4 C5:4 A4:4'''),
            dict(name='C', second='box', duty=0.5, drums='k.......h...', fill='k...h...h...', bars='''
                Bb   | D5:8 F5:4
                Bbm  | C#5:8 F5:4
                F    | C5:8 A4:4
                D7   | D5:4 F#5:4 A5:4
                Gm   | A#5:8 G5:4
                C7   | E5:8 A#4:4
                F    | A4:4 C5:4 F5:4
                C7   | G5:8 R:4'''),
        ]),
    'music-3': dict(
        title='Nachtwache', key='D dorian / D minor', bpm=80, steps=16, swing=0.0, bass='lull',
        sections=[
            dict(name='intro', second='box', duty=0.125, drums='', fill='', bars='''
                Dm   | R:16
                G    | R:16
                Dm   | R:8 A4:8
                A7   | C#5:8 E5:4 R:4'''),
            dict(name='A', second='box', duty=0.25, drums='........h.......', fill='........h...h...', bars='''
                Dm   | A4:8 D5:4 E5:4
                G    | D5:12 B4:4
                Dm   | F5:8 E5:4 D5:4
                Am   | E5:12 R:4
                F    | F5:8 A5:4 G5:4
                C    | G5:8 E5:4 C5:4
                Bb   | D5:8 F5:4 D5:4
                A7   | C#5:12 R:4'''),
            dict(name="A'", second='echo', duty=0.25, drums='........h.......', fill='........h...h.h.', bars='''
                Dm   | A4:8 D5:4 E5:4
                G    | ~G5:8 E5:4 D5:4
                Dm   | F5:8 A5:4 D5:4
                C    | E5:12 G5:4
                Bb   | F5:8 D5:4 A#4:4
                Gm   | D5:8 G5:4 F5:4
                A7   | E5:8 C#5:4 E5:4
                Dm   | D5:12 R:4'''),
            dict(name='B', second='counter', duty=0.5, drums='....h.......h...', fill='....h.......h.h.', bars='''
                F    | C5:4 F5:4 A5:8
                C    | G5:12 E5:4
                Gm   | A#5:8 A5:4 G5:4
                Dm   | A5:12 F5:4
                Bb   | D5:4 F5:4 A#5:8
                F    | A5:8 F5:4 C5:4
                Gm   | D5:8 G5:4 A#5:4
                A7   | A5:8 E5:4 C#5:4''', counter='''
                A4:16
                E4:8 G4:8
                D5:12 C5:4
                F5:8 D5:8
                A#4:8 D5:8
                C5:16
                A#4:16
                C#5:8 G4:8'''),
            dict(name="A''", second='roll', duty=0.25, drums='....h...h...h...', fill='....h...h...h.h.', bars='''
                Dm   | A4:8 D5:4 E5:4
                G    | D5:8 G5:4 B4:4
                Dm   | F5:8 E5:4 D5:4
                Am   | C5:4 E5:4 A5:8
                Bb   | F5:8 D5:4 F5:4
                C    | E5:8 G5:4 E5:4
                A7   | C#5:8 E5:4 G5:4
                Dm   | D5:16'''),
            dict(name='C', second='box', duty=0.125, drums='', fill='', bars='''
                Gm   | A#4:8 D5:8
                Dm   | A4:8 F5:8
                Bb   | F5:8 D5:8
                A7   | E5:8 C#5:4 R:4'''),
        ]),
    'music-4': dict(
        title='Drachenflug', key='E minor, turning to E major', bpm=144, steps=16, swing=0.0, bass='drive',
        sections=[
            dict(name='intro', second='box', duty=0.25, drums='k.h.s.h.k.h.s.h.', fill='k.h.s.h.sssstttt', bars='''
                Em   | B4:2 E5:2 R:12
                C    | C5:2 E5:2 R:12
                D    | D5:2 F#5:2 R:12
                B7   | D#5:4 F#5:4 B5:4 R:4'''),
            dict(name='A', second='stab', duty=0.25, drums='k.h.s.h.kkh.s.h.', fill='k.h.s.h.k.s.ttuu', bars='''
                Em   | E5:6 B4:2 E5:2 F#5:2 G5:4
                C    | G5:6 E5:2 C5:8
                D    | F#5:6 D5:2 F#5:2 G5:2 A5:4
                Em   | B5:12 R:4
                Am   | C6:6 B5:2 A5:4 E5:4
                Em   | G5:6 F#5:2 E5:4 B4:4
                C    | E5:4 G5:4 C5:4 E5:4
                B7   | F#5:8 D#5:4 B4:4'''),
            dict(name="A'", second='echo', duty=0.25, drums='k.h.s.h.kkh.s.hh', fill='k.h.s.h.s.s.ttuu', bars='''
                Em   | E5:6 B4:2 E5:2 F#5:2 G5:4
                C    | G5:4 A5:2 G5:2 E5:8
                D    | F#5:6 D5:2 ~A5:4 F#5:4
                G    | B5:8 G5:4 D5:4
                Am   | E5:4 A5:4 C6:8
                Em   | B5:8 G5:4 E5:4
                B7   | D#5:4 F#5:4 A5:4 B5:4
                Em   | E5:12 R:4'''),
            dict(name='B', second='roll', duty=0.5, drums='k...s...k.k.s...', fill='k...s...s.s.ssss', bars='''
                G    | D5:8 G5:4 B5:4
                D    | A5:12 F#5:4
                C    | G5:8 E5:4 G5:4
                G    | D5:12 R:4
                Am   | C5:4 E5:4 A5:8
                D7   | F#5:8 A5:4 C6:4
                G    | B5:8 G5:4 B5:4
                B7   | B5:4 A5:4 F#5:4 D#5:4'''),
            dict(name="A''", second='counter', duty=0.25, drums='k.hks.h.kkh.s.h.', fill='k.h.s.hks.ssttuu', bars='''
                Em   | E5:6 B4:2 E5:2 F#5:2 G5:4
                C    | G5:6 E5:2 C5:8
                D    | F#5:6 D5:2 F#5:2 G5:2 A5:4
                Em   | B5:8 G5:4 B5:4
                Am   | C6:6 B5:2 A5:4 E5:4
                C    | G5:8 E5:4 C5:4
                B7   | D#5:4 F#5:4 B5:4 A5:4
                B7   | B5:12 R:4''', counter='''
                G4:8 B4:8
                E4:8 G4:8
                A4:8 D5:8
                G4:4 B4:4 E5:8
                A4:8 C5:8
                C5:8 G4:8
                B4:8 D#5:8
                F#4:4 A4:4 B4:4 D#5:4'''),
            dict(name='C', second='stab', duty=0.5, drums='k.h.s.h.k.hks.o.', fill='k.h.s.s.ttttuuuu', bars='''
                E    | E5:4 G#5:4 B5:8
                A    | C#6:8 A5:4 E5:4
                B    | B5:6 A5:2 F#5:4 D#5:4
                E    | G#5:12 E5:4
                C    | G5:4 C6:4 G5:8
                D    | A5:4 D6:4 A5:8
                E    | B5:8 G#5:4 B5:4
                B7   | F#5:4 A5:4 B4:4 D#5:4'''),
            dict(name='turn', second='roll', duty=0.125, drums='k...h...k...h...', fill='k...h...h.h.ttuu', bars='''
                Em   | B4:8 E5:8
                C    | G5:12 E5:4
                D    | A5:8 F#5:8
                Em   | E5:8 B4:4 R:4
                Am   | C5:8 E5:8
                C    | G5:8 E5:8
                B7   | F#5:8 D#5:8
                B7   | B4:4 R:4 D#5:4 F#5:4'''),
        ]),
}

# ── Reading the score ──────────────────────────────────────────────────────────
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
FLATS = {'Db': 'C#', 'Eb': 'D#', 'Gb': 'F#', 'Ab': 'G#', 'Bb': 'A#'}
QUALITY = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10)}


def midi(name):
    """'A4' -> 69."""
    return NAMES.index(name[:-1]) + 12 * (int(name[-1]) + 1)


def chord(symbol):
    """'D/F#' -> (tones as pitch classes from the root, bass pitch class)."""
    name, _, low = symbol.partition('/')
    root, quality = re.match(r'([A-G][#b]?)(.*)', name).groups()
    pc = lambda n: NAMES.index(FLATS.get(n, n))
    return [(pc(root) + i) % 12 for i in QUALITY[quality]], pc(low or root)


def notes(text):
    """'~G5:4 R:2' -> [(midi or None, steps, slide)]."""
    out = []
    for word in text.split():
        name, length = word.split(':')
        out.append((None if name == 'R' else midi(name.lstrip('~')), int(length), name.startswith('~')))
    return out


def read(piece):
    """Flattens the sections into a list of bars."""
    bars = []
    for part in piece['sections']:
        lines = [line.split('|') for line in part['bars'].split('\n') if line.strip()]
        counter = [line for line in part.get('counter', '').split('\n') if line.strip()]
        assert not counter or len(counter) == len(lines), f"{piece['title']} {part['name']}: counter bars"
        for i, (symbols, tune) in enumerate(lines):
            last = i == len(lines) - 1 or i % 8 == 7
            bars.append(dict(section=part['name'], index=i, chords=[chord(s) for s in symbols.split()], symbols=symbols.split(),
                             lead=notes(tune), counter=notes(counter[i]) if counter else None, second=part['second'],
                             duty=part['duty'], drums=part['fill'] if last else part['drums']))
    return bars


def chord_at(bar, step, steps):
    return bar['chords'][step * len(bar['chords']) // steps]


# ── Checker ────────────────────────────────────────────────────────────────────
def sounding(line, step):
    """The note of a line that sounds at a step: (position in the line, midi)."""
    at = 0
    for i, (pitch, length, _) in enumerate(line):
        if at <= step < at + length:
            return i, pitch
        at += length
    return None, None


def check(name):
    piece, problems = PIECES[name], []
    bars, steps = read(piece), piece['steps']
    strong = (0, 8) if steps == 16 else (0,)
    for voice, lowest, highest in (('lead', 'C4', 'D6'), ('counter', 'C4', 'A5')):
        flat = [n for b in bars if b[voice] for n in b[voice]]
        for n, bar in enumerate(bars):
            line = bar[voice]
            if not line:
                continue
            where = f"{name} bar {n + 1} ({bar['section']}) {voice}"
            if sum(length for _, length, _ in line) != steps:
                problems.append(f'{where}: {sum(l for _, l, _ in line)} of {steps} steps')
            for pitch, _, _ in line:
                if pitch is not None and not midi(lowest) <= pitch <= midi(highest):
                    problems.append(f'{where}: out of range {NAMES[pitch % 12]}{pitch // 12 - 1}')
            for step in strong:
                i, pitch = sounding(line, step)
                if pitch is None:
                    continue
                tones = chord_at(bar, step, steps)[0]
                if pitch % 12 in tones:
                    continue
                # allowed only as a suspension or appoggiatura that moves by step into the chord
                position = next(k for k, x in enumerate(flat) if x is line[i])
                after = flat[position + 1][0] if position + 1 < len(flat) else None
                if after is None or not 0 < abs(after - pitch) <= 2 or after % 12 not in tones:
                    problems.append(f"{where}: {NAMES[pitch % 12]} against {'/'.join(bar['symbols'])} at step {step}")
        for n, bar in enumerate(bars):
            if voice == 'counter' and bar['counter']:
                for step in strong:
                    a, b = sounding(bar['lead'], step)[1], sounding(bar['counter'], step)[1]
                    if a is not None and b is not None and abs(a - b) % 12 in (1, 2, 6, 10, 11):
                        problems.append(f"{name} bar {n + 1}: {NAMES[a % 12]} against {NAMES[b % 12]} in the second voice")
    for bar in bars:
        if bar['drums'] and len(bar['drums']) != steps:
            problems.append(f"{name} {bar['section']}: drum pattern {bar['drums']!r} has not {steps} steps")
    blocks = {}
    for i in range(0, len(bars) - 7, 4):
        key = repr([(b['symbols'], b['lead'], b['counter'], b['second'], b['drums']) for b in bars[i:i + 8]])
        if key in blocks and i - blocks[key] >= 8:
            problems.append(f'{name}: bars {blocks[key] + 1} and {i + 1} start two identical blocks of eight')
        blocks.setdefault(key, i)
    # No hole in the sound that lasts longer than a beat.
    events, total = arrange(piece)
    covered = np.zeros(int(total * FRAME) + 1, bool)
    for channel in events.values():
        for e in channel:
            covered[int(e['at'] * FRAME):int((e['at'] + e['length']) * FRAME) + 1] = True
    hole = longest = 0
    for value in covered[:-1]:
        hole = 0 if value else hole + 1
        longest = max(longest, hole)
    if longest / FRAME > 60 / piece['bpm']:
        problems.append(f'{name}: silent hole of {longest / FRAME:.2f} s')
    return problems


# ── Arranging: the score becomes events of four channels ───────────────────────
def arrange(piece):
    bars, steps = read(piece), piece['steps']
    step_s = 15 / piece['bpm']
    total = len(bars) * steps * step_s
    events = {'p1': [], 'p2': [], 'tri': [], 'noise': []}

    def when(bar, step):
        swing = piece['swing'] if step % 2 == 1 else 0.0
        return (bar * steps + step + swing) * step_s

    def add(channel, at, length, **kw):
        events[channel].append(dict(at=at, length=length, **kw))

    previous = None
    for n, bar in enumerate(bars):
        step = 0
        for pitch, length, slide in bar['lead']:
            if pitch is not None:
                add('p1', when(n, step), length * step_s * (0.94 if length > 2 else 0.85), pitch=pitch, duty=bar['duty'],
                    volume=13 if bar['section'] != 'intro' else 11, shape='lead', slide=previous if slide else None)
                previous = pitch
            step += length

        # second pulse voice
        mode = bar['second']
        if mode == 'counter':
            step = 0
            for pitch, length, _ in bar['counter']:
                if pitch is not None:
                    add('p2', when(n, step), length * step_s * 0.92, pitch=pitch, duty=0.5, volume=9, shape='pad')
                step += length
        elif mode == 'echo':
            delay, step = 3, 0
            for pitch, length, _ in bar['lead']:
                if pitch is not None:
                    add('p2', when(n, step) + delay * step_s, length * step_s * 0.8, pitch=pitch, duty=0.25, volume=6, shape='pluck', echo=True)
                step += length
        elif mode == 'stab':
            for s in ((2, 6, 10, 14) if steps == 16 else (4, 8)):
                tones = chord_at(bar, s, steps)[0]
                voicing = sorted(55 + (t - 55) % 12 for t in tones[:3])
                add('p2', when(n, s), step_s * (1.5 if steps == 16 else 2.2), arp=voicing, pitch=voicing[0], duty=0.25, volume=8, shape='stab')
        else:
            every = 2
            order = (0, 1, 2, 3, 2, 1, 2, 1) if mode == 'box' else (0, 2, 1, 2, 3, 2, 1, 2)
            for k, s in enumerate(range(0, steps, every)):
                tones = chord_at(bar, s, steps)[0]
                base = 67 if mode == 'box' else 55
                voicing = sorted(base + (t - base) % 12 for t in tones[:3])
                voicing.append(voicing[0] + 12)
                add('p2', when(n, s), step_s * every * (1.6 if mode == 'box' else 0.9), pitch=voicing[order[k % 8]],
                    duty=0.125 if mode == 'box' else 0.25, volume=7 if mode == 'box' else 8, shape='box')

        # bass
        nxt = bars[(n + 1) % len(bars)]['chords'][0][1]
        low = lambda pc, floor=36: floor + (pc - floor) % 12
        line = []                                           # (step, steps, pitch)
        for c, (tones, bass) in enumerate(bar['chords']):
            span = steps // len(bar['chords'])
            start, root = c * span, low(bass)
            third, fifth = low(tones[1]), low(tones[2])
            if piece['bass'] == 'walk':
                if span == 16:
                    approach = low(nxt) - 1 if low(nxt) > root else low(nxt) + 1
                    line += [(0, 4, root), (4, 4, third), (8, 4, fifth), (12, 2, root + 12), (14, 2, approach)]
                else:
                    line += [(start, 4, root), (start + 4, 4, fifth)]
            elif piece['bass'] == 'waltz':
                approach = low(nxt) - 1 if low(nxt) >= root else low(nxt) + 2
                line += [(0, 6, root), (8, 2, fifth), (10, 2, approach if n % 2 else third)]
            elif piece['bass'] == 'lull':
                line += [(start, span // 2 - 1, root), (start + span // 2, span // 2 - 1, fifth)]
            else:
                line += [(start + s, 2, root + (12 if s % 4 == 2 else 0)) for s in range(0, span - 2, 2)]
                line += [(start + span - 2, 2, fifth if c + 1 < len(bar['chords']) else low(nxt) - 1)]
        drums = bar['drums']
        for s, length, pitch in line:
            # kick and toms borrow the triangle: the bass steps back for them
            taken = [i for i in range(s, s + length) if i < len(drums) and drums[i] in 'ktu']
            first, last = s, s + length
            if taken and taken[0] == s:
                first = s + 1
            later = [i for i in taken if i > first]
            if later:
                last = later[0]
            if last > first:
                hold = 0.72 if piece['bass'] == 'drive' else 0.9
                add('tri', when(n, first), (last - first) * step_s * hold, pitch=pitch, shape='bass')
        for s, hit in enumerate(drums):
            at = when(n, s)
            if hit == 'k':
                add('tri', at, 0.085, pitch=50, shape='kick')
                add('noise', at, 0.04, rate=28000 / 6, volume=8)
            elif hit == 's':
                add('noise', at, 0.14, rate=12000, volume=11)
            elif hit == 'h':
                add('noise', at, 0.035, rate=110000, volume=5 if s % 4 else 7)
            elif hit == 'o':
                add('noise', at, 0.2, rate=80000, volume=7)
            elif hit in 'tu':
                add('tri', at, 0.11, pitch=55 if hit == 't' else 48, shape='tom')
    return events, total


# ── The chip ───────────────────────────────────────────────────────────────────
TABLE = 4096
HARMONICS = sorted({int(round(1.18 ** k)) for k in range(34)})
_tables = {}


def table(wave, harmonics):
    """One cycle of a wave built from its own partials only, so that nothing folds back (no aliasing)."""
    key = (wave, harmonics)
    if key not in _tables:
        phase = (np.arange(TABLE * 4) + 0.5) / (TABLE * 4)
        if wave == 'tri':                                   # the 4-bit staircase of the console: 32 steps of 16 levels
            k = (phase * 32).astype(int)
            raw = np.where(k < 16, 15 - k, k - 16) / 7.5 - 1
        else:
            raw = (phase < wave).astype(float)
        spectrum = np.fft.rfft(raw)[:harmonics + 1]
        spectrum[0] = 0
        full = np.zeros(TABLE // 2 + 1, complex)
        full[:len(spectrum)] = spectrum / 4
        _tables[key] = np.fft.irfft(full, TABLE)
    return _tables[key]


def voice(events, total, kind):
    """Renders one pulse or triangle channel. It is monophonic: a new note takes over from the one before."""
    n = int(round(total * SR))
    out = np.zeros(n)
    frame = SR // FRAME
    events = sorted(events, key=lambda e: e['at'])
    for i, e in enumerate(events):
        start = int(round(e['at'] * SR))
        length = int(round(e['length'] * SR))
        if i + 1 < len(events):
            length = min(length, int(round(events[i + 1]['at'] * SR)) - start)
        if length <= 0:
            continue
        frames = max(1, int(np.ceil(length / frame)))
        f = np.arange(frames)
        pitch = np.full(frames, float(e['pitch']))
        shape = e['shape']
        volume = e.get('volume', 15)
        level = np.full(frames, float(volume))
        duty = e.get('duty', 'tri')
        duties = [duty] * frames
        if 'arp' in e:
            pitch = np.array([e['arp'][(k // 2) % len(e['arp'])] for k in f], float)
        if shape == 'lead':
            level = np.clip(volume - np.minimum(f // 3, 3) - np.maximum(f - 40, 0) // 24, volume - 6, volume)
            pitch += 0.17 * np.sin(2 * np.pi * 5.6 * (f - 18) / FRAME) * (f > 18)     # delayed vibrato
            if e.get('slide') is not None:
                k = min(5, frames)
                pitch[:k] += (e['slide'] - e['pitch']) * (1 - np.arange(1, k + 1) / k) * 0.6
            if duty == 0.25:
                duties[:2] = [0.125] * len(duties[:2])
        elif shape == 'pad':
            level = np.minimum(volume, 5 + f) - np.maximum(f - 30, 0) // 30
        elif shape == 'box':
            level = np.maximum(volume - f // 3, 1)
        elif shape in ('pluck', 'stab'):
            level = np.maximum(volume - f // 4, 2)
        elif shape in ('kick', 'tom'):
            pitch -= f * (5.0 if shape == 'kick' else 2.0)
            level[:] = 15
        if kind == 'pulse' and frames > 2:                  # release in the last frames
            level[-2:] = np.minimum(level[-2:], [volume * 0.55, volume * 0.25])
        freq = 440 * 2 ** ((pitch - 69) / 12)
        per = np.repeat(freq, frame)[:length]
        phase = (np.cumsum(per) - per) / SR % 1.0
        y = np.zeros(length)
        for k in range(frames):
            a, b = k * frame, min(length, (k + 1) * frame)
            if a >= b:
                break
            h = max(x for x in HARMONICS if x <= max(1, 17000 / freq[k]))
            cycle = table('tri' if kind == 'tri' else duties[k], h)
            at = phase[a:b] * TABLE
            j = at.astype(int)
            y[a:b] = cycle[j % TABLE] + (cycle[(j + 1) % TABLE] - cycle[j % TABLE]) * (at - j)
        # the triangle has no volume control; the pulses move in 16 steps, each change rounded over 2 ms
        gain = np.repeat((np.ones(frames) if kind == 'tri' else np.maximum(level, 0) / 15), frame)[:length]
        k = SR // 500
        gain = np.convolve(np.concatenate([np.zeros(k - 1), gain]), np.ones(k) / k, 'valid')
        tail = min(k, length)
        gain[-tail:] *= np.linspace(1, 0, tail)
        y *= gain
        if 'echo' in e:
            y = y * e['mask'][:length] if 'mask' in e else y
        np.add.at(out, (start + np.arange(length)) % n, y)
    return out


def noise(events, total):
    """The noise channel: a 15 bit shift register, clocked at the rate of each hit, computed at four times the rate."""
    register, bits = 1, np.empty(32767)
    for i in range(len(bits)):
        bits[i] = 1.0 if register & 1 else -1.0
        register = (register >> 1) | (((register ^ (register >> 1)) & 1) << 14)
    n = int(round(total * SR))
    out = np.zeros(n)
    offset = 0
    for e in events:
        length = int(e['length'] * SR)
        fine = bits[(offset + (np.arange(length * 4) * e['rate'] / (SR * 4)).astype(int)) % len(bits)]
        offset += 977
        y = resample_poly(fine, 1, 4)[:length]
        steps = np.maximum(np.round(e['volume'] * np.exp(-np.arange(length) // (SR // FRAME) * 3.2 / max(1, e['length'] * FRAME))), 0)
        gain = np.convolve(np.concatenate([np.zeros(47), steps / 15]), np.ones(48) / 48, 'valid')
        gain[-96:] *= np.linspace(1, 0, 96)
        np.add.at(out, (int(round(e['at'] * SR)) + np.arange(length)) % n, y * gain)
    return out


def echo_mask(events, lead):
    """The echo gives way where its late note would rub against the melody of the moment (seconds, sevenths, tritone)."""
    for e in events:
        if not e.get('echo'):
            continue
        length = int(round(e['length'] * SR))
        mask = np.ones(length)
        for other in lead:
            if abs(e['pitch'] - other['pitch']) % 12 in (1, 2, 6, 10, 11):
                a = int(round((other['at'] - e['at']) * SR))
                b = a + int(round(other['length'] * SR))
                if b > 0 and a < length:
                    mask[max(0, a):b] = 0
        k = SR // 250
        e['mask'] = np.convolve(mask, np.ones(k) / k, 'same')


def ring_filter(x, sos):
    """Filters a loop as a loop."""
    pad = SR // 2
    y = sosfiltfilt(sos, np.concatenate([x[-pad:], x, x[:pad]]), axis=0)
    return y[pad:-pad]


def render(name):
    events, total = arrange(PIECES[name])
    echo_mask(events['p2'], events['p1'])
    channels = [(voice(events['p1'], total, 'pulse'), -0.24, 0.44), (voice(events['p2'], total, 'pulse'), 0.34, 0.30),
                (voice(events['tri'], total, 'tri'), 0.0, 0.29), (noise(events['noise'], total), 0.05, 0.25)]
    n = len(channels[0][0])
    mix = np.zeros((n, 2))
    for x, pan, gain in channels:
        angle = (pan + 1) * np.pi / 4
        mix += np.stack([x * np.cos(angle), x * np.sin(angle)], 1) * gain * 2 ** 0.5
    # A small room around the headphones: 0.7 s of quiet diffuse tail, wrapped around the loop.
    rng = np.random.default_rng(5)
    m = int(0.7 * SR)
    tail = rng.standard_normal((m, 2)) * 10 ** (-3 * np.arange(m) / m)[:, None]
    tail[:int(0.012 * SR)] = 0
    tail = sosfiltfilt(butter(1, [300, 3500], 'band', fs=SR, output='sos'), tail, axis=0)
    tail /= np.sqrt((tail ** 2).sum(0))
    wet = np.fft.irfft(np.fft.rfft(mix, axis=0) * np.fft.rfft(tail, n, axis=0), n, axis=0)
    mix = mix + wet * 0.11
    mix = ring_filter(mix, butter(2, 34, 'high', fs=SR, output='sos'))
    mix = ring_filter(mix, butter(3, 9500, 'low', fs=SR, output='sos'))
    return mix * 0.7


def main():
    problems = [p for name in PIECES for p in check(name)]
    for name, piece in PIECES.items():
        bars = read(piece)
        print(f"{name}  {piece['title']:12} {piece['key']:28} {piece['bpm']:3} BPM  {len(bars)} bars  {arrange(piece)[1]:6.2f} s")
    for p in problems:
        print('CHECK', p)
    print(f'{len(problems)} problems')
    if problems:
        sys.exit(1)
    if sys.argv[1] == '--check':
        return
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[2:] or PIECES:
        y = render(name)
        wavfile.write(out / f'{name}.wav', SR, y.astype(np.float32))
        print(f'{name}  peak {np.abs(y).max():.3f}  rms {20 * np.log10(np.sqrt((y ** 2).mean()) + 1e-9):.1f} dB', flush=True)


if __name__ == '__main__':
    main()

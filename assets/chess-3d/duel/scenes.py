"""The direction of the six capture duels: slow motion, freezes, effects, sounds and camera.

Times are on the duel clock of the authored animation (duel_<kind>.py). Positions are [f, u, s] in metres from the
victim's square: f along attacker -> victim, u up, s to the attacker's right. Camera heights are written for a pawn
(marked "scale") and grow with the victim.
"""


def cam(*keys):
    return [dict(t=t, pos=list(p), look=list(l), fov=f, scale=True) for t, p, l, f in keys]


def snd(t, kind, gain=1.0, armor=None, voice=False, who=None, rate=None):
    e = dict(t=t, type='sound', kind='duel-' + kind, gain=gain)
    if armor:
        e['armor'] = 'duel-' + armor
    if voice:
        e['voice'] = True
    if who:
        e['who'] = who
    if rate:
        e['rate'] = rate
    return e


def fx(t, kind, **k):
    return dict(t=t, type=kind, **k)


def shake(t, amp, dur):
    return dict(t=t, type='shake', amp=amp, dur=dur)


FLESH = '#ffb98a'


def pawn():
    HIT, DEEP, TWIST, KICK, OUT = .98, 1.06, 1.62, 2.20, 2.30
    return dict(
        weapon='spear', grip='both', step_in=4.30,
        time=[[0, 1.2], [.78, 1.2], [.92, .5], [1.0, .22], [1.12, .3], [1.32, .9], [1.56, 1.1], [1.66, .7], [1.8, 1.15], [2.10, 1.1], [2.19, .4], [2.36, .5], [2.6, 1.1], [3.3, 1.35]],
        stops=[dict(t=HIT + .02, dur=.07), dict(t=KICK + .01, dur=.06)],
        camera=cam(
            (0, (-.105, .056, .165), (-.030, .036, 0), 33),
            (.80, (-.060, .042, .150), (-.026, .037, 0), 32),
            (1.06, (.010, .043, .138), (-.022, .038, 0), 32),
            (1.70, (.046, .049, .116), (-.010, .040, 0), 30),
            (2.16, (.018, .042, .132), (-.004, .037, 0), 31),
            (2.60, (-.028, .036, .150), (.010, .031, 0), 32),
            (3.40, (-.046, .042, .142), (.026, .020, 0), 31),
            (4.60, (-.040, .052, .138), (.030, .014, 0), 31)),
        events=[
            fx(.0, 'dim', to=.66, dur=.6),
            snd(.50, 'yell', .8),
            snd(.80, 'whoosh', .75),
            snd(HIT, 'stab', 1, 'stab-armor'),
            shake(HIT, .0030, .30),
            fx(HIT, 'blood', bone='Spine', dir=[-.75, .35, .2], amount=.8, speed=.17, spread=.5),
            fx(HIT, 'sparks', bone='Spine', dir=[-.8, .5, .3], amount=.9),
            fx(DEEP, 'blood', bone='Spine', dir=[.95, .22, 0], amount=1.2, speed=.24, spread=.32),
            fx(DEEP, 'gush', bone='Spine', dir=[.9, .1, .1], dur=.7, rate=.8, speed=.12),
            snd(DEEP, 'cry', 1, voice=True, who='victim'),
            snd(1.42, 'choke', .6, voice=True, who='victim'),
            fx(1.10, 'grip', who='victim', hands='both'),
            snd(TWIST - .02, 'pull', .7),
            fx(TWIST + .04, 'blood', bone='Spine', dir=[-.6, .1, .4], amount=.8, speed=.13, spread=.6),
            fx(1.75, 'pool', bone='Hips', radius=.011, dur=1.2),
            snd(KICK, 'kick', 1),
            shake(KICK, .0032, .28),
            fx(KICK, 'grip', who='victim', hands='none'),
            snd(KICK + .02, 'groan', .9, voice=True, who='victim'),
            snd(OUT - .06, 'pull', .8),
            snd(OUT, 'spurt', .7),
            fx(OUT, 'blood', bone='Spine', dir=[-.85, .30, 0], amount=1.3, speed=.22, spread=.4),
            fx(OUT + .02, 'gush', bone='Spine', dir=[-.75, .35, 0], dur=.9, rate=.9, speed=.12),
            fx(2.85, 'grip', who='attacker', hands='right'),
            snd(3.00, 'slam', .4),
            fx(3.02, 'dust', f=.034, s=0, radius=.016, amount=.6),
            fx(3.10, 'pool', bone='Hips', radius=.020, dur=1.4),
            snd(3.12, 'ash', .8),
            fx(3.46, 'dissolve', dur=1.25),
            snd(3.94, 'slam', .6, 'slam-armor'),
            fx(3.94, 'dust', f=.036, s=0, radius=.026, amount=1),
        ])


def knight():
    HIT, HIT2, KNEES, PRONE = .98, 1.74, 2.28, 3.02
    return dict(
        weapon='longsword', grip='right', step_in=3.75,
        time=[[0, .75], [.25, .95], [.42, 1.0], [.62, .55], [.84, .55], [.93, .8], [.99, .22], [1.10, .3], [1.24, 1.0], [1.60, 1.1], [1.69, .6], [1.75, .2], [1.86, .3], [2.05, .95], [2.8, 1.3]],
        stops=[dict(t=1.00, dur=.08), dict(t=HIT2, dur=.10)],
        camera=cam(
            (0, (-.040, .030, .190), (-.072, .040, 0), 38),
            (.62, (.000, .024, .172), (-.050, .058, 0), 39),
            (.98, (.024, .036, .150), (-.028, .048, 0), 36),
            (1.45, (.004, .046, .146), (-.020, .041, 0), 34),
            (1.76, (.002, .046, .142), (-.016, .041, 0), 34),
            (2.30, (.040, .038, .146), (-.002, .032, 0), 34),
            (3.02, (.096, .036, .112), (.012, .024, 0), 34),
            (4.10, (.104, .048, .104), (.016, .018, 0), 34)),
        events=[
            fx(0, 'dim', to=.66, dur=.6),
            fx(.40, 'grip', who='attacker', hands='both'),
            fx(.34, 'dust', f=-.105, s=0, radius=.018, amount=.7),
            snd(.16, 'yell', .9),
            snd(.84, 'whoosh', .9),
            fx(.86, 'trail', to=1.16),
            snd(HIT, 'slash', 1, 'slash-armor'),
            shake(HIT, .0042, .34),
            fx(HIT + .01, 'blood', bone='Spine2', dir=[.25, .15, .95], amount=1.1, speed=.24, spread=.45),
            fx(HIT + .01, 'sparks', bone='Spine2', dir=[-.4, .7, .5], amount=1.2),
            fx(1.02, 'dust', f=-.05, s=0, radius=.022, amount=.8),
            snd(HIT + .04, 'cry', 1, voice=True, who='victim'),
            fx(1.06, 'gush', bone='Spine2', dir=[-.6, .25, .4], dur=.6, rate=.7, speed=.12),
            snd(1.56, 'whoosh', .85),
            fx(1.64, 'trail', to=1.94),
            snd(HIT2 - .01, 'slash', 1, 'slash-armor', rate=.93),
            snd(HIT2 + .02, 'spurt', .9),
            shake(HIT2, .0036, .30),
            fx(HIT2, 'blood', bone='Spine1', dir=[.35, .30, -.9], amount=1.4, speed=.27, spread=.38),
            fx(HIT2, 'sparks', bone='Spine1', dir=[-.2, .6, -.7], amount=1),
            fx(HIT2 + .06, 'gush', bone='Spine1', dir=[-.8, .35, 0], dur=.9, rate=1, speed=.13),
            snd(1.90, 'groan', .9, voice=True, who='victim'),
            fx(1.98, 'grip', who='attacker', hands='right'),
            snd(KNEES, 'slam', .4),
            fx(KNEES + .02, 'pool', bone='Hips', radius=.017, dur=1.3),
            snd(2.52, 'ash', .8),
            fx(2.88, 'dissolve', dur=1.25),
            snd(PRONE, 'slam', .75, 'slam-armor'),
            fx(PRONE, 'dust', f=.04, s=0, radius=.028, amount=1),
            shake(PRONE, .0016, .2),
        ])


def rook():
    HIT, LAND, THUD = 1.16, 1.70, 2.02
    return dict(
        weapon='warhammer', grip='both', step_in=3.55,
        time=[[0, 1.2], [.70, 1.15], [.98, .7], [1.10, .5], [1.17, .14], [1.28, .22], [1.45, .5], [1.62, .85], [1.71, .45], [1.85, .7], [2.05, 1.15], [2.9, 1.3]],
        stops=[dict(t=HIT, dur=.12), dict(t=LAND, dur=.05)],
        camera=cam(
            (0, (-.110, .050, .172), (-.034, .040, 0), 36),
            (.80, (-.076, .032, .164), (-.034, .043, 0), 37),
            (1.16, (-.026, .032, .150), (-.018, .042, 0), 36),
            (1.40, (.014, .032, .150), (.028, .040, 0), 36),
            (1.70, (.036, .030, .150), (.060, .022, 0), 35),
            (2.50, (.018, .042, .150), (.060, .016, 0), 34),
            (3.90, (.000, .054, .150), (.056, .014, 0), 34)),
        events=[
            fx(0, 'dim', to=.66, dur=.6),
            snd(.72, 'yell', .9, rate=.88),
            snd(.98, 'whoosh', 1, rate=.82),
            fx(1.00, 'trail', to=1.36),
            snd(HIT, 'hammer', 1, 'hammer-armor'),
            snd(HIT, 'boom', .8),
            snd(HIT + .01, 'bone', .8),
            shake(HIT, .0070, .45),
            fx(HIT, 'flash', bone='Spine2', color=FLESH, intensity=1.2, dur=.14),
            fx(HIT, 'blood', bone='Spine2', dir=[.75, .62, .1], amount=1.3, speed=.28, spread=.45),
            fx(HIT, 'blood', bone='Head', dir=[-.3, .8, .3], amount=.7, speed=.17, spread=.5),
            fx(HIT, 'sparks', bone='Spine2', dir=[-.4, .8, .4], amount=1.4),
            snd(HIT + .10, 'groan', 1, voice=True, who='victim'),
            snd(LAND, 'slam', 1, 'slam-armor'),
            snd(LAND, 'boom', .5, rate=1.15),
            shake(LAND, .0052, .40),
            fx(LAND, 'dust', f=.066, s=0, radius=.036, amount=1.6),
            fx(LAND, 'shock', f=.066, s=0, radius=.050, dur=.45),
            fx(LAND + .02, 'blood', bone='Head', dir=[.5, .6, .2], amount=.8, speed=.16, spread=.8),
            fx(LAND + .25, 'pool', bone='Spine2', radius=.022, dur=1.5),
            snd(THUD, 'staff', .7),
            fx(THUD, 'dust', f=-.03, s=.012, radius=.014, amount=.6),
            fx(2.74, 'grip', who='attacker', hands='right'),
            snd(2.10, 'ash', .8),
            fx(2.45, 'dissolve', dur=1.3),
        ])


def bishop():
    SLAM = 1.20
    return dict(
        weapon='crozier', grip='right', step_in=4.35,
        time=[[0, 1.15], [.85, 1.1], [1.10, .8], [1.19, .35], [1.34, .35], [1.55, .85], [2.6, 1.05], [3.0, 1.0], [3.6, 1.3]],
        stops=[dict(t=SLAM, dur=.08)],
        camera=cam(
            (0, (-.060, .030, .175), (-.052, .050, 0), 35),
            (.90, (-.034, .024, .158), (-.040, .056, 0), 36),
            (1.24, (-.010, .034, .160), (-.016, .042, 0), 36),
            (1.90, (-.020, .044, .150), (-.004, .037, 0), 34),
            (2.70, (-.034, .040, .148), (-.004, .033, 0), 33),
            (3.60, (-.044, .046, .150), (.000, .027, 0), 32),
            (4.90, (-.062, .066, .160), (.000, .026, 0), 33)),
        events=[
            fx(0, 'dim', to=.80, dur=.8),
            fx(.15, 'glow', who='attacker', bone='tip', to=1.35, size=.020),
            snd(.20, 'holy', .9),
            snd(SLAM, 'staff', 1),
            snd(SLAM, 'boom', .8),
            shake(SLAM, .0050, .40),
            fx(SLAM, 'flash', bone='Spine1', color='#ffc070', intensity=1.6, dur=.22),
            fx(SLAM, 'shock', f=-.050, s=.014, radius=.055, dur=.5),
            fx(SLAM + .01, 'beam', f=.012, s=0, radius=.026, to=2.0),
            snd(SLAM - .02, 'ignite', 1),
            fx(SLAM + .06, 'fire', to=3.65, char=.95),
            snd(1.42, 'burn', .9),
            snd(1.36, 'burncry', 1, voice=True, who='victim'),
            snd(2.80, 'slam', .4),
            snd(2.74, 'groan', .8, voice=True, who='victim'),
            snd(2.95, 'ash', .9),
            fx(3.20, 'dissolve', dur=1.5),
        ])


def queen():
    GRAB, SNAP, SLAM = .62, 1.98, 2.62
    return dict(
        weapon=None, grip='none', step_in=3.85,
        time=[[0, 1.1], [.55, 1.0], [.66, .8], [1.2, 1.0], [1.75, .8], [1.93, .35], [2.10, .3], [2.30, .85], [2.52, .9], [2.60, .35], [2.74, .5], [2.95, 1.1], [3.5, 1.3]],
        stops=[dict(t=SNAP, dur=.12), dict(t=SLAM, dur=.07)],
        camera=cam(
            (0, (-.105, .048, .160), (-.044, .048, 0), 34),
            (.62, (-.080, .036, .148), (-.030, .052, 0), 34),
            (1.30, (-.030, .034, .150), (-.014, .064, 0), 35),
            (1.98, (.012, .046, .142), (-.008, .068, 0), 35),
            (2.32, (.010, .040, .154), (-.004, .060, 0), 37),
            (2.62, (.002, .034, .160), (.000, .036, 0), 36),
            (3.20, (-.040, .046, .162), (.004, .022, 0), 32),
            (4.60, (-.056, .066, .165), (.000, .020, 0), 33)),
        events=[
            fx(0, 'dim', to=.78, dur=.8),
            fx(.12, 'glow', who='attacker', bone='RightHand', to=2.68, size=.018),
            snd(.18, 'magic', .9),
            fx(GRAB - .06, 'magic', to=2.70),
            snd(.70, 'riser', .7),
            snd(.72, 'choke', .9, voice=True, who='victim'),
            snd(SNAP - .02, 'bone', 1),
            snd(SNAP, 'cry', .9, voice=True, who='victim'),
            shake(SNAP, .0030, .25),
            fx(SNAP, 'blood', bone='Spine1', dir=[-.3, -.2, .5], amount=.7, speed=.12, spread=.9),
            fx(SNAP + .08, 'gush', bone='Head', dir=[0, -.5, .3], dur=.6, rate=.5, speed=.06),
            snd(2.46, 'whoosh', .9, rate=.85),
            snd(SLAM, 'slam', 1, 'slam-armor'),
            snd(SLAM, 'boom', .9),
            shake(SLAM, .0068, .45),
            fx(SLAM, 'shock', f=0, s=0, radius=.060, dur=.5),
            fx(SLAM, 'dust', f=0, s=0, radius=.036, amount=1.6),
            fx(SLAM, 'blood', bone='Head', dir=[.2, .7, .4], amount=1.1, speed=.17, spread=1.1),
            fx(SLAM + .10, 'pool', bone='Spine2', radius=.021, dur=1.4),
            snd(2.42, 'ash', .8),
            fx(2.92, 'dissolve', dur=1.3, color={'white': '#ff9a1f', 'black': '#a04bff'}),
        ])


def king():
    CUT, KNEES, IN, DEEP, OUT, FALL = .52, 1.02, 2.12, 2.22, 2.98, 3.88
    return dict(
        weapon='greatsword', grip='both', step_in=4.30,
        time=[[0, .62], [.30, .8], [.44, .7], [.53, .28], [.66, .5], [.85, 1.1], [1.55, 1.15], [1.90, .9], [2.05, .5], [2.13, .22], [2.27, .3], [2.45, 1.0], [2.9, 1.1], [2.98, .7], [3.2, 1.15], [3.6, 1.35]],
        stops=[dict(t=CUT + .01, dur=.07), dict(t=DEEP - .02, dur=.10)],
        camera=cam(
            (0, (-.060, .046, .196), (-.040, .046, 0), 37),
            (.50, (-.026, .036, .180), (-.034, .043, 0), 36),
            (1.05, (-.004, .030, .160), (-.034, .044, 0), 36),
            (1.70, (.036, .024, .166), (-.032, .057, 0), 41),
            (2.16, (.044, .040, .148), (-.030, .045, 0), 37),
            (2.70, (.050, .042, .136), (-.026, .040, 0), 36),
            (3.20, (.074, .034, .118), (-.022, .038, 0), 36),
            (3.90, (.084, .040, .122), (-.022, .036, 0), 38),
            (4.80, (.082, .050, .124), (-.020, .030, 0), 38)),
        events=[
            fx(0, 'dim', to=.64, dur=.6),
            snd(.36, 'whoosh', .9),
            fx(.42, 'trail', to=.78),
            snd(CUT, 'slash', 1, 'slash-armor'),
            shake(CUT, .0030, .28),
            fx(CUT, 'blood', bone='LeftUpLeg', dir=[.3, .1, -.95], amount=1, speed=.22, spread=.45),
            fx(CUT, 'sparks', bone='LeftUpLeg', dir=[-.3, .7, -.6], amount=1),
            snd(CUT + .03, 'cry', .95, voice=True, who='victim'),
            snd(KNEES, 'slam', .55, 'slam-armor'),
            fx(KNEES, 'dust', f=0, s=0, radius=.020, amount=.8),
            fx(1.10, 'pool', bone='Hips', radius=.013, dur=1.4),
            snd(1.14, 'riser', .75),
            fx(1.40, 'dim', to=.8, dur=.6),
            snd(IN, 'stab', 1, 'stab-armor'),
            snd(IN + .01, 'boom', .55),
            shake(IN, .0044, .34),
            fx(IN, 'blood', bone='Spine2', dir=[-.7, .5, .2], amount=.9, speed=.18, spread=.5),
            fx(IN, 'sparks', bone='Spine2', dir=[-.6, .7, .3], amount=1),
            fx(DEEP - .02, 'blood', bone='Spine1', dir=[.85, -.05, .1], amount=1.3, speed=.25, spread=.32),
            fx(DEEP, 'gush', bone='Spine1', dir=[.8, -.1, .1], dur=.7, rate=.8, speed=.10),
            snd(DEEP + .06, 'choke', 1, voice=True, who='victim'),
            snd(2.70, 'pull', .7),
            fx(2.74, 'blood', bone='Spine2', dir=[-.6, .2, .5], amount=.7, speed=.12, spread=.6),
            snd(OUT - .06, 'pull', .9),
            snd(OUT + .02, 'spurt', .8),
            fx(OUT, 'grip', who='attacker', hands='right'),
            fx(OUT + .02, 'gush', bone='Spine2', dir=[-.8, .35, 0], dur=.8, rate=1, speed=.13),
            snd(OUT + .12, 'groan', .7, voice=True, who='victim'),
            fx(3.10, 'pool', bone='Hips', radius=.021, dur=1.4),
            snd(3.10, 'ash', .8),
            fx(3.45, 'dissolve', dur=1.25),
            snd(FALL, 'slam', .7, 'slam-armor'),
            fx(FALL, 'dust', f=-.02, s=0, radius=.026, amount=1),
        ])


SCENES = dict(pawn=pawn, knight=knight, rook=rook, bishop=bishop, queen=queen, king=king)

# takes left out: a slow start or an unnatural tone
SKIP = {'choke-f-2', 'choke-m-2', 'holy-1', 'magic-2', 'boom-2'}
GAIN = {
    'ash': .42, 'bone': .75, 'boom': .75, 'burn': .55, 'burncry-f': .60, 'burncry-m': .60, 'choke-f': .60, 'choke-m': .60,
    'cry-f': .68, 'cry-m': .68, 'groan-f': .60, 'groan-m': .60, 'hammer': .85, 'hammer-armor': .80, 'holy': .50, 'ignite': .70,
    'kick': .80, 'magic': .55, 'pull': .60, 'riser': .45, 'shatter': .80, 'slam': .80, 'slam-armor': .72, 'slash': .80,
    'slash-armor': .72, 'spurt': .55, 'stab': .85, 'stab-armor': .78, 'staff': .75, 'whoosh': .55, 'yell': .58,
}

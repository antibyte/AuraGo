"""The frame every ship is built on: published anchors and the shared moving parts (MIT).

Node names, kinds, axes and parents are the pack contract. Positions follow the
old published spots unless the new deck or mast is somewhere else.
"""
from mathutils import Vector
from geometry import Mesh
from solids import box, tube, lathe, extrude
import ship_rigs as rig
import ship_fit as fit

SHIP_DIMENSIONS = {
    'rowboat': (1.6, 4, 0), 'dinghy': (2, 5, 1), 'cutter': (3.4, 10, 1), 'sloop': (4, 14, 1),
    'schooner': (4.6, 19, 2), 'brig': (5.4, 22, 2), 'frigate': (7, 30, 3), 'galleon': (8, 32, 3),
    'carrack': (8.5, 29, 3), 'junk': (6, 22, 3), 'fishing-boat': (3.4, 10, 1),
    'paddle-steamer': (6.5, 25, 0), 'ocean-steamer': (8, 38, 0), 'ironclad': (7, 27, 0),
}


class Ship:
    def __init__(self, entry):
        self.g = Mesh(entry['id'])
        self.design = entry['design']
        self.w, self.l, self.masts = SHIP_DIMENSIONS[self.design]
        self.hull = None

    def add(self, *solids):
        for s in solids:
            s.into(self.g)

    def build_hull(self, hull):
        self.hull = hull
        self.add(hull.solid)
        return hull

    def deck(self, z):
        return self.hull.deck_at(z)

    def anchors(self, crew=None, helm=None, helm_z=None, crew_z=None):
        g, w, l = self.g, self.w, self.l
        g.part = 'body'
        g.colliders.append(dict(type='box', center=[0, .48, 0], size=[w * .76, .2, l * .7]))
        cz = -l * .1 if crew_z is None else crew_z
        hz = -l * .31 if helm_z is None else helm_z
        g.socket('bow', (0, .3, l * .5))
        g.socket('stern', (0, 0, -l * .5))
        g.socket('wake', (0, -.04, -l * .53))
        g.socket('helm', (0, helm if helm is not None else .65, hz))
        g.socket('crew-port', (-w * .25, crew if crew is not None else .65, cz))
        g.socket('crew-starboard', (w * .25, crew if crew is not None else .65, cz))

    # -- guns -------------------------------------------------------------

    def guns(self, bore=.15, carriage='#8d2f27', port=None, muzzle=None, breech=None, barrel=fit.IRON,
             socket_x=None):
        """The published recoil guns; ``port`` are the keywords of fit.port."""
        g, w, l, hull = self.g, self.w, self.l, self.hull
        for side in (-1, 1):
            for i in range(2 if l < 24 else 4):
                z = (i - 1.5) * l * .12
                tip = muzzle(z) if callable(muzzle) else (muzzle or w * .57)
                start = breech(z) if callable(breech) else (breech or w * .28)
                g.moving_part('gun-%d-%d' % (side, i), (side * w * .35, .9, z), 'recoil', (1, 0, 0))
                piece = fit.gun(start, tip, .95, self.deck(z), bore, carriage, barrel)
                if side < 0:
                    piece = piece.mirrored()
                piece.move((0, 0, z)).into(g)
                sx = socket_x(z) if socket_x else tip + .03
                g.socket('muzzle-%d-%d' % (side, i), (side * sx, .95, z), g.part)
                g.part = 'body'
                if port:
                    self.add(fit.port(hull, z, .96, side, **port))

    # -- hatch ------------------------------------------------------------

    def locker(self, x, hinge, width, length, top, paint='#8a5d3b', frame='#5d3f2b'):
        """Small craft: the published hatch as a locker lid let into a bench or foredeck."""
        g = self.g
        g.part = 'body'
        self.add(fit.coaming(x, hinge - length / 2, width * .98, length * .98, top - .03, .046, frame, bars=False))
        g.moving_part('hatch', (x, top + .03, hinge), 'hinge', (1, 0, 0))
        lid = box((x, top + .033, hinge - length / 2), (width, .035, length), paint, bevel=.008)
        lid.add(box((x, top + .058, hinge - length * .82), (width * .24, .02, .05), fit.BRASS, material=1))
        self.add(lid)
        g.part = 'body'

    def hatch(self, width=None, length=None, paint='#7a5033', coaming_paint='#5d3f2b'):
        g, w, l = self.g, self.w, self.l
        width = width or w * .2
        length = length or min(l * .1, 2.2)
        x, hinge = w * .12, -l * .13
        deck = self.deck(hinge - length / 2)
        g.part = 'body'
        self.add(fit.coaming(x, hinge - length / 2, width * .96, length * .97, deck, max(.06, .645 - deck),
                             coaming_paint, bars=False))
        g.moving_part('hatch', (x, max(.65, deck + .07), hinge), 'hinge', (1, 0, 0))
        self.add(fit.lid(x, hinge, width, length, max(.685, deck + .1), paint))
        g.part = 'body'

    # -- flags ------------------------------------------------------------

    def flag(self, paint, length, height, y=None, z=None, staff=None, **kw):
        """The published swaying flag. ``staff`` is the foot of its pole."""
        g, w, l, masts = self.g, self.w, self.l, self.masts
        flag_y = y if y is not None else w * (1.8 if self.design == 'junk' else 2.3) if masts \
            else 1.8 if self.design == 'rowboat' else 4.5
        flag_z = (-(masts - 1) / 2 * l * .26 if masts else -l * .32) if z is None else z
        g.part = 'body'
        if staff is not None:
            self.add(tube([staff, (0, flag_y + .08, flag_z)], [.05, .032], rig.SPAR_DARK, sides=5))
            self.add(lathe([(0, 0), (.07, .05), (0, .12)], 6, fit.BRASS, center=(0, flag_y + .06, flag_z)))
        g.moving_part('flag', (0, flag_y, flag_z), 'sway', (0, 1, 0))
        self.add(rig.pennant((0, flag_y + .02, flag_z - .01), length, height, paint, **kw))
        g.part = 'body'

    def sail_part(self, index, z, height):
        self.g.moving_part('sail-%d' % index, (0, height * .72, z), 'sway', (0, 0, 1))

    def body(self):
        self.g.part = 'body'

    # -- rigging ------------------------------------------------------------

    def square(self, z, yard_y, foot_y, head_half, foot_half, paint, radius=.13, belly=None, nu=7, nv=5,
               reef=None, roach=None, sheets=None, offset=.22):
        """A square sail bent to its yard in front of the mast at z."""
        height = yard_y - foot_y
        reef = None if reef is None else min(reef, nv - 1)
        belly = belly if belly is not None else foot_half * .26
        zs = z + offset
        sail = rig.Sail((-foot_half, foot_y, zs), (foot_half, foot_y, zs), (head_half, yard_y - radius * .7, zs),
                        (-head_half, yard_y - radius * .7, zs), (0, 0, belly),
                        roach=(0, height * .11 if roach is None else roach, 0))
        arm = head_half * 1.1 + .15
        self.add(rig.yard((-arm, yard_y, zs - radius * .35), (arm, yard_y, zs - radius * .35), radius))
        rows = {reef: .84} if reef is not None else None
        self.add(sail.solid(nu, nv, paint(rows) if callable(paint) else rig.seams(paint, rows)))
        if reef is not None:
            self.add(sail.reef_points(reef / nv, nu - 1, height * .07))
        if sheets is not None:
            for side in (-1, 1):
                self.add(rig.line(sail.at((side + 1) / 2, 0), (side * sheets[0], sheets[1], sheets[2]), .022))
        return sail

    def shroud_pair(self, z, head, count=3, spread=1.2, lift=.22, rungs=7, channel_y=None, radius=.032, **kw):
        for side in (-1, 1):
            self.add(rig.shrouds(self.hull, z, head, side, count=count, spread=spread, lift=lift, rungs=rungs,
                                 channel_y=channel_y, radius=radius, **kw))

    def top_shrouds(self, z, low, high, half, back=.55, rungs=4, radius=.024):
        """Upper shrouds from the edge of a fighting top to the topmast head."""
        for side in (-1, 1):
            a, b = Vector((side * half * .9, low, z - .05)), Vector((side * half * .9, low, z - back))
            top = Vector((side * .09, high, z + .05))
            self.add(rig.line(a, top, radius), rig.line(b, top + Vector((0, -.05, -.03)), radius))
            for k in range(rungs):
                t = .12 + .7 * k / rungs
                self.add(rig.line(a.lerp(top, t), b.lerp(top, t), radius * .6, rig.ROPE_LIGHT))

    def stay(self, a, b, radius=.03):
        self.add(rig.line(a, b, radius))

    # -- sterns and bulkheads ----------------------------------------------

    def stern_face(self, y):
        """z and outward normal of the transom at height y."""
        z = self.hull.end_z(y)
        slope = (self.hull.end_z(y + .2) - self.hull.end_z(y - .2)) / .4
        return z, Vector((0, slope, -1)).normalized()

    def stern_windows(self, xs, y, w, h, frame, arch=.1, mullion=False, border=.085):
        for x in xs:
            z, normal = self.stern_face(y)
            self.add(fit.placed(fit.window(w, h, frame=frame, arch=arch, depth=.11, border=border, mullion=mullion),
                                (x, y, z), normal))

    def quarter_gallery(self, side, za, zb, y0, y1, out, wall, trim, roof, frame, windows=2):
        """Bay window built out from the side near the stern (za aft, zb forward)."""
        hull, mid = self.hull, (y0 + y1) / 2
        xa, xb = hull.side_x(za, mid), hull.side_x(zb, mid)
        length = zb - za
        bay = [(xa - .28, za), (xa + out * .8, za + length * .08), (xb + out, zb - length * .25),
               (xb - .24, zb + .12)]
        outline = bay if side > 0 else [(-x, z) for x, z in bay]
        self.add(extrude(outline, y0, y1, wall, axis='Y'))
        for low, high, grow, paint in ((y0 - .12, y0 + .05, 1.06, trim), (y1 - .02, y1 + .16, 1.08, trim),
                                       (y1 + .13, y1 + .36, .94, roof), (y0 - .34, y0 - .09, .91, wall)):
            self.add(extrude([(x * grow, z) for x, z in outline], low, high, paint, axis='Y'))
        a, b = Vector((bay[1][0], 0, bay[1][1])), Vector((bay[2][0], 0, bay[2][1]))
        out_n = Vector(((b - a).z, 0, -(b - a).x)).normalized()
        if out_n.x < 0:
            out_n = -out_n
        for k in range(windows):
            p = a.lerp(b, (k + .5) / windows * .92 + .04)
            self.add(fit.placed(fit.window((b - a).length / windows * .7, (y1 - y0) * .68, frame=frame, depth=.09,
                                           border=.075, mullion=False),
                                (side * (p.x - out_n.x * .02), mid + .02, p.z), (side * out_n.x, 0, out_n.z)))

    def bulkhead(self, z, facing, door=(.85, 1.3), windows=(), frame='#d99f45', wood='#3c2a20'):
        """Door and windows in the break of a raised deck; ``facing`` is +1 (looks forward) or -1."""
        deck = self.hull.deck_at(z + facing * .35)
        at = z + facing * .02
        if door:
            self.add(fit.placed(fit.window(door[0], door[1], frame=frame, glass=wood, depth=.1, border=.1),
                                (0, deck + door[1] / 2 + .02, at), (0, 0, facing)))
        for x in windows:
            self.add(fit.placed(fit.window(.62, .54, frame=frame, depth=.09, border=.08, mullion=False),
                                (x, deck + .78, at), (0, 0, facing)))

    def break_rail(self, z, facing, gaps, height=.72, rail='#7a5238', post='#e9ddbd', posts=2):
        """Balustrade along the edge of a raised deck, open where the ladders arrive."""
        top = self.hull.deck_at(z - facing * .25)
        half = self.hull.inner_x(z - facing * .2, top) + .04
        edges = [-half] + [v for gap in gaps for v in gap] + [half]
        for a, b in zip(edges[::2], edges[1::2]):
            if b - a > .2:
                self.add(fit.railing([(a, top, z - facing * .1), (b, top, z - facing * .1)], height,
                                     max(2, posts if b - a < 1.6 else posts + 1), rail=rail, post=post))

    def ladder(self, x, z, facing, run=1.45, width=.82, handrail=True):
        """Stairs from the lower deck up to the break at z."""
        hull = self.hull
        self.add(fit.stairs(x, z + facing * run, z - facing * .02, hull.deck_at(z + facing * run),
                            hull.deck_at(z - facing * .3) + .02, width, handrail=handrail))

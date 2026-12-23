"""Original MIT System World 2 assets, authored and animated in Blender.

Run: blender --background --factory-startup --python assets/system-world/build_expansion.py
Coordinates in this authoring file are Blender Z-up; exports use metres, Y-up, +Z forward.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import json
import hashlib
import struct
from math import sin, cos, pi
from mathutils import Matrix, Vector
from build_city import Geometry, create_asset, materials, bounds_and_triangles, ROOT
from living_assets import ASSETS as LIVING_ASSETS, build_living, living_navigation
from landmark_assets import ASSETS as LANDMARK_ASSETS, PIVOTS as LANDMARK_PIVOTS, build_landmark, landmark_navigation
from robot_assets import (KINDS as ROBOT_KINDS, create_robot_asset, animate_robot, robot_materials,
                          bounds_and_triangles_tree, motion_bounds_tree)
from hover_assets import ASSETS as HOVER_ASSETS, create_hover_asset, animate_hover, hover_navigation

OUT = ROOT / 'ui/3d/system-world/v2'
# GLBs ship only for designs something reads (the island models are authored from these); the rest are numbers.
SHIPPED = {'robot-courier','robot-technician','robot-archivist','tram'}
PIVOTS = {}
# Landmark clip per design; the animator owns the motion of the named parts.
LANDMARK_CLIPS = {'tidal-turbine': 'spin', 'data-monument': 'spin',
                  'neon-gate': 'pulse', 'sky-pod': 'scan'}
# Agent tower sky deck: the crown terrace sits at 72.2 m, the east lift starts on the
# 0.88 m podium. Mirrored by `skyDeck` in ui/js/desktop/apps/sysworld-layout.js.
SKY_TRAVEL = 71.32


def module(g, kind):
    if kind in ('floor', 'ceiling'):
        g.box((0, 0, -.1 if kind == 'floor' else .1), (4, 4, .2), 'stone' if kind == 'floor' else 'graphite', 0)
        if kind == 'floor':
            for x in (-1.8, 1.8): g.box((x, 0, .012), (.035, 3.6, .02), 'bronze', 0)
        else:
            g.box((0, 0, -.025), (2.8, .14, .04), 'ivory')
    elif kind in ('wall', 'window'):
        if kind == 'wall': g.box((0, 0, 2), (4, .25, 4), 'titanium')
        else:
            g.box((0, 0, .5), (4, .25, 1), 'titanium')
            g.box((0, 0, 3.75), (4, .25, .5), 'titanium')
            for x in (-1.9, 0, 1.9): g.box((x, 0, 2.3), (.14, .3, 3), 'bronze')
    elif kind == 'door':
        for x in (-1.8, 1.8): g.box((x, 0, 2), (.4, .4, 4), 'titanium')
        g.box((0, 0, 3.8), (4, .4, .4), 'bronze')
        for side in (-1, 1):
            g.part = 'door_l' if side < 0 else 'door_r'
            g.box((side*.8, 0, 1.8), (1.6, .16, 3.6), 'graphite')
            g.box((side*.8, -.09, 2.3), (1.1, .02, .75), 'glass')
            g.box((side*.09, -.095, 1.8), (.035, .02, 2.8), 'cyan', 0)
    elif kind in ('stairs', 'ramp'):
        if kind == 'stairs':
            for i in range(12): g.box((0, 2.75-i*.5, (i+1)/12), (3, .5, (i+1)/6), 'stone')
        else:
            g.add([(-1.5,-3,0),(1.5,-3,0),(-1.5,3,0),(1.5,3,0),(-1.5,-3,2),(1.5,-3,2)],
                  [(0,1,3,2),(0,4,5,1),(0,2,4),(1,5,3),(4,2,3,5)], 'stone')
        for side in (-1, 1): g.beam((side*1.5,3,1),(side*1.5,-3,3), .08, 'bronze')
    elif kind == 'lift':
        for x in (-1.7, 1.7):
            for y in (-1.7, 1.7): g.box((x, y, 2.4), (.14, .14, 4.8), 'bronze')
        g.part = 'platform'
        # The top is the declared walk surface at zero; the platform opens to
        # the gallery on its left, with three guards travelling with the car.
        g.box((0, 0, -.12), (3.2, 3.2, .24), 'titanium', 0)
        g.box((1.5, 0, .7), (.06, 3, 1.4), 'glass')
        for y in (-1.5, 1.5): g.box((0, y, .7), (3, .06, 1.4), 'glass')
    elif kind == 'railing':
        for x in (-1.94, 1.94): g.box((x, 0, .55), (.1, .12, 1.1), 'bronze')
        g.box((0, 0, 1.1), (4, .12, .1), 'bronze')
        g.box((0, 0, .55), (3.8, .06, .95), 'glass')
    elif kind == 'arcade':
        for x in (-3, 3): g.box((x, 0, 2.4), (.5, 2, 4.8), 'titanium')
        g.box((0, 0, 4.7), (6.5, 2.4, .45), 'bronze')
        g.box((0, 0, 4.44), (5.5, .1, .04), 'ivory')
    elif kind == 'bridge':
        g.box((0, 0, -.12), (4, 12, .24), 'titanium')
        for x in (-2, 2):
            g.box((x, 0, .8), (.12, 12, 1.6), 'glass')
            g.box((x, 0, 1.6), (.12, 12, .08), 'bronze')
    elif kind == 'quay':
        g.box((0, 0, -.25), (8, 6, .5), 'stone')
        if g.lod < 2:
            for i in range(4):
                g.box((-3 + i * 2, -2.86, -.01), (1.92, .26, .06), 'titanium', .01)
        for x in (-3.5, 0, 3.5):
            g.cyl((x, -2.8, .5), .11, 1, 'bronze')
            if g.lod < 2:
                g.cyl((x, -2.8, .04), .18, .08, 'graphite', n=12)
        g.beam((-3.5, -2.8, .92), (3.5, -2.8, .92), .09, 'bronze')
        if g.lod < 2:
            g.pipe((-3.5, -2.8, .52), (3.5, -2.8, .52), .03, 'titanium')
    elif kind == 'garden':
        g.box((0, 0, .2), (4, 4, .4), 'stone')
        if g.lod < 2:
            for side in (-1, 1):
                g.box((0, side * 1.94, .415), (3.96, .14, .04), 'bronze', .01)
                g.box((side * 1.94, 0, .415), (.14, 3.68, .04), 'bronze', .01)
            for sx in (-1.72, 1.72):
                for sy in (-1.72, 1.72):
                    g.cyl((sx, sy, .49), .055, .12, 'graphite', n=8)
                    g.cyl((sx, sy, .57), .045, .05, 'warm', n=8)
        for x,y,h in [(-1,-1,2),(.8,-.6,2.8),(.3,1,1.6)]:
            g.cyl((x,y,h/2), .09, h, 'bronze')
            for z in (.55,.85,1): g.cyl((x,y,h*z), .65, h*.5, 'leaf', top=.15, n=8)


def furnishing(g, kind):
    if kind == 'archive-shelf':
        for x in (-1.2,1.2): g.box((x,0,1.75),(.14,1,3.5),'bronze')
        for z in (.2,1.25,2.3,3.4):
            g.box((0,0,z),(2.5,1,.12),'graphite')
            if z<3:
                for x in (-.85,-.28,.28,.85):
                    g.box((x,0,z+.4),(.42,.72,.62),'titanium')
                    g.box((x,-.37,z+.43),(.22,.025,.035),'cyan',0)
    elif kind == 'console':
        g.box((0,0,.6), (1.7,.85,1.2), 'graphite')
        g.box((0,-.2,1.23), (1.5,.7,.07), 'cyan')
        for x in (-.5,0,.5): g.box((x,-.45,1.3), (.15,.15,.08), 'ivory')
    elif kind == 'hologram':
        g.cyl((0,0,.5), 1.3, 1, 'graphite')
        g.ring((0,0,1.02), 1.1, .05, 'cyan')
        g.part = 'display'
        for z,r in ((1.6,.6),(2,.45),(2.4,.2)): g.ring((0,0,z),r,.035,'jade')
    elif kind == 'charger':
        g.box((0,0,1.2), (.7,.5,2.4), 'titanium')
        g.box((0,-.26,1.7), (.45,.03,.5), 'jade')
        g.pipe((.38,0,.5),(.6,-.1,1.7),.05,'graphite')
    elif kind == 'cargo':
        g.box((0,0,.6), (1.8,1.3,1.2), 'bronze')
        for x in (-.7,.7): g.box((x,0,.6), (.09,1.34,1.24), 'graphite')
    elif kind == 'cooler':
        g.box((0,0,1.5), (3,2.5,3), 'titanium')
        g.part = 'fan'
        for angle in (0,pi/2): g.box((0,0,3.1), (2,.2,.1), 'graphite', angle=angle)
        g.part = 'structure'; g.ring((0,0,3.1),1.15,.12,'bronze')
    elif kind == 'bench':
        g.box((0,0,.7),(3,.8,.2),'bronze')
        g.box((0,.35,1.15),(3,.14,.8),'titanium')
        for x in (-1.1,1.1): g.box((x,0,.35),(.15,.6,.7),'graphite')
    elif kind == 'quay-lantern':
        # A low harbour lamp. The v1 kit only has the tall cantilever street
        # lamps, so the waterline itself stayed cold after dusk. The glowing
        # glass is its own named part, found by the renderer and the bloom pass.
        sides = (12, 10, 8)[g.lod]
        g.cyl((0,0,.04), .36, .08, 'graphite', n=sides)
        g.cyl((0,0,.15), .31, .18, 'bronze', top=.24, n=sides)
        g.cyl((0,0,.78), .10, 1.10, 'bronze', top=.085, n=sides)
        g.cyl((0,0,1.36), .22, .10, 'titanium', n=sides)
        if g.lod < 2:
            g.ring((0,0,1.41), .235, .016, 'bronze')
            g.ring((0,0,1.96), .235, .016, 'bronze')
            for i in range(4):
                a = i * pi / 2 + pi / 4
                g.pipe((.235 * cos(a), .235 * sin(a), 1.41), (.235 * cos(a), .235 * sin(a), 1.96), .014, 'bronze')
        g.part = 'glow'
        g.cyl((0,0,1.69), .215, .54, 'lantern-glow', n=sides)
        g.part = 'structure'
        g.cyl((0,0,2.02), .30, .09, 'bronze', top=.18, n=sides)
        g.cyl((0,0,2.13), .05, .15, 'ivory', top=.02, n=(8,6,6)[g.lod])
    elif kind == 'station':
        g.box((0,0,.15),(9,4,.3),'stone')
        # Tactile boarding edge strip on the open rail side (-Y) and bevelled kerb ends.
        g.box((0,-1.82,.304),(8.6,.16,.008),'ivory',0)
        for x in (-4,4):
            g.box((x,1.5,1.9),(.16,.16,3.8),'bronze')
            if g.lod < 2:
                g.box((x,1.5,.34),(.28,.28,.08),'graphite',.01)
                g.beam((x,1.5,3.25),(x,.35,3.72),.09,'bronze')
        # Back windbreak glass and route display board along the column line (clear of platform centre).
        if g.lod < 2:
            for x in (-2.55,2.55):
                g.box((x,1.52,1.65),(2.5,.04,2.1),'garden-glass',0)
                g.box((x,1.52,.58),(2.56,.07,.05),'bronze',0)
                g.box((x,1.52,2.72),(2.56,.07,.05),'bronze',0)
            for x in (-2.55,2.55):
                g.box((x,1.22,.54),(1.7,.34,.06),'bronze',.015)
                for dx in (-.65,.65):
                    g.box((x+dx,1.32,.41),(.06,.24,.22),'graphite',0)
        g.box((0,1.5,2.7),(3.1,.14,.68),'graphite',.02)
        g.box((0,1.425,2.7),(2.86,.02,.48),'cyan',0)
        if g.lod == 0:
            g.box((0,1.418,2.85),(2.6,.015,.08),'ivory',0)
        g.box((0,0,3.8),(9,4,.22),'titanium')
        if g.lod < 2:
            g.box((0,0,3.92),(8.8,3.7,.05),'graphite',.01)
            for x in (-2.4,2.4):
                g.box((x,.1,3.68),(2.8,.14,.03),'ivory',0)
    elif kind == 'pad':
        g.cyl((0,0,.15),4,.3,'stone',n=32)
        g.ring((0,0,.33),3.2,.08,'cyan')
        g.box((0,0,.34),(3,.25,.04),'ivory')
        if g.lod < 2:
            g.ring((0,0,.31),3.82,.04,'bronze')
            for x in (-1.1,1.1):
                g.box((x,0,.335),(.22,2.2,.03),'ivory',0)
            for i in range(4):
                a = i * pi / 2 + pi / 4
                px, py = 3.55 * cos(a), 3.55 * sin(a)
                g.cyl((px, py, .35), .12, .10, 'graphite', n=8)
                g.cyl((px, py, .42), .08, .05, 'warm' if i % 2 else 'cyan', n=8)
    elif kind in ('tram', 'service-cart'):
        length = 8 if kind == 'tram' else 3
        g.box((0,0,.44),(2.78 if kind == 'tram' else 2.8, length-.08 if kind == 'tram' else length, .72 if kind == 'tram' else .8),'graphite')
        g.box((0,0,.84),(2.76 if kind == 'tram' else 2.8, length-.04 if kind == 'tram' else length, .12),'stone')
        if kind == 'tram':
            # Tapered bumper aprons, bogie wheelsets and dual-end light clusters below waist height.
            for end in (-1, 1):
                ey = end * (length / 2 - .02)
                g.box((0, ey, .34), (2.56, .16, .34), 'titanium', .04)
                for lx in (-.86, .86):
                    g.box((lx, end * (length / 2 + .02), 1.08), (.38, .05, .14), 'ivory' if end < 0 else 'warm', 0)
                if g.lod < 2:
                    for lx in (-1.18, 1.18):
                        g.box((lx, end * (length / 2 + .01), 1.08), (.12, .04, .10), 'warm', 0)
                    g.box((0, end * (length / 2 + .015), 1.48), (.52, .03, .08), 'cyan', 0)
            if g.lod < 2:
                for by in (-2.35, 2.35):
                    g.box((0, by, .22), (2.2, 1.35, .24), 'graphite', 0)
                    for wx in (-1.16, 1.16):
                        for wy in (-.42, .42):
                            g.cyl((wx, by + wy, .22), .20, .10, 'bronze', rotation=Matrix.Rotation(pi/2, 3, 'Y'), n=12)
        for y in (-length/2+.2,length/2-.2):
            if kind == 'tram':
                # Real sight line from the passenger camera through the end
                # window; an opaque "glass" plate is not a usable windscreen.
                g.box((0,y,1.35),(2.8,.18,1.3),'ceramic')
                for x in (-1.28,1.28): g.box((x,y,2.55),(.24,.18,1.2),'ceramic')
                g.box((0,y,3.16),(2.8,.18,.2),'ceramic')
                if g.lod < 2:
                    # Illuminated route destination header above the windscreen (clear of Z <= 2.9 sightlines).
                    sy = y + (.11 if y > 0 else -.11)
                    g.box((0, sy, 3.16), (1.5, .04, .15), 'graphite', 0)
                    g.box((0, sy + (.022 if y > 0 else -.022), 3.16), (1.32, .015, .09), 'cyan', 0)
            else:
                g.box((0,y,2),(2.8,.18,2.5),'ceramic')
                g.box((0,y-.1,2.4),(2.4,.04,.8),'glass')
        for x in (-1.35,1.35):
            for y in (-length*.36,length*.36):
                if kind == 'tram':
                    # Open side windows, matching the end windscreen: neither
                    # a solid backing wall nor the opaque kit glass may cross them.
                    g.box((x,y,1.375),(.12,length*.23,1.25),'ceramic')
                    g.box((x,y,3.025),(.12,length*.23,.45),'ceramic')
                    if g.lod < 2:
                        g.box((x + (.065 if x > 0 else -.065), y, 1.98), (.03, length*.23, .05), 'bronze', 0)
                    for edge in (-1,1):
                        g.box((x,y+edge*length*.105,2.4),(.12,length*.02,.8),'ceramic')
                else:
                    g.box((x,y,2),(.12,length*.23,2.5),'ceramic')
                    g.box((x,y,2.4),(.14,length*.19,.8),'glass')
            g.part='door_l' if x<0 else 'door_r'
            if kind == 'tram':
                g.box((x,0,1.425),(.12,1.6,1.15),'ceramic')
                g.box((x,0,2.975),(.12,1.6,.35),'ceramic')
                for y in (-.74,.74):
                    g.box((x,y,2.4),(.12,.12,.8),'ceramic')
                    if g.lod < 2:
                        g.box((x + (.065 if x > 0 else -.065), y * .86, 2.1), (.02, .03, 1.2), 'cyan', 0)
            else:
                g.box((x,0,2),(.12,1.6,2.3),'glass')
            g.part='structure'
            g.box((x*.65,0,1.25),(.6,length*.65,.2),'bronze')
            if kind == 'tram' and g.lod < 2:
                # Backrests below window sill (Z <= 1.78) and bulkhead grab poles at Y = +-1.55 (clear of Y = -2.5, 0, 2.5).
                for sy in (-2.55, 2.55):
                    g.box((x*.86, sy, 1.56), (.10, 1.45, .36), 'bronze', .02)
                for py in (-1.55, 1.55):
                    g.pipe((x*.58, py, .9), (x*.58, py, 3.2), .028, 'titanium')
        g.box((0,0,3.3),(2.96 if kind == 'tram' else 3,length,.18),'graphite')
        if kind == 'tram':
            g.box((0, 0, 3.195), (.32, 6.2, .03), 'ivory', 0)
            if g.lod < 2:
                # Roof HVAC shroud and slim collector pantograph.
                g.box((0, -1.7, 3.45), (1.35, 1.6, .14), 'titanium', .03)
                g.box((0, 1.4, 3.42), (.9, .8, .08), 'bronze', .02)
                g.beam((0, 1.15, 3.45), (0, 1.65, 3.74), .035, 'titanium')
                g.beam((0, 1.65, 3.74), (0, 1.20, 3.96), .035, 'titanium')
                g.box((0, 1.20, 3.98), (1.35, .08, .03), 'bronze', 0)
        else:
            for x in (-.8,.8): g.box((x,-length/2-.1,1.1),(.4,.05,.15),'ivory')


def glass_band(g, radius, height, mat, start, arc, n):
    # Open, double-sided band (a cylinder without caps) for see-through balustrades.
    verts = [(radius*cos(start+arc*i/n), radius*sin(start+arc*i/n), z) for i in range(n+1) for z in (0, height)]
    faces = [f for i in range(n) for f in ((2*i, 2*i+2, 2*i+3, 2*i+1), (2*i+1, 2*i+3, 2*i+2, 2*i))]
    g.add(verts, faces, mat)


def lookout(g, kind):
    if kind == 'telescope':
        # Public viewer; the tube pivots on its yoke and looks along -Y (glTF +Z) at rest.
        g.cyl((0, 0, .08), .42, .16, 'graphite', n=(24, 16, 10)[g.lod])
        g.cyl((0, 0, .95), .11, 1.6, 'titanium', top=.08)
        g.box((0, 0, 1.78), (.56, .3, .08), 'bronze')
        for x in (-.25, .25): g.box((x, 0, 1.95), (.06, .16, .36), 'bronze')
        g.part = 'tube'
        g.box((0, -.05, 2.05), (.4, .9, .34), 'titanium', .08)
        for x in (-.1, .1):
            g.pipe((x, -.48, 2.06), (x, -.66, 2.06), .12, 'bronze')
            g.pipe((x, -.66, 2.06), (x, -.69, 2.06), .1, 'cyan')
            g.pipe((x, .38, 2.1), (x, .52, 2.1), .055, 'graphite')
    elif kind == 'sky-deck':
        # Crown terrace around the agent tower: paved disc, tapered soffit with a light
        # ring, glass balustrade and a bridge onto the lift landing (+X).
        n, gap = (64, 40, 24)[g.lod], .141
        g.cyl((0, 0, -.25), 8.4, .5, 'stone', n=n)
        g.cyl((0, 0, -1.1), 3.4, 1.2, 'titanium', top=8.2, n=n)
        g.ring((0, 0, -.62), 8.25, .06, 'cyan')
        glass_band(g, 8.2, 1.05, 'garden-glass', gap, 2*pi-2*gap, n)
        g.ring((0, 0, 1.1), 8.2, .05, 'bronze', rotation=Matrix.Rotation(gap, 3, 'Z'), arc=2*pi-2*gap)
        posts = (24, 16, 8)[g.lod]
        for i in range(posts):
            a = gap+(2*pi-2*gap)*i/(posts-1)
            g.box((8.2*cos(a), 8.2*sin(a), .55), (.07, .07, 1.1), 'bronze', 0, angle=a)
        g.ring((0, 0, .12), 3.95, .12, 'graphite')
        g.ring((0, 0, .27), 3.95, .025, 'ivory')
        g.box((8.25, 0, -.15), (.5, 2.3, .3), 'stone', 0)
        for y in (-1.15, 1.15):
            g.box((8.25, y, .55), (.5, .05, 1.05), 'garden-glass', 0)
            g.box((8.25, y, 1.1), (.5, .08, .08), 'bronze', 0)
    elif kind == 'sky-lift':
        # Open lattice shaft (nothing blocks the view) with ties to the tower facade.
        # The boarding side (-Y) opens at the podium, the tower side (-X) at the deck.
        top = SKY_TRAVEL+3.5
        for x in (-1.45, 1.45):
            for y in (-1.45, 1.45): g.box((x, y, top/2), (.16, .16, top), 'bronze', 0)
        step = (4.8, 4.8, 9.6)[g.lod]
        corners = [(-1.45, -1.45), (1.45, -1.45), (1.45, 1.45), (-1.45, 1.45)]
        # Axis-aligned members are unbevelled boxes; only the diagonals need rotated beams.
        for i in range(1, int(top/step)+1):
            z = i*step
            for (ax, ay), (bx, by) in zip(corners, corners[1:]+corners[:1]):
                if ax == bx == -1.45 and SKY_TRAVEL-.3 < z < SKY_TRAVEL+3.4: continue
                g.box(((ax+bx)/2, (ay+by)/2, z), (abs(bx-ax)+.09, abs(by-ay)+.09, .09), 'titanium', 0)
            if g.lod < 2 and z+step <= top:
                g.beam((1.45, -1.45, z), (1.45, 1.45, z+step), .06, 'titanium')
                g.beam((-1.45, 1.45, z), (1.45, 1.45, z+step), .06, 'titanium')
        for z, reach in ((10, 2.45), (25, 3.55), (50, 4.45), (65, 5.35)):
            for y in (-1.45, 1.45): g.box((-1.45-reach/2, y, z), (reach, .2, .2), 'titanium', 0)
        g.box((0, 0, top+.3), (3.3, 3.3, .6), 'graphite')
        g.box((0, 0, top+.64), (1, 1, .08), 'cyan', 0)
        g.box((1.62, -1.62, 1.3), (.3, .3, .5), 'cyan', 0)
        g.part = 'cab'
        # Floor top 3 cm above the podium, so the parked cab never z-fights with it.
        g.box((0, 0, -.08), (2.6, 2.6, .22), 'titanium', 0)
        for x, y, w, d in ((1.28, 0, .05, 2.56), (0, 1.28, 2.56, .05)):
            g.box((x, y, .6), (w, d, 1.1), 'garden-glass', 0)
            g.box((x, y, 1.15), (max(w, .08), max(d, .08), .06), 'bronze', 0)
        for x in (-1.25, 1.25):
            for y in (-1.25, 1.25): g.box((x, y, 1.7), (.07, .07, 3.3), 'bronze', 0)
        g.box((0, 0, 3.42), (2.7, 2.7, .16), 'graphite')
        g.box((0, 0, 3.32), (2.2, 2.2, .03), 'ivory', 0)
        g.box((1.29, -.9, 1.3), (.04, .3, .4), 'cyan', 0)


def animate(root, asset):
    clips = ['open'] if asset in ('door','tram','service-cart') else ['operate'] if asset in ('lift','cooler','hologram',*LIVING_ASSETS[:-1]) else \
        [LANDMARK_CLIPS[asset]] if asset in LANDMARK_CLIPS else []
    parts = {o.get('component'): o for o in root.children}
    pivots = {'fan':(0,0,3.1),
              'manipulator':(.9,.7,1.3),'antenna':(0,0,6.1),'sculpture':(0,0,1.3),'vent':(0,0,5.05),'tube':(0,0,2.05),
              **LANDMARK_PIVOTS}
    for part, pos in pivots.items():
        if part in parts:
            obj=parts[part];obj.data.transform(Matrix.Translation(-Vector(pos)));obj.location=pos
    for part,obj in parts.items():
        if part=='structure': continue
        base=obj.location.copy();obj.animation_data_clear()
        for clip in clips:
            obj.rotation_euler=(0,0,0);obj.location=base
            for frame in range(1,50,4):
                t=(frame-1)/48;wave=sin(t*pi*2);side=-1 if part.endswith('_l') else 1
                obj.rotation_euler=(0,0,0);obj.location=base
                if clip=='open':
                    if asset=='door': obj.location.x=base.x+side*1.6*t
                    else: obj.location.y=base.y+1.7*t
                elif asset=='lift': obj.location.z=base.z+4*t
                elif part in ('fan','display'): obj.rotation_euler.z=2*pi*t
                elif part=='manipulator': obj.rotation_euler.z=wave*.55
                elif part=='antenna': obj.rotation_euler.z=wave*.7
                elif part=='sculpture': obj.rotation_euler.z=2*pi*t
                elif part=='parcel': obj.location.x=base.x+3.2*t
                elif part=='vent': obj.rotation_euler.x=.12+wave*.1
                # Landmarks: the turbine and the monument rings turn, the core
                # floats, the gateway band travels and the pod scanner sweeps.
                elif part=='turbine_rotor': obj.rotation_euler.z=2*pi*t
                elif part in ('ring_outer','ring_inner'): obj.rotation_euler.z=2*pi*t
                elif part=='ring_mid': obj.rotation_euler.z=-2*pi*t
                elif part=='monument_core':
                    obj.rotation_euler.y=2*pi*t;obj.location.z=base.z+sin(t*pi*2)*.3
                elif part=='light_band': obj.location.x=base.x-3.8+7.6*t
                elif part=='scanner': obj.rotation_euler.y=2*pi*t
                obj.keyframe_insert(data_path='rotation_euler',frame=frame)
                obj.keyframe_insert(data_path='location',frame=frame)
            action=obj.animation_data.action;action.name=asset+'.'+part+'.'+clip
            track=obj.animation_data.nla_tracks.new();track.name=clip
            track.strips.new(clip,1,action);track.mute=True
            obj.animation_data.action=None;obj.rotation_euler=(0,0,0);obj.location=base
    return clips


def navigation(asset):
    # Coordinates use exported glTF metres (Y up). These helpers are also kept as
    # named Blender empties so authors can inspect movement separately from art.
    if asset in LIVING_ASSETS: return living_navigation(asset)
    if asset in LANDMARK_ASSETS: return landmark_navigation(asset)
    if asset in HOVER_ASSETS: return hover_navigation(asset)
    data={'colliders':[], 'surfaces':[], 'portals':[]}
    if asset in ('floor','ceiling'):
        if asset=='floor': data['surfaces']=[{'rect':[-2,-2,2,2], 'height':0}]
    elif asset=='door':
        data['colliders']=[[-2,0,-.2,-1.6,4,.2],[1.6,0,-.2,2,4,.2]]
        data['portals']=[{'name':'entrance','width':3.2,'height':3.6,'animation':'open'}]
    elif asset=='lift':
        data['surfaces']=[{'rect':[-1.6,-1.6,1.6,1.6],'height':0,'component':'platform','travel':4}]
    elif asset in ('ramp','stairs'):
        data['surfaces']=[{'rect':[-1.5,-3,1.5,3],'from_height':0,'to_height':2,'axis':'+Z'}]
    elif asset=='bridge': data['surfaces']=[{'rect':[-1.8,-6,1.8,6],'height':0}]
    elif asset=='tram':
        data['surfaces']=[{'rect':[-.55,-3.6,.55,3.6],'height':.9}]
        data['portals']=[{'name':'boarding-left','position':[-1.4,.9,0]},{'name':'boarding-right','position':[1.4,.9,0]}]
    elif asset in ('wall','window'): data['colliders']=[[-2,0,-.15,2,4,.15]]
    elif asset=='railing': data['colliders']=[[-2,0,-.06,2,1.15,.06]]
    elif asset=='telescope': data['colliders']=[[-.42,0,-.42,.42,2.3,.42]]
    elif asset=='sky-deck':
        # Walking is an annulus around the crown plus the lift bridge; the disc itself is a solid below.
        data['colliders']=[[-8.3,-1.7,-8.3,8.3,0,8.3]]
        data['surfaces']=[{'rect':[-8,-8,8,8],'height':0,'inner':4.2,'outer':8,'bridge':[8,-1,8.5,1]}]
    elif asset=='sky-lift':
        data['colliders']=[[x-.1,0,z-.1,x+.1,SKY_TRAVEL+4.1,z+.1] for x in (-1.45,1.45) for z in (-1.45,1.45)]
        data['surfaces']=[{'rect':[-1.3,-1.3,1.3,1.3],'height':.03,'component':'cab','travel':SKY_TRAVEL}]
    elif asset=='station':
        data['colliders']=[[-4.5,3.69,-2,4.5,3.91,2]]+[[x-.075,0,-1.575,x+.075,3.8,-1.425] for x in (-4,4)]
        data['surfaces']=[{'rect':[-4.5,-2,4.5,2],'height':.3}]
    elif asset=='garden': data['colliders']=[[-2,0,-2,2,3.5,2]]
    elif asset=='quay-lantern': data['colliders']=[[-.34,0,-.34,.34,2.2,.34]]
    elif asset=='arcade': data['colliders']=[[-3.25,0,-1,-2.75,4.8,1],[2.75,0,-1,3.25,4.8,1],[-3.25,4.44,-1.2,3.25,4.925,1.2]]
    elif asset=='service-cart': data['colliders']=[[-1.5,0,-1.65,1.5,3.4,1.65]]
    elif asset in ('console','cargo','hologram','bench','charger','cooler','archive-shelf'):
        size={'console':(.85,.6,.5),'cargo':(.9,.6,.65),'hologram':(1.3,1.25,1.3),'bench':(1.5,.75,.4),'charger':(.4,1.2,.3),'cooler':(1.5,1.5,1.25),'archive-shelf':(1.25,1.75,.5)}[asset]
        x,y,z=size;data['colliders']=[[-x,0,-z,x,y*2,z]]
    return data


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    scene=bpy.context.scene;scene.render.fps=24;scene.frame_start=1;scene.frame_end=49
    collection=bpy.data.collections.new('AURAGO_WORLD_2');scene.collection.children.link(collection)
    mats=robot_materials(materials()); entries=[]; roots=[]
    glass=mats['glass'].copy();glass.name='city.garden-glass';glass.diffuse_color=(.18,.42,.4,.2)
    glass.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.18,.42,.4,.2)
    glass.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.2
    glass.surface_render_method='DITHERED';mats['garden-glass']=glass
    lantern=mats['warm'].copy();lantern.name='city.lantern-glow'
    lantern.diffuse_color=(1.0,.62,.28,1)
    lantern_bsdf=lantern.node_tree.nodes['Principled BSDF']
    lantern_bsdf.inputs['Base Color'].default_value=(1.0,.62,.28,1)
    lantern_bsdf.inputs['Emission Color'].default_value=(1.0,.58,.24,1)
    lantern_bsdf.inputs['Emission Strength'].default_value=2.4
    mats['lantern-glow']=lantern
    factories={k:(lambda g,k=k:module(g,k)) for k in ['arcade','bridge','stairs','ramp','garden','quay','floor','wall','ceiling','window','door','lift','railing']}
    factories.update({k:(lambda g,k=k:furnishing(g,k)) for k in ['tram','station','service-cart','pad','console','hologram','charger','cargo','cooler','bench','archive-shelf','quay-lantern']})
    factories.update({'robot-'+k:None for k in ROBOT_KINDS})
    factories.update({k:(lambda g,k=k:build_living(g,k)) for k in LIVING_ASSETS})
    factories.update({k:(lambda g,k=k:build_landmark(g,k)) for k in LANDMARK_ASSETS})
    factories.update({k:(lambda g,k=k:lookout(g,k)) for k in ['telescope','sky-deck','sky-lift']})
    factories.update({k:None for k in HOVER_ASSETS})
    for asset,factory in factories.items():
        entry={'id':asset,'lods':[], 'navigation':navigation(asset)}
        robot=asset.startswith('robot-');hover=asset in HOVER_ASSETS;rigged=robot or hover;signature=None
        for lod in range(3):
            if robot:
                # Residents are articulated: a real parent hierarchy, keyed by the gait solver.
                root=create_robot_asset(asset,asset[6:],lod,collection,mats);clips=animate_robot(root,asset[6:])
                if lod==0: entry['motion_bounds']=motion_bounds_tree(root,clips)
            elif hover: root=create_hover_asset(asset,lod,collection,mats);clips=animate_hover(root)
            else: root=create_asset(asset,factory,lod,collection,mats);clips=animate(root,asset)
            for kind,items in entry['navigation'].items():
                for i,item in enumerate(items):
                    marker=bpy.data.objects.new(f'nav_{kind}_{i}',None);collection.objects.link(marker);marker.parent=root
                    marker['component']=f'nav_{kind}_{i}';marker['navigation']=json.dumps(item,sort_keys=True);marker.empty_display_type='CUBE';marker.empty_display_size=.4
            bpy.ops.object.select_all(action='DESELECT');root.select_set(True)
            for obj in root.children_recursive: obj.select_set(True)
            bpy.context.view_layer.objects.active=root;bpy.context.view_layer.update()
            bounds,triangles=bounds_and_triangles_tree(root) if rigged else bounds_and_triangles(root)
            output=OUT/f'{asset}.lod{lod}.glb'
            # Resident clips are keyed on every frame but exported every second frame (smaller files).
            bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',use_selection=True,
                export_animations=bool(clips),export_animation_mode='NLA_TRACKS',export_nla_strips_merged_animation_name='Animation',
                export_extras=True,export_yup=True,export_cameras=False,export_lights=False,**({'export_frame_step':2} if robot else {}))
            data=output.read_bytes();jlen=struct.unpack_from('<I',data,12)[0];doc=json.loads(data[20:20+jlen])
            for n in doc.get('nodes',[]): n['name']=n.get('extras',{}).get('component',n.get('extras',{}).get('asset_id',n.get('name')))
            if rigged:
                # Stable mesh names (the runtime swaps LODs per mesh name) and identical, ordered
                # material lists per part at every LOD: one draw call per part x material.
                for n in doc['nodes']:
                    if 'mesh' in n: doc['meshes'][n['mesh']]['name']=asset+'.'+n['name']
                current={n['name']:[doc['materials'][p['material']]['name'] for p in doc['meshes'][n['mesh']]['primitives']] for n in doc['nodes'] if 'mesh' in n}
                if signature is None: signature=current
                assert current==signature,(asset,lod,'material lists differ between LODs')
                assert all(len(v)<=3 for v in current.values()) and len({m for v in current.values() for m in v})<=9,(asset,current)
            payload=json.dumps(doc,separators=(',',':'),sort_keys=True).encode();payload+=b' '*(-len(payload)%4);tail=data[20+jlen:]
            data=struct.pack('<III',0x46546c67,2,20+len(payload)+len(tail))+struct.pack('<II',len(payload),0x4e4f534a)+payload+tail
            output.write_bytes(data)
            actual=sorted(a['name'] for a in doc.get('animations',[]))
            assert set(clips)==set(actual),(asset,clips,actual)
            entry['lods'].append({'level':lod,'file':output.name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'bounds':bounds,'triangles':triangles})
            if asset not in SHIPPED:  # the manifest keeps the numbers only
                output.unlink()
                for key in ('file','bytes','sha256'): del entry['lods'][-1][key]
            entry['animations']=actual;entry['components']=[o.get('component') for o in root.children_recursive]
            if lod==0: roots.append(root)
            else:
                for o in list(root.children_recursive): bpy.data.objects.remove(o,do_unlink=True)
                bpy.data.objects.remove(root,do_unlink=True)
        entries.append(entry);print('WORLD2',asset)
    manifest={'schema_version':2,'version':'2.4.0','license':'MIT','units':'metres','up_axis':'Y','front_axis':'Z',
              'generator':'Blender '+bpy.app.version_string,'assets':entries,
              'sources':{name:hashlib.sha256((ROOT/'assets/system-world'/name).read_bytes().replace(b'\r\n',b'\n')).hexdigest() for name in ['build_city.py','build_expansion.py','living_assets.py','landmark_assets.py','robot_assets.py','hover_assets.py']}}
    (OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8',newline='\n')
    (OUT/'LICENSE.txt').write_text((ROOT/'LICENSE').read_text(encoding='utf8'),encoding='utf8')
    for i,root in enumerate(roots): root.location=((i%5)*16,(i//5)*16,0)
    source=ROOT/'assets/system-world/production';source.mkdir(exist_ok=True)
    bpy.data.libraries.write(str(source/'aurago-world-2.blend'),{scene},compress=True)
    total=sum(p.stat().st_size for p in (ROOT/'ui/3d/system-world').rglob('*') if p.is_file())
    print('WORLD2_COMPLETE',len(entries),total)


if __name__=='__main__': build()

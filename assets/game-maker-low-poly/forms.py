"""Section modelling in the pack's +Y up, +Z forward coordinates (MIT)."""
from math import cos, sin, tau
from mathutils import Vector


def loft(g, sections, paint, sides=10, axis='Y', material=0, flat=1):
    """Closed hull from (station, half width, half depth, offset) sections.

    Each band can have its own colour. A superellipse exponent below one
    gives squared shoulders without introducing bevels on every face.
    """
    def power(x):
        return (-1 if x < 0 else 1) * abs(x)**flat
    def point(row, j):
        pos, rx, ry, offset = row
        x = rx * power(cos(j*tau/sides))
        y = offset + ry * power(sin(j*tau/sides))
        return (x, pos, y) if axis == 'Y' else (x, y, pos)
    rings = [[point(row, j) for j in range(sides)] for row in sections]
    colors = [paint]*(len(rings)-1) if isinstance(paint, str) else paint
    assert len(colors) == len(rings)-1
    verts = sum(rings, [])
    faces = [tuple(reversed(range(sides)))]
    for i in range(len(rings)-1):
        for j in range(sides):
            a = i*sides+j
            b = i*sides+(j+1)%sides
            faces.append((a,b,b+sides,a+sides))
    faces.append(tuple(range(len(verts)-sides, len(verts))))
    g.add(verts, faces, colors[0], material=material)
    from geometry import color
    palette = g.parts[g.part]['colors']
    palette[-len(faces):] = [color(colors[0])] + [color(c) for c in colors for _ in range(sides)] + [color(colors[-1])]


def cord(g, points, radius, paint, sides=5):
    for a,b in zip(points,points[1:]):
        if (Vector(b)-Vector(a)).length > .00001:
            g.cylinder(a,b,radius,paint,sides=sides)


def vane(g, points, across, widths, paint, ridge=.1):
    """Fold a tapering ribbon along its central spine."""
    v=[]
    for p,w in zip(points,widths):
        p=Vector(p)
        v.extend((p-across*w, p+Vector((0,w*ridge,0)), p+across*w))
    faces=[]
    for i in range(0,len(v)-3,3):
        faces.extend([(i,i+1,i+4,i+3),(i+1,i+2,i+5,i+4)])
    g.add(v,faces,paint)

' EISENFLUT - kit.bas: mesh building blocks (boxes with taper and chamfer, prisms, lathes, tubes), vertex colours,
' box-projected hull UVs (1 texture tile = 4 m) and the generated armour and glow textures. KitPose turns and moves
' everything that follows; KitGlow switches to glow-palette UVs for emissive batches (finish them with KitPalette).
Import state
Import maths
Public Dim texHull, texHullN, texHullR As Integer ' panel lines, rivets and wear: colour, normal and roughness
Public Dim texPal As Integer ' glow palette, 8 columns, use GlowU(colour) as u and 0.5 as v
Dim px(63), py(63), pz(63) As Double : Dim np, hbn As Integer : Dim glowC As Integer = -1 : Dim posed As Boolean
Dim m00, m01, m02, m10, m11, m12, m20, m21, m22, tx, ty, tz As Double
Dim hb() As Single ' panel height
Dim sb() As Single ' panel shade

' KitInit paints the shared textures; the tiny world gets tiny ones.
Public Sub KitInit()
    Dim im, x, y As Integer : im = CreateImage(64, 4)
    For y = 0 To 3
        For x = 0 To 63 : SetPixel im, x, y, GlowRGB(x \ 8) : Next
    Next
    texPal = CreateTexture(im) : FreeImage im : MakeHull If(tiny, 32, 512)
End Sub
Public Function GlowRGB(c As Integer) As Integer
    Dim warm As Integer = If(c = G_AMBER, RGB(255, 168, 40), If(c = G_RED, RGB(255, 46, 14), If(c = G_ORANGE, RGB(255, 96, 12), RGB(255, 246, 232))))
    Return If(c = G_CYAN, RGB(40, 210, 255), If(c = G_VIOLET, RGB(170, 70, 255), If(c = G_GREEN, RGB(70, 255, 120), If(c = G_BLUE, RGB(46, 96, 255), warm))))
End Function
Public Function GlowU(c As Integer) As Double
    Return (c + 0.5) / 8
End Function

' KitPose: later points are turned like RotateEntity(pitch, yaw, roll) and then moved to x, y, z.
Public Sub KitPose(x As Double, y As Double, z As Double, pitch As Double, yaw As Double, roll As Double)
    Dim cx As Double = CosR(pitch * D2R) : Dim sx As Double = SinR(pitch * D2R) : Dim cy As Double = CosR(yaw * D2R) : Dim sy As Double = SinR(yaw * D2R)
    Dim cz As Double = CosR(roll * D2R) : Dim sz As Double = SinR(roll * D2R) : m00 = cy * cz + sy * sx * sz : m01 = sy * sx * cz - cy * sz : m02 = sy * cx
    m10 = cx * sz : m11 = cx * cz : m12 = -sx : m20 = cy * sx * sz - sy * cz : m21 = sy * sz + cy * sx * cz : m22 = cy * cx : tx = x : ty = y : tz = z : posed = True
End Sub
' KitReset ends pose and glow mode.
Public Sub KitReset()
    posed = False : glowC = -1
End Sub
' KitGlow c >= 0: later faces carry the UV of glow colour c; -1: hull UVs again.
Public Sub KitGlow(c As Integer)
    glowC = c
End Sub

' One vertex with pose and colour.
Function V(m As Integer, x As Double, y As Double, z As Double, u As Double, w As Double, col As Integer) As Integer
    Dim i As Integer
    If posed Then
        i = AddVertex(m, m00 * x + m01 * y + m02 * z + tx, m10 * x + m11 * y + m12 * z + ty, m20 * x + m21 * y + m22 * z + tz, u, w)
    Else
        i = AddVertex(m, x, y, z, u, w)
    End If
    VertexColor m, i, col
    Return i
End Function

' KitP collects a corner for the next face, an outline point (x, y) for KitPrism or (radius, height) for KitLathe.
Public Sub KitP(x As Double, y As Double, Optional z As Double = 0)
    px(np) = x : py(np) = y : pz(np) = z : np += 1
End Sub

' KitFace emits the KitP points as one flat convex polygon that faces away from the point rx, ry, rz.
Public Sub KitFace(m As Integer, col As Integer, rx As Double, ry As Double, rz As Double)
    Dim i, j, a, last, first, axis As Integer : Dim nx, ny, nz, cx, cy, cz, u, w, x, y, z, s As Double
    For i = 0 To np - 1
        j = (i + 1) Mod np : nx += (py(i) - py(j)) * (pz(i) + pz(j)) : ny += (pz(i) - pz(j)) * (px(i) + px(j)) : nz += (px(i) - px(j)) * (py(i) + py(j))
        cx += px(i) : cy += py(i) : cz += pz(i)
    Next
    Dim flip As Boolean = nx * (cx / np - rx) + ny * (cy / np - ry) + nz * (cz / np - rz) < 0 : s = If(flip, -1.0, 1.0) : x = nx * s : y = ny * s : z = nz * s
    If posed Then
        x = (m00 * nx + m01 * ny + m02 * nz) * s : y = (m10 * nx + m11 * ny + m12 * nz) * s : z = (m20 * nx + m21 * ny + m22 * nz) * s
    End If
    axis = If(Abs(y) >= Abs(x) And Abs(y) >= Abs(z), 1, If(Abs(x) >= Abs(z), 0, 2)) : s = If(If(axis = 0, x, If(axis = 1, y, z)) < 0, -0.25, 0.25)
    For i = 0 To np - 1
        x = px(i) : y = py(i) : z = pz(i)
        If posed Then
            u = m00 * x + m01 * y + m02 * z + tx : w = m10 * x + m11 * y + m12 * z + ty : z = m20 * x + m21 * y + m22 * z + tz : x = u : y = w
        End If
        u = If(axis = 0, -s * z, If(axis = 1, x * 0.25, s * x)) : w = If(axis = 1, -s * z, y * 0.25)
        If glowC >= 0 Then
            u = GlowU(glowC) : w = 0.5
        End If
        a = V(m, px(i), py(i), pz(i), u, w, col)
        If i = 0 Then first = a
        If i >= 2 Then
            If flip Then AddTriangle m, first, a, last Else AddTriangle m, first, last, a
        End If
        last = a
    Next
    np = 0
End Sub

' Box adds a box around cx, cy, cz with flat faces. taper scales the +Y face in x and z, bevel chamfers all edges.
Public Sub Box(m As Integer, cx As Double, cy As Double, cz As Double, sx As Double, sy As Double, sz As Double, color As Integer, Optional taper As Double = 1, Optional bevel As Double = 0)
    Dim a, i, k, s, t, e1, e2 As Integer : Dim bv As Double = Min(bevel, Min(sx * taper, Min(sy, sz * taper)) * 0.45)
    For a = 0 To 2
        For s = 0 To 1
            For t = 0 To 3
                i = If(t = 1 Or t = 2, 1, 0) + 2 * (t \ 2) : i = If(a = 0, s + 2 * i, If(a = 1, (i And 1) + 2 * s + 2 * (i And 2), i + 4 * s))
                Corner i, a, cx, cy, cz, sx, sy, sz, taper, bv
            Next
            KitFace m, color, cx, cy, cz
        Next
    Next
    If bv <= 0 Then Exit Sub
    For a = 0 To 2
        e1 = If(a = 0, 1, 0) : e2 = If(a = 2, 1, 2)
        For s = 0 To 3
            i = If(s And 1, 1 << e1, 0) + If(s And 2, 1 << e2, 0) : k = i + (1 << a) : Corner i, e1, cx, cy, cz, sx, sy, sz, taper, bv
            Corner k, e1, cx, cy, cz, sx, sy, sz, taper, bv : Corner k, e2, cx, cy, cz, sx, sy, sz, taper, bv : Corner i, e2, cx, cy, cz, sx, sy, sz, taper, bv
            KitFace m, color, cx, cy, cz
        Next
    Next
    For i = 0 To 7
        For a = 0 To 2 : Corner i, a, cx, cy, cz, sx, sy, sz, taper, bv : Next
        KitFace m, color, cx, cy, cz
    Next
End Sub
' Corner i (bit 0 x, 1 y, 2 z) as it lies on the face across the given axis.
Sub Corner(i As Integer, axis As Integer, cx As Double, cy As Double, cz As Double, sx As Double, sy As Double, sz As Double, taper As Double, bv As Double)
    Dim k As Double = If(i And 2, taper, 1.0) : Dim x As Double = sx * 0.5 * k - If(axis = 0, 0.0, bv) : Dim y As Double = sy * 0.5 - If(axis = 1, 0.0, bv)
    Dim z As Double = sz * 0.5 * k - If(axis = 2, 0.0, bv) : KitP cx + If(i And 1, x, -x), cy + If(i And 2, y, -y), cz + If(i And 4, z, -z)
End Sub
' Quad adds two triangles for four vertices in anticlockwise order.
Public Sub Quad(m As Integer, a As Integer, b As Integer, c As Integer, d As Integer)
    AddTriangle m, a, b, c : AddTriangle m, a, c, d
End Sub

' KitPrism extrudes the convex KitP outline along Z from z0 to z1; inset > 0 bevels both end faces.
Public Sub KitPrism(m As Integer, z0 As Double, z1 As Double, color As Integer, Optional inset As Double = 0)
    Dim ox(31), oy(31), cx, cy, l, k, za, zb, ka, kb As Double : Dim i, j, s As Integer : Dim n As Integer = np : np = 0
    For i = 0 To n - 1 : ox(i) = px(i) : oy(i) = py(i) : cx += px(i) / n : cy += py(i) / n : Next
    For i = 0 To n - 1 : l += Sqr((ox(i) - cx) * (ox(i) - cx) + (oy(i) - cy) * (oy(i) - cy)) / n : Next
    k = If(inset > 0, Max(0.2, 1 - inset / Max(0.01, l)), 1.0) : Dim lo As Double = Min(z0, z1) : Dim hi As Double = Max(z0, z1) : Dim mid As Double = (lo + hi) / 2
    Dim bz As Double = Min(inset, (hi - lo) * 0.45)
    For s = 0 To If(inset > 0, 2, 0)
        za = If(s = 0, lo + bz, If(s = 1, lo, hi - bz)) : zb = If(s = 0, hi - bz, If(s = 1, lo + bz, hi)) : ka = If(s = 1, k, 1.0) : kb = If(s = 2, k, 1.0)
        For i = 0 To n - 1
            j = (i + 1) Mod n : KitP cx + (ox(i) - cx) * ka, cy + (oy(i) - cy) * ka, za : KitP cx + (ox(j) - cx) * ka, cy + (oy(j) - cy) * ka, za
            KitP cx + (ox(j) - cx) * kb, cy + (oy(j) - cy) * kb, zb : KitP cx + (ox(i) - cx) * kb, cy + (oy(i) - cy) * kb, zb : KitFace m, color, cx, cy, mid
        Next
    Next
    For s = 0 To 1
        For i = 0 To n - 1 : KitP cx + (ox(i) - cx) * k, cy + (oy(i) - cy) * k, If(s = 0, lo, hi) : Next
        KitFace m, color, cx, cy, mid
    Next
End Sub

' KitLathe turns the KitP profile (radius, height; bottom to top, outside right) round the Y axis at cx, cy, cz.
Public Sub KitLathe(m As Integer, cx As Double, cy As Double, cz As Double, n As Integer, color As Integer, Optional smooth As Boolean = False)
    Dim rr(31), hh(31) As Double : Dim i, k As Integer : Dim cnt As Integer = np : np = 0
    For i = 0 To cnt - 1 : rr(i) = px(i) : hh(i) = py(i) : Next
    For k = 0 To cnt - 2 : Ring m, cx, cy + hh(k), cz, 0, 1, 0, 1, 0, 0, 0, 0, -1, rr(k), rr(k + 1), hh(k + 1) - hh(k), n, color, smooth : Next
End Sub

' One band between two rings on the frame (axis d, sides u and v): radius ra at the start, rb after ln.
Sub Ring(m As Integer, x As Double, y As Double, z As Double, dx As Double, dy As Double, dz As Double, ux As Double, uy As Double, uz As Double, vx As Double, vy As Double, vz As Double, ra As Double, rb As Double, ln As Double, n As Integer, color As Integer, smooth As Boolean)
    Dim i, a, b, last0, last1 As Integer : Dim c, s, ex, ey, ez, fx, fy, fz, tu, t1, mx, my, mz, no, na, w As Double : Dim bx As Double = x + dx * ln
    Dim by As Double = y + dy * ln : Dim bz As Double = z + dz * ln : Dim wraps As Double = Max(1, CInt(6.2832 * Max(ra, rb) * 0.25))
    Dim slant As Double = Max(0.0001, Sqr(ln * ln + (ra - rb) * (ra - rb)))
    For i = 0 To n
        c = CosR(i * 6.28318530718 / n) : s = SinR(i * 6.28318530718 / n) : fx = ux * c + vx * s : fy = uy * c + vy * s : fz = uz * c + vz * s
        If smooth Then
            tu = If(glowC >= 0, GlowU(glowC), i * wraps / n) : t1 = If(glowC >= 0, 0.5, slant * 0.25)
            a = V(m, x + fx * ra, y + fy * ra, z + fz * ra, tu, If(glowC >= 0, 0.5, 0.0), color) : b = V(m, bx + fx * rb, by + fy * rb, bz + fz * rb, tu, t1, color)
            If i > 0 AndAlso ra > 0.0001 Then AddTriangle m, last0, a, b
            If i > 0 AndAlso rb > 0.0001 Then AddTriangle m, last0, b, last1
            last0 = a : last1 = b
        ElseIf i > 0 Then
            KitP x + ex * ra, y + ey * ra, z + ez * ra
            If ra > 0.0001 Then KitP x + fx * ra, y + fy * ra, z + fz * ra
            If rb > 0.0001 Then KitP bx + fx * rb, by + fy * rb, bz + fz * rb
            KitP bx + ex * rb, by + ey * rb, bz + ez * rb
            ' the reference point lies inside along the outward normal of the profile segment
            mx = (ex + fx) * 0.5 : my = (ey + fy) * 0.5 : mz = (ez + fz) * 0.5 : no = ln / slant : na = (ra - rb) / slant : w = (ra + rb) / 2
            KitFace m, color, (x + bx) / 2 + mx * (w - no) - dx * na, (y + by) / 2 + my * (w - no) - dy * na, (z + bz) / 2 + mz * (w - no) - dz * na
        End If
        ex = fx : ey = fy : ez = fz
    Next
End Sub

' Tube adds a cylinder or cone from one point to another with n sides and the radii r1 and r2; closed ends.
Public Sub Tube(m As Integer, x1 As Double, y1 As Double, z1 As Double, x2 As Double, y2 As Double, z2 As Double, r1 As Double, r2 As Double, n As Integer, color As Integer, Optional smooth As Boolean = False)
    Dim i, e As Integer : Dim dx As Double = x2 - x1 : Dim dy As Double = y2 - y1 : Dim dz As Double = z2 - z1 : Dim ln As Double = Sqr(dx * dx + dy * dy + dz * dz)
    If ln < 0.0001 Then Exit Sub
    dx /= ln : dy /= ln : dz /= ln : Dim ux, uy, uz, l, a, r As Double
    If Abs(dy) < 0.99 Then
        ux = -dz : uz = dx
    Else
        uy = dz : uz = -dy
    End If
    l = Sqr(ux * ux + uy * uy + uz * uz) : ux /= l : uy /= l : uz /= l : Dim vx As Double = dy * uz - dz * uy : Dim vy As Double = dz * ux - dx * uz
    Dim vz As Double = dx * uy - dy * ux : Ring m, x1, y1, z1, dx, dy, dz, ux, uy, uz, vx, vy, vz, r1, r2, ln, n, color, smooth
    For e = 0 To 1
        r = If(e = 0, r1, r2)
        If r > 0.0001 Then
            For i = 0 To n - 1
                a = i * 6.28318530718 / n
                KitP x1 + dx * ln * e + (ux * CosR(a) + vx * SinR(a)) * r, y1 + dy * ln * e + (uy * CosR(a) + vy * SinR(a)) * r, z1 + dz * ln * e + (uz * CosR(a) + vz * SinR(a)) * r
            Next
            KitFace m, color, (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2
        End If
    Next
End Sub

' Hull gives a mesh the painted metal look with panel relief.
Public Sub Hull(e As Integer, metal As Double, rough As Double)
    EntityTexture e, texHull, "color" : EntityTexture e, texHullN, "normal" : EntityTexture e, texHullR, "roughness" : EntityPBR e, metal, Min(1.0, rough * 1.35)
End Sub
' KitPalette lights a mesh built with KitGlow: every face shines in its own palette colour.
Public Sub KitPalette(e As Integer, power As Double)
    EntityColor e, 0 : EntityTexture e, texPal, "emissive" : EntityEmissive e, RGB(255, 255, 255), power : EntityShadow e, False, False
End Sub
' Glow makes a whole mesh shine in one palette colour.
Public Sub Glow(e As Integer, c As Integer, power As Double)
    EntityColor e, 0 : EntityEmissive e, GlowRGB(c), power : EntityShadow e, False, False
End Sub

' Rectangle (round: disc inside it) on the panel buffers, wrapped so that the tile repeats.
Sub Paint(x0 As Integer, y0 As Integer, w As Integer, h As Integer, ht As Double, shade As Double, Optional round As Boolean = False)
    Dim x, y, i As Integer
    For y = 0 To h - 1
        For x = 0 To w - 1
            If round AndAlso (2 * x - w + 1) * (2 * x - w + 1) + (2 * y - h + 1) * (2 * y - h + 1) > w * h Then Continue For
            i = ((y0 + y) And (hbn - 1)) * hbn + ((x0 + x) And (hbn - 1)) : hb(i) = CSng(ht) : sb(i) = CSng(shade)
        Next
    Next
End Sub

' One armour panel: seam, lit edge, rivets and at most one detail (hatch, vent, box, chevrons, stencil).
Sub Plate(x As Integer, y As Integer, w As Integer, h As Integer)
    Dim i, k As Integer : Dim sh As Double = 0.86 + 0.12 * Rn()
    If Rn() < 0.12 Then sh -= 0.16
    Paint x, y, w, h, 0.2, 0.46 : Paint x + 1, y + 1, w - 2, h - 2, 0.55, 1.08 : Paint x + 3, y + 3, w - 5, h - 5, 0.68, sh
    For i = 8 To w - 8 Step 14
        Paint x + i - 2, y + 5, 5, 5, 0.95, sh * 1.12, True
        If h > 36 Then Paint x + i - 2, y + h - 9, 5, 5, 0.95, sh * 1.12, True
    Next
    If w < 44 Or h < 44 Then Exit Sub
    Dim bx As Integer = x + 14 + CInt(Int(Rn() * (w - 42))) : Dim by As Integer = y + 14 + CInt(Int(Rn() * (h - 42)))
    Select Case CInt(Int(Rn() * 5))
        Case 0
            Paint bx, by, 29, 29, 0.3, 0.5, True : Paint bx + 2, by + 2, 25, 25, 0.9, sh * 1.04, True : Paint bx + 7, by + 7, 15, 15, 0.7, sh * 0.9, True
            For k = 0 To 7 : Paint bx + 13 + CInt(10 * CosR(k * 0.785)), by + 13 + CInt(10 * SinR(k * 0.785)), 3, 3, 1, 0.6 : Next
            Paint bx + 9, by + 13, 11, 3, 1, 0.55
        Case 1
            Paint bx, by, 28, 24, 0.35, 0.62
            For k = 2 To 20 Step 5 : Paint bx + 2, by + k, 24, 3, 0.62, 0.95 : Paint bx + 2, by + k + 3, 24, 2, 0.0, 0.2 : Next
        Case 2
            Paint bx, by, 28, 20, 0.45, 0.5 : Paint bx + 1, by + 1, 26, 18, 1.0, sh * 1.1 : Paint bx + 4, by + 5, 12, 2, 0.8, 0.4 : Paint bx + 4, by + 10, 18, 2, 0.8, 0.4
        Case 3
            For k = 0 To 9
                For i = 0 To 37 : Paint bx - 6 + i, by + k, 1, 1, 0.68, If(((i + k) \ 6) Mod 2 = 0, 0.24, 1.12) : Next
            Next
    End Select
End Sub

' Splits the tile into panels, scratches it and bakes colour (with dirt streaks), normal and roughness.
Sub MakeHull(n As Integer)
    Dim x, y, i, k, c, im, imN, imR, sp, w, h As Integer : Dim qx(63), qy(63), qw(63), qh(63), lut(1023) As Integer : Dim s, t, d, a, gx, gy, l As Double : hbn = n
    ReDim hb(n * n - 1) : ReDim sb(n * n - 1)
    For i = 0 To 1023 ' textures are read as sRGB, so normal and roughness values are pre-encoded
        a = i / 1023.0 : lut(i) = CInt(255 * If(a <= 0.0031308, 12.92 * a, 1.055 * a ^ 0.41667 - 0.055))
    Next
    Reseed 4471 : qw(0) = n : qh(0) = n : sp = 1
    Do While sp > 0
        sp -= 1 : x = qx(sp) : y = qy(sp) : w = qw(sp) : h = qh(sp)
        If sp < 60 AndAlso (w > 170 Or h > 150 Or ((w > 90 Or h > 70) AndAlso Rn() < 0.7)) Then
            qx(sp + 1) = x : qy(sp + 1) = y : qw(sp + 1) = w : qh(sp + 1) = h
            If w * 4 > h * 5 Then
                k = CInt(w * RnR(0.3, 0.7)) : qx(sp + 1) = x + k : qw(sp + 1) = w - k : qw(sp) = k
            Else
                k = CInt(h * RnR(0.3, 0.7)) : qy(sp + 1) = y + k : qh(sp + 1) = h - k : qh(sp) = k
            End If
            sp += 2
        Else
            Plate x, y, w, h
        End If
    Loop
    For i = 1 To If(tiny, 4, 260) ' scratches down to bright metal
        x = CInt(Int(Rn() * n)) : y = CInt(Int(Rn() * n)) : a = RnR(-0.6, 0.6) : t = RnR(1.1, 1.3)
        For k = 0 To CInt(Int(RnR(2, If(i < 200, 9.0, 34.0)))) : sb(((y + CInt(k * a)) And (n - 1)) * n + ((x + k) And (n - 1))) = CSng(t) : Next
    Next
    im = CreateImage(n, n) : imN = CreateImage(n, n) : imR = CreateImage(n, n)
    For x = 0 To n - 1
        s = 0
        For k = 0 To 2 * n - 1 ' dirt runs downward from seams; two rounds so that it wraps
            y = k And (n - 1) : i = y * n + x : s *= 0.955
            If hb(i) < 0.3 AndAlso Hash2(x \ 2, y, 5) < 0.3 Then s = Max(s, 0.16 + 0.24 * Hash2(x \ 3, y \ 7, 6))
            If k < n Then Continue For
            d = Noise2(x * 8.0 / n, y * 8.0 / n, 3) * 0.6 + Noise2(x * 32.0 / n, y * 32.0 / n, 4) * 0.4
            t = Clamp(222 * (sb(i) * (0.9 + 0.14 * d) * (1 - s * d) + (Hash2(x, y, 7) - 0.5) * 0.05), 0, 255) : a = Clamp((d - 0.45) * 2, 0, 1) * 10
            SetPixel im, x, y, RGB(CInt(t), CInt(Max(0.0, t - a * 0.4)), CInt(Max(0.0, t - a)))
            gx = (hb(y * n + ((x - 1) And (n - 1))) - hb(y * n + ((x + 1) And (n - 1)))) * 1.3
            gy = (hb(((y + 1) And (n - 1)) * n + x) - hb(((y - 1) And (n - 1)) * n + x)) * 1.3 : l = 0.5 / Sqr(gx * gx + gy * gy + 1)
            SetPixel imN, x, y, RGB(lut(CInt((0.5 + gx * l) * 1023)), lut(CInt((0.5 + gy * l) * 1023)), lut(CInt((0.5 + l) * 1023)))
            c = lut(CInt(Clamp(0.55 + 0.45 * d + s * 0.6 - If(sb(i) > 1.09, 0.3, 0.0), 0.15, 1) * 1023)) : SetPixel imR, x, y, RGB(c, c, c)
        Next
    Next
    texHull = CreateTexture(im) : texHullN = CreateTexture(imN) : texHullR = CreateTexture(imR) : FreeImage im : FreeImage imN : FreeImage imR : ReDim hb(0) : ReDim sb(0)
End Sub

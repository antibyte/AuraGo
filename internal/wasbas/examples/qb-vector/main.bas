'$DIALECT: QB
' qb-vector: a ring of flat-shaded cubes over a synthwave floor (P4c L2b).
' Every frame redraws the sky as LINE ... BF rows recoloured by 55 PALETTE
' calls, a slit sun, a perspective checkerboard that scrolls toward you and
' up to 16 spinning cubes: back faces are culled by their normals, the rest
' sorted far to near and filled as one BF span per row. Keys: + and - set
' the cube count (4-16), Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB FillPoly (col)
DECLARE SUB Edge (x1, y1, x2, y2)
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED qx(3), qy(3), lo(199), hi(199)
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM s(255), fv(5, 3), sunw(59), fz(89), vsx(127), vsy(127), ax(2), ay(2), az(2)
DIM fk(47), ff(47), fc(47), ord(47)
DIM fd(47) AS LONG

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' The six faces of a cube (+x, -x, +y, -y, +z, -z), four corners each in
' order around the face; corner i lies at -1 or +1 by bits 1, 2 and 4 of i
FOR f = 0 TO 5
    FOR j = 0 TO 3
        READ fv(f, j)
    NEXT j
NEXT f
' The sun's half widths for rows 50-109, and the floor depth of row 110 + d
FOR i = 0 TO 59
    sunw(i) = CINT(SQR(3600 - (60 - i) * (60 - i)))
NEXT i
FOR d = 4 TO 89
    fz(d) = 4096 \ d
NEXT d

SCREEN 13
' 56-63 the sun, yellow to pink; 64-191 eight cube hues in 16 shades each;
' 192-223 the two floor tiles in 16 distances; 224 the haze; 255 the HUD
FOR j = 0 TO 7
    PALETTE 56 + j, 65536 * (j * 5) + 256& * (56 - j * 7) + 63
NEXT j
FOR h = 0 TO 7
    READ hr, hg, hb
    FOR sh = 0 TO 15
        PALETTE 64 + h * 16 + sh, 65536 * (hb * (sh + 1) \ 16) + 256& * (hg * (sh + 1) \ 16) + hr * (sh + 1) \ 16
    NEXT sh
NEXT h
FOR sh = 0 TO 15
    PALETTE 192 + sh, 65536 * (14 + sh) + 256& * (sh \ 4) + 6 + sh
    PALETTE 208 + sh, 65536 * (40 + sh) + 256& * (4 + sh) + 30 + sh * 2
NEXT sh
PALETTE 224, 65536 * 44 + 256& * 10 + 40
PALETTE 255, &H3F3F3F

detail = 2: hud = -1
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN tick = (tick + 1) AND 1023
    nc = 4 * detail

    ' The sky: 55 colours whose red pulses with a slow sine, two rows each
    pulse = (s((tick * 2) AND 255) + 127) \ 32
    FOR i = 0 TO 54
        PALETTE 1 + i, 65536 * (22 + i * 20 \ 54) + 256& * (2 + i * 6 \ 54) + 6 + i * (40 + pulse) \ 54
    NEXT i
    FOR y = 0 TO 109
        LINE (0, y)-(319, y), 1 + y \ 2, BF
    NEXT y
    ' The sun: a disc of radius 60 on the horizon, cut by slits that widen
    ' toward the horizon and drift down
    FOR i = 0 TO 59
        y = 50 + i
        slit = (y + 256 - tick \ 4) AND 7
        IF slit >= i \ 10 THEN LINE (160 - sunw(i), y)-(160 + sunw(i), y), 56 + i \ 8, BF
    NEXT i
    ' The floor: row 110 + d lies at depth 4096 / d; its tiles are 3 * d
    ' pixels wide, meet at (160, 110) and scroll toward the viewer
    scr = (tick * 8) AND 127
    FOR d = 0 TO 89
        y = 110 + d
        IF d < 4 THEN
            LINE (0, y)-(319, y), 224, BF
        ELSE
            par = ((fz(d) + scr) \ 64) AND 1
            w = d * 3: sh = d \ 6: kk = 160 \ w + 1
            FOR k = -kk TO kk
                odd = (k + 64 + par) AND 1
                IF odd THEN c = 208 + sh ELSE c = 192 + sh
                LINE (160 + k * w, y)-(159 + k * w + w, y), c, BF
            NEXT k
        END IF
    NEXT d

    ' The cubes: centres on a ring of radius 150 at depth 420, bobbing; each
    ' spins about y and x, and its rotated axes (scale 127) are the normals
    nf = 0
    FOR k = 0 TO nc - 1
        an = (tick * 2 + k * 256 \ nc) AND 255
        ccx = 150& * s((an + 64) AND 255) \ 127
        ccz = 420 + 150& * s(an) \ 127
        ccy = -12 + s((tick * 3 + k * 40) AND 255) \ 4
        a = (tick * 3 + k * 37) AND 255: b = (tick * 2 + k * 53) AND 255
        ca = s((a + 64) AND 255): sa = s(a): cb = s((b + 64) AND 255): sb = s(b)
        ax(0) = ca: ay(0) = sa * sb \ 127: az(0) = -sa * cb \ 127
        ax(1) = 0: ay(1) = cb: az(1) = sb
        ax(2) = sa: ay(2) = -ca * sb \ 127: az(2) = ca * cb \ 127
        FOR i = 0 TO 7
            gx = (i AND 1) * 2 - 1: gy = ((i \ 2) AND 1) * 2 - 1: gz = (i \ 4) * 2 - 1
            px& = ccx + (gx * ax(0) + gy * ax(1) + gz * ax(2)) * 28 \ 127
            py& = ccy + (gx * ay(0) + gy * ay(1) + gz * ay(2)) * 28 \ 127
            pz& = ccz + (gx * az(0) + gy * az(1) + gz * az(2)) * 28 \ 127
            vsx(k * 8 + i) = 160 + px& * 200 \ pz&
            vsy(k * 8 + i) = 96 + py& * 200 \ pz&
        NEXT i
        ' A face is visible when its plane faces the eye: n . C < -127 * 28
        FOR f = 0 TO 5
            m = f \ 2: sg = 1 - 2 * (f AND 1)
            nx = sg * ax(m): ny = sg * ay(m): nz = sg * az(m)
            IF CLNG(nx) * ccx + CLNG(ny) * ccy + CLNG(nz) * ccz < -3556 THEN
                lit& = -92& * nx - 123& * ny - 205& * nz
                IF lit& < 0 THEN lit& = 0
                fk(nf) = k: ff(nf) = f
                fd(nf) = CLNG(ccz) * 127 + nz * 28
                fc(nf) = 64 + (k AND 7) * 16 + 2 + lit& * 13 \ 32512
                nf = nf + 1
            END IF
        NEXT f
    NEXT k
    ' Far to near (insertion sort on the depth), then one span per row
    FOR i = 0 TO nf - 1
        ord(i) = i
    NEXT i
    FOR i = 1 TO nf - 1
        j = i
        DO WHILE j > 0
            IF fd(ord(j - 1)) >= fd(ord(j)) THEN EXIT DO
            SWAP ord(j - 1), ord(j)
            j = j - 1
        LOOP
    NEXT i
    FOR i = 0 TO nf - 1
        o = ord(i): b8 = fk(o) * 8: f = ff(o)
        FOR j = 0 TO 3
            qx(j) = vsx(b8 + fv(f, j)): qy(j) = vsy(b8 + fv(f, j))
        NEXT j
        FillPoly fc(o)
    NEXT i
    IF hud THEN DrawHud "cubes", nc
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Vector Cubes: the ring stops."
DATA 1, 3, 7, 5, 0, 2, 6, 4, 2, 3, 7, 6, 0, 1, 5, 4, 4, 5, 7, 6, 0, 1, 3, 2
' The cube hues as 6-bit red, green, blue: pink, sky, gold, green, coral,
' violet, aqua and white
DATA 63, 20, 50, 20, 50, 63, 63, 50, 10, 30, 63, 30
DATA 63, 30, 20, 40, 30, 63, 10, 63, 63, 63, 63, 63

' FillPoly fills the convex quadrilateral qx(), qy() in colour col: every
' edge widens the span of the rows it crosses, then one BF span per row
SUB FillPoly (col)
    ymin = qy(0): ymax = qy(0)
    FOR i = 1 TO 3
        IF qy(i) < ymin THEN ymin = qy(i)
        IF qy(i) > ymax THEN ymax = qy(i)
    NEXT i
    IF ymin < 0 THEN ymin = 0
    IF ymax > 199 THEN ymax = 199
    IF ymin > ymax THEN EXIT SUB
    FOR y = ymin TO ymax
        lo(y) = 32000: hi(y) = -32000
    NEXT y
    FOR i = 0 TO 3
        j = (i + 1) AND 3
        Edge qx(i), qy(i), qx(j), qy(j)
    NEXT i
    FOR y = ymin TO ymax
        IF lo(y) <= hi(y) THEN LINE (lo(y), y)-(hi(y), y), col, BF
    NEXT y
END SUB

' Edge walks the edge from (x1, y1) to (x2, y2) over the rows 0-199 and
' widens lo() and hi() by its x in each row
SUB Edge (x1, y1, x2, y2)
    IF y1 <= y2 THEN
        u1 = x1: v1 = y1: u2 = x2: v2 = y2
    ELSE
        u1 = x2: v1 = y2: u2 = x1: v2 = y1
    END IF
    ys = v1: IF ys < 0 THEN ys = 0
    ye = v2: IF ye > 199 THEN ye = 199
    dy = v2 - v1
    FOR y = ys TO ye
        x = u1
        IF dy > 0 THEN x = u1 + CLNG(u2 - u1) * (y - v1) \ dy
        IF x < lo(y) THEN lo(y) = x
        IF x > hi(y) THEN hi(y) = x
    NEXT y
    IF dy = 0 AND ys <= ye THEN
        IF u2 < lo(ys) THEN lo(ys) = u2
        IF u2 > hi(ys) THEN hi(ys) = u2
    END IF
END SUB

' HandleKey applies one key: + or = and - or _ move the knob within 1-4
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 4 THEN detail = detail + 1
        CASE "-", "_"
            IF detail > 1 THEN detail = detail - 1
        CASE " "
            paused = NOT paused
        CASE "h", "H"
            hud = NOT hud
        CASE CHR$(27)
            quit = -1
    END SELECT
END SUB

' DrawHud prints the rates in row 1 and the knob and the keys in row 2, in
' colour 255 on black; the closing ; keeps the text cursor from scrolling
SUB DrawHud (knob$, v)
    COLOR 255
    LOCATE 1, 1
    PRINT USING "###.# fps ##.## Mpx/s"; fps; rate;
    LOCATE 2, 1
    PRINT knob$ + STR$(v) + "  +/- Space H Esc";
END SUB

' Measure counts one shown frame and its work (pixels); once 500 ms of TIMER
' have passed it turns the counts into frames and millions per second. A
' negative span means TIMER passed midnight, so a new window starts.
SUB Measure (work&)
    nFrames = nFrames + 1
    acc = acc + work&
    ms& = CLNG((TIMER - t0) * 1000)
    IF ms& < 0 THEN t0 = TIMER: nFrames = 0: acc = 0
    IF ms& >= 500 THEN
        fps = nFrames * 1000! / ms&
        rate = acc / 1000! / ms&
        t0 = TIMER: nFrames = 0: acc = 0
    END IF
END SUB

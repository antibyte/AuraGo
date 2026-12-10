'$DIALECT: QB
' qb-ripples: rain on a pond with two swimmers (P4c L2b). Every frame runs
' the wave equation on every cell (the new height is half the sum of the four
' neighbours minus the old height, damped by 1/32) with two height buffers in
' one array, and shades each pixel by the slope of the water plus a shimmer
' of the sky per row. Keys: + and - set the cell size (2 or 1), Space
' pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB NextSeed ()
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED seed AS LONG
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
' h holds both height buffers: buffer p is rows 204 * p to 204 * p + 203.
' Screen pixel (x, y) is cell (x + 2, y + 2); the two-cell border stays 0.
DIM s(255), h(323, 407), shim(199), lk(2200)

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' lk turns 1024 + light into a water colour 1-127
FOR i = 0 TO 2200
    v = i - 1024
    IF v < 1 THEN v = 1
    IF v > 127 THEN v = 127
    lk(i) = v
NEXT i

SCREEN 13
' Colours 1-127: deep navy, blue, cyan and white foam; 255 the HUD
FOR i = 1 TO 127
    IF i < 64 THEN
        r = 0: g = 4 + i * 20 \ 63: b = 16 + i * 32 \ 63
    ELSE
        IF i < 100 THEN
            t = i - 64: r = t * 16 \ 35: g = 24 + t * 28 \ 35: b = 48 + t * 15 \ 35
        ELSE
            t = i - 100: r = 16 + t * 47 \ 27: g = 52 + t * 11 \ 27: b = 63
        END IF
    END IF
    PALETTE i, 65536 * b + 256& * g + r
NEXT i
PALETTE 255, &H3F3F3F

detail = 2: hud = -1: seed = 3
oc = 0: oo = 204
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    st = 3 - detail
    IF NOT paused THEN
        tick = (tick + 1) AND 1023
        ' Two swimmers on slow loops lift the water where they are
        FOR w = 0 TO 1
            sx = 160 + s((tick * (w + 1) + w * 90) AND 255) * 120 \ 127
            sy = 100 + s((tick * (2 - w) + w * 40 + 64) AND 255) * 70 \ 127
            sx = sx - sx MOD st: sy = sy - sy MOD st
            h(sx + 2, sy + 2 + oc) = 600
        NEXT w
        ' A rain drop every 8 frames: a 3 x 3 dent on the cell lattice
        rain = tick AND 7
        IF rain = 1 THEN
            NextSeed
            rx = 8 + seed MOD 304
            NextSeed
            ry = 8 + seed MOD 184
            rx = rx - rx MOD st: ry = ry - ry MOD st
            FOR j = -1 TO 1
                FOR i = -1 TO 1
                    h(rx + 2 + i * st, ry + 2 + j * st + oc) = -1000
                NEXT i
            NEXT j
        END IF
        ' A shimmer of the sky in each row, lighter toward the bottom
        FOR y = 0 TO 199
            shim(y) = 1060 + y \ 4 + s((y * 4 + tick * 2) AND 255) \ 32
        NEXT y
        ' The wave step and the picture in one pass: read the current buffer
        ' (oc) and write the new heights over the old buffer (oo)
        FOR y = 2 TO 201 STEP st
            yc = y + oc: yo = y + oo: sb = shim(y - 2)
            FOR x = 2 TO 321 STEP st
                l = h(x - st, yc): r = h(x + st, yc)
                u = h(x, yc - st): d = h(x, yc + st)
                n = (l + r + u + d) \ 2 - h(x, yo)
                n = n - n \ 32
                IF n > 2000 THEN n = 2000
                IF n < -2000 THEN n = -2000
                h(x, yo) = n
                c = lk(sb + (l - r + u - d) \ 8)
                IF st = 1 THEN PSET (x - 2, y - 2), c ELSE LINE (x - 2, y - 2)-(x - 1, y - 1), c, BF
            NEXT x
        NEXT y
        SWAP oc, oo
    ELSE
        ' Paused: shade the current buffer as it is
        FOR y = 2 TO 201 STEP st
            yc = y + oc: sb = shim(y - 2)
            FOR x = 2 TO 321 STEP st
                c = lk(sb + (h(x - st, yc) - h(x + st, yc) + h(x, yc - st) - h(x, yc + st)) \ 8)
                IF st = 1 THEN PSET (x - 2, y - 2), c ELSE LINE (x - 2, y - 2)-(x - 1, y - 1), c, BF
            NEXT x
        NEXT y
    END IF
    IF hud THEN DrawHud "cell size", st
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Rain Pond: the rain stops."

' NextSeed steps the ZX81 generator (period 65536); the demos use no RND
SUB NextSeed
    seed = (75 * seed + 74) MOD 65537
END SUB

' HandleKey applies one key: + or = and - or _ move the knob within 1-2
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 2 THEN detail = detail + 1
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

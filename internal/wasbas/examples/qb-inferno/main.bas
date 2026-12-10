'$DIALECT: QB
' qb-inferno: a fire recomputed cell by cell over the whole screen every
' frame (P4c L2a). Each cell averages three cells of the row below, bent by
' a wind table and cooled by a noise table; the word INFERNO is printed
' once, read back with POINT and burns as a heat source. Keys: + and - set
' the flame height, Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB NextSeed ()
DECLARE SUB MakeNoise ()
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED cn(1023)
DIM SHARED seed AS LONG
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
' f is the heat of each cell, 0-255. Screen pixel (x, y) is cell (x + 2, y);
' columns 0, 1, 322 and 323 stay cold, and row 200 is the hidden fuel row.
DIM s(255), f(323, 200), pv(255), wd(199), sm(323), sy(199), mkx(7167), mky(7167)

' A 256-step sine table, rounded once, and heat 0-255 to colours 0-239
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
    pv(i) = i * 15 \ 16
NEXT i

SCREEN 13
' Colours 0-239 run black, red, orange, yellow and pale yellow; 240-254 are
' smoke and 255 is the white of the HUD
FOR i = 0 TO 239
    h = i * 16 \ 15
    r = h \ 2: IF r > 63 THEN r = 63
    g = (h - 64) \ 2: IF g < 0 THEN g = 0
    IF g > 63 THEN g = 63
    b = (h - 160) \ 2: IF b < 0 THEN b = 0
    PALETTE i, 65536 * b + 256& * g + r
NEXT i
FOR i = 0 TO 14
    PALETTE 240 + i, 65536 * (5 + i \ 2) + 256& * (2 + i \ 3) + 4 + i \ 2
NEXT i
PALETTE 255, &H3F3F3F

' The word: print it once in the first text row, read its glyph pixels back
' with POINT and keep each one as a 4 x 4 block of heat cells
COLOR 255
LOCATE 1, 1
PRINT "INFERNO";
n = 0
FOR gy = 0 TO 7
    FOR gx = 0 TO 55
        IF POINT(gx, gy) = 255 THEN
            FOR ky = 0 TO 3
                FOR kx = 0 TO 3
                    mkx(n) = 50 + gx * 4 + kx
                    mky(n) = 116 + gy * 4 + ky
                    n = n + 1
                NEXT kx
            NEXT ky
        END IF
    NEXT gx
NEXT gy
CLS

detail = 4: hud = -1: seed = 1
MakeNoise
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN
        od = detail
        HandleKey k$
        IF detail <> od THEN MakeNoise
    END IF
    top = 200 - 50 * detail
    IF NOT paused THEN
        tick = (tick + 1) AND 1023
        ' Fuel: blocks of four cells in the hidden row, hot or cool; a block
        ' flips on one frame in 16, so hot spots last and rise as tongues. The
        ' word's cells flicker between 150 and 255
        FOR x = 2 TO 318 STEP 4
            NextSeed
            IF (seed AND 15) = 0 OR tick = 1 THEN
                v = 255: IF f(x, 200) = 255 OR (seed AND 64) THEN v = 60
                f(x, 200) = v: f(x + 1, 200) = v: f(x + 2, 200) = v: f(x + 3, 200) = v
            END IF
        NEXT x
        FOR m = 0 TO n - 1
            f(mkx(m), mky(m)) = 150 + (((m AND 255) * 7 + tick * 13) AND 105)
        NEXT m
        ' Wind per row (-1, 0 or 1 cell) and the smoke behind the flames
        FOR y = 0 TO 199
            wd(y) = s((y * 37 + tick * 3) AND 255) \ 86
            sy(y) = (s((y * 3 + 2048 - tick * 2) AND 255) + 127) \ 32
        NEXT y
        FOR x = 2 TO 321
            sm(x) = 240 + (s((x * 2 + tick) AND 255) + 127) \ 37
        NEXT x
        ' Rows from the top down: each reads the row below before that row
        ' is updated, so one buffer is enough
        FOR y = top TO 199
            w = wd(y): y1 = y + 1: sh = sy(y)
            nb = (y * 41 + tick * 7) AND 1023
            FOR x = 2 TO 321
                v = (f(x + w - 1, y1) + 2 * f(x + w, y1) + f(x + w + 1, y1)) \ 4 - cn((x + nb) AND 1023)
                IF v < 0 THEN v = 0
                f(x, y) = v
                IF v THEN c = pv(v) ELSE c = sm(x) + sh
                PSET (x - 2, y), c
            NEXT x
        NEXT y
    ELSE
        ' Paused: draw the cells as they are
        FOR y = top TO 199
            sh = sy(y)
            FOR x = 2 TO 321
                v = f(x, y)
                IF v THEN c = pv(v) ELSE c = sm(x) + sh
                PSET (x - 2, y), c
            NEXT x
        NEXT y
    END IF
    ' Above the flame rows there is only smoke, in spans of 8 pixels
    FOR y = 0 TO top - 1
        FOR x = 0 TO 312 STEP 8
            LINE (x, y)-(x + 7, y), sm(x + 2) + sy(y), BF
        NEXT x
    NEXT y
    IF hud THEN DrawHud "flame rows", 200 - top
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Inferno: the fire is out."

' NextSeed steps the ZX81 generator (period 65536); the demos use no RND
SUB NextSeed
    seed = (75 * seed + 74) MOD 65537
END SUB

' MakeNoise fills the cooling table: 0-3, plus 2 for each knob step below 4
SUB MakeNoise
    FOR i = 0 TO 1023
        NextSeed
        cn(i) = (seed AND 3) + 2 * (4 - detail)
    NEXT i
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

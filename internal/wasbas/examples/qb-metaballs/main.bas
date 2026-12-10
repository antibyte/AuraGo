'$DIALECT: QB
' qb-metaballs: glowing blobs that drift, merge and split (P4c L2b). Every
' frame adds the fields of 3 to 6 balls for all 64000 pixels from column
' tables of squared distances, one row value per ball and a table of 1 / d^2;
' the sum picks a colour of the background, the glowing rim or the molten
' inside, whose colours flow with 127 PALETTE calls a frame. Keys: + and -
' set the ball count, Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM s(255), fi(7000), cm(1530), ox(5), oy(5), rq(5)
DIM q0(319), q1(319), q2(319), q3(319), q4(319), q5(319)

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' The field of one ball at squared distance 16 * k: 3200 / (k + 1), at most 255
FOR k = 0 TO 7000
    fv& = 3200 \ (k + 1)
    IF fv& > 255 THEN fv& = 255
    fi(k) = fv&
NEXT k
' A field sum picks a colour: background 1-63, rim 64-127, inside 128-254
FOR v = 0 TO 1530
    IF v < 100 THEN
        c = 1 + v * 62 \ 99
    ELSE
        IF v < 140 THEN
            c = 64 + (v - 100) * 63 \ 39
        ELSE
            c = 128 + (v - 140) \ 4
            IF c > 254 THEN c = 254
        END IF
    END IF
    cm(v) = c
NEXT v

SCREEN 13
' Background navy to indigo, rim light blue to white; 255 the HUD
FOR i = 1 TO 63
    PALETTE i, 65536 * (10 + i \ 2) + 256& * (i \ 6) + i \ 3
NEXT i
FOR i = 64 TO 127
    t = i - 64
    PALETTE i, 65536 * 63 + 256& * (40 + t * 23 \ 63) + 20 + t * 43 \ 63
NEXT i
PALETTE 255, &H3F3F3F

detail = 4: hud = -1
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN tick = (tick + 1) MOD 3072

    ' The molten inside: red falls, green and blue flow in two sines
    ph = (tick * 2) AND 255
    FOR j = 0 TO 126
        g = 24 + s((j * 2 + ph) AND 255) \ 6
        b = 20 + s((j * 3 + 512 - ph) AND 255) \ 7
        PALETTE 128 + j, 65536 * b + 256& * g + 63 - j \ 6
    NEXT j

    ' Six balls on Lissajous paths, and their column tables
    FOR o = 0 TO 5
        ox(o) = 160 + s((tick * (o + 2) \ 2 + o * 43) AND 255) * 110 \ 127
        oy(o) = 100 + s((tick * (o + 3) \ 3 + o * 71 + 64) AND 255) * 65 \ 127
    NEXT o
    FOR x = 0 TO 319
        q0(x) = CLNG(x - ox(0)) * (x - ox(0)) \ 16
        q1(x) = CLNG(x - ox(1)) * (x - ox(1)) \ 16
        q2(x) = CLNG(x - ox(2)) * (x - ox(2)) \ 16
        q3(x) = CLNG(x - ox(3)) * (x - ox(3)) \ 16
        q4(x) = CLNG(x - ox(4)) * (x - ox(4)) \ 16
        q5(x) = CLNG(x - ox(5)) * (x - ox(5)) \ 16
    NEXT x

    ' 64000 pixels: one field read per ball, then the colour map
    FOR y = 0 TO 199
        FOR o = 0 TO 5
            rq(o) = CLNG(y - oy(o)) * (y - oy(o)) \ 16
        NEXT o
        r0 = rq(0): r1 = rq(1): r2 = rq(2): r3 = rq(3): r4 = rq(4): r5 = rq(5)
        SELECT CASE detail
            CASE 3
                FOR x = 0 TO 319
                    PSET (x, y), cm(fi(q0(x) + r0) + fi(q1(x) + r1) + fi(q2(x) + r2))
                NEXT x
            CASE 4
                FOR x = 0 TO 319
                    PSET (x, y), cm(fi(q0(x) + r0) + fi(q1(x) + r1) + fi(q2(x) + r2) + fi(q3(x) + r3))
                NEXT x
            CASE 5
                FOR x = 0 TO 319
                    PSET (x, y), cm(fi(q0(x) + r0) + fi(q1(x) + r1) + fi(q2(x) + r2) + fi(q3(x) + r3) + fi(q4(x) + r4))
                NEXT x
            CASE ELSE
                FOR x = 0 TO 319
                    PSET (x, y), cm(fi(q0(x) + r0) + fi(q1(x) + r1) + fi(q2(x) + r2) + fi(q3(x) + r3) + fi(q4(x) + r4) + fi(q5(x) + r5))
                NEXT x
        END SELECT
    NEXT y
    IF hud THEN DrawHud "balls", detail
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Metaballs: the blobs cool down."

' HandleKey applies one key: + or = and - or _ move the knob within 3-6
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 6 THEN detail = detail + 1
        CASE "-", "_"
            IF detail > 3 THEN detail = detail - 1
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

'$DIALECT: QB
' qb-starlight: warp through a 3D starfield under a waving aurora (P4c L2a).
' Each frame recolours the sky with 64 PALETTE calls, redraws it as 2560
' LINE ... BF boxes, draws up to 320 star streaks, a DRAW ship with PAINT
' fills, its engine flames and a PRINT USING line, and keeps a PLAY MB melody
' queued. Keys: + and - set the star count, Space pauses, H toggles the HUD,
' Esc quits.
DEFINT A-Z
DECLARE SUB NewStar (i)
DECLARE SUB NextSeed ()
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED px(319), py(319), pz(319)
DIM SHARED seed AS LONG
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM s(255), rs(64), band(63), bb(63), mel$(1)

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' The sky: 64 bands of about 3 rows (rs), an aurora weight per band that
' peaks at band 26 (band) and a dark blue base, lighter at the horizon (bb)
FOR i = 0 TO 63
    rs(i) = i * 200 \ 64
    d! = (i - 26) / 7
    band(i) = CINT(63 * EXP(-d! * d!))
    bb(i) = 3 + i \ 6
NEXT i
rs(0) = -40: rs(64) = 240

' 320 stars at random places and depths, from the demo's own generator
seed = 7
FOR i = 0 TO 319
    NewStar i
    NextSeed
    pz(i) = 8 + (seed AND 1015)
NEXT i

' Two phrases of 16 eighths at T120: 250 ms a note, 4 s a phrase
mel$(0) = "MB T120 L8 MN O3 A O4 C E A O3 G B O4 D G O3 F A O4 C F O3 E G# B O4 E"
mel$(1) = "MB T120 L8 MN O3 D F A O4 D O3 C E G O4 C O2 B O3 D G B O2 A O3 C# E A"
' The ship from its nose, two pixels a unit: hull outline, hull fill, cockpit
' outline and cockpit fill (no TA, so every move is exact)
ship$ = "S8 C15 F6 D6 F4 D3 L4 H2 L8 G2 L4 U3 E4 U6 E6 BD10 P9,15 BU4 C11 F2 G2 H2 E2 BD2 P11,11"

SCREEN 13
PALETTE 255, &H3F3F3F
detail = 2: hud = -1
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    mv = 0
    IF NOT paused THEN
        tick = (tick + 1) AND 1023
        speed = 7 + s((tick * 2) AND 255) \ 32
        mv = speed
        dist& = dist& + speed
    END IF

    ' The aurora: sky colours 64-127 are the base plus the band weight times
    ' a tint made of three drifting sines
    ph = (tick * 3) AND 255
    tr = 24 + s(ph) \ 8
    tg = 40 + s((ph + 85) AND 255) \ 6
    tb = 36 + s((ph + 170) AND 255) \ 8
    FOR i = 0 TO 63
        r = band(i) * tr \ 64
        g = band(i) * tg \ 64
        b = bb(i) + band(i) * tb \ 64
        IF b > 63 THEN b = 63
        PALETTE 64 + i, 65536 * b + 256& * g + r
    NEXT i
    ' 40 strips of 8 columns, each the band gradient moved by two sine waves
    FOR k = 0 TO 39
        drop = s((k * 6 + tick * 2) AND 255) \ 6 + s((k * 13 + 1024 - tick) AND 255) \ 12
        x0 = k * 8
        FOR i = 0 TO 63
            LINE (x0, rs(i) + drop)-(x0 + 7, rs(i + 1) - 1 + drop), 64 + i, BF
        NEXT i
    NEXT k

    ' Stars: x * 96 / z from the centre and a streak back to the depth
    ' z + 4 * speed + 4, grey 31 near to 16 far; a star that leaves the screen
    ' starts again far away
    FOR i = 0 TO 80 * detail - 1
        pz(i) = pz(i) - mv
        IF pz(i) < 8 THEN NewStar i
        x1 = 160 + (px(i) * 96&) \ pz(i)
        y1 = 100 + (py(i) * 96&) \ pz(i)
        IF x1 < 0 OR x1 > 319 OR y1 < 0 OR y1 > 199 THEN
            NewStar i
        ELSE
            zz = pz(i) + 4 * mv + 4
            LINE (160 + (px(i) * 96&) \ zz, 100 + (py(i) * 96&) \ zz)-(x1, y1), 31 - pz(i) \ 64
        END IF
    NEXT i

    ' The ship banks on two sines; its flames flicker with the generator
    cx = 160 + s((tick * 3) AND 255) \ 3
    cy = 128 + s((tick * 5 + 64) AND 255) \ 10
    DRAW "BM" + LTRIM$(STR$(cx)) + "," + LTRIM$(STR$(cy)) + ship$
    NextSeed
    fl = seed AND 7
    FOR side = -1 TO 1 STEP 2
        ex = cx + side * 16
        LINE (ex - 3, cy + 39)-(ex + 3, cy + 42 + fl), 40, BF
        LINE (ex - 2, cy + 39)-(ex + 2, cy + 41 + fl \ 2), 42, BF
        LINE (ex - 1, cy + 39)-(ex + 1, cy + 40 + fl \ 4), 44, BF
    NEXT side

    COLOR 255
    LOCATE 25, 8
    PRINT USING "WARP ##   DIST ######## LY"; speed; dist&;
    IF hud THEN DrawHud "stars", 80 * detail

    ' Keep about a second of melody queued; PLAY MB never holds the frame
    tn# = TIMER
    IF due# < tn# OR due# - tn# > 30 THEN due# = tn#
    IF due# - tn# < 1 THEN
        PLAY mel$(part)
        due# = due# + 4
        part = 1 - part
    END IF
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Starlight: you travelled" + STR$(dist&) + " light years."

' NewStar puts star i far away at a random place
SUB NewStar (i)
    NextSeed
    px(i) = (seed AND 2047) - 1024
    NextSeed
    py(i) = (seed AND 1023) - 512
    NextSeed
    pz(i) = 1023 - (seed AND 255)
END SUB

' NextSeed steps the ZX81 generator (period 65536); the demos use no RND
SUB NextSeed
    seed = (75 * seed + 74) MOD 65537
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

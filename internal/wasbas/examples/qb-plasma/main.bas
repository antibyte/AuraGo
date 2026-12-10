'$DIALECT: QB
' qb-plasma: a neon plasma recomputed for all 64000 pixels every frame (P4c
' L2a). Up to five sine layers (columns, rows, rings around a wandering
' centre and two diagonals) come from small tables rebuilt each frame, and
' 254 PALETTE calls a frame turn and morph the colour wheel. Keys: + and -
' set the layer count (2-5), Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM s(255), vx(319), vy(199), dp(518), dm(518), qx(319), qy(199), pm(1280)

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' pm maps a layer sum plus 640 (5 to 1275) to the colours 1-254, one turn of
' the colour wheel per 512; colour 0 stays black and 255 white for the HUD
FOR i = 0 TO 1280
    pm(i) = 1 + ((i \ 2) AND 255) * 127 \ 128
NEXT i

SCREEN 13
PALETTE 255, &H3F3F3F
detail = 5: hud = -1
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN tick = (tick + 1) AND 1023

    ' The colour wheel: entry i shows wheel position i + cyc, and the phases
    ' of its three colour sines drift apart at different speeds
    cyc = (tick * 2) AND 255
    pr = tick AND 255
    pg = (tick * 3 \ 2) AND 255
    pb = (1024 - tick) AND 255
    FOR i = 1 TO 254
        j = i + cyc
        r = 32 + s((j + pr) AND 255) \ 4
        g = 32 + s((j * 2 + pg) AND 255) \ 4
        b = 32 + s((j + pb + 85) AND 255) \ 4
        PALETTE i, 65536 * b + 256& * g + r
    NEXT i

    ' The layer tables of this frame
    t1 = tick * 2: t2 = tick * 3: t4 = 1024 - tick
    FOR x = 0 TO 319
        vx(x) = s((x * 2 + t1) AND 255)
    NEXT x
    FOR y = 0 TO 199
        vy(y) = s((y * 3 + t2) AND 255) + 640
    NEXT y
    FOR i = 0 TO 518
        dp(i) = s((i + tick) AND 255)
        dm(i) = s((i * 3 \ 2 + t4) AND 255)
    NEXT i
    ' Rings: squared distances from a wandering centre, wrapped to 0-255
    cx = 160 + s(tick AND 255) \ 2
    cy = 100 + s((tick * 2 + 64) AND 255) \ 3
    FOR x = 0 TO 319
        qx(x) = (CLNG(x - cx) * (x - cx) \ 96) AND 255
    NEXT x
    FOR y = 0 TO 199
        qy(y) = (CLNG(y - cy) * (y - cy) \ 64 + t2) AND 255
    NEXT y

    ' 64000 pixels: a sum of table entries each, then the colour map
    FOR y = 0 TO 199
        rb = vy(y): q = qy(y): dd = 199 - y
        SELECT CASE detail
            CASE 2
                FOR x = 0 TO 319
                    PSET (x, y), pm(vx(x) + rb)
                NEXT x
            CASE 3
                FOR x = 0 TO 319
                    PSET (x, y), pm(vx(x) + rb + s((qx(x) + q) AND 255))
                NEXT x
            CASE 4
                FOR x = 0 TO 319
                    PSET (x, y), pm(vx(x) + rb + s((qx(x) + q) AND 255) + dp(x + y))
                NEXT x
            CASE ELSE
                FOR x = 0 TO 319
                    PSET (x, y), pm(vx(x) + rb + s((qx(x) + q) AND 255) + dp(x + y) + dm(x + dd))
                NEXT x
        END SELECT
    NEXT y
    IF hud THEN DrawHud "layers", detail
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Neon Plasma: the colours fade."

' HandleKey applies one key: + or = and - or _ move the knob within 2-5
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 5 THEN detail = detail + 1
        CASE "-", "_"
            IF detail > 2 THEN detail = detail - 1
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

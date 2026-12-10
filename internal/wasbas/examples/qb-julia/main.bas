'$DIALECT: QB
' qb-julia: a Julia set that morphs as c circles the Mandelbrot set (P4c
' L2b). Every frame iterates z = z * z + c in 12-bit Long fixed point for
' the top half of the screen and mirrors each pixel through the centre, as
' the set is point-symmetric; the colours flow with the frame and the HUD
' counts million iterations per second. Keys: + and - set the iteration cap
' (8-32), Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM zr(319) AS LONG
DIM zi(99) AS LONG
DIM s(255), cmap(32)

' A 256-step sine table, rounded once
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
' Pixel (x, y) is z = ((2x - 319) + (2y - 199) i) * 512 / 25 in units of
' 1/4096: 3.2 wide and 2 high; pixel (319 - x, 199 - y) is exactly -z
FOR x = 0 TO 319
    zr(x) = (2 * x - 319) * 512& \ 25
NEXT x
FOR y = 0 TO 99
    zi(y) = (2 * y - 199) * 512& \ 25
NEXT y

SCREEN 13
' Colours 1-127: a cyclic wheel of three sines; 128 the inside; 255 the HUD
FOR i = 1 TO 127
    r = 32 + s((i * 2) AND 255) \ 4
    g = 32 + s((i * 2 + 85) AND 255) \ 4
    b = 32 + s((i * 2 + 170) AND 255) \ 4
    PALETTE i, 65536 * b + 256& * g + r
NEXT i
PALETTE 255, &H3F3F3F

' c starts at -0.7885, inside the period-2 bulb where the sets cost most,
' and turns once in 4096 frames
detail = 2: hud = -1: ph = 2048
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN
        tick = (tick + 1) AND 1023
        ph = (ph + 1) AND 4095
    END IF
    cap = 8 * detail
    cr& = CLNG(3230 * COS(ph * pi2# / 4096))
    ci& = CLNG(3230 * SIN(ph * pi2# / 4096))
    FOR n = 0 TO cap - 1
        cmap(n) = 1 + (n * 6 + tick) MOD 127
    NEXT n
    cmap(cap) = 128
    PALETTE 128, 65536 * (6 + (s((tick * 2) AND 255) + 127) \ 32)

    ' The top half: iterate each point, then set it and its mirror image
    its& = 0
    FOR y = 0 TO 99
        yi& = zi(y): y2 = 199 - y
        FOR x = 0 TO 319
            zx& = zr(x): zy& = yi&: n = 0
            DO
                xx& = zx& * zx& \ 4096
                yy& = zy& * zy& \ 4096
                IF xx& + yy& > 16384 THEN EXIT DO
                zy& = zx& * zy& \ 2048 + ci&
                zx& = xx& - yy& + cr&
                n = n + 1
            LOOP UNTIL n = cap
            its& = its& + n
            c = cmap(n)
            PSET (x, y), c
            PSET (319 - x, y2), c
        NEXT x
    NEXT y
    IF hud THEN DrawHud "iterations", cap
    WAIT &H3DA, 8
    Measure its&
LOOP UNTIL quit
SCREEN 0
PRINT "Julia Morph: c comes to rest."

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
    PRINT USING "###.# fps ###.# Miter/s"; fps; rate;
    LOCATE 2, 1
    PRINT knob$ + STR$(v) + "  +/- Space H Esc";
END SUB

' Measure counts one shown frame and its work (iterations); once 500 ms of
' TIMER have passed it turns the counts into frames and millions per second.
' A negative span means TIMER passed midnight, so a new window starts.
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

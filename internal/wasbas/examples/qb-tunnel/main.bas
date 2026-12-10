'$DIALECT: QB
' qb-tunnel: fly down a twisting tunnel (P4c L2a). Angle, depth and light
' tables for one screen quarter are built once with ATN and SQR and mirrored
' into all four quarters every frame; the texture is an XOR pattern in eight
' hues, and PLAY MB drives a bass line. Keys: + and - set the pixel size (4,
' 2, 1), Space pauses, H toggles the HUD, Esc quits.
DEFINT A-Z
DECLARE SUB HandleKey (k$)
DECLARE SUB DrawHud (knob$, v)
DECLARE SUB Measure (work&)
DIM SHARED detail, paused, hud, quit, nFrames
DIM SHARED t0 AS DOUBLE
DIM SHARED acc AS LONG
DIM SHARED fps AS SINGLE
DIM SHARED rate AS SINGLE
DIM an(159, 99), dp(159, 99), lv(159, 99), lt(255, 31), mel$(1)

' One quarter of the screen: pixel (160 + qx, 100 + qy) sees the point
' (qx + .5, qy + .5) from the centre, and the other quarters mirror it
pi2# = 8 * ATN(1#)
FOR qy = 0 TO 99
    FOR qx = 0 TO 159
        dx# = qx + .5: dy# = qy + .5
        an(qx, qy) = CINT(ATN(dy# / dx#) * 256 / pi2#)
        rr# = SQR(dx# * dx# + dy# * dy#)
        dp(qx, qy) = CINT(4096 / rr#)
        l = CINT(rr# * 31 / 150)
        IF l > 31 THEN l = 31
        lv(qx, qy) = l
    NEXT qx
NEXT qy
' Colour = hue * 32 + light: texel t gives the hue (t \ 32) and a panel ramp
FOR t = 0 TO 255
    fb = 31 - (t AND 15)
    FOR l = 0 TO 31
        lt(t, l) = (t \ 32) * 32 + l * fb \ 31
    NEXT l
NEXT t

SCREEN 13
' Eight hues, each a ramp from black to its colour; hue 7 is white
FOR h = 0 TO 7
    READ hr, hg, hb
    FOR l = 0 TO 31
        PALETTE h * 32 + l, 65536 * (hb * l \ 31) + 256& * (hg * l \ 31) + hr * l \ 31
    NEXT l
NEXT h

' Two bass phrases of 32 sixteenths at T150: 100 ms a note, 3.2 s a phrase
mel$(0) = "MB T150 L16 MS O2 A A O3 A O2 A O3 C O2 A O3 E O2 A A A O3 A O2 A O3 C O2 A O3 E O2 A F F O3 F O2 F O3 A O2 F O3 C O2 F G G O3 G O2 G O3 B O2 G O3 D O2 G"
mel$(1) = "MB T150 L16 MS O2 A A O3 A O2 A O3 C O2 A O3 E O2 A D D O3 D O2 D O3 F O2 D O3 A O2 D E E O3 E O2 E O3 G# O2 E O3 B O2 E A A O3 A O2 A O3 E O2 A O3 C O2 A"

detail = 3: hud = -1
t0 = TIMER
DO
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN tick = (tick + 1) AND 1023
    ps = 4 \ detail
    rot = tick AND 255
    zoff = (tick * 3) AND 255
    ' Each quarter point gives four mirrored pixels (or blocks of ps x ps)
    FOR qy = 0 TO 99 STEP ps
        yb = 100 + qy: yt = 100 - qy - ps
        FOR qx = 0 TO 159 STEP ps
            a = an(qx, qy): w = dp(qx, qy): l = lv(qx, qy)
            v = (w + zoff) AND 255
            tw = rot + w \ 16
            xr = 160 + qx: xl = 160 - qx - ps
            c1 = lt(((tw + a) AND 255) XOR v, l)
            c2 = lt(((tw + 128 - a) AND 255) XOR v, l)
            c3 = lt(((tw + 128 + a) AND 255) XOR v, l)
            c4 = lt(((tw + 256 - a) AND 255) XOR v, l)
            IF ps = 1 THEN
                PSET (xr, yb), c1
                PSET (xl, yb), c2
                PSET (xl, yt), c3
                PSET (xr, yt), c4
            ELSE
                ez = ps - 1
                LINE (xr, yb)-(xr + ez, yb + ez), c1, BF
                LINE (xl, yb)-(xl + ez, yb + ez), c2, BF
                LINE (xl, yt)-(xl + ez, yt + ez), c3, BF
                LINE (xr, yt)-(xr + ez, yt + ez), c4, BF
            END IF
        NEXT qx
    NEXT qy
    IF hud THEN DrawHud "pixel size", ps

    ' Keep about a second of bass queued; PLAY MB never holds the frame
    tn# = TIMER
    IF due# < tn# OR due# - tn# > 30 THEN due# = tn#
    IF due# - tn# < 1 THEN
        PLAY mel$(part)
        due# = due# + 3.2
        part = 1 - part
    END IF
    WAIT &H3DA, 8
    Measure 64000
LOOP UNTIL quit
SCREEN 0
PRINT "Tunnel Run: end of the line."
' The hues as 6-bit red, green, blue: blue, cyan, green, gold, orange,
' magenta, violet and white
DATA 16, 28, 63, 8, 56, 63, 12, 63, 36, 63, 52, 12
DATA 63, 30, 8, 63, 16, 48, 36, 20, 63, 63, 63, 63

' HandleKey applies one key: + or = and - or _ move the knob within 1-3
SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+", "="
            IF detail < 3 THEN detail = detail + 1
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

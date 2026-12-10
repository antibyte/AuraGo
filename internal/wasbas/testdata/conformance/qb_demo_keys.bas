'$DIALECT: QB
' qb_demo_keys: the demo controls, read with INKEY$ once per frame: space pauses, + and - set the detail step within 1-4, H toggles the HUD, other keys are ignored and Esc ends the demo (P4c L1)
' wasbas: keys=++++ -hx----h
DEFINT A-Z
DECLARE SUB HandleKey (k$)
DECLARE FUNCTION OnOff$ (v)
DIM SHARED detail, paused, hud, quit, ignored
detail = 2: hud = -1
t = 0: trace$ = ""
FOR f = 1 TO 14
    k$ = INKEY$
    IF k$ <> "" THEN HandleKey k$
    IF NOT paused THEN t = t + 1
    trace$ = trace$ + LTRIM$(STR$(detail))
    WAIT &H3DA, 8
NEXT f
PRINT "detail per frame: " + trace$
PRINT "detail" + STR$(detail) + ", pause " + OnOff$(paused) + ", HUD " + OnOff$(hud) + ", ignored" + STR$(ignored)
PRINT "animation steps:" + STR$(t)
HandleKey "H"
PRINT "H toggles too: HUD " + OnOff$(hud)
HandleKey CHR$(27)
IF quit THEN PRINT "Esc ends the demo"

SUB HandleKey (k$)
    SELECT CASE k$
        CASE "+"
            IF detail < 4 THEN detail = detail + 1
        CASE "-"
            IF detail > 1 THEN detail = detail - 1
        CASE " "
            paused = NOT paused
        CASE "h", "H"
            hud = NOT hud
        CASE CHR$(27)
            quit = -1
        CASE ELSE
            ignored = ignored + 1
    END SELECT
END SUB

FUNCTION OnOff$ (v)
    IF v THEN OnOff$ = "on" ELSE OnOff$ = "off"
END FUNCTION

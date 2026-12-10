'$DIALECT: QB
' qbc_morse_code: a Morse code sender: a DATA table for A-Z, the code text, SOUND tones of 2 and 6 ticks, silent gaps above 20000 Hz, and the sending time from TIMER
DEFINT A-Z
DIM code$(1 TO 26)
DIM t0 AS DOUBLE
FOR i = 1 TO 26
    READ code$(i)
NEXT i
READ msg$
PRINT "Message: " + msg$
txt$ = "": dots = 0: dashes = 0: gap = 0
t0 = TIMER
FOR i = 1 TO LEN(msg$)
    ch$ = MID$(msg$, i, 1)
    IF ch$ = " " THEN
        txt$ = txt$ + " /"
        gap = 14
    ELSE
        c$ = code$(ASC(ch$) - 64)
        IF LEN(txt$) > 0 THEN txt$ = txt$ + " "
        txt$ = txt$ + c$
        IF gap > 0 THEN SOUND 32767, gap
        FOR k = 1 TO LEN(c$)
            IF k > 1 THEN SOUND 32767, 2
            IF MID$(c$, k, 1) = "." THEN
                SOUND 800, 2
                dots = dots + 1
            ELSE
                SOUND 800, 6
                dashes = dashes + 1
            END IF
        NEXT k
        gap = 6
    END IF
NEXT i
PRINT "Code: " + txt$
PRINT "Dots" + STR$(dots) + ", dashes" + STR$(dashes)
PRINT "Sent in" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
DATA ".-", "-...", "-.-.", "-..", ".", "..-.", "--.", "....", "..", ".---", "-.-", ".-..", "--"
DATA "-.", "---", ".--.", "--.-", ".-.", "...", "-", "..-", "...-", ".--", "-..-", "-.--", "--.."
DATA "HI WASM"

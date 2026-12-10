'$DIALECT: QB
' qbc_music_box: a music box that plays three tunes from DATA with PLAY in MF mode, counts their notes and times each with TIMER: tempo, lengths, octaves, dots, pauses and MS staccato
DEFINT A-Z
DIM t0 AS DOUBLE
READ n
total& = 0
FOR i = 1 TO n
    READ title$, tune$
    notes = 0
    FOR k = 1 TO LEN(tune$)
        IF INSTR("ABCDEFG", MID$(tune$, k, 1)) > 0 THEN notes = notes + 1
    NEXT k
    t0 = TIMER
    PLAY tune$
    ms& = CLNG((TIMER - t0) * 1000)
    total& = total& + ms&
    PRINT title$ + ":" + STR$(notes) + " notes," + STR$(ms&) + " ms"
NEXT i
PRINT "Total:" + STR$(total&) + " ms"
DATA 3
DATA "Sunrise", "T120 O4 L8 CEG>C<GEC4"
DATA "Waltz", "T180 L4 O3 GBBABBG2."
DATA "Rain", "T150 MS L16 O5 EDCD EEE8 P8 DDD8"

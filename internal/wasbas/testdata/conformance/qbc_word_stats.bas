'$DIALECT: QB
' qbc_word_stats: words, vowels and the longest word of a sentence with MID$, INSTR, UCASE$ and SELECT CASE ranges
DEFINT A-Z
READ s$
s$ = UCASE$(s$)
PRINT s$
words = 0: vowels = 0: longest$ = "": w$ = ""
t$ = s$ + " "
FOR i = 1 TO LEN(t$)
    ch$ = MID$(t$, i, 1)
    SELECT CASE ch$
        CASE "A", "E", "I", "O", "U"
            vowels = vowels + 1
            w$ = w$ + ch$
        CASE "A" TO "Z"
            w$ = w$ + ch$
        CASE ELSE
            IF LEN(w$) > 0 THEN
                words = words + 1
                IF LEN(w$) > LEN(longest$) THEN longest$ = w$
                w$ = ""
            END IF
    END SELECT
NEXT i
PRINT "Words:" + STR$(words)
PRINT "Vowels:" + STR$(vowels)
PRINT "Longest: " + longest$
p = INSTR(s$, "GOSUB")
IF p > 0 THEN PRINT "GOSUB at" + STR$(p)
DATA "Old programs never die, they just GOSUB away."

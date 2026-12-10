'$DIALECT: QB
' qbc_mail_merge: a form letter kept in a text file: PRINT # writes the template, LINE INPUT # reads it once per customer, and an INSTR loop fills the {fields}; money is shown from cents with \ and MOD
DEFINT A-Z
DECLARE FUNCTION Fill$ (s$, fld$, v$)
DIM SHARED filled
OPEN "letter.txt" FOR OUTPUT AS #1
PRINT #1, "Dear {name},"
PRINT #1, "your order of {qty} x {item} has shipped."
PRINT #1, "Total: {total}"
PRINT #1, "--"
CLOSE #1
OPEN "letter.txt" FOR INPUT AS #1
lines = 0
DO WHILE NOT EOF(1)
    LINE INPUT #1, l$
    lines = lines + 1
LOOP
PRINT "Template:" + STR$(lines) + " lines," + STR$(LOF(1)) + " units"
CLOSE #1
READ n
FOR c = 1 TO n
    READ who$, qty, item$, cents
    total& = CLNG(qty) * cents
    money$ = "$" + LTRIM$(STR$(total& \ 100)) + "." + RIGHT$("0" + LTRIM$(STR$(total& MOD 100)), 2)
    OPEN "letter.txt" FOR INPUT AS #1
    DO WHILE NOT EOF(1)
        LINE INPUT #1, l$
        l$ = Fill$(l$, "{name}", who$)
        l$ = Fill$(l$, "{qty}", LTRIM$(STR$(qty)))
        l$ = Fill$(l$, "{item}", item$)
        l$ = Fill$(l$, "{total}", money$)
        PRINT l$
    LOOP
    CLOSE #1
NEXT c
PRINT "Letters:" + STR$(n) + ", fields filled:" + STR$(filled)
KILL "letter.txt"
DATA 3
DATA "Ms Ito", 3, "lamps", 1500
DATA "Mr Berg", 12, "cups", 275
DATA "Dr Haas", 1, "chair", 8999

FUNCTION Fill$ (s$, fld$, v$)
    t$ = s$
    p = INSTR(t$, fld$)
    DO WHILE p > 0
        t$ = LEFT$(t$, p - 1) + v$ + MID$(t$, p + LEN(fld$))
        filled = filled + 1
        p = INSTR(p + LEN(v$), t$, fld$)
    LOOP
    Fill$ = t$
END FUNCTION

'$DIALECT: QB
' qb_gosub_basic: GOSUB jumps to a label and RETURN comes back after it; nesting, RETURN label and GOSUB in a SUB
total = 0
FOR i = 1 TO 3
    GOSUB AddOne
NEXT
PRINT total; "|"
GOSUB Outer
PRINT "after outer"
GOSUB Away
PRINT "skipped"
Back:
PRINT "back"
CountIt
END

AddOne:
total = total + i
RETURN

Outer:
PRINT "outer"
GOSUB Inner
PRINT "outer again"
RETURN

Inner:
PRINT "inner"
RETURN

Away:
RETURN Back

SUB CountIt
    FOR k = 1 TO 2
        GOSUB Twice
    NEXT
    EXIT SUB
Twice:
    PRINT "sub"; k; "|"
    RETURN
END SUB

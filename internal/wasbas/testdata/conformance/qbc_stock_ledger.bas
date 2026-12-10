'$DIALECT: QB
' qbc_stock_ledger: a stock ledger that grows over three sessions with OPEN FOR APPEND and FREEFILE, is replayed with LINE INPUT #, INSTR and VAL into an audit file, and is removed with KILL; then OPEN FOR INPUT fails with error 53
DEFINT A-Z
ON ERROR GOTO Trap
FOR s = 1 TO 3
    f = FREEFILE
    OPEN "ledger.txt" FOR APPEND AS #f
    READ n
    FOR i = 1 TO n
        READ item$, qty
        PRINT #f, item$; ","; qty
    NEXT i
    CLOSE #f
NEXT s
GOSUB Replay
KILL "ledger.txt"
GOSUB Replay
PRINT "Done"
END

Replay:
e = 0
OPEN "audit.txt" FOR OUTPUT AS #1
f = FREEFILE
OPEN "ledger.txt" FOR INPUT AS #f
IF e THEN
    PRINT "Error" + STR$(e) + ": the ledger is gone"
    CLOSE
    RETURN
END IF
bolts = 0: nuts = 0: washers = 0: count = 0
DO WHILE NOT EOF(f)
    LINE INPUT #f, l$
    count = count + 1
    p = INSTR(l$, ",")
    q = VAL(MID$(l$, p + 1))
    SELECT CASE LEFT$(l$, p - 1)
        CASE "bolts"
            bolts = bolts + q
        CASE "nuts"
            nuts = nuts + q
        CASE "washers"
            washers = washers + q
    END SELECT
LOOP
PRINT "Ledger on #" + LTRIM$(STR$(f)) + ":" + STR$(count) + " lines," + STR$(LOF(f)) + " units"
PRINT #1, "bolts"; bolts
PRINT #1, "nuts"; nuts
PRINT #1, "washers"; washers
PRINT USING "Bolts ####  Nuts ####  Washers ####"; bolts; nuts; washers
PRINT "Audit:" + STR$(LOF(1)) + " units"
CLOSE
RETURN

Trap:
e = ERR
RESUME NEXT

DATA 3, bolts, 100, nuts, 250, washers, 400
DATA 2, bolts, -40, nuts, -75
DATA 3, washers, -120, bolts, 25, nuts, -30

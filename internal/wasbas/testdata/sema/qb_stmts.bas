'$DIALECT: QB
' qb_stmts: QB statements in sema (P4b B3): GOSUB, ON, ON ERROR, RESUME, ERROR, SWAP, MID$, WRITE, DATA.
DIM a AS INTEGER, b AS INTEGER, s AS STRING * 6
a = 1
b = 2
SWAP a, b
SWAP a, x! ' expect: WB2135 @7:1
ON a GOSUB Alpha, Beta
ON b GOTO Finish
GOSUB Nowhere ' expect: WB2007 @10:7
n = 2
MID$(s, n, 2) = "xy"
WRITE a, s, ERL
DATA 1, abc
READ n, t$
Finish:
END
Alpha:
RETURN
Beta:
RETURN

SUB Fails
    ON ERROR GOTO Handler
    ERROR 5
    EXIT SUB
Handler:
    PRINT ERR; ERL
    RESUME NEXT
END SUB

SUB Lost
    RESUME ' expect: WB2405 @33:5
END SUB

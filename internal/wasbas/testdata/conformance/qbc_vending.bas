'$DIALECT: QB
' qbc_vending: a vending machine driven by DATA with SELECT CASE, ON ... GOSUB, labels with statements and coin change
DEFINT A-Z
credit = 0
DO
    READ act$, amt
    SELECT CASE act$
        CASE "COIN"
            credit = credit + amt
            PRINT "Inserted" + STR$(amt) + " cents, credit" + STR$(credit)
        CASE "BUY"
            IF amt < 1 OR amt > 3 THEN PRINT "No item" + STR$(amt)
            ON amt GOSUB Cola, Chips, Candy
        CASE "END"
            EXIT DO
        CASE ELSE
            PRINT "Unknown action " + act$
    END SELECT
LOOP
PRINT "Change:";
GOSUB GiveChange
END

Cola: price = 125: item$ = "cola": GOSUB Vend: RETURN
Chips: price = 45: item$ = "chips": GOSUB Vend: RETURN
Candy: price = 65: item$ = "candy": GOSUB Vend: RETURN

Vend:
IF credit >= price THEN
    credit = credit - price
    PRINT "Vending " + item$ + ", credit" + STR$(credit)
ELSE
    PRINT "Need" + STR$(price - credit) + " more cents for " + item$
END IF
RETURN

GiveChange:
FOR c = 1 TO 4
    READ coin
    n = credit \ coin
    credit = credit MOD coin
    IF n > 0 THEN PRINT STR$(n) + " x" + STR$(coin) + ";";
NEXT c
PRINT
RETURN

DATA COIN, 100, BUY, 1, COIN, 50, BUY, 1, BUY, 3, COIN, 25, BUY, 2
DATA COIN, 200, BUY, 4, END, 0
DATA 100, 25, 10, 5

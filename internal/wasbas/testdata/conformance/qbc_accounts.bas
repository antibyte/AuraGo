'$DIALECT: QB
' qbc_accounts: account records in a TYPE with a STRING * 8 field, interest in LONG cents and a PRINT USING statement
DEFINT A-Z
TYPE Account
    owner AS STRING * 8
    cents AS LONG
    rate AS INTEGER
END TYPE
DIM acct(1 TO 3) AS Account
FOR i = 1 TO 3
    READ acct(i).owner, acct(i).cents, acct(i).rate
NEXT i
FOR period = 1 TO 3
    FOR i = 1 TO 3
        interest& = (acct(i).cents * acct(i).rate + 50) \ 100
        acct(i).cents = acct(i).cents + interest&
    NEXT i
NEXT period
PRINT "Owner        Balance Rate"
total& = 0
FOR i = 1 TO 3
    PRINT USING "& $$###,###.## ##%"; acct(i).owner; acct(i).cents / 100#; acct(i).rate
    total& = total& + acct(i).cents
NEXT i
PRINT "Total cents:" + STR$(total&)
DATA Ada, 150000, 3, Grace, 99950, 5, Linus, 1234567, 2

'$DIALECT: QB
' qbc_primes: the sieve of Eratosthenes up to 100 with DEFINT, a flag array, NOT and rows built with RIGHT$ and STR$
DEFINT A-Z
CONST LIMIT = 100
DIM composite(LIMIT)
FOR i = 2 TO LIMIT
    IF composite(i) = 0 THEN
        FOR j = i * i TO LIMIT STEP i
            composite(j) = -1
        NEXT j
    END IF
NEXT i
count = 0: row$ = ""
FOR i = 2 TO LIMIT
    IF NOT composite(i) THEN
        count = count + 1
        row$ = row$ + RIGHT$(SPACE$(4) + STR$(i), 4)
        IF count MOD 10 = 0 THEN PRINT row$: row$ = ""
    END IF
NEXT i
IF row$ <> "" THEN PRINT row$
PRINT "There are" + STR$(count) + " primes up to" + STR$(LIMIT) + "."

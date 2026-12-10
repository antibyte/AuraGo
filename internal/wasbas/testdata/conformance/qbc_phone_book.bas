'$DIALECT: QB
' qbc_phone_book: a phone book kept in a text file: WRITE # saves records whose names hold commas, INPUT # and EOF read them back, LOF sizes the file, an insertion sort orders them and PRINT USING lists them
DEFINT A-Z
CONST MAXN = 10
DIM nm$(1 TO MAXN), ph$(1 TO MAXN), age(1 TO MAXN)
READ n
OPEN "phone.txt" FOR OUTPUT AS #1
FOR i = 1 TO n
    READ a$, b$, c
    WRITE #1, a$, b$, c
NEXT i
CLOSE #1
OPEN "phone.txt" FOR INPUT AS #1
PRINT "File size:" + STR$(LOF(1)) + " units"
count = 0
DO WHILE NOT EOF(1)
    INPUT #1, a$, b$, c
    count = count + 1
    nm$(count) = a$: ph$(count) = b$: age(count) = c
LOOP
CLOSE #1
PRINT "Records:" + STR$(count)
FOR i = 2 TO count
    j = i
    DO WHILE j > 1
        IF nm$(j - 1) <= nm$(j) THEN EXIT DO
        SWAP nm$(j - 1), nm$(j)
        SWAP ph$(j - 1), ph$(j)
        SWAP age(j - 1), age(j)
        j = j - 1
    LOOP
NEXT i
PRINT "Name           Phone    Age"
total = 0
FOR i = 1 TO count
    PRINT USING "\            \ \      \ ###"; nm$(i); ph$(i); age(i)
    total = total + age(i)
NEXT i
PRINT USING "Average age: ##.#"; total / count
KILL "phone.txt"
DATA 4
DATA "Silva, Clara", "555-0142", 34
DATA "Novak, Dan", "555-0177", 51
DATA "Miller, Ann", "555-0108", 27
DATA "Okafor, Ben", "555-0163", 46

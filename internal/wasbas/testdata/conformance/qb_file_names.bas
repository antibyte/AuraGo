'$DIALECT: QB
' qb_file_names: names lose outer spaces and compare without case; other characters and a leading dot raise 64
ON ERROR GOTO Trap
OPEN " Notes.TXT " FOR OUTPUT AS #1
PRINT #1, "kept"
CLOSE #1
OPEN "NOTES.txt" FOR INPUT AS #1
LINE INPUT #1, a$
PRINT a$
CLOSE #1
FOR i% = 1 TO 4
    READ n$
    ok% = -1
    OPEN n$ FOR OUTPUT AS #2
    IF ok% THEN PRINT n$; " ok"
    CLOSE #2
NEXT i%
END
Trap:
PRINT ERR; "for "; n$
ok% = 0
RESUME NEXT
DATA "a-b_c.1", ".hidden", "x y", "dir/x"

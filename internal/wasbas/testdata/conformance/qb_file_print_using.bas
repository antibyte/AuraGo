'$DIALECT: QB
' qb_file_print_using: PRINT # USING formats like PRINT USING and writes the text to the file
OPEN "u.txt" FOR OUTPUT AS #1
PRINT #1, USING "##.##|"; 3.14159; 2
PRINT #1, USING "[&]"; "ab";
PRINT #1, "!"
CLOSE #1
OPEN "u.txt" FOR INPUT AS #1
LINE INPUT #1, a$
LINE INPUT #1, b$
CLOSE #1
PRINT a$
PRINT b$

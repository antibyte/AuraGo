'$DIALECT: QB
' qb_file_print_input: PRINT # writes numbers, strings and ',' zones like PRINT; LINE INPUT # and EOF read the lines back
OPEN "notes.txt" FOR OUTPUT AS #1
PRINT #1, "Hi", "x"
PRINT #1, 12; -3; "end"
PRINT #1, "no newline";
PRINT #1, "!"
PRINT #1,
CLOSE #1
OPEN "notes.txt" FOR INPUT AS #2
DO WHILE NOT EOF(2)
    LINE INPUT #2, l$
    PRINT "["; l$; "]"
LOOP
CLOSE #2

'$DIALECT: QB
' qb_file_append: APPEND adds lines at the end, OUTPUT starts the file again, and CLOSE commits the text
OPEN "log.txt" FOR OUTPUT AS #1
PRINT #1, "one"
CLOSE #1
OPEN "log.txt" FOR APPEND AS #1
PRINT #1, "two"
CLOSE #1
OPEN "LOG.TXT" FOR APPEND AS 3
PRINT #3, "three"
CLOSE 3
GOSUB Show
OPEN "log.txt" FOR OUTPUT AS #1
PRINT #1, "fresh"
CLOSE
GOSUB Show
END
Show:
OPEN "log.txt" FOR INPUT AS #1
WHILE NOT EOF(1)
    LINE INPUT #1, l$
    PRINT l$; "|";
WEND
PRINT
CLOSE #1
RETURN

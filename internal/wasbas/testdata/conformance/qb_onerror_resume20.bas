'$DIALECT: QB
' qb_onerror_resume20: RESUME outside a handler is error 20; an armed handler traps it, without one it stops the program
' expect-error: 20 @ 10
ON ERROR GOTO Fixit
PRINT "start"
RESUME
PRINT "after trapped " + LTRIM$(STR$(ERR))
ON ERROR GOTO 0
PRINT "no handler"
RESUME
PRINT "never"
END
Fixit:
PRINT "trapped " + LTRIM$(STR$(ERR))
RESUME NEXT

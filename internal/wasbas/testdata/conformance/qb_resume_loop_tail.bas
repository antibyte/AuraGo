'$DIALECT: QB
' qb_resume_loop_tail: RESUME retries only the failing LOOP UNTIL test; RESUME NEXT leaves the loop
ON ERROR GOTO h
c = 0
n = 0
DO
  n = n + 1
  PRINT "body"; n
LOOP UNTIL n >= 1 + 0 * (10 \ c)
PRINT "end n="; n
c = 0
m = 0
ON ERROR GOTO h2
DO
  m = m + 1
  PRINT "body2"; m
LOOP WHILE 0 * (10 \ c) = 0
PRINT "end m="; m
END
h:
c = 1
RESUME
h2:
PRINT "skip"
RESUME NEXT

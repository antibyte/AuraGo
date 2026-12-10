'$DIALECT: QB
' qbc_guess_number: a guessing game with line numbers, IF ... THEN line jumps and INPUT from the player
DEFINT A-Z
10 secret = 37: tries = 0
20 PRINT "I am thinking of a number from 1 to 100."
30 INPUT "Your guess"; g
40 tries = tries + 1
50 IF g = secret THEN 90
60 IF g < secret THEN PRINT "Too low." ELSE PRINT "Too high."
70 IF tries < 7 THEN 30
80 PRINT "Out of tries. It was" + STR$(secret) + ".": END
90 PRINT "Right! You needed" + STR$(tries) + " tries."
100 END

'$DIALECT: QB
' qb_sleep_keys: SLEEP n waits n seconds; SLEEP and SLEEP 0 wait for a key and take it
' wasbas: keys=abc
SLEEP 2
PRINT TIMER; "|"
SLEEP
SLEEP 0
PRINT TIMER; INKEY$; "|"

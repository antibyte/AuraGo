'$DIALECT: QB
' qb_rnd_randomize: RANDOMIZE n sets state bits 8-23 from n and keeps the low byte (pinned chain)
RANDOMIZE 1
PRINT CLNG(RND(0) * 16777216); "|"
FOR i% = 1 TO 5
    PRINT CLNG(RND * 16777216);
NEXT
PRINT "|"
RANDOMIZE 1
PRINT CLNG(RND(0) * 16777216); "|"
RANDOMIZE TIMER
RANDOMIZE
PRINT RND < 1; "|"

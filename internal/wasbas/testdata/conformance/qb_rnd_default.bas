'$DIALECT: QB
' qb_rnd_default: RND starts from state &H50000 (pinned); RND(1) steps, RND(0) repeats, RND(-1) reseeds
FOR i% = 1 TO 4
    PRINT CLNG(RND * 16777216);
NEXT
PRINT CLNG(RND(1) * 16777216); CLNG(RND(0) * 16777216); "|"
PRINT CLNG(RND(-1) * 16777216); CLNG(RND(-1) * 16777216); "|"

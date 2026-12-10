'$DIALECT: QB
' qb_sound: SOUND and PLAY parse to qbsound calls; PLAY ON, OFF and STOP stay event trapping; PLAY(n) is rejected
SOUND 440, 2
PLAY "C" + CHR$(68)
PLAY ON ' expect: WB4104 @5:1
PLAY OFF ' expect: WB4104 @6:1
PLAY STOP ' expect: WB4104 @7:1
SOUND 440: ' expect: WB1010 @8:10
x = PLAY(0) ' expect: WB4001 @9:5

'$DIALECT: QB
' qbc_house_draw: a house scene in SCREEN 7 drawn with DRAW strings built from numbers: BM moves, U D L R E F, N for sun rays, S for scale, A2 for a turned window, TA90 for a flag and P to paint
DEFINT A-Z
w = 80: h = 50: r = w \ 2
wall$ = "BM120,140 R" + LTRIM$(STR$(w)) + " U" + LTRIM$(STR$(h)) + " L" + LTRIM$(STR$(w)) + " D" + LTRIM$(STR$(h))
roof$ = "BM120," + LTRIM$(STR$(140 - h)) + " E" + LTRIM$(STR$(r)) + " F" + LTRIM$(STR$(r))
win$ = "U12 R14 D12 L14"
PRINT "House" + STR$(w) + " x" + STR$(h) + " with a roof of" + STR$(r)
PRINT wall$
PRINT roof$
PRINT "Window: " + win$
SCREEN 7
DRAW "C2 BM0,141 R319"
DRAW "C15 " + wall$
DRAW roof$
DRAW "BM150,140 U24 R14 D24"
DRAW "BM132,112 " + win$
DRAW "A2 BM190,100 " + win$ + " A0"
DRAW "BM125,135 P4,15 BM157,130 P6,15"
DRAW "BM139,106 P14,15 BM183,106 P14,15 BM160,75 P12,15"
DRAW "C14 BM280,30 NU8 ND8 NL8 NR8 NE6 NF6 NG6 NH6"
DRAW "C6 BM40,140 S8 U10 S4 C2 BM30,120 E10 F10 L20 BM40,115 P2,2"
DRAW "C12 BM250,140 TA90 R30 TA0 R12 D6 L12"
LOCATE 2, 2: PRINT "HOME";

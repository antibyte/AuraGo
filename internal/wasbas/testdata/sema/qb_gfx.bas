'$DIALECT: QB
' qb_gfx: the QB graphics forms that WasBas does not support give WB4105 (P4c F2).
SCREEN 13, 0, 1 ' expect: WB4105 @3:1
VIEW (10, 10)-(100, 100) ' expect: WB4105 @4:1
WINDOW (0, 0)-(1, 1) ' expect: WB4105 @5:1
PCOPY 1, 0 ' expect: WB4105 @6:1
GET (0, 0)-(9, 9), buf ' expect: WB4105 @7:1
PUT (0, 0), buf ' expect: WB4105 @8:1
PAINT (5, 5), 1, 2, "x" ' expect: WB4105 @9:1
PALETTE USING pal ' expect: WB4105 @10:1
PAINT (5, 5), "tile" ' expect: WB4105 @11:15
n = POINT(0) ' expect: WB4105 @12:5
n = PMAP(1, 0) ' expect: WB4105 @13:5
SCREEN 13
PSET (1, 2), 3
n = POINT(1, 2)
WAIT &H3DA, 8, 8
WAIT &H3DA, 1 ' expect: WB4101 @18:1
WAIT 986 + 0, 8 ' expect: WB4101 @19:1

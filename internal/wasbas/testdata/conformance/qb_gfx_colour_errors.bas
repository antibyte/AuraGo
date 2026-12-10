'$DIALECT: QB
' qb_gfx_colour_errors: an explicit colour -1 raises error 5 in PSET, PRESET, LINE, CIRCLE and PAINT; an omitted colour is fine
DIM r%(12)
ON ERROR GOTO Trap
SCREEN 13
n% = 0
e% = 0: PSET (5, 5), -1: r%(n%) = e%: n% = n% + 1
e% = 0: PRESET (6, 6), -1: r%(n%) = e%: n% = n% + 1
e% = 0: LINE (0, 0)-(3, 3), -1: r%(n%) = e%: n% = n% + 1
e% = 0: CIRCLE (50, 50), 5, -1: r%(n%) = e%: n% = n% + 1
e% = 0: PAINT (5, 5), -1: r%(n%) = e%: n% = n% + 1
e% = 0: PAINT (6, 6), 1, -1: r%(n%) = e%: n% = n% + 1
e% = 0: PSET (5, 5): r%(n%) = e%: n% = n% + 1
e% = 0: PRESET (6, 6): r%(n%) = e%: n% = n% + 1
e% = 0: LINE (0, 0)-(3, 3): r%(n%) = e%: n% = n% + 1
e% = 0: CIRCLE (50, 50), 5: r%(n%) = e%: n% = n% + 1
e% = 0: PAINT (5, 5): r%(n%) = e%: n% = n% + 1
e% = 0: PAINT (6, 6), 1: r%(n%) = e%: n% = n% + 1
SCREEN 0
FOR i% = 0 TO n% - 1
    PRINT r%(i%);
NEXT
PRINT
END
Trap:
e% = ERR
RESUME NEXT

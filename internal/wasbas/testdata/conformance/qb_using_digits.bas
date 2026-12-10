'$DIALECT: QB
' qb_using_digits: # and . fields round half away from zero, drop the 0 for a sign, mark overflow with %, and cycle
PRINT USING "[##.##]"; 3.14159
PRINT USING "[##.##]"; 0.5
PRINT USING "[#.##]"; -0.5
PRINT USING "[.##]"; 0.125
PRINT USING "[###]"; 2.5
PRINT USING "[###]"; -2.5
PRINT USING "[##.#]"; 123.4
PRINT USING "[#]"; -7
PRINT USING "[###.]"; 42
PRINT USING "<##>"; 1; 22; 333
PRINT USING "a=# "; 1, 2;
PRINT USING "b=#|"; 3

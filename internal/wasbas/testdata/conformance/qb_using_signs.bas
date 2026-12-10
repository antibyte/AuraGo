'$DIALECT: QB
' qb_using_signs: a leading + prints the sign of every number; a trailing + or - prints it after the digits
PRINT USING "[+##.#]"; 2.5; -2.5
PRINT USING "[##.#+]"; 2.5; -2.5
PRINT USING "[##.#-]"; 2.5; -2.5
PRINT USING "[+#]"; 0
PRINT USING "[+.#]"; -0.25

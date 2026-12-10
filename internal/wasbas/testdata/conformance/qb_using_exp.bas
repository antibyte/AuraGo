'$DIALECT: QB
' qb_using_exp: ^^^^ prints an exponent with two digits and ^^^^^ with three; one leading position holds the sign
PRINT USING "[##.##^^^^]"; 123.456
PRINT USING "[##.##^^^^]"; -0.00125
PRINT USING "[+#.###^^^^]"; 0.5
PRINT USING "[.###^^^^^]"; 98765
PRINT USING "[#.#^^^^]"; 0
PRINT USING "[###^^^^-]"; -4500

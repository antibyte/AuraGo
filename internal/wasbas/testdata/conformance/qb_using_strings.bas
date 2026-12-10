'$DIALECT: QB
' qb_using_strings: ! prints one character, \  \ a fixed width, & the whole string, _ makes the next character literal
a$ = "Basic"
PRINT USING "[!]"; a$
PRINT USING "[\  \]"; a$
PRINT USING "[\  \]"; "ab"
PRINT USING "[&]"; a$
PRINT USING "_!& costs _$##.##_!"; "Tea"; 2.5
PRINT USING "!. "; "Quick"; "Basic";
PRINT "|"
PRINT USING "100__ & items"; "x"

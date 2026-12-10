'$DIALECT: QB
' qbc_temperature: a Fahrenheit to Celsius table with a SINGLE FOR ... STEP loop and PRINT USING columns
PRINT "  F       C"
PRINT "---  ------"
FOR f = 0 TO 100 STEP 20
    c = (f - 32) * 5 / 9
    PRINT USING "###   ###.#"; f; c
NEXT f
PRINT USING "Water boils at ###.# C"; (212 - 32) * 5 / 9

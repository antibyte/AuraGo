'$DIALECT: QB
' qb_chr_asc: CHR$, ASC and STRING$ use code page 437 for 128-255; both tables agree
PRINT CHR$(65); CHR$(219); CHR$(176); CHR$(225); CHR$(227); "|"
PRINT ASC("A"); ASC(CHR$(219)); ASC(CHR$(128)); ASC("é"); "|"
PRINT STRING$(3, 219); STRING$(2, "xy"); STRING$(2, 65); "|"
n% = 0
FOR i% = 0 TO 255
    IF STRING$(1, i%) <> CHR$(i%) OR ASC(CHR$(i%)) <> i% THEN n% = n% + 1
NEXT
PRINT n%; "|"

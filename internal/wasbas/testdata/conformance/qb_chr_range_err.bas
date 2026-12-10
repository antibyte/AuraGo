'$DIALECT: QB
' qb_chr_range_err: CHR$ takes codes 0 to 255; 256 raises error 5 at the calling line
' expect-error: 5 @ 6
PRINT ASC(CHR$(255)); "|"
x% = 256
PRINT CHR$(x%)

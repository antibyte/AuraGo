'$DIALECT: QB
' qb_data_raw: unquoted DATA items read as numbers or as text; an empty item reads as 0
DATA 12, -3.5, &H1F, 1E3, hello world, "quoted, text", , 007
READ a%, b!, c&, d#, w$, q$, e%, z$
PRINT a%; b!; c&; d#; "|"
PRINT w$; "|"; q$; "|"; e%; "|"; z$

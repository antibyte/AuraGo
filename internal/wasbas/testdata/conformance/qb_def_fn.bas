'$DIALECT: QB
' qb_def_fn: DEF FN defines single-line functions that FN names call; SQR of a SINGLE inside one
DEF FNsq(x) = x * x
DEF FNhyp(a, b) = SQR(FNsq(a) + FNsq(b))
DEF FNtag$(s$) = "<" + s$ + ">"
PRINT FNsq(1.5); FNhyp(3, 4); "|"
PRINT FNtag$("qb")

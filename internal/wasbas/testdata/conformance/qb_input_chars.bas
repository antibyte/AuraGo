'$DIALECT: QB
' qb_input_chars: INPUT$(n) takes the next n keys, without echo
' wasbas: keys=xyz12
a$ = INPUT$(2)
b$ = INPUT$(3)
PRINT a$; "|"; b$; "|"; LEN(INKEY$); "|"

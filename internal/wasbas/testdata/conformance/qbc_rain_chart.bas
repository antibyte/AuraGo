'$DIALECT: QB
' qbc_rain_chart: a rainfall bar chart from DATA with STRING$ bars of CP437 block characters and PRINT USING totals
DEFINT A-Z
PRINT "Rainfall in mm, one block per 10 mm"
total = 0: most = -1
FOR i = 1 TO 6
    READ mon$, mm
    total = total + mm
    IF mm > most THEN most = mm: wettest$ = mon$
    PRINT USING "\ \ ### "; mon$; mm;
    PRINT STRING$((mm + 5) \ 10, 219)
NEXT i
PRINT USING "Total #### mm, average ###.# mm"; total; total / 6
PRINT "Wettest month: " + wettest$
DATA Jan, 78, Feb, 54, Mar, 61, Apr, 45, May, 5, Jun, 112

'$DIALECT: QB
' qbc_sales_report: a sales report from DATA with PRINT USING, a fixed-width name field, floating $, commas and totals
DEFINT A-Z
READ n
PRINT "Regions:" + STR$(n)
PRINT "Region     Units      Revenue"
FOR i = 1 TO n
    READ region$, units, price#
    amount# = units * price#
    total& = total& + units
    revenue# = revenue# + amount#
    PRINT USING "\        \ #####  $$##,###.##"; region$; units; amount#
NEXT i
PRINT STRING$(29, "-")
PRINT USING "Total      #####  $$##,###.##"; total&; revenue#
PRINT USING "Average per region $$##,###.##"; revenue# / n
DATA 4
DATA North, 120, 12.5
DATA South, 85, 4.25
DATA East, 1500, 0.75
DATA West, 42, 250

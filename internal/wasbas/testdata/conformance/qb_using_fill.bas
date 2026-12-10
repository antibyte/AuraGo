'$DIALECT: QB
' qb_using_fill: ** fills with stars, $$ floats a dollar sign, **$ does both, and commas group thousands
PRINT USING "[**##.##]"; 12.5
PRINT USING "[$$###.##]"; 12.5
PRINT USING "[$$###.##]"; -12.5
PRINT USING "[**$##.##]"; 12.5
PRINT USING "[##,###,###]"; 1234567
PRINT USING "[##,###.##]"; 1234.5
PRINT USING "[####,.##]"; 1234.5
PRINT USING "[**#,###]"; 950
PRINT USING "[$###.##]"; 7.25

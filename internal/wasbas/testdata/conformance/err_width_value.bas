' err_width_value: Width accepts only 40 or 80 columns and 25, 43 or 50 rows
' expect-error: 5 @ 6
Width 80, 50
Width 40
Print "ok"
Width 80, 30

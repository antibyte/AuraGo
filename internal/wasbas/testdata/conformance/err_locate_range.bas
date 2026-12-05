' err_locate_range: Locate outside the 80x25 screen raises error 5
' expect-error: 5 @ 6
Locate 25, 80
Color 15, 0
Print "ok"
Locate 26, 1

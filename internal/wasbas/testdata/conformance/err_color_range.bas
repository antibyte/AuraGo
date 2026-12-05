' err_color_range: Color outside 0..15 raises error 5
' expect-error: 5 @ 5
Color 0, 15
Print "ok"
Color 16

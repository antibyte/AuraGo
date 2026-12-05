' io_color_width: Color changes no text; Width 40 clears the screen and moves the zone limit to column 40
Print "before"
Color 14, 1
Print "colored"
Color , 0
Width 40
Print "a", "b", "c", "d"
Print "x"

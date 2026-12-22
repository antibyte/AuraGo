' ctl_syntax_withtype: With retains the storage of a TYPE receiver
Type Point
    X As Integer
    Y As Integer
End Type
Dim p As Point
With p
    .X = 4
    .Y = 2
End With
Print p.X + p.Y

' fn_closure_kinds: captured locals of every kind (numbers, String, Boolean, TYPE, array, object) share their cells
Type Pt
    X As Integer
    Y As Integer
End Type
Class Box
    Public Size As Integer
End Class
Sub Run()
    Dim big As Long = 50000
    Dim d As Double = 0.5
    Dim s As String = "a"
    Dim flag As Boolean
    Dim p As Pt
    Dim arr() As Integer
    ReDim arr(2)
    Dim b As New Box
    Dim change As Sub() = Sub()
        big *= 100000
        d *= 3
        s &= "b"
        flag = Not flag
        p.X += 4
        arr(1) = arr(1) + 10
        b.Size += 2
    End Sub
    change()
    change()
    Print big & " " & d & " " & s & " " & flag & " " & p.X & " " & arr(1) & " " & b.Size
    p.Y = 7
    arr(2) = 3
    b = New Box
    Dim report As Function() As String = Function() p.Y & " " & arr(2) & " " & b.Size
    Print report()
    ReDim arr(4)
    arr(2) = 8
    Print report() & " " & UBound(arr)
End Sub
Run()

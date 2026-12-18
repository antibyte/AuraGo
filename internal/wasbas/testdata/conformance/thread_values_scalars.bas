' thread_values_scalars: scalars at their limits, Enum, strings beyond ASCII and the global snapshot survive the copy
Enum Color
    Red
    Green = 7
    Blue
End Enum
Type Pt
    X As Integer
    Y As Integer
End Type
Dim gInt As Integer = 42
Dim gStr As String = "snap"
Dim gLong As Long = 5000000000
Dim gColor As Color = Color.Green
Dim gPt As Pt
Function Scalars(b As Boolean, y As Byte, s As Short, i As Integer, l As Long, f As Single, d As Double, c As Color) As String
    Return b & " " & y & " " & s & " " & i & " " & l & " " & f & " " & d & " " & c
End Function
Function EchoD(d As Double) As Double
    Return d
End Function
Function EchoS(f As Single) As Single
    Return f
End Function
Function Strs(a As String, b As String) As String
    Return "[" & a & "][" & b & "] " & Len(a) & " " & Len(b)
End Function
Function EchoStr(s As String) As String
    Return s
End Function
Function ReadAll() As String
    Return gInt & " " & gStr & " " & gLong & " " & gColor & " " & gPt.X & "," & gPt.Y
End Function
Dim t1 = Thread Scalars(True, 0, -32768, -2147483648, -9223372036854775807 - 1, 0.1, -1234.5678, Color.Red)
Dim t2 = Thread Scalars(False, 255, 32767, 2147483647, 9223372036854775807, -16777216, 0.5, Color.Blue)
Print t1.Result
Print t2.Result
Dim td = Thread EchoD(1.7976931348623157E+308)
Dim ts = Thread EchoS(3.4028235E+38)
Print "extremes " & (td.Result = 1.7976931348623157E+308) & " " & (ts.Result = CSng(3.4028235E+38))
Dim euro As String = Chr(8364)
Dim emoji As String = Chr(55357) & Chr(56832)
Dim text As String = "a" & euro & "b" & emoji & "z"
Dim t3 = Thread Strs("", text)
Print t3.Result
Dim t4 = Thread EchoStr(text)
Print "text " & (t4.Result = text) & " " & Len(t4.Result) & " " & Asc(Mid(t4.Result, 4, 1)) & " " & Asc(Mid(t4.Result, 5, 1))
Dim t5 = Thread EchoStr("")
Print "empty " & Len(t5.Result)
gPt.X = 8
gPt.Y = 9
Dim t6 = Thread ReadAll()
gInt = 0
gStr = "changed"
gPt.X = 1
Print t6.Result
Print "main " & gInt & " " & gStr & " " & gPt.X

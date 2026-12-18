' thread_values_records: TYPE records (nested, in arrays) and String arrays
Type Pt
    X As Integer
    Y As Integer
End Type
Type Seg
    A As Pt
    B As Pt
    Name As String
End Type
Function RevStrings(a() As String) As String()
    Dim res() As String
    Dim i As Integer
    ReDim res(LBound(a) To UBound(a))
    For i = LBound(a) To UBound(a)
        res(i) = a(UBound(a) - (i - LBound(a)))
    Next
    Return res
End Function
Function SwapPts(a() As Pt) As Pt()
    Dim res() As Pt
    Dim i As Integer
    ReDim res(LBound(a) To UBound(a))
    For i = LBound(a) To UBound(a)
        res(i).X = a(i).Y
        res(i).Y = a(i).X
    Next
    Return res
End Function
Function Flip(s As Seg) As Seg
    Dim r As Seg
    r.A = s.B
    r.B = s.A
    r.Name = s.Name & "!"
    Return r
End Function
Dim euro As String = Chr(8364)
Dim emoji As String = Chr(55357) & Chr(56832)
Dim i As Integer
Dim st(0 To 2) As String
st(1) = "x" & euro
st(2) = emoji
Dim t10 = Thread RevStrings(st)
Dim rt() As String = t10.Result
Print "strings [" & rt(0) & "][" & rt(1) & "][" & rt(2) & "] " & Len(rt(0)) & Len(rt(1)) & Len(rt(2))
Dim pts(2) As Pt
For i = 0 To 2
    pts(i).X = i
    pts(i).Y = i * 7
Next
Dim t11 = Thread SwapPts(pts)
Dim rp() As Pt = t11.Result
Print "records " & rp(0).X & "," & rp(0).Y & " " & rp(1).X & "," & rp(1).Y & " " & rp(2).X & "," & rp(2).Y
Dim sg As Seg
sg.A.X = 1
sg.A.Y = 2
sg.B.X = 3
sg.B.Y = 4
sg.Name = "seg" & euro
Dim t15 = Thread Flip(sg)
Dim fs As Seg = t15.Result
Print "seg " & fs.A.X & fs.A.Y & fs.B.X & fs.B.Y & " " & fs.Name & " orig " & sg.A.X & sg.A.Y & sg.Name

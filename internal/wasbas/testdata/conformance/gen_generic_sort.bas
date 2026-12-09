' gen_generic_sort: generic procedures sort, search and reverse arrays; T is inferred from T() and T parameters or given with Of
Sub SortArr(Of T)(xs() As T)
    Dim i As Integer
    Dim j As Integer
    Dim cur As T
    For i = 1 To UBound(xs)
        cur = xs(i)
        j = i - 1
        Do While j >= 0 AndAlso xs(j) > cur
            xs(j + 1) = xs(j)
            j -= 1
        Loop
        xs(j + 1) = cur
    Next
End Sub
Function Search(Of T)(xs() As T, want As T) As Integer
    Dim lo As Integer
    Dim hi As Integer = UBound(xs)
    Dim md As Integer
    Do While lo <= hi
        md = (lo + hi) \ 2
        If xs(md) = want Then Return md
        If xs(md) < want Then
            lo = md + 1
        Else
            hi = md - 1
        End If
    Loop
    Return -1
End Function
Function Reversed(Of T)(xs() As T) As T()
    Dim res() As T
    Dim i As Integer
    If UBound(xs) < 0 Then Return res
    ReDim res(UBound(xs))
    For i = 0 To UBound(xs)
        res(i) = xs(UBound(xs) - i)
    Next
    Return res
End Function
Function Shown(Of T)(xs() As T) As String
    Dim s As String
    For Each x As T In xs
        s &= " " & x
    Next
    Return s
End Function
Dim ints() As Integer = {42, 7, 19, 3, 25, 7}
SortArr(ints)
Print "ints" & Shown(ints) & " find 19 at " & Search(ints, 19) & ", 8 at " & Search(ints, 8)
Dim strs() As String = {"pear", "fig", "apple", "banana"}
SortArr(strs)
Print "strs" & Shown(strs) & " find fig at " & Search(strs, "fig")
Dim dbls() As Double = {2.5, -1, 0.25}
SortArr(dbls)
Dim back() As Double = Reversed(dbls)
Print "dbls" & Shown(dbls) & " reversed" & Shown(back) & " at " & Search(dbls, 2.5)
Dim pair() As Double = {1.5, 3}
Print "widen " & Search(pair, 3) & " " & Search(Of Double)(pair, 1.5)
Dim rs() As String = Reversed(strs)
Print "reversed strs " & rs(0) & " " & UBound(rs)
Dim blank() As Integer
Dim blank2() As Integer = Reversed(blank)
SortArr(blank)
Print "empty " & UBound(blank2) & " " & Search(blank, 5)

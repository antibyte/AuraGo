' gen_set_algebra: Set(Of T) union, intersection, difference and xor through a predicate, with enum and string members
Enum Tint
    Red
    Green
    Blue
End Enum
Dim dupes As Integer
Function MakeSet(xs() As Integer) As Set(Of Integer)
    Dim s As New Set(Of Integer)
    For Each x As Integer In xs
        If Not s.Add(x) Then dupes += 1
    Next
    Return s
End Function
Function Combine(a As Set(Of Integer), b As Set(Of Integer), keep As Function(Boolean, Boolean) As Boolean) As Set(Of Integer)
    Dim res As New Set(Of Integer)
    Dim added As Boolean
    For Each x As Integer In a.ToList()
        If keep(True, b.Contains(x)) Then added = res.Add(x)
    Next
    For Each y As Integer In b.ToList()
        If keep(a.Contains(y), True) Then added = res.Add(y)
    Next
    Return res
End Function
Function Listed(s As Set(Of Integer)) As String
    Dim items As List(Of Integer) = s.ToList()
    Dim res As String = "{"
    Dim i As Integer
    items.Sort(Function(p, q) p - q)
    For i = 0 To items.Count - 1
        If i > 0 Then res &= " "
        res &= items(i)
    Next
    Return res & "}"
End Function
Dim sa As Set(Of Integer) = MakeSet({1, 2, 3, 4, 5, 2})
Dim sb As Set(Of Integer) = MakeSet({4, 5, 6, 7, 7})
Print "sizes " & sa.Count & " " & sb.Count & " dupes " & dupes
Dim both As Set(Of Integer) = Combine(sa, sb, Function(inA, inB) inA AndAlso inB)
Dim either As Set(Of Integer) = Combine(sa, sb, Function(inA, inB) inA OrElse inB)
Dim onlyA As Set(Of Integer) = Combine(sa, sb, Function(inA, inB) inA AndAlso Not inB)
Dim odd As Set(Of Integer) = Combine(sa, sb, Function(inA, inB) inA Xor inB)
Print Listed(either) & " " & Listed(both)
Print Listed(onlyA) & " " & Listed(odd)
Dim tints As New Set(Of Tint)
Dim added2 As Boolean = tints.Add(Tint.Green)
Dim again As Boolean = tints.Add(Tint.Green)
added2 = tints.Add(Tint.Red)
Print "tints " & tints.Count & " " & Tint.Blue & " " & tints.Contains(Tint.Red) & " " & again
Dim removed As Boolean = tints.Remove(Tint.Green)
Print "removed " & removed & " " & tints.Remove(Tint.Green) & " left " & tints.Count
Dim tags As New Set(Of String)
For Each tg As String In {"a", "c", "a", "b", "c"}
    added2 = tags.Add(tg)
Next
Dim tagList As List(Of String) = tags.ToList()
Print "tags " & tagList(0) & tagList(1) & tagList(2) & " " & tags.Count & " " & tags.Contains("b")
tags.Clear()
Print "cleared " & tags.Count & " " & tags.Contains("a")

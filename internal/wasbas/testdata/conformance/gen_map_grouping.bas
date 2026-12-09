' gen_map_grouping: a Map of Lists groups words by first letter and a counting Map is ranked with a stable sort
Function SplitWords(s As String) As List(Of String)
    Dim res As New List(Of String)
    Dim start As Integer = 1
    Dim p As Integer = InStr(start, s, " ")
    Do While p > 0
        res.Add(Mid(s, start, p - start))
        start = p + 1
        p = InStr(start, s, " ")
    Loop
    res.Add(Mid(s, start))
    Return res
End Function
Function Joined(xs As List(Of String)) As String
    Dim s As String
    For Each x As String In xs
        s &= " " & x
    Next
    Return s
End Function
Dim words As List(Of String) = SplitWords("the cat and the dog saw a bird and the cat")
Dim byFirst As New Map(Of String, List(Of String))
Dim counts As New Map(Of String, Integer)
Dim initial As String
Dim grp As List(Of String)
For Each w As String In words
    initial = Left(w, 1)
    If Not byFirst.ContainsKey(initial) Then byFirst(initial) = New List(Of String)()
    grp = byFirst(initial)
    grp.Add(w)
    counts(w) = counts.GetOrDefault(w, 0) + 1
Next
Print "words " & words.Count
For Each k As String In byFirst.Keys()
    Print k & ":" & Joined(byFirst(k))
Next
Print "groups " & byFirst.Count
Dim ranked As List(Of String) = counts.Keys()
ranked.Sort(Function(p, q) counts(q) - counts(p))
Dim listing As String = "ranked"
For Each rk As String In ranked
    listing &= " " & rk & "=" & counts(rk)
Next
Print listing
Print counts.ContainsKey("cat") & " " & counts.GetOrDefault("cow", 0) & " " & byFirst.Count
Dim ones As Integer = ranked.RemoveAll(Function(z) counts(z) = 1)
Dim cut As Boolean = counts.Remove("and")
Print "ones " & ones & " left " & ranked.Count & " " & ranked(0) & " " & ranked(1) & " " & cut & " " & counts.Count
counts("and") = 9
Print "keys" & Joined(counts.Keys())

' gen_list_nested: a List of Lists builds Pascal's triangle; the inner lists are shared references
Function NextRow(above As List(Of Long)) As List(Of Long)
    Dim rw As New List(Of Long)
    Dim i As Integer
    rw.Add(1)
    For i = 1 To above.Count - 1
        rw.Add(above(i - 1) + above(i))
    Next
    rw.Add(1)
    Return rw
End Function
Function Shown(xs As List(Of Long)) As String
    Dim s As String = "row"
    For Each x As Long In xs
        s &= " " & x
    Next
    Return s
End Function
Dim rows As New List(Of List(Of Long))
Dim seed As New List(Of Long)
seed.Add(1)
rows.Add(seed)
Dim r As Integer
For r = 1 To 9
    rows.Add(NextRow(rows(r - 1)))
Next
For r = 0 To 4
    Print Shown(rows(r))
Next
Dim ninth As List(Of Long) = rows(9)
Dim total As Long
For Each v As Long In ninth
    total += v
Next
Print "row 9: " & ninth(4) & " sum " & total & " rows " & rows.Count
Dim again As List(Of Long) = rows(2)
again(1) = 7
Dim same As List(Of Long) = rows(2)
Print "alias " & same(1) & " " & (same Is again) & " " & same.Count
Dim extra As New List(Of Long)
extra.Add(11)
rows.Insert(0, extra)
Print "inserted " & rows.Count & " " & rows.IndexOf(extra) & " " & rows.IndexOf(again)
Dim gone As Boolean = rows.Remove(again)
Dim head As List(Of Long) = rows(0)
Print "removed " & gone & " left " & rows.Count & " head " & head(0)
rows.RemoveAt(0)
Print "contains " & rows.Contains(extra) & " " & rows.Contains(seed) & " first " & Shown(rows(0))

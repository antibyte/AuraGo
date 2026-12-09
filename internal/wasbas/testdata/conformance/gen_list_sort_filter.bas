' gen_list_sort_filter: List.Sort is stable with a comparison lambda and RemoveAll takes a predicate
Class Entry
    Public Key As Integer
    Public Tag As String
    Sub New(k As Integer, t As String)
        Key = k
        Tag = t
    End Sub
End Class
Function Joined(xs As List(Of Entry)) As String
    Dim s As String
    For Each x As Entry In xs
        s &= " " & x.Key & x.Tag
    Next
    Return s
End Function
Dim es As New List(Of Entry)
es.Add(New Entry(3, "a"))
es.Add(New Entry(1, "b"))
es.Add(New Entry(3, "c"))
es.Add(New Entry(2, "d"))
es.Add(New Entry(1, "e"))
es.Sort(Function(p, q) p.Key - q.Key)
Print "up" & Joined(es)
Dim down As Function(Entry, Entry) As Integer = Function(p, q) q.Key - p.Key
es.Sort(down)
Print "down" & Joined(es)
Print "removed " & es.RemoveAll(Function(p) p.Tag < "c") & ":" & Joined(es)
Dim ws As New List(Of String)
For Each w As String In {"pear", "fig", "apple", "kiwi", "date"}
    ws.Add(w)
Next
ws.Sort(Function(p, q) Len(p) - Len(q))
Dim shown As String
For Each w2 As String In ws
    shown &= " " & w2
Next
Print "by length" & shown
Print "short " & ws.RemoveAll(Function(p) Len(p) = 4) & " left " & ws.Count & " " & ws(0) & ws(1)
Print "none " & ws.RemoveAll(Function(p) p = "zzz")
Dim ns As New List(Of Integer)
For Each n As Integer In {5, -2, 9, 0, -7}
    ns.Add(n)
Next
ns.Sort(Function(p, q) p - q)
ns.Sort(Function(p, q) Abs(p) - Abs(q))
Dim sizes As String
For Each n2 As Integer In ns
    sizes &= " " & n2
Next
Print "by size" & sizes

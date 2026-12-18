' thread_values_generics: List and Map instances of the collections prelude copy with their contents
Class Animal
    Public Name As String
End Class
Function Doubled(l As List(Of Integer)) As List(Of Integer)
    Dim res As New List(Of Integer)
    For Each v As Integer In l
        res.Add(v * 2)
    Next
    Return res
End Function
Function Bump(m As Map(Of String, Integer)) As Map(Of String, Integer)
    m("a") = m("a") + 1
    m("new") = 9
    Return m
End Function
Function Zoo(l As List(Of Animal)) As List(Of Animal)
    l(0).Name = "first"
    Return l
End Function
Dim li As New List(Of Integer)
li.Add(3)
li.Add(-4)
li.Add(5)
Dim t25 = Thread Doubled(li)
Dim lr As List(Of Integer) = t25.Result
Print "list " & lr.Count & " " & lr(0) & " " & lr(1) & " " & lr(2) & " orig " & li(0)
Dim mp As New Map(Of String, Integer)
mp("a") = 1
mp("b") = 2
Dim t26 = Thread Bump(mp)
Dim mr As Map(Of String, Integer) = t26.Result
Print "map " & mr.Count & " " & mr("a") & " " & mr("b") & " " & mr("new") & " " & mr.ContainsKey("zzz") & " orig " & mp("a") & " " & mp.Count
Dim d1 As New Animal()
d1.Name = "Rex"
Dim la As New List(Of Animal)
la.Add(d1)
la.Add(d1)
Dim t27 = Thread Zoo(la)
Dim lz As List(Of Animal) = t27.Result
Print "zoo " & lz(0).Name & " " & (lz(0) Is lz(1)) & " orig " & d1.Name
Function Squares(n As Integer) As Integer()
    Dim r(n) As Integer
    Dim i As Integer
    For i = 0 To n
        r(i) = i * i
    Next
    Return r
End Function
Function Fresh() As Animal
    Dim a As New Animal()
    a.Name = "once"
    Return a
End Function
Dim ts = Thread Squares(4)
Dim tf = Thread Fresh()
Dim sq As String = ""
Dim q As Integer
For q = 0 To 4
    sq &= " " & ts.Result(q)
Next
Print "squares" & sq
Print "once " & (tf.Result Is tf.Result) & " " & (tf.Result Is Nothing) & " " & tf.Result.Name

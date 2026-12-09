' gen_generic_lambdas: lambdas inside generic procedures and generic class methods are cloned per instance
Function Transform(Of T)(xs As List(Of T), f As Function(T) As T) As List(Of T)
    Dim res As New List(Of T)
    For Each x As T In xs
        res.Add(f(x))
    Next
    Return res
End Function
Function Tally(Of T)(xs As List(Of T), keep As Function(T) As Boolean) As Integer
    Dim n As Integer
    For Each x As T In xs
        If keep(x) Then n += 1
    Next
    Return n
End Function
Function Summer(Of T)(xs As List(Of T)) As T
    Dim acc As T
    Dim add As Sub(T) = Sub(v) acc += v
    For Each x As T In xs
        add(x)
    Next
    Return acc
End Function
Function Show(Of T)(xs As List(Of T)) As String
    Dim s As String
    For Each x As T In xs
        s &= " " & x
    Next
    Return s
End Function
Class Pool(Of T)
    Private items As New List(Of T)
    Private label As String
    Sub New(l As String)
        label = l
    End Sub
    Sub Put(v As T)
        items.Add(v)
    End Sub
    Function Finder(target As T) As Function() As Integer
        Return Function() items.IndexOf(target)
    End Function
    Function Tagger() As Function(T) As String
        Return Function(v) label & ":" & v
    End Function
End Class
Dim nums As New List(Of Integer)
For Each k As Integer In {1, 2, 3, 4}
    nums.Add(k)
Next
Dim factor As Integer = 10
Dim scaled As List(Of Integer) = Transform(Of Integer)(nums, Function(x) x * factor)
factor = 100
Dim plus As List(Of Integer) = Transform(Of Integer)(nums, Function(x) x + factor)
Dim ws As New List(Of String)
ws.Add("a")
ws.Add("b")
Dim loud As List(Of String) = Transform(Of String)(ws, Function(x) x & x)
Print "scaled" & Show(Of Integer)(scaled) & " plus" & Show(Of Integer)(plus) & " loud" & Show(Of String)(loud)
Print "even " & Tally(Of Integer)(nums, Function(x) x Mod 2 = 0) & " bb " & Tally(Of String)(loud, Function(x) x = "bb")
Dim ds As New List(Of Double)
ds.Add(0.5)
ds.Add(0.25)
Print "sums " & Summer(Of Integer)(nums) & " " & Summer(Of Double)(ds)
Dim pool1 As New Pool(Of Integer)("int")
pool1.Put(5)
pool1.Put(7)
Dim where7 As Function() As Integer = pool1.Finder(7)
Dim where9 As Function() As Integer = pool1.Finder(9)
pool1.Put(9)
Dim tagI As Function(Integer) As String = pool1.Tagger()
Dim pool2 As New Pool(Of String)("str")
pool2.Put("x")
Dim tagS As Function(String) As String = pool2.Tagger()
Dim findX As Function() As Integer = pool2.Finder("x")
Print where7() & " " & where9() & " " & tagI(3) & " " & tagS("y") & " " & findX()

' P4a expressions and statements
Class Ball
    Inherits Shape
    Public R As Double
    Sub New(r As Double)
        MyBase.New(r)
        Me.R = r
    End Sub
End Class

Dim b As New Ball(2)
Dim xs() As Integer = {3, 1, 2}
Dim twice As Function(Integer) As Integer = Function(x As Integer) x * 2
Dim show As Sub(String) = Sub(s As String) Print s
Dim add As Function(Integer, Integer) As Integer = Function(a As Integer, c As Integer) As Integer
    Return a + c
End Function
If b IsNot Nothing AndAlso TypeOf b Is Ball Then Print "ball"
Dim o As Object = DirectCast(b, Shape)
Dim t As Ball = TryCast(o, Ball)
Dim n As Integer = CType(2.5, Integer)
Move(dx:=1, dy:=2)
s.Update 1, 2
s.Parts(0).Draw(3)
f(1)
Pick(Of Integer)(1, 2)
xs.Sort(Function(p As Integer, q As Integer) As Integer
    Return p - q
End Function)
For Each v As Integer In xs
    Print v
Next v
Try
    Throw New Oops(1)
Catch e As Oops When e.Code = 1
    Exit Try
Catch
    Throw
Finally
    Print "done"
End Try
Print (New Ball(1)).R
b = Nothing
Print b Is Nothing

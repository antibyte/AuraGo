' gen_polymorphic_list: a List of a MustInherit base holds subclasses; overrides, MyBase, an interface view and recursive weights
Interface IPriced
    ReadOnly Property Price As Integer
End Interface
MustInherit Class Good
    Public Title As String
    MustOverride Function Weight() As Integer
    Overridable Function Label() As String
        Return Title & "/" & Weight()
    End Function
End Class
Class Brick
    Inherits Good
    Sub New(t As String)
        Title = t
    End Sub
    Overrides Function Weight() As Integer
        Return 3
    End Function
End Class
Class Crate
    Inherits Good
    Implements IPriced
    Public Inside As New List(Of Good)
    Sub New(t As String)
        Title = t
    End Sub
    Overrides Function Weight() As Integer
        Dim w As Integer = 1
        For Each g As Good In Inside
            w += g.Weight()
        Next
        Return w
    End Function
    Overrides Function Label() As String
        Return "[" & MyBase.Label() & " x" & Inside.Count & "]"
    End Function
    ReadOnly Property Price As Integer
        Get
            Return 5 + Inside.Count
        End Get
    End Property
End Class
Dim goods As New List(Of Good)
Dim box As New Crate("box")
box.Inside.Add(New Brick("b1"))
Dim big As New Crate("big")
big.Inside.Add(box)
big.Inside.Add(New Brick("b2"))
goods.Add(big)
goods.Add(New Brick("b3"))
goods.Add(box)
Dim shown As String
For Each gd As Good In goods
    shown &= " " & gd.Label()
Next
Print "goods" & shown
goods.Sort(Function(a, b) a.Weight() - b.Weight())
Print "sorted " & goods(0).Title & " " & goods(1).Title & " " & goods(2).Title & " box at " & goods.IndexOf(box)
Dim priced As New List(Of IPriced)
Dim pc As IPriced
For Each gd2 As Good In goods
    pc = TryCast(gd2, IPriced)
    If pc IsNot Nothing Then priced.Add(pc)
Next
Dim bill As Integer
For Each ip As IPriced In priced
    bill += ip.Price
Next
Print "priced " & priced.Count & " bill " & bill & " big at " & priced.IndexOf(big)
Dim cut As Integer = goods.RemoveAll(Function(c) TypeOf c Is Brick)
Print "removed " & cut & " left " & goods.Count & " " & goods(0).Label()
box.Inside.Add(New Brick("b4"))
Print big.Label() & " " & box.Weight()
Dim first As Good = box.Inside(0)
Print first.Label() & " " & (TypeOf first Is Brick) & " " & box.Inside.Count

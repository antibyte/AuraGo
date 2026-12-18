' ai_calls: Understand with Tool Sub names, Extract and Job types WB2612 WB2614 WB2617 WB3206
Enum Dir
    North
    South
End Enum
' A record that Extract can fill.
Type Order
    Item As String
    Count As Integer
    Way As Dir
End Type
Type Broken
    Slots(3) As Integer
End Type
' Take: picks something up.
Tool Sub Take(item As String)
End Sub
' Drop: puts something down.
Tool Sub Drop(item As String)
End Sub
' Go: walks.
Tool Sub Walk(way As Dir)
End Sub
' Wait: stays.
Tool Sub Rest()
End Sub
' Look: looks around.
Tool Sub Look()
End Sub
' Open: opens.
Tool Sub Open(target As String)
End Sub
' Close: closes.
Tool Sub Shut(target As String)
End Sub
Function Plain() As Integer
    Return 1
End Function
Dim n As Integer
Dim o As Order
Dim b As Broken
Dim u As Understanding
Dim j As Job(Of Understanding)
Dim e As Job(Of Integer)  ' expect: WB2614 @44:10
u = Understand("take the lamp")
u = Understand("take the lamp", Take, Drop)
u = Understand("take the lamp", Drop, Take, Take)
u = Understand("take the lamp", Take, Drop, Walk, Rest, Look)
j = StartUnderstand("take the lamp", Take)
u = Understand("take the lamp", Plain)  ' expect: WB2612 @50:33
u = Understand("take the lamp", n)  ' expect: WB2612 @51:33
u = Understand("take the lamp", Take, Chr(65))  ' expect: WB2617 @52:39
u = Understand("take the lamp", Take, (Drop))  ' expect: WB2617 @53:39
u = Understand("take the lamp", Take, Drop, Walk, Rest, Look, Open)  ' expect: WB3206 @54:33
Dim ok As Boolean = Extract("two oranges", o)
Dim ok2 As Boolean = Extract("two oranges", n)  ' expect: WB2614 @56:22
Dim ok3 As Boolean = Extract("two oranges", b)  ' expect: WB2614 @57:22
Dim job2 As Job(Of Order) = StartExtract("two oranges", o)
Dim vec() As Single = Embed("lantern")
Dim sim As Double = Similarity(vec, vec)

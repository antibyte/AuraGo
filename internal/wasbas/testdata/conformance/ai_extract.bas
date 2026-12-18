' Extract against four scripted answers: a record, no record, an ungrounded field and a negated request.
' An order.
' Item: what was ordered
' Count [1 To 99]: how many
Type Order
    Item As String
    Count As Integer
    Rush As Boolean
End Type

Sub Show(ok As Boolean, o As Order)
    Print ok & " [" & o.Item & "] " & o.Count & " " & o.Rush & " [" & AiReason() & "] " & AiConfidence()
End Sub

Dim o As Order
Dim ok As Boolean = Extract("two oranges, rush", o)
Show ok, o
Dim p As Order
ok = Extract("nothing", p)
Show ok, p
Dim q As Order
ok = Extract("three pears", q)
Show ok, q
Dim r As Order
ok = Extract("no apples please", r)
Show ok, r
Dim s As Order
Dim j As Job(Of Order) = StartExtract("one plum", s)
Dim t As Order = j.Result
Show j.Success, t

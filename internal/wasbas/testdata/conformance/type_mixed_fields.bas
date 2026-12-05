' type_mixed_fields: fields of every P1 scalar type and their defaults
Type Rec
    i As Integer
    l As Long
    s As Single
    d As Double
    b As Boolean
    t As String
End Type
Dim r As Rec
Print r.i; r.l; r.s; r.d; r.b; "[" & r.t & "]"
r.i = 1: r.l = 5000000000: r.s = 0.5: r.d = 0.25: r.b = True: r.t = "x"
Print r.i; r.l; r.s; r.d; r.b; "[" & r.t & "]"

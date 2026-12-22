package reference

var dailyTopic = topic{
	ID: "everyday-syntax", Title: "Everyday expressions and blocks",
	Keywords: []string{"If", "For", "While", "End While", "With", "<<", ">>", "interpolation"},
	Body: "For i As Integer = 1 To 5 declares a counter local to the loop. Next i may repeat its name. While can end with End While or Wend.\n" +
		"If(condition, yes, no) evaluates only the selected expression. << shifts left and >> shifts right with sign extension. Integer shift counts use the low 5 bits, or 6 for Long. Compound assignments include And=, Or=, Xor=, Mod=, <<= and >>=.\n" +
		"With evaluates its receiver once. Inside the block, .Name refers to that receiver. New Box With {.Value = 3} initializes members in source order.\n" +
		"An interpolated string such as $\"fps {fps:F2}\" formats the expression with Format. Double braces produce literal braces.",
	Example: `Class Box
    Public Value As Integer
End Class
Dim b As Box = New Box With {.Value = 3}
With b
    .Value <<= 1
End With
Dim total As Integer = 0
For i As Integer = 1 To b.Value
    total += i
Next i
Print $"total {total}"
Print If(total > 0, "positive", "zero")
`,
}
